import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { initDb, queryOne, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { base32Encode, cifrarSegredo, codigoDoPasso, conferirCodigo, decifrarSegredo, passoAtual } from './totp.js';

describe('TOTP (RFC 6238)', () => {
  // Vetor de teste oficial do RFC 6238 (SHA-1): segredo "12345678901234567890",
  // T = 59 s → 94287082; com 6 dígitos, 287082.
  const segredo = base32Encode(Buffer.from('12345678901234567890'));
  it('bate com o vetor do RFC', () => {
    expect(codigoDoPasso(segredo, 1)).toBe('287082');
    expect(conferirCodigo(segredo, '287082', 59_000)).toBe(1);
  });
  it('aceita um passo de folga e recusa código velho', () => {
    const agora = 1_800_000_000_000;
    const p = passoAtual(agora);
    expect(conferirCodigo(segredo, codigoDoPasso(segredo, p - 1), agora)).toBe(p - 1);
    expect(conferirCodigo(segredo, codigoDoPasso(segredo, p - 3), agora)).toBeNull();
    expect(conferirCodigo(segredo, 'abcdef', agora)).toBeNull();
  });
  it('segredo cifrado só abre com o mesmo JWT_SECRET', () => {
    const c = cifrarSegredo(segredo, 'um');
    expect(decifrarSegredo(c, 'um')).toBe(segredo);
    expect(decifrarSegredo(c, 'outro')).toBeNull();
  });
});

describe('aplicativo autenticador obrigatório para admin', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  const SECRET = 'test-secret';
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({
      databaseFile: dbFile,
      migrationsDir: path.join(process.cwd(), 'migrations'),
      pgMigrationsDir: path.join(process.cwd(), 'pg-migrations'),
    });
    app = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: SECRET, TRIAL_DAYS: 30, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' },
    });
  });

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function criar(nome: string, isAdmin = 0) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', 'Homem')`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, isAdmin, agora, agora]);
    await db.persist();
    return { id, email };
  }

  it('primeira vez: senha, código do e-mail, configura o app; logins antigos caem', async () => {
    const adm = await criar('AdminNovo', 0);
    // Login antigo (de 10 minutos atrás), de quando ainda era conta comum.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() - 10 * 60_000);
    const antigo = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body.token as string;
    vi.useRealTimers();
    await run(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [adm.id]);
    await db.persist();

    // Admin sem autenticador: a conta funciona, mas sem poder de admin.
    await request(app).get('/api/admin/promoters').set(auth(antigo)).expect(403);
    const me = (await request(app).get('/api/auth/me').set(auth(antigo)).expect(200)).body;
    expect(me.isAdmin).toBe(false);
    expect(me.adminPrecisaAutenticador).toBe(true);

    // Senha certa não devolve token: pede o código do e-mail.
    const l1 = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body;
    expect(l1.token).toBeUndefined();
    expect(l1.requires2fa).toBe(true);
    expect(l1.method).toBeUndefined();

    // Código do e-mail certo leva à configuração, ainda sem token.
    const l2 = (await request(app).post('/api/auth/login/2fa').send({ challengeId: l1.challengeId, code: l1.previewCode, trustDevice: true }).expect(200)).body;
    expect(l2.token).toBeUndefined();
    expect(l2.deviceToken).toBeUndefined();
    expect(l2.requiresTotpSetup).toBe(true);
    expect(l2.otpauthUrl).toContain('otpauth://totp/');

    // Código errado não ativa.
    await request(app).post('/api/auth/login/totp-setup').send({ setupToken: l2.setupToken, code: '000000' === codigoDoPasso(l2.secret, passoAtual()) ? '111111' : '000000' }).expect(400);

    const l3 = (await request(app).post('/api/auth/login/totp-setup').send({ setupToken: l2.setupToken, code: codigoDoPasso(l2.secret, passoAtual()) }).expect(200)).body;
    expect(l3.token).toBeTypeOf('string');
    expect(l3.recoveryCodes).toHaveLength(8);
    await request(app).get('/api/admin/promoters').set(auth(l3.token)).expect(200);

    // O login antigo deixou de valer.
    await request(app).get('/api/auth/me').set(auth(antigo)).expect(401);

    // No banco fica só o segredo cifrado e os hashes da recuperação.
    const linha = (await queryOne(db, 'SELECT totp_secret, totp_recuperacao_json FROM users WHERE id = ?', [adm.id])) as any;
    expect(String(linha.totp_secret)).not.toContain(l2.secret);
    expect(String(linha.totp_recuperacao_json)).not.toContain(l3.recoveryCodes[0]);

    // Daqui em diante: senha → código do app, sempre.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 60_000);
    const l4 = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body;
    expect(l4).toMatchObject({ requires2fa: true, method: 'totp' });
    expect(l4.token).toBeUndefined();
    await request(app).post('/api/auth/login/totp').send({ challengeId: l4.challengeId, code: '12345' }).expect(400);
    const codigo = codigoDoPasso(l2.secret, passoAtual());
    const l5 = (await request(app).post('/api/auth/login/totp').send({ challengeId: l4.challengeId, code: codigo }).expect(200)).body;
    await request(app).get('/api/admin/promoters').set(auth(l5.token)).expect(200);

    // O mesmo código não vale de novo.
    const l6 = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body;
    await request(app).post('/api/auth/login/totp').send({ challengeId: l6.challengeId, code: codigo }).expect(400);

    // Código de recuperação vale uma vez.
    const rec = l3.recoveryCodes[0] as string;
    await request(app).post('/api/auth/login/totp').send({ challengeId: l6.challengeId, code: rec }).expect(200);
    const l7 = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body;
    await request(app).post('/api/auth/login/totp').send({ challengeId: l7.challengeId, code: rec }).expect(400);
  });

  it('o desafio do login e os links de e-mail não valem como login', async () => {
    const comum = await criar('Comum');
    const desafio = jwt.sign({ sub: comum.id, purpose: 'totp_login' }, SECRET, { expiresIn: '5m' });
    const renovar = jwt.sign({ sub: comum.id, purpose: 'renovar', l: null }, SECRET, { expiresIn: '7d' });
    const winback = jwt.sign({ sub: comum.id, purpose: 'winback' }, SECRET, { expiresIn: '45d' });
    for (const t of [desafio, renovar, winback]) {
      await request(app).get('/api/auth/me').set(auth(t)).expect(401);
    }
  });

  it('cinco códigos errados travam o autenticador por 15 minutos', async () => {
    const adm = await criar('AdminTrava', 1);
    const l1 = (await request(app).post('/api/auth/login').send({ email: adm.email, password: 'senha123' }).expect(200)).body;
    const l2 = (await request(app).post('/api/auth/login/2fa').send({ challengeId: l1.challengeId, code: l1.previewCode }).expect(200)).body;
    const certo = codigoDoPasso(l2.secret, passoAtual());
    const errado = certo === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/auth/login/totp-setup').send({ setupToken: l2.setupToken, code: errado }).expect(400);
    }
    await request(app).post('/api/auth/login/totp-setup').send({ setupToken: l2.setupToken, code: certo }).expect(429);
  });
});
