import "dotenv/config";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import connectDatabase, { closeDatabase, withTransaction } from "../src/config/database.js";
import { runMigrations } from "../src/database/migrate.js";
import { toJsonb } from "../src/database/sql.js";
import logger from "../src/config/logger.js";

// ============================================================
// Copia os dados do MongoDB para o PostgreSQL (execucao unica, na migracao).
//
//   npm run db:migrate-from-mongo -- --dry-run          # so conta os documentos
//   npm run db:migrate-from-mongo                        # copia (usa MONGODB_URI)
//   npm run db:migrate-from-mongo -- --uri="mongodb+srv://..." --db=test
//
// - Somente LEITURA no Mongo. No Postgres tudo roda em UMA transacao: se algo
//   falhar, nada e gravado.
// - Idempotente: pode rodar de novo; registros que ja existem sao ignorados.
// - ids: ObjectId vira uuid de forma deterministica (o ObjectId aparece no inicio
//   do uuid), entao relacoes (calculado -> fornecedor, auditoria -> usuario) se mantem.
// - refresh_tokens NAO sao copiados: os usuarios apenas fazem login de novo.
// ============================================================

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, "").split("=");
    return [key, rest.length ? rest.join("=") : true];
  })
);

const DRY_RUN = Boolean(args["dry-run"]);
const MONGO_URI = args.uri || process.env.MONGO_SOURCE_URI || process.env.MONGODB_URI;
const MONGO_DB = args.db || process.env.MONGO_SOURCE_DB || undefined;

