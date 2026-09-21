import { MIGRATION_EXPECTATIONS } from "@site-compliance/shared";
import type { Pool } from "pg";

/**
 * Read-only readiness probe for the shared PostgreSQL pool: a reachable connection and the
 * packaged migrations applied in order with matching checksums, compared against
 * schema_migrations. The expectations come from the drift-guarded shared snapshot (no
 * filesystem access, so this module is bundleable by the web process). Nothing is ever
 * applied, created or migrated here, and every failure collapses into `false` — no detail
 * crosses the boundary.
 */
export async function checkScanDatabaseReadiness(pool: Pool): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    const applied = await pool.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
    );
    return (
      applied.rows.length === MIGRATION_EXPECTATIONS.length &&
      applied.rows.every(
        (row, index) =>
          row.name === MIGRATION_EXPECTATIONS[index]?.name &&
          row.checksum === MIGRATION_EXPECTATIONS[index]?.checksum,
      )
    );
  } catch {
    return false;
  }
}
