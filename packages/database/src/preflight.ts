import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import {
  MIGRATION_EXPECTATIONS,
  parseAuthEnv,
  parseDatabaseEnv,
  parseOneShotEnv,
  parsePostgresEnv,
  parseRetentionEnv,
  parseTestDatabaseEnv,
  parseWebEnv,
  parseWorkerEnv,
} from "@site-compliance/shared";
import { loadMigrations } from "./migrations.js";
import type { Migration } from "./migrations.js";

/**
 * Provider-neutral production preflight, composed entirely from the shared environment
 * parsers and the packaged data. Read-only by construction: no pool, no network, no
 * mutation, and every message is sanitized — variable names, counts and file names only,
 * never values or credentials. The shared parsers already refuse (fail-closed) the
 * production invariants: repository PostgreSQL, rate limiting with the scan API, robots,
 * User-Agent with an HTTPS contact, pacing and the heartbeat/lease/cooldown coherence.
 */

export interface PreflightArea {
  area: string;
  status: "ok" | "warn" | "fail";
  details: string[];
}

function area(
  area: string,
  status: PreflightArea["status"],
  details: string[] = [],
): PreflightArea {
  return { area, status, details };
}

function sanitizedMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : "configurazione non valida";
}

function envString(input: unknown, key: string): string | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function hasKey(input: unknown, key: string): boolean {
  return (
    typeof input === "object" && input !== null && Object.prototype.hasOwnProperty.call(input, key)
  );
}

function safeParse<T>(name: string, parse: () => T): { result: PreflightArea; parsed: T | null } {
  try {
    const parsed = parse();
    return {
      result: area(name, "ok", [`${Object.keys(parsed as object).length} variabili valide`]),
      parsed,
    };
  } catch (error) {
    return { result: area(name, "fail", [sanitizedMessage(error)]), parsed: null };
  }
}

const ONE_SHOT_KEYS = [
  "SCAN_ONE_SHOT",
  "SCAN_ONE_SHOT_DRY_RUN",
  "SCAN_ONE_SHOT_URL",
  "SCAN_ONE_SHOT_ALLOWLIST",
  "SCAN_ONE_SHOT_OPERATOR_COUNTRY",
  "SCAN_ONE_SHOT_TARGET_MARKETS",
] as const;

/**
 * Validates the web, worker, database, retention, smoke/test and one-shot areas against the
 * shared schemas plus the cross-area relationships the schemas cannot express: the scan API
 * needs a valid PostgreSQL URL, the retention quota window must not end before the
 * rate-limit window, and the one-shot command is refused in production like at runtime.
 */
