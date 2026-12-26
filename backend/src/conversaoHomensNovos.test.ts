import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { initDb, queryAll, run } from './db.js';
import { createApp } from './app.js';
import type { DbHandle } from './db.js';
import { entrarNosTestes } from './entrarNosTestes.js';
import { etapaDaPessoa, ondeParou } from './ondeParou.js';
import { executarFerramenta } from './supportAiFerramentas.js';

// 20/12/2026: por que o homem novo não assina, lembrete do Pix não pago e os
// testes A/B do cadeado do perfil (perfil grátis e tela nova).
describe('conversão dos homens novos', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  const iso = (ms: number) => new Date(ms).toISOString();
  // 15h de Brasília.
  const agora = Date.UTC(2026, 11, 21, 18, 0, 0);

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
  }, 90_000);

  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  // O fim do id decide os grupos: antepenúltimo = perfil grátis, penúltimo = tela nova.
  async function pessoa(nome: string, fimDoId: string, extra: { gender?: string; state?: string; premium?: boolean; criado?: string; licenca?: string } = {}) {
    const id = `u-${nome}-${Math.random().toString(16).slice(2, 8)}-${fimDoId}`.toLowerCase();
    const criado = extra.criado ?? '2026-12-21T12:00:00.000Z';
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, gender, state, hub_license_end_at)
       VALUES (?, ?, ?, ?, 1, ?, 0, ?, ?, ?, 'approved', ?, ?, ?)`,
      [id, `${id}@example.com`, bcrypt.hashSync('senha123', 4), nome, extra.premium ? 1 : 0, criado, criado,
        extra.premium ? '2099-01-01T00:00:00.000Z' : '2026-01-01T00:00:00.000Z', extra.gender ?? 'Homem', extra.state ?? 'CE', extra.licenca ?? null]);
    await db.persist();
    return id;
  }
  const evento = (userId: string, ev: string, quando: number, tela: string | null = null) =>
    run(db, 'INSERT INTO funil_assinatura (id, user_id, evento, tela, detalhe, created_at) VALUES (?, ?, ?, ?, NULL, ?)', [`${ev}-${userId}-${quando}-${Math.random()}`, userId, ev, tela, iso(quando)]);

  it('coloca cada pessoa na etapa mais longe que alcançou', () => {
    const p = (eventos: string[], extra: { pagou?: boolean; gratisAte?: string; gerou?: boolean } = {}) =>
      etapaDaPessoa({ pagou: !!extra.pagou, gratisAte: extra.gratisAte ?? null, eventos: new Set(eventos), gerouCobranca: !!extra.gerou }, agora);
    expect(p([])).toBe('cadastro');
    expect(p(['tela'])).toBe('navegou');
    expect(p(['tela', 'bloqueio_viu', 'bloqueio_fechou'])).toBe('cadeado');
    expect(p(['bloqueio_viu', 'planos_abriu'])).toBe('planos');
    expect(p(['planos_abriu', 'metodo_escolheu'])).toBe('pagamento');
    expect(p(['planos_abriu'], { gerou: true })).toBe('gerou');
    expect(p(['planos_abriu', 'pagou'])).toBe('assinou');
    expect(p(['tela'], { pagou: true })).toBe('assinou');
    expect(p(['tela'], { gratisAte: iso(agora + 86_400_000) })).toBe('gratis');
    // Acesso sem prazo (2099) não é "dias grátis".
    expect(p(['tela'], { gratisAte: '2099-01-01T00:00:00.000Z' })).toBe('navegou');
  });

  it('soma das etapas fecha com quem não assinou e só conta homens do período', async () => {
    const desde = '2026-11-01T03:00:00.000Z';
    const ate = '2026-11-02T03:00:00.000Z';
    const dia = '2026-11-01T15:00:00.000Z';
    const sumiu = await pessoa('Sumiu', '000', { criado: dia });
    const viuCadeado = await pessoa('ViuCadeado', '000', { criado: dia });
    const gerou = await pessoa('Gerou', '000', { criado: dia });
    const assinou = await pessoa('Assinou', '000', { criado: dia, licenca: '2026-12-01T00:00:00.000Z' });
    await pessoa('Mulher', '000', { criado: dia, gender: 'Mulher' });
    await pessoa('OutroDia', '000', { criado: '2026-11-05T15:00:00.000Z' });
    const t = Date.parse(dia);
    await evento(viuCadeado, 'tela', t);
    await evento(viuCadeado, 'bloqueio_viu', t, '/videos');
    await evento(gerou, 'planos_abriu', t);
    await run(db, "INSERT INTO checkout_generations (id, user_id, plan_id, billing_type, order_id, created_at) VALUES (?, ?, 'p', 'PIX', 'o', ?)", [`cg-${gerou}`, gerou, dia]);
    await evento(gerou, 'lembrete_pix', t);

    const r = await ondeParou(db, { desde, ate, agoraMs: agora });
    expect(r.total).toBe(4);
    expect(r.assinaram).toBe(1);
    expect(r.naoAssinaram).toBe(3);
    const q = (k: string) => r.etapas.find((e) => e.key === k)?.qtd;
    expect(q('cadastro')).toBe(1);
    expect(q('cadeado')).toBe(1);
    expect(q('gerou')).toBe(1);
    expect(r.etapas.reduce((s, e) => s + e.qtd, 0)).toBe(r.naoAssinaram);
    expect(r.telasDoCadeado).toEqual([{ tela: '/videos', qtd: 1 }]);
    expect(r.lembretePix).toEqual({ enviados: 1, pagaramDepois: 0 });
    expect(sumiu && assinou).toBeTruthy();
  });

  it('o painel de conversão de homens traz o "por que não assinaram"', async () => {
    const adm = await pessoa('Admin', '000', { gender: 'Mulher', premium: true });
    await run(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [adm]);
    await db.persist();
    const tk = await entrarNosTestes(app, `${adm}@example.com`, 'senha123');
    const r = await request(app).get('/api/admin/analytics/men-conversion?periodDays=30').set('Authorization', `Bearer ${tk}`);
    expect(r.status).toBe(200);
    expect(r.body.porQueNaoAssinaram.etapas.map((e: any) => e.key)).toEqual(['cadastro', 'navegou', 'cadeado', 'planos', 'pagamento', 'gerou', 'gratis']);
    const p = r.body.porQueNaoAssinaram;
    expect(p.etapas.reduce((s: number, e: any) => s + e.qtd, 0)).toBe(p.naoAssinaram);
  });

  it('a Lola vê a compra de tokens quando a pessoa diz que pagou', async () => {
    const h = await pessoa('ComprouTokens', '000');
    const ontem = new Date(Date.now() - 20 * 3_600_000).toISOString();
    await run(db, "INSERT INTO compras_tokens (id, user_id, pacote, tokens, valor_cents, metodo, order_id, status, criado_em) VALUES ('ct-lola', ?, 'p150', 150, 990, 'PIX', 'o-1', 'paga', ?)", [h, ontem]);
    let verificou = false;
    const r = JSON.parse(await executarFerramenta('verificar_pagamento', { db, userId: h, verificarPagamento: async () => { verificou = true; } }));
    expect(verificou).toBe(true);
    expect(r.premium_ativo).toBe(false);
    expect(r.compras_de_tokens_7_dias).toEqual([
      expect.objectContaining({ tokens: 150, valor: 'R$ 9,90', forma: 'PIX', situacao: 'paga, tokens creditados' }),
    ]);
    expect(r.compras_de_tokens_7_dias[0].quando_horario_de_brasilia).toMatch(/^\d{2}\/\d{2} às \d{2}:\d{2}$/);
  });

  describe('lembrete do Pix gerado e não pago', () => {
    const lembrar = (quando = agora) => (app.get('lembrarPixNaoPago') as (o?: { agora?: number }) => Promise<number>)({ agora: quando });
    const gerar = (userId: string, quando: number, tipo = 'PIX') =>
      run(db, 'INSERT INTO checkout_generations (id, user_id, plan_id, billing_type, order_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [`cg-${userId}-${quando}`, userId, 'p', tipo, 'o', iso(quando)]);
    const lembretes = async (userId: string) => (await queryAll(db, "SELECT id FROM funil_assinatura WHERE user_id = ? AND evento = 'lembrete_pix'", [userId])).length;
    const notificacoes = async (userId: string) => (await queryAll(db, "SELECT id FROM notifications WHERE user_id = ? AND type = 'assinatura.lembrete_pix'", [userId])).length;

    it('fica quieto enquanto o dono não ligar', async () => {
      const h = await pessoa('Desligado', '111');
      await gerar(h, agora - 30 * 60_000);
      expect(await lembrar()).toBe(0);
      expect(await lembretes(h)).toBe(0);
    });

    it('lembra uma vez quem gerou o Pix há 20–60 min e não pagou', async () => {
      await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('lembrete_pix_ativo', '1', ?)", [iso(agora)]);
      const alvo = await pessoa('Alvo', '111');
      const recente = await pessoa('Recente', '111');
      const antigo = await pessoa('Antigo', '111');
      const cartao = await pessoa('Cartao', '111');
      const mulher = await pessoa('Mulher', '111', { gender: 'Mulher' });
      const portugal = await pessoa('Portugal', '111', { state: 'PT' });
      const assinante = await pessoa('Assinante', '111', { premium: true });
      const pagou = await pessoa('Pagou', '111');
      for (const id of [alvo, mulher, portugal, assinante, pagou]) await gerar(id, agora - 30 * 60_000);
      await gerar(recente, agora - 10 * 60_000);
      await gerar(antigo, agora - 90 * 60_000);
      await gerar(cartao, agora - 30 * 60_000, 'CREDIT_CARD');
      await evento(pagou, 'pagou', agora - 25 * 60_000);

      const enviados = await lembrar();
      expect(await lembretes(alvo)).toBe(1);
      expect(await notificacoes(alvo)).toBe(1);
      for (const id of [recente, antigo, cartao, mulher, portugal, assinante, pagou]) expect(await lembretes(id)).toBe(0);
      expect(enviados).toBeGreaterThanOrEqual(1);

      // Rodada seguinte não repete.
      await lembrar(agora + 5 * 60_000);
      expect(await lembretes(alvo)).toBe(1);
    });

    it('de madrugada não manda', async () => {
      const h = await pessoa('Madrugada', '111');
      const tresDaManha = Date.UTC(2026, 11, 21, 6, 0, 0);
      await gerar(h, tresDaManha - 30 * 60_000);
      await lembrar(tresDaManha);
      expect(await lembretes(h)).toBe(0);
    });
  });

  describe('cadeado do perfil: perfil grátis e tela nova', () => {
    async function token(id: string) { return entrarNosTestes(app, `${id}@example.com`, 'senha123'); }
    const amostra = (tk: string, userId: string) => request(app).post('/api/perfis/amostra').set('Authorization', `Bearer ${tk}`).send({ userId });

    it('grupo A: o primeiro perfil sai inteiro de graça, o segundo não', async () => {
      const ela = await pessoa('Ela', '999', { gender: 'Mulher', premium: true });
      const outra = await pessoa('Outra', '999', { gender: 'Mulher', premium: true });
      const h = await pessoa('GrupoA', 'a0b'); // antepenúltimo 'a' (par) e penúltimo '0' (par)
      const tk = await token(h);

      const primeiro = await amostra(tk, ela);
      expect(primeiro.status).toBe(200);
      expect(primeiro.body).toMatchObject({ liberado: true, primeiraVez: true, telaNova: true, nuncaAssinou: true });
      // Voltar ao mesmo perfil continua liberado.
      expect((await amostra(tk, ela)).body.liberado).toBe(true);
      const segundo = await amostra(tk, outra);
      expect(segundo.body.liberado).toBe(false);
      expect(segundo.body.perfilGratisUsado).toBe('Ela');
    });

    it('grupo B e quem se cadastrou antes do teste veem o cadeado', async () => {
      const ela = await pessoa('Ela2', '999', { gender: 'Mulher', premium: true });
      const b = await pessoa('GrupoB', '11b'); // antepenúltimo '1' (ímpar), penúltimo '1' (ímpar)
      const r = await amostra(await token(b), ela);
      expect(r.body).toMatchObject({ liberado: false, telaNova: false });

      const antigo = await pessoa('Antigo', 'a0b', { criado: '2026-12-01T12:00:00.000Z', licenca: '2026-12-10T00:00:00.000Z' });
      const r2 = await amostra(await token(antigo), ela);
      expect(r2.body).toMatchObject({ liberado: false, telaNova: false, nuncaAssinou: false });
    });

    it('pagar direto no cadeado: só o grupo A do 4º caractere, cadastrado depois de 27/12', async () => {
      const ela = await pessoa('Ela4', '999', { gender: 'Mulher', premium: true });
      // de trás para frente: 'a', '1', 'b', '0' → 4º par (A); 3º e 2º ímpares (sem perfil grátis e tela antiga)
      const a = await pessoa('PagaA', '0b1a', { criado: '2026-12-28T12:00:00.000Z' });
      expect((await amostra(await token(a), ela)).body).toMatchObject({ liberado: false, telaNova: false, pagarDireto: true });
      const b = await pessoa('PagaB', '1b1a', { criado: '2026-12-28T12:00:00.000Z' });
      expect((await amostra(await token(b), ela)).body.pagarDireto).toBe(false);
      const antes = await pessoa('PagaAntes', '0b1a', { criado: '2026-12-21T12:00:00.000Z' });
      expect((await amostra(await token(antes), ela)).body.pagarDireto).toBe(false);
    });

    it('o perfil manda só os ids das fotos públicas, e a miniatura não serve foto privada', async () => {
      const ela = await pessoa('Ela3', '999', { gender: 'Mulher', premium: true });
      const h = await pessoa('Visitante', '11b');
      const agoraIso = iso(agora);
      await run(db, "INSERT INTO media (id, user_id, filename, mime_type, is_private, is_main, created_at) VALUES ('m-pub', ?, 'pub.jpg', 'image/jpeg', 0, 0, ?)", [ela, agoraIso]);
      await run(db, "INSERT INTO media (id, user_id, filename, mime_type, is_private, is_main, created_at) VALUES ('m-priv', ?, 'priv.jpg', 'image/jpeg', 1, 0, ?)", [ela, agoraIso]);
      const perfil = await request(app).get(`/api/users/${ela}`).set('Authorization', `Bearer ${await token(h)}`);
      expect(perfil.status).toBe(200);
      expect(perfil.body.amostraFotos).toEqual(['m-pub']);
      expect((await request(app).get('/api/public/amostra-foto/m-priv')).status).toBe(404);
    });
  });
});
