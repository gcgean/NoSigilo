import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { limparVontades, oQueCombina, vontadesPara } from './casaVontades.js';

describe('A Casa: o que te dá tesão hoje', () => {
  it('cada perfil só vê o que faz sentido para ele', () => {
    const ids = (x: string) => vontadesPara(x).map((v) => v.id);
    expect(ids('Casal (Ele/Ela)')).toContain('exibir_esposa');
    expect(ids('Casal (Ele/Ele)')).toEqual(['troca', 'mesmo_ambiente', 'se_exibir', 'observar']);
    expect(ids('Homem')).toEqual(['comer_esposa', 'quer_mulher', 'se_exibir', 'observar']);
    expect(ids('Mulher')).toEqual(['mulher_quer_mulher', 'quer_casal', 'quer_homem', 'se_exibir', 'observar']);
    expect(ids('Travesti').length).toBeGreaterThan(0);
  });

  it('limpa o que veio do aparelho: só opções do perfil, sem repetir, no máximo 3', () => {
    expect(limparVontades(['exibir_esposa', 'observar', 'observar'], 'Homem')).toEqual(['observar']);
    expect(limparVontades(['comer_esposa', 'quer_mulher', 'se_exibir', 'observar'], 'Homem')).toHaveLength(3);
    expect(limparVontades('x', 'Homem')).toEqual([]);
  });

  it('casa a vontade com a que completa, nos dois sentidos', () => {
    expect(oQueCombina(['observar'], ['exibir_esposa'])).toBe('🔥 gosta de exibir a esposa');
    expect(oQueCombina(['exibir_esposa'], ['observar'])).toBe('👀 gosta de olhar');
    expect(oQueCombina(['comer_esposa'], ['ver_com_outro'])).toBe('🦌 gosta de ver a esposa com outro homem');
    expect(oQueCombina(['troca'], ['troca'])).toContain('troca');
    // Quem só quer exibir a esposa não é apresentado a quem quer transar com ela.
    expect(oQueCombina(['comer_esposa'], ['exibir_esposa'])).toBeNull();
    expect(oQueCombina(['observar'], ['observar'])).toBeNull();
  });
});

describe('A Casa: vontades na sala', () => {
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
  async function criar(nome: string, gender: string, procura: string[] = []) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, looking_for_json)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?, ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora, gender, JSON.stringify(procura)]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: { token: string }, sala: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/${sala}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);

  it('só quem combina vê, respeita bloqueio e o que cada um procura, e fica guardado', async () => {
    const casal = await criar('Casal', 'Casal (Ele/Ela)');
    const olha = await criar('Olha', 'Homem');
    const outro = await criar('Outro', 'Homem');
    const bloqueado = await criar('Bloq', 'Homem');
    const exigente = await criar('Exigente', 'Casal (Ele/Ela)', ['Mulher']);
    await run(db, 'INSERT INTO blocks (id, blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, ?, ?)', ['b1', casal.id, bloqueado.id, new Date().toISOString()]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T22:30:00-03:00'));
    for (const u of [casal, olha, outro, bloqueado, exigente]) expect((await post(u, 'cuckold', 'entrar')).status).toBe(200);
    await post(casal, 'cuckold', 'vontades', { vontades: ['exibir_esposa'] });
    await post(exigente, 'cuckold', 'vontades', { vontades: ['exibir_esposa'] });
    await post(bloqueado, 'cuckold', 'vontades', { vontades: ['observar'] });
    await post(outro, 'cuckold', 'vontades', { vontades: ['quer_mulher'] });
    const r = await post(olha, 'cuckold', 'vontades', { vontades: ['observar'] });
    expect(r.status).toBe(200);
    expect(r.body.combinam).toEqual(['Casal']);

    const ve = async (u: { token: string }) => {
      const e = await post(u, 'cuckold', 'entrar');
      expect(JSON.stringify(e.body.presentes)).not.toContain('vontades');
      return Object.fromEntries(e.body.presentes.filter((p: any) => p.combina).map((p: any) => [p.nome, p.combina]));
    };
    expect(await ve(olha)).toEqual({ Casal: '🔥 gosta de exibir a esposa' });
    expect(await ve(casal)).toEqual({ Olha: '👀 gosta de olhar' });
    expect(await ve(outro)).toEqual({});
    expect(await ve(bloqueado)).toEqual({});

    // Pulseira vermelha some das combinações; trocar de sala não perde a escolha.
    await post(casal, 'cuckold', 'pulseira', { cor: 'vermelha' });
    expect(await ve(olha)).toEqual({});
    const noSalao = await post(casal, 'salao', 'entrar');
    expect(noSalao.body.eu.vontades).toEqual(['exibir_esposa']);
    expect(noSalao.body.eu.opcoesVontades.length).toBeGreaterThan(3);
  }, 60_000);
});
