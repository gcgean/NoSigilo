-- 157: "Esquentar" no chat (23/12/2026): Verdade ou Desafio e vontades em segredo.
-- esquentar: 'verdade' | 'desafio' | 'vontades' | 'resultado' | 'recusou'.
-- esquentar_json: em 'vontades' guarda o que a pessoa marcou (NUNCA vai para a tela da
-- outra); em 'resultado', so o que combinou.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS esquentar TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS esquentar_json TEXT;
