-- 147: avaliacao da Casa passa a ser uma por noite (antes era uma por pessoa, para sempre).
DROP INDEX IF EXISTS idx_casa_avaliacoes_user;
CREATE INDEX IF NOT EXISTS idx_casa_avaliacoes_user ON casa_avaliacoes (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_casa_avaliacoes_user_noite ON casa_avaliacoes (user_id, noite);
