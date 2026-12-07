// Tabela: users (ver src/database/migrations).

// Papeis suportados. Enum (nunca flag booleana). Para uma nova role, inclua aqui e
// altere o CHECK da coluna users.role em uma nova migration.
export const ROLES = ["admin", "member"];

// Colunas que podem ser atualizadas via UserRepository.updateById (camelCase -> coluna).
export const USER_UPDATABLE_COLUMNS = {
  email: "email",
  passwordHash: "password_hash",
  role: "role",
  emailVerified: "email_verified",
  emailVerificationTokenHash: "email_verification_token_hash",
  emailVerificationExpiresAt: "email_verification_expires_at",
  passwordResetTokenHash: "password_reset_token_hash",
  passwordResetExpiresAt: "password_reset_expires_at",
  failedLoginAttempts: "failed_login_attempts",
  lockedUntil: "locked_until",
  lastLoginAt: "last_login_at",
  lastLoginIp: "last_login_ip",
  passwordChangedAt: "password_changed_at",
  googleId: "google_id",
};

// Linha do banco -> objeto de dominio (uso interno; contem hashes — nunca devolver direto na API).
export const toUser = (row) =>
  row
    ? {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        emailVerified: row.email_verified,
        emailVerificationTokenHash: row.email_verification_token_hash,
        emailVerificationExpiresAt: row.email_verification_expires_at,
        passwordResetTokenHash: row.password_reset_token_hash,
        passwordResetExpiresAt: row.password_reset_expires_at,
        failedLoginAttempts: row.failed_login_attempts,
        lockedUntil: row.locked_until,
        createdByUserId: row.created_by_user_id,
        lastLoginAt: row.last_login_at,
        lastLoginIp: row.last_login_ip,
        passwordChangedAt: row.password_changed_at,
        googleId: row.google_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    : null;

// Conta bloqueada por tentativas de login.
export const isUserLocked = (user) =>
  Boolean(user?.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now());
