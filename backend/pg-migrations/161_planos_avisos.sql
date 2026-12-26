-- 161: avisos dos Encontros (26/12/2026).
-- avisar = 1: quem topou viu na tela que o outro recebe "alguem topou", sem o nome. As respostas
-- antigas ficam NULL e nunca geram aviso: foram dadas com a promessa de que ninguem seria avisado.
ALTER TABLE planos_respostas ADD COLUMN IF NOT EXISTS avisar INTEGER;
ALTER TABLE planos_fds ADD COLUMN IF NOT EXISTS topo_avisado_em TEXT;
ALTER TABLE planos_fds ADD COLUMN IF NOT EXISTS lembrado_em TEXT;
