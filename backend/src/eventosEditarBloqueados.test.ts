import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, queryAll, queryOne, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';

describe('editar/excluir evento e lista de bloqueados', () => {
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
  });

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  async function criar(nome: string) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 1, 1, 0, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', 'Mulher')`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, agora, agora]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }
  const daqui = (dias: number) => new Date(Date.now() - 3 * 3_600_000 + dias * 86_400_000).toISOString().slice(0, 10);
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function criarEvento(token: string) {
    const r = await request(app).post('/api/events').set(auth(token))
      .send({ title: 'Festa do teste', description: 'desc', date: daqui(5), time: '22:00', location: 'Casa Teste, Fortaleza', maxAttendees: 10 })
      .expect(200);
    return String(r.body.id);
  }

  it('quem criou edita; quem confirmou é avisado da mudança de data; outro usuário não mexe', async () => {
    const dono = await criar('Dono');
    const conv = await criar('Convidada');
    const intruso = await criar('Intruso');
    const id = await criarEvento(dono.token);
    await request(app).post(`/api/events/${id}/attend`).set(auth(conv.token)).expect(200);

    await request(app).patch(`/api/events/${id}`).set(auth(intruso.token)).send({ title: 'Hackeado' }).expect(403);

    const r = await request(app).patch(`/api/events/${id}`).set(auth(dono.token))
      .send({ title: 'Festa remarcada', date: daqui(7), time: '23:00' }).expect(200);
    expect(r.body.event.title).toBe('Festa remarcada');
    expect(r.body.avisados).toBe(1);

    const lista = (await request(app).get('/api/events').set(auth(dono.token)).expect(200)).body;
    const ev = lista.find((e: any) => e.id === id);
    expect(ev.title).toBe('Festa remarcada');
    expect(ev.date).toBe(daqui(7));
    expect(ev.location).toBe('Casa Teste, Fortaleza');

    const aviso = await queryOne(db, "SELECT title FROM notifications WHERE user_id = ? AND type = 'event_update'", [conv.id]) as any;
    expect(String(aviso?.title)).toContain('Festa remarcada');

    // Regras continuam valendo: data passada e limite abaixo dos confirmados.
    await request(app).patch(`/api/events/${id}`).set(auth(dono.token)).send({ date: daqui(-2) }).expect(400);
    await request(app).post(`/api/events/${id}/attend`).set(auth(intruso.token)).expect(200);
    await request(app).patch(`/api/events/${id}`).set(auth(dono.token)).send({ maxAttendees: 1 }).expect(400);
  });

  it('quem criou exclui: some da lista, grupo apagado e confirmados avisados', async () => {
    const dono = await criar('Dono2');
    const conv = await criar('Conv2');
    const intruso = await criar('Intruso2');
    const id = await criarEvento(dono.token);
    const att = await request(app).post(`/api/events/${id}/attend`).set(auth(conv.token)).expect(200);
    expect(att.body.groupId).toBeTruthy();

    await request(app).delete(`/api/events/${id}`).set(auth(intruso.token)).expect(403);
    const r = await request(app).delete(`/api/events/${id}`).set(auth(dono.token)).expect(200);
    expect(r.body.avisados).toBe(1);

    expect(await queryOne(db, 'SELECT id FROM events WHERE id = ?', [id])).toBeFalsy();
    expect(await queryAll(db, 'SELECT id FROM event_groups WHERE event_id = ?', [id])).toHaveLength(0);
    expect(await queryAll(db, 'SELECT id FROM event_attendees WHERE event_id = ?', [id])).toHaveLength(0);
    const aviso = await queryOne(db, "SELECT title FROM notifications WHERE user_id = ? AND type = 'event_update'", [conv.id]) as any;
    expect(String(aviso?.title)).toContain('cancelado');
    await request(app).delete(`/api/events/${id}`).set(auth(dono.token)).expect(404);
  });

  it('lista de bloqueados mostra só quem EU bloqueei e desbloquear tira da lista', async () => {
    const eu = await criar('Eu');
    const chato = await criar('Chato');
    const outro = await criar('Outro');
    await request(app).post(`/api/users/${chato.id}/block`).set(auth(eu.token)).expect(200);
    await request(app).post(`/api/users/${eu.id}/block`).set(auth(outro.token)).expect(200);

    const lista = (await request(app).get('/api/me/bloqueados').set(auth(eu.token)).expect(200)).body;
    expect(lista.map((p: any) => p.id)).toEqual([chato.id]);
    expect(lista[0].name).toBe('Chato');

    await request(app).delete(`/api/users/${chato.id}/block`).set(auth(eu.token)).expect(200);
    expect((await request(app).get('/api/me/bloqueados').set(auth(eu.token)).expect(200)).body).toEqual([]);
  });
});
