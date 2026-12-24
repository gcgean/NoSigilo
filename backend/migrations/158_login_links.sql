-- Links "Entrar com um toque" dos e-mails: entram sem senha, valem uma vez e vencem em 3 dias.
-- Guarda só o hash: quem ler o banco não consegue entrar com ele.
CREATE TABLE IF NOT EXISTS login_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  campanha TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  uso_id TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_login_links_token ON login_links(token_hash);
CREATE INDEX IF NOT EXISTS idx_login_links_user ON login_links(user_id);
