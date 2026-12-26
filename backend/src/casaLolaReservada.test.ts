import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

describe('A Casa: Lola fala menos na sala e a lista mostra quem está na cabine (25/12/2026)', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
  }, 90_000);
  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });
  async function criar(nome: string, gender: string, procura: string[] = []) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, looking_for_json)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?, ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora, gender, JSON.stringify(procura)]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: { token: string }, sala: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/${sala}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);

  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('ajuda e "também é de" vão só para quem interessa', async () => {
    const ana = await criar('Ana', 'Mulher', ['Homem']);
    const leo = await criar('Leo', 'Homem', ['Mulher']);
    const rui = await criar('Rui', 'Homem', ['Mulher']);
    await run(db, "UPDATE users SET city = 'Natal', state = 'RN' WHERE id IN (?, ?)", [ana.id, leo.id]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:30:00-03:00'));
    for (const u of [ana, leo, rui]) expect((await post(u, 'salao', 'entrar')).status).toBe(200);
    expect((await post(rui, 'salao', 'mensagem', { texto: 'gente, como funciona aqui?' })).status).toBe(200);
    expect((await post(leo, 'salao', 'mensagem', { texto: 'Sou de Natal, alguém perto?' })).status).toBe(200);
    await espera(300);
    const linhas = (await db.queryAll("SELECT texto, destino_id FROM casa_mensagens WHERE tipo = 'lola' AND destino_id IS NOT NULL", [])) as any[];
    const paraQuem = (trecho: RegExp) => linhas.filter((l) => trecho.test(l.texto)).map((l) => l.destino_id).sort();
    expect(paraQuem(/Relaxa, é fácil/)).toEqual([rui.id]);
    expect(paraQuem(/também é de Natal/)).toEqual([ana.id, leo.id].sort());
    const sala = JSON.stringify((await post(ana, 'salao', 'entrar')).body.mensagens);
    expect(sala).toContain('como funciona aqui');
    expect(sala).not.toContain('Relaxa');
    expect(sala).not.toContain('também é de');
  }, 60_000);

  it('a lista mostra as fotos só com a porta aberta, e esconde quem bloqueou', async () => {
    const casal = await criar('Casal', 'Casal (Ele/Ela)');
    const bia = await criar('Bia', 'Mulher');
    const olha = await criar('Olha', 'Homem');
    const bloq = await criar('Bloq', 'Homem');
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b1', bia.id, bloq.id, new Date().toISOString()]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:40:00-03:00'));
    for (const u of [casal, bia, olha, bloq]) await post(u, 'salao', 'entrar');
    const convite = (await post(casal, 'salao', 'convidar', { para: bia.id })).body;
    const { cabineId } = (await post(bia, 'convite', `${convite.id}/responder`, { aceitar: true })).body;
    const cabine = async (u: { token: string }) => (await request(app).get('/api/casa').set('Authorization', `Bearer ${u.token}`)).body
      .salas.find((s: any) => s.id === 'salao').cabines.find((c: any) => c.id === cabineId);
    for (const u of [casal, bia]) await post(u, 'cabine', `${cabineId}/porta`, { abrir: true });
    expect((await cabine(olha)).membros.map((m: any) => m.nome).sort()).toEqual(['Bia', 'Casal']);
    expect((await cabine(bloq)).membros.map((m: any) => m.nome)).toEqual(['Casal']);
    await post(casal, 'cabine', `${cabineId}/porta`, { abrir: false });
    expect((await cabine(olha)).aberta).toBe(false);
    expect((await cabine(olha)).membros).toBeUndefined();
  }, 60_000);
});
