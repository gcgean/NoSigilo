-- 153: dados do arquivo original da selfie de verificação (câmera, data da foto,
-- marcas de imagem gerada por IA), lidos no celular antes da compressão.
ALTER TABLE verificacoes_perfil ADD COLUMN IF NOT EXISTS dados_foto_json TEXT;
