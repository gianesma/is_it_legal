import { describe, expect, it } from "vitest";
import { SecureHttpUrl, SecureTransportError } from "../transport/index.js";
import type { SecureHttpTransport } from "../transport/index.js";
import {
  decodePercentOctetsForRobots,
  fetchRobotsPolicy,
  parseRobotsRules,
  ROBOTS_LIMITS,
  robotsAllows,
  userAgentToken,
} from "./robots.js";
import type { RobotsRule } from "./robots.js";

const token = "site-compliance-scanner";

const rule = (pattern: string, allow = false): RobotsRule => {
  const anchored = pattern.endsWith("$");
  return {
    pattern,
    allow,
    segments: (anchored ? pattern.slice(0, -1) : pattern).split("*"),
    anchored,
  };
};

describe("robots rule parsing (RFC 9309 semantics)", () => {
  it("extracts the product token of a User-Agent", () => {
    expect(userAgentToken("site-compliance-scanner/0.1.0 (+https://example.com/info)")).toBe(token);
    expect(userAgentToken("OTHER-PRODUCT/1.0")).toBe("other-product");
  });
  it("selects the specific group and the wildcard group with case-insensitive directives", () => {
    const rules = parseRobotsRules(
      [
        "USER-AGENT: googlebot",
        "DISALLOW: /internal",
        "",
        "user-agent: *",
        "Disallow: /public-temp",
        "",
        "User-agent: SITE-COMPLIANCE-SCANNER",
        "disallow: /private",
      ].join("\n"),
      token,
    );
    expect(rules).toEqual([rule("/public-temp"), rule("/private")]);
  });
  it("merges multiple user-agent groups for the same token", () => {
    const rules = parseRobotsRules(
      [
        "User-agent: site-compliance-scanner",
        "Disallow: /one",
        "User-agent: site-compliance-scanner",
        "Allow: /one/public",
        "User-agent: other",
        "Disallow: /other",
      ].join("\n"),
      token,
    );
    expect(rules).toEqual([rule("/one"), rule("/one/public", true)]);
  });
  it("starts a comment at any raw # per the RFC ABNF and keeps %23 literal", () => {
    const rules = parseRobotsRules(
      [
        "# full line comment",
        "User-agent: *",
        "Disallow: /x # inline comment after whitespace",
        "Disallow: /x#y", // comment without preceding whitespace (EOL = *WS [comment] NL)
        "Disallow:/a#immediate", // comment right after the pattern
        "Disallow: /x%23y", // percent-encoded # stays a literal pattern octet
        "Sitemap: https://secret.example/sitemap.xml",
        "Crawl-delay: 5",
      ].join("\n"),
      token,
    );
    expect(rules).toEqual([rule("/x"), rule("/x"), rule("/a"), rule("/x%23y")]);
    // The literal %23 pattern matches only the percent-encoded path octet.
    expect(robotsAllows("/x%23y", rules)).toBe(false);
    expect(robotsAllows("/x", rules)).toBe(false);
    expect(robotsAllows("/other", rules)).toBe(true);
  });
  it("matches raw non-ASCII pattern octets against their percent-encoded URI form", () => {
    // RFC 9309 §2.2.1: non-ASCII octets are percent-encoded on both sides prior to comparison.
    const rules = parseRobotsRules("User-agent: *\nDisallow: /café\n", token);
    expect(rules[0]?.pattern).toBe("/caf%C3%A9");
    expect(robotsAllows("/caf%C3%A9/menu", rules)).toBe(false);
    expect(robotsAllows("/caf%C3%A9", rules)).toBe(false);
  });
  it("applies the RFC percent-encoding normalization without speculative equivalences", () => {
    // %41 is unreserved ASCII: decoded on both sides; case stays case-sensitive.
    expect(decodePercentOctetsForRobots("/%41dmin")).toBe("/Admin");
    // Reserved octets stay encoded on both sides.
    expect(decodePercentOctetsForRobots("/foo%23bar")).toBe("/foo%23bar");
    expect(decodePercentOctetsForRobots("/a%2Fb")).toBe("/a%2Fb");
    // Non-ASCII octets are never decoded.
    expect(decodePercentOctetsForRobots("/caf%C3%A9")).toBe("/caf%C3%A9");
    const rules = parseRobotsRules(
      "User-agent: *\nDisallow: /%41dmin\nDisallow: /foo%23bar\nDisallow: /caf%C3%A9\n".trim(),
      token,
    );
    expect(robotsAllows("/Admin/x", rules)).toBe(false);
    expect(robotsAllows("/admin/x", rules)).toBe(true);
    expect(robotsAllows("/foo%23bar/x", rules)).toBe(false);
    expect(robotsAllows("/caf%C3%A9/menu", rules)).toBe(false);
  });
  it("fails closed on control characters, malformed percent-encoding and missing separators", () => {
    expect(() => parseRobotsRules("User-agent: *\nDisallow: /\u0000bad", token)).toThrow(
      "Malformed robots.txt",
    );
    expect(() => parseRobotsRules("User-agent: *\nDisallow: /%zz", token)).toThrow(
      "Malformed robots.txt",
    );
    expect(() => parseRobotsRules("User-agent: *\nno-separator-here", token)).toThrow(
      "Malformed robots.txt",
    );
    expect(parseRobotsRules("User-agent: *", token)).toEqual([]);
  });
  it("fails closed when byte, line, rule, pattern or complexity limits are exceeded", () => {
    expect(() => parseRobotsRules("x".repeat(ROBOTS_LIMITS.maxBytes + 1), token)).toThrow(
      "Malformed robots.txt",
    );
    expect(() =>
      parseRobotsRules(
        `User-agent: *\nDisallow: ${"/".padEnd(ROBOTS_LIMITS.maxLineBytes + 1, "x")}`,
        token,
      ),
    ).toThrow("Malformed robots.txt");
    const manyRules = [
      "User-agent: *",
      ...Array.from({ length: ROBOTS_LIMITS.maxRules + 1 }, (_, index) => `Disallow: /r${index}`),
    ];
    expect(() => parseRobotsRules(manyRules.join("\n"), token)).toThrow("Malformed robots.txt");
    expect(() =>
      parseRobotsRules(
        `User-agent: *\nDisallow: /${"x".repeat(ROBOTS_LIMITS.maxPatternBytes)}`,
        token,
      ),
    ).toThrow("Malformed robots.txt");
    expect(() =>
      parseRobotsRules(
        `User-agent: *\nDisallow: /${"*".repeat(ROBOTS_LIMITS.maxSegments)}x`,
        token,
      ),
    ).toThrow("Malformed robots.txt");
  });
  it("accepts the RFC 500 KiB parsing limit and ignores comment lines of any length", () => {
    // Exactly 512000 bytes of valid text parse; long comment lines are discarded per line,
    // never accumulated, and never trip the line limit (only the directive part counts).
    const header = "User-agent: *\nDisallow: /x\n";
    const padding = "#" + "y".repeat(ROBOTS_LIMITS.maxBytes - header.length - 1);
    const rules = parseRobotsRules(header + padding, token);
    expect(rules).toEqual([rule("/x")]);
    expect(robotsAllows("/x", rules)).toBe(false);
  });
});

