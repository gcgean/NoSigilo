import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

import { ordenarParaCasais } from './casaParaCasais.js';

it('ordena: mesma vontade, mesma cidade, mesmo estado, mulher; no empate quem falou por último', () => {
  const base = { combina: false, mesmaCidade: false, mesmoEstado: false, mulher: false, ultimaMsg: 0 };
  const l = [{ ...base, id: 'velho' }, { ...base, id: 'falou', ultimaMsg: 9 }, { ...base, id: 'mulher', mulher: true }, { ...base, id: 'cidade', mesmaCidade: true, mesmoEstado: true }, { ...base, id: 'combina', combina: true }];
  expect(ordenarParaCasais(l).map((x) => x.id)).toEqual(['combina', 'cidade', 'mulher', 'falou', 'velho']);
});

describe('A Casa: combinam com vocês', () => {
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
  async function criar(nome: string, gender: string, procura: string[] = [], cidade: string | null = null) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, looking_for_json, city, state)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?, ?, ?, ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora, gender, JSON.stringify(procura), cidade, cidade ? 'CE' : null]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: { token: string }, sala: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/${sala}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);

  const lista = async (u: { token: string }, sala: string) =>
    (await request(app).get(`/api/casa/${sala}/para-casais`).set('Authorization', `Bearer ${u.token}`)).body.pessoas as any[];

  it('casal vê casais e mulheres de todas as salas e chama para a cabine quem está em outra', async () => {
    const eu = await criar('Eu', 'Casal (Ele/Ela)', [], 'Fortaleza');
    const perto = await criar('Perto', 'Casal (Ele/Ela)', [], 'Fortaleza');
    const mulher = await criar('Mulher', 'Mulher');
    const homem = await criar('Homem', 'Homem');
    const soMulher = await criar('SoMulher', 'Casal (Ele/Ela)', ['Mulher']);
    const bloqueada = await criar('Bloqueada', 'Mulher');
    const vermelha = await criar('Vermelha', 'Mulher');
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b2', bloqueada.id, eu.id, new Date().toISOString()]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:30:00-03:00'));
    for (const u of [eu, mulher, homem, soMulher, bloqueada, vermelha]) expect((await post(u, 'cuckold', 'entrar')).status).toBe(200);
    expect((await post(perto, 'salao', 'entrar')).status).toBe(200);
    await post(vermelha, 'cuckold', 'pulseira', { cor: 'vermelha' });

    const l = await lista(eu, 'cuckold');
    expect(l.map((p) => p.nome)).toEqual(['Perto', 'Mulher']);
    expect(l[0].cidade).toBe('Fortaleza');
    expect(l[0].sala).toBeTruthy();
    expect(l[1]).toMatchObject({ sala: null, cidade: null });
    expect(await lista(homem, 'cuckold')).toEqual([]);
    expect(await lista(mulher, 'cuckold')).toEqual([]);

    // Homem continua chamando só quem está na mesma sala.
    expect((await post(homem, 'cuckold', 'convidar', { para: perto.id })).status).toBe(404);
    const convite = await post(eu, 'cuckold', 'convidar', { para: perto.id });
    expect(convite.status).toBe(200);
    expect((await lista(eu, 'cuckold')).map((p) => p.chamado)).toEqual([true, false]);
    const aceitou = await request(app).post(`/api/casa/convite/${convite.body.id}/responder`).set('Authorization', `Bearer ${perto.token}`).send({ aceitar: true });
    expect(aceitou.status).toBe(200);
    const estado = await request(app).post(`/api/casa/cabine/${aceitou.body.cabineId}/estado`).set('Authorization', `Bearer ${perto.token}`);
    expect(estado.body.cabine.souMembro).toBe(true);
    // Quem está em cabine sai da lista.
    expect((await lista(eu, 'cuckold')).map((p) => p.nome)).toEqual(['Mulher']);
  }, 60_000);

  it('quem recusou não aparece de novo na mesma noite', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:50:00-03:00'));
    const casal = await criar('Outro', 'Casal (Ele/Ela)');
    const nega = await criar('Nega', 'Mulher');
    for (const u of [casal, nega]) await post(u, 'cuckold', 'entrar');
    expect((await lista(casal, 'cuckold')).map((p) => p.nome)).toContain('Nega');
    const c = await post(casal, 'cuckold', 'convidar', { para: nega.id });
    await request(app).post(`/api/casa/convite/${c.body.id}/responder`).set('Authorization', `Bearer ${nega.token}`).send({ aceitar: false });
    expect((await lista(casal, 'cuckold')).map((p) => p.nome)).not.toContain('Nega');
  }, 60_000);
});