export function runEnvironmentPreflight(input: unknown): PreflightArea[] {
  const nodeEnv = envString(input, "NODE_ENV");
  const areas: PreflightArea[] = [];

  // Web: the full shared web schema, plus the documented scan-API dependency on PostgreSQL.
  const web = safeParse("web", () => parseWebEnv(input));
  if (web.parsed?.SCAN_API_ENABLED) {
    try {
      parsePostgresEnv(input);
    } catch (error) {
      web.result.status = "fail";
      web.result.details.push(
        `SCAN_API_ENABLED=true richiede DATABASE_URL valido: ${sanitizedMessage(error)}`,
      );
    }
  }
  areas.push(web.result);

  // Authentication: its own schema, and the only place the email provider is decided. The shared
  // schema already refuses the production invariants — with authentication on there, a real
  // provider is mandatory and it must carry both its credential and its sender — so this area
  // shows the operator the same rules the web applies when it composes, before anything is started.
  const auth = safeParse("auth", () => parseAuthEnv(input));
  if (auth.parsed) {
    if (!auth.parsed.AUTH_ENABLED) auth.result.details.push("disattivata: nessun requisito email");
    else if (auth.parsed.AUTH_EMAIL_PROVIDER !== "resend") {
      // Outside production this is a legal configuration that sends nothing: the API answers and
      // the code never arrives, which is a state the operator should see and not discover.
      auth.result.status = "warn";
      auth.result.details.push(
        "attiva senza invio: AUTH_EMAIL_PROVIDER non seleziona un fornitore, ogni consegna fallisce con no_provider",
      );
    }
  }
  areas.push(auth.result);

  // Worker: the full shared worker schema, including the production crawler-etiquette gate.
  const worker = safeParse("worker", () => parseWorkerEnv(input));
  if (
    nodeEnv === "production" &&
    worker.parsed &&
    (worker.parsed.WORKER_RUN_DAEMON || worker.parsed.SCAN_NETWORK_ENABLED) &&
    worker.parsed.SCAN_ORIGIN_COOLDOWN_MS === 0
  ) {
    worker.result.status = worker.result.status === "ok" ? "warn" : worker.result.status;
    worker.result.details.push(
      "SCAN_ORIGIN_COOLDOWN_MS=0 disabilita il cooldown globale tra scansioni della stessa origine",
    );
  }
  areas.push(worker.result);

  // Database: required for migrations, the persistent worker, retention and the scan API.
  const database = safeParse("database", () => parsePostgresEnv(input));
  if (
    database.result.status === "ok" &&
    nodeEnv === "production" &&
    envString(input, "DATABASE_SSL") !== "verify-full"
  )
    database.result.status = "warn";
  if (database.result.status === "warn")
    database.result.details.push(
      "DATABASE_SSL non è verify-full: verificare il TLS verso PostgreSQL",
    );
  areas.push(database.result);

  // Retention: the shared retention schema, plus the documented window relationship with
  // the rate-limit window (counters must never be deletable while a quota window is open).
  const retention = safeParse("retention", () => parseRetentionEnv(input));
  if (retention.parsed && web.parsed) {
    if (
      retention.parsed.SCAN_RETENTION_QUOTA_WINDOW_SECONDS <
      web.parsed.SCAN_RATE_LIMIT_WINDOW_SECONDS
    ) {
      retention.result.status = "fail";
      retention.result.details.push(
        "SCAN_RETENTION_QUOTA_WINDOW_SECONDS è inferiore a SCAN_RATE_LIMIT_WINDOW_SECONDS: i contatori quota potrebbero essere cancellati a finestra aperta",
      );
    } else if (
      retention.parsed.SCAN_RETENTION_QUOTA_WINDOW_SECONDS >
      web.parsed.SCAN_RATE_LIMIT_WINDOW_SECONDS
    ) {
      retention.result.status = retention.result.status === "ok" ? "warn" : retention.result.status;
      retention.result.details.push(
        "SCAN_RETENTION_QUOTA_WINDOW_SECONDS è superiore a SCAN_RATE_LIMIT_WINDOW_SECONDS: conservativo ma non allineato alla configurazione dell'applicazione",
      );
    }
  }
  areas.push(retention.result);

  // Smoke/test: the dedicated destructive-test database parser, optional outside integration.
  if (!hasKey(input, "TEST_DATABASE_URL")) {
    areas.push(area("smoke", "warn", ["non configurato (ambiente di test/smoke opzionale)"]));
  } else {
    const smoke = safeParse("smoke", () => parseTestDatabaseEnv(input));
    areas.push(smoke.result);
  }

  // One-shot: local command only, optional; refused in production exactly like at runtime.
  if (!ONE_SHOT_KEYS.some((key) => hasKey(input, key))) {
    areas.push(area("one-shot", "ok", ["non configurato (comando locale opzionale)"]));
  } else {
    const oneShot = safeParse("one-shot", () => parseOneShotEnv(input));
    if (oneShot.parsed && nodeEnv === "production" && oneShot.parsed.SCAN_ONE_SHOT) {
      oneShot.result.status = "fail";
      oneShot.result.details.push("SCAN_ONE_SHOT non è consentito in produzione");
    }
    areas.push(oneShot.result);
  }

  return areas;
}

