import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { criarRetransmissor, limparFaixas, miniaturaValida, segundosNaTrava, temPlateia } from './casaPlateia.js';

const SDP = 'v=0\r\n';
const FOTO = 'data:image/jpeg;base64,/9j/AAAA';
const FAIXAS = [{ mid: '0', tipo: 'video' }, { mid: '1', tipo: 'audio' }];

describe('ao vivo com plateia: regras soltas', () => {
  it('aceita uma câmera e no máximo um microfone', () => {
    expect(limparFaixas(FAIXAS)).toEqual(FAIXAS);
    expect(limparFaixas([{ mid: '0', tipo: 'audio' }])).toBeNull();
    expect(limparFaixas([{ mid: '0', tipo: 'video' }, { mid: '1', tipo: 'video' }])).toBeNull();
    expect(limparFaixas([{ mid: '../x', tipo: 'video' }])).toBeNull();
  });
  it('sem chave não liga; a chave vai só no cabeçalho; endereço trocado não vale em produção; erro de faixa conta como erro', async () => {
    expect(temPlateia({})).toBe(false);
    const buscar = vi.fn(async (url: string, _o: any) => new Response(JSON.stringify(url.endsWith('/new') && url.includes('tracks') ? { tracks: [{ errorCode: 'x' }], sessionDescription: { type: 'answer', sdp: SDP } } : { sessionId: 's1' }), { status: 200 }));
    const r = criarRetransmissor({ NODE_ENV: 'production', SFU_APP_ID: 'app', SFU_APP_SECRET: 'segredo', SFU_URL: 'http://outro' }, buscar as any);
    expect(await r.publicar(SDP, FAIXAS as any)).toBeNull();
    expect(buscar.mock.calls.every(([u]) => u.startsWith('https://rtc.live.cloudflare.com/v1/apps/app/') && !u.includes('segredo'))).toBe(true);
    expect(buscar.mock.calls[0][1].headers.Authorization).toBe('Bearer segredo');
    expect(await criarRetransmissor({ SFU_APP_ID: 'a', SFU_APP_SECRET: 'b' }, (async () => { throw new Error('rede'); }) as any).publicar(SDP, FAIXAS as any)).toBeNull();
  });
  it('miniatura: só JPEG pequeno', () => {
    expect(miniaturaValida(FOTO)).toBe(true);
    for (const x of [null, 'data:image/svg+xml;base64,PHN2', 'https://x.com/a.jpg', `${FOTO}" onerror="`, `data:image/jpeg;base64,/9j/${'A'.repeat(41_000)}`]) expect(miniaturaValida(x)).toBe(false);
  });
  it('uma hora de alguém assistindo conta 0,6 GB na trava única', () => {
    expect((segundosNaTrava(3600) / 3600) * 2).toBeCloseTo(0.6);
  });
});

