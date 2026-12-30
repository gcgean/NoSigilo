import type { DbHandle } from './db.js';

// "Quem pode ver nosso perfil" (29/12/2026): o dono do perfil escolhe tipos de
// perfil que não o encontram (busca, Match, feed, vídeos, stories, Radar, visita).
// Vale só num sentido e tem uma exceção: quem o próprio dono procurou (curtiu,
// chamou no chat, pediu amizade, combinou encontro) continua vendo.
// N'A Casa não vale: quem está na mesma sala se vê.

export const TIPOS_DE_PERFIL = ['Mulher', 'Homem', 'Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)', 'Transexual', 'Crossdresser (CD)', 'Travesti'] as const;

const VALE_POR_MS = 5 * 60_000;
const ID_SEGURO = /^[A-Za-z0-9_-]{1,80}$/;

export type Visibilidade = {
  /** Trecho " AND ..." que tira da consulta quem se escondeu de quem está vendo. Vazio quando ninguém se escondeu. */
  sql: (coluna: string) => string;
  /** Ids escondidos de quem está vendo. */
  ids: Set<string>;
};
const TUDO_VISIVEL: Visibilidade = { sql: () => '', ids: new Set() };

const guardado = new WeakMap<DbHandle, Map<string, { ate: number; vis: Visibilidade }>>();

/** Alguém mudou a própria visibilidade: vale na hora para todos. */
export const esquecerVisibilidade = (db: DbHandle) => { guardado.delete(db); };

const filtroDoTipo = (tipo: string) => `oc.oculto_para_json LIKE '%"${tipo}"%'`;

async function tipoDeQuemVe(db: DbHandle, id: string): Promise<string | null> {
  const u = (await db.queryOne('SELECT gender, is_admin FROM users WHERE id = ? LIMIT 1', [id])) as any;
  const tipo = String(u?.gender || '');
  if (!u || Number(u.is_admin || 0) === 1 || !(TIPOS_DE_PERFIL as readonly string[]).includes(tipo)) return null;
  return tipo;
}

/** Donos escondidos de `tipo` que já procuraram `quemVe`. `so`: confere apenas este dono. */
async function procuraram(db: DbHandle, quemVe: string, tipo: string, so?: string): Promise<Set<string>> {
  const oc = `JOIN users oc ON oc.id = x.dono AND ${filtroDoTipo(tipo)}${so ? ' AND oc.id = ?' : ''}`;
  const p = so ? [quemVe, so] : [quemVe];
  const consultas: Array<Promise<any[]>> = [
    `SELECT DISTINCT oc.id AS id FROM (SELECT user_id AS dono FROM likes WHERE target_type = 'user' AND target_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT l.user_id AS dono FROM posts po JOIN likes l ON l.target_type = 'post' AND l.target_id = po.id WHERE po.user_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT l.liker_id AS dono FROM stories s JOIN story_likes l ON l.story_id = s.id WHERE s.user_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT from_user_id AS dono FROM friend_requests WHERE to_user_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT to_user_id AS dono FROM friend_requests WHERE status = 'accepted' AND from_user_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT user_b_id AS dono, id AS conversa FROM conversations WHERE user_a_id = ?) x ${oc} WHERE EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = x.conversa AND m.sender_id = oc.id)`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT user_a_id AS dono, id AS conversa FROM conversations WHERE user_b_id = ?) x ${oc} WHERE EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = x.conversa AND m.sender_id = oc.id)`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT user_b_id AS dono FROM planos_pares WHERE user_a_id = ?) x ${oc}`,
    `SELECT DISTINCT oc.id AS id FROM (SELECT user_a_id AS dono FROM planos_pares WHERE user_b_id = ?) x ${oc}`,
  ].map((sql) => db.queryAll(sql, p) as Promise<any[]>);
  return new Set((await Promise.all(consultas)).flat().map((r) => String(r.id)));
}

/** O que `quemVe` não encontra nas listas. Guardado por 5 minutos por pessoa (mudar a própria escolha limpa tudo na hora). */
export async function visibilidadePara(db: DbHandle, quemVe: string): Promise<Visibilidade> {
  if (!ID_SEGURO.test(quemVe)) return TUDO_VISIVEL;
  let mapa = guardado.get(db);
  if (!mapa) guardado.set(db, (mapa = new Map()));
  const pronto = mapa.get(quemVe);
  if (pronto && pronto.ate > Date.now()) return pronto.vis;

  let vis = TUDO_VISIVEL;
  const tipo = await tipoDeQuemVe(db, quemVe);
  const escondidos = tipo
    ? ((await db.queryAll(`SELECT oc.id FROM users oc WHERE ${filtroDoTipo(tipo)}`, [])) as any[]).map((r) => String(r.id))
    : [];
  if (tipo && escondidos.length) {
    const liberados = await procuraram(db, quemVe, tipo);
    liberados.add(quemVe);
    const lista = [...liberados].filter((id) => ID_SEGURO.test(id)).map((id) => `'${id}'`).join(',');
    vis = {
      ids: new Set(escondidos.filter((id) => !liberados.has(id))),
      sql: (coluna) => ` AND (${coluna} NOT IN (SELECT oc.id FROM users oc WHERE ${filtroDoTipo(tipo)}) OR ${coluna} IN (${lista}))`,
    };
  }
  if (mapa.size > 5000) mapa.clear();
  mapa.set(quemVe, { ate: Date.now() + VALE_POR_MS, vis });
  return vis;
}

/** `dono` se escondeu de `quemVe`? Confere na hora, sem guardar: quem acabou de receber a curtida já pode abrir o perfil. */
export async function perfilOcultoPara(db: DbHandle, quemVe: string, dono: string): Promise<boolean> {
  if (!dono || dono === quemVe) return false;
  const d = (await db.queryOne('SELECT oculto_para_json FROM users WHERE id = ? LIMIT 1', [dono])) as any;
  if (!d?.oculto_para_json || d.oculto_para_json === '[]') return false;
  const tipo = await tipoDeQuemVe(db, quemVe);
  if (!tipo || !String(d.oculto_para_json).includes(`"${tipo}"`)) return false;
  return !(await procuraram(db, quemVe, tipo, dono)).has(dono);
}
