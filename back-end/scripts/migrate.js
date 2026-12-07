import "dotenv/config";
import connectDatabase, { closeDatabase } from "../src/config/database.js";
import { runMigrations } from "../src/database/migrate.js";
import logger from "../src/config/logger.js";

// npm run db:migrate — aplica as migrations pendentes (a API tambem faz isso ao subir).
try {
  await connectDatabase();
  const applied = await runMigrations();
  logger.info(`Migrations aplicadas nesta execucao: ${applied.length}`);
  await closeDatabase();
  process.exit(0);
} catch (err) {
  logger.error({ err: err.message }, "Falha ao aplicar migrations");
  await closeDatabase().catch(() => {});
  process.exit(1);
}
