import { readFile } from "node:fs/promises";
import {
  parseOneShotEnv,
  parsePostgresEnv,
  parsePublicHttpUrl,
  scanSubmissionSchema,
  targetMarketSchema,
} from "@site-compliance/shared";
import type { ScanRepository } from "@site-compliance/database";
import type { ScanSubmission, TargetMarket } from "@site-compliance/shared";
import { createScanApplication } from "@site-compliance/scanner-core/application";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import { createStaticHtmlCollector } from "@site-compliance/scanner-core/html";
import {
  createSecureHttpTransport,
  SecureTransportError,
} from "@site-compliance/scanner-core/transport";
import type { SecureHttpTransport, SecureHttpUrl } from "@site-compliance/scanner-core/transport";
import { narrowScanLimits } from "@site-compliance/scanner-core";
import type { ScanLimits } from "@site-compliance/scanner-core";
import { evaluateCollectedEvidence } from "./evaluate.js";

export type ParsedOneShotEnv = ReturnType<typeof parseOneShotEnv>;

/** The published catalog the one-shot command resolves, evaluates and persists with. */
export const ONE_SHOT_CATALOG_VERSION = "1.4.0" as const;

/**
 * Single controlled Internet scan budgets: the tightest values the published transport accepts,
 * each validated as narrowing-only against the default limits. Concurrency stays 1, there is no
 * automatic retry and the whole session expires after 30 seconds.
 */
export const ONE_SHOT_LIMITS: ScanLimits = narrowScanLimits({
  maxRedirects: 5,
  maxResponseBytes: 1 * 1024 * 1024,
  maxTotalResponseBytes: 3 * 1024 * 1024,
  requestTimeoutMs: 10_000,
  scanTimeoutMs: 30_000,
  maxPages: 3,
  maxRequests: 10,
  maxConcurrentRequestsPerScan: 1,
});

export interface OneShotLogger {
  info(event: string, fields: Record<string, unknown>): void;
}

const HOSTNAME_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** Exact comparison only: lowercase, single trailing dot removed. No wildcards, no ports. */
export function normalizeOneShotHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, "");
}

/** Strict JSON array of exact hostnames; a missing or invalid file always fails closed. */
export async function loadOneShotAllowlist(
  path: string,
  read: (file: string) => Promise<string> = (file) => readFile(file, "utf8"),
): Promise<ReadonlySet<string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await read(path));
  } catch {
    throw new Error("One-shot allowlist file is missing or invalid");
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 50)
    throw new Error("One-shot allowlist must contain between 1 and 50 hostnames");
  const hosts = new Set<string>();
  for (const entry of parsed) {
    if (typeof entry !== "string") throw new Error("One-shot allowlist hostname is invalid");
    const hostname = normalizeOneShotHostname(entry);
    if (!HOSTNAME_PATTERN.test(hostname)) throw new Error("One-shot allowlist hostname is invalid");
    hosts.add(hostname);
  }
  return hosts;
}

/** HTTPS only, no credentials, no query or fragment, and an exact allowlist match. */
export function validateOneShotTarget(input: string, allowlist: ReadonlySet<string>): string {
  const url = new URL(parsePublicHttpUrl(input));
  if (url.protocol !== "https:")
    throw new Error("One-shot scan requires an HTTPS URL without credentials");
  if (url.search) throw new Error("One-shot scan rejects query strings");
  if (!allowlist.has(normalizeOneShotHostname(url.hostname)))
    throw new Error("Hostname is not in the one-shot allowlist");
  return url.href;
}

/** The declared markets as codes, in the declared order: nothing is added or completed. */
function oneShotMarketLabels(markets: readonly TargetMarket[]): string[] {
  return markets.map((market) =>
    market.kind === "country"
      ? market.countryCode
      : market.kind === "region"
        ? market.code
        : "worldwide",
  );
}

