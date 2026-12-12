import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import { initDb, queryAll, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';

// Recado da Lola para quem abriu os planos e saiu sem gerar cobrança (12/12/2026).
describe('recado da Lola para quem saiu da tela de planos', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  // 15h de Brasília: dentro da janela (8h–23h).
  const agora = Date.UTC(2026, 11, 12, 18, 0, 0);
  const iso = (ms: number) => new Date(ms).toISOString();

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({
      databaseFile: dbFile,
      migrationsDir: path.join(process.cwd(), 'migrations'),
      pgMigrationsDir: path.join(process.cwd(), 'pg-migrations'),
    });
    app = createApp({
      db,
      env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' },
    });
  });

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  async function pessoa(nome: string, extra: { gender?: string; state?: string; premium?: boolean } = {}) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const criado = iso(agora - 3 * 3600_000);
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, state)
       VALUES (?, ?, 'x', ?, 1, ?, 0, ?, ?, ?, 'approved', ?, ?)`,
      [id, `${id}@example.com`, nome, extra.premium ? 1 : 0, criado, criado, extra.premium ? '2099-01-01T00:00:00.000Z' : criado, extra.gender ?? 'Homem', extra.state ?? 'CE']);
    return id;
  }
  const evento = (userId: string, ev: string, quando: number) =>
    run(db, 'INSERT INTO funil_assinatura (id, user_id, evento, tela, detalhe, created_at) VALUES (?, ?, ?, NULL, NULL, ?)', [`${ev}-${userId}-${quando}`, userId, ev, iso(quando)]);
  const lembrar = (quando = agora) => (app.get('lembrarPlanosAbandonados') as (o?: { agora?: number }) => Promise<void>)({ agora: quando });
  const recados = async (userId: string) => (await queryAll(db, "SELECT id FROM funil_assinatura WHERE user_id = ? AND evento = 'lola_planos'", [userId])).length;

  it('manda uma vez para quem abriu os planos há mais de 1 hora e não gerou cobrança', async () => {
    const saiu = await pessoa('Saiu');
    const agoraMesmo = await pessoa('AgoraMesmo');
    const gerou = await pessoa('Gerou');
    const mulher = await pessoa('Mulher', { gender: 'Mulher' });
    const portugal = await pessoa('Portugal', { state: 'PT' });
    const assinante = await pessoa('Assinante', { premium: true });
    for (const id of [saiu, gerou, mulher, portugal, assinante]) await evento(id, 'planos_abriu', agora - 90 * 60_000);
    await evento(agoraMesmo, 'planos_abriu', agora - 20 * 60_000);
    await evento(gerou, 'cobranca_gerou', agora - 85 * 60_000);

    await lembrar();
    expect(await recados(saiu)).toBe(1);
    for (const id of [agoraMesmo, gerou, mulher, portugal, assinante]) expect(await recados(id)).toBe(0);
    const avisos = await queryAll(db, "SELECT data_json FROM notifications WHERE user_id = ? AND type = 'assinatura.lembrete'", [saiu]) as any[];
    expect(avisos).toHaveLength(1);
    expect(String(avisos[0].data_json)).toContain('/subscriptions?metodo=pix');

    // Não repete na rodada seguinte nem quando ele abre os planos de novo.
    await evento(saiu, 'planos_abriu', agora + 5 * 60_000);
    await lembrar(agora + 70 * 60_000);
    expect(await recados(saiu)).toBe(1);
  });

  it('de madrugada não manda', async () => {
    const id = await pessoa('Madrugada');
    const tresDaManha = Date.UTC(2026, 11, 12, 6, 0, 0);
    await evento(id, 'planos_abriu', tresDaManha - 90 * 60_000);
    await lembrar(tresDaManha);
    expect(await recados(id)).toBe(0);
  });
});
