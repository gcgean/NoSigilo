import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { initDb, queryAll, queryOne, run, type DbHandle } from './db.js';
import { createApp, liberarComissoesDoAnual, syncHubAccessForUser } from './app.js';
import { noGrupoDoAnual, pagouOAnual, podeVerAnual } from './planoAnual.js';
import { textoRenovacao } from './avisosRenovacao.js';
import { textoDaComissao } from './promotores.js';

const DIA = 86_400_000;
const iso = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();

describe('quem vê o plano anual', () => {
  const u = { id: '2aa', email: 'a@example.com', gender: 'Homem', state: 'CE', hub_license_end_at: iso(2) };
  const ve = (extra: object = {}, modo = 'todos') => podeVerAnual({ ...u, ...extra }, modo, 'a@example.com, b@example.com');

  it('só quem já pagou no Pix e está perto de renovar', () => {
    expect(ve()).toBe(true);
    expect(ve({ hub_license_end_at: iso(-90) })).toBe(true); // venceu há tempo: pode voltar
    expect(ve({ hub_license_end_at: null })).toBe(false); // primeira compra não muda
    expect(ve({ hub_license_end_at: iso(200) })).toBe(false);
    expect(ve({ hub_subscription_id: 'sub-1' })).toBe(false); // cartão renova sozinho
    expect(ve({ gender: 'Mulher' })).toBe(false);
    expect(ve({ state: 'PT' })).toBe(false);
    expect(ve({ trial_ends_at: '2099-01-01T00:00:00.000Z' })).toBe(false);
    expect(ve({ is_banned: 1 })).toBe(false);
  });

  it('respeita desligado, teste e metade', () => {
    expect(ve({}, '')).toBe(false);
    expect(ve({}, 'teste')).toBe(true);
    expect(ve({ email: 'outro@example.com' }, 'teste')).toBe(false);
    expect(ve({ id: '2aa' }, 'metade')).toBe(true);
    expect(ve({ id: '2ab' }, 'metade')).toBe(false);
    const ids = Array.from({ length: 2000 }, () => randomUUID());
    expect(Math.abs(ids.filter(noGrupoDoAnual).length - 1000)).toBeLessThan(150);
  });

  it('só conta como anual quando a validade anda quase um ano', () => {
    expect(pagouOAnual('ANUAL_PREMIUM', Date.now(), Date.now() + 365 * DIA)).toBe(true);
    expect(pagouOAnual('ANUAL_PREMIUM', Date.now(), Date.now() + 2 * DIA)).toBe(false);
    expect(pagouOAnual('MENSAL', Date.now(), Date.now() + 365 * DIA)).toBe(false);
  });

  it('textos: aviso com e sem o anual, e comissão que espera 7 dias', () => {
    const d = { nome: 'Ana', fimMs: Date.parse('2026-12-25T02:00:00Z'), preco: '9,90', link: 'L', tokensRenovar: 30, tokensVolta: 50, visitas: 0, curtidas: 0 };
    const anual = { preco: '59,90', tokens: 400 };
    expect(textoRenovacao('a3', { ...d, anual }).chat).toContain('Renove por R$ 9,90 e ganhe +30 tokens, ou leve 12 meses por R$ 59,90 e ganhe +400: L');
    expect(textoRenovacao('p1', { ...d, anual }).chat).toContain('Volte por R$ 9,90 no Pix, ou leve 12 meses por R$ 59,90 e ganhe +400 tokens: L');
    expect(textoRenovacao('a3', d).chat).not.toContain('12 meses');
    const c = { renovacao: true, nomeDoIndicado: 'Ana', comissaoCents: 1198, saldoCents: 1198, minimoCents: 1000, faixaAlta: false };
    expect(textoDaComissao({ ...c, liberaEmDias: 7 }).texto).toContain('renovou o plano anual e você ganhou mais R$ 11,98 de comissão, que será aprovada em 7 dias.');
    expect(textoDaComissao(c).texto).toContain('já aprovada');
  });
});

