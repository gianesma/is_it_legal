import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { inTransaction } from "./postgres-pool.js";
import { DatabaseOperationError } from "./postgres-mapping.js";

export interface Migration {
  name: string;
  sql: string;
  checksum: string;
}
export function prepareMigrations(files: readonly { name: string; sql: string }[]): Migration[] {
  const migrations = files
    .map(({ name, sql }) => {
      if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || !sql.trim()) throw new DatabaseOperationError();
      return { name, sql, checksum: createHash("sha256").update(sql, "utf8").digest("hex") };
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (new Set(migrations.map((item) => item.name.slice(0, 3))).size !== migrations.length)
    throw new DatabaseOperationError();
  return migrations;
}
export async function loadMigrations(): Promise<Migration[]> {
  const directory = new URL("../migrations/", import.meta.url);
  const names = await readdir(directory);
  return prepareMigrations(
    await Promise.all(
      names
        .filter((name) => name.endsWith(".sql"))
        .map(async (name) => ({ name, sql: await readFile(new URL(name, directory), "utf8") })),
    ),
  );
}
/** Trusted, packaged SQL only. One transaction makes the entire ordered batch atomic.
 * The transaction-scoped lock serializes bootstrap, checksum verification and DDL together.
 */
export async function migrate(pool: Pool): Promise<void> {
  const migrations = await loadMigrations();
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(1935892846, 1)");
    const table = await client.query<{ present: boolean }>(
      "SELECT to_regclass(format('%I.schema_migrations', current_schema())) IS NOT NULL AS present",
    );
    const applied = table.rows[0]?.present
      ? (
          await client.query<{ name: string; checksum: string }>(
            'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
          )
        ).rows
      : [];
    if (
      applied.some(
        (item, index) =>
          item.name !== migrations[index]?.name || item.checksum !== migrations[index]?.checksum,
      )
    )
      throw new DatabaseOperationError("migration_history_mismatch");
    for (const migration of migrations.slice(applied.length)) {
      await client.query(migration.sql);
      await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
        migration.name,
        migration.checksum,
      ]);
    }
  });
}
