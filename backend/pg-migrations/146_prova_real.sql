-- "Pedir foto agora" no chat (30/11/2026): prova de que a pessoa é real.
-- 'pedido' = pediu a foto; 'foto' = foto tirada na câmera do app (visualização única);
-- 'recusou' = preferiu não enviar agora. Fotos de prova nunca passam por IA.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS prova_real TEXT;
