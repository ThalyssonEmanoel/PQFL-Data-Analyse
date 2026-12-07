-- ============================================================
-- 001 — Schema inicial (migracao MongoDB -> PostgreSQL)
-- Espelha as collections: users, refresh_tokens, audit_logs, sync_state,
-- suppliers e suppliers-calculated.
-- ============================================================

-- Mantem updated_at sempre correto, sem depender do codigo da aplicacao.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------
-- users
-- ------------------------------------------------------------
CREATE TABLE users (
  id                             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                          text NOT NULL,
  -- Nulo ate o usuario definir a senha no primeiro acesso.
  password_hash                  text,
  -- Para uma nova role: inclua em ROLES (src/models/User.js) e altere este CHECK numa migration.
  role                           text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  email_verified                 boolean NOT NULL DEFAULT false,
  email_verification_token_hash  text,
  email_verification_expires_at  timestamptz,
  password_reset_token_hash      text,
  password_reset_expires_at      timestamptz,
  failed_login_attempts          integer NOT NULL DEFAULT 0,
  locked_until                   timestamptz,
  created_by_user_id             uuid REFERENCES users (id) ON DELETE SET NULL,
  last_login_at                  timestamptz,
  last_login_ip                  text,
  password_changed_at            timestamptz,
  -- UNIQUE do Postgres ja permite varios NULL (dispensa o partial index do Mongo).
  google_id                      text,
  created_at                     timestamptz NOT NULL DEFAULT now(),
  updated_at                     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_google_id_key UNIQUE (google_id),
  CONSTRAINT users_email_normalized CHECK (email = lower(btrim(email)))
);

CREATE INDEX users_role_idx ON users (role);
CREATE INDEX users_email_verification_token_idx ON users (email_verification_token_hash)
  WHERE email_verification_token_hash IS NOT NULL;
CREATE INDEX users_password_reset_token_idx ON users (password_reset_token_hash)
  WHERE password_reset_token_hash IS NOT NULL;

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- refresh_tokens (rotacao + revogacao por familia)
-- ------------------------------------------------------------
CREATE TABLE refresh_tokens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id       text NOT NULL,
  jti             text NOT NULL,
  -- SHA-256 do token cru (nunca guardamos o token em claro).
  token_hash      text NOT NULL,
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz,
  replaced_by_jti text,
  user_agent      text,
  ip              text,
  client_type     text NOT NULL DEFAULT 'web' CHECK (client_type IN ('web', 'mobile')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_jti_key UNIQUE (jti)
);

CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_id_idx ON refresh_tokens (family_id);
-- Substitui o TTL index do Mongo: a API apaga periodicamente os expirados.
CREATE INDEX refresh_tokens_expires_at_idx ON refresh_tokens (expires_at);

CREATE TRIGGER refresh_tokens_set_updated_at BEFORE UPDATE ON refresh_tokens
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- audit_logs (trilha de auditoria; sem FK de proposito: a trilha
-- nao pode depender da existencia do usuario nem falhar por isso)
-- ------------------------------------------------------------
CREATE TABLE audit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action      text NOT NULL,
  actor_id    uuid,
  target_id   uuid,
  subject     text,
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip          text,
  user_agent  text,
  request_id  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_action_idx ON audit_logs (action);
CREATE INDEX audit_logs_actor_id_idx ON audit_logs (actor_id);
CREATE INDEX audit_logs_target_id_idx ON audit_logs (target_id);
CREATE INDEX audit_logs_created_at_idx ON audit_logs (created_at DESC);

-- ------------------------------------------------------------
-- sync_state (estado da sincronizacao com o Coletum, por formulario)
-- ------------------------------------------------------------
CREATE TABLE sync_state (
  form_id            text PRIMARY KEY,
  last_synced_at     timestamptz,
  last_full_sync_at  timestamptz,
  total_records      integer NOT NULL DEFAULT 0,
  last_run_requests  integer NOT NULL DEFAULT 0,
  last_run_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER sync_state_set_updated_at BEFORE UPDATE ON sync_state
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- suppliers (respostas brutas do Coletum)
-- ------------------------------------------------------------
CREATE TABLE suppliers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coletum_id       text NOT NULL,
  form_id          text NOT NULL,
  -- Payload do formulario: chaves dinamicas, por isso jsonb.
  answer           jsonb NOT NULL,
  meta_data        jsonb NOT NULL,
  -- Copias tipadas de meta_data.created_at/updated_at para ordenar e indexar.
  meta_created_at  timestamptz,
  meta_updated_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT suppliers_coletum_id_key UNIQUE (coletum_id)
);

CREATE INDEX suppliers_form_updated_idx ON suppliers (form_id, meta_updated_at DESC NULLS LAST);
CREATE INDEX suppliers_meta_created_idx ON suppliers (meta_created_at DESC NULLS LAST);

CREATE TRIGGER suppliers_set_updated_at BEFORE UPDATE ON suppliers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- suppliers_calculated (pontuacao BPA; 1:1 com suppliers)
-- ------------------------------------------------------------
CREATE TABLE suppliers_calculated (
  -- Mesmo id do fornecedor em "suppliers".
  supplier_id               uuid PRIMARY KEY REFERENCES suppliers (id) ON DELETE CASCADE,
  coletum_id                text NOT NULL,
  form_id                   text NOT NULL,
  producer_id               text,
  producer_name             text,
  producer_group            text NOT NULL CHECK (producer_group IN ('G1', 'G2', 'G3')),
  total_score               double precision NOT NULL,
  category_scores           jsonb NOT NULL DEFAULT '{}'::jsonb,
  actions                   jsonb NOT NULL,
  metrics                   jsonb NOT NULL DEFAULT '{}'::jsonb,
  official_fields_coverage  jsonb NOT NULL DEFAULT '[]'::jsonb,
  unmapped_scored_fields    jsonb NOT NULL DEFAULT '[]'::jsonb,
  calculated_at             timestamptz NOT NULL DEFAULT now(),
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX suppliers_calculated_ranking_idx
  ON suppliers_calculated (form_id, total_score DESC, producer_name);
CREATE INDEX suppliers_calculated_coletum_id_idx ON suppliers_calculated (coletum_id);
CREATE INDEX suppliers_calculated_group_idx ON suppliers_calculated (producer_group);

CREATE TRIGGER suppliers_calculated_set_updated_at BEFORE UPDATE ON suppliers_calculated
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
