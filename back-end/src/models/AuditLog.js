// Tabela: audit_logs. Eventos sensiveis para auditoria (secao 10.2).
// Retencao minima recomendada: 1 ano. Sem limpeza automatica de proposito.
export const AUDIT_ACTIONS = [
  "user.register",
  "user.role_changed",
  "login.success",
  "login.failed",
  "login.locked",
  "logout",
  "email.confirmed",
  "email.resend",
  "password.forgot",
  "password.reset",
  "sync.triggered",
  "calculate.triggered",
];

export const toAuditLog = (row) =>
  row
    ? {
        id: row.id,
        action: row.action,
        actorId: row.actor_id,
        targetId: row.target_id,
        subject: row.subject,
        metadata: row.metadata,
        ip: row.ip,
        userAgent: row.user_agent,
        requestId: row.request_id,
        createdAt: row.created_at,
      }
    : null;