describe('plano anual de ponta a ponta', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let hub: http.Server;
  let dbFile: string;
  const pedidos: any[] = [];
  const plano = (id: string, code: string, amount: number, unit = 'month') => ({ id, code, name: code, amount, currency: 'BRL', intervalUnit: unit, intervalCount: 1, status: 'active', isActive: true });
  let planos: any[] = [];

  beforeAll(async () => {
    hub = http.createServer((req, res) => {
      let corpo = '';
      req.on('data', (c) => { corpo += c; });
      req.on('end', () => {
        const url = String(req.url);
        const manda = (o: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
        if (url.includes('/auth/login')) return manda({ accessToken: 't' });
        if (url.includes('/plans')) return manda(planos);
        if (url.includes('/payment-methods')) return manda([{ method: 'PIX', gateway: 'efi', documentRequired: false, nameRequired: false }]);
        if (url.includes('/checkout')) return manda({ chargeId: 'c1', status: 'pending', pixCode: 'pix' });
        if (url.includes('/orders')) { pedidos.push(JSON.parse(corpo)); return manda({ id: `ord-${pedidos.length}` }); }
        if (url.includes('/access/status')) return manda({ customerId: new URL(url, 'http://x').searchParams.get('customerId'), accessStatus: 'blocked' });
        res.statusCode = 404; manda({ message: url });
      });
    });
    await new Promise<void>((ok) => hub.listen(0, '127.0.0.1', ok));
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: {
      FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '',
      HUB_BILLING_BASE_URL: `http://127.0.0.1:${(hub.address() as AddressInfo).port}`, HUB_BILLING_API_KEY: 'k', HUB_BILLING_ADMIN_EMAIL: 'a@example.com', HUB_BILLING_ADMIN_PASSWORD: 'x', HUB_BILLING_PRODUCT_ID: 'prod',
    } as any });
    await ajuste('subscriptions_enabled', 'true');
  }, 90_000);
  afterAll(async () => {
    await new Promise((ok) => hub.close(ok));
    try { await db.close(); } catch { /* já fechado */ }
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });
  beforeEach(async () => {
    planos = [plano('p-mes', 'MENSAL', 990), plano('p-pt', 'MENSAL_PORTUGAL', 2990), plano('p-ano', 'ANUAL_PREMIUM', 5990, 'year')];
    pedidos.length = 0;
    await ajuste('plano_anual', 'todos');
  });

  const ajuste = async (key: string, value: string) => {
    await run(db, 'DELETE FROM system_settings WHERE key = ?', [key]);
    await run(db, 'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [key, value, iso(0)]);
  };
  const pessoa = async (fim: string | null, extra: Record<string, unknown> = {}) => {
    const id = randomUUID();
    await run(db, `INSERT INTO users (id, email, password_hash, name, gender, state, status, created_at, hub_customer_id, hub_license_end_at, is_premium)
      VALUES (?, ?, 'x', ?, 'Homem', 'CE', 'active', ?, ?, ?, 1)`, [id, `${id}@example.com`, `n${id.slice(0, 8)}`, iso(-90), `cli-${id}`, fim]);
    for (const [k, v] of Object.entries(extra)) await run(db, `UPDATE users SET ${k} = ? WHERE id = ?`, [v, id]);
    const token = jwt.sign({ sub: id, userId: id, isAdmin: false }, 'test-secret', { expiresIn: '1h' });
    const auth = { Authorization: `Bearer ${token}` };
    return { id, auth, renovar: jwt.sign({ sub: id, purpose: 'renovar' }, 'test-secret') };
  };
  const pagou = (id: string, planCode: string, fim: string) =>
    syncHubAccessForUser(db, id, { customerId: `cli-${id}`, productId: 'prod', licenseId: 'l', accessStatus: 'licensed', trialStartedAt: null, trialEndAt: null, licenseEndAt: fim, daysLeft: 1, reason: 'licensed', features: null, canAccess: true, banner: null, planCode } as any);
  const saldo = async (id: string) => (await queryOne(db, 'SELECT token_points AS p, tokens_comprados AS c, token_free_days AS d FROM users WHERE id = ?', [id])) as any;

  it('a lista de planos nunca traz o anual; a oferta vem só para quem renova', async () => {
    const quemRenova = await pessoa(iso(2));
    const novo = await pessoa(null);
    const lista = await request(app).get('/api/subscriptions/plans').set(quemRenova.auth);
    expect(lista.body.map((p: any) => p.id)).toEqual(['p-mes']);
    expect((await request(app).get('/api/subscriptions/anual').set(quemRenova.auth)).body.oferta).toEqual({ planId: 'p-ano', precoCents: 5990, mensalCents: 990, tokens: 400 });
    expect((await request(app).get('/api/subscriptions/anual').set(novo.auth)).body.oferta).toBeNull();
    expect((await request(app).get('/api/subscriptions/anual').set(quemRenova.auth).set('cf-ipcountry', 'PT')).body.oferta).toBeNull();
    planos[2] = { ...planos[2], status: 'draft', isActive: false }; // rascunho no Hub
    expect((await request(app).get('/api/subscriptions/anual').set(quemRenova.auth)).body.oferta).toBeNull();
  });

  it('cobra o anual só de quem pode, e só no Pix; o mensal segue igual', async () => {
    const a = await pessoa(iso(2));
    const novo = await pessoa(null);
    const cobrar = (p: { auth: object }, planId: string, billingType: string) => request(app).post('/api/subscriptions/checkout').set(p.auth as any).send({ planId, billingType });
    expect((await cobrar(a, 'p-ano', 'PIX')).status).toBe(200);
    expect(pedidos.at(-1)).toMatchObject({ planId: 'p-ano', contractedAmount: 5990 });
    expect((await cobrar(a, 'p-ano', 'CREDIT_CARD')).body.error).toBe('anual_so_no_pix');
    expect((await cobrar(novo, 'p-ano', 'PIX')).body.error).toBe('anual_indisponivel');
    expect((await cobrar(novo, 'p-mes', 'PIX')).status).toBe(200);
    expect(pedidos.at(-1)).toMatchObject({ planId: 'p-mes', contractedAmount: 990 });
  });

  it('link do e-mail: mensal por padrão, anual quando a pessoa escolhe', async () => {
    const a = await pessoa(iso(2));
    const info = await request(app).get('/api/public/renovar').query({ t: a.renovar });
    expect(info.body).toMatchObject({ precoCents: 990, anual: { precoCents: 5990 } });
    await request(app).post('/api/public/renovar').send({ t: a.renovar });
    expect(pedidos.at(-1)).toMatchObject({ planId: 'p-mes', contractedAmount: 990 });
    await request(app).post('/api/public/renovar').send({ t: a.renovar, plano: 'anual' });
    expect(pedidos.at(-1)).toMatchObject({ planId: 'p-ano', contractedAmount: 5990 });
    await ajuste('plano_anual', '');
    expect((await request(app).post('/api/public/renovar').send({ t: a.renovar, plano: 'anual' })).body.error).toBe('anual_indisponivel');
  });

  it('pagou o anual: 400 tokens como comprados, uma vez só, sem virar dias', async () => {
    const a = await pessoa(iso(2));
    const fim = iso(367);
    await Promise.all([pagou(a.id, 'ANUAL_PREMIUM', fim), pagou(a.id, 'ANUAL_PREMIUM', fim)]);
    await pagou(a.id, 'ANUAL_PREMIUM', fim);
    const s = await saldo(a.id);
    expect([Number(s.p), Number(s.c), Number(s.d || 0)]).toEqual([400, 400, 0]);
    // Mensal continua com os 30 de sempre.
    const b = await pessoa(iso(2));
    await pagou(b.id, 'MENSAL', iso(32));
    expect(Number((await saldo(b.id)).p)).toBe(30);
  });

  it('comissão do anual nasce pendente com o valor cheio e é aprovada depois de 7 dias', async () => {
    const promotor = await pessoa(null);
    const a = await pessoa(iso(2));
    await run(db, "INSERT INTO promoters (id, user_id, full_name, pix_key, status, accepted_terms_at, activated_at, created_at) VALUES (?, ?, 'P', 'pix@example.com', 'active', ?, ?, ?)", [randomUUID(), promotor.id, iso(-90), iso(-90), iso(-90)]);
    const link = randomUUID();
    await run(db, "INSERT INTO invite_links (id, inviter_user_id, invite_token, status, created_at, updated_at) VALUES (?, ?, ?, 'created', ?, ?)", [link, promotor.id, `t-${link}`, iso(-90), iso(-90)]);
    await run(db, "INSERT INTO invite_link_entries (id, invite_link_id, invitee_user_id, created_at) VALUES (?, ?, ?, ?)", [randomUUID(), link, a.id, iso(-90)]);
    await pagou(a.id, 'MENSAL', iso(32)); // mensal no mesmo mês
    await pagou(a.id, 'ANUAL_PREMIUM', iso(397));
    await pagou(a.id, 'ANUAL_PREMIUM', iso(397)); // outra sincronização
    const comissoes = async () => (await queryAll(db, 'SELECT commission_amount AS v, status, event_type AS e, period FROM promoter_commissions WHERE subscriber_user_id = ? ORDER BY period', [a.id])) as any[];
    let c = await comissoes();
    expect(c.map((x) => [Number(x.v), x.status, x.e])).toEqual([[198, 'approved', 'access_synced'], [1198, 'pending', 'plano_anual']]);
    expect(c[1].period > c[0].period).toBe(true);
    await liberarComissoesDoAnual(db, Date.now() + 6 * DIA);
    expect((await comissoes())[1].status).toBe('pending');
    await liberarComissoesDoAnual(db, Date.now() + 8 * DIA);
    expect((await comissoes())[1].status).toBe('approved');
  });
});
