import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { initDb, queryAll, run, type DbHandle } from './db.js';
import { createApp } from './app.js';
import { avisarVisita, textoDaVisita } from './avisoDeVisita.js';

describe('visitas ao perfil num aviso só', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  const dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);

  beforeAll(async () => {
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } as any });
  }, 90_000);
  afterAll(async () => {
    try { await db.close(); } catch { /* já fechado */ }
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  const pessoa = async (nome: string, vitrine = 0) => {
    const id = randomUUID();
    await run(db, "INSERT INTO users (id, email, password_hash, name, gender, status, created_at, is_showcase) VALUES (?, ?, 'x', ?, 'Mulher', 'active', ?, ?)",
      [id, `${id}@example.com`, nome, new Date().toISOString(), vitrine]);
    return id;
  };
  const avisos = async (id: string) => (await queryAll(db, "SELECT id, description, data_json, is_read FROM notifications WHERE user_id = ? AND type = 'profile.visited' ORDER BY created_at DESC", [id])) as any[];
  const emitidos: string[] = [];
  const io = { to: () => ({ emit: (e: string) => { emitidos.push(e); } }) } as any;
  const visita = (userId: string, actorId: string, actorName: string) => avisarVisita({ db, io }, { userId, actorId, actorName, actorAvatar: null });

  it('escreve o texto para uma, duas ou várias pessoas', () => {
    expect(textoDaVisita(['Ana'], 1)).toBe('Ana visitou seu perfil.');
    expect(textoDaVisita(['Bia', 'Ana'], 2)).toBe('Bia e Ana visitaram seu perfil.');
    expect(textoDaVisita(['Cris', 'Bia', 'Ana'], 15)).toBe('Cris e mais 14 pessoas visitaram seu perfil.');
  });

  it('junta 15 visitas ao mesmo tempo sem perder nenhuma, e só avisa na hora uma vez', async () => {
    const dona = await pessoa('Dona');
    emitidos.length = 0;
    await Promise.all(Array.from({ length: 15 }, (_, i) => visita(dona, `v${i}`, `Pessoa${i}`)));
    const l = await avisos(dona);
    expect(l).toHaveLength(1);
    expect(l[0].description).toBe('Pessoa14 e mais 14 pessoas visitaram seu perfil.');
    expect(JSON.parse(l[0].data_json).pessoas).toHaveLength(15);
    expect(emitidos).toEqual(['notification.created']);
  });

  it('quem volta não conta duas vezes; depois de lido começa outro aviso', async () => {
    const dona = await pessoa('Dona2');
    await visita(dona, 'a', 'Ana');
    await visita(dona, 'b', 'Bia');
    await visita(dona, 'a', 'Ana');
    let l = await avisos(dona);
    expect(l.map((n) => n.description)).toEqual(['Ana e Bia visitaram seu perfil.']);
    await run(db, 'UPDATE notifications SET is_read = 1 WHERE user_id = ?', [dona]);
    await visita(dona, 'c', 'Cris');
    l = await avisos(dona);
    expect(l.map((n) => n.description)).toEqual(['Cris visitou seu perfil.', 'Ana e Bia visitaram seu perfil.']);
  });

  it('aviso começado há mais de 24 h não cresce para sempre', async () => {
    const dona = await pessoa('Dona3');
    await visita(dona, 'a', 'Ana');
    const [n] = await avisos(dona);
    const velho = { ...JSON.parse(n.data_json), desde: new Date(Date.now() - 25 * 3_600_000).toISOString() };
    await run(db, 'UPDATE notifications SET data_json = ? WHERE id = ?', [JSON.stringify(velho), n.id]);
    await visita(dona, 'b', 'Bia');
    expect(await avisos(dona)).toHaveLength(2);
  });

  it('pela rota: gente entra no mesmo aviso; vitrine fica fora da conta', async () => {
    const dona = await pessoa('Dona4');
    const quem = [await pessoa('Ana4'), await pessoa('Bia4'), await pessoa('Vitrine4', 1)];
    for (const id of quem) {
      await request(app).post(`/api/users/${dona}/visit`).set('Authorization', `Bearer ${jwt.sign({ sub: id, userId: id, isAdmin: false }, 'test-secret')}`).expect(200);
    }
    const l = await avisos(dona);
    expect(l.map((n) => n.description).sort()).toEqual(['Bia4 e Ana4 visitaram seu perfil.', 'Vitrine4 visitou seu perfil.']);
  });
});
