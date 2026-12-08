import { query } from "../config/database.js";
import { containsPattern, toJsonb } from "../database/sql.js";
import { toSupplier } from "../models/Supplier.js";
import { isUuid } from "../utils/uuid.js";

const toDateOrNull = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Filtros suportados: { id, nome } — nome busca (sem diferenciar maiusculas/acentuacao
// de caixa) em answer._nome350925.
const buildWhere = (formId, filters = {}) => {
  const conditions = ["form_id = $1"];
  const values = [formId];
  if (filters.id) {
    values.push(filters.id);
    conditions.push(`id = $${values.length}`);
  }
  if (filters.nome) {
    values.push(containsPattern(filters.nome));
    conditions.push(`answer->>'_nome350925' ILIKE $${values.length}`);
  }
  return { where: `WHERE ${conditions.join(" AND ")}`, values };
};

// id que nao e uuid nunca casa com nada: evita erro de cast no Postgres.
const hasInvalidId = (filters) => Boolean(filters?.id) && !isUuid(filters.id);

// Operacoes de persistencia para fornecedores.
class SupplierRepository {
  // Atualiza ou cria o registro pelo ID do Coletum.
  static async upsertByColetumId(coletumId, doc) {
    const metaData = doc.meta_data ?? {};
    const { rows } = await query(
      `INSERT INTO suppliers (coletum_id, form_id, answer, meta_data, meta_created_at, meta_updated_at)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
       ON CONFLICT (coletum_id) DO UPDATE SET
         form_id         = EXCLUDED.form_id,
         answer          = EXCLUDED.answer,
         meta_data       = EXCLUDED.meta_data,
         meta_created_at = EXCLUDED.meta_created_at,
         meta_updated_at = EXCLUDED.meta_updated_at
       RETURNING *`,
      [
        coletumId,
        doc.formId,
        toJsonb(doc.answer, {}),
        toJsonb(metaData, {}),
        toDateOrNull(metaData.created_at),
        toDateOrNull(metaData.updated_at),
      ]
    );
    return toSupplier(rows[0]);
  }

  // Lista todos os fornecedores de um formulario, em ordem de insercao (equivale a
  // "ordem natural" do Mongo). A deduplicacao de periodos usa o indice como desempate
  // (posterior = mais recente), entao essa ordem importa.
  static async findAllByFormId(formId) {
    const { rows } = await query(
      "SELECT * FROM suppliers WHERE form_id = $1 ORDER BY created_at, id",
      [formId]
    );
    return rows.map(toSupplier);
  }

  // Envios brutos de UM produtor (via producer_id ja calculado), na mesma ordem
  // de findAllByFormId — usado pelo historico de periodos para nao pontuar a
  // base inteira a cada chamada.
  static async findAllByProducerId(formId, producerId) {
    const { rows } = await query(
      `SELECT s.* FROM suppliers s
         JOIN suppliers_calculated sc ON sc.supplier_id = s.id
        WHERE s.form_id = $1 AND sc.producer_id = $2
        ORDER BY s.created_at, s.id`,
      [formId, producerId]
    );
    return rows.map(toSupplier);
  }

  // Busca um fornecedor bruto pelo id.
  static async findById(id) {
    if (!isUuid(id)) return null;
    const { rows } = await query("SELECT * FROM suppliers WHERE id = $1", [id]);
    return toSupplier(rows[0]);
  }

  // Conta fornecedores por formulario, opcionalmente filtrando.
  static async countByFormId(formId, filters = {}) {
    if (hasInvalidId(filters)) return 0;
    const { where, values } = buildWhere(formId, filters);
    const { rows } = await query(`SELECT count(*)::int AS total FROM suppliers ${where}`, values);
    return rows[0].total;
  }

  // Busca fornecedores paginados e ordenados por ultima atualizacao.
  static async findPaginatedByFormId(formId, { skip = 0, limit = 50, filters = {} } = {}) {
    if (hasInvalidId(filters)) return [];
    const { where, values } = buildWhere(formId, filters);
    const { rows } = await query(
      `SELECT * FROM suppliers ${where}
       ORDER BY meta_updated_at DESC NULLS LAST, id
       OFFSET $${values.length + 1} LIMIT $${values.length + 2}`,
      [...values, skip, limit]
    );
    return rows.map(toSupplier);
  }
}

export default SupplierRepository;
