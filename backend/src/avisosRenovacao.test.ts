import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import { initDb, queryAll, queryOne, run } from './db.js';
import { createApp, syncHubAccessForUser } from './app.js';
import type { DbHandle } from './db.js';
import { etapaDoAviso, grupoSemAviso, textoRenovacao } from './avisosRenovacao.js';

describe('avisos de renovação', () => {
  let db: DbHandle;
  let app: ReturnType<typeof createApp>;
  let dbFile: string;
  const DIA = 86_400_000;
  const iso = (ms: number) => new Date(ms).toISOString();
  // Hoje às 15h de Brasília (o bônus de volta usa o relógio de verdade).
  const agora = Math.floor((Date.now() - 3 * 3_600_000) / DIA) * DIA + 18 * 3_600_000;

  beforeAll(async () => {
    dbFile = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
    app = createApp({ db, env: { FRONTEND_ORIGIN: 'http://localhost:3000', JWT_SECRET: 'test-secret', TRIAL_DAYS: 0, RESEND_API_KEY: '', RESEND_FROM_EMAIL: '', APP_NAME: 'NoSigilo Test', BILLING_TEST_EMAILS: '' } });
  }, 90_000);
  afterAll(async () => {
    try { await db.close(); } catch {}
    if (existsSync(dbFile)) unlinkSync(dbFile);
  });

  let n = 0;
  async function pessoa(fimMs: number, extra: { gender?: string; state?: string; cartao?: boolean; trial?: string; controle?: boolean } = {}) {
    // '001' % 5 = 1 recebe; '005' % 5 = 0 é o grupo de comparação.
    const id = `pessoa${++n}-${extra.controle ? '005' : '001'}abc`;
    await run(db,
      `INSERT INTO users (id, email, password_hash, name, is_verified, is_premium, is_admin, created_at, trial_ends_at, invite_status, gender, state, hub_license_end_at, hub_subscription_id)
       VALUES (?, ?, 'x', ?, 1, ?, 0, '2026-01-01T00:00:00.000Z', ?, 'approved', ?, ?, ?, ?)`,
      [id, `${id}@example.com`, `Pessoa${n}`, fimMs > agora ? 1 : 0, extra.trial ?? null, extra.gender ?? 'Homem', extra.state ?? 'CE', iso(fimMs), extra.cartao ? 'sub' : null]);
    return id;
  }
  const avisar = (quando = agora) => (app.get('avisarRenovacoes') as (o: { agora: number }) => Promise<number>)({ agora: quando });
  const tipos = async (id: string) => (await queryAll(db, 'SELECT tipo FROM lembretes_renovacao WHERE user_id = ? ORDER BY tipo', [id]) as any[]).map((l) => l.tipo);
  const recados = async (id: string) => (await queryAll(db, "SELECT m.content FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE (c.user_a_id = ? OR c.user_b_id = ?) AND m.content LIKE '%Lola%'", [id, id]) as any[]).map((m) => String(m.content));

  it('escolhe a etapa pelo dia de Brasília', () => {
    expect(etapaDoAviso(agora + 4 * DIA, agora)).toBeNull();
    expect(etapaDoAviso(agora + 3 * DIA, agora)).toBe('a3');
    expect(etapaDoAviso(agora + 3_600_000, agora)).toBe('a0');
    expect(etapaDoAviso(agora - 3_600_000, agora)).toBeNull(); // venceu hoje mais cedo: avisa amanhã
    expect(etapaDoAviso(agora - DIA, agora)).toBe('p1');
    expect(etapaDoAviso(agora - 3 * DIA, agora)).toBeNull();
    expect(etapaDoAviso(agora - 5 * DIA, agora)).toBe('p5');
    expect(etapaDoAviso(agora - 8 * DIA, agora)).toBeNull();
  });

  it('sem novidade a frase não aparece; singular e plural certos', () => {
    const d = { nome: 'Ana Lima', fimMs: Date.UTC(2026, 11, 25, 2), preco: '9,90', link: 'L', tokensRenovar: 30, tokensVolta: 50, visitas: 0, curtidas: 0 };
    expect(textoRenovacao('p1', d).chat).toBe('💋 Lola: Ana, seu Premium venceu ontem, mas seu perfil continua aqui. Volte por R$ 9,90 no Pix: L');
    expect(textoRenovacao('p1', { ...d, visitas: 1, curtidas: 2 }).chat).toContain('você teve 1 visita e 2 curtidas 👀');
    expect(textoRenovacao('a3', d).chat).toContain('vai até 24/12'); // 23h de Brasília do dia 24
    expect(textoRenovacao('p5', { ...d, nome: '' }).chat).toContain('Lola: Separei um presente');
  });

  it('separa perto de 1 em cada 5 para comparar', () => {
    let fora = 0;
    for (let i = 0; i < 4096; i++) if (grupoSemAviso(`x-${i.toString(16).padStart(3, '0')}abc`)) fora++;
    expect(fora / 4096).toBeCloseTo(0.2, 2);
  });

  it('desligado não manda; ligado manda uma vez, só para quem renova no Pix', async () => {
    const antes = await pessoa(agora + 2 * DIA);
    const hoje = await pessoa(agora + 3_600_000);
    const ontem = await pessoa(agora - DIA);
    const cinco = await pessoa(agora - 5 * DIA);
    const fora = [
      await pessoa(agora - DIA, { gender: 'Mulher' }),
      await pessoa(agora - DIA, { state: 'PT' }),
      await pessoa(agora + 2 * DIA, { cartao: true }),
      await pessoa(agora - DIA, { trial: '2099-01-01T00:00:00.000Z' }),
      await pessoa(agora - DIA, { trial: iso(agora + 5 * DIA) }),
      await pessoa(agora - DIA, { controle: true }),
    ];
    expect(await avisar()).toBe(0);
    await run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('avisos_renovacao_ativo', '1', ?)", [iso(agora)]);
    expect(await avisar(agora - 12 * 3_600_000)).toBe(0); // 3h da manhã

    expect(await avisar()).toBe(4);
    expect(await avisar()).toBe(0);
    expect(await tipos(antes)).toEqual(['a3']);
    expect(await tipos(hoje)).toEqual(['a0']);
    expect(await tipos(ontem)).toEqual(['p1']);
    expect(await tipos(cinco)).toEqual(['p5']);
    for (const id of fora) expect(await tipos(id)).toEqual([]);
    expect(await recados(antes)).toHaveLength(1);
    expect(await recados(hoje)).toHaveLength(0); // no dia é só sino e o cartão no app
    expect((await recados(cinco))[0]).toContain('+50 tokens');
    expect(await queryAll(db, "SELECT id FROM notifications WHERE type = 'assinatura.renovacao'")).toHaveLength(4);
  });

  it('quem volta pelo aviso dos 5 dias ganha os 50 tokens; passado o prazo, não', async () => {
    const pagar = async (id: string) => {
      await syncHubAccessForUser(db, id, { customerId: 'c', productId: 'p', accessStatus: 'licensed', licenseEndAt: iso(Date.now() + 30 * DIA) } as any);
      return (await queryOne(db, "SELECT points FROM token_transactions WHERE user_id = ? AND action_type = 'volta_renovou'", [id]) as any)?.points ?? 0;
    };
    const noPrazo = await pessoa(agora - 5 * DIA);
    const tarde = await pessoa(agora - 5 * DIA);
    await avisar();
    await run(db, 'UPDATE lembretes_renovacao SET enviado_em = ? WHERE user_id = ?', [iso(Date.now() - 10 * DIA), tarde]);
    expect(await pagar(noPrazo)).toBe(50);
    expect(await pagar(tarde)).toBe(0);
  });
});
