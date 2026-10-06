import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";

const require = createRequire(import.meta.url);
/** The TypeScript runtime the worker already uses for its own dev script and tests. */
const TSX_LOADER = pathToFileURL(require.resolve("tsx")).href;
const ENTRY = fileURLToPath(new URL("./check-entry.ts", import.meta.url));
const SRC_DIR = dirname(ENTRY);
/**
 * A Windows absolute path with forward slashes: tsx resolves that form as a path, while a
 * backslash path reads as the URL scheme `c:` and a `file://` main entry is resolved
 * relative to the current directory.
 */
const ENTRY_ARG = ENTRY.replace(/\\/g, "/");
const WORKER_DIR = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const ROOT_DIR = dirname(dirname(WORKER_DIR));

/**
 * Every opt-in the daemon branch reacts to, plus a closed port and a placeholder credential:
 * if a pool, a health server or a queue loop were reachable from the check, it could only
 * fail loudly or never terminate.
 */
const DAEMON_ENV: Record<string, string> = {
  WORKER_RUN_DAEMON: "true",
  SCAN_NETWORK_ENABLED: "true",
  SCAN_REPOSITORY: "postgresql",
  SCAN_API_ENABLED: "true",
  WORKER_HEALTH_ENABLED: "true",
  WORKER_HEALTH_PORT: "1",
  WORKER_CONCURRENCY: "7",
  SCAN_REQUESTS_PER_MINUTE: "99",
  DATABASE_URL: "postgresql://fixture:fixture@127.0.0.1:1/absent",
};

/** The same configuration as a local file, which the check must never read. */
const DAEMON_ENV_FILE = `${Object.entries(DAEMON_ENV)
  .map(([key, value]) => `${key}=${value}`)
  .join("\n")}\n`;

/**
 * Poisons every outbound primitive in the child process. It is installed with `--import`, so it
 * runs before the entrypoint: a connection attempt cannot succeed unnoticed, it throws.
 */
const GUARD_SOURCE = `import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

const deny = (name) => () => {
  throw new Error(\`offline guard: \${name} must not run during worker:check\`);
};

net.connect = deny("net.connect");
net.createConnection = deny("net.createConnection");
net.Socket.prototype.connect = deny("net.Socket#connect");
http.request = deny("http.request");
http.get = deny("http.get");
https.request = deny("https.request");
https.get = deny("https.get");
tls.connect = deny("tls.connect");
dns.lookup = deny("dns.lookup");
dns.promises.lookup = deny("dns.promises.lookup");
`;

/** Control subject: it does exactly what the guard forbids, and must therefore fail. */
const CONTROL_SOURCE = `import net from "node:net";

net.connect({ port: 1, host: "127.0.0.1" });
`;

interface FixtureReport {
  application: string;
  process: string;
  status: string;
  catalogVersion: string;
  fixtureSummary: {
    counts: Record<string, number>;
    maxTechnicalRisk: string;
    hasUndetermined: boolean;
  };
  queueFixture: { status: string; phase: string; attempt: number; emptyQueue: boolean };
  htmlFixture: {
    catalogVersion: string;
    evaluations: { ruleId: string; outcome: string }[];
    evaluationSummary: { counts: Record<string, number> };
    evidenceCount: number;
    summary: { recordType?: string; status?: string; pagesAttempted?: number };
  };
  concurrency: number;
  requestsPerMinute: number;
  limits: Record<string, number>;
}

let fixtures: { dir: string; guard: string; control: string; daemon: string };
let baseline: FixtureReport;
let baselineStdout: string;

/**
 * Ambient worker, network and database variables are removed, so each case sees only what it
 * sets itself and the suite behaves identically on every machine.
 */
function childEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !/^(SCAN_|WORKER_|PG|DATABASE_|TEST_DATABASE_)/.test(key)) {
      env[key] = value;
    }
  }
  return { ...env, ...overrides };
}

function spawnNode(cwd: string, env: NodeJS.ProcessEnv, args: string[]) {
  return spawnSync(process.execPath, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });
}

/** Runs the hermetic check as a child process, with the offline guard installed by default. */
function runCheck(cwd: string, overrides: Record<string, string> = {}, guard = true) {
  const preloads = guard ? [TSX_LOADER, pathToFileURL(fixtures.guard).href] : [TSX_LOADER];
  return spawnNode(
    cwd,
    childEnv(overrides),
    preloads.flatMap((module) => ["--import", module]).concat(ENTRY_ARG),
  );
}

