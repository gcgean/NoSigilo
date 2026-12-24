import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryAll } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { configDeVideo, limparSinal } from './casaAoVivo.js';

describe('A Casa: câmera ao vivo na cabine', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
  }, 90_000);
  afterEach(() => { vi.useRealTimers(); delete process.env.TURN_KEY_ID; delete process.env.TURN_KEY_TOKEN; process.env.NODE_ENV = 'test'; });
  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });
  type U = { id: string; token: string };
  async function criar(nome: string, gender: string): Promise<U> {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora, gender]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: U, rota: string, corpo: object = {}) => request(app).post(`/api/casa/cuckold/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const estado = async (u: U) => (await post(u, 'entrar')).body;
  const casa = () => app.get('casaAvisos') as { tick: () => Promise<void> };


  const enviados: { para: string; evento: string; dados: any }[] = [];
  const cab = (u: U, id: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/cabine/${id}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const config = (u: U, id: string) => request(app).get(`/api/casa/cabine/${id}/vivo/config`).set('Authorization', `Bearer ${u.token}`);
  const ver = async (u: U, id: string) => (await cab(u, id, 'estado')).body.cabine;
  const ligarAoVivo = async (modo: string | null) => {
    await run(db, "DELETE FROM system_settings WHERE key = 'casa_ao_vivo'", []);
    if (modo) await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_ao_vivo', ?, ?)", [modo, new Date().toISOString()]);
  };
  const abrirCabine = async (a: U, b: U) => {
    for (const u of [a, b]) expect((await post(u, 'entrar')).status).toBe(200);
    enviados.length = 0;
    const r = await post(a, 'convidar', { para: b.id });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const convite = enviados.find((e) => e.evento === 'casa.convite')!.dados;
    return (await request(app).post(`/api/casa/convite/${convite.id}/responder`).set('Authorization', `Bearer ${b.token}`).send({ aceitar: true }).expect(200)).body.cabineId as string;
  };
  beforeAll(async () => {
    app.set('io', { to: (sala: string) => ({ emit: (evento: string, dados: unknown) => { enviados.push({ para: sala.replace('user:', ''), evento, dados }); } }), emit: () => {} });
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(Date.now() + 100 * 3_600_000).toISOString(), new Date().toISOString()]);
    await casa().tick();
  }, 60_000);

  it('os dois precisam topar; a porta fecha; o servidor só repassa ao outro; encerrar vale para os dois', async () => {
    await ligarAoVivo('todos');
    const a = await criar('Ana', 'Casal (Ele/Ela)');
    const b = await criar('Beto', 'Homem');
    const fora = await criar('Fora', 'Homem');
    const id = await abrirCabine(a, b);
    expect(await ver(a, id)).toMatchObject({ aberta: true, vivoLiberado: true, vivo: null });
    // Sem ao vivo aceito, ninguém recebe o endereço do retransmissor nem manda sinal.
    expect((await config(a, id)).status).toBe(403);
    expect((await cab(fora, id, 'vivo', { acao: 'chamar' })).status).toBe(403);

    const chamou = (await cab(a, id, 'vivo', { acao: 'chamar' })).body.cabine;
    expect(chamou).toMatchObject({ aberta: false, vivo: { fase: 'convite', euChamei: true, com: 'Beto' } });
    const vivoId = chamou.vivo.id;
    expect((await ver(b, id)).vivo).toMatchObject({ fase: 'convite', euChamei: false, com: 'Ana' });
    expect((await config(a, id)).status).toBe(403);
    // Quem chamou não aceita pelo outro.
    expect((await cab(a, id, 'vivo', { acao: 'aceitar', vivoId })).status).toBe(409);
    expect((await cab(b, id, 'vivo', { acao: 'aceitar', vivoId: 'outro' })).status).toBe(410);
    expect((await cab(b, id, 'vivo', { acao: 'aceitar', vivoId })).body.cabine.vivo.fase).toBe('ligado');
    expect((await config(b, id)).status).toBe(200);

    enviados.length = 0;
    const sinal = { tipo: 'oferta', sdp: 'v=0\r\n' };
    expect((await cab(a, id, 'vivo/sinal', { vivoId, sinal })).status).toBe(200);
    expect(enviados.filter((e) => e.evento === 'casa.cabine.vivo.sinal')).toEqual([{ para: b.id, evento: 'casa.cabine.vivo.sinal', dados: { cabineId: id, vivoId, sinal } }]);
    expect((await cab(fora, id, 'vivo/sinal', { vivoId, sinal })).status).toBe(410);
    expect((await cab(a, id, 'vivo/sinal', { vivoId, sinal: { tipo: 'oferta', sdp: 'oi' } })).status).toBe(400);

    // Ligado, a porta não abre.
    expect((await cab(a, id, 'porta', { abrir: true })).body.error).toBe('ao_vivo');
    expect((await cab(b, id, 'vivo', { acao: 'encerrar', vivoId })).status).toBe(200);
    expect((await ver(a, id)).vivo).toBeNull();
    expect((await cab(a, id, 'vivo/sinal', { vivoId, sinal })).status).toBe(410);
    expect((await config(a, id)).status).toBe(403);
  }, 60_000);

  it('recusa segura novo convite, convite vence, sair desliga e denúncia encerra', async () => {
    const a = await criar('Caio', 'Homem');
    const b = await criar('Duda', 'Mulher');
    const id = await abrirCabine(a, b);
    const v1 = (await cab(a, id, 'vivo', { acao: 'chamar' })).body.cabine.vivo.id;
    expect((await cab(b, id, 'vivo', { acao: 'recusar', vivoId: v1 })).status).toBe(200);
    expect((await cab(a, id, 'vivo', { acao: 'chamar' })).status).toBe(429);
    // Quem recusou pode chamar quando quiser.
    const v2 = (await cab(b, id, 'vivo', { acao: 'chamar' })).body.cabine.vivo.id;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.now() + 2 * 60_000 + 1000));
    expect((await cab(a, id, 'vivo', { acao: 'aceitar', vivoId: v2 })).status).toBe(410);
    vi.useRealTimers();

    const v3 = (await cab(b, id, 'vivo', { acao: 'chamar' })).body.cabine.vivo.id;
    await cab(a, id, 'vivo', { acao: 'aceitar', vivoId: v3 }).expect(200);
    expect((await cab(b, id, 'vivo', { acao: 'denunciar', vivoId: v3, motivo: 'teste' })).status).toBe(200);
    expect((await ver(a, id)).vivo).toBeNull();
    expect((await queryAll(db, "SELECT user_id, outro_id FROM casa_eventos WHERE tipo = 'denuncia' AND user_id = ?", [b.id])) as any[]).toEqual([{ user_id: b.id, outro_id: a.id }]);

    const v4 = (await cab(b, id, 'vivo', { acao: 'chamar' })).body.cabine.vivo.id;
    await cab(a, id, 'vivo', { acao: 'aceitar', vivoId: v4 }).expect(200);
    await cab(a, id, 'sair').expect(200);
    expect((await ver(b, id)).vivo).toBeNull();
  }, 60_000);

  it('desligado é o padrão; modo teste só com admin; produção exige retransmissor', async () => {
    const a = await criar('Edu', 'Homem');
    const b = await criar('Fran', 'Mulher');
    const id = await abrirCabine(a, b);
    let horas = 1;
    const depois = async (modo: string | null) => { await ligarAoVivo(modo); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(Date.now() + 10 * 60_000 * horas++)); };
    await depois(null);
    expect((await ver(a, id)).vivoLiberado).toBe(false);
    expect((await cab(a, id, 'vivo', { acao: 'chamar' })).status).toBe(409);
    await depois('teste');
    expect((await ver(a, id)).vivoLiberado).toBe(false);
    await run(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [b.id]);
    await depois('teste');
    expect((await ver(a, id)).vivoLiberado).toBe(true);
    process.env.NODE_ENV = 'production';
    expect((await ver(a, id)).vivoLiberado).toBe(false);
    process.env.TURN_KEY_ID = 'k'; process.env.TURN_KEY_TOKEN = 's';
    expect((await ver(a, id)).vivoLiberado).toBe(true);
  }, 60_000);

  it('retransmissor: a chave não sai do servidor, só vai endereço TURN, e falha fecha o ao vivo', async () => {
    const env = { NODE_ENV: 'production', TURN_KEY_ID: 'chave1', TURN_KEY_TOKEN: 'segredo1' };
    const responde = (status: number, corpo: unknown) => vi.fn(async () => new Response(JSON.stringify(corpo), { status }));
    const ok = responde(201, { iceServers: [{ urls: ['stun:s:3478'] }, { urls: ['turn:t:3478?transport=udp', 'turns:t:443?transport=tcp'], username: 'u', credential: 'c' }] });
    const c = await configDeVideo(env, ok as any);
    expect(c).toEqual({ soRetransmissor: true, iceServers: [{ urls: ['turn:t:3478?transport=udp', 'turns:t:443?transport=tcp'], username: 'u', credential: 'c' }] });
    expect(JSON.stringify(c)).not.toContain('segredo1');
    const [url, pedido] = ok.mock.calls[0] as any;
    expect(url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/chave1/credentials/generate-ice-servers');
    expect(JSON.parse(pedido.body)).toEqual({ ttl: 5 * 3600 });
    expect(await configDeVideo(env, responde(401, {}) as any)).toBeNull();
    expect(await configDeVideo(env, responde(201, { iceServers: [] }) as any)).toBeNull();
    expect(await configDeVideo(env, vi.fn(async () => { throw new Error('rede'); }) as any)).toBeNull();
    expect(await configDeVideo({ NODE_ENV: 'production' })).toBeNull();
  });

  it('sinais: nada fora do WebRTC', () => {
    expect(limparSinal({ tipo: 'oferta', sdp: 'v=0' + 'x'.repeat(30_000) })).toBeNull();
    expect(limparSinal({ tipo: 'texto', sdp: 'v=0' })).toBeNull();
    expect(limparSinal({ tipo: 'caminho', candidato: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0, extra: 'x' } }))
      .toEqual({ tipo: 'caminho', candidato: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 } });
  });
});
