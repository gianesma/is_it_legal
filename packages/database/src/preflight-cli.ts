import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import {
  runEnvironmentPreflight,
  runExamplesPreflight,
  runFilesystemPreflight,
} from "./preflight.js";

/**
 * Provider-neutral production preflight. Read-only by construction: no pool, no network, no
 * database connection, no mutation. Like the other maintenance commands it loads the local
 * .env, then prints one sanitized line per area — variable names, counts and file names,
 * never values or credentials — and exits non-zero when any area fails.
 * `--examples` checks only the completeness of the documented example names against the
 * real schemas and requires no secrets at all.
 */
const examplesMode = process.argv.includes("--examples");
if (existsSync(".env")) loadEnvFile(".env");

const rootDir = new URL("../../..", import.meta.url);
const areas = examplesMode
  ? await runExamplesPreflight(rootDir)
  : [...runEnvironmentPreflight(process.env), ...(await runFilesystemPreflight(rootDir))];

let ok = 0;
let warn = 0;
let fail = 0;
for (const result of areas) {
  if (result.status === "ok") ok++;
  else if (result.status === "warn") warn++;
  else fail++;
  const details = result.details.length > 0 ? ` details=${result.details.join("; ")}` : "";
  console.info(`preflight area=${result.area} status=${result.status}${details}`);
}
console.info(`preflight summary areas=${areas.length} ok=${ok} warn=${warn} fail=${fail}`);
if (fail > 0) process.exitCode = 1;
