import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "../config/database.js";
import logger from "../config/logger.js";

// Runner de migrations: aplica, em ordem alfabetica, os arquivos .sql de ./migrations
// que ainda nao constam em `schema_migrations`. Cada arquivo roda em uma transacao.
//
// Regras: nunca edite uma migration ja aplicada — crie uma nova (002_..., 003_...).
const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

// Lock consultivo: se varias instancias da API subirem juntas, so uma migra por vez.
const ADVISORY_LOCK_KEY = 72_946_301;

export const runMigrations = async () => {
  const client = await getPool().connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((r) => r.name));
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
    const pending = files.filter((f) => !applied.has(f));

    for (const file of pending) {
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        logger.info(`Migration aplicada: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw new Error(`Falha na migration ${file}: ${err.message}`);
      }
    }

    if (!pending.length) logger.info("Schema do banco em dia (nenhuma migration pendente).");
    return pending;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_KEY]).catch(() => {});
    client.release();
  }
};

export default runMigrations;
