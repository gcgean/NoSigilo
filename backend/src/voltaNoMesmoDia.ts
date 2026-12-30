import { createHash, randomUUID } from 'node:crypto';
import { queryAll, run, type DbHandle } from './db.js';
import { bloqueiosEntre, DIAS_NA_ABA, leitorDaLinha, novosParaLeitor, perfisNovosDesde, type PerfilNovo } from './novosNaRegiao.js';

// ─── Convite de volta no mesmo dia (26/12/2026) ──────────────────────────────
// De 10 a 23/12, 45% dos homens novos sumiram nos primeiros 10 minutos e quase nenhum
// assinou. Um convite só por pessoa, no começo da noite, com o que de fato aconteceu na
// região dela. Sem novidade real, não sai nada. Metade recebe e a outra metade só fica
// anotada, para comparar. Liga em system_settings.volta_mesmo_dia: '1' = metade, 'todos' = todos.

export const MINUTOS_DE_VISITA_CURTA = 10;
const HORA_MS = 3_600_000;
/** Perfil de vitrine visita todo homem novo nos primeiros minutos: não é gente e não conta aqui. */
export const GENTE = 'COALESCE(v.is_showcase, 0) = 0 AND COALESCE(v.conta_oficial, 0) = 0 AND COALESCE(v.is_admin, 0) = 0 AND v.deleted_at IS NULL';

export type NovidadesDaRegiao = { casais: number; mulheres: number; outros: number; onde: 'perto' | 'estado' | null; cidade: string; visitas: number; curtidas: number };

/** Das 18h30 às 20h30 de Brasília. */
export function horaDoConvite(agora: number) {
  const br = new Date(agora - 3 * HORA_MS);
  const min = br.getUTCHours() * 60 + br.getUTCMinutes();
  return min >= 18 * 60 + 30 && min < 20 * 60 + 30;
}

/** Sempre o mesmo grupo para a mesma conta. */
export function recebeConvite(userId: string) {
  return createHash('sha256').update(`volta-dia:${userId}`).digest()[0] % 2 === 0;
}

/** Ficou pouco: a última visita foi logo depois do cadastro. */
export function visitaCurta(criadoEm: string, vistoEm: unknown) {
  if (!vistoEm) return true;
  const visto = vistoEm instanceof Date ? vistoEm.getTime() : Date.parse(String(vistoEm));
  return visto - Date.parse(criadoEm) < MINUTOS_DE_VISITA_CURTA * 60_000;
}

/** Quem chegou na região e combina com a pessoa. Até 50 km; sem ninguém ali, o estado. */
export function contarChegadas(lista: Array<Pick<PerfilNovo, 'gender'> & { grupo: number }>) {
  const perto = lista.filter((p) => p.grupo <= 1);
  const usar = perto.length > 0 ? perto : lista;
  const casais = usar.filter((p) => String(p.gender || '').startsWith('Casal')).length;
  const mulheres = usar.filter((p) => p.gender === 'Mulher').length;
  return { casais, mulheres, outros: usar.length - casais - mulheres, onde: usar.length === 0 ? null : perto.length > 0 ? 'perto' as const : 'estado' as const };
}

