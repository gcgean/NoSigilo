-- 155: Destaque da Semana d'A Casa. Cada um vota no homem, na mulher e no casal da
-- noite (sexta e sábado somam); quem ganha fica 7 dias com a coroa no perfil.
CREATE TABLE IF NOT EXISTS casa_votos (
  noite TEXT NOT NULL,
  semana TEXT NOT NULL,
  categoria TEXT NOT NULL,
  eleitor_id TEXT NOT NULL,
  candidato_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (noite, categoria, eleitor_id)
);
CREATE INDEX IF NOT EXISTS idx_casa_votos_semana ON casa_votos (semana, categoria);
CREATE TABLE IF NOT EXISTS casa_campeoes (
  semana TEXT NOT NULL,
  categoria TEXT NOT NULL,
  user_id TEXT NOT NULL,
  votos INTEGER NOT NULL,
  tokens INTEGER NOT NULL,
  ate TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (semana, categoria, user_id)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS casa_destaque_categoria TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS casa_destaque_ate TEXT;
