import Redis from "ioredis";
import logger from "./logger.js";

// Redis e OPCIONAL. Sem REDIS_URL, getRedis() retorna null e as features que
// dependem dele degradam graciosamente (rate-limit em memoria, denylist/cache off,
// jobs executados inline). Ver secao 8.3 do roteiro.
const url = process.env.REDIS_URL?.trim();

let client = null;

export const isRedisEnabled = () => Boolean(url);

// maxRetriesPerRequest: null e exigido pelo BullMQ e inofensivo para os demais usos.
// protocol: 2 — o ioredis 6 passou a usar RESP3 por padrao; fixamos RESP2 (o
// comportamento do ioredis 5) para funcionar tambem com Redis < 6 e manter os
// formatos de resposta que o BullMQ e o rate-limit-redis esperam.
const REDIS_OPTIONS = { maxRetriesPerRequest: null, protocol: 2 };

// Retorna a instancia compartilhada do Redis (ou null se desabilitado).
export const getRedis = () => {
  if (!url) return null;
  if (client) return client;

  client = new Redis(url, REDIS_OPTIONS);
  client.on("error", (err) => logger.error({ err: err.message }, "Erro na conexao com o Redis"));
  client.on("connect", () => logger.info("Redis conectado"));
  return client;
};

// Cria uma conexao dedicada (BullMQ recomenda conexoes separadas por Queue/Worker).
export const createRedisConnection = () => {
  if (!url) return null;
  return new Redis(url, REDIS_OPTIONS);
};

export const closeRedis = async () => {
  if (!client) return;
  try {
    await client.quit();
  } catch {
    /* ignore */
  }
  client = null;
};

export default getRedis;
