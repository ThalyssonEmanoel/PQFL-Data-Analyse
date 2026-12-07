import pg from "pg";
import logger from "./logger.js";

const { Pool } = pg;

// Conexao com o PostgreSQL via pool compartilhado (node-postgres).
// DATABASE_URL: postgres://usuario:senha@host:5432/banco
const resolveConnectionString = () => {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("DATABASE_URL não configurada (ex.: postgres://pqfl:senha@localhost:5432/pqfl)");
  }
  return url;
};

const maskUrl = (url) => url.replace(/\/\/([^:/@]+):[^@]*@/, "//$1:***@");

// SSL opcional: bancos gerenciados normalmente exigem; o container local/VPS nao.
const resolveSsl = () => {
  if (process.env.DATABASE_SSL !== "true") return undefined;
  return { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" };
};

let pool = null;

export const getPool = () => {
  if (pool) return pool;
  pool = new Pool({
    connectionString: resolveConnectionString(),
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: resolveSsl(),
    application_name: "pqfl-api",
  });
  // Erro em conexao ociosa (ex.: banco reiniciou): o pool descarta e recria sob demanda.
  pool.on("error", (err) => logger.error({ err: err.message }, "Erro em conexao ociosa do PostgreSQL"));
  return pool;
};

// Atalho para consultas parametrizadas: query("SELECT ... WHERE id = $1", [id]).
export const query = (text, params) => getPool().query(text, params);

// Executa `fn(client)` dentro de uma transacao (COMMIT no sucesso, ROLLBACK no erro).
export const withTransaction = async (fn) => {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

// Usado pelo /health.
export const pingDatabase = async () => {
  try {
    await query("SELECT 1");
    return true;
  } catch {
    return false;
  }
};

export const connectDatabase = async () => {
  const url = resolveConnectionString();
  await query("SELECT 1");
  logger.info(`PostgreSQL conectado em: ${maskUrl(url)}`);
  return getPool();
};

export const closeDatabase = async () => {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
};

export default connectDatabase;
