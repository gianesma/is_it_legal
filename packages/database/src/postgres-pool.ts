import { Pool } from "pg";
import type { PoolClient } from "pg";
import { parsePostgresEnv } from "@site-compliance/shared";
import { RepositoryUnavailableError } from "./errors.js";
import { mapPostgresRepositoryError } from "./postgres-errors.js";

/**
 * The shared pool, named here so a consumer can hold or pass one without depending on pg
 * directly. Owning one is the composition's responsibility: a request never creates a pool.
 */
export type PostgresPool = Pool;

/** Caller owns the pool and must await end() in finally. No connections until first query. */
export function createPostgresPool(input: unknown): Pool {
  const config = parsePostgresEnv(input);
  const pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: 4,
    ssl: config.DATABASE_SSL === "verify-full" ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    statement_timeout: 10000,
    query_timeout: 15000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 15000,
    application_name: "site-compliance-scanner",
    options: "-c search_path=public",
  });
  // An idle socket failure must not emit a native Error/credentials to process stderr.
  pool.on("error", () => {
    /* pg removes the failed idle client; subsequent operations reconnect. */
  });
  return pool;
}
export async function inTransaction<T>(
  pool: Pool,
  action: (client: PoolClient) => Promise<T>,
): Promise<T> {
  let client: PoolClient | undefined;
  let broken = false;
  try {
    if (pool.ending || pool.ended) throw new RepositoryUnavailableError();
    client = await pool.connect();
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        broken = true;
      }
    }
    throw mapPostgresRepositoryError(error);
  } finally {
    client?.release(broken);
  }
}
