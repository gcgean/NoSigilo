-- 164: par dos Encontros que ninguem comecou a conversar recebe um lembrete, uma vez (01/01/2027).
ALTER TABLE planos_pares ADD COLUMN IF NOT EXISTS lembrado_em TEXT;
