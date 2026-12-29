import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { unlinkSync, existsSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import { initDb, queryOne, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';

// 20/12/2026: com 9,6 milhões de visitas o cálculo passa dos 30 s que o painel
// espera. A desistência descartava a conta e cada nova tentativa somava outra.
describe('aba Visitas do painel', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  let autorizacao: string;
  let contas = 0;
  let falhar = false;

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    const real = await initDb({
      databaseFile: dbFile,
      migrationsDir: path.join(process.cwd(), 'migrations'),
      pgMigrationsDir: path.join(process.cwd(), 'pg-migrations'),
    });
    db = {
      ...real,
      queryAll: async (sql, params) => {
        // A consulta das páginas regionais roda uma vez por cálculo.
        if (sql.includes('origem=swing')) {
          contas++;
          await new Promise((r) => setTimeout(r, 400));
          if (falhar) throw new Error('banco ocupado');
        }
        return real.queryAll(sql, params);
      },
    };
    app = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' },
    });
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, totp_ativado_em)
       VALUES ('adm-visitas', 'adm-visitas@example.com', 'x', 'Admin', 1, 1, 1, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', 'Homem', ?)`, [agora, agora, agora]);
    await run(db, "INSERT INTO site_visits (id, created_at, page_path, origin_type, device_type) VALUES ('v1', ?, '/register?origem=swing/ce/', 'direct', 'mobile')", [agora]);
    autorizacao = `Bearer ${jwt.sign({ sub: 'adm-visitas', totp: true }, 'test-secret', { expiresIn: '1h' })}`;
  }, 90_000);

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  it('erro não fica guardado como se fosse resultado', async () => {
    falhar = true;
    const ruim = await request(app).get('/api/admin/analytics/visits?limit=50').set('Authorization', autorizacao);
    expect(ruim.status).toBe(500);
    falhar = false;
    const bom = await request(app).get('/api/admin/analytics/visits?limit=50').set('Authorization', autorizacao);
    expect(bom.status).toBe(200);
    expect(bom.body.total).toBe(1);
  });

  it('quem desiste não perde a conta: a nova tentativa aproveita a mesma', async () => {
    const servidor = http.createServer(app).listen(0);
    const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/admin/analytics/visits?limit=60`;
    const antes = contas;
    const desiste = new AbortController();
    const primeira = fetch(url, { headers: { Authorization: autorizacao }, signal: desiste.signal }).catch(() => 'desistiu');
    await new Promise((r) => setTimeout(r, 200));
    desiste.abort();
    expect(await primeira).toBe('desistiu');
    const segunda = await fetch(url, { headers: { Authorization: autorizacao } });
    expect(segunda.status).toBe(200);
    expect(contas - antes).toBe(1);
    await new Promise((r) => servidor.close(r));
  });

  it('o relatório sobrevive ao reinício do servidor', async () => {
    const url = '/api/admin/analytics/visits?limit=50';
    const antes = contas;
    const reiniciado = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' },
    });
    const r = await request(reiniciado).get(url).set('Authorization', autorizacao);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(1);
    expect(contas).toBe(antes); // veio do banco, sem refazer a conta
  });

  it('cópia velha demais não é usada e sai do banco', async () => {
    const velho = new Date(Date.now() - 49 * 3_600_000);
    await run(db, 'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)',
      ['cache_visitas:70||', JSON.stringify({ emMs: velho.getTime(), dados: { total: 999 } }), velho.toISOString()]);
    await run(db, 'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', ['cache_visitas:80||', '{estragado', velho.toISOString()]);
    const r = await request(app).get('/api/admin/analytics/visits?limit=70').set('Authorization', autorizacao);
    expect(r.body.total).toBe(1);
    await new Promise((ok) => setTimeout(ok, 200));
    expect(await queryOne(db, "SELECT key FROM system_settings WHERE key = 'cache_visitas:80||'", [])).toBeFalsy();
    expect(await queryOne(db, "SELECT key FROM system_settings WHERE key = 'cache_visitas:70||'", [])).toBeTruthy();
  });
});
