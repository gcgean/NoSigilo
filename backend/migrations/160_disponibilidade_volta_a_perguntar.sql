-- 160: "So online" e "Nao estou buscando" passam a valer 30 dias (antes nunca venciam).
-- Quem ja tinha uma dessas respostas ganha 30 dias a partir de agora.
UPDATE users SET availability_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days')
WHERE availability_status IN ('online_only', 'not_looking') AND availability_until IS NULL;