/**
 * A comma-separated list of ISO 3166-1 alpha-2 codes or the single `worldwide` token, each
 * validated by the shared target-market schema. No default, no derivation from the URL or the
 * domain and no external lookup: an empty list, an unknown token or a malformed code fails here.
 */
export function oneShotTargetMarkets(declared: string): TargetMarket[] {
  const tokens = declared.split(",").map((token) => token.trim());
  if (tokens.some((token) => token === "")) throw new Error("One-shot target markets are invalid");
  return tokens.map((token) => {
    const parsed = targetMarketSchema.safeParse(
      token === "worldwide" ? { kind: "worldwide" } : { kind: "country", countryCode: token },
    );
    if (!parsed.success) throw new Error("One-shot target markets are invalid");
    return parsed.data;
  });
}

/**
 * The declared submission: URL, legal seat and target markets come only from the local
 * configuration, and are resolved by the same schema the POST API and the application use, so
 * `worldwide` keeps the shared semantics and its incompatibilities. Nothing is defaulted or
 * inferred — from the domain, from the collected content or from any external search — and an
 * absent or invalid declaration fails here, before DNS, PostgreSQL and the network.
 */
export function oneShotSubmission(env: ParsedOneShotEnv): ScanSubmission {
  const parsed = scanSubmissionSchema.safeParse({
    url: env.SCAN_ONE_SHOT_URL,
    operatorCountry: env.SCAN_ONE_SHOT_OPERATOR_COUNTRY,
    targetMarkets: oneShotTargetMarkets(env.SCAN_ONE_SHOT_TARGET_MARKETS),
    catalogVersion: ONE_SHOT_CATALOG_VERSION,
  });
  if (!parsed.success) {
    // Field names only: a declared value never reaches an error message.
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid one-shot submission fields: ${fields.join(", ")}`);
  }
  return parsed.data;
}

/**
 * Only the final label survives. The host is a declaration of the operator, but it is still not
 * printed in full in a configuration summary, and it is never resolved or searched externally.
 */
export function redactOneShotHostname(hostname: string): string {
  const normalized = normalizeOneShotHostname(hostname);
  return normalized.includes(".") ? normalized.replace(/^.*\./, "***.") : "***";
}

function assertOneShotGuards(env: ParsedOneShotEnv): void {
  if (env.NODE_ENV === "production") throw new Error("One-shot scan is not allowed in production");
  if (!env.SCAN_ONE_SHOT) throw new Error("One-shot scan requires SCAN_ONE_SHOT=true");
  if (!env.SCAN_NETWORK_ENABLED)
    throw new Error("One-shot scan requires SCAN_NETWORK_ENABLED=true");
}

/** Every request and every redirect destination must be an HTTPS hostname of the allowlist;
 * the wrapped transport keeps enforcing the complete SSRF policy independently. */
export function createAllowlistRestrictedTransport(
  inner: SecureHttpTransport,
  allowlist: ReadonlySet<string>,
): SecureHttpTransport {
  const allowed = (href: string) => {
    const target = new URL(href);
    return target.protocol === "https:" && allowlist.has(normalizeOneShotHostname(target.hostname));
  };
  return {
    async request(input) {
      if (!allowed(input.url.href)) throw new SecureTransportError("unsafe_url");
      const original = input.allowRedirect;
      const allowRedirect =
        original === undefined
          ? (target: SecureHttpUrl) => allowed(target.href)
          : (target: SecureHttpUrl) => allowed(target.href) && original(target) === true;
      return inner.request({ ...input, allowRedirect });
    },
  };
}

export interface OneShotExecutorDependencies {
  clock: () => string;
  allowlist: ReadonlySet<string>;
  /** Test seam only; the command supplies the real secure transport session. */
  createTransport: (limits: ScanLimits) => SecureHttpTransport;
  deadlineMs?: number;
  setTimeoutFn?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (handle: ReturnType<typeof setTimeout>) => void;
  /** Sanitized progress reporting; only the job id and the phase name leave the process. */
  onPhase?: (jobId: string, phase: "collecting_evidence" | "evaluating") => void;
}

/**
 * One scan, no retry: the collector runs with the one-shot budgets, the transport session
 * expires by itself and a wall-clock deadline aborts the collection as a belt. The report is
 * evaluated with the normal catalog 1.4.0 and persisted by the normal application.
 */
export function createOneShotExecutor(deps: OneShotExecutorDependencies): ScanExecutor {
  return {
    async execute(request, context) {
      await context.onPhase("collecting_evidence");
      deps.onPhase?.(context.jobId, "collecting_evidence");
      const controller = new AbortController();
      const timer = (deps.setTimeoutFn ?? setTimeout)(
        () => controller.abort(),
        deps.deadlineMs ?? ONE_SHOT_LIMITS.scanTimeoutMs,
      );
      const job = {
        id: context.jobId,
        request,
        status: "running" as const,
        createdAt: context.createdAt,
        startedAt: context.startedAt,
      };
      try {
        const transport = createAllowlistRestrictedTransport(
          deps.createTransport(ONE_SHOT_LIMITS),
          deps.allowlist,
        );
        const collector = createStaticHtmlCollector({
          clock: deps.clock,
          transport,
          limits: ONE_SHOT_LIMITS,
        });
        const collected = await collector.collect(job, controller.signal);
        await context.onPhase("evaluating");
        deps.onPhase?.(context.jobId, "evaluating");
        return evaluateCollectedEvidence({
          job: {
            ...job,
            status: collected.coverage === "complete" ? "completed" : "partial",
            finishedAt: deps.clock(),
          },
          evidence: collected.evidence,
          evaluatedAt: deps.clock(),
          limitations: collected.limitations,
          catalogVersion: ONE_SHOT_CATALOG_VERSION,
        });
      } finally {
        (deps.clearTimeoutFn ?? clearTimeout)(timer);
      }
    },
  };
}

export interface OneShotRepositoryContext {
  pool: { end(): Promise<void> };
  repository: ScanRepository;
}

export interface OneShotRunDependencies {
  input: unknown;
  logger: OneShotLogger;
  allowlistPath: string;
  /** Created lazily after configuration validation: nothing is opened for a refused scan. */
  createContext: (config: ReturnType<typeof parsePostgresEnv>) => OneShotRepositoryContext;
  readAllowlistFile?: (path: string) => Promise<string>;
  id: () => string;
  claimToken: () => string;
  clock: () => string;
  /** Test seam only; the command supplies the real secure transport session. */
  createTransport?: (limits: ScanLimits) => SecureHttpTransport;
}

/**
 * One-shot controlled scan through the normal queue, repository and catalog 1.4.0. The pool is
 * closed exactly once in finally, also when submission, execution or persistence fails. Logs
 * carry only the job id, phases, counts and sanitized codes: never a URL, body, header or value.
 */
export async function runOneShotControlScan(deps: OneShotRunDependencies) {
  const env = parseOneShotEnv(deps.input);
  assertOneShotGuards(env);
  // Declared geography first: a missing or invalid seat/market fails before the allowlist file is
  // read and long before any DNS, database or network use.
  const submission = oneShotSubmission(env);
  const allowlist = await loadOneShotAllowlist(deps.allowlistPath, deps.readAllowlistFile);
  validateOneShotTarget(submission.request.url, allowlist);
  const config = parsePostgresEnv(deps.input);
  const context = deps.createContext(config);
  try {
    const application = createScanApplication({
      repository: context.repository,
      executor: createOneShotExecutor({
        clock: deps.clock,
        allowlist,
        createTransport: deps.createTransport ?? ((limits) => createSecureHttpTransport(limits)),
        onPhase: (jobId, phase) => deps.logger.info("one_shot_phase", { jobId, phase }),
      }),
      id: deps.id,
      claimToken: deps.claimToken,
      clock: deps.clock,
    });
    // Exactly the resolved submission is submitted, persisted and evaluated: the request the
    // application stores, looks up for idempotency and reports on is this one.
    const submitted = await application.submit({
      ...submission.request,
      catalogVersion: submission.catalogVersion,
    });
    if (!submitted.ok) throw new Error("One-shot submission was refused");
    deps.logger.info("one_shot_submitted", {
      jobId: submitted.value.job.id,
      catalogVersion: submission.catalogVersion,
      status: "queued",
      // Declared codes only, never a host, a URL or the result of any lookup.
      operatorCountry: submission.request.operatorCountry,
      targetMarkets: oneShotMarketLabels(submission.request.targetMarkets),
    });
    const executed = await application.runNext();
    if (!executed.ok) {
      deps.logger.info("one_shot_failed", {
        jobId: submitted.value.job.id,
        phase: executed.error.phase,
        code: executed.error.code,
      });
      throw new Error("One-shot execution could not persist its result");
    }
    if (executed.value === null) throw new Error("One-shot job could not be claimed");
    const job = executed.value;
    if (job.status === "failed") {
      deps.logger.info("one_shot_failed", {
        jobId: job.id,
        phase: job.phase,
        code: job.error?.code ?? "internal_error",
      });
      return job;
    }
    const report = job.report;
    const evidenceCounts: Record<string, number> = {};
    for (const item of report?.evidence ?? [])
      evidenceCounts[item.collector.id] = (evidenceCounts[item.collector.id] ?? 0) + 1;
    deps.logger.info("one_shot_completed", {
      jobId: job.id,
      status: job.status,
      phase: job.phase,
      attempt: job.attempt,
      catalogVersion: job.catalogVersion,
      rules: report?.rules.length ?? 0,
      evaluations: report?.evaluations.length ?? 0,
      evidenceCounts,
      outcomeCounts: report?.evaluationRun?.summary.counts ?? {},
      maxTechnicalRisk: report?.evaluationRun?.summary.maxTechnicalRisk ?? null,
      hasUndetermined: report?.evaluationRun?.summary.hasUndetermined ?? false,
      requiresHumanReview: report?.evaluationRun?.summary.requiresHumanReview ?? false,
      limitationsCount: report?.limitations.length ?? 0,
      coverageWarningsCount: report?.evaluationRun?.coverageWarnings.length ?? 0,
    });
    return job;
  } finally {
    await context.pool.end();
  }
}

export interface OneShotDryRunDependencies {
  input: unknown;
  logger: OneShotLogger;
  allowlistPath: string;
  readAllowlistFile?: (path: string) => Promise<string>;
}

/**
 * Configuration check without any network, pool or repository: validates the opt-ins, the whole
 * declared submission — URL, legal seat, markets, catalog — the allowlist file, the resolved
 * target against it and the one-shot budgets. The dry run opens nothing.
 */
export async function dryRunOneShot(deps: OneShotDryRunDependencies) {
  const env = parseOneShotEnv(deps.input);
  assertOneShotGuards(env);
  const submission = oneShotSubmission(env);
  const allowlist = await loadOneShotAllowlist(deps.allowlistPath, deps.readAllowlistFile);
  validateOneShotTarget(submission.request.url, allowlist);
  const summary = {
    // The host is declared but never echoed in full, and no lookup is performed on it.
    hostname: redactOneShotHostname(new URL(submission.request.url).hostname),
    allowlistedHosts: allowlist.size,
    operatorCountry: submission.request.operatorCountry,
    targetMarkets: oneShotMarketLabels(submission.request.targetMarkets),
    catalogVersion: submission.catalogVersion,
    budgets: { ...ONE_SHOT_LIMITS },
  };
  deps.logger.info("one_shot_dry_run_ok", summary);
  return summary;
}
