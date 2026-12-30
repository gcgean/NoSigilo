-- Quem pode ver o perfil: tipos de perfil que nao encontram este usuario (JSON). NULL = todos veem.
ALTER TABLE users ADD COLUMN oculto_para_json TEXT;
