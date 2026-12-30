import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { initDb, queryAll, queryOne, run, type DbHandle } from './db.js';
import { createApp } from './app.js';

// 29/12/2026: quem abria o link de convite e entrava pelo Google virava cadastro
// direto. Quem convidou não ganhava os dias e o promotor não ganhava a comissão.
describe('convite no cadastro pelo Google', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    // Só no SQLite dos testes a senha é obrigatória; no Postgres conta do Google nasce sem.
    const real = db.run;
    db.run = (sql, params) => real(sql.includes('google_id, signup_source') ? sql.replace('VALUES (?, ?, NULL,', "VALUES (?, ?, 'x',") : sql, params);
    app = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs' } as any,
    });
    app.set('trust proxy', true);
    for (const id of ['amiga', 'promotor']) {
      await run(db, `INSERT INTO users (id, email, name, password_hash, is_verified, is_premium, is_admin, created_at, invite_status, gender) VALUES (?, ?, ?, 'x', 0, 0, 0, '2026-12-01T00:00:00.000Z', 'approved', 'Mulher')`, [id, `${id}@example.com`, id]);
      await run(db, `INSERT INTO invite_links (id, inviter_user_id, invite_token, status, created_at, updated_at) VALUES (?, ?, ?, 'created', '2026-12-01', '2026-12-01')`, [`l-${id}`, id, `tok${id}`]);
    }
    await run(db, `INSERT INTO invite_links (id, inviter_user_id, invite_token, status, created_at, updated_at) VALUES ('l-rev', 'amiga', 'tokrevogado', 'revoked', '2026-12-01', '2026-12-01')`);
    await run(db, `INSERT INTO promoters (id, user_id, full_name, pix_key, status, accepted_terms_at, activated_at, created_at) VALUES ('p1', 'promotor', 'P', 'x', 'active', '2026-12-01', '2026-12-01', '2026-12-01')`);
  }, 90_000);
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => { try { await db.close(); } catch {} if (existsSync(dbFile)) unlinkSync(dbFile); });

  async function entrar(nome: string, q: Record<string, string>, ip: string) {
    const ida = await request(app).get('/api/auth/google').query({ gender: 'Homem', name: nome, ...q }).expect(302);
    const state = new URL(ida.headers.location).searchParams.get('state')!;
    vi.stubGlobal('fetch', vi.fn(async (url: any) => ({ ok: true, json: async () => (String(url).includes('token') ? { access_token: 'x' } : { sub: `g-${nome}`, email: `${nome}@gmail.com`, name: nome }) })));
    const volta = await request(app).get('/api/auth/google/callback').query({ code: 'c', state }).set('X-Forwarded-For', ip).expect(302);
    vi.unstubAllGlobals();
    return { volta: volta.headers.location as string, u: (await queryOne(db, 'SELECT * FROM users WHERE google_id = ?', [`g-${nome}`])) as any };
  }
  const entrada = (id: string) => queryOne(db, 'SELECT * FROM invite_link_entries WHERE invitee_user_id = ?', [id]) as Promise<any>;

  it('liga a conta a quem convidou, com prazo e aviso', async () => {
    const { volta, u } = await entrar('Joao1', { convite: 'tokamiga' }, '10.0.0.1');
    expect(volta).toContain('/auth/callback?token=');
    expect(u.invited_by_user_id).toBe('amiga');
    expect(await entrada(u.id)).toMatchObject({ invite_link_id: 'l-amiga', validation_status: 'pending' });
    expect(((await queryAll(db, "SELECT id FROM notifications WHERE user_id = 'amiga' AND type = 'invite.approved'")) as any[]).length).toBe(1);
  });
  it('segunda conta da mesma conexão não conta', async () => {
    const { u } = await entrar('Joao2', { convite: 'tokamiga' }, '10.0.0.1');
    expect(await entrada(u.id)).toMatchObject({ validation_status: 'failed', failed_reason: 'same_ip_as_other_invitee' });
  });
  it('link de promotor vale, e casal segue a regra do cadastro por e-mail (sem teste)', async () => {
    const { u } = await entrar('Casal3', { convite: 'tokpromotor', gender: 'Casal (Ele/Ela)' }, '10.0.0.3');
    expect(u.invited_by_user_id).toBe('promotor');
    expect(u.trial_ends_at).toBe(u.created_at);
  });
  it('link revogado, inexistente ou ausente não impede a conta', async () => {
    for (const [i, q] of [{ convite: 'tokrevogado' }, { convite: 'naoexiste' }, {}].entries()) {
      const { volta, u } = await entrar(`Solto${i}`, q as any, `10.0.1.${i}`);
      expect(volta).toContain('/auth/callback?token=');
      expect(u.invited_by_user_id).toBeNull();
      expect(await entrada(u.id)).toBeFalsy();
    }
  });
  it('sem tipo de perfil, volta ao cadastro com o convite no endereço', async () => {
    const { volta } = await entrar('Semtipo', { convite: 'tokamiga', gender: '' }, '10.0.0.9');
    expect(volta).toContain('error=profile_type_required&invite=tokamiga');
  });
});