/** Packaged migrations vs the drift-guarded readiness snapshot, in order and both ways. */
export function checkMigrationExpectations(packaged: readonly Migration[]): PreflightArea {
  const details: string[] = [];
  const expected = MIGRATION_EXPECTATIONS;
  const length = Math.max(packaged.length, expected.length);
  for (let index = 0; index < length; index++) {
    const actual = packaged[index];
    const wanted = expected[index];
    if (actual && wanted) {
      if (actual.name !== wanted.name)
        details.push(`posizione ${index + 1}: attesa ${wanted.name}, trovata ${actual.name}`);
      else if (actual.checksum !== wanted.checksum)
        details.push(`checksum diverso: ${actual.name}`);
    } else if (wanted) {
      details.push(`migrazione attesa assente: ${wanted.name}`);
    } else if (actual) {
      details.push(`migrazione non attesa dallo snapshot readiness: ${actual.name}`);
    }
  }
  if (details.length > 0) return area("migrations", "fail", details);
  return area("migrations", "ok", [
    `${expected.length} migrazioni coerenti con lo snapshot readiness`,
  ]);
}

interface PublicationLock {
  sha256?: unknown;
  files?: unknown;
}

/**
 * Published catalogs and locks: the same deterministic digest of the published lock format
 * (per locked file: name + newline + content normalized to LF, sha256 over the sequence)
 * used by the rules runtime-boundary suite, which remains the canonical gate. The preflight
 * mirrors it read-only from the published JSONs so a tampered publication fails the deploy.
 * One published-lock convention is mirrored exactly: the 1.0.0 lock freezes the
 * then-published domain contract in the stored snapshot, so that one entry is read from
 * publications/1.0.0/domain.ts.snapshot while the name prefix stays the original entry.
 */
async function checkPublications(rootDir: URL): Promise<PreflightArea> {
  const directory = new URL("packages/rules/publications/", rootDir);
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return area("publications", "fail", ["directory pubblicazioni non leggibile"]);
  }
  const locks = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort();
  const details: string[] = [];
  const verified: string[] = [];
  for (const name of locks) {
    let lock: PublicationLock;
    try {
      lock = JSON.parse(await readFile(new URL(name, directory), "utf8")) as PublicationLock;
    } catch {
      details.push(`lock non leggibile: ${name}`);
      continue;
    }
    if (typeof lock.sha256 !== "string" || !Array.isArray(lock.files)) {
      details.push(`formato lock non valido: ${name}`);
      continue;
    }
    try {
      const hash = createHash("sha256");
      for (const file of lock.files) {
        hash.update(`${file}\n`);
        const source =
          name === "1.0.0.json" && file === "packages/shared/src/domain.ts"
            ? new URL("packages/rules/publications/1.0.0/domain.ts.snapshot", rootDir)
            : new URL(file, rootDir);
        hash.update((await readFile(source, "utf8")).replaceAll("\r\n", "\n"));
      }
      if (hash.digest("hex") !== lock.sha256) details.push(`digest non corrispondente: ${name}`);
      else verified.push(name);
    } catch {
      details.push(`file del lock non leggibile: ${name}`);
    }
  }
  if (details.length > 0) return area("publications", "fail", details);
  if (verified.length === 0) return area("publications", "fail", ["nessun lock JSON trovato"]);
  return area("publications", "ok", [`${verified.length} lock verificati: ${verified.join(", ")}`]);
}

export async function runFilesystemPreflight(
  rootDir: URL,
  loadPackagedMigrations: () => Promise<Migration[]> = loadMigrations,
): Promise<PreflightArea[]> {
  const root = rootDir.href.endsWith("/") ? rootDir : new URL(`${rootDir.href}/`);
  const areas: PreflightArea[] = [];
  try {
    areas.push(checkMigrationExpectations(await loadPackagedMigrations()));
  } catch {
    areas.push(area("migrations", "fail", ["file delle migrazioni non leggibili"]));
  }
  areas.push(await checkPublications(root));
  return areas;
}

/* ------------------------------------------------------------ Examples mode */

/** Synthetic placeholder used only to derive key names from the real schemas; never printed. */
const EXAMPLE_DATABASE_URL = "postgresql://example:example@localhost:5432/example";

export const EXAMPLE_FILES = [
  ".env.example",
  "apps/web/.env.example",
  "packages/database/.env.example",
] as const;

