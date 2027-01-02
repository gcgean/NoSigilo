/** Rotas e avisos dos "Planos do fim de semana" e do convite de encontro. Regras em planosFds.ts. */
import { randomUUID } from 'node:crypto';
import type express from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import { queryAll, queryOne, run, type DbHandle } from './db.js';
import {
  COM_QUEM, DIAS_DO_PLANO, DIAS_PARA_RESPONDER, HORAS_PARA_PERGUNTAR, LUGARES, O_QUE, RAIOS_KM, combinar, combinouParaTela, encontroParaTela,
  fimDeSemana, fusoDe, instante, lerPlano, ordenarParaResponder, planosLiberados, quandoTexto, relogio, textoDoCombinou, tipoDoPerfil,
} from './planosFds.js';

type Aviso = { userId: string; title: string; body: string; url: string; tag: string; /** Mensagem de chat: só o push, sem o sino. */ soPush?: boolean };
export type Dependencias = {
  db: DbHandle;
  auth: express.RequestHandler;
  distanciaKm: (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => number;
  arredondarKm: (km: number) => number | null;
  perfilPublico: (linha: any, online: boolean) => any;
  premium: (userId: string) => Promise<boolean>;
  casalPodeResponder: (userId: string, conversationId: string) => Promise<boolean>;
  podeMandar: (de: string, para: string) => Promise<boolean>;
  motivoBloqueio: (de: string, para: string) => Promise<string>;
  garantirConversa: (a: string, b: string) => Promise<string>;
  avisar: (aviso: Aviso) => Promise<void>;
  acharCidade: (cidade: string, uf: string) => Promise<{ city: string; state: string; lat: number; lon: number } | null>;
  contaOficial: () => string | null | undefined;
};

const chaveLiberacao = async (db: DbHandle) => ((await queryOne(db, "SELECT value FROM system_settings WHERE key = 'planos_fds'", [])) as any)?.value;
const NAO_SAIU = "COALESCE(u.is_banned, 0) = 0 AND COALESCE(u.is_deactivated, 0) = 0 AND u.deleted_at IS NULL";

type Fds = NonNullable<ReturnType<typeof fimDeSemana>>;
const RAIO_MAXIMO = Math.max(...RAIOS_KM);

/** Quem combina com `u` neste fim de semana. */
async function quemCombina(db: DbHandle, distanciaKm: Dependencias['distanciaKm'], u: any, plano: any, fds: Fds, soEste?: string) {
  // Em viagem vale a cidade do plano; em casa, a localização do perfil.
  const [laDaqui, loDaqui] = plano.lat != null ? [plano.lat, plano.lon] : [u.lat, u.lon];
  if (laDaqui == null || loDaqui == null) return [];
  const meu = { ...lerPlano(plano), tipo: tipoDoPerfil(u.gender) };
  const la = Number(laDaqui); const lo = Number(loDaqui);
  // Caixa em volta antes da conta exata: não varre o país inteiro. O outro pode topar vir de até o raio máximo.
  const dLat = RAIO_MAXIMO / 110 + 0.1; const dLon = dLat / Math.max(0.2, Math.cos((la * Math.PI) / 180));
  const linhas = (await queryAll(db,
    `SELECT u.*, p.dias_json, p.com_quem_json, p.o_que_json, p.raio_km, p.cidade, p.uf, p.avisado_em, COALESCE(p.lat, u.lat) AS plano_lat, COALESCE(p.lon, u.lon) AS plano_lon FROM planos_fds p JOIN users u ON u.id = p.user_id
      WHERE p.fim_de_semana = ? AND p.user_id <> ? ${soEste ? 'AND p.user_id = ?' : ''}
        AND ${NAO_SAIU} AND COALESCE(u.allow_messages, 'everyone') <> 'nobody'
        AND COALESCE(p.lat, u.lat) BETWEEN ? AND ? AND COALESCE(p.lon, u.lon) BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_user_id = ? AND b.blocked_user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_user_id = u.id AND b.blocked_user_id = ?)`,
    [fds.chave, u.id, ...(soEste ? [soEste] : []), la - dLat, la + dLat, lo - dLon, lo + dLon, u.id, u.id])) as any[];
  return linhas.flatMap((x) => {
    // "Quem pode ver nosso perfil": o par só existe se nenhum dos dois se escondeu do outro.
    if (String(x.oculto_para_json || '').includes(`"${u.gender}"`) || String(u.oculto_para_json || '').includes(`"${x.gender}"`)) return [];
    const km = distanciaKm({ lat: la, lon: lo }, { lat: Number(x.plano_lat), lon: Number(x.plano_lon) });
    const emComum = combinar(meu, { ...lerPlano(x), tipo: tipoDoPerfil(x.gender) }, km, fds.dias);
    return emComum ? [{ linha: x, km, emComum }] : [];
  });
}

/** Lista vazia: a menor distância maior que a de agora em que já aparece alguém. */
async function maisLonge(db: DbHandle, distanciaKm: Dependencias['distanciaKm'], u: any, plano: any, fds: Fds, jaRespondi: { has(id: string): boolean }) {
  const meu = Number(plano.raio_km);
  if (meu >= RAIO_MAXIMO) return null;
  const novos = (await quemCombina(db, distanciaKm, u, { ...plano, raio_km: RAIO_MAXIMO }, fds)).filter((x) => !jaRespondi.has(String(x.linha.id)));
  for (const raioKm of RAIOS_KM) {
    const quantos = raioKm > meu ? novos.filter((x) => x.km <= raioKm).length : 0;
    if (quantos) return { raioKm, quantos };
  }
  return null;
}

const HORA = 3_600_000;
/** Abre direto nas fotos para responder, não na lista. */
const URL_RESPONDER = '/planos?responder=1';
let lembrando = false;
const vistoEm = new Map<string, number>();
/**
 * Avisos dos Encontros (a cada 5 min):
 * 1) "alguém topou com você", sem dizer quem, e só com duas ou mais pessoas na lista (com uma só,
 *    "alguém" teria nome: vai o aviso comum de que falta responder);
 * 2) um lembrete por fim de semana, 3 horas depois de marcar: falta responder, ou tem gente mais longe.
 */
export async function lembretesDosPlanos(db: DbHandle, avisar: Dependencias['avisar'], distanciaKm: Dependencias['distanciaKm'], agora = new Date()) {
  if (lembrando) return;
  lembrando = true;
  try {
    const ms = agora.getTime(); const t = agora.toISOString();
    const chaves = [...new Set(['BR', 'PT'].map((uf) => fimDeSemana(agora, fusoDe(uf))?.chave).filter((x): x is string => !!x))];
    const liberacao = await chaveLiberacao(db);
    for (const chave of chaves) {
      const linhas = (await queryAll(db,
        `SELECT p.*, u.id AS uid, u.gender, u.oculto_para_json, u.state, u.lat AS ulat, u.lon AS ulon,
                CASE WHEN EXISTS (SELECT 1 FROM planos_respostas r WHERE r.fim_de_semana = p.fim_de_semana AND r.alvo_id = p.user_id AND r.resposta = 'topo' AND r.avisar = 1
                  AND r.created_at > COALESCE(p.topo_avisado_em, '')) THEN 1 ELSE 0 END AS toparam
           FROM planos_fds p JOIN users u ON u.id = p.user_id WHERE p.fim_de_semana = ? AND ${NAO_SAIU}`, [chave])) as any[];
      for (const p of linhas) {
        const fuso = fusoDe(p.state); const fds = fimDeSemana(agora, fuso); const { hora } = relogio(agora, fuso);
        if (!fds || fds.chave !== chave || hora < 10 || hora >= 22 || !planosLiberados(liberacao, p.state)) continue;
        const faz = (quando: unknown, h: number) => !quando || ms - Date.parse(String(quando)) >= h * HORA;
        const querTopo = Number(p.toparam) === 1 && faz(p.topo_avisado_em, 6);
        const querLembrete = !p.lembrado_em && faz(p.created_at, 3) && faz(p.avisado_em, 12) && ms - (vistoEm.get(p.id) ?? 0) >= 2 * HORA;
        if (!querTopo && !querLembrete) continue;
        vistoEm.set(p.id, ms);
        const u = { id: p.uid, gender: p.gender, oculto_para_json: p.oculto_para_json, state: p.state, lat: p.ulat, lon: p.ulon };
        const respondi = new Map(((await queryAll(db, 'SELECT alvo_id, resposta FROM planos_respostas WHERE fim_de_semana = ? AND user_id = ?', [chave, u.id])) as any[]).map((r) => [String(r.alvo_id), String(r.resposta)]));
        const todos = await quemCombina(db, distanciaKm, u, p, fds);
        const faltam = todos.filter((x) => !respondi.has(String(x.linha.id)));
        const toparam = querTopo ? new Set(((await queryAll(db, "SELECT user_id FROM planos_respostas WHERE fim_de_semana = ? AND alvo_id = ? AND resposta = 'topo' AND avisar = 1", [chave, u.id])) as any[]).map((r) => String(r.user_id))) : new Set<string>();
        // Texto discreto: aparece na tela bloqueada do celular.
        let aviso: { title: string; body: string; url?: string } | null = null;
        if (faltam.some((x) => toparam.has(String(x.linha.id))) && todos.filter((x) => respondi.get(String(x.linha.id)) !== 'topo').length > 1) aviso = { title: 'Alguém topou com você neste fim de semana 🤫', body: 'Toque para descobrir quem.' };
        else if (faltam.length && (querLembrete || toparam.size)) aviso = { title: 'Falta a sua resposta', body: faltam.length === 1 ? 'Um perfil quer o mesmo que você neste fim de semana.' : `${faltam.length} perfis querem o mesmo que você neste fim de semana.` };
        else if (!todos.length && querLembrete) {
          const longe = await maisLonge(db, distanciaKm, u, p, fds, respondi);
          if (longe) aviso = { title: 'Tem gente um pouco mais longe', body: `${longe.quantos === 1 ? 'Um perfil quer' : `${longe.quantos} perfis querem`} o mesmo que você a até ${longe.raioKm} km.` };
        }
        if (!aviso) continue;
        await run(db, `UPDATE planos_fds SET avisado_em = ?, lembrado_em = ?${querTopo ? ', topo_avisado_em = ?' : ''} WHERE id = ?`, [t, t, ...(querTopo ? [t] : []), p.id]);
        await db.persist();
        await avisar({ userId: String(u.id), url: faltam.length ? URL_RESPONDER : '/planos', ...aviso, tag: 'plano-novo' });
      }
    }
  } finally { lembrando = false; }
}

/**
 * Os dois toparam e ninguém escreveu: 3 horas depois, um aviso para cada um, uma vez (01/01/2027:
 * de 10 pares, 4 nunca trocaram uma palavra). Só enquanto sobra dia em comum.
 */
export async function lembrarParesParados(db: DbHandle, avisar: Dependencias['avisar'], podeEscrever: (userId: string, conversationId: string) => Promise<boolean>, agora = new Date()) {
  const ms = agora.getTime(); const t = agora.toISOString();
  const pares = (await queryAll(db,
    `SELECT p.id, p.user_a_id, p.user_b_id, a.state AS uf, c.id AS conversa, m.encontro_json
       FROM planos_pares p JOIN users a ON a.id = p.user_a_id JOIN users b ON b.id = p.user_b_id
       JOIN conversations c ON (c.user_a_id = p.user_a_id AND c.user_b_id = p.user_b_id) OR (c.user_a_id = p.user_b_id AND c.user_b_id = p.user_a_id)
       JOIN messages m ON m.conversation_id = c.id AND m.encontro = 'combinou' AND m.created_at = p.created_at
      WHERE p.lembrado_em IS NULL AND p.created_at > ? AND p.created_at <= ?
        AND ${NAO_SAIU.replaceAll('u.', 'a.')} AND ${NAO_SAIU.replaceAll('u.', 'b.')}
        AND NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = c.id AND x.created_at > p.created_at)
        AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_user_id = p.user_a_id AND k.blocked_user_id = p.user_b_id) OR (k.blocker_user_id = p.user_b_id AND k.blocked_user_id = p.user_a_id))`,
    [new Date(ms - 4 * 24 * HORA).toISOString(), new Date(ms - 3 * HORA).toISOString()])) as any[];
  if (!pares.length) return;
  const liberacao = await chaveLiberacao(db);
  for (const p of pares) {
    const la = relogio(agora, fusoDe(p.uf));
    const datas = Object.values(combinouParaTela('combinou', p.encontro_json)?.datas ?? {}) as string[];
    if (la.hora < 10 || la.hora >= 22 || !datas.some((x) => x >= la.data) || !planosLiberados(liberacao, p.uf)) continue;
    await run(db, 'UPDATE planos_pares SET lembrado_em = ? WHERE id = ?', [t, p.id]);
    await db.persist();
    for (const userId of [String(p.user_a_id), String(p.user_b_id)]) {
      // Texto discreto: aparece na tela bloqueada. Só quem pode escrever encontra a mensagem pronta no campo.
      const body = (await podeEscrever(userId, String(p.conversa))) ? 'A mensagem já está escrita. Toque para enviar.' : 'Vocês dois toparam. Toque para ver a conversa.';
      await avisar({ userId, title: 'Falta só o primeiro oi 😊', body, url: `/chat?conversationId=${encodeURIComponent(p.conversa)}`, tag: `plano:${p.conversa}` });
    }
  }
}

export function registrarPlanos(app: express.Express, d: Dependencias, agora: () => Date = () => new Date()) {
  const { db, auth } = d;
  const eu = async (id: string) => (await queryOne(db, 'SELECT id, name, gender, state, city, lat, lon, oculto_para_json FROM users WHERE id = ?', [id])) as any;
  const meuPlano = async (id: string, chave: string) => (await queryOne(db, 'SELECT * FROM planos_fds WHERE user_id = ? AND fim_de_semana = ?', [id, chave])) as any;
  const online = (req: express.Request, id: string) => !!(req.app.get('presence') as any)?.isOnline?.(id);

  const combinam = (u: any, plano: any, fds: Fds, soEste?: string) => quemCombina(db, d.distanciaKm, u, plano, fds, soEste);

  /** Quem já tinha plano fica sabendo que apareceu alguém que combina, sem precisar voltar para olhar. */
  const avisarQuemCombina = async (u: any, fds: NonNullable<ReturnType<typeof fimDeSemana>>) => {
    const linha = await meuPlano(u.id, fds.chave);
    if (!linha) return;
    const t = agora().getTime(); const limite = new Date(t - 12 * 3_600_000).toISOString();
    const jaResponderam = new Set(((await queryAll(db, 'SELECT user_id FROM planos_respostas WHERE fim_de_semana = ? AND alvo_id = ?', [fds.chave, u.id])) as any[]).map((r) => String(r.user_id)));
    for (const { linha: x } of await combinam(u, linha, fds)) {
      const hora = relogio(new Date(t), fusoDe(x.state)).hora;
      if (hora < 9 || hora >= 22 || jaResponderam.has(String(x.id)) || (x.avisado_em && String(x.avisado_em) > limite)) continue;
      await run(db, 'UPDATE planos_fds SET avisado_em = ? WHERE fim_de_semana = ? AND user_id = ?', [new Date(t).toISOString(), fds.chave, String(x.id)]);
      await d.avisar({ userId: String(x.id), title: 'Tem gente nova para o seu fim de semana', body: 'Alguém quer o mesmo que você. Toque para ver.', url: URL_RESPONDER, tag: 'plano-novo' });
    }
  };

  app.get('/api/planos', auth, async (req, res) => {
    const u = await eu(req.auth!.userId);
    if (!u) { res.status(404).json({ error: 'not_found' }); return; }
    if (!planosLiberados(await chaveLiberacao(db), u.state)) { res.json({ liberado: false }); return; }
    const fds = fimDeSemana(agora(), fusoDe(u.state));
    // "Aconteceu?" vale mesmo fora do fim de semana.
    const passados = (await queryAll(db,
      `SELECT e.*, u.name AS outro_nome, (SELECT MIN(t.id) FROM testimonials t WHERE t.encontro_id = e.id AND t.author_user_id = ?) AS ja_depus FROM encontros e JOIN users u ON u.id = CASE WHEN e.criado_por = ? THEN e.outro_id ELSE e.criado_por END
        WHERE e.status = 'aceito' AND (e.criado_por = ? OR e.outro_id = ?) AND e.inicio_em > ? ORDER BY e.inicio_em ASC LIMIT 20`,
      [u.id, u.id, u.id, u.id, new Date(agora().getTime() - DIAS_PARA_RESPONDER * 86_400_000).toISOString()])) as any[];
    const encontros = passados.map((r) => ({ ...encontroParaTela(r, String(u.id), agora().getTime(), fusoDe(u.state)), conversationId: String(r.conversation_id), nome: String(r.outro_nome || '') }))
      .filter((x) => !x.passou || x.perguntar);
    const base = { liberado: true, temLocal: u.lat != null && u.lon != null, minhaCidade: u.city ? String(u.city) : null, tipo: tipoDoPerfil(u.gender), encontros };
    if (!fds) { res.json({ ...base, aberto: false, plano: null, perfis: [] }); return; }
    const linha = await meuPlano(u.id, fds.chave);
    const plano = linha ? lerPlano(linha) : null;
    let perfis: any[] = []; let toparam: any[] = []; let respondidos: any[] = []; let alguemTopou = false; let sugestao: Awaited<ReturnType<typeof maisLonge>> = null;
    if (linha) {
      const respondi = new Map(((await queryAll(db, 'SELECT alvo_id, resposta FROM planos_respostas WHERE fim_de_semana = ? AND user_id = ?', [fds.chave, u.id])) as any[]).map((r) => [String(r.alvo_id), String(r.resposta)]));
      const pares = (await queryAll(db, 'SELECT user_a_id, user_b_id FROM planos_pares WHERE fim_de_semana = ? AND (user_a_id = ? OR user_b_id = ?)', [fds.chave, u.id, u.id])) as any[];
      const comPar = new Set(pares.map((p) => (String(p.user_a_id) === String(u.id) ? String(p.user_b_id) : String(p.user_a_id))));
      const cartao = ({ linha: x, km, emComum }: any) => ({ ...d.perfilPublico(x, online(req, String(x.id))), distanceKm: d.arredondarKm(km), vemAteVoce: km > Number(linha.raio_km), emComum, estaraEm: x.cidade ? String(x.cidade) : null });
      const todos = (await combinam(u, linha, fds)).sort((a, b) => Number(!!b.linha.is_verified) - Number(!!a.linha.is_verified) || a.km - b.km);
      const quemTopou = new Set(((await queryAll(db, "SELECT user_id FROM planos_respostas WHERE fim_de_semana = ? AND alvo_id = ? AND resposta = 'topo' AND avisar = 1", [fds.chave, u.id])) as any[]).map((r) => String(r.user_id)));
      const faltam = todos.filter((x) => !respondi.has(String(x.linha.id)) && !comPar.has(String(x.linha.id)));
      perfis = ordenarParaResponder(faltam, (x) => String(x.linha.id), quemTopou, `${fds.chave}:${u.id}`).slice(0, 60).map(cartao);
      // Só o que EU respondi: não diz nada sobre a resposta do outro.
      respondidos = todos.filter((x) => respondi.has(String(x.linha.id)) && !comPar.has(String(x.linha.id))).slice(0, 60).map((x) => ({ ...cartao(x), minhaResposta: respondi.get(String(x.linha.id)) }));
      toparam = todos.filter((x) => comPar.has(String(x.linha.id))).map(cartao);
      if (!todos.length) sugestao = await maisLonge(db, d.distanciaKm, u, linha, fds, respondi);
      // Continua valendo depois de passar alguém: se sumisse, mostraria quem era.
      const podeSer = todos.filter((x) => !comPar.has(String(x.linha.id)) && respondi.get(String(x.linha.id)) !== 'topo');
      if (podeSer.length > 1) alguemTopou = podeSer.some((x) => quemTopou.has(String(x.linha.id)));
      for (const t of toparam) t.conversationId = await d.garantirConversa(String(u.id), String(t.id));
    }
    res.json({ ...base, aberto: true, dias: fds.dias, datas: fds.datas, plano, perfis, toparam, respondidos, alguemTopou, sugestao });
  });

  app.put('/api/planos', auth, async (req, res) => {
    const p = z.object({
      dias: z.array(z.enum(DIAS_DO_PLANO)).min(1).max(3), comQuem: z.array(z.enum(COM_QUEM)).min(1).max(4),
      oQue: z.array(z.enum(O_QUE)).min(1).max(3), raioKm: z.number().int().refine((n) => (RAIOS_KM as readonly number[]).includes(n)),
      cidade: z.string().trim().min(3).max(80).nullish(), uf: z.string().trim().length(2).nullish(),
    }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: 'invalid_input', message: 'Marque pelo menos uma opção em cada pergunta.' }); return; }
    const u = await eu(req.auth!.userId);
    if (!u || !planosLiberados(await chaveLiberacao(db), u.state)) { res.status(403).json({ error: 'nao_liberado' }); return; }
    const fds = fimDeSemana(agora(), fusoDe(u.state));
    if (!fds) { res.status(409).json({ error: 'fechado', message: 'Os encontros abrem na quinta-feira.' }); return; }
    let viagem: { city: string; state: string; lat: number; lon: number } | null = null;
    if (p.data.cidade) {
      viagem = p.data.uf ? await d.acharCidade(p.data.cidade, p.data.uf) : null;
      if (!viagem) { res.status(400).json({ error: 'cidade_invalida', message: 'Escolha a cidade na lista.' }); return; }
      const mesma = (a: unknown, b: unknown) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
      if (u.lat != null && mesma(viagem.city, u.city) && mesma(viagem.state, u.state)) viagem = null; // é a própria cidade
    }
    if (!viagem && (u.lat == null || u.lon == null)) { res.status(409).json({ error: 'sem_local', message: 'Escolha a cidade onde vai estar.' }); return; }
    const dias = p.data.dias.filter((x) => fds.dias.includes(x));
    if (!dias.length) { res.status(400).json({ error: 'invalid_input', message: 'Esse dia já passou.' }); return; }
    const t = agora().toISOString();
    await run(db,
      `INSERT INTO planos_fds (id, user_id, fim_de_semana, dias_json, com_quem_json, o_que_json, raio_km, cidade, uf, lat, lon, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (fim_de_semana, user_id) DO UPDATE SET dias_json = excluded.dias_json, com_quem_json = excluded.com_quem_json, o_que_json = excluded.o_que_json, raio_km = excluded.raio_km, cidade = excluded.cidade, uf = excluded.uf, lat = excluded.lat, lon = excluded.lon, updated_at = excluded.updated_at`,
      [randomUUID(), u.id, fds.chave, JSON.stringify(dias), JSON.stringify(p.data.comQuem), JSON.stringify(p.data.oQue), p.data.raioKm, viagem?.city ?? null, viagem?.state ?? null, viagem?.lat ?? null, viagem?.lon ?? null, t, t]);
    await db.persist();
    res.json({ ok: true });
    void avisarQuemCombina(u, fds).catch((e) => console.error('[planos] aviso de quem combina', e));
  });

  app.delete('/api/planos', auth, async (req, res) => {
    const u = await eu(req.auth!.userId);
    const fds = u && fimDeSemana(agora(), fusoDe(u.state));
    if (fds) {
      await run(db, 'DELETE FROM planos_fds WHERE user_id = ? AND fim_de_semana = ?', [u.id, fds.chave]);
      // Desistiu: um "topamos" antigo não pode virar par depois.
      await run(db, "DELETE FROM planos_respostas WHERE user_id = ? AND fim_de_semana = ? AND resposta = 'topo'", [u.id, fds.chave]);
      await db.persist();
    }
    res.json({ ok: true });
  });

  app.post('/api/planos/responder', auth, async (req, res) => {
    const p = z.object({ userId: z.string().min(1).max(100), resposta: z.enum(['topo', 'passo']), avisar: z.boolean().optional() }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: 'invalid_input' }); return; }
    const u = await eu(req.auth!.userId);
    const fds = u && planosLiberados(await chaveLiberacao(db), u.state) ? fimDeSemana(agora(), fusoDe(u.state)) : null;
    const linha = fds ? await meuPlano(u.id, fds.chave) : null;
    const [achou] = linha ? await combinam(u, linha, fds!, p.data.userId) : [];
    if (!achou) { res.status(404).json({ error: 'nao_combina', message: 'Essa pessoa não está mais na lista.' }); return; }
    const outro = achou.linha; const t = agora().toISOString();
    await run(db,
      `INSERT INTO planos_respostas (id, fim_de_semana, user_id, alvo_id, resposta, avisar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (fim_de_semana, user_id, alvo_id) DO UPDATE SET resposta = excluded.resposta, avisar = excluded.avisar, created_at = excluded.created_at`,
      [randomUUID(), fds!.chave, u.id, outro.id, p.data.resposta, p.data.resposta === 'topo' && p.data.avisar ? 1 : null, t]);
    await db.persist();
    const mutuo = p.data.resposta === 'topo' && (await queryOne(db,
      "SELECT 1 AS x FROM planos_respostas WHERE fim_de_semana = ? AND user_id = ? AND alvo_id = ? AND resposta = 'topo'", [fds!.chave, outro.id, u.id]));
    // Enquanto for só de um lado, a resposta não diz nada sobre o outro.
    if (!mutuo) { res.json({ combinou: false }); return; }

    const [a, b] = [String(u.id), String(outro.id)].sort((x, y) => x.localeCompare(y));
    const parId = randomUUID();
    await run(db, 'INSERT INTO planos_pares (id, fim_de_semana, user_a_id, user_b_id, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', [parId, fds!.chave, a, b, t]);
    const conversationId = await d.garantirConversa(a, b);
    // Os dois tocando juntos: só quem gravou o par escreve no chat.
    const par = (await queryOne(db, 'SELECT id FROM planos_pares WHERE fim_de_semana = ? AND user_a_id = ? AND user_b_id = ?', [fds!.chave, a, b])) as any;
    if (String(par?.id) === parId) {
      await run(db, 'UPDATE conversations SET pedido_aceito_em = ? WHERE id = ? AND pedido_para IS NOT NULL AND pedido_aceito_em IS NULL', [t, conversationId]);
      // Entre casal e single, assina o single: o casal pode responder a quem escreveu.
      const autor = tipoDoPerfil(u.gender) === 'casal' && tipoDoPerfil(outro.gender) !== 'casal' ? String(outro.id) : String(u.id);
      const datas = Object.fromEntries(achou.emComum.dias.map((x) => [x, fds!.datas[x]]));
      const cidade = lerPlano(linha).cidade ?? lerPlano(outro).cidade;
      const json = JSON.stringify({ ...achou.emComum, datas, cidade });
      const id = randomUUID(); const content = textoDoCombinou(achou.emComum, cidade);
      await run(db, 'INSERT INTO messages (id, conversation_id, sender_id, content, is_delivered, created_at, encontro, encontro_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, conversationId, autor, content, 1, t, 'combinou', json]);
      await db.persist();
      const io = req.app.get('io') as SocketIOServer | undefined;
      io?.to(conversationId).emit('message.created', { id, conversationId, senderId: autor, content, mediaId: null, mediaUrl: null, mediaMimeType: null, clientId: null, isViewOnce: false, isDelivered: true, createdAt: t, encontro: combinouParaTela('combinou', json) });
      const url = `/chat?conversationId=${encodeURIComponent(conversationId)}`;
      await d.avisar({ userId: String(outro.id), title: '💞 Deu encontro para o fim de semana!', body: `${u.name} também topou. Combinem o dia e a hora no chat.`, url, tag: `plano:${conversationId}` });
    }
    res.json({ combinou: true, conversationId, nome: outro.name });
  });

  // ─── Convite de encontro no chat ───
  const contexto = async (id: string, conversationId: string) => {
    const c = (await queryOne(db, 'SELECT id, user_a_id, user_b_id FROM conversations WHERE id = ?', [conversationId])) as any;
    if (!c || (String(c.user_a_id) !== id && String(c.user_b_id) !== id)) return null;
    const outro = String(c.user_a_id) === id ? String(c.user_b_id) : String(c.user_a_id);
    if (d.contaOficial() && outro === d.contaOficial()) return null;
    const u = await eu(id);
    return { outro, u, fuso: fusoDe(u?.state) };
  };
  const podeConvidar = async (id: string, uf: unknown, outro: string, conversationId: string) => {
    if (!planosLiberados(await chaveLiberacao(db), uf)) return false;
    const [a, b] = [id, outro].sort((x, y) => x.localeCompare(y));
    if (await queryOne(db, 'SELECT 1 AS x FROM planos_pares WHERE user_a_id = ? AND user_b_id = ? LIMIT 1', [a, b])) return true;
    const n = (await queryOne(db,
      `SELECT COALESCE(SUM(CASE WHEN sender_id = ? THEN 1 ELSE 0 END), 0) AS minhas, COALESCE(SUM(CASE WHEN sender_id = ? THEN 1 ELSE 0 END), 0) AS delas FROM messages WHERE conversation_id = ?`,
      [id, outro, conversationId])) as any;
    return Number(n?.minhas || 0) >= 2 && Number(n?.delas || 0) >= 2;
  };
  const podeLer = async (id: string, conversationId: string) => (await d.premium(id)) || (await d.casalPodeResponder(id, conversationId));

  app.get('/api/conversations/:conversationId/encontros', auth, async (req, res) => {
    const id = req.auth!.userId; const conversationId = String(req.params.conversationId);
    const c = await contexto(id, conversationId);
    if (!c) { res.status(404).json({ error: 'not_found' }); return; }
    const linhas = (await queryAll(db, 'SELECT e.*, (SELECT MIN(t.id) FROM testimonials t WHERE t.encontro_id = e.id AND t.author_user_id = ?) AS ja_depus FROM encontros e WHERE e.conversation_id = ? ORDER BY e.created_at ASC', [id, conversationId])) as any[];
    const vejo = await podeLer(id, conversationId);
    res.json({
      liberado: await podeConvidar(id, c.u?.state, c.outro, conversationId),
      hoje: relogio(agora(), c.fuso).data,
      encontros: linhas.filter((r) => vejo || String(r.criado_por) === id).map((r) => encontroParaTela(r, id, agora().getTime(), c.fuso)),
    });
  });

  app.post('/api/conversations/:conversationId/encontros', auth, async (req, res) => {
    const p = z.object({
      acao: z.enum(['propor', 'sugerir', 'aceitar', 'recusar', 'cancelar', 'confirmar', 'aconteceu']),
      encontroId: z.string().max(100).optional(), dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), lugar: z.enum(LUGARES).optional(), sim: z.boolean().optional(),
    }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: 'invalid_input' }); return; }
    const { acao } = p.data; const id = req.auth!.userId; const conversationId = String(req.params.conversationId);
    const c = await contexto(id, conversationId);
    if (!c) { res.status(404).json({ error: 'not_found' }); return; }
    const io = req.app.get('io') as SocketIOServer | undefined;
    const agoraMs = agora().getTime(); const t = agora().toISOString();
    const atual = p.data.encontroId ? (await queryOne(db, 'SELECT * FROM encontros WHERE id = ? AND conversation_id = ?', [p.data.encontroId, conversationId])) as any : null;
    const criei = atual && String(atual.criado_por) === id;
    const vago = atual && atual.status === 'proposto' && Date.parse(atual.inicio_em) > agoraMs;
    const mudou = () => io?.to(conversationId).emit('encontro.atualizado', { conversationId });
    const naoDa = (message = 'Esse convite já mudou. Confira de novo.') => res.status(409).json({ error: 'convite_mudou', message });

    // Resposta privada: não passa pelo chat nem avisa o outro.
    if (acao === 'aconteceu') {
      if (!atual || typeof p.data.sim !== 'boolean' || !encontroParaTela(atual, id, agoraMs, c.fuso).perguntar) { naoDa('Essa pergunta já foi respondida.'); return; }
      await run(db, `UPDATE encontros SET ${criei ? 'aconteceu_criador' : 'aconteceu_outro'} = ? WHERE id = ?`, [p.data.sim ? 1 : 0, atual.id]);
      const r = (await queryOne(db, 'SELECT aconteceu_criador, aconteceu_outro FROM encontros WHERE id = ?', [atual.id])) as any;
      let ganhou = false;
      if (Number(r.aconteceu_criador) === 1 && Number(r.aconteceu_outro) === 1) {
        // A mesma dupla conta uma vez só no selo.
        const repetido = await queryOne(db, 'SELECT 1 AS x FROM encontros WHERE conversation_id = ? AND contado_em IS NOT NULL LIMIT 1', [conversationId]);
        await run(db, 'UPDATE encontros SET contado_em = ? WHERE id = ? AND contado_em IS NULL', [t, atual.id]);
        if (!repetido) {
          await run(db, 'UPDATE users SET encontros_reais = encontros_reais + 1 WHERE id IN (?, ?)', [id, c.outro]);
          ganhou = true;
          await d.avisar({ userId: c.outro, title: '🥂 Você ganhou o selo Encontro real', body: 'Ele mostra que você marca e aparece de verdade.', url: '/profile', tag: 'encontro-real' });
        }
        mudou();
      }
      await db.persist();
      res.json({ ok: true, ganhou });
      return;
    }

    if (!(await podeLer(id, conversationId))) { res.status(403).json({ error: 'premium_required' }); return; }
    if (!(await d.podeMandar(id, c.outro))) { res.status(403).json({ error: 'message_not_allowed', message: await d.motivoBloqueio(id, c.outro) }); return; }

    let content = ''; let novo: { encontroId: string; dia: string; hora: string; lugar: string; inicio: number } | null = null;
    if (acao === 'propor' || acao === 'sugerir') {
      const { dia, hora, lugar } = p.data;
      const inicio = dia && hora ? instante(dia, hora, c.fuso) : NaN;
      if (!dia || !hora || !lugar || Number.isNaN(inicio)) { res.status(400).json({ error: 'invalid_input', message: 'Escolha o dia, a hora e o lugar.' }); return; }
      if (inicio < agoraMs + 15 * 60_000 || inicio > agoraMs + 60 * 86_400_000) { res.status(400).json({ error: 'data_invalida', message: 'Escolha um horário daqui para a frente, em até 60 dias.' }); return; }
      if (acao === 'sugerir') {
        if (!vago || criei) { naoDa(); return; }
        await run(db, "UPDATE encontros SET status = 'trocado', respondido_em = ? WHERE id = ? AND status = 'proposto'", [t, atual.id]);
      } else {
        if (!(await podeConvidar(id, c.u?.state, c.outro, conversationId))) { res.status(403).json({ error: 'nao_liberado', message: 'Conversem um pouco antes de marcar.' }); return; }
        if (await queryOne(db, "SELECT 1 AS x FROM encontros WHERE conversation_id = ? AND status IN ('proposto', 'aceito') AND inicio_em > ? LIMIT 1", [conversationId, t])) {
          naoDa('Já existe um convite em aberto nesta conversa.'); return;
        }
      }
      novo = { encontroId: randomUUID(), dia, hora, lugar, inicio };
      content = `📅 ${acao === 'sugerir' ? 'E se for' : 'Convite para um encontro:'} ${quandoTexto(dia, hora)}`;
    } else if (acao === 'aceitar' || acao === 'recusar') {
      if (!vago || criei) { naoDa(); return; }
      await run(db, "UPDATE encontros SET status = ?, respondido_em = ? WHERE id = ? AND status = 'proposto'", [acao === 'aceitar' ? 'aceito' : 'recusado', t, atual.id]);
      content = acao === 'aceitar' ? `✅ Marcado! ${quandoTexto(atual.dia, atual.hora)}` : 'Nesse dia não dá 😉';
    } else {
      const aberto = atual && Date.parse(atual.inicio_em) > agoraMs && (atual.status === 'aceito' || (acao === 'cancelar' && atual.status === 'proposto' && criei));
      if (!aberto) { naoDa(); return; }
      if (acao === 'cancelar') {
        await run(db, "UPDATE encontros SET status = 'cancelado', respondido_em = ? WHERE id = ?", [t, atual.id]);
        content = atual.status === 'aceito' ? 'Não vai dar para ir desta vez. Vamos marcar outro dia?' : '';
      } else {
        const v = encontroParaTela(atual, id, agoraMs, c.fuso);
        if (!v.ehHoje || v.euConfirmei) { naoDa('A confirmação é no dia do encontro.'); return; }
        await run(db, `UPDATE encontros SET ${criei ? 'de_pe_criador' : 'de_pe_outro'} = 1 WHERE id = ?`, [atual.id]);
        content = '👍 Está de pé!';
      }
    }

    let mensagem: any = null;
    if (content) {
      const mid = randomUUID();
      const tipo = novo ? 'convite' : null;
      const resposta = !novo && atual ? String(atual.message_id) : null;
      await run(db, 'INSERT INTO messages (id, conversation_id, sender_id, content, is_delivered, created_at, reply_to_message_id, encontro) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [mid, conversationId, id, content, 1, t, resposta, tipo]);
      if (novo) {
        await run(db, "INSERT INTO encontros (id, conversation_id, message_id, criado_por, outro_id, dia, hora, lugar, inicio_em, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposto', ?)",
          [novo.encontroId, conversationId, mid, id, c.outro, novo.dia, novo.hora, novo.lugar, new Date(novo.inicio).toISOString(), t]);
      }
      await run(db, 'UPDATE conversations SET pedido_aceito_em = ? WHERE id = ? AND pedido_para = ? AND pedido_aceito_em IS NULL', [t, conversationId, id]);
      mensagem = {
        id: mid, conversationId, senderId: id, content, mediaId: null, mediaUrl: null, mediaMimeType: null, clientId: null, isViewOnce: false, isDelivered: true, createdAt: t,
        encontro: combinouParaTela(tipo, null),
        replyTo: resposta ? { id: resposta, senderId: String(atual.criado_por), content: `📅 ${quandoTexto(atual.dia, atual.hora)}`, hasMedia: false } : null,
      };
      io?.to(conversationId).emit('message.created', mensagem);
      await d.avisar({ userId: c.outro, title: String(c.u?.name || 'Alguém'), body: content, url: `/chat?conversationId=${encodeURIComponent(conversationId)}`, tag: `chat:${conversationId}`, soPush: true });
    }
    await db.persist();
    mudou();
    res.json({ ok: true, mensagem });
  });
}

