-- 148: quem nao quer receber avisos do Radar no chat (Configuracoes > Privacidade).
-- NULL/1 = recebe (padrao), 0 = nao recebe.
ALTER TABLE users ADD COLUMN IF NOT EXISTS radar_recebe INTEGER;
CREATE INDEX IF NOT EXISTS idx_radar_views_viewer_delivered ON radar_broadcast_views (viewer_user_id, delivered_at);