describe("robots path evaluation (RFC 9309 matching)", () => {
  it("matches wildcards anywhere, including empty and multiple wildcards", () => {
    const rules = parseRobotsRules(
      ["User-agent: *", "Disallow: /a*b", "Disallow: /c*d*e", "Disallow: /f**g"].join("\n"),
      token,
    );
    expect(robotsAllows("/axb", rules)).toBe(false);
    expect(robotsAllows("/ab", rules)).toBe(false);
    expect(robotsAllows("/axxxb", rules)).toBe(false);
    // The pattern matches the beginning of the path: "/c*d*e" cannot match "/acde".
    expect(robotsAllows("/acde", rules)).toBe(true);
    expect(robotsAllows("/c-1-d-2-e", rules)).toBe(false);
    expect(robotsAllows("/fgg", rules)).toBe(false);
    expect(robotsAllows("/fg", rules)).toBe(false);
    expect(robotsAllows("/other", rules)).toBe(true);
  });
  it("anchors the final dollar to the end of the path", () => {
    const rules = parseRobotsRules(
      ["User-agent: *", "Disallow: /page$", "Disallow: /x*$"].join("\n"),
      token,
    );
    expect(robotsAllows("/page", rules)).toBe(false);
    expect(robotsAllows("/page/child", rules)).toBe(true);
    expect(robotsAllows("/x", rules)).toBe(false);
    expect(robotsAllows("/x123", rules)).toBe(false);
    // The `*` before `$` matches any characters, slash included (§5.1), up to the end.
    expect(robotsAllows("/x123/child", rules)).toBe(false);
    expect(robotsAllows("/y123", rules)).toBe(true);
  });
  it("applies longest-match precedence with Allow winning ties", () => {
    const rules = parseRobotsRules(
      [
        "User-agent: *",
        "Disallow: /docs",
        "Allow: /docs/public",
        "Disallow: /docs/public/private",
      ].join("\n"),
      token,
    );
    expect(robotsAllows("/", rules)).toBe(true);
    expect(robotsAllows("/docs", rules)).toBe(false);
    expect(robotsAllows("/docs/public", rules)).toBe(true);
    expect(robotsAllows("/docs/public/page", rules)).toBe(true);
    expect(robotsAllows("/docs/public/private/x", rules)).toBe(false);
    const tie = parseRobotsRules(
      ["User-agent: *", "Disallow: /tie", "Allow: /tie"].join("\n"),
      token,
    );
    expect(robotsAllows("/tie", tie)).toBe(true);
    expect(robotsAllows("/tie/more", tie)).toBe(true);
  });
  it("never blocks on an empty Disallow and treats empty paths as the root", () => {
    const rules = parseRobotsRules(
      ["User-agent: *", "Disallow:", "Disallow: /temp"].join("\n"),
      token,
    );
    expect(robotsAllows("", rules)).toBe(true);
    expect(robotsAllows("/temp", rules)).toBe(false);
  });
  it("completes deterministically on adversarial inputs without unbounded work", () => {
    const hostile = `User-agent: *\nDisallow: ${"/*a".repeat(ROBOTS_LIMITS.maxSegments - 2)}*\n`;
    const rules = parseRobotsRules(hostile, token);
    const longPath = "/" + "x".repeat(64 * 1024);
    expect(robotsAllows(longPath, rules)).toBe(robotsAllows(longPath, rules));
    expect(() => parseRobotsRules(`${"*".repeat(ROBOTS_LIMITS.maxSegments)}`, token)).toThrow();
  });
  it("resolves repeated segments completely, without greedy false allow/deny (differential regressions)", () => {
    const rules = parseRobotsRules(
      ["User-agent: *", "Disallow: *a*a", "Disallow: /a*a$"].join("\n"),
      token,
    );
    // "*a*a": leading wildcard, repeated literal, needs two "a"s.
    expect(robotsAllows("/aa", rules)).toBe(false);
    expect(robotsAllows("/a", rules)).toBe(true);
    // "/a*a$": anchored repeated literal spanning the whole path; the old greedy
    // matcher false-allowed "/a" (its backward pass ignored the missing second literal).
    expect(robotsAllows("/aba", rules)).toBe(false);
    expect(robotsAllows("/a", rules)).toBe(true);
    expect(robotsAllows("/ab", rules)).toBe(true);
    // A later occurrence of a literal can be the only valid one.
    const later = parseRobotsRules(
      ["User-agent: *", "Disallow: /a*b", "Disallow: /a*b*b$"].join("\n"),
      token,
    );
    expect(robotsAllows("/axb", later)).toBe(false);
    expect(robotsAllows("/axbxb", later)).toBe(false); // second "b" is the suffix of the anchored rule
    expect(robotsAllows("/axbx", later)).toBe(false); // unanchored /a*b still matches
    expect(robotsAllows("/bx", later)).toBe(true);
  });
  it("fails closed (blocks) on candidates beyond the path and matching-work limits", () => {
    const rules = parseRobotsRules("User-agent: *\nDisallow: /x\n", token);
    expect(robotsAllows("/x" + "y".repeat(ROBOTS_LIMITS.maxPathBytes), rules)).toBe(false);
    // A-priori work budget: many rules with many segments against a long path exceed it.
    const wide = parseRobotsRules(
      [
        "User-agent: *",
        ...Array.from(
          { length: 70 },
          () => `Disallow: ${"/*a".repeat(ROBOTS_LIMITS.maxSegments - 2)}`,
        ),
      ].join("\n"),
      token,
    );
    expect(wide).toHaveLength(70);
    expect(robotsAllows("/" + "x".repeat(ROBOTS_LIMITS.maxPathBytes), wide)).toBe(false);
    expect(robotsAllows("/x", wide)).toBe(true);
  });
});