/** Lembrete no dia e pergunta no dia seguinte. Roda no agendador de 5 minutos, só das 9h às 21h. */
export async function avisosDosEncontros(db: DbHandle, avisar: Dependencias['avisar'], agora = new Date()) {
  const ms = agora.getTime(); const t = agora.toISOString();
  const linhas = (await queryAll(db,
    `SELECT e.*, a.state AS uf FROM encontros e JOIN users a ON a.id = e.criado_por
      WHERE e.status = 'aceito' AND e.inicio_em > ? AND e.inicio_em < ? AND (e.lembrado_em IS NULL OR e.perguntado_em IS NULL)`,
    [new Date(ms - 3 * 86_400_000).toISOString(), new Date(ms + 86_400_000).toISOString()])) as any[];
  for (const r of linhas) {
    const la = relogio(agora, fusoDe(r.uf));
    if (la.hora < 9 || la.hora >= 21) continue;
    const inicio = Date.parse(r.inicio_em);
    const lembrar = !r.lembrado_em && la.data === r.dia && inicio > ms;
    // De manhã, no dia seguinte: nunca na mesma noite.
    const perguntar = !r.perguntado_em && la.data > r.dia && la.hora >= 11 && ms > inicio + HORAS_PARA_PERGUNTAR * 3_600_000;
    if (!lembrar && !perguntar) continue;
    await run(db, `UPDATE encontros SET ${lembrar ? 'lembrado_em' : 'perguntado_em'} = ? WHERE id = ?`, [t, r.id]);
    await db.persist();
    for (const userId of [String(r.criado_por), String(r.outro_id)]) {
      // Texto discreto: aparece na tela bloqueada do celular.
      await avisar(lembrar
        ? { userId, title: 'Hoje tem compromisso marcado', body: `Às ${String(r.hora).replace(/^0/, '').replace(':00', 'h').replace(':', 'h')}. Toque para confirmar se está de pé.`, url: `/chat?conversationId=${encodeURIComponent(r.conversation_id)}`, tag: `encontro:${r.id}` }
        : { userId, title: 'Deu tudo certo ontem?', body: 'Conte em segredo. Só você vê a sua resposta.', url: '/planos', tag: `encontro:${r.id}` });
    }
  }
}
