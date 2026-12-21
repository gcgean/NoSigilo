import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryOne } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { apurar, semanaDaNoite, semanaFechouEm } from './casaDestaque.js';

describe('Destaque da Semana: regras', () => {
  it('sexta conta para o sábado seguinte e a semana fecha domingo às 2h', () => {
    expect(semanaDaNoite('2026-12-25', 'sexta')).toBe('2026-12-26');
    expect(semanaDaNoite('2026-12-26', 'sabado')).toBe('2026-12-26');
    expect(new Date(semanaFechouEm('2026-12-26')).toISOString()).toBe('2026-12-27T05:00:00.000Z');
  });
  it('ganha quem tem mais votos, empate leva os dois e menos de 3 não leva', () => {
    expect(apurar([
      { categoria: 'casal', candidato_id: 'a', n: 5 }, { categoria: 'casal', candidato_id: 'b', n: '5' }, { categoria: 'casal', candidato_id: 'c', n: 2 },
      { categoria: 'mulher', candidato_id: 'm', n: 2 },
      { categoria: 'homem', candidato_id: 'h', n: 3 },
    ])).toEqual([
      { categoria: 'casal', userId: 'a', votos: 5 }, { categoria: 'casal', userId: 'b', votos: 5 },
      { categoria: 'homem', userId: 'h', votos: 3 },
    ]);
  });
});

describe('Destaque da Semana: votar e apurar', () => {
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
  const get = (u: U) => request(app).get('/api/casa/destaque').set('Authorization', `Bearer ${u.token}`);
  const votar = (u: U, categoria: string, candidato: string) => request(app).post('/api/casa/destaque').set('Authorization', `Bearer ${u.token}`).send({ categoria, candidato });
  const entrar = (u: U) => request(app).post('/api/casa/cuckold/entrar').set('Authorization', `Bearer ${u.token}`).send({});
  const ping = (u: U) => request(app).post('/api/casa/cuckold/ping').set('Authorization', `Bearer ${u.token}`).send({});
  const tokens = async (u: U) => Number(((await queryOne(db, 'SELECT token_points AS t FROM users WHERE id = ?', [u.id])) as any)?.t || 0);

  it('vota só depois de 10 min, nunca em si mesmo; sexta e sábado somam; coroa no perfil e tokens', async () => {
    const ela = await criar('Ela', 'Mulher');
    const casal = await criar('Casal', 'Casal (Ele/Ela)');
    const eleitores = [await criar('H1', 'Homem'), await criar('H2', 'Homem'), await criar('H3', 'Homem')];
    const todos = [ela, casal, ...eleitores];
    vi.useFakeTimers({ toFake: ['Date'] });
    let agora = Date.parse('2026-12-25T22:30:00-03:00');
    const ir = async (min: number) => { for (let i = 0; i < min; i++) { agora += 60_000; vi.setSystemTime(new Date(agora)); for (const u of todos) await ping(u); } };
    vi.setSystemTime(new Date(agora));
    for (const u of todos) expect((await entrar(u)).status).toBe(200);

    const cedo = await get(eleitores[0]);
    expect(cedo.body.podeVotar).toBe(false);
    expect(cedo.body.motivo).toContain('faltam 10');
    expect((await votar(eleitores[0], 'mulher', ela.id)).status).toBe(403);
    await ir(11);
    const lista = (await get(eleitores[0])).body;
    expect(lista.podeVotar).toBe(true);
    expect(lista.candidatos.mulher.map((p: any) => p.id)).toEqual([ela.id]);
    expect(lista.candidatos.homem.map((p: any) => p.id)).not.toContain(eleitores[0].id);
    expect((await votar(eleitores[0], 'homem', eleitores[0].id)).body.error).toBe('si_mesmo');
    expect((await votar(eleitores[0], 'casal', ela.id)).status).toBe(404);

    // Sexta: dois votos para ela; votar de novo não conta duas vezes.
    expect((await votar(eleitores[0], 'mulher', ela.id)).status).toBe(200);
    expect((await votar(eleitores[1], 'mulher', ela.id)).status).toBe(200);
    expect((await votar(eleitores[1], 'mulher', ela.id)).status).toBe(200);
    expect((await votar(casal, 'homem', eleitores[2].id)).status).toBe(200);
    expect((await get(eleitores[1])).body.meusVotos).toEqual({ mulher: ela.id });

    // Sábado: o terceiro voto para ela. O homem fica com 1 voto e não leva.
    // A Casa fecha de madrugada (o relógio do servidor tira todo mundo das salas).
    vi.setSystemTime(new Date('2026-12-26T10:00:00-03:00'));
    await (app.get('casaAvisos') as { tick: () => Promise<void> }).tick();
    agora = Date.parse('2026-12-26T23:00:00-03:00');
    vi.setSystemTime(new Date(agora));
    for (const u of todos) await entrar(u);
    await ir(11);
    expect((await votar(eleitores[0], 'mulher', ela.id)).status).toBe(200);

    // Antes de fechar não apura; no domingo depois das 2h apura uma vez só.
    const casa = app.get('casaAvisos') as { apurarDestaques: () => Promise<void> };
    const antes = await tokens(ela);
    await casa.apurarDestaques();
    expect(await tokens(ela)).toBe(antes);
    vi.setSystemTime(new Date('2026-12-27T02:10:00-03:00'));
    await casa.apurarDestaques();
    await casa.apurarDestaques();
    expect(await tokens(ela)).toBe(antes + 50);
    const perfil = await request(app).get(`/api/users/${ela.id}`).set('Authorization', `Bearer ${casal.token}`);
    expect(JSON.stringify(perfil.body)).toContain('"casaDestaque":{"categoria":"mulher"');
    expect((await get(casal)).body.destaques).toEqual([expect.objectContaining({ id: ela.id, titulo: 'Mulher da Semana', votos: 3 })]);
    const h = (await queryOne(db, 'SELECT casa_destaque_categoria AS c FROM users WHERE id = ?', [eleitores[2].id])) as any;
    expect(h?.c ?? null).toBeNull();
  }, 90_000);
});
