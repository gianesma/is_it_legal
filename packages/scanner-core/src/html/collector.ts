import {
  contactFormCollectionEvidenceSchema,
  HTML_COLLECTION_LIMITS,
  observedEvidenceSchema,
  scanJobSchema,
} from "@site-compliance/shared";
import type { ObservedEvidence } from "@site-compliance/shared";
import type { EvidenceCollector } from "../index.js";
import { DEFAULT_SCAN_LIMITS } from "../security.js";
import type { ScanLimits } from "../security.js";
import {
  createSecureHttpTransport,
  SecureHttpUrl,
  SecureTransportError,
} from "../transport/index.js";
import type { SecureHttpTransport, SecureHttpResponse } from "../transport/index.js";
import { evidenceData } from "../transport/collector.js";
import { emptyPageData, makeHtmlEvidence, parseHtmlDocument } from "./parser.js";
import type { HtmlPageContext, ParsedHtmlPage, DiscoveredPage } from "./parser.js";
import { navigationExclusion, redactHtmlUrl, sha256, stableCompare } from "./policy.js";
import { fetchRobotsPolicy, robotsAllows } from "./robots.js";
import type { RobotsPolicy } from "./robots.js";

export interface HtmlCollectorDependencies {
  clock: () => string;
  /** Trusted composition seam. Production supplies only a single secure transport session per job. */
  transport?: SecureHttpTransport;
  /** Narrowing-only page budget; the default transport session reuses the same limits. */
  limits?: ScanLimits;
  /** Crawler etiquette: robots.txt evaluated once before the homepage when enabled. */
  robots?: { enabled: boolean; userAgent: string };
  /** Per-origin pacing for this session; injected clock/sleep keep it offline-testable. */
  pacer?: { wait(origin: string, signal: AbortSignal): Promise<void> };
}
const limitations = [
  "Static HTML only: no JavaScript, CSS, subresources, cookies or form submissions; no legal assessment.",
  "Candidates are keyword observations, not verified documents. Same-origin bounded traversal is not full-site coverage.",
  "Queries are never followed. Paths/text are minimized; redaction cannot guarantee removal of every personal name or identifying hostname.",
  "Consent containers and controls are static markup hints, not runtime behaviour: a banner or a choice observed here proves neither valid consent nor a violation, and a static absence proves nothing.",
  "Inline scripts are never inspected and the transport retains no cookie header, so CMP hints come from external resource URLs only and no Set-Cookie presence or count is collected.",
  "Business signals are presence-only static observations: a legal notice, identifier, address or contact observed here proves neither company identity, ownership nor authenticity, no registry lookup or online validation is performed, and an incomplete collection never implies absence.",
  "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a statically checked control or a nearby privacy link is never a valid consent, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form.",
];

