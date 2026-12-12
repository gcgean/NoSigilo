-- 152: aplicativo autenticador (TOTP) obrigatório para contas admin.
-- totp_secret: segredo cifrado (AES-GCM, chave derivada do JWT_SECRET).
-- totp_ultimo_passo: último passo de 30 s aceito; o mesmo código não vale duas vezes.
-- totp_recuperacao_json: hashes dos códigos de recuperação ainda não usados.
-- tokens_validos_desde: logins emitidos antes disso deixam de valer.
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_ativado_em TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_ultimo_passo INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_recuperacao_json TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tokens_validos_desde TEXT;