/** A run that did not terminate on its own is a failure, not something to work around. */
function report(result: ReturnType<typeof spawnNode>): FixtureReport {
  expect(result.error, "the child process must start").toBeUndefined();
  expect(result.stderr, "the hermetic check writes to stderr").toBe("");
  expect(result.status, "the hermetic check must exit 0 on its own").toBe(0);
  return JSON.parse(result.stdout.trim()) as FixtureReport;
}

function scripts(manifest: string): Record<string, string> {
  const parsed = JSON.parse(readFileSync(manifest, "utf8")) as {
    scripts?: Record<string, string>;
  };
  return parsed.scripts ?? {};
}

/** Comments are removed first, so prose that merely mentions `.env` is never read as code. */
function withoutComments(source: string): string {
  const chars: string[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source.charAt(index);
    const next = source.charAt(index + 1);
    if (char === "/" && next === "/") {
      while (index < source.length && source.charAt(index) !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (
        index < source.length &&
        `${source.charAt(index)}${source.charAt(index + 1)}` !== "*/"
      ) {
        index += 1;
      }
      index += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      const quote = char;
      chars.push(quote);
      index += 1;
      while (index < source.length && source.charAt(index) !== quote) {
        if (source.charAt(index) === "\\") {
          chars.push(source.charAt(index));
          index += 1;
        }
        chars.push(source.charAt(index));
        index += 1;
      }
      chars.push(quote);
      index += 1;
      continue;
    }
    chars.push(char);
    index += 1;
  }
  return chars.join("");
}

const SPECIFIER = /(?:from\s*|import\s*\(\s*)["']([^"']+)["']/g;

/** The modules the entrypoint can load, followed through relative imports only. */
function importGraph(entry: string) {
  const sources = new Map<string, string>();
  const external = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop();
    if (file === undefined || sources.has(file)) continue;
    const source = withoutComments(readFileSync(file, "utf8"));
    sources.set(file, source);
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      if (!specifier.startsWith(".")) {
        external.add(specifier);
        continue;
      }
      const target = join(dirname(file), specifier).replace(/\.js$/, ".ts");
      if (existsSync(target)) pending.push(target);
      else external.add(specifier);
    }
  }
  return { sources, external: [...external] };
}

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "worker-check-"));
  const guard = join(dir, "guard.mjs");
  const control = join(dir, "control.mjs");
  const daemon = join(dir, "daemon-cwd");
  writeFileSync(guard, GUARD_SOURCE);
  writeFileSync(control, CONTROL_SOURCE);
  mkdirSync(daemon);
  writeFileSync(join(daemon, ".env"), DAEMON_ENV_FILE);
  fixtures = { dir, guard, control, daemon };
}, 60_000);

beforeAll(() => {
  const result = runCheck(ROOT_DIR);
  baselineStdout = result.stdout;
  baseline = report(result);
}, 60_000);

afterAll(() => {
  rmSync(fixtures.dir, { recursive: true, force: true });
});

