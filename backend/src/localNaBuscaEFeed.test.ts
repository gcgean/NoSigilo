import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

// 26/12/2026: em Brasília, com 50 km, alguém ativo em São Paulo vinha antes do
// entorno (Luziânia é GO). Dentro do raio tem de vir antes de qualquer um de fora.
describe('localização na busca e no feed', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  let token = '';

  const criar = async (id: string, nome: string, cidade: string, uf: string, lat: number, lon: number, vistoHaDias: number) => {
    const agora = new Date().toISOString();
    const visto = new Date(Date.now() - vistoHaDias * 86_400_000).toISOString();
    await run(db, `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, city, state, lat, lon, last_seen_at)
      VALUES (?, ?, ?, ?, 0, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', 'Mulher', ?, ?, ?, ?, ?)`,
      [id, `${id}@example.com`, bcrypt.hashSync('senha123', 4), nome, agora, agora, cidade, uf, lat, lon, visto]);
  };

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
    await criar('quem-busca', 'Lipe', 'Brasília', 'DF', -15.79, -47.88, 0);
    await criar('entorno', 'Luziania', 'Luziânia', 'GO', -16.07, -47.95, 20);
    await criar('longe', 'Paulista', 'São Paulo', 'SP', -23.55, -46.63, 0);
    await criar('lisboeta', 'Lisboeta', 'Lisboa', 'PT', 38.72, -9.14, 0);
    await criar('autora-pt', 'Portuguesa', 'Porto', 'PT', 41.15, -8.61, 0);
    await criar('autora-ce', 'Cearense', 'Fortaleza', 'CE', -3.73, -38.52, 0);
    const post = (id: string, autor: string, haMin: number) => run(db,
      'INSERT INTO posts (id, user_id, content, media_ids_json, is_reels_only, created_at) VALUES (?, ?, ?, NULL, 0, ?)',
      [id, autor, `post ${id}`, new Date(Date.now() - haMin * 60_000).toISOString()]);
    // 410 posts novos de longe enchem a janela de 400 do feed.
    for (let i = 0; i < 410; i++) await post(`ce-${i}`, 'autora-ce', i);
    await post('post-entorno', 'entorno', 3 * 24 * 60);
    await post('post-pt', 'autora-pt', 2 * 24 * 60);
    await run(db, 'INSERT INTO post_views (post_id, viewer_id, created_at) VALUES (?, ?, ?)', ['post-pt', 'lisboeta', new Date().toISOString()]);
    await db.persist();
    token = await entrarNosTestes(app, 'quem-busca@example.com', 'senha123');
  });

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  it('quem está dentro do raio, mesmo em outro estado e menos ativo, vem antes de quem está longe', async () => {
    const res = await request(app).get('/api/users').query({ sort: 'nearby', radar: 50 }).set({ Authorization: `Bearer ${token}` }).expect(200);
    const ids = (res.body.users as any[]).map((u) => u.id);
    expect(ids).toContain('entorno');
    expect(ids).toContain('longe');
    expect(ids.indexOf('entorno')).toBeLessThan(ids.indexOf('longe'));
  });

  it('feed com 50 km traz o post do entorno de outro estado, mesmo antigo', async () => {
    const res = await request(app).get('/api/feed').query({ maxDistanceKm: 50, limit: 20, page: 1 }).set({ Authorization: `Bearer ${token}` }).expect(200);
    const ids = (res.body.posts as any[]).map((p) => String(p.id));
    expect(ids[0]).toBe('post-entorno');
  });

  it('em Portugal, acabou o novo do país, o feed repete Portugal antes de mostrar o Brasil', async () => {
    const tokenPt = await entrarNosTestes(app, 'lisboeta@example.com', 'senha123');
    const res = await request(app).get('/api/feed').query({ cityOnly: true, limit: 20, page: 1 }).set({ Authorization: `Bearer ${tokenPt}` }).expect(200);
    const ids = (res.body.posts as any[]).map((p) => String(p.id));
    expect(ids[0]).toBe('post-pt');
    expect(ids.length).toBeGreaterThan(1); // país com pouco conteúdo: completa com o resto
  });
});