describe('A Casa: ao vivo com plateia', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  let nuvem: Server;
  let pedidos: { metodo: string; url: string; corpo: any }[] = [];
  let enviados: { para: string; evento: string; dados: any }[] = [];
  let demora = 0;
  let n = 0;
  beforeAll(async () => {
    nuvem = createServer((q, r) => {
      let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => {
        const url = q.url || '';
        const corpo = t ? JSON.parse(t) : null;
        pedidos.push({ metodo: q.method || '', url, corpo });
        const resposta = url.endsWith('/sessions/new') ? { sessionId: `s${++n}` }
          : url.endsWith('/tracks/new') ? { sessionDescription: { type: corpo.sessionDescription ? 'answer' : 'offer', sdp: SDP }, tracks: corpo.tracks.map((_: any, i: number) => ({ mid: String(i) })) }
          : {};
        setTimeout(() => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(resposta)); }, demora);
      });
    });
    await new Promise<void>((ok) => nuvem.listen(0, '127.0.0.1', ok));
    // O jsdom troca o AbortSignal e o fetch do Node não aceita o dele.
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', (u: any, o: any) => real(u, { ...o, signal: undefined }));
    Object.assign(process.env, { SFU_APP_ID: 'app', SFU_APP_SECRET: 'seg', SFU_URL: `http://127.0.0.1:${(nuvem.address() as AddressInfo).port}` });
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
    app.set('io', { to: (s: string) => ({ emit: (evento: string, dados: any) => { enviados.push({ para: s.replace('user:', ''), evento, dados }); } }), emit: () => {} });
    for (const k of ['casa_ao_vivo', 'casa_plateia']) await run(db, 'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [k, 'todos', new Date().toISOString()]);
    // Sexta e sábado, 19h às 21h de Brasília, é a noite de Portugal: desligada aqui, como em produção.
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_portugal_ativo', '0', ?)", [new Date().toISOString()]);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(Date.now() + 100 * 3_600_000).toISOString(), new Date().toISOString()]);
    await (app.get('casaAvisos') as any).tick();
  }, 90_000);
  beforeEach(() => { pedidos = []; enviados = []; demora = 0; });
  afterAll(async () => {
    vi.unstubAllGlobals();
    nuvem?.close();
    for (const k of ['SFU_APP_ID', 'SFU_APP_SECRET', 'SFU_URL']) delete process.env[k];
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });
  type U = { id: string; nome: string; token: string };
  async function criar(nome: string, gender = 'Homem', assina = true): Promise<U> {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const agora = new Date().toISOString();
    await run(db, `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, looking_for_json)
       VALUES (?, ?, ?, ?, 1, ?, 0, ?, ?, ?, 'approved', ?, '[]')`,
      [id, `${id}@example.com`, bcrypt.hashSync('senha123', 4), nome, assina ? 1 : 0, agora, agora, assina ? '2099-01-01T00:00:00.000Z' : '2020-01-01T00:00:00.000Z', gender]);
    await db.persist();
    return { id, nome, token: await entrarNosTestes(app, `${id}@example.com`, 'senha123') };
  }
  const post = (u: U, rota: string, corpo: object = {}) => request(app).post(`/api/casa/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const publicar = (u: U, onde: object) => post(u, 'plateia/publicar', { ...onde, sdp: SDP, faixas: FAIXAS });
  const cortes = () => pedidos.filter((p) => p.url.endsWith('/tracks/close')).map((p) => p.url.split('/').at(-3));

  it('na sala: assinante assiste; quem não assina, bloqueado e quem sai não vê', async () => {
    const [ana, leo, rui, bloq] = [await criar('Ana', 'Casal (Ele/Ela)'), await criar('Leo'), await criar('Rui'), await criar('Bloq')];
    const olha = await criar('Olha', 'Homem', false);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b1', ana.id, bloq.id, new Date().toISOString()]);
    for (const u of [ana, leo, rui, bloq, olha]) await post(u, 'cuckold/entrar').expect(200);
    expect((await post(ana, 'cuckold/entrar')).body.podeExibir).toBe(true);
    expect((await publicar(olha, { sala: 'cuckold' })).body.error).toBe('premium_required');
    const { id, sdp } = (await publicar(ana, { sala: 'cuckold' }).expect(200)).body;
    expect(sdp).toBe(SDP);
    // Enquanto conecta ninguém vê.
    expect((await post(leo, 'cuckold/entrar')).body.exibicoes).toEqual([]);
    expect((await post(leo, `plateia/${id}/assistir`)).status).toBe(409);
    await post(ana, `plateia/${id}/pronta`).expect(200);
    const [visto] = (await post(leo, 'cuckold/entrar')).body.exibicoes;
    expect(visto).toMatchObject({ id, minha: false, dono: { nome: 'Ana' }, assistindo: 0 });
    expect(JSON.stringify(visto)).not.toContain('"s1"');

    expect((await post(leo, `plateia/${id}/assistir`).expect(200)).body).toEqual({ sdp: SDP });
    await post(leo, `plateia/${id}/resposta`, { sdp: SDP }).expect(200);
    expect(pedidos.some((p) => p.metodo === 'PUT' && p.url.endsWith('/renegotiate'))).toBe(true);
    expect((await post(ana, `plateia/${id}/pulso`)).body.assistindo).toBe(1);

    expect((await post(olha, 'cuckold/entrar')).body.exibicoes[0].dono.nome).toBe('Ana');
    expect((await post(olha, `plateia/${id}/assistir`)).body.error).toBe('premium_required');
    expect((await post(bloq, 'cuckold/entrar')).body.exibicoes).toEqual([]);
    expect((await post(bloq, `plateia/${id}/assistir`)).status).toBe(410);
    expect(enviados.filter((e) => e.para === bloq.id && e.evento === 'casa.exibicao').every((e) => e.dados.exibicoes.length === 0)).toBe(true);

    // Saiu da sala: o vídeo é cortado na Cloudflare, não só na tela.
    pedidos = [];
    await post(leo, 'cuckold/sair').expect(200);
    expect((await post(ana, `plateia/${id}/pulso`)).body.assistindo).toBe(0);
    await vi.waitFor(() => expect(cortes()).toHaveLength(1));
    // Quem se exibe foi para outra sala: o vídeo continua na sala onde começou.
    enviados = [];
    await post(ana, 'salao/entrar').expect(200);
    expect(enviados.find((e) => e.para === rui.id && e.evento === 'casa.exibicao')?.dados.exibicoes).toMatchObject([{ id, fora: true, dono: { nome: 'Ana' } }]);
    await post(rui, `plateia/${id}/assistir`).expect(200);
    expect(enviados.filter((e) => e.para === ana.id && e.evento === 'casa.exibicao.minha').at(-1)?.dados).toEqual({ id, assistindo: 1 });
    await post(rui, `plateia/${id}/comentar`, { texto: 'volta' }).expect(200);
    await post(ana, `plateia/${id}/comentar`, { texto: 'já vou' }).expect(200);
    await request(app).get(`/api/casa/plateia/${id}/conversa`).set('Authorization', `Bearer ${ana.token}`).expect(200);
    // Saiu também da outra sala: segue no ar. Voltou: dá para chamar pra cabine de novo.
    await post(ana, 'salao/sair').expect(200);
    expect((await post(ana, `plateia/${id}/pulso`).expect(200)).body.assistindo).toBe(1);
    expect((await post(ana, 'cuckold/entrar')).body.exibicoes[0]).not.toHaveProperty('fora');
    await post(ana, 'cuckold/sair').expect(200);
    // Encerrou: some da sala na hora, e outra pessoa pode.
    enviados = [];
    await post(ana, `plateia/${id}/encerrar`).expect(200);
    expect(enviados.find((e) => e.para === rui.id && e.evento === 'casa.exibicao')?.dados.exibicoes).toEqual([]);
    expect((await post(rui, `plateia/${id}/assistir`)).status).toBe(410);
    const outra = (await publicar(rui, { sala: 'cuckold' }).expect(200)).body.id;
    // Caiu e voltou logo: entra na hora.
    await post(rui, `plateia/${outra}/encerrar`).expect(200);
    const volta = (await publicar(rui, { sala: 'cuckold' }).expect(200)).body.id;
    await post(rui, `plateia/${volta}/encerrar`).expect(200);
  }, 60_000);

  it('conversa do ao vivo: comentar, responder, reagir, apagar e tirar; só para quem está assistindo', async () => {
    const [dona, rui, teo, bloq] = [await criar('Dona', 'Casal (Ele/Ela)'), await criar('Ruic'), await criar('Teoc'), await criar('Bloqc')];
    const olha = await criar('Olhac', 'Homem', false);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b9', dona.id, bloq.id, new Date().toISOString()]);
    for (const u of [dona, rui, teo, bloq, olha]) await post(u, 'cuckold/entrar').expect(200);
    const { id } = (await publicar(dona, { sala: 'cuckold' }).expect(200)).body;
    await post(dona, `plateia/${id}/pronta`).expect(200);
    const acao = (u: U, a: string, corpo: object = {}) => post(u, `plateia/${id}/${a}`, corpo);
    const conversa = (u: U) => request(app).get(`/api/casa/plateia/${id}/conversa`).set('Authorization', `Bearer ${u.token}`);
    // Sem abrir o vídeo não comenta; quem não assina e quem foi bloqueado também não.
    expect((await acao(rui, 'comentar', { texto: 'oi' })).status).toBe(403);
    expect((await acao(olha, 'comentar', { texto: 'oi' })).status).toBe(403);
    expect((await acao(bloq, 'comentar', { texto: 'oi' })).status).toBe(410);
    expect((await conversa(olha)).status).toBe(403);
    expect((await conversa(bloq)).status).toBe(410);
    for (const u of [rui, teo]) await acao(u, 'assistir').expect(200);

    enviados = [];
    await acao(rui, 'comentar', { texto: '  Que   delícia ' }).expect(200);
    const recebidos = enviados.filter((e) => e.evento === 'casa.plateia.comentario');
    expect(recebidos.map((e) => e.para).sort()).toEqual([dona.id, rui.id, teo.id].sort());
    expect(recebidos.find((e) => e.para === rui.id)!.dados.comentario).toMatchObject({ texto: 'Que delícia', meu: true, doDono: false });
    const cid = recebidos[0].dados.comentario.id;
    expect((await acao(rui, 'comentar', { texto: 'de novo' })).body.error).toBe('devagar');
    expect((await acao(teo, 'comentar', { texto: 'entra em www.x.com' })).body.error).toBe('link');
    await acao(dona, 'comentar', { texto: 'Gostou, né?', respostaA: cid }).expect(200);
    await acao(dona, 'reagir-comentario', { comentarioId: cid, reacao: 'devil' }).expect(200);
    await acao(teo, 'reagir-comentario', { comentarioId: cid, reacao: 'fire' }).expect(200);
    expect((await acao(teo, 'reagir-comentario', { comentarioId: cid, reacao: 'xx' })).status).toBe(400);
    let lista = (await conversa(teo).expect(200)).body.comentarios;
    expect(lista[0]).toMatchObject({ reacoes: [{ id: 'devil', n: 1 }, { id: 'fire', n: 1 }], minhaReacao: 'fire', donoReagiu: 'devil' });
    expect(lista[1]).toMatchObject({ doDono: true, resposta: { id: cid, nome: 'Ruic', trecho: 'Que delícia' } });
    await acao(teo, 'reagir-comentario', { comentarioId: cid, reacao: 'fire' }).expect(200);
    expect((await conversa(teo)).body.comentarios[0].minhaReacao).toBeNull();

    // Reações do ao vivo: têm teto por pessoa e quem se exibe não infla a própria.
    for (let i = 0; i < 8; i++) await acao(rui, 'reagir', { reacao: 'splash', n: 99 }).expect(200);
    await acao(dona, 'reagir', { reacao: 'heart', n: 10 }).expect(200);
    expect((await conversa(dona)).body.curtidas).toBe(50);

    // Só a pessoa ou quem se exibe apaga; só quem se exibe tira alguém.
    expect((await acao(teo, 'apagar-comentario', { comentarioId: cid })).status).toBe(403);
    expect((await acao(teo, 'tirar', { comentarioId: cid })).status).toBe(403);
    enviados = [];
    await acao(dona, 'tirar', { comentarioId: cid }).expect(200);
    expect(enviados.some((e) => e.para === rui.id && e.evento === 'casa.plateia.fim')).toBe(true);
    expect(enviados.find((e) => e.para === teo.id && e.evento === 'casa.plateia.apagado')!.dados.comentarios).toEqual([cid]);
    expect((await acao(rui, 'assistir')).status).toBe(410);
    expect((await post(rui, 'cuckold/entrar')).body.exibicoes).toEqual([]);
    lista = (await conversa(teo)).body.comentarios;
    expect(lista.map((x: any) => x.texto)).toEqual(['Gostou, né?']);
    await acao(dona, 'encerrar').expect(200);
    expect((await conversa(teo)).status).toBe(410);
    for (const u of [dona, rui, teo, bloq, olha]) await post(u, 'cuckold/sair').expect(200);
  }, 60_000);

  it('avisa quem curtiu, do mesmo estado e fora da Casa, só quando quem se exibe escolhe', async () => {
    const star = await criar('Star', 'Mulher');
    const [fora, dentro, outroUf, naoCurtiu, bloq] = [await criar('Fora'), await criar('Dentro'), await criar('OutroUf'), await criar('NaoCurtiu'), await criar('BloqStar')];
    const agora = new Date().toISOString();
    for (const u of [star, fora, dentro, naoCurtiu, bloq]) await run(db, "UPDATE users SET state = 'CE', last_seen_at = ? WHERE id = ?", [agora, u.id]);
    await run(db, "UPDATE users SET state = 'SP', last_seen_at = ? WHERE id = ?", [agora, outroUf.id]);
    for (const u of [fora, dentro, outroUf, bloq]) await run(db, "INSERT INTO likes (id, user_id, target_type, target_id, created_at) VALUES (?, ?, 'user', ?, ?)", [`lk-${u.id}`, u.id, star.id, agora]);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b10', star.id, bloq.id, agora]);
    await post(star, 'salao/entrar').expect(200);
    await post(dentro, 'cuckold/entrar').expect(200);
    const avisos = () => enviados.filter((e) => e.evento === 'casa.vivo.aviso');
    const umaVez = async (corpo: object) => {
      enviados = [];
      const { id } = (await publicar(star, { sala: 'salao' }).expect(200)).body;
      await post(star, `plateia/${id}/pronta`, corpo).expect(200);
      await new Promise((r) => setTimeout(r, 400));
      return id;
    };
    const a = await umaVez({});
    expect(avisos()).toEqual([]);
    await post(star, `plateia/${a}/encerrar`).expect(200);
    const b = await umaVez({ avisar: true });
    expect(avisos().map((e) => e.para)).toEqual([fora.id]);
    expect(avisos()[0].dados).toMatchObject({ id: b, nome: 'Star', url: `/casa?sala=salao&vivo=${b}` });
    expect(enviados.find((e) => e.para === star.id && e.evento === 'casa.aviso')!.dados.texto).toContain('1 pessoa');
    enviados = [];
    await post(star, `plateia/${b}/encerrar`).expect(200);
    expect(enviados.some((e) => e.para === fora.id && e.evento === 'casa.vivo.fim' && e.dados.id === b)).toBe(true);
    // Na mesma noite não avisa de novo.
    const d = await umaVez({ avisar: true });
    expect(avisos()).toEqual([]);
    await post(star, `plateia/${d}/encerrar`).expect(200);
    for (const [u, s] of [[star, 'salao'], [dentro, 'cuckold']] as const) await post(u, `${s}/sair`).expect(200);
  }, 60_000);

  it('avisa quem está online, na Casa ou fora, e procura o tipo de perfil; uma vez por noite', async () => {
    const bia = await criar('Biaon', 'Mulher');
    const nomes = ['quermulher', 'quercasal', 'semfiltro', 'outrasala', 'mesmasala', 'bloqueado', 'pediuparar'];
    const u: Record<string, U> = {};
    for (const n of nomes) u[n] = await criar(n);
    await run(db, `UPDATE users SET looking_for_json = '["Mulher"]' WHERE id IN (?, ?, ?)`, [u.quermulher.id, u.outrasala.id, u.pediuparar.id]);
    await run(db, `UPDATE users SET looking_for_json = '["Casal (Ele/Ela)"]' WHERE id = ?`, [u.quercasal.id]);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b11', bia.id, u.bloqueado.id, new Date().toISOString()]);
    await run(db, 'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [`casa_convite_off:${u.pediuparar.id}`, '1', new Date().toISOString()]);
    const todos = [bia, ...Object.values(u)];
    app.set('presence', { onlineIds: () => todos.map((x) => x.id) });
    await post(bia, 'cuckold/entrar').expect(200);
    await post(u.mesmasala, 'cuckold/entrar').expect(200);
    await post(u.outrasala, 'salao/entrar').expect(200);
    const exibir = async () => {
      enviados = [];
      const { id } = (await publicar(bia, { sala: 'cuckold' }).expect(200)).body;
      await post(bia, `plateia/${id}/pronta`).expect(200);
      await new Promise((r) => setTimeout(r, 400));
      const avisos = enviados.filter((e) => e.evento === 'casa.vivo.aviso');
      await post(bia, `plateia/${id}/encerrar`).expect(200);
      return avisos;
    };
    const avisos = await exibir();
    expect(avisos.map((e) => e.para).sort()).toEqual([u.quermulher.id, u.semfiltro.id, u.outrasala.id].sort());
    expect(avisos[0].dados).toMatchObject({ nome: 'Biaon', motivo: 'procura' });
    expect(await exibir()).toEqual([]);
    app.set('presence', undefined);
    for (const [x, s] of [[bia, 'cuckold'], [u.mesmasala, 'cuckold'], [u.outrasala, 'salao']] as const) await post(x, `${s}/sair`).expect(200);
  }, 60_000);

  it('a Lola chama para se exibir só casal ou mulher, quem mais fala, uma vez por noite', async () => {
    const [homem, casal, mulher] = [await criar('Falante'), await criar('Casalon', 'Casal (Ele/Ela)'), await criar('Quietinha', 'Mulher')];
    for (const x of [homem, casal, mulher]) await post(x, 'cuckold/entrar').expect(200);
    const relogio = vi.spyOn(Date, 'now');
    let agora = new Date().getTime();
    const falar = async (x: U, vezes: number) => { for (let i = 0; i < vezes; i++) { agora += 5000; relogio.mockReturnValue(agora); await post(x, 'cuckold/mensagem', { texto: `boa noite ${i} ${x.nome}` }).expect(200); } };
    const tick = () => (app.get('casaAvisos') as any).tick();
    const convites = () => enviados.filter((e) => e.evento === 'casa.exibir.convite').map((e) => e.para);
    try {
      await falar(homem, 6); await falar(casal, 4); await falar(mulher, 2);
      enviados = [];
      await tick();
      expect(convites()).toEqual([casal.id]);
      enviados = [];
      await tick();
      expect(convites()).toEqual([]);
    } finally { relogio.mockRestore(); }
    for (const x of [homem, casal, mulher]) await post(x, 'cuckold/sair').expect(200);
  }, 60_000);

  it('cabine de três: com dois topando libera, só entre eles', async () => {
    const [a, b, d] = [await criar('Trio1', 'Casal (Ele/Ela)'), await criar('Trio2', 'Casal (Ele/Ela)'), await criar('Trio3', 'Casal (Ele/Ela)')];
    for (const x of [a, b, d]) await post(x, 'cuckold/entrar').expect(200);
    const convite = (await post(a, 'cuckold/convidar', { para: b.id }).expect(200)).body;
    const cab = (await post(b, `convite/${convite.id}/responder`, { aceitar: true }).expect(200)).body.cabineId;
    const na = (x: U, rota: string, corpo: object = {}) => post(x, `cabine/${cab}/${rota}`, corpo);
    await na(d, 'pedir').expect(200);
    for (const x of [a, b]) await na(x, `entrada/${d.id}`, { aprovar: true });
    const estado = async (x: U) => (await na(x, 'estado').expect(200)).body.cabine;
    expect((await estado(a)).membros).toHaveLength(3);
    for (const texto of ['que tesão', 'tô molhada', 'quero chupar', 'vem foder', 'delícia de rabo']) { await na(a, 'mensagem', { texto }).expect(200); await na(b, 'mensagem', { texto }).expect(200); }
    expect((await estado(a)).nivelLiberado).toBeGreaterThanOrEqual(1);
    expect((await na(a, 'esquentar', { quer: true }).expect(200)).body.quente).toBe(false);
    expect((await na(a, 'acao', { acao: 'chupar', alvo: b.id })).body.error).toBe('fria');
    expect((await na(b, 'esquentar', { quer: true }).expect(200)).body.quente).toBe(true);
    await na(a, 'acao', { acao: 'chupar', alvo: b.id }).expect(200);
    // Quem não topou não vira alvo, não age e não mexe na brincadeira dos outros.
    expect((await na(b, 'acao', { acao: 'chupar', alvo: d.id })).body.error).toBe('nao_topou');
    expect((await na(d, 'acao', { acao: 'chupar', alvo: a.id })).body.error).toBe('fria');
    expect((await na(d, 'provocacao', { dado: true })).body.error).toBe('fria');
    expect((await estado(d)).membros.map((m: any) => m.topou)).toEqual([true, true, false]);
    expect((await na(d, 'esquentar', { quer: false }).expect(200)).body.quente).toBe(true);
    // Topou depois: entra na hora. Um dos dois parou: continua entre os que sobraram; só um, esfria.
    await na(d, 'esquentar', { quer: true }).expect(200);
    await na(d, 'acao', { acao: 'chupar', alvo: b.id }).expect(200);
    expect((await na(a, 'esquentar', { quer: false }).expect(200)).body.quente).toBe(true);
    expect((await na(b, 'esquentar', { quer: false }).expect(200)).body.quente).toBe(false);
    for (const x of [a, b, d]) { await na(x, 'sair'); await post(x, 'cuckold/sair').expect(200); }
  }, 60_000);

  it('vários na mesma sala: miniaturas, um vídeo por vez, contagem no mapa e limite de seis', async () => {
    const olha = await criar('Solha', 'Homem', false);
    const quem: U[] = [];
    for (let i = 0; i < 8; i++) quem.push(await criar(`Ex${i}`, i ? 'Homem' : 'Casal (Ele/Ela)'));
    const vendo = quem[7];
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b2', quem[1].id, vendo.id, new Date().toISOString()]);
    for (const u of [...quem, olha]) await post(u, 'cuckold/entrar').expect(200);
    const ids: string[] = [];
    const abrir = async (u: U) => { const { id } = (await publicar(u, { sala: 'cuckold' }).expect(200)).body; await post(u, `plateia/${id}/pronta`).expect(200); return id as string; };
    for (const u of quem.slice(0, 5)) ids.push(await abrir(u));
    // Sobra um lugar e dois pedem juntos: só um entra.
    demora = 80;
    const r = await Promise.all([publicar(quem[5], { sala: 'cuckold' }), publicar(quem[6], { sala: 'cuckold' })]);
    demora = 0;
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(r.find((x) => x.status === 409)!.body.error).toBe('ocupado');

    for (const i of [0, 1, 2]) await post(quem[i], `plateia/${ids[i]}/miniatura`, { img: FOTO }).expect(200);
    await post(quem[0], `plateia/${ids[0]}/miniatura`, { img: 'https://x' }).expect(400);
    expect((await post(vendo, `plateia/${ids[0]}/miniatura`, { img: FOTO })).status).not.toBe(200);
    const fotos = (u: U) => request(app).get('/api/casa/plateia/miniaturas/cuckold').set('Authorization', `Bearer ${u.token}`);
    // Quem me bloqueou não aparece; sem assinatura não recebe foto nenhuma.
    expect(Object.keys((await fotos(vendo).expect(200)).body.fotos).sort()).toEqual([ids[0], ids[2]].sort());
    await fotos(olha).expect(403);
    const noMapa = async (u: U) => (await request(app).get('/api/casa').set('Authorization', `Bearer ${u.token}`)).body.salas.find((s: any) => s.id === 'cuckold').aoVivo;
    expect(await noMapa(quem[0])).toBe(5); // o sexto ainda está conectando
    expect(await noMapa(vendo)).toBe(4);

    await post(vendo, `plateia/${ids[0]}/assistir`).expect(200);
    pedidos = [];
    await post(vendo, `plateia/${ids[2]}/assistir`).expect(200);
    await vi.waitFor(() => expect(cortes()).toHaveLength(1));
    expect((await post(quem[0], `plateia/${ids[0]}/pulso`)).body.assistindo).toBe(0);
    expect((await post(quem[2], `plateia/${ids[2]}/pulso`)).body.assistindo).toBe(1);

    // Sala cheia: quem ficou 5 minutos e saiu dá a vez; os outros seguem no ar.
    const agora = Date.now();
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(agora + 40_000);
    const dono6 = r[0].status === 200 ? quem[5] : quem[6];
    const id6 = r.find((x) => x.status === 200)!.body.id;
    const todos = [...quem.slice(0, 5).map((u, i) => [u, ids[i]] as const), [dono6, id6] as const];
    try {
      for (let k = 1; k <= 9; k++) { relogio.mockReturnValue(agora + k * 40_000); for (const [u, id] of todos) await post(u, `plateia/${id}/pulso`).expect(200); }
      await post(quem[0], `plateia/${ids[0]}/encerrar`).expect(200);
      expect((await publicar(quem[0], { sala: 'cuckold' })).body.error).toBe('espera');
      await post(quem[1], `plateia/${ids[1]}/encerrar`).expect(200);
      await publicar(quem[0], { sala: 'cuckold' }).expect(200);
    } finally { relogio.mockRestore(); }
    for (const u of quem) {
      const minha = (await post(u, 'cuckold/entrar')).body.exibicoes.find((x: any) => x.minha);
      if (minha) await post(u, `plateia/${minha.id}/encerrar`).expect(200);
      await post(u, 'cuckold/sair').expect(200);
    }
  }, 90_000);

  it('outra tela da mesma conta (aba esquecida, endereço antigo) não tira da sala quem está ao vivo', async () => {
    const eva = await criar('Eva', 'Casal (Ele/Ela)');
    await post(eva, 'cuckold/entrar').expect(200);
    // A pessoa foi para o Salão nesta tela e entrou no ar.
    await post(eva, 'salao/entrar').expect(200);
    const { id } = (await publicar(eva, { sala: 'salao' }).expect(200)).body;
    await post(eva, `plateia/${id}/pronta`).expect(200);
    // A aba esquecida pinga a sala antiga: sabe que a pessoa está em outra e não volta.
    expect((await post(eva, 'cuckold/ping')).body).toEqual({ dentro: false, outraSala: 'salao' });
    expect((await post(eva, 'cuckold/entrar', { voltando: true })).body.error).toBe('em_outra_sala');
    expect((await post(eva, `plateia/${id}/pulso`).expect(200)).body.ok).toBe(true);
    expect((await post(eva, 'salao/entrar')).body.exibicoes).toMatchObject([{ id, minha: true }]);
    // Trocar de sala de propósito não encerra (02/01/2027); encerrar, sim.
    await post(eva, 'cuckold/entrar').expect(200);
    await post(eva, `plateia/${id}/pulso`).expect(200);
    await post(eva, `plateia/${id}/encerrar`).expect(200);
    await post(eva, 'cuckold/sair').expect(200);
  }, 60_000);

  it('dois ao mesmo tempo entram; parou enquanto conectava, corta', async () => {
    const [a, b] = [await criar('Um'), await criar('Dois')];
    for (const u of [a, b]) await post(u, 'cuckold/entrar').expect(200);
    demora = 80;
    const r = await Promise.all([publicar(a, { sala: 'cuckold' }), publicar(b, { sala: 'cuckold' })]);
    expect(r.map((x) => x.status)).toEqual([200, 200]);
    const outro = b;
    for (const [u, i] of [[a, 0], [b, 1]] as const) await post(u, `plateia/${r[i].body.id}/encerrar`).expect(200);
    pedidos = [];
    const [pub] = await Promise.all([publicar(outro, { sala: 'cuckold' }), new Promise((ok) => setTimeout(ok, 30)).then(() => post(outro, 'cuckold/sair'))]);
    expect(pub.status).toBe(410);
    await vi.waitFor(() => expect(cortes()).toHaveLength(1));
  }, 60_000);

  it('denúncia: a segunda pessoa encerra; suspeita de menor encerra na primeira e não volta na noite', async () => {
    const [dono, x, y] = [await criar('Dono'), await criar('Xis'), await criar('Ypsi')];
    for (const u of [dono, x, y]) await post(u, 'cuckold/entrar').expect(200);
    const abrir = async () => { const { id } = (await publicar(dono, { sala: 'cuckold' }).expect(200)).body; await post(dono, `plateia/${id}/pronta`); return id; };
    const id = await abrir();
    for (let i = 0; i < 2; i++) await post(x, `plateia/${id}/denunciar`, { motivo: 'Fez algo que não pode aqui' }).expect(200);
    expect((await post(dono, `plateia/${id}/pulso`)).status).toBe(200);
    await post(y, `plateia/${id}/denunciar`, { motivo: 'Fez algo que não pode aqui' }).expect(200);
    expect((await post(dono, `plateia/${id}/pulso`)).status).toBe(410);
    expect((await publicar(dono, { sala: 'cuckold' })).body.message).toContain('nesta noite');
    const outro = await criar('Outro'); await post(outro, 'cuckold/entrar').expect(200);
    const id2 = (await publicar(outro, { sala: 'cuckold' }).expect(200)).body.id; await post(outro, `plateia/${id2}/pronta`);
    await post(x, `plateia/${id2}/denunciar`, { motivo: 'Parece ser menor de idade' }).expect(200);
    expect((await post(outro, `plateia/${id2}/pulso`)).status).toBe(410);
  }, 60_000);

  it('na cabine: só com o sim dos dois; fechar a porta corta quem espia na hora', async () => {
    const [a, b, espia, fora] = [await criar('Duda', 'Casal (Ele/Ela)'), await criar('Enzo'), await criar('Espia'), await criar('Fora')];
    for (const u of [a, b, espia, fora]) await post(u, 'cuckold/entrar').expect(200);
    const convite = (await post(a, 'cuckold/convidar', { para: b.id }).expect(200)).body;
    const cab = (await post(b, `convite/${convite.id}/responder`, { aceitar: true }).expect(200)).body.cabineId;
    const na = (u: U, rota: string, corpo: object = {}) => post(u, `cabine/${cab}/${rota}`, corpo);
    for (const u of [a, b]) await na(u, 'porta', { abrir: true }).expect(200);
    await na(espia, 'espiar').expect(200);
    // Quem chama escolhe mostrar: a porta continua aberta e quem é chamado fica sabendo.
    let r = (await na(a, 'vivo', { acao: 'chamar', plateia: true }).expect(200)).body.cabine;
    expect(r).toMatchObject({ aberta: true, vivo: { plateia: true } });
    expect((await publicar(a, { cabineId: cab })).status).toBe(403); // ainda não aceitou
    r = (await na(b, 'vivo', { acao: 'aceitar', vivoId: r.vivo.id }).expect(200)).body.cabine;
    const vivoId = r.vivo.id;
    const ids = [];
    for (const u of [a, b]) { const { id } = (await publicar(u, { cabineId: cab }).expect(200)).body; await post(u, `plateia/${id}/pronta`).expect(200); ids.push(id); }
    expect((await na(espia, 'estado')).body.cabine.cameras.map((c: any) => c.nome)).toEqual(['Duda', 'Enzo']);
    expect((await na(a, 'estado')).body.cabine.cameras).toEqual([]);
    for (const id of ids) await post(espia, `plateia/${id}/assistir`).expect(200);
    expect((await post(fora, `plateia/${ids[0]}/assistir`)).status).toBe(403);
    expect((await publicar(fora, { cabineId: cab })).status).toBe(403);

    // Um fecha a porta: tudo cortado, e a câmera dos dois continua só entre eles.
    pedidos = [];
    await na(b, 'porta', { abrir: false }).expect(200);
    await vi.waitFor(() => expect(cortes()).toHaveLength(4));
    expect((await post(espia, `plateia/${ids[0]}/pulso`)).status).toBe(410);
    expect((await na(a, 'estado')).body.cabine.vivo).toMatchObject({ id: vivoId, fase: 'ligado', plateia: false });
    // Reabrir no meio também precisa dos dois.
    await na(b, 'porta', { abrir: true }).expect(409); // "sim" de antes da câmera não vale
    await na(b, 'porta', { abrir: true, aoVivo: true }).expect(200);
    expect((await na(a, 'estado')).body.cabine).toMatchObject({ aberta: false, vivo: { plateia: false } });
    await na(a, 'porta', { abrir: true, aoVivo: true }).expect(200);
    expect((await na(a, 'estado')).body.cabine).toMatchObject({ aberta: true, vivo: { plateia: true } });
    await na(a, 'vivo', { acao: 'encerrar', vivoId }).expect(200);
    expect((await publicar(a, { cabineId: cab })).status).toBe(403);
    // Sem escolher mostrar, chamar continua fechando a porta.
    r = (await na(a, 'vivo', { acao: 'chamar' }).expect(200)).body.cabine;
    expect(r).toMatchObject({ aberta: false, vivo: { plateia: false } });
  }, 60_000);
});
