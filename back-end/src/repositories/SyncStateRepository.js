import { query } from "../config/database.js";
import { buildSetClause } from "../database/sql.js";
import { SYNC_STATE_UPDATABLE_COLUMNS, toSyncState } from "../models/SyncState.js";

// Operacoes de persistencia para o estado de sincronizacao.
class SyncStateRepository {
  // Recupera o estado do formulario ou cria caso nao exista (atomico, sem corrida).
  static async getOrCreateByFormId(formId) {
    await query("INSERT INTO sync_state (form_id) VALUES ($1) ON CONFLICT (form_id) DO NOTHING", [
      formId,
    ]);
    const { rows } = await query("SELECT * FROM sync_state WHERE form_id = $1", [formId]);
    return toSyncState(rows[0]);
  }

  // Atualiza campos do estado de sincronizacao (camelCase).
  static async updateByFormId(formId, update) {
    const { clause, values } = buildSetClause(update, SYNC_STATE_UPDATABLE_COLUMNS, { startAt: 2 });
    if (!clause) return 0;
    const { rowCount } = await query(`UPDATE sync_state SET ${clause} WHERE form_id = $1`, [
      formId,
      ...values,
    ]);
    return rowCount;
  }
}

export default SyncStateRepository;
