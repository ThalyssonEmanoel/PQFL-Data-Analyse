import "dotenv/config";
import app from "./src/app.js";
import connectDatabase, { closeDatabase } from "./src/config/database.js";
import { runMigrations } from "./src/database/migrate.js";
import logger from "./src/config/logger.js";
import { closeRedis } from "./src/config/redis.js";
import { closeQueues } from "./src/services/JobQueue.js";
import RefreshTokenRepository from "./src/repositories/RefreshTokenRepository.js";

const port = process.env.PORT || 8080;
const TOKEN_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h
let server;
let purgeTimer;

// Substitui o TTL index do Mongo: remove refresh tokens expirados periodicamente.
const purgeExpiredRefreshTokens = async () => {
  try {
    const removed = await RefreshTokenRepository.deleteExpired();
    if (removed) logger.info(`Refresh tokens expirados removidos: ${removed}`);
  } catch (err) {
    logger.warn({ err: err.message }, "Falha ao limpar refresh tokens expirados");
  }
};

const start = async () => {
  try {
    await connectDatabase();
    // Aplica migrations pendentes antes de aceitar requisicoes (deploy = so subir a API).
    await runMigrations();

    purgeExpiredRefreshTokens();
    purgeTimer = setInterval(purgeExpiredRefreshTokens, TOKEN_PURGE_INTERVAL_MS);
    purgeTimer.unref();

    server = app.listen(port, () => {
      logger.info(`API rodando em http://localhost:${port}`);
      logger.info(`Swagger UI em http://localhost:${port}/docs`);
    });
  } catch (error) {
    logger.error({ err: error.message }, "Falha ao iniciar o servidor");
    await closeDatabase().catch(() => {});
    process.exit(1);
  }
};

// Graceful shutdown (secao 8.2): para de aceitar conexoes, drena as em curso e
// fecha Postgres/Redis/filas. Sem isso, deploys derrubam requisicoes em andamento.
let shuttingDown = false;
const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.warn(`Recebido ${signal}. Iniciando graceful shutdown...`);

  const force = setTimeout(() => {
    logger.error("Timeout (25s) no shutdown. Forcando saida.");
    process.exit(1);
  }, 25_000);
  force.unref();

  try {
    clearInterval(purgeTimer);
    if (server) await new Promise((resolve) => server.close(resolve));
    await closeQueues();
    await closeDatabase();
    await closeRedis();
    clearTimeout(force);
    logger.info("Shutdown concluido.");
    process.exit(0);
  } catch (err) {
    logger.error({ err: err.message }, "Erro durante o shutdown");
    process.exit(1);
  }
};

["SIGTERM", "SIGINT"].forEach((sig) => process.on(sig, () => shutdown(sig)));

process.on("unhandledRejection", (reason) =>
  logger.error({ reason: String(reason) }, "unhandledRejection nao tratada")
);
process.on("uncaughtException", (err) => {
  logger.error({ err: err.message }, "uncaughtException — encerrando");
  process.exit(1);
});

start();
