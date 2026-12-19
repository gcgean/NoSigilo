import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

// 19/12/2026: em 18/12 só 10 mulheres entraram e 7 saíram em até 13 min, cercadas.
describe('A Casa: proteção das mulheres contra abordagens em excesso', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({
      databaseFile: dbFile,
      migrationsDir: path.join(process.cwd(), 'migrations'),
      pgMigrationsDir: path.join(process.cwd(), 'pg-migrations'),
    });
    app = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' },
    });
  }, 90_000);

  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  async function criar(nome: string, gender: string) {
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

  it('limita a 3 homens por 5 min e deixa ela pausar os homens', async () => {
    const ela = await criar('Ela', 'Mulher');
    const homens = [await criar('H1', 'Homem'), await criar('H2', 'Homem'), await criar('H3', 'Homem'), await criar('H4', 'Homem')];
    const casal = await criar('Casal', 'Casal (Ele/Ela)');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:30:00-03:00'));

    const post = (u: { token: string }, rota: string, corpo: object = {}) =>
      request(app).post(`/api/casa/cuckold/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);

    const entrouEla = await post(ela, 'entrar');
    expect(entrouEla.status).toBe(200);
    expect(entrouEla.body.eu.podePausar).toBe(true);
    for (const h of homens) {
      const r = await post(h, 'entrar');
      expect(r.status).toBe(200);
      expect(r.body.eu.podePausar).toBe(false);
    }
    expect((await post(casal, 'entrar')).status).toBe(200);

    // Três homens diferentes abordam: passa. O quarto espera.
    for (const h of homens.slice(0, 3)) expect((await post(h, 'olhar', { para: ela.id })).status).toBe(200);
    const quarto = await post(homens[3], 'olhar', { para: ela.id });
    expect(quarto.status).toBe(409);
    expect(quarto.body.error).toBe('abordagens_lotadas');
    // Quem já abordou continua podendo (convite de cabine do H1).
    expect((await post(homens[0], 'convidar', { para: ela.id })).status).toBe(200);
    // Passados 5 min a janela abre de novo.
    vi.setSystemTime(new Date('2026-12-18T22:36:00-03:00'));
    expect((await post(homens[3], 'olhar', { para: ela.id })).status).toBe(200);

    // Homem não pausa; ela pausa e aparece 🤫 na lista.
    expect((await post(homens[0], 'pausar-abordagens', { ligar: true })).status).toBe(403);
    const pausou = await post(ela, 'pausar-abordagens', { ligar: true });
    expect(pausou.status).toBe(200);
    expect(pausou.body.pausaAte).toBeGreaterThan(Date.now());
    const visto = await post(homens[1], 'entrar');
    expect(visto.body.presentes.find((p: any) => p.id === ela.id)?.pausada).toBe(true);

    // Pausada: homem não marca nem chama pra cabine; casal continua podendo.
    const marcou = await post(homens[1], 'mensagem', { texto: '@Ela oi linda' });
    expect(marcou.status).toBe(409);
    expect(marcou.body.error).toBe('abordagens_pausadas');
    vi.setSystemTime(new Date('2026-12-18T22:37:00-03:00'));
    expect((await post(homens[2], 'convidar', { para: ela.id })).body.error).toBe('abordagens_pausadas');
    expect((await post(casal, 'olhar', { para: ela.id })).status).toBe(200);
    // Mensagem sem marcar ninguém segue normal.
    expect((await post(homens[1], 'mensagem', { texto: 'boa noite sala' })).status).toBe(200);

    // Ela volta a receber.
    const voltou = await post(ela, 'pausar-abordagens', { ligar: false });
    expect(voltou.body.pausaAte).toBeNull();
    vi.setSystemTime(new Date('2026-12-18T22:43:00-03:00'));
    expect((await post(homens[2], 'convidar', { para: ela.id })).status).toBe(200);
  }, 60_000);
});