function stubTransport(
  respond: (input: {
    url: { href: string };
    allowRedirect: ((target: SecureHttpUrl) => boolean) | undefined;
  }) => { statusCode: number; contentType: string; body: string },
): SecureHttpTransport {
  return {
    async request(input) {
      const outcome = respond({
        url: input.url,
        allowRedirect: input.allowRedirect,
      });
      const isRedirect = [301, 302, 303, 307, 308].includes(outcome.statusCode);
      if (isRedirect) {
        const target = new URL(outcome.body, input.url.href);
        if (input.allowRedirect && input.allowRedirect(SecureHttpUrl.parse(target.href)) !== true)
          throw new SecureTransportError("redirect_policy_blocked");
        throw new SecureTransportError("redirect_limit");
      }
      const body = Buffer.from(outcome.body, "utf8");
      input.consumeDocument?.({
        finalUrl: SecureHttpUrl.parse(input.url.href),
        statusCode: outcome.statusCode,
        contentType: outcome.contentType,
        charset: "utf-8",
        bytesRead: body.length,
        bodySha256: "0".repeat(64),
        body,
      });
      return {
        requestedUrl: input.url.href,
        finalUrl: input.url.href,
        startedAt: "2026-09-21T09:00:00.000Z",
        finishedAt: "2026-09-21T09:00:00.000Z",
        bytesRead: body.length,
        hops: [],
      };
    },
  };
}

