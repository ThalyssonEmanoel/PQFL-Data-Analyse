import { query } from "../config/database.js";
import { CLIENT_TYPES, toRefreshToken } from "../models/RefreshToken.js";

// Operacoes de persistencia para refresh tokens (rotacao e revogacao por familia).
class RefreshTokenRepository {
  static async create(doc) {
    const clientType = doc.clientType ?? "web";
    if (!CLIENT_TYPES.includes(clientType)) throw new Error(`clientType invalido: ${clientType}`);

    const { rows } = await query(
      `INSERT INTO refresh_tokens (user_id, family_id, jti, token_hash, expires_at, user_agent, ip, client_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        doc.userId,
        doc.familyId,
        doc.jti,
        doc.tokenHash,
        doc.expiresAt,
        doc.userAgent ?? null,
        doc.ip ?? null,
        clientType,
      ]
    );
    return toRefreshToken(rows[0]);
  }

  static async findByJti(jti) {
    if (!jti) return null;
    const { rows } = await query("SELECT * FROM refresh_tokens WHERE jti = $1", [jti]);
    return toRefreshToken(rows[0]);
  }

  // Marca um token como revogado e aponta para o token que o substituiu (rotacao).
  static async revokeByJti(jti, replacedByJti = null) {
    const { rowCount } = await query(
      `UPDATE refresh_tokens SET revoked_at = now(), replaced_by_jti = $2
       WHERE jti = $1 AND revoked_at IS NULL`,
      [jti, replacedByJti]
    );
    return rowCount;
  }

  // Revoga TODA a familia — usado quando se detecta reuso de token (possivel roubo).
  static async revokeFamily(familyId) {
    const { rowCount } = await query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL",
      [familyId]
    );
    return rowCount;
  }

  // Revoga todos os tokens de um usuario (ex.: apos reset de senha — logout global).
  static async revokeAllForUser(userId) {
    const { rowCount } = await query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId]
    );
    return rowCount;
  }

  // Substitui o TTL index do Mongo: remove tokens ja expirados (chamado periodicamente).
  static async deleteExpired() {
    const { rowCount } = await query("DELETE FROM refresh_tokens WHERE expires_at < now()");
    return rowCount;
  }
}

export default RefreshTokenRepository;
