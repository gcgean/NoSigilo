import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryAll } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { cancelarSenha, configDeVideo, gbDoUso, lerUso, limparSinal, marcoDoUso, somarUso, VIVO_LIMITE_GB, VIVO_MAX_MS } from './casaAoVivo.js';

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
  /** Próxima terça às 15h: longe das noites de sexta e sábado, qualquer que seja o dia em que o teste roda. */
  const tercaDeTarde = () => { const d = new Date(Date.now() + 86_400_000); while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(18, 0, 0, 0); return d.getTime(); };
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
    // Sexta e sábado, 19h às 21h de Brasília, é a noite de Portugal: desligada aqui, como em produção.
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_portugal_ativo', '0', ?)", [new Date().toISOString()]);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(Date.now() + 300 * 3_600_000).toISOString(), new Date().toISOString()]);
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

  it('quem foi chamado pode só assistir e ligar a câmera depois; quem chamou sabe', async () => {
    await ligarAoVivo('todos');
    const a = await criar('Duda', 'Casal (Ele/Ela)');
    const b = await criar('Enzo', 'Homem');
    const id = await abrirCabine(a, b);
    const vivoId = (await cab(a, id, 'vivo', { acao: 'chamar' })).body.cabine.vivo.id;
    expect((await cab(b, id, 'vivo', { acao: 'camera', vivoId })).status).toBe(409);
    expect((await cab(b, id, 'vivo', { acao: 'aceitar', vivoId, soAssistir: true })).body.cabine.vivo).toMatchObject({ fase: 'ligado', assistindo: 'eu' });
    const dela = await ver(a, id);
    expect(dela.vivo.assistindo).toBe('outro');
    expect(dela.mensagens.at(-1).texto).toContain('Enzo está só assistindo Duda');
    expect((await config(b, id)).status).toBe(200);
    // Só quem está assistindo liga a própria câmera.
    expect((await cab(a, id, 'vivo', { acao: 'camera', vivoId })).status).toBe(409);
    expect((await cab(b, id, 'vivo', { acao: 'camera', vivoId })).body.cabine.vivo.assistindo).toBeNull();
    expect((await ver(a, id)).vivo.assistindo).toBeNull();
    await cab(a, id, 'vivo', { acao: 'encerrar', vivoId }).expect(200);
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
    expect(JSON.parse(pedido.body)).toEqual({ ttl: 2 * 3600 + 300 });
    expect(await configDeVideo(env, responde(401, {}) as any)).toBeNull();
    expect(await configDeVideo(env, responde(201, { iceServers: [] }) as any)).toBeNull();
    expect(await configDeVideo(env, vi.fn(async () => { throw new Error('rede'); }) as any)).toBeNull();
    expect(await configDeVideo({ NODE_ENV: 'production' })).toBeNull();
  });

  it('conta do gasto: janela de 31 dias, contada para mais, e registro estragado não vira zero', async () => {
    const hoje = Date.parse('2026-12-24T12:00:00Z');
    const uso = somarUso(lerUso(JSON.stringify({ dias: { '2026-10-01': 9e9, '2026-11-24': 3600 }, avisado: 0 })), 3600, hoje);
    expect(uso.dias).toEqual({ '2026-11-24': 3600, '2026-12-24': 3600 });
    expect(gbDoUso(uso)).toBe(4);
    expect([399, 400, 640, 799, 800].map(marcoDoUso)).toEqual([0, 50, 80, 80, 100]);
    // Folga até a parte grátis (1.000 GB): nunca subir sem o dono autorizar.
    expect(VIVO_LIMITE_GB).toBeLessThanOrEqual(800);
    expect(gbDoUso(lerUso(null))).toBe(0);
    expect(() => lerUso('{')).toThrow();
    expect(() => lerUso('{"dias":{"2026-12-24":"x"}}')).toThrow();
    const buscar = vi.fn(async () => new Response(null, { status: 204 }));
    await cancelarSenha({ TURN_KEY_ID: 'k', TURN_KEY_TOKEN: 's' }, 'u:1', buscar as any);
    expect((buscar.mock.calls[0] as any)[0]).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/k/credentials/u%3A1/revoke');
  });

  it('sinais: nada fora do WebRTC', () => {
    expect(limparSinal({ tipo: 'oferta', sdp: 'v=0' + 'x'.repeat(30_000) })).toBeNull();
    expect(limparSinal({ tipo: 'texto', sdp: 'v=0' })).toBeNull();
    expect(limparSinal({ tipo: 'caminho', candidato: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0, extra: 'x' } }))
      .toEqual({ tipo: 'caminho', candidato: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 } });
  });

  it('noite de teste: convidados assinantes ligam a câmera sem admin; não assinante só espia; mulher tem acesso completo', async () => {
    const casal = await criar('Travinha', 'Casal (Ele/Ela)');
    const homem = await criar('Sedutor', 'Homem');
    const naoConvidado = await criar('Outro', 'Homem');
    const semAssinar = await criar('Curioso', 'Homem');
    const mulher = await criar('Livre', 'Mulher');
    await run(db, "UPDATE users SET is_premium = 0, trial_ends_at = '2020-01-01T00:00:00.000Z' WHERE id IN (?, ?)", [semAssinar.id, mulher.id]);
    // O casal está no período grátis: acesso normal, como assinante.
    await run(db, "UPDATE users SET is_premium = 0, trial_ends_at = '2099-01-01T00:00:00.000Z' WHERE id = ?", [casal.id]);
    await ligarAoVivo('teste');
    const emails = ((await queryAll(db, 'SELECT email FROM users WHERE id IN (?, ?, ?, ?)', [casal.id, homem.id, semAssinar.id, mulher.id])) as any[]).map((l) => l.email);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_teste', ?, ?)", [JSON.stringify({ ativo: true, convidados: emails }), new Date().toISOString()]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(tercaDeTarde()));
    const id = await abrirCabine(casal, homem);
    expect((await ver(homem, id)).vivoLiberado).toBe(true);
    // Quem não foi convidado nem enxerga a Casa aberta.
    expect((await post(naoConvidado, 'entrar')).status).not.toBe(200);
    // Regra da Casa: sem assinatura entra e só espia (não convida, então não chega à câmera).
    expect((await post(semAssinar, 'entrar')).body.eu).toMatchObject({ podeFalar: false, espiando: true });
    expect((await post(semAssinar, 'convidar', { para: casal.id })).status).not.toBe(200);
    expect((await cab(semAssinar, id, 'vivo', { acao: 'chamar' })).status).toBe(403);
    expect((await post(mulher, 'entrar')).body.eu.podeFalar).toBe(true);
    const vivoId = (await cab(homem, id, 'vivo', { acao: 'chamar' }).expect(200)).body.cabine.vivo.id;
    await cab(casal, id, 'vivo', { acao: 'aceitar', vivoId }).expect(200);
    expect((await config(homem, id)).status).toBe(200);
    await run(db, "DELETE FROM system_settings WHERE key = 'casa_teste'", []);
  }, 60_000);

  it('trava de gasto: chegou no limite, desliga quem está ao vivo, avisa uma vez e não deixa chamar', async () => {
    const depois = (ms: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(Date.now() + ms)); };
    const guardado = async () => JSON.parse(((await queryAll(db, "SELECT value FROM system_settings WHERE key = 'casa_ao_vivo_uso'", [])) as any[])[0]?.value ?? 'null');
    await ligarAoVivo('todos');
    depois(tercaDeTarde() + 9 * 3600_000 - Date.now());
    const a = await criar('Gil', 'Homem');
    const b = await criar('Hana', 'Mulher');
    let id = await abrirCabine(a, b);
    const chamar = async () => {
      const r = await cab(a, id, 'vivo', { acao: 'chamar' });
      if (r.status !== 200) return r;
      return cab(b, id, 'vivo', { acao: 'aceitar', vivoId: r.body.cabine.vivo.id });
    };
    expect((await chamar()).status).toBe(200);
    // Máximo de senhas por ao vivo.
    for (let i = 0; i < 6; i++) expect((await config(a, id)).status).toBe(200);
    expect((await config(a, id)).status).toBe(429);
    depois(VIVO_MAX_MS + 1000);
    await casa().tick();
    expect((await ver(a, id))?.vivo ?? null).toBeNull();
    const antes = gbDoUso(await guardado());
    expect(antes).toBeGreaterThanOrEqual(4);

    // Falta pouco para o limite: 1 minuto de ao vivo já passa.
    const quase = (VIVO_LIMITE_GB / 2) * 3600 - 90;
    await run(db, "UPDATE system_settings SET value = ? WHERE key = 'casa_ao_vivo_uso'", [JSON.stringify({ dias: { [new Date().toISOString().slice(0, 10)]: quase }, avisado: 80 })]);
    (app.get('casaAvisos') as any).relerUsoDoVivo();
    id = await abrirCabine(a, b);
    expect((await chamar()).status).toBe(200);
    depois(35_000);
    await casa().tick();
    expect((await guardado()).avisado).toBe(100);
    expect(await ver(a, id)).toMatchObject({ vivo: null, vivoLiberado: false });
    expect((await chamar()).status).not.toBe(200);
  }, 60_000);
});
