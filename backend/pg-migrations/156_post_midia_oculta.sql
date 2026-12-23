-- 156: postagem cujas fotos viraram privadas (ou cujo arquivo nao existe mais).
-- Sem texto, ela aparecia vazia no feed; agora some para os outros e volta sozinha
-- se a foto for tornada publica de novo.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS midia_oculta INTEGER NOT NULL DEFAULT 0;
UPDATE posts SET midia_oculta = 1
 WHERE media_ids_json IS NOT NULL
   AND media_ids_json NOT IN ('', '[]', 'null')
   AND NOT EXISTS (
     SELECT 1 FROM media m
      WHERE m.user_id = posts.user_id AND m.is_private = 0
        AND posts.media_ids_json LIKE '%' || m.id || '%'
   );
