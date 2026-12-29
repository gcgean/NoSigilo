import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryAll } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { minutosNaCasa } from './casa.js';

describe('A Casa: tempo dentro das salas', () => {
  it('soma as visitas da noite, trocando de sala ou caindo', () => {
    const e = (tipo: string, hhmm: string) => ({ tipo, created_at: `2026-12-26T${hhmm}:00.000Z` });
    const agora = Date.parse('2026-12-26T01:40:00.000Z');
    expect(minutosNaCasa([], agora)).toBe(0);
    expect(minutosNaCasa([e('entrou', '01:00'), e('trocou', '01:10'), e('entrou', '01:10'), e('caiu', '01:15'), e('entrou', '01:35')], agora)).toBe(20);
  });
});

describe('A Casa: Suruba para quem assina, espiada de 5 minutos; um toque dá pontos', () => {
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

  async function criar(nome: string, gender: string, premium = true) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 1, ?, 0, ?, ?, ?, 'approved', ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, premium ? 1 : 0, agora, agora, premium ? '2099-01-01T00:00:00.000Z' : '2020-01-01T00:00:00.000Z', gender]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: { token: string }, sala: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/${sala}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const casa = () => app.get('casaAvisos') as { tick: () => Promise<void>; iniciarJogo: (s: string, t: string) => Promise<void> };

  it('assinante entra na Suruba sem tarefa: 4 vagas, depois 2 homens por casal, e a fila chama', async () => {
    const homens = [];
    for (let i = 1; i <= 7; i++) homens.push(await criar(`H${i}`, 'Homem'));
    const casais = [];
    for (let i = 1; i <= 3; i++) casais.push(await criar(`C${i}`, 'Casal (Ele/Ela)'));
    // Tarde de terça com a Casa aberta por fora do horário: a Suruba já nasce destrancada.
    vi.useFakeTimers({ toFake: ['Date'] });
    const inicio = Date.parse('2026-12-22T15:00:00-03:00');
    vi.setSystemTime(new Date(inicio));
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(inicio + 3 * 3_600_000).toISOString(), new Date().toISOString()]);
    await casa().tick();
    // Um casal só: valem as 4 vagas mínimas, para quem acabou de chegar.
    expect((await post(casais[0], 'glory', 'entrar')).status).toBe(200);
    for (const h of homens.slice(0, 4)) expect((await post(h, 'glory', 'entrar')).status).toBe(200);
    // O quinto estava no Cuckold: sala cheia não tira ele de lá, e a fila aceita.
    expect((await post(homens[4], 'cuckold', 'entrar')).status).toBe(200);
    expect((await post(homens[4], 'glory', 'entrar')).body.error).toBe('lotada_homens');
    expect((await post(homens[4], 'cuckold', 'ping')).body.dentro).toBe(true);
    expect((await post(homens[4], 'glory', 'fila', { entrar: true })).body.posicaoNaFila).toBe(1);
    await casa().tick();
    expect((await post(homens[4], 'glory', 'entrar')).status).toBe(409);
    // Chegam mais dois casais: 6 vagas. O da fila é chamado e tem a vez dele guardada.
    for (const c of casais.slice(1)) expect((await post(c, 'glory', 'entrar')).status).toBe(200);
    await casa().tick();
    expect((await post(homens[5], 'glory', 'entrar')).status).toBe(200);
    expect((await post(homens[6], 'glory', 'entrar')).body.error).toBe('lotada_homens');
    expect((await post(homens[4], 'glory', 'entrar')).status).toBe(200);
  }, 90_000);

  it('quem não assina: Suruba pede assinatura, e a espiada acaba em 5 minutos somando as salas', async () => {
    const visita = await criar('Visita', 'Homem', false);
    const mulher = await criar('Mulher', 'Mulher', false);
    vi.useFakeTimers({ toFake: ['Date'] });
    const inicio = Date.parse('2026-12-24T15:00:00-03:00');
    const em = (s: number) => vi.setSystemTime(new Date(inicio + s * 1000));
    em(0);
    await run(db, "UPDATE system_settings SET value = ? WHERE key = 'casa_aberta_ate'", ['2026-12-24T18:00:00-03:00']);
    await casa().tick();
    const suruba = await post(visita, 'glory', 'entrar');
    expect(suruba.status).toBe(403);
    expect(suruba.body).toMatchObject({ error: 'premium_required', motivo: 'suruba' });
    expect((await post(visita, 'salao', 'entrar')).body.eu).toMatchObject({ podeFalar: false, espiarRestaMs: 300_000 });
    let s = 0;
    for (; s < 150;) { s += 25; em(s); await post(visita, 'salao', 'ping'); }
    // Trocar de sala não devolve o tempo.
    expect((await post(visita, 'cuckold', 'entrar')).body.eu.espiarRestaMs).toBe(150_000);
    for (; s < 275;) { s += 25; em(s); expect((await post(visita, 'cuckold', 'ping')).body.dentro).toBe(true); }
    em(300);
    expect((await post(visita, 'cuckold', 'ping')).body).toMatchObject({ dentro: false, espiadaAcabou: true });
    expect((await post(visita, 'salao', 'entrar')).body).toMatchObject({ error: 'premium_required', motivo: 'espiada' });
    // Mulher continua com tudo, inclusive a Suruba.
    expect((await post(mulher, 'glory', 'entrar')).body.eu.podeFalar).toBe(true);
    // Assinou: entra na hora.
    await run(db, "UPDATE users SET is_premium = 1, trial_ends_at = '2099-01-01T00:00:00.000Z' WHERE id = ?", [visita.id]);
    expect((await post(visita, 'glory', 'entrar')).status).toBe(200);
  }, 90_000);

  it('a pulseira já coloca nas brincadeiras, menos a vermelha e quem desligou na mão', async () => {
    const u = await criar('Pul', 'Mulher');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T15:00:00-03:00'));
    await run(db, "UPDATE system_settings SET value = ? WHERE key = 'casa_aberta_ate'", ['2026-12-23T18:00:00-03:00']);
    await casa().tick();
    expect((await post(u, 'salao', 'entrar')).body.eu.querBrincar).toBe(false);
    expect((await post(u, 'salao', 'pulseira', { cor: 'vermelha' })).body.querBrincar).toBe(false);
    expect((await post(u, 'salao', 'pulseira', { cor: 'verde' })).body.querBrincar).toBe(true);
    await post(u, 'salao', 'brincar', { quer: false });
    expect((await post(u, 'salao', 'pulseira', { cor: 'amarela' })).body.querBrincar).toBe(false);
    expect((await post(u, 'cuckold', 'entrar')).status).toBe(200);
    expect((await post(u, 'cuckold', 'pulseira', { cor: 'amarela' })).body.querBrincar).toBe(false);
    await post(u, 'cuckold', 'brincar', { quer: true });
    expect((await post(u, 'cuckold', 'pulseira', { cor: 'verde' })).body.querBrincar).toBe(true);
  }, 60_000);

  it('votar dá 2 pontos uma vez por brincadeira e o duelo de um toque não pede foto', async () => {
    const ela = await criar('Ela', 'Mulher');
    const c1 = await criar('Um', 'Casal (Ele/Ela)');
    const c2 = await criar('Dois', 'Casal (Ele/Ela)');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T15:00:00-03:00'));
    await run(db, "UPDATE system_settings SET value = ? WHERE key = 'casa_aberta_ate'", ['2026-12-23T18:00:00-03:00']);
    await casa().tick();
    for (const u of [ela, c1, c2]) expect((await post(u, 'salao', 'entrar')).status).toBe(200);
    for (const u of [c1, c2]) await post(u, 'salao', 'brincar', { quer: true });
    const pontos = async (u: { id: string }) => {
      const linhas = (await queryAll(db, "SELECT pontos, motivo FROM casa_pontos WHERE user_id = ?", [u.id])) as any[];
      return linhas.map((l) => `${l.motivo}:${l.pontos}`).sort();
    };

    await casa().iniciarJogo('salao', 'enquete');
    const enquete = (await post(ela, 'salao', 'entrar')).body.jogo;
    expect((await post(ela, 'salao', 'jogo', { jogoId: enquete.id, valor: 0 })).body.pontos).toBe(2);
    expect((await post(ela, 'salao', 'jogo', { jogoId: enquete.id, valor: 1 })).body.pontos).toBeUndefined();
    expect(await pontos(ela)).toEqual(['voto:2']);

    vi.setSystemTime(new Date('2026-12-23T15:04:00-03:00'));
    for (const u of [ela, c1, c2]) await post(u, 'salao', 'ping');
    await casa().tick();
    await casa().iniciarJogo('salao', 'duelo_toque');
    const duelo = (await post(ela, 'salao', 'entrar')).body.jogo;
    expect(duelo).toMatchObject({ tipo: 'duelo', semFoto: true, fase: 'votacao' });
    expect((await post(c1, 'salao', 'jogo', { jogoId: duelo.id, valor: 'a' })).status).toBe(403);
    expect((await post(ela, 'salao', 'jogo', { jogoId: duelo.id, valor: 'a' })).body.pontos).toBe(2);
    vi.setSystemTime(new Date('2026-12-23T15:06:00-03:00'));
    await casa().tick();
    const vencedor = duelo.aNome === 'Um' ? c1 : c2;
    const perdedor = vencedor === c1 ? c2 : c1;
    expect(await pontos(vencedor)).toEqual(['duelo_participou:5', 'duelo_toque_venceu:10']);
    expect(await pontos(perdedor)).toEqual(['duelo_participou:5']);
  }, 60_000);
});