export async function runVoltaNoMesmoDia(db: DbHandle, d: {
  modo: string | null;
  agora?: number;
  email: (p: { userId: string; to: string; nome: string; semFoto: boolean } & NovidadesDaRegiao) => Promise<boolean>;
  push: (userId: string) => Promise<unknown>;
}): Promise<{ enviados: number; comparacao: number }> {
  const agora = d.agora ?? Date.now();
  const r = { enviados: 0, comparacao: 0 };
  if ((d.modo !== '1' && d.modo !== 'todos') || !horaDoConvite(agora)) return r;
  const iso = (ms: number) => new Date(ms).toISOString();
  const pessoas = ((await queryAll(db,
    `SELECT u.id, u.name, u.gender, u.email, u.city, u.state, u.lat, u.lon, u.looking_for_json, u.created_at, u.last_seen_at, u.avatar,
            (SELECT COUNT(DISTINCT pv.visitor_user_id) FROM profile_visits pv JOIN users v ON v.id = pv.visitor_user_id WHERE pv.visited_user_id = u.id AND ${GENTE}) AS visitas,
            (SELECT COUNT(DISTINCT l.user_id) FROM likes l JOIN users v ON v.id = l.user_id WHERE l.target_type = 'user' AND l.target_id = u.id AND ${GENTE}) AS curtidas
       FROM users u
      WHERE u.gender = 'Homem' AND u.created_at >= ? AND u.created_at <= ?
        AND u.email IS NOT NULL AND u.email <> '' AND u.email NOT LIKE '%@nosigilo.internal'
        AND u.deleted_at IS NULL AND u.is_banned = 0 AND COALESCE(u.is_deactivated, 0) = 0
        AND COALESCE(u.is_showcase, 0) = 0 AND COALESCE(u.is_premium, 0) = 0 AND UPPER(COALESCE(u.state, '')) <> 'PT'
        AND ${db.mode === 'pg' ? 'u.notify_email IS NOT FALSE' : '(u.notify_email IS NULL OR u.notify_email != 0)'}
        AND NOT EXISTS (SELECT 1 FROM reengagement_emails re WHERE re.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM funil_assinatura f WHERE f.user_id = u.id
                          AND f.evento IN ('volta_dia_enviado', 'volta_dia_comparacao', 'cobranca_gerou', 'pagou'))
      ORDER BY u.created_at`,
    [iso(agora - 26 * HORA_MS), iso(agora - 3 * HORA_MS)])) as any[]).filter((u) => visitaCurta(String(u.created_at), u.last_seen_at));
  if (!pessoas.length) return r;
  const perfis = await perfisNovosDesde(db, iso(agora - DIAS_NA_ABA * 24 * HORA_MS));
  const bloqueios = await bloqueiosEntre(db, pessoas.map((u) => String(u.id)));
  let errosSeguidos = 0;
  for (const u of pessoas) {
    if (errosSeguidos >= 5) break; // cota do Resend acabou ou serviço fora
    const id = String(u.id);
    const chegadas = contarChegadas(novosParaLeitor(leitorDaLinha(u), perfis, bloqueios, true));
    const novidades: NovidadesDaRegiao = { ...chegadas, cidade: String(u.city || '').trim(), visitas: Number(u.visitas || 0), curtidas: Number(u.curtidas || 0) };
    if (!novidades.onde && novidades.visitas + novidades.curtidas === 0) continue;
    const recebe = d.modo === 'todos' || recebeConvite(id);
    // Anota antes de mandar: se cair no meio, não repete.
    await run(db, 'INSERT INTO funil_assinatura (id, user_id, evento, tela, detalhe, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), id, recebe ? 'volta_dia_enviado' : 'volta_dia_comparacao', null, null, iso(agora)]);
    if (!recebe) { r.comparacao++; continue; }
    let erro: string | null = null;
    try {
      if (!(await d.email({ userId: id, to: String(u.email), nome: String(u.name || 'você'), semFoto: !u.avatar, ...novidades }))) continue;
      r.enviados++; errosSeguidos = 0;
    } catch (e: any) { erro = String(e?.message ?? e); errosSeguidos++; }
    await run(db, 'INSERT INTO reengagement_emails (id, user_id, sent_at, status, error_message, campaign) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), id, iso(agora), erro ? 'error' : 'sent', erro, 'volta_dia']);
    if (!erro) await d.push(id).catch(() => 0);
    await new Promise((ok) => setTimeout(ok, 120)); // respeita o limite do Resend
  }
  await db.persist();
  if (r.enviados + r.comparacao) console.log(`[volta-dia] enviados=${r.enviados} comparacao=${r.comparacao}`);
  return r;
}
