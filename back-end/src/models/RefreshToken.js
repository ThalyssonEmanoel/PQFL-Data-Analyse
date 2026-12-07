// Tabela: refresh_tokens. Uma linha por refresh token emitido. Suporta rotacao e
// revogacao por familia (secao 3.4 do roteiro): ao reusar um token ja substituido,
// revoga-se a familia inteira.

export const CLIENT_TYPES = ["web", "mobile"];

export const toRefreshToken = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        familyId: row.family_id,
        jti: row.jti,
        tokenHash: row.token_hash,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        replacedByJti: row.replaced_by_jti,
        userAgent: row.user_agent,
        ip: row.ip,
        clientType: row.client_type,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    : null;
