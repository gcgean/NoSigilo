import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, queryOne, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { CODIGO_VERIFICACAO_MIN, codigoVerificacaoVencido, limparDadosDaFoto } from './verificacaoDadosFoto.js';

describe('dados da foto de verificação (funções)', () => {
  it('código vence depois de 30 minutos', () => {
    const agora = Date.parse('2026-12-17T13:00:00Z');
    expect(CODIGO_VERIFICACAO_MIN).toBe(30);
    expect(codigoVerificacaoVencido('2026-12-17T12:31:00Z', agora)).toBe(false);
    expect(codigoVerificacaoVencido('2026-12-17T12:29:00Z', agora)).toBe(true);
    expect(codigoVerificacaoVencido('lixo', agora)).toBe(false);
  });

  it('limpa os dados: só campos conhecidos, tamanhos limitados', () => {
    expect(limparDadosDaFoto(null)).toBeNull();
    expect(limparDadosDaFoto('texto')).toBeNull();
    expect(limparDadosDaFoto([1, 2])).toBeNull();
    const d = limparDadosDaFoto({
      origem: 'hacker', marca: 'x'.repeat(500), modelo: 'SM-A155M\u0000', tiradaEm: 'ontem', arquivoEm: '2026-12-17T13:05:31Z',
      credencialC2pa: 'sim', marcasIa: ['Gemini', 42, '', 'a', 'b', 'c', 'd', 'e', 'f', 'g'], tamanho: -5, extra: 'ignorado',
    })!;
    expect(d.origem).toBeNull();
    expect(d.marca).toHaveLength(60);
    expect(d.modelo).toBe('SM-A155M');
    expect(d.tiradaEm).toBeNull();
    expect(d.arquivoEm).toBe('2026-12-17T13:05:31.000Z');
    expect(d.credencialC2pa).toBe(false);
    expect(d.marcasIa).toEqual(['Gemini', 'a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(d.tamanho).toBeNull();
    expect((d as any).extra).toBeUndefined();
  });
});

describe('verificação: código de 30 min e dados da foto para a equipe', () => {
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

  async function criarUsuario(nome: string, isAdmin = 0, gender = 'Mulher') {
    const id = `u-${nome}-${Math.random().toString(16).slice(2)}`.toLowerCase();
    const email = `${id}@example.com`;
    const agora = new Date().toISOString();
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender)
       VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?, '2099-01-01T00:00:00.000Z', 'approved', ?)`,
      [id, email, bcrypt.hashSync('senha123', 4), nome, isAdmin, agora, agora, gender]);
    await db.persist();
    return { id, token: await entrarNosTestes(app, email, 'senha123') };
  }

  async function selfie(userId: string) {
    const mid = `m-${Math.random().toString(16).slice(2)}`;
    await run(db, "INSERT INTO media (id, user_id, filename, mime_type, is_private, is_main, source, created_at) VALUES (?, ?, ?, 'image/webp', 1, 0, 'chat', ?)", [mid, userId, `${mid}.webp`, new Date().toISOString()]);
    await db.persist();
    return mid;
  }

  it('guarda os dados da foto e mostra para a equipe junto com a hora do código', async () => {
    const admin = await criarUsuario('Adm', 1, 'Homem');
    const pessoa = await criarUsuario('Ana');
    const auth = { Authorization: `Bearer ${pessoa.token}` };
    const { codigo } = (await request(app).post('/api/verificacao/codigo').set(auth).expect(200)).body;
    expect(codigo).toMatch(/^\d{4}$/);
    const mid = await selfie(pessoa.id);
    await request(app).post('/api/verificacao/enviar').set(auth).send({
      mediaId: mid,
      dadosDaFoto: { origem: 'galeria', nomeArquivo: 'Gemini_Generated_Image_x.png', marcasIa: ['nome do arquivo: Gemini'], credencialC2pa: false, tamanho: 1234 },
    }).expect(200);

    const lista = (await request(app).get('/api/admin/verificacoes').set({ Authorization: `Bearer ${admin.token}` }).expect(200)).body.pedidos;
    const p = lista.find((x: any) => x.userId === pessoa.id);
    expect(p.codigoEm).toBeTruthy();
    expect(p.dadosDaFoto).toMatchObject({ origem: 'galeria', nomeArquivo: 'Gemini_Generated_Image_x.png', marcasIa: ['nome do arquivo: Gemini'], marca: null });
  });

  it('sem dados (versão antiga do app) continua funcionando', async () => {
    const pessoa = await criarUsuario('Bia');
    const auth = { Authorization: `Bearer ${pessoa.token}` };
    await request(app).post('/api/verificacao/codigo').set(auth).expect(200);
    await request(app).post('/api/verificacao/enviar').set(auth).send({ mediaId: await selfie(pessoa.id) }).expect(200);
    expect(await queryOne(db, 'SELECT status, dados_foto_json FROM verificacoes_perfil WHERE user_id = ?', [pessoa.id]))
      .toMatchObject({ status: 'em_analise', dados_foto_json: null });
  });

  it('código vencido: tela mostra "expirado", envio é recusado e o próximo código é novo', async () => {
    const pessoa = await criarUsuario('Cris');
    const auth = { Authorization: `Bearer ${pessoa.token}` };
    const primeiro = (await request(app).post('/api/verificacao/codigo').set(auth).expect(200)).body.codigo;
    // Dentro do prazo, o mesmo código volta (o site pode ter fechado ao abrir a câmera).
    expect((await request(app).post('/api/verificacao/codigo').set(auth).expect(200)).body.codigo).toBe(primeiro);

    const velho = new Date(Date.now() - (CODIGO_VERIFICACAO_MIN + 1) * 60_000).toISOString();
    await run(db, 'UPDATE verificacoes_perfil SET created_at = ? WHERE user_id = ?', [velho, pessoa.id]);
    await db.persist();

    const sit = (await request(app).get('/api/verificacao').set(auth).expect(200)).body;
    expect(sit.pedido).toMatchObject({ status: 'expirado', codigo: '' });

    const r = await request(app).post('/api/verificacao/enviar').set(auth).send({ mediaId: await selfie(pessoa.id) }).expect(400);
    expect(r.body.error).toBe('codigo_expirado');

    const novo = (await request(app).post('/api/verificacao/codigo').set(auth).expect(200)).body.codigo;
    expect(novo).toMatch(/^\d{4}$/);
    const sit2 = (await request(app).get('/api/verificacao').set(auth).expect(200)).body;
    expect(sit2.pedido).toMatchObject({ status: 'aguardando_foto', codigo: novo });
    await request(app).post('/api/verificacao/enviar').set(auth).send({ mediaId: await selfie(pessoa.id) }).expect(200);
  });
});
