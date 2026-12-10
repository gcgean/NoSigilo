-- 149: caminho de quem ainda não assinou (bloqueio -> planos -> forma -> cobrança -> pago)
-- e as telas que a conta nova visita nas primeiras 72 h, para saber onde param.
CREATE TABLE IF NOT EXISTS funil_assinatura (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  evento TEXT NOT NULL,
  tela TEXT,
  detalhe TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_funil_assinatura_created ON funil_assinatura (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_funil_assinatura_user ON funil_assinatura (user_id, created_at);
-- Teste dos 5 vídeos grátis para homem novo: quais vídeos ele já liberou.
ALTER TABLE users ADD COLUMN IF NOT EXISTS videos_amostra_json TEXT;
