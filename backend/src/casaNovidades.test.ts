import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { initDb, run, type DbHandle } from './db.js';
import { runNovidadesDaCasa } from './app.js';

describe("e-mail das novidades d'A Casa", () => {
  let db: DbHandle;
  const arquivo = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
  const agora = Date.parse('2026-12-26T20:00:00.000Z'); // sábado, 17h em Brasília
  const iso = new Date(agora).toISOString();
  beforeAll(async () => { db = await initDb({ databaseFile: arquivo, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') }); }, 90_000);
  afterAll(async () => { try { await db.close(); } catch { /* ok */ } if (existsSync(arquivo)) unlinkSync(arquivo); });

  it('só com aprovação, no dia, uma vez, e só para quem já se inscreveu ou entrou', async () => {
    const criar = (id: string, extra = '', uf = 'CE') => run(db, `INSERT INTO users (id, email, password_hash, name, gender, state, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status) VALUES (?, ?, 'x', ?, 'Homem', ?, 1, 0, 0, ?, ?, ?, 'approved')`, [id, `${id}@example.com`, id, uf, iso, iso, iso])
      .then(() => (extra ? run(db, `UPDATE users SET ${extra} WHERE id = ?`, [id]) : undefined));
    for (const id of ['reservou', 'entrou', 'espiou', 'nunca']) await criar(id);
    await criar('semEmail', 'notify_email = 0'); await criar('banido', 'is_banned = 1'); await criar('lisboa', '', 'PT');
    for (const id of ['reservou', 'semEmail', 'banido']) await run(db, 'INSERT INTO casa_reservas (user_id, noite, created_at) VALUES (?, ?, ?)', [id, '2026-12-19', iso]);
    for (const [id, tipo] of [['entrou', 'entrou'], ['espiou', 'espiou'], ['lisboa', 'entrou'], ['reservou', 'entrou'], ['nunca', 'saiu']]) await run(db, 'INSERT INTO casa_eventos (id, noite, sala, tipo, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', [`e-${id}`, '2026-12-19', 'salao', tipo, id, iso]);
    const por = (v: string) => run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_novidades', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [v, iso]);
    const env = { FRONTEND_ORIGIN: 'https://nosigilo.net', JWT_SECRET: 'test-secret', RESEND_API_KEY: 'x', RESEND_FROM_EMAIL: 'a@b.c', APP_NAME: 'NoSigilo Test' } as any;
    const envios: any[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_u: any, o: any) => { envios.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); }) as any;
    try {
      expect(await runNovidadesDaCasa(db, env, agora)).toBe(0);
      await por(`enviar@${iso}`);
      expect(await runNovidadesDaCasa(db, env, agora - 60_000)).toBe(0); // antes da hora
      expect(await runNovidadesDaCasa(db, env, agora + 5 * 3_600_000)).toBe(0); // 22h: o texto já não vale
      expect(await runNovidadesDaCasa(db, env, agora + 20 * 3_600_000)).toBe(0); // dia seguinte
      expect(await runNovidadesDaCasa(db, env, agora)).toBe(4);
      await por(`enviar@${iso}`);
      expect(await runNovidadesDaCasa(db, env, agora)).toBe(0); // ninguém recebe duas vezes
    } finally { globalThis.fetch = original; }
    expect(envios.map((e) => e.to[0]).sort()).toEqual(['entrou', 'espiou', 'lisboa', 'reservou'].map((x) => `${x}@example.com`));
    const html = (id: string) => String(envios.find((e) => e.to[0] === `${id}@example.com`).html);
    expect(html('entrou')).toContain('das 22h às 2h');
    expect(html('lisboa')).toContain('hora de Lisboa');
    expect(html('entrou')).not.toMatch(/gr[aá]tis|mulher/i);
  }, 60_000);
});