export function createStaticHtmlCollector(
  dependencies: HtmlCollectorDependencies,
): EvidenceCollector {
  return {
    async collect(input, signal) {
      const job = scanJobSchema.parse(input);
      const transport = dependencies.transport ?? createSecureHttpTransport(dependencies.limits);
      const pageLimit = (dependencies.limits ?? DEFAULT_SCAN_LIMITS).maxPages;
      const first = SecureHttpUrl.parse(job.request.url).href;
      const prefix = `html:${sha256(job.id).slice(0, 20)}`;
      const evidence: ObservedEvidence[] = [];
      const queue = new Map<string, number>([[first, -1]]);
      const visited = new Set<string>();
      const formActions = new Set<string>();
      let scanOrigin: string | undefined;
      let attempted = 0;
      let observed = 0;
      let queueTruncated = false;
      let partial = false;
      let reason: string | null = null;
      const robotsEnabled = dependencies.robots?.enabled === true;
      let robotsPolicy: RobotsPolicy | undefined;
      let robotsBlockedCandidates = 0;
      const robotsDisallows = (href: string) =>
        robotsPolicy?.status === "allowed" &&
        !robotsAllows(new URL(href).pathname, robotsPolicy.rules);
      const enqueue = (links: DiscoveredPage[]) => {
        for (const link of links) {
          const href = link.url.href;
          if (visited.has(href) || formActions.has(href)) continue;
          if (robotsEnabled && robotsDisallows(href)) {
            // Never requested: recorded only as a limitation count, no content retained.
            robotsBlockedCandidates++;
            continue;
          }
          const previous = queue.get(href);
          if (previous !== undefined) {
            queue.set(href, Math.min(previous, link.priority));
            continue;
          }
          queue.set(href, link.priority);
          if (queue.size > HTML_COLLECTION_LIMITS.queuedUrls) {
            queueTruncated = true;
            const worst = [...queue]
              .sort((a, b) => a[1] - b[1] || stableCompare(a[0], b[0]))
              .at(-1);
            if (worst) queue.delete(worst[0]);
          }
        }
      };
      if (robotsEnabled && dependencies.robots) {
        // One fetch per origin, before the homepage, on the same secure session: the request,
        // its bytes and its time consume the scan budgets like any other request.
        const robotsOrigin = new URL(first).origin;
        if (dependencies.pacer) await dependencies.pacer.wait(robotsOrigin, signal);
        robotsPolicy = await fetchRobotsPolicy({
          transport,
          origin: robotsOrigin,
          userAgent: dependencies.robots.userAgent,
          signal,
        });
        if (robotsPolicy.status === "error") {
          partial = true;
          reason = robotsPolicy.reason;
        } else if (robotsPolicy.status === "blocked") {
          partial = true;
          reason = robotsPolicy.reason;
        } else if (robotsDisallows(first)) {
          // The homepage itself is forbidden: never requested.
          partial = true;
          reason = "robots_disallowed";
        }
        if (partial) {
          // Fail closed before any page request: nothing else is fetched in this scan.
          queue.clear();
        }
      }
      while (queue.size && attempted < pageLimit) {
        if (signal.aborted) {
          partial = true;
          reason = "cancelled";
          break;
        }
        const entry = [...queue].sort((a, b) => a[1] - b[1] || stableCompare(a[0], b[0]))[0];
        if (!entry) break;
        const [requestedUrl] = entry;
        queue.delete(requestedUrl);
        if (visited.has(requestedUrl)) continue;
        visited.add(requestedUrl);
        if (robotsEnabled && robotsDisallows(requestedUrl)) {
          robotsBlockedCandidates++;
          continue;
        }
        const context: HtmlPageContext = {
          scanJobId: job.id,
          pageId: `${prefix}:p${attempted}`,
          transportEvidenceId: null,
          requestedUrl,
          observedAt: dependencies.clock(),
          scanOrigin: scanOrigin ?? new URL(first).origin,
        };
        const exclusion = navigationExclusion(requestedUrl);
        if (exclusion) {
          evidence.push(
            makeHtmlEvidence(context, "", { ...emptyPageData(context), reason: exclusion }),
          );
          partial = true;
          reason = exclusion;
          break;
        }
        attempted++;
        let parsed: ParsedHtmlPage | undefined;
        let response: SecureHttpResponse | undefined;
        let failure: SecureTransportError | undefined;
        let finalHref: string | undefined;
        const allowedOrigin = scanOrigin;
        const transportId = `${context.pageId}:transport`;
        if (dependencies.pacer) await dependencies.pacer.wait(new URL(requestedUrl).origin, signal);
        try {
          response = await transport.request({
            url: SecureHttpUrl.parse(requestedUrl),
            method: "GET",
            signal,
            allowRedirect: (target) =>
              (!allowedOrigin || new URL(target.href).origin === allowedOrigin) &&
              navigationExclusion(target.href) === null &&
              !formActions.has(target.href),
            consumeDocument: (document) => {
              finalHref = document.finalUrl.href;
              // Defensive check for trusted injected adapters as well as the native redirect gate.
              if (
                (allowedOrigin && new URL(finalHref).origin !== allowedOrigin) ||
                navigationExclusion(finalHref)
              )
                throw new SecureTransportError("redirect_policy_blocked");
              context.observedAt = dependencies.clock();
              context.transportEvidenceId = transportId;
              context.scanOrigin = new URL(finalHref).origin;
              parsed = parseHtmlDocument(document, context);
              return undefined;
            },
          });
        } catch (error) {
          failure =
            error instanceof SecureTransportError
              ? error
              : new SecureTransportError("network_error");
          // A timeout/cancellation after parsing still invalidates the completion of this request.
          parsed = undefined;
        }
        const progress = response ?? failure?.progress;
        if (!parsed) context.observedAt = dependencies.clock();
        if (progress) {
          context.transportEvidenceId = transportId;
          evidence.push(
            observedEvidenceSchema.parse({
              id: transportId,
              scanJobId: job.id,
              kind: "transport",
              sourceUrl: progress.requestedUrl,
              observedAt: context.observedAt,
              observation:
                "Observed transport metadata for a static HTML page request; no legal assessment.",
              data: evidenceData(progress, response, failure),
              collectionMethod: "automatic",
              collector: { id: "http-transport", version: "1.0.0" },
            }),
          );
        }
        if (response && finalHref && parsed) {
          scanOrigin ??= new URL(finalHref).origin;
          visited.add(finalHref);
          queue.delete(finalHref);
          evidence.push(
            ...parsed.evidence,
            ...parsed.consent,
            ...parsed.business,
            ...parsed.contactForm,
          );
          for (const action of parsed.formActions) {
            formActions.add(action.href);
            queue.delete(action.href);
          }
          observed++;
          if (
            parsed.page.data.recordType === "page" &&
            parsed.page.data.analysisStatus !== "complete"
          )
            partial = true;
          enqueue(parsed.discovered);
        } else {
          partial = true;
          reason = failure?.code ?? "document_unavailable";
          const last = progress?.hops.at(-1);
          evidence.push(
            makeHtmlEvidence(context, "", {
              ...emptyPageData(context),
              statusCode: last?.statusCode ?? null,
              bytesRead: last?.bytesRead ?? 0,
              analysisStatus: "error",
              reason,
            }),
          );
          if (
            !scanOrigin ||
            ["cancelled", "timeout", "scan_limit_exceeded", "response_too_large"].includes(reason)
          )
            break;
        }
      }
      if (queue.size && attempted >= pageLimit) {
        partial = true;
        reason = "page_limit";
      }
      if (queueTruncated) {
        partial = true;
        reason ??= "queue_limit";
      }
      if (partial) reason ??= "page_partial";
      const summaryContext: HtmlPageContext = {
        scanJobId: job.id,
        pageId: `${prefix}:summary`,
        transportEvidenceId: null,
        requestedUrl: first,
        observedAt: dependencies.clock(),
        scanOrigin: scanOrigin ?? new URL(first).origin,
      };
      evidence.push(
        makeHtmlEvidence(summaryContext, "", {
          recordType: "scan",
          origin: scanOrigin ? redactHtmlUrl(`${scanOrigin}/`) : null,
          pagesAttempted: attempted,
          pagesObserved: observed,
          pendingUrls: queue.size,
          queueTruncated,
          status: partial ? "partial" : "complete",
          reason,
        }),
      );
      return {
        evidence: contactFormCollectionEvidenceSchema.parse(evidence),
        coverage: "partial",
        limitations: [
          ...limitations,
          ...(reason ? [`Static collection limitation: ${reason}.`] : []),
          ...(robotsEnabled
            ? [
                "robots.txt evaluated before the homepage with the implemented RFC 9309 subset only; robots.txt is neither authentication nor proof of authorization.",
                ...(robotsBlockedCandidates > 0
                  ? [`robots_blocked_candidates: ${robotsBlockedCandidates}`]
                  : []),
                ...(reason?.startsWith("robots_")
                  ? [
                      "Robots.txt o la risposta HTTP del sito hanno impedito la raccolta: nessun contenuto è stato letto, non è espresso alcun giudizio sul sito e non è stato eseguito alcun nuovo tentativo automatico. Verificare manualmente.",
                    ]
                  : []),
              ]
            : []),
        ],
      };
    },
  };
}
