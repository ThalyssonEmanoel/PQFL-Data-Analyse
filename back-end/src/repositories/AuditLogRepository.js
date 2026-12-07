import { query } from "../config/database.js";
import { toJsonb } from "../database/sql.js";
import { AUDIT_ACTIONS, toAuditLog } from "../models/AuditLog.js";
import { isUuid } from "../utils/uuid.js";

// Filtros suportados na listagem: { action, actorId, targetId }.
const buildWhere = (filters = {}) => {
  const conditions = [];
  const values = [];
  const add = (column, value) => {
    if (value === undefined || value === null || value === "") return;
    values.push(value);
    conditions.push(`${column} = $${values.length}`);
  };
  add("action", filters.action);
  add("actor_id", filters.actorId);
  add("target_id", filters.targetId);
  return { where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", values };
};

// Persistencia da trilha de auditoria (eventos sensiveis — secao 10.2).
class AuditLogRepository {
  static async create(entry) {
    if (!AUDIT_ACTIONS.includes(entry.action)) {
      throw new Error(`Acao de auditoria desconhecida: ${entry.action}`);
    }
    const { rows } = await query(
      `INSERT INTO audit_logs (action, actor_id, target_id, subject, metadata, ip, user_agent, request_id)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
       RETURNING *`,
      [
        entry.action,
        // Ids invalidos viram null em vez de derrubar o registro de auditoria inteiro.
        isUuid(String(entry.actorId ?? "")) ? String(entry.actorId) : null,
        isUuid(String(entry.targetId ?? "")) ? String(entry.targetId) : null,
        entry.subject ?? null,
        toJsonb(entry.metadata, {}),
        entry.ip ?? null,
        entry.userAgent ?? null,
        entry.requestId ?? null,
      ]
    );
    return toAuditLog(rows[0]);
  }

  // Listagem paginada (admin) — ordem cronologica decrescente.
  static async findPaginated({ skip = 0, limit = 50, filters = {} } = {}) {
    const { where, values } = buildWhere(filters);
    const { rows } = await query(
      `SELECT * FROM audit_logs ${where}
       ORDER BY created_at DESC
       OFFSET $${values.length + 1} LIMIT $${values.length + 2}`,
      [...values, skip, limit]
    );
    return rows.map(toAuditLog);
  }

  static async count(filters = {}) {
    const { where, values } = buildWhere(filters);
    const { rows } = await query(`SELECT count(*)::int AS total FROM audit_logs ${where}`, values);
    return rows[0].total;
  }
}

export default AuditLogRepository;
