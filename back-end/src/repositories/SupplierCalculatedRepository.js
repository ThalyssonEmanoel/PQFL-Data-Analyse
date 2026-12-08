import { query } from "../config/database.js";
import { containsPattern, toJsonb } from "../database/sql.js";
import { GROUPS, toSupplierCalculated } from "../models/SupplierCalculated.js";
import { isUuid } from "../utils/uuid.js";

// Um produtor pode ter varios formularios (um por periodo de avaliacao). Esta
// subconsulta seleciona so o envio MAIS RECENTE de cada produtor, para que as
// telas contem produtores e nao formularios. Usa sempre o parametro $1 (form_id).
const LATEST_PER_PRODUCER_SQL = `supplier_id IN (
  SELECT DISTINCT ON (COALESCE(sc2.producer_id, sc2.supplier_id::text)) sc2.supplier_id
    FROM suppliers_calculated sc2
    JOIN suppliers s2 ON s2.id = sc2.supplier_id
   WHERE sc2.form_id = $1
   ORDER BY COALESCE(sc2.producer_id, sc2.supplier_id::text),
            s2.meta_created_at DESC NULLS LAST, s2.created_at DESC
)`;

// Filtros suportados: { id, nome, latestOnly } — nome busca em producer_name (ILIKE);
// latestOnly mantem so o formulario mais recente de cada produtor (ignorado com id).
const buildWhere = (formId, filters = {}) => {
  const conditions = ["form_id = $1"];
  const values = [formId];
  if (filters.latestOnly && !filters.id) {
    conditions.push(LATEST_PER_PRODUCER_SQL);
  }
  if (filters.id) {
    values.push(filters.id);
    conditions.push(`supplier_id = $${values.length}`);
  }
  if (filters.nome) {
    values.push(containsPattern(filters.nome));
    conditions.push(`producer_name ILIKE $${values.length}`);
  }
  return { where: `WHERE ${conditions.join(" AND ")}`, values };
};

const hasInvalidId = (filters) => Boolean(filters?.id) && !isUuid(filters.id);

// Operacoes de persistencia para fornecedores calculados (suppliers_calculated).
class SupplierCalculatedRepository {
  // Upsert pelo id do fornecedor (mesmo id da tabela "suppliers").
  static async upsertBySupplierId(supplierId, doc) {
    if (!GROUPS.includes(doc.group)) throw new Error(`Grupo invalido: ${doc.group}`);

    const { rowCount } = await query(
      `INSERT INTO suppliers_calculated (
         supplier_id, coletum_id, form_id, producer_id, producer_name, producer_group,
         total_score, category_scores, actions, metrics,
         official_fields_coverage, unmapped_scored_fields, calculated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13)
       ON CONFLICT (supplier_id) DO UPDATE SET
         coletum_id               = EXCLUDED.coletum_id,
         form_id                  = EXCLUDED.form_id,
         producer_id              = EXCLUDED.producer_id,
         producer_name            = EXCLUDED.producer_name,
         producer_group           = EXCLUDED.producer_group,
         total_score              = EXCLUDED.total_score,
         category_scores          = EXCLUDED.category_scores,
         actions                  = EXCLUDED.actions,
         metrics                  = EXCLUDED.metrics,
         official_fields_coverage = EXCLUDED.official_fields_coverage,
         unmapped_scored_fields   = EXCLUDED.unmapped_scored_fields,
         calculated_at            = EXCLUDED.calculated_at`,
      [
        supplierId,
        doc.coletumId,
        doc.formId,
        doc.producerId ?? null,
        doc.producerName ?? null,
        doc.group,
        doc.totalScore,
        toJsonb(doc.categoryScores, {}),
        toJsonb(doc.actions, {}),
        toJsonb(doc.metrics, {}),
        toJsonb(doc.officialFieldsCoverage, []),
        toJsonb(doc.unmappedScoredFields, []),
        doc.calculatedAt ?? new Date(),
      ]
    );
    return rowCount;
  }

  // Conta registros com filtros opcionais.
  static async countByFormId(formId, filters = {}) {
    if (hasInvalidId(filters)) return 0;
    const { where, values } = buildWhere(formId, filters);
    const { rows } = await query(
      `SELECT count(*)::int AS total FROM suppliers_calculated ${where}`,
      values
    );
    return rows[0].total;
  }

  // Busca um calculado pelo id do fornecedor bruto.
  static async findById(id) {
    if (!isUuid(id)) return null;
    const { rows } = await query("SELECT * FROM suppliers_calculated WHERE supplier_id = $1", [id]);
    return toSupplierCalculated(rows[0]);
  }

  // Resumo leve dos calculados de um formulario (usado no mapa):
  // _id, producerId, producerName, group, totalScore e actions.inPAE.
  static async findSummariesByFormId(formId, { latestOnly = false } = {}) {
    const { rows } = await query(
      `SELECT supplier_id, producer_id, producer_name, producer_group, total_score,
              COALESCE((actions->>'inPAE')::boolean, false) AS in_pae
       FROM suppliers_calculated
       WHERE form_id = $1${latestOnly ? ` AND ${LATEST_PER_PRODUCER_SQL}` : ""}`,
      [formId]
    );
    return rows.map((row) => ({
      _id: row.supplier_id,
      producerId: row.producer_id,
      producerName: row.producer_name,
      group: row.producer_group,
      totalScore: row.total_score,
      actions: { inPAE: row.in_pae },
    }));
  }

  // Lista paginada, ordenada por totalScore desc (desempate pelo nome).
  static async findPaginatedByFormId(formId, { skip = 0, limit = 50, filters = {} } = {}) {
    if (hasInvalidId(filters)) return [];
    const { where, values } = buildWhere(formId, filters);
    const { rows } = await query(
      `SELECT * FROM suppliers_calculated ${where}
       ORDER BY total_score DESC, producer_name ASC NULLS FIRST, supplier_id
       OFFSET $${values.length + 1} LIMIT $${values.length + 2}`,
      [...values, skip, limit]
    );
    return rows.map(toSupplierCalculated);
  }
}

export default SupplierCalculatedRepository;
