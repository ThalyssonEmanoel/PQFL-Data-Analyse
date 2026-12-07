// Helpers de SQL compartilhados pelos repositorios.

// node-postgres converte arrays JS em array do Postgres (nao em JSON), entao valores
// jsonb sempre sao serializados aqui e enviados com cast `$n::jsonb`.
export const toJsonb = (value, fallback = null) =>
  JSON.stringify(value === undefined ? fallback : value);

// Escapa curingas do LIKE/ILIKE (% _ \) para busca textual literal.
export const escapeLike = (value) => String(value).replace(/[\\%_]/g, "\\$&");

// Monta o padrao "contem" para ILIKE.
export const containsPattern = (value) => `%${escapeLike(value)}%`;

// Monta "col_a = $1, col_b = $2" a partir de { campoCamel: valor }, aceitando apenas
// as colunas da whitelist `columns` (evita SQL injection por nome de coluna).
// `undefined` e ignorado; `null` limpa a coluna (equivale ao $unset do Mongo).
export const buildSetClause = (fields, columns, { startAt = 1 } = {}) => {
  const sets = [];
  const values = [];
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value === undefined) continue;
    const column = columns[key];
    if (!column) throw new Error(`Campo nao atualizavel: ${key}`);
    values.push(value);
    sets.push(`${column} = $${startAt + values.length - 1}`);
  }
  return { clause: sets.join(", "), values };
};
