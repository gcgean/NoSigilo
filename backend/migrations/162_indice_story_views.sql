-- Ja criado em producao em 29/12/2026: o aviso de stories novos lia a tabela inteira para cada pessoa.
CREATE INDEX IF NOT EXISTS idx_story_views_viewer ON story_views (viewer_id, viewed_at);
