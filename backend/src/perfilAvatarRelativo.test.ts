import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, queryOne, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

// 18/12/2026: a foto do app fica como "/uploads/…" e o salvamento do perfil inteiro era recusado.
describe('salvar perfil com foto no formato /uploads/', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  let token = '';
  let userId = '';

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
    userId = `u-${Math.random().toString(16).slice(2)}`;
    const agora = new Date().toISOString();
    await run(db, `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
      VALUES (?, ?, ?, 'Val', 0, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', 'Homem')`, [userId, `${userId}@example.com`, bcrypt.hashSync('senha123', 4), agora, agora]);
    await db.persist();
    token = await entrarNosTestes(app, `${userId}@example.com`, 'senha123');
  });

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  it('aceita /uploads/, URL completa e vazio; recusa outra coisa', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).put('/api/profile').set(auth).send({ avatar: '/uploads/abc.webp', bio: 'Oi' }).expect(200);
    let u = (await queryOne(db, 'SELECT avatar, bio FROM users WHERE id = ?', [userId])) as any;
    expect(u.avatar).toBe('/uploads/abc.webp');
    expect(u.bio).toBe('Oi');
    await request(app).put('/api/profile').set(auth).send({ avatar: 'https://cdn.exemplo.com/a.jpg' }).expect(200);
    await request(app).put('/api/profile').set(auth).send({ avatar: '' }).expect(200);
    await request(app).put('/api/profile').set(auth).send({ avatar: 'javascript:alert(1)' }).expect(400);
    await request(app).put('/api/profile').set(auth).send({ avatar: '/etc/passwd' }).expect(400);
    u = (await queryOne(db, 'SELECT avatar FROM users WHERE id = ?', [userId])) as any;
    expect(u.avatar ?? '').toBe('');
  });
});
