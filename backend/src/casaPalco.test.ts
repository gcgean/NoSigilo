import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, run, queryAll } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { PALCO_ESCOLHER } from './casaBrincadeiras.js';

describe('A Casa: Esposa no Palco', () => {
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
  type U = { id: string; token: string };
  async function criar(nome: string, gender: string): Promise<U> {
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
  const post = (u: U, rota: string, corpo: object = {}) => request(app).post(`/api/casa/cuckold/${rota}`).set('Authorization', `Bearer ${u.token}`).send(corpo);
  const estado = async (u: U) => (await post(u, 'entrar')).body;
  const joga = async (u: U, valor: unknown) => post(u, 'jogo', { jogoId: (await estado(u)).jogo?.id, valor });
  const casa = () => app.get('casaAvisos') as { tick: () => Promise<void> };
  const pontos = async (u: U) => ((await queryAll(db, 'SELECT motivo, pontos FROM casa_pontos WHERE user_id = ?', [u.id])) as any[]).map((l) => `${l.motivo}:${l.pontos}`);

  it('abre sozinho, chama primeiro quem gosta de exibir, a sala vota e ela cumpre, escolhe ou passa', async () => {
    const exibe = await criar('Exibe', 'Casal (Ele/Ela)');
    const comum = await criar('Comum', 'Casal (Ele/Ela)');
    const h1 = await criar('H1', 'Homem');
    const h2 = await criar('H2', 'Homem');
    const todos = [exibe, comum, h1, h2];
    let agora = Date.parse('2026-12-22T15:00:00-03:00');
    vi.useFakeTimers({ toFake: ['Date'] });
    const avancar = async (seg: number) => {
      for (let falta = seg; falta > 0; falta -= 60) {
        agora += Math.min(falta, 60) * 1000;
        vi.setSystemTime(new Date(agora));
        for (const u of todos) await post(u, 'ping');
      }
      await casa().tick();
    };
    vi.setSystemTime(new Date(agora));
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", [new Date(agora + 5 * 3_600_000).toISOString(), new Date().toISOString()]);
    await casa().tick();
    for (const u of todos) expect((await post(u, 'entrar')).status).toBe(200);
    await post(exibe, 'vontades', { vontades: ['exibir_esposa'] });
    // Conversa rolando: brincadeira comum espera, o palco não.
    await casa().tick();
    const abrir = async () => { for (let i = 0; i < 45 && (await estado(h1)).jogo?.tipo !== 'palco'; i++) await avancar(60); };
    await abrir();
    expect((await estado(h1)).jogo).toMatchObject({ tipo: 'palco', fase: 'convite', possoSubir: false, souAlvo: false });
    expect((await estado(exibe)).jogo).toMatchObject({ possoSubir: true, souAlvo: true });
    expect((await estado(comum)).jogo).toMatchObject({ possoSubir: false, souAlvo: false });
    expect((await joga(comum, 'subir')).status).toBe(409);
    expect((await joga(h1, 'subir')).status).toBe(403);
    // Passada a preferência, qualquer casal pode; mas quem gosta de exibir sobe.
    await avancar(31);
    expect((await estado(comum)).jogo.possoSubir).toBe(true);
    expect((await joga(exibe, 'subir')).status).toBe(200);

    const votacao = (await estado(h1)).jogo;
    expect(votacao).toMatchObject({ fase: 'votacao', alvoNome: 'Exibe' });
    expect(votacao.opcoes).toHaveLength(3);
    // Só marcou exibir: a sala não pode mandar ela para a cabine com um solteiro.
    expect(votacao.opcoes).not.toContain(PALCO_ESCOLHER);
    expect((await joga(exibe, 0)).status).toBe(403);
    expect((await joga(h1, 1)).body.pontos).toBe(2);
    expect((await joga(h2, 1)).body.pontos).toBe(2);
    await avancar(61);
    const show = (await estado(exibe)).jogo;
    expect(show).toMatchObject({ fase: 'show', texto: votacao.opcoes[1], souAlvo: true, escolher: false });
    expect((await joga(h1, 0)).status).toBe(403);

    // Ela manda o vídeo: coroa, pontos e fim do palco.
    await run(db, "INSERT INTO media (id, user_id, filename, mime_type, is_private, is_main, created_at) VALUES ('m1', ?, 'x.mp4', 'video/mp4', 1, 0, ?)", [exibe.id, new Date().toISOString()]);
    const mandou = await post(exibe, 'midia', { mediaId: 'm1', livre: true });
    expect(mandou.status, JSON.stringify(mandou.body)).toBe(200);
    const depois = await estado(h1);
    expect(depois.jogo).toBeNull();
    const midia = depois.mensagens.find((m: any) => m.tipo === 'midia');
    expect(midia.texto).toBe(`🎭 No palco: ${votacao.opcoes[1]}`);
    expect(midia.midia.livre).toBeUndefined();
    expect(depois.presentes.find((p: any) => p.nome === 'Exibe').rei).toBe(true);
    expect(await pontos(exibe)).toContain('palco:15');

    // Próximo palco: Exibe já subiu hoje; Comum gosta de vê-la com outro e a sala vota nisso.
    await post(comum, 'vontades', { vontades: ['ver_com_outro'] });
    await abrir();
    expect((await estado(exibe)).jogo.possoSubir).toBe(false);
    expect((await joga(comum, 'subir')).status).toBe(200);
    const v2 = (await estado(h1)).jogo;
    expect(v2.opcoes[2]).toBe(PALCO_ESCOLHER);
    await joga(h1, 2);
    await avancar(61);
    expect((await estado(comum)).jogo).toMatchObject({ fase: 'show', escolher: true });
    const alvo = (await estado(comum)).presentes.find((p: any) => p.nome === 'H2');
    const convidou = await post(comum, 'convidar', { para: alvo.id });
    expect(convidou.status, JSON.stringify(convidou.body)).toBe(200);
    expect((await estado(h1)).jogo).toBeNull();
    // A sala não fica sabendo quem foi o escolhido.
    expect((await estado(h1)).mensagens.at(-1).texto).not.toContain('H2');
    expect(await pontos(comum)).toContain('palco:15');

    // Os dois casais já subiram: não abre outra vez.
    await avancar(35 * 60);
    expect((await estado(h1)).jogo?.tipo).not.toBe('palco');
  }, 90_000);

  it('passar é sempre permitido e libera o palco para os outros', async () => {
    const a = await criar('Aa', 'Casal (Ele/Ela)');
    const b = await criar('Bb', 'Casal (Ele/Ela)');
    const h = await criar('Hh', 'Homem');
    const m = await criar('Mm', 'Mulher');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T15:00:00-03:00'));
    await run(db, "DELETE FROM system_settings WHERE key = 'casa_aberta_ate'", []);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_aberta_ate', ?, ?)", ['2026-12-23T19:00:00-03:00', new Date().toISOString()]);
    await casa().tick();
    for (const u of [a, b, h, m]) expect((await post(u, 'entrar')).status).toBe(200);
    await post(a, 'vontades', { vontades: ['exibir_esposa'] });
    (app.get('casaAvisos') as any).abrirPalco('cuckold');
    expect((await estado(b)).jogo.possoSubir).toBe(false);
    expect((await joga(a, 'passo')).status).toBe(200);
    expect((await estado(b)).jogo.possoSubir).toBe(true);
    await post(b, 'pulseira', { cor: 'amarela' });
    expect((await joga(b, 'subir')).status).toBe(200);
    expect((await joga(b, 'passo')).status).toBe(200);
    const fim = await estado(h);
    expect(fim.jogo).toBeNull();
    expect(fim.mensagens.at(-1).texto).toContain('ninguém é obrigado a nada');
    expect(await pontos(b)).toEqual([]);
  }, 60_000);
});