const base = {
  origin: "https://example.com",
  userAgent: `${token}/0.1.0`,
  signal: new AbortController().signal,
};

describe("robots fetch policy", () => {
  it("allows the scan on 404/410 and parses a plain-text policy on 200", async () => {
    for (const statusCode of [404, 410]) {
      const policy = await fetchRobotsPolicy({
        ...base,
        transport: stubTransport(() => ({ statusCode, contentType: "text/plain", body: "" })),
      });
      expect(policy).toEqual({ status: "allowed", rules: [] });
    }
    const allowed = await fetchRobotsPolicy({
      ...base,
      transport: stubTransport(() => ({
        statusCode: 200,
        contentType: "text/plain",
        body: "User-agent: *\nDisallow: /private\n",
      })),
    });
    expect(allowed).toMatchObject({ status: "allowed" });
    if (allowed.status !== "allowed") throw new Error("Expected allowed");
    expect(robotsAllows("/private/x", allowed.rules)).toBe(false);
  });
  it("blocks prudently on 401/403/429 without retry", async () => {
    for (const [statusCode, reason] of [
      [401, "robots_http_401"],
      [403, "robots_http_403"],
      [429, "robots_http_429"],
    ] as const) {
      const policy = await fetchRobotsPolicy({
        ...base,
        transport: stubTransport(() => ({ statusCode, contentType: "text/plain", body: "" })),
      });
      expect(policy).toEqual({ status: "blocked", reason });
    }
  });
  it("fails closed on 5xx, timeout, invalid UTF-8 and non-plain media types", async () => {
    const serverError = await fetchRobotsPolicy({
      ...base,
      transport: stubTransport(() => ({ statusCode: 500, contentType: "text/plain", body: "" })),
    });
    expect(serverError).toEqual({ status: "error", reason: "robots_http_5xx" });
    const timeout = await fetchRobotsPolicy({
      ...base,
      transport: {
        request: async () => {
          throw new SecureTransportError("timeout");
        },
      },
    });
    expect(timeout).toEqual({ status: "error", reason: "robots_timeout" });
    const wrongType = await fetchRobotsPolicy({
      ...base,
      transport: stubTransport(() => ({
        statusCode: 200,
        contentType: "text/html",
        body: "<p>x</p>",
      })),
    });
    expect(wrongType).toEqual({ status: "error", reason: "robots_malformed" });
    const invalidUtf8 = await fetchRobotsPolicy({
      ...base,
      transport: {
        request: async (input) => {
          input.consumeDocument?.({
            finalUrl: SecureHttpUrl.parse("https://example.com/robots.txt"),
            statusCode: 200,
            contentType: "text/plain",
            charset: "utf-8",
            bytesRead: 6,
            bodySha256: "0".repeat(64),
            body: new Uint8Array([0x55, 0x73, 0x65, 0x72, 0xff, 0x21]),
          });
          return {
            requestedUrl: "https://example.com/robots.txt",
            finalUrl: "https://example.com/robots.txt",
            startedAt: "2026-09-21T09:00:00.000Z",
            finishedAt: "2026-09-21T09:00:00.000Z",
            bytesRead: 6,
            hops: [],
          };
        },
      },
    });
    expect(invalidUtf8).toEqual({ status: "error", reason: "robots_malformed" });
  });
  it("revalidates redirects against the origin before following them", async () => {
    const policy = await fetchRobotsPolicy({
      ...base,
      transport: stubTransport(() => ({
        statusCode: 302,
        contentType: "text/plain",
        body: "https://evil.example/robots.txt",
      })),
    });
    expect(policy).toEqual({ status: "error", reason: "robots_redirect_blocked" });
  });
});
