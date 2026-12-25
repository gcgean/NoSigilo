import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryAll } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { minutosNaCasa, textoDaSuruba } from './casa.js';

// 22/12/2026: em 19/12 a Suruba barrou 97 solteiros e só 1 entrou depois.
describe('A Casa: recusa da Suruba mostra quanto falta', () => {
  it('mostra primeiro o tempo e a conversa, depois pontos e curtidas', () => {
    const t = textoDaSuruba({ pontos: 3, curtidas: 1, minutos: 8, falas: 1 }, null);
    expect(t.titulo).toBe('🔒 Suruba: faltam 12 min na Casa e 2 mensagens nas salas');
    expect(t.dica).toContain('Ou faça 10 pontos (você tem 3)');
    expect(t.dica).toContain('2 curtidas de casais ou mulheres (você tem 1)');
  });

  it('acerta o singular', () => {
    expect(textoDaSuruba({ pontos: 0, curtidas: 0, minutos: 30, falas: 2 }, null).titulo).toBe('🔒 Suruba: falta 1 mensagem nas salas');
    expect(textoDaSuruba({ pontos: 0, curtidas: 0, minutos: 19, falas: 5 }, null).titulo).toBe('🔒 Suruba: falta 1 min na Casa');
  });

  it('avisa da brincadeira que está rolando agora', () => {
    expect(textoDaSuruba({ pontos: 0, curtidas: 0, minutos: 0, falas: 0 }, 'Agora mesmo tem votação no Salão Principal!').dica.startsWith('Agora mesmo tem votação')).toBe(true);
  });

  it('soma as visitas da noite, trocando de sala ou caindo', () => {
    const e = (tipo: string, hhmm: string) => ({ tipo, created_at: `2026-12-26T${hhmm}:00.000Z` });
    const agora = Date.parse('2026-12-26T01:40:00.000Z');
    expect(minutosNaCasa([], agora)).toBe(0);
    expect(minutosNaCasa([e('entrou', '01:00'), e('trocou', '01:10'), e('entrou', '01:10'), e('caiu', '01:15'), e('entrou', '01:35')], agora)).toBe(20);
  });
});

describe('A Casa: solteiro que conversou entra na Suruba, com vagas; um toque dá pontos', () => {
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

  async function criar(nome: string, gender: string) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora, gender]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const post = (u: { token: string }, sala: string, rota: string, corpo: object = {}) =>
    request(app).post(`/api/casa/${sala}/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const casa = () => app.get('casaAvisos') as { tick: () => Promise<void>; iniciarJogo: (s: string, t: string) => Promise<void> };

  it('20 minutos e 3 mensagens liberam, só 3 por vez, e o próximo da fila é chamado', async () => {
    const homens = [];
    for (let i = 1; i <= 5; i++) homens.push(await criar(`H${i}`, 'Homem'));
    const casais = [];
    for (let i = 1; i <= 6; i++) casais.push(await criar(`C${i}`, 'Casal (Ele/Ela)'));
    // Tarde de terça com a Casa aberta por fora do horário: a Suruba já nasce destrancada.
    vi.useFakeTimers({ toFake: ['Date'] });
    const inicio = Date.parse('2026-12-22T15:00:00-03:00');
    const em = (min: number, s = 0) => vi.setSystemTime(new Date(inicio + min * 60_000 + s * 1000));
    em(0);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(inicio + 3 * 3_600_000).toISOString(), new Date().toISOString()]);
    await casa().tick();
    for (const c of casais) expect((await post(c, 'glory', 'entrar')).status).toBe(200);
    for (const h of homens) expect((await post(h, 'cuckold', 'entrar')).status).toBe(200);

    // Recém-chegado: barrado, com o que falta; e a fila não aceita quem ainda não merece.
    const cedo = await post(homens[0], 'glory', 'entrar');
    expect(cedo.status).toBe(403);
    expect(cedo.body.titulo).toBe('🔒 Suruba: faltam 20 min na Casa e 3 mensagens nas salas');
    expect((await post(homens[0], 'glory', 'fila', { entrar: true })).body.error).toBe('suruba_merito');

    // Os quatro primeiros conversam; o quinto fica calado.
    for (let m = 1; m <= 3; m++) {
      em(m * 5);
      for (const [i, h] of homens.slice(0, 4).entries()) {
        const r = await post(h, 'cuckold', 'mensagem', { texto: `${['boa noite pessoal', 'noite animada hoje', 'de onde vocês são'][m - 1]} ${i}` });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
      }
    }
    em(19);
    expect((await post(homens[0], 'glory', 'entrar')).body.titulo).toBe('🔒 Suruba: falta 1 min na Casa');
    em(21);
    for (const u of casais) await post(u, 'glory', 'ping');
    for (const h of homens) await post(h, 'cuckold', 'ping');
    for (const h of homens.slice(0, 3)) {
      const r = await post(h, 'glory', 'entrar');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    // Quarto: já pode, mas as 3 vagas estão ocupadas. Quinto: ficou, mas não conversou.
    const quarto = await post(homens[3], 'glory', 'entrar');
    expect(quarto.status).toBe(409);
    expect(quarto.body.error).toBe('suruba_vagas');
    expect(quarto.body.posicaoNaFila).toBe(1);
    expect((await post(homens[4], 'glory', 'entrar')).body.titulo).toBe('🔒 Suruba: faltam 3 mensagens nas salas');
    // Com a sala cheia, o relógio não chama ninguém.
    await casa().tick();
    expect((await post(homens[3], 'glory', 'entrar')).status).toBe(409);
    // Um sai: a fila chama o quarto e ele entra.
    expect((await post(homens[0], 'cuckold', 'entrar')).status).toBe(200);
    await casa().tick();
    expect((await post(homens[3], 'glory', 'entrar')).status).toBe(200);
    expect((await post(homens[0], 'glory', 'entrar')).body.error).toBe('suruba_vagas');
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