/** Platform-supplied by the runtime, documented in prose in the root example. */
const PLATFORM_SUPPLIED_KEYS = new Set(["NODE_ENV"]);

/**
 * Optional authentication variables with no default value: parsing an empty input drops them
 * from the result object, so their names are listed here instead of being read back from it.
 */
const AUTH_OPTIONAL_KEYS = [
  "AUTH_SECRET",
  "AUTH_PUBLIC_URL",
  "AUTH_TRUSTED_ORIGINS",
  "AUTH_EMAIL_PROVIDER",
  "RESEND_API_KEY",
  "AUTH_EMAIL_FROM",
] as const;

/**
 * The Paddle variables are optional by design — a deployment that takes no payment declares no
 * provider and must not be asked for a credential — so, exactly like the authentication ones,
 * they are absent from a minimal parse and are named here.
 */
const CHECKOUT_OPTIONAL_KEYS = [
  "PADDLE_ENVIRONMENT",
  "PADDLE_API_KEY",
  "PADDLE_PRICE_ID_FULL_REPORT",
  "PADDLE_WEBHOOK_SECRET",
  "PADDLE_CLIENT_TOKEN",
] as const;

/**
 * The complete set of variable names from the real schemas, derived by parsing synthetic
 * minimal inputs (defaults applied), plus the two literal names of the dedicated test
 * database parser. No manual re-listing of schema fields.
 */
export function exampleKnownKeys(): Set<string> {
  const keys = new Set<string>();
  const parsedList: unknown[] = [
    parseWebEnv({}),
    parseAuthEnv({}),
    parseWorkerEnv({}),
    parseDatabaseEnv({}),
    parseRetentionEnv({ DATABASE_URL: EXAMPLE_DATABASE_URL }),
    parseOneShotEnv({
      SCAN_ONE_SHOT_URL: "https://example.com/",
      SCAN_ONE_SHOT_ALLOWLIST: "allowlist.json",
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "IT",
      SCAN_ONE_SHOT_TARGET_MARKETS: "IT",
    }),
  ];
  for (const parsed of parsedList)
    for (const key of Object.keys(parsed as Record<string, unknown>)) keys.add(key);
  keys.add("TEST_DATABASE_URL");
  keys.add("ALLOW_TEST_DATABASE_RESET");
  for (const key of AUTH_OPTIONAL_KEYS) keys.add(key);
  for (const key of CHECKOUT_OPTIONAL_KEYS) keys.add(key);
  return keys;
}

/**
 * Completeness of the documented example names, requiring no real secrets: every variable
 * of every shared schema must appear (assigned or commented) in at least one .env.example,
 * and every key documented in the examples must be a known schema variable — no typos, no
 * invented names. Values are never parsed or compared here.
 */
export async function runExamplesPreflight(rootDir: URL): Promise<PreflightArea[]> {
  const root = rootDir.href.endsWith("/") ? rootDir : new URL(`${rootDir.href}/`);
  const known = exampleKnownKeys();
  const found = new Map<string, string>();
  const details: string[] = [];
  for (const relative of EXAMPLE_FILES) {
    let content: string;
    try {
      content = await readFile(new URL(relative, root), "utf8");
    } catch {
      details.push(`file di esempio assente: ${relative}`);
      continue;
    }
    for (const match of content.matchAll(/^[ \t]*#?[ \t]*([A-Z][A-Z0-9_]*)=/gm)) {
      const key = match[1];
      if (key === undefined) continue;
      if (!known.has(key)) details.push(`chiave sconosciuta agli schemi in ${relative}: ${key}`);
      else if (!found.has(key)) found.set(key, relative);
    }
  }
  for (const key of [...known].filter((item) => !PLATFORM_SUPPLIED_KEYS.has(item)).sort()) {
    if (!found.has(key)) details.push(`variabile non documentata negli esempi: ${key}`);
  }
  if (details.length > 0) return [area("examples-env", "fail", details)];
  return [
    area("examples-env", "ok", [
      `${known.size} variabili documentate in ${EXAMPLE_FILES.length} file di esempio`,
    ]),
  ];
}
