-- 151: como a pessoa vê A Casa (mapa 3D, planta, por dentro, fundo 3D atrás do
-- chat). Só mede o uso da tela; nada do que é dito ou visto nas salas.
CREATE TABLE IF NOT EXISTS casa_uso (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  evento TEXT NOT NULL,
  detalhe TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_casa_uso_created ON casa_uso (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_casa_uso_evento ON casa_uso (evento, created_at);
