import { query } from "../config/database.js";
import { buildSetClause } from "../database/sql.js";
import { ROLES, USER_UPDATABLE_COLUMNS, toUser } from "../models/User.js";
import { isUuid } from "../utils/uuid.js";

const normalizeEmail = (email) => String(email).toLowerCase().trim();

const findOneBy = async (column, value) => {
  const { rows } = await query(`SELECT * FROM users WHERE ${column} = $1 LIMIT 1`, [value]);
  return toUser(rows[0]);
};

// Operacoes de persistencia para usuarios.
class UserRepository {
  static async create(doc) {
    const role = doc.role ?? "member";
    if (!ROLES.includes(role)) throw new Error(`Role invalida: ${role}`);

    const { rows } = await query(
      `INSERT INTO users (
         email, password_hash, role, email_verified,
         email_verification_token_hash, email_verification_expires_at,
         password_reset_token_hash, password_reset_expires_at,
         created_by_user_id, google_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        normalizeEmail(doc.email),
        doc.passwordHash ?? null,
        role,
        doc.emailVerified ?? false,
        doc.emailVerificationTokenHash ?? null,
        doc.emailVerificationExpiresAt ?? null,
        doc.passwordResetTokenHash ?? null,
        doc.passwordResetExpiresAt ?? null,
        doc.createdByUserId ?? null,
        doc.googleId ?? null,
      ]
    );
    return toUser(rows[0]);
  }

  static async findById(id) {
    if (!isUuid(id)) return null;
    return findOneBy("id", id);
  }

  static async findByEmail(email) {
    if (!email) return null;
    return findOneBy("email", normalizeEmail(email));
  }

  static async existsByEmail(email) {
    if (!email) return false;
    const { rows } = await query("SELECT EXISTS (SELECT 1 FROM users WHERE email = $1) AS found", [
      normalizeEmail(email),
    ]);
    return rows[0].found;
  }

  static async findByGoogleId(googleId) {
    if (!googleId) return null;
    return findOneBy("google_id", googleId);
  }

  static async findByEmailVerificationTokenHash(hash) {
    if (!hash) return null;
    return findOneBy("email_verification_token_hash", hash);
  }

  static async findByPasswordResetTokenHash(hash) {
    if (!hash) return null;
    return findOneBy("password_reset_token_hash", hash);
  }

  // Atualiza campos (camelCase). Passe `null` para limpar um campo.
  static async updateById(id, fields) {
    if (!isUuid(id)) return 0;
    const { clause, values } = buildSetClause(fields, USER_UPDATABLE_COLUMNS, { startAt: 2 });
    if (!clause) return 0;
    const { rowCount } = await query(`UPDATE users SET ${clause} WHERE id = $1`, [id, ...values]);
    return rowCount;
  }

  static async countByRole(role) {
    const { rows } = role
      ? await query("SELECT count(*)::int AS total FROM users WHERE role = $1", [role])
      : await query("SELECT count(*)::int AS total FROM users");
    return rows[0].total;
  }
}

export default UserRepository;
