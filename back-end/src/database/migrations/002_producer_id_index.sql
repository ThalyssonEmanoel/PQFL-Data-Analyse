-- ============================================================
-- 002 — Indice para buscar os envios de um produtor pelo producer_id
-- (historico por periodo: GET /suppliers-calculated/periods).
-- ============================================================
CREATE INDEX IF NOT EXISTS suppliers_calculated_producer_id_idx
  ON suppliers_calculated (form_id, producer_id);