// "6650f1a23b4c5d6e7f8091a2" -> "6650f1a2-3b4c-5d6e-7f80-91a200000000"
const oidToUuid = (value) => {
  if (value === null || value === undefined) return null;
  const raw = String(value).toLowerCase();
  const hex = /^[0-9a-f]{24}$/.test(raw)
    ? `${raw}00000000`
    : createHash("md5").update(raw).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

const toDateOrNull = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const COLLECTIONS = ["users", "audit_logs", "sync_state", "suppliers", "suppliers-calculated", "refresh_tokens"];

const migrateUsers = async (client, mongo) => {
  const stats = { read: 0, inserted: 0, skipped: 0 };
  const createdBy = [];
  for await (const doc of mongo.collection("users").find()) {
    stats.read += 1;
    const id = oidToUuid(doc._id);
    const { rowCount } = await client.query(
      `INSERT INTO users (
         id, email, password_hash, role, email_verified,
         email_verification_token_hash, email_verification_expires_at,
         password_reset_token_hash, password_reset_expires_at,
         failed_login_attempts, locked_until, last_login_at, last_login_ip,
         password_changed_at, google_id, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       ON CONFLICT DO NOTHING`,
      [
        id,
        String(doc.email).toLowerCase().trim(),
        doc.passwordHash ?? null,
        doc.role ?? "member",
        Boolean(doc.emailVerified),
        doc.emailVerificationTokenHash ?? null,
        toDateOrNull(doc.emailVerificationExpiresAt),
        doc.passwordResetTokenHash ?? null,
        toDateOrNull(doc.passwordResetExpiresAt),
        Number(doc.failedLoginAttempts) || 0,
        toDateOrNull(doc.lockedUntil),
        toDateOrNull(doc.lastLoginAt),
        doc.lastLoginIp ?? null,
        toDateOrNull(doc.passwordChangedAt),
        typeof doc.googleId === "string" ? doc.googleId : null,
        toDateOrNull(doc.createdAt) ?? new Date(),
        toDateOrNull(doc.updatedAt) ?? new Date(),
      ]
    );
    if (rowCount) {
      stats.inserted += 1;
      if (doc.createdByUserId) createdBy.push([id, oidToUuid(doc.createdByUserId)]);
    } else {
      stats.skipped += 1;
    }
  }
  // Segunda passada: so liga "criado por" quando o criador existe no Postgres.
  for (const [id, creatorId] of createdBy) {
    await client.query(
      `UPDATE users SET created_by_user_id = $2
       WHERE id = $1 AND EXISTS (SELECT 1 FROM users WHERE id = $2)`,
      [id, creatorId]
    );
  }
  return stats;
};

const migrateAuditLogs = async (client, mongo) => {
  const stats = { read: 0, inserted: 0, skipped: 0 };
  for await (const doc of mongo.collection("audit_logs").find()) {
    stats.read += 1;
    const { rowCount } = await client.query(
      `INSERT INTO audit_logs (id, action, actor_id, target_id, subject, metadata, ip, user_agent, request_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)
       ON CONFLICT DO NOTHING`,
      [
        oidToUuid(doc._id),
        doc.action,
        oidToUuid(doc.actorId),
        oidToUuid(doc.targetId),
        doc.subject ?? null,
        toJsonb(doc.metadata, {}),
        doc.ip ?? null,
        doc.userAgent ?? null,
        doc.requestId ?? null,
        toDateOrNull(doc.createdAt) ?? new Date(),
      ]
    );
    stats[rowCount ? "inserted" : "skipped"] += 1;
  }
  return stats;
};

const migrateSyncState = async (client, mongo) => {
  const stats = { read: 0, inserted: 0, skipped: 0 };
  for await (const doc of mongo.collection("sync_state").find()) {
    stats.read += 1;
    const { rowCount } = await client.query(
      `INSERT INTO sync_state (form_id, last_synced_at, last_full_sync_at, total_records, last_run_requests, last_run_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT DO NOTHING`,
      [
        String(doc.formId),
        toDateOrNull(doc.lastSyncedAt),
        toDateOrNull(doc.lastFullSyncAt),
        Number(doc.totalRecords) || 0,
        Number(doc.lastRunRequests) || 0,
        toDateOrNull(doc.lastRunAt),
        toDateOrNull(doc.createdAt) ?? new Date(),
        toDateOrNull(doc.updatedAt) ?? new Date(),
      ]
    );
    stats[rowCount ? "inserted" : "skipped"] += 1;
  }
  return stats;
};

const migrateSuppliers = async (client, mongo) => {
  const stats = { read: 0, inserted: 0, skipped: 0 };
  // Ordem de insercao preservada (a deduplicacao de periodos depende dela).
  for await (const doc of mongo.collection("suppliers").find().sort({ _id: 1 })) {
    stats.read += 1;
    const meta = doc.meta_data ?? {};
    const { rowCount } = await client.query(
      `INSERT INTO suppliers (id, coletum_id, form_id, answer, meta_data, meta_created_at, meta_updated_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9)
       ON CONFLICT DO NOTHING`,
      [
        oidToUuid(doc._id),
        String(doc.coletumId),
        String(doc.formId),
        toJsonb(doc.answer, {}),
        toJsonb(meta, {}),
        toDateOrNull(meta.created_at),
        toDateOrNull(meta.updated_at),
        toDateOrNull(doc.createdAt) ?? new Date(),
        toDateOrNull(doc.updatedAt) ?? new Date(),
      ]
    );
    stats[rowCount ? "inserted" : "skipped"] += 1;
  }
  return stats;
};

const migrateSuppliersCalculated = async (client, mongo) => {
  const stats = { read: 0, inserted: 0, skipped: 0, orphans: 0 };
  for await (const doc of mongo.collection("suppliers-calculated").find()) {
    stats.read += 1;
    // Liga ao fornecedor pelo id migrado ou, se ele ja existia no Postgres, pelo coletum_id.
    const { rows } = await client.query(
      "SELECT id FROM suppliers WHERE id = $1 OR coletum_id = $2 ORDER BY (id = $1) DESC LIMIT 1",
      [oidToUuid(doc._id), String(doc.coletumId)]
    );
    if (!rows.length) {
      stats.orphans += 1;
      continue;
    }
    const { rowCount } = await client.query(
      `INSERT INTO suppliers_calculated (
         supplier_id, coletum_id, form_id, producer_id, producer_name, producer_group,
         total_score, category_scores, actions, metrics,
         official_fields_coverage, unmapped_scored_fields, calculated_at, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,$15)
       ON CONFLICT DO NOTHING`,
      [
        rows[0].id,
        String(doc.coletumId),
        String(doc.formId),
        doc.producerId ?? null,
        doc.producerName ?? null,
        doc.group,
        Number(doc.totalScore) || 0,
        toJsonb(doc.categoryScores, {}),
        toJsonb(doc.actions, {}),
        toJsonb(doc.metrics, {}),
        toJsonb(doc.officialFieldsCoverage, []),
        toJsonb(doc.unmappedScoredFields, []),
        toDateOrNull(doc.calculatedAt) ?? new Date(),
        toDateOrNull(doc.createdAt) ?? new Date(),
        toDateOrNull(doc.updatedAt) ?? new Date(),
      ]
    );
    stats[rowCount ? "inserted" : "skipped"] += 1;
  }
  return stats;
};

const run = async () => {
  if (!MONGO_URI) {
    throw new Error("Informe a origem: --uri=... ou MONGODB_URI/MONGO_SOURCE_URI no .env");
  }

  const mongoConn = await mongoose
    .createConnection(MONGO_URI, { dbName: MONGO_DB, serverSelectionTimeoutMS: 15_000 })
    .asPromise();
  const mongo = mongoConn.db;
  logger.info(`Origem MongoDB: banco "${mongo.databaseName}"`);

  try {
    const existing = new Set((await mongo.listCollections().toArray()).map((c) => c.name));
    for (const name of COLLECTIONS) {
      const total = existing.has(name) ? await mongo.collection(name).countDocuments() : 0;
      logger.info(`  ${name.padEnd(22)} ${total} documento(s)`);
    }
    if (DRY_RUN) {
      logger.info("--dry-run: nada foi gravado.");
      return;
    }

    await connectDatabase();
    await runMigrations();

    const report = await withTransaction(async (client) => ({
      users: await migrateUsers(client, mongo),
      audit_logs: await migrateAuditLogs(client, mongo),
      sync_state: await migrateSyncState(client, mongo),
      suppliers: await migrateSuppliers(client, mongo),
      suppliers_calculated: await migrateSuppliersCalculated(client, mongo),
    }));

    for (const [table, stats] of Object.entries(report)) {
      logger.info({ ...stats }, `Migrado: ${table}`);
    }
    logger.info("refresh_tokens nao migrados de proposito (usuarios fazem login novamente).");
    logger.info("Migracao de dados concluida.");
  } finally {
    await mongoConn.close().catch(() => {});
    await closeDatabase().catch(() => {});
  }
};

run()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error({ err: err.message }, "Falha na migracao de dados Mongo -> Postgres");
    process.exit(1);
  });
