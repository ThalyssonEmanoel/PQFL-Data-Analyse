// Tabela: sync_state. Estado da sincronizacao com o Coletum (uma linha por formulario).

export const SYNC_STATE_UPDATABLE_COLUMNS = {
  lastSyncedAt: "last_synced_at",
  lastFullSyncAt: "last_full_sync_at",
  totalRecords: "total_records",
  lastRunRequests: "last_run_requests",
  lastRunAt: "last_run_at",
};

export const toSyncState = (row) =>
  row
    ? {
        formId: row.form_id,
        lastSyncedAt: row.last_synced_at,
        lastFullSyncAt: row.last_full_sync_at,
        totalRecords: row.total_records,
        lastRunRequests: row.last_run_requests,
        lastRunAt: row.last_run_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    : null;
