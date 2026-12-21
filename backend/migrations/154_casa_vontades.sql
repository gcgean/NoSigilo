-- 154: "O que te dá tesão hoje?" d'A Casa. Até 3 vontades por pessoa, mostradas só
-- para quem combina com ela. Fica guardado de uma noite para a outra.
CREATE TABLE IF NOT EXISTS casa_vontades (
  user_id TEXT PRIMARY KEY,
  vontades_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
