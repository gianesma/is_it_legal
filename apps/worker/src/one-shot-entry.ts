import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { randomUUID } from "node:crypto";
import { parseOneShotEnv, parsePostgresEnv } from "@site-compliance/shared";
import {
  createPostgresPool,
  createPostgresScanRepository,
} from "@site-compliance/database/postgres";
import { dryRunOneShot, runOneShotControlScan } from "./one-shot.js";

/**
 * Local one-shot command, completely separate from the daemon entry: no server, no loop, no
 * global opt-ins. Enabled only by SCAN_ONE_SHOT=true (plus SCAN_NETWORK_ENABLED=true) and always
 * refused in production. SCAN_ONE_SHOT_DRY_RUN=true validates configuration, allowlist and
 * budgets without opening any connection.
 */
if (existsSync(".env")) loadEnvFile(".env");
const env = parseOneShotEnv(process.env);
const logger = {
  info: (event: string, fields: Record<string, unknown>) =>
    console.info(JSON.stringify({ process: "worker-one-shot", event, ...fields })),
};
try {
  if (env.SCAN_ONE_SHOT_DRY_RUN) {
    await dryRunOneShot({
      input: process.env,
      logger,
      allowlistPath: env.SCAN_ONE_SHOT_ALLOWLIST,
    });
  } else {
    const config = parsePostgresEnv(process.env);
    await runOneShotControlScan({
      input: process.env,
      logger,
      allowlistPath: env.SCAN_ONE_SHOT_ALLOWLIST,
      createContext: () => {
        const pool = createPostgresPool(config);
        return {
          pool,
          repository: createPostgresScanRepository(pool, { leaseMs: config.SCAN_LEASE_MS }),
        };
      },
      id: randomUUID,
      claimToken: randomUUID,
      clock: () => new Date().toISOString(),
    });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "One-shot scan failed");
  process.exitCode = 1;
}
