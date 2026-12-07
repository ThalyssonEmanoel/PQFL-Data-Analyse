import "dotenv/config";
import connectDatabase, { closeDatabase } from "../src/config/database.js";
import { runMigrations } from "../src/database/migrate.js";
import SuppliersService from "../src/services/SuppliersService.js";
import CategorizeService from "../src/services/CategorizeService.js";
import logger from "../src/config/logger.js";

// ============================================================
// Sincroniza o Coletum -> PostgreSQL e recalcula a pontuacao BPA.
// Util para popular um banco novo (ex.: na VPS) ou rodar via cron.
//
//   npm run sync            # delta (ou completo, se o banco estiver vazio)
//   npm run sync -- --full  # forca sincronizacao completa
//
// Respeita COLETUM_MAX_REQUESTS_PER_RUN (cota local por execucao).
// ============================================================

const FULL = process.argv.includes("--full");

try {
  await connectDatabase();
  await runMigrations();

  const suppliers = new SuppliersService();
  // pullPartial ja cai para pullAll quando o banco esta vazio ou nunca sincronizou.
  const sync = FULL ? await suppliers.pullAll() : await suppliers.pullPartial();
  logger.info({ ...sync }, `Coletum sincronizado (${sync.strategy ?? "completo"})`);

  const calc = await new CategorizeService().calculateAll();
  logger.info({ ...calc }, "Pontuacao BPA calculada");

  await closeDatabase();
  process.exit(0);
} catch (err) {
  logger.error({ err: err.message }, "Falha na sincronizacao com o Coletum");
  await closeDatabase().catch(() => {});
  process.exit(1);
}