describe("hermetic worker check", () => {
  it("stays offline and terminates when the working directory holds a daemon .env", () => {
    expect(report(runCheck(fixtures.daemon))).toEqual(baseline);
  }, 60_000);

  it("ignores daemon, network, health and database variables set in the process environment", () => {
    const result = runCheck(fixtures.daemon, DAEMON_ENV);
    expect(report(result)).toEqual(baseline);
    // The report carries the documented defaults, not the values this process was given.
    expect(result.stdout).toBe(baselineStdout);
    expect(JSON.parse(result.stdout)).toMatchObject({ concurrency: 2, requestsPerMinute: 10 });
  }, 60_000);

  it("produces the same bytes from the repository root and from the worker directory", () => {
    const fromRoot = runCheck(ROOT_DIR);
    const fromWorker = runCheck(WORKER_DIR);
    expect(report(fromWorker)).toEqual(report(fromRoot));
    expect(fromWorker.stdout).toBe(fromRoot.stdout);
    expect(fromRoot.stdout).toBe(baselineStdout);
  }, 60_000);

  it("proves the offline guard is live, so its silence means something", () => {
    const result = spawnNode(fixtures.dir, childEnv(), [
      "--import",
      pathToFileURL(fixtures.guard).href,
      fixtures.control.replace(/\\/g, "/"),
    ]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("offline guard: net.connect");
  });

  it("keeps the offline fixture, the published catalog and the limits unchanged", () => {
    expect(baseline.status).toBe("local_fixture_evaluated_no_scan");
    expect(baseline.application).toBe("site-compliance-scanner");
    expect(baseline.process).toBe("worker");
    expect(baseline.catalogVersion).toBe("1.0.0");
    expect(baseline.fixtureSummary).toMatchObject({
      counts: {
        no_concern_observed: 4,
        potential_concern: 0,
        inconclusive: 0,
        not_applicable: 0,
        manual_review_required: 0,
        technical_error: 0,
      },
      maxTechnicalRisk: "none_detected",
      hasUndetermined: false,
    });
    expect(baseline.queueFixture).toEqual({
      status: "partial",
      phase: "completed",
      attempt: 1,
      emptyQueue: true,
    });
    expect(baseline.htmlFixture.catalogVersion).toBe("1.4.0");
    expect(baseline.htmlFixture.evaluations).toHaveLength(17);
    const byPrefix = (prefix: string) =>
      baseline.htmlFixture.evaluations.filter((item) => item.ruleId.startsWith(prefix)).length;
    expect(
      ["document.", "consent.", "business.", "contact-form."].map((prefix) => byPrefix(prefix)),
    ).toEqual([4, 4, 4, 5]);
    expect(baseline.htmlFixture.summary).toMatchObject({
      recordType: "scan",
      status: "complete",
      pagesAttempted: 2,
    });
    expect(baseline.htmlFixture.evidenceCount).toBe(23);
    expect(baseline.limits).toEqual(DEFAULT_SCAN_LIMITS);
  });

  it("proves the graph detector fires on the daemon entrypoint", () => {
    const graph = importGraph(join(SRC_DIR, "index.ts"));
    const internal = [...graph.sources.keys()].map((file) =>
      relative(SRC_DIR, file).replace(/\\/g, "/"),
    );
    expect(internal).toEqual(expect.arrayContaining(["daemon.ts", "health.ts"]));
    expect(graph.external).toContain("node:process");
    expect([...graph.sources.values()].join("\n")).toMatch(/\bloadEnvFile\b/);
  });

  it("cannot reach a daemon, a pool, a socket or .env from its import graph", () => {
    const graph = importGraph(ENTRY);
    const internal = [...graph.sources.keys()].map((file) =>
      relative(SRC_DIR, file).replace(/\\/g, "/"),
    );
    expect(internal).toContain("check-entry.ts");
    expect(
      internal.filter((file) =>
        /^(daemon|health|executor|loop|one-shot|postgres-once|index)\.ts$/.test(file),
      ),
    ).toEqual([]);

    // The whole external boundary of the check: a new entry here is a deliberate decision.
    expect([...graph.external].sort()).toEqual([
      "@site-compliance/database",
      "@site-compliance/scanner-core",
      "@site-compliance/scanner-core/application",
      "@site-compliance/scanner-core/business",
      "@site-compliance/scanner-core/consent",
      "@site-compliance/scanner-core/contact-form",
      "@site-compliance/scanner-core/html",
      "@site-compliance/scanner-core/transport",
      "@site-compliance/shared",
      "node:crypto",
    ]);

    for (const [file, source] of graph.sources) {
      expect(`${file}: ${source}`).not.toMatch(/\bloadEnvFile\b/);
      expect(`${file}: ${source}`).not.toMatch(/["'`]\.env/);
    }
  });

  it("keeps the check and the daemon on separate entrypoints", () => {
    const worker = scripts(join(WORKER_DIR, "package.json"));
    const root = scripts(join(ROOT_DIR, "package.json"));
    expect(worker["worker:check"]).toBe("node dist/check-entry.js");
    // The daemon entrypoint and the interactive paths are untouched.
    expect(worker["start"]).toBe("node dist/index.js");
    expect(worker["dev"]).toBe("tsx watch src/index.ts");
    expect(worker["one-shot"]).toBe("node dist/one-shot-entry.js");
    // The root command delegates to the worker script, never to `start`.
    expect(root["worker:check"]).toContain("--filter @site-compliance/worker worker:check");
    expect(root["worker:check"]).not.toContain("start");
  });

  it("imports the entrypoint once, printing one report and nothing else", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exitCode = process.exitCode;
    const signals = ["SIGINT", "SIGTERM"] as const;
    const listeners = signals.map((signal) => process.listenerCount(signal));
    try {
      await import("./check-entry.js");
      expect(info).toHaveBeenCalledTimes(1);
      expect(error).not.toHaveBeenCalled();
      const printed = info.mock.calls.at(0)?.at(0);
      expect(printed).toBeTypeOf("string");
      expect(JSON.parse(String(printed))).toEqual(baseline);
      // No shutdown handler and no failure code: the check is not a daemon.
      expect(process.exitCode).toBe(exitCode);
      expect(signals.map((signal) => process.listenerCount(signal))).toEqual(listeners);
    } finally {
      info.mockRestore();
      error.mockRestore();
    }
  });
});
