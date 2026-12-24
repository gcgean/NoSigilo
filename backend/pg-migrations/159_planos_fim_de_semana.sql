-- 159: "Planos do fim de semana" (24/12/2026). fim_de_semana = data do sabado (AAAA-MM-DD).
CREATE TABLE IF NOT EXISTS planos_fds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fim_de_semana TEXT NOT NULL,
  dias_json TEXT NOT NULL,
  com_quem_json TEXT NOT NULL,
  o_que_json TEXT NOT NULL,
  raio_km INTEGER NOT NULL,
  -- Viagem: onde a pessoa vai estar. NULL = a localizacao do proprio perfil.
  cidade TEXT,
  uf TEXT,
  lat DOUBLE PRECISION,
  lon DOUBLE PRECISION,
  -- Ultimo aviso "apareceu alguem que combina" (no maximo 1 a cada 12 horas).
  avisado_em TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_planos_fds_pessoa ON planos_fds(fim_de_semana, user_id);
-- "Topamos" em segredo: o outro lado so sabe se tambem topar.
CREATE TABLE IF NOT EXISTS planos_respostas (
  id TEXT PRIMARY KEY,
  fim_de_semana TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alvo_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resposta TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_planos_respostas_par ON planos_respostas(fim_de_semana, user_id, alvo_id);
CREATE TABLE IF NOT EXISTS planos_pares (
  id TEXT PRIMARY KEY,
  fim_de_semana TEXT NOT NULL,
  user_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_planos_pares_par ON planos_pares(user_a_id, user_b_id, fim_de_semana);
-- Convite de encontro dentro do chat. de_pe e aconteceu: 1 sim, 0 nao, NULL sem resposta.
-- aconteceu e privado: a resposta de um nunca vai para a tela do outro.
CREATE TABLE IF NOT EXISTS encontros (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  criado_por TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outro_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  hora TEXT NOT NULL,
  lugar TEXT NOT NULL,
  inicio_em TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposto',
  respondido_em TEXT,
  de_pe_criador INTEGER,
  de_pe_outro INTEGER,
  aconteceu_criador INTEGER,
  aconteceu_outro INTEGER,
  lembrado_em TEXT,
  perguntado_em TEXT,
  contado_em TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_encontros_conversa ON encontros(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_encontros_inicio ON encontros(status, inicio_em);
-- encontro: 'combinou' (os dois toparam o plano) | 'convite'.
ALTER TABLE messages ADD COLUMN encontro TEXT;
ALTER TABLE messages ADD COLUMN encontro_json TEXT;
-- Depoimento escrito depois do encontro (a marca so aparece se os dois confirmaram).
ALTER TABLE testimonials ADD COLUMN encontro_id TEXT;
ALTER TABLE users ADD COLUMN encontros_reais INTEGER NOT NULL DEFAULT 0;
