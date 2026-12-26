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
import { criarRetransmissor, limparFaixas, segundosNaTrava, temPlateia } from './casaPlateia.js';

const SDP = 'v=0\r\n';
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

  it('na sala: um por vez; assinante assiste; quem não assina, bloqueado e quem sai não vê', async () => {
    const [ana, leo, rui, bloq] = [await criar('Ana', 'Casal (Ele/Ela)'), await criar('Leo'), await criar('Rui'), await criar('Bloq')];
    const olha = await criar('Olha', 'Homem', false);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b1', ana.id, bloq.id, new Date().toISOString()]);
    for (const u of [ana, leo, rui, bloq, olha]) await post(u, 'cuckold/entrar').expect(200);
    expect((await post(ana, 'cuckold/entrar')).body.podeExibir).toBe(true);
    expect((await publicar(olha, { sala: 'cuckold' })).body.error).toBe('premium_required');
    const { id, sdp } = (await publicar(ana, { sala: 'cuckold' }).expect(200)).body;
    expect(sdp).toBe(SDP);
    // Enquanto conecta ninguém vê, e a vez já é dela.
    expect((await post(leo, 'cuckold/entrar')).body.exibicao).toBeNull();
    expect((await post(leo, `plateia/${id}/assistir`)).status).toBe(409);
    expect((await publicar(rui, { sala: 'cuckold' })).body.error).toBe('ocupado');
    await post(ana, `plateia/${id}/pronta`).expect(200);
    const visto = (await post(leo, 'cuckold/entrar')).body.exibicao;
    expect(visto).toMatchObject({ id, minha: false, dono: { nome: 'Ana' }, assistindo: 0 });
    expect(JSON.stringify(visto)).not.toContain('"s1"');

    expect((await post(leo, `plateia/${id}/assistir`).expect(200)).body).toEqual({ sdp: SDP });
    await post(leo, `plateia/${id}/resposta`, { sdp: SDP }).expect(200);
    expect(pedidos.some((p) => p.metodo === 'PUT' && p.url.endsWith('/renegotiate'))).toBe(true);
    expect((await post(ana, `plateia/${id}/pulso`)).body.assistindo).toBe(1);

    expect((await post(olha, 'cuckold/entrar')).body.exibicao.dono.nome).toBe('Ana');
    expect((await post(olha, `plateia/${id}/assistir`)).body.error).toBe('premium_required');
    expect((await post(bloq, 'cuckold/entrar')).body.exibicao).toBeNull();
    expect((await post(bloq, `plateia/${id}/assistir`)).status).toBe(410);
    expect(enviados.filter((e) => e.para === bloq.id && e.evento === 'casa.exibicao').every((e) => e.dados.exibicao === null)).toBe(true);

    // Saiu da sala: o vídeo é cortado na Cloudflare, não só na tela.
    pedidos = [];
    await post(leo, 'cuckold/sair').expect(200);
    expect((await post(ana, `plateia/${id}/pulso`)).body.assistindo).toBe(0);
    await vi.waitFor(() => expect(cortes()).toHaveLength(1));
    // Quem se exibe saiu: acaba, e outra pessoa pode.
    await post(ana, 'cuckold/sair').expect(200);
    expect((await post(rui, `plateia/${id}/assistir`)).status).toBe(410);
    const outra = (await publicar(rui, { sala: 'cuckold' }).expect(200)).body.id;
    // Caiu e voltou logo: entra na hora. Ficou 5 minutos: dá a vez.
    await post(rui, `plateia/${outra}/encerrar`).expect(200);
    const volta = (await publicar(rui, { sala: 'cuckold' }).expect(200)).body.id;
    const agora = Date.now();
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(agora + 6 * 60_000);
    try {
      expect((await post(rui, `plateia/${volta}/encerrar`)).status).toBe(410); // sem sinal de vida já tinha acabado
      expect((await publicar(rui, { sala: 'cuckold' })).body.error).toBe('espera');
    } finally { relogio.mockRestore(); }
  }, 60_000);

  it('dois ao mesmo tempo: só um entra; sala anônima não tem; parou enquanto conectava, corta', async () => {
    const [a, b] = [await criar('Um'), await criar('Dois')];
    for (const u of [a, b]) await post(u, 'cuckold/entrar').expect(200);
    demora = 80;
    const r = await Promise.all([publicar(a, { sala: 'cuckold' }), publicar(b, { sala: 'cuckold' })]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    const [dono, outro] = r[0].status === 200 ? [a, b] : [b, a];
    const id = r.find((x) => x.status === 200)!.body.id;
    await post(dono, `plateia/${id}/encerrar`).expect(200);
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
