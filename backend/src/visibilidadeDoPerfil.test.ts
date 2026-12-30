import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, queryOne, run, type DbHandle } from './db.js';
import { createApp } from './app.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { esquecerVisibilidade, perfilOcultoPara, visibilidadePara } from './visibilidadeDoPerfil.js';
import { novosParaLeitor, type PerfilNovo } from './novosNaRegiao.js';

describe('quem pode ver o perfil', () => {
  let db: DbHandle; let app: ReturnType<typeof createApp>; let dbFile: string;
  const tk: Record<string, string> = {};
  const agora = new Date().toISOString();
  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
    for (const [id, g] of [['casal', 'Casal (Ele/Ela)'], ['homem', 'Homem'], ['outro', 'Homem'], ['mulher', 'Mulher']]) {
      await run(db, `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, state, city, lat, lon, last_seen_at)
        VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?, 'CE', 'Fortaleza', -3.7, -38.5, ?)`, [id, `${id}@example.com`, bcrypt.hashSync('senha123', 4), `nome${id}`, agora, agora, g, agora]);
    }
    await run(db, `INSERT INTO posts (id, user_id, content, created_at) VALUES ('p-casal', 'casal', 'oi gente', ?), ('p-homem', 'homem', 'oi', ?)`, [agora, agora]);
    await db.persist();
    for (const id of ['casal', 'homem', 'outro', 'mulher']) tk[id] = await entrarNosTestes(app, `${id}@example.com`, "senha123");
  }, 90_000);
  afterAll(async () => { try { await db.close(); } catch {} if (existsSync(dbFile)) unlinkSync(dbFile); });

  const get = (quem: string, url: string) => request(app).get(url).set('Authorization', `Bearer ${tk[quem]}`);
  const salvar = (ocultoPara: string[]) => request(app).put('/api/profile').set('Authorization', `Bearer ${tk.casal}`).send({ ocultoPara });
  const acha = async (quem: string) => {
    const [busca, match, sugere, feed, perfil, post] = await Promise.all([
      get(quem, '/api/users?limit=50'), get(quem, '/api/match/cards'), get(quem, '/api/users/suggest?q=nomecasal'), get(quem, '/api/feed?limit=20'), get(quem, '/api/users/casal'), get(quem, '/api/posts/p-casal'),
    ]);
    for (const r of [busca, match, sugere, feed]) expect(r.status).toBe(200);
    return { busca: JSON.stringify(busca.body).includes('nomecasal'), match: JSON.stringify(match.body).includes('nomecasal'), sugere: JSON.stringify(sugere.body).includes('nomecasal'), feed: JSON.stringify(feed.body).includes('p-casal'), perfil: perfil.status, post: post.status };
  };
  const VE = { busca: true, match: true, sugere: true, feed: true, perfil: 200, post: 200 };
  const NAO_VE = { busca: false, match: false, sugere: false, feed: false, perfil: 404, post: 404 };

  it('sem escolher nada, nada muda e a consulta não ganha filtro', async () => {
    expect((await visibilidadePara(db, 'homem')).sql('u.id')).toBe('');
    expect(await acha('homem')).toEqual(VE);
  });
  it('homem desmarcado deixa de achar o casal; mulher continua vendo', async () => {
    expect((await salvar(['Homem'])).status).toBe(200);
    expect(await acha('homem')).toEqual(NAO_VE);
    expect(await acha('mulher')).toEqual(VE);
  });
  it('a escolha só aparece para o próprio dono', async () => {
    expect((await get('mulher', '/api/users/casal')).body.ocultoPara).toBeUndefined();
    expect((await get('casal', '/api/auth/me')).text).toContain('"ocultoPara":["Homem"]');
  });
  it('o casal continua vendo o homem, e quem ele curte passa a ver', async () => {
    expect((await get('casal', '/api/users/homem')).status).toBe(200);
    await run(db, "INSERT INTO likes (id, user_id, target_type, target_id, created_at) VALUES ('l1', 'casal', 'user', 'homem', ?)", [agora]);
    expect(await perfilOcultoPara(db, 'homem', 'casal')).toBe(false);
    esquecerVisibilidade(db);
    expect(await acha('homem')).toEqual(VE);
    expect(await acha('outro')).toEqual(NAO_VE);
  });
  it('escondido também não recebe mensagem nem curtida de quem não o vê', async () => {
    expect((await request(app).post('/api/likes').set('Authorization', `Bearer ${tk.outro}`).send({ targetType: 'user', targetId: 'casal' })).status).toBe(403);
  });
  it('gente nova na região respeita a escolha', () => {
    const p = { id: 'casal', name: 'c', gender: 'Casal (Ele/Ela)', city: 'Fortaleza', state: 'CE', lat: null, lon: null, createdAt: agora, avatarFilename: 'a', boasVindasRecebidas: 0, ocultoPara: '["Homem"]' } as PerfilNovo;
    const l = { id: 'x', city: 'Fortaleza', state: 'CE', lat: null, lon: null, lookingFor: [] as string[] };
    expect(novosParaLeitor({ ...l, gender: 'Homem' }, [p], new Set())).toHaveLength(0);
    expect(novosParaLeitor({ ...l, gender: 'Mulher' }, [p], new Set())).toHaveLength(1);
  });
  it('recusa esconder de todos; desligar volta tudo ao normal', async () => {
    expect((await salvar(['Mulher', 'Homem', 'Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)', 'Transexual', 'Crossdresser (CD)', 'Travesti'])).status).toBe(400);
    expect((await salvar([])).status).toBe(200);
    expect(((await queryOne(db, "SELECT oculto_para_json AS o FROM users WHERE id = 'casal'")) as any).o).toBeNull();
    expect(await acha('outro')).toEqual(VE);
  });
});
