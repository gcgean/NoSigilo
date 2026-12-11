-- 150: e-mails automáticos dos promotores (primeiro passo, kit d'A Casa,
-- resumo de domingo, reativação). Um registro por envio, para medir retorno
-- (cliques e vendas depois do e-mail) e nunca mandar o mesmo duas vezes.
CREATE TABLE IF NOT EXISTS promotor_emails (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  referencia TEXT NOT NULL,
  enviado_em TEXT NOT NULL,
  status TEXT NOT NULL,
  erro TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_promotor_emails_unico ON promotor_emails (user_id, tipo, referencia);
CREATE INDEX IF NOT EXISTS idx_promotor_emails_tipo ON promotor_emails (tipo, enviado_em);
