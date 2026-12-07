// Tabela: suppliers_calculated. Pontuacao BPA por fornecedor (1:1 com suppliers).
//
// Estruturas aninhadas (jsonb), geradas por src/services/Categorize/scoring.js:
// - categoryScores: { [key]: { key, label, weight, rawScore, weightedScore, questionCount, matchedFields } }
// - actions: { inPAE, paeReasons, pbpaCategories, pbpaActions, paeActions, factorDiagnostics[] }
// - metrics: { cpp, hasResidue }
// - officialFieldsCoverage: [{ key, label, definedCount, foundCount, missingFields }]

export const GROUPS = ["G1", "G2", "G3"];

// Linha do banco -> objeto devolvido pela API (mesmo formato da epoca do Mongo).
export const toSupplierCalculated = (row) =>
  row
    ? {
        _id: row.supplier_id,
        coletumId: row.coletum_id,
        formId: row.form_id,
        producerId: row.producer_id,
        producerName: row.producer_name,
        group: row.producer_group,
        totalScore: row.total_score,
        categoryScores: row.category_scores,
        actions: row.actions,
        metrics: row.metrics,
        officialFieldsCoverage: row.official_fields_coverage,
        unmappedScoredFields: row.unmapped_scored_fields,
        calculatedAt: row.calculated_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    : null;
