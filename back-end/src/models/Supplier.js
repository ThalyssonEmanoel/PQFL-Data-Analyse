// Tabela: suppliers. Resposta bruta do Coletum (answer + meta_data em jsonb).

// Linha do banco -> objeto devolvido pela API. Mantem o formato da epoca do Mongo
// (`_id`, coletumId, formId, answer, meta_data, createdAt, updatedAt) porque o
// front-end depende dele.
export const toSupplier = (row) =>
  row
    ? {
        _id: row.id,
        coletumId: row.coletum_id,
        formId: row.form_id,
        answer: row.answer,
        meta_data: row.meta_data,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    : null;
