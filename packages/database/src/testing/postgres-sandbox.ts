import { randomUUID } from "node:crypto";
import { parseTestDatabaseEnv } from "@site-compliance/shared";
import { createPostgresPool } from "../postgres-pool.js";

/** Test-only: never reuse or delete public objects, even in the dedicated test database. */
export function createPostgresTestSandbox(input: unknown) {
  const config = parseTestDatabaseEnv(input);
  // Identifier consists exclusively of this fixed prefix and locally generated hex digits.
  const schema = `scan_test_${randomUUID().replaceAll("-", "")}`;
  let ownsSchema = false;
  function createPool() {
    const pool = createPostgresPool(config);
    // Set before the first connection. Production factory remains fixed to public.
    pool.options.options = `-c search_path=${schema}`;
    return pool;
  }
  const pool = createPool();
  async function verify(requireSchema = true) {
    const result = await pool.query<{ name: string; schema: string | null }>(
      "SELECT current_database() AS name, current_schema() AS schema",
    );
    if (
      result.rows[0]?.name !== "site_compliance_scanner_test" ||
      (requireSchema && (!ownsSchema || result.rows[0]?.schema !== schema))
    )
      throw new Error("Test database verification failed");
  }
  return {
    pool,
    schema,
    createPool,
    verify,
    async initialize() {
      await verify(false);
      // Deliberately no IF NOT EXISTS: cleanup is authorized only by successful creation.
      await pool.query(`CREATE SCHEMA ${schema}`);
      ownsSchema = true;
    },
    async clear() {
      await verify();
      // Authentication first: its rows reference auth_users and nothing else does.
      await pool.query(`DROP TABLE IF EXISTS ${schema}.auth_sessions`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.auth_accounts`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.auth_verifications`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.auth_users`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.scan_jobs`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.account_identities`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.accounts`);
      await pool.query(`DROP FUNCTION IF EXISTS ${schema}.enforce_scan_job_transition()`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.scan_quota_counters`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.scan_origin_leases`);
      await pool.query(`DROP TABLE IF EXISTS ${schema}.schema_migrations`);
    },
    async close() {
      try {
        if (ownsSchema) {
          await verify();
          await pool.query(`DROP SCHEMA ${schema} CASCADE`);
          ownsSchema = false;
        }
      } finally {
        await pool.end();
      }
    },
  };
}
