-- Quem pode ver o perfil: tipos de perfil que nao encontram este usuario (JSON). NULL = todos veem.
ALTER TABLE users ADD COLUMN IF NOT EXISTS oculto_para_json TEXT;
CREATE INDEX IF NOT EXISTS idx_users_oculto_para ON users (id) WHERE oculto_para_json IS NOT NULL;
