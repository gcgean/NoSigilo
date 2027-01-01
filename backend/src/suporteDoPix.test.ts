import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { initDb, queryAll, queryOne, run } from './db.js';
import { encerrarCobrancaPaga, situacaoDoPix, soCobrancaDoPix, textoDoPixHoje } from './suporteDoPix.js';

const so = (...t: string[]) => soCobrancaDoPix(t.map((message) => ({ message })));

it('reconhece quem só cobra o Pix', () => {
  expect(so('Recebo hj?', 'Comissao de pomotor', 'Nada ainda dá comissão', 'Ta certo pode pagar', 'Pode me paga agora ?', 'Tenta por favor', 'Obrigada', 'Aguardo', 'Oiii', 'Sem rerorno', 'Oi', 'Não vão me paga ????')).toBe(true);
  expect(so('Quero falar com um atendente.', 'Ate agora o pagamento não caiu na conta')).toBe(true);
  expect(so('Fiz mais de 11 reais até dia 31. Agora hoje é 01 e nao caiu')).toBe(true);
  expect(so('não caiu no meu banco ainda')).toBe(true);
});

it('na dúvida, não é só cobrança', () => {
  for (const t of ['Oi', 'Obrigada', '???', 'Perfil fake, são golpistas', 'Paguei e não liberou o premium', 'Fiz o pix e nada', 'Meu pix veio com valor errado', 'Quero trocar a chave pix', 'Faltou uma comissão', 'Meu perfil sumiu', 'quero cancelar a assinatura']) {
    expect(so(t), t).toBe(false);
  }
  expect(so('Meu pix não caiu', 'E denuncio esse perfil fake')).toBe(false);
  expect(soCobrancaDoPix([{ message: 'meu pix não caiu' }, { message: '', image_url: '/uploads/a.jpg' }])).toBe(false);
  expect(soCobrancaDoPix([])).toBe(false);
});

let db: any; let arquivo = '';
beforeAll(async () => {
  arquivo = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
  db = await initDb({ databaseFile: arquivo, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
  const a = '2026-11-01T00:00:00.000Z';
  await run(db, "INSERT INTO users (id, email, password_hash, name, created_at) VALUES ('p1', 'p1@example.com', 'x', 'Promo', ?)", [a]);
  await run(db, "INSERT INTO promoters (id, user_id, full_name, pix_key, status, accepted_terms_at, activated_at, created_at) VALUES ('pr1', 'p1', 'Promo', '85987651234', 'active', ?, ?, ?)", [a, a, a]);
});
afterAll(async () => { try { await db.close(); } catch { /* ok */ } if (existsSync(arquivo)) unlinkSync(arquivo); });
beforeEach(async () => { for (const t of ['promoter_commissions', 'promoter_support_messages']) await run(db, `DELETE FROM ${t}`, []); await run(db, "DELETE FROM system_settings WHERE key = 'support_handoff:p1'", []); });

const comissao = (id: string, cents: number, em: string) => run(db,
  "INSERT INTO promoter_commissions (id, promoter_user_id, subscriber_user_id, subscription_amount, commission_amount, status, period, event_type, created_at) VALUES (?, 'p1', ?, 990, ?, 'approved', ?, 'x', ?)", [id, id, cents, id, em]);
const fala = (id: string, quem: 'promoter' | 'admin', de: string, texto: string, em: string) => run(db,
  'INSERT INTO promoter_support_messages (id, promoter_user_id, sender_type, sender_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)', [id, 'p1', quem, de, texto, em]);
const chamado = (em: string) => run(db, "INSERT INTO system_settings (key, value, updated_at) VALUES ('support_handoff:p1', ?, ?)", [em, em]);
const aberto = async () => !!((await queryOne(db, "SELECT value FROM system_settings WHERE key = 'support_handoff:p1'", [])) as any)?.value;

it('prazo do Pix: dia 01 até as 20h de Brasília', async () => {
  await comissao('c1', 5700, '2026-12-20T12:00:00.000Z');
  const em = async (iso: string) => (await situacaoDoPix(db, 'p1', new Date(iso)))!.situacao;
  expect(await em('2027-01-01T03:10:00Z')).toBe('sai_hoje'); // 0h10 do dia 01
  expect(await em('2027-01-01T22:59:00Z')).toBe('sai_hoje'); // 19h59
  expect(await em('2027-01-01T23:00:00Z')).toBe('atrasado'); // 20h
  expect(await em('2027-01-03T12:00:00Z')).toBe('atrasado');
  expect(await em('2026-12-31T12:00:00Z')).toBe('proximo_mes');
  const hoje = (await situacaoDoPix(db, 'p1', new Date('2027-01-01T12:00:00Z')))!;
  expect(textoDoPixHoje(hoje, false)).toBe('Oi! Seu Pix de R$ 57,00 está aprovado e sai hoje, até as 20h, na chave terminada em 1234. Assim que for enviado, o aviso aparece aqui no chat.');
  expect(textoDoPixHoje(hoje, true)).toContain('Ainda está no prazo');
  // Já recebeu e vendeu de novo no próprio dia 01: fica para o mês seguinte.
  await run(db, 'DELETE FROM promoter_commissions', []);
  await comissao('c3', 1200, '2027-01-01T13:00:00.000Z');
  expect(await em('2027-01-01T18:00:00Z')).toBe('proximo_mes');
  await run(db, 'DELETE FROM promoter_commissions', []);
  await comissao('c2', 500, '2026-12-20T12:00:00.000Z');
  expect(await em('2027-01-01T12:00:00Z')).toBe('abaixo_do_minimo');
  expect((await situacaoDoPix(db, 'ninguem'))).toBeNull();
  const dez = (await situacaoDoPix(db, 'p1', new Date('2026-12-15T12:00:00Z')))!;
  expect(dez.explicacao).toContain('até as 20h');
});

it('pagou: encerra a cobrança, mas nunca uma denúncia', async () => {
  await fala('m1', 'promoter', 'p1', 'Recebo hj?', '2027-01-01T03:15:00.000Z');
  await fala('m2', 'admin', 'ia', 'Sai hoje', '2027-01-01T03:16:00.000Z');
  await fala('m3', 'promoter', 'p1', 'Não vão me paga ????', '2027-01-01T16:47:00.000Z');
  await chamado('2027-01-01T16:07:00.000Z');
  expect(await encerrarCobrancaPaga(db, 'p1')).toBe(true);
  expect(await aberto()).toBe(false);
  expect(await queryAll(db, "SELECT id FROM promoter_support_messages WHERE sender_type = 'promoter' AND read_at IS NULL")).toHaveLength(0);

  // Denúncia já lida pelo admin, mas sem resposta: continua aberta.
  await run(db, "DELETE FROM system_settings WHERE key = 'support_handoff:p1'", []);
  await fala('m4', 'promoter', 'p1', 'Perfil fake, são golpistas', '2027-01-02T12:00:00.000Z');
  await run(db, "UPDATE promoter_support_messages SET read_at = 'x' WHERE id = 'm4'", []);
  await fala('m5', 'promoter', 'p1', 'e meu pix?', '2027-01-02T12:01:00.000Z');
  await chamado('2027-01-02T12:00:30.000Z');
  expect(await encerrarCobrancaPaga(db, 'p1')).toBe(false);
  expect(await aberto()).toBe(true);

  // A equipe respondeu outra coisa no meio e o chamado ficou aberto: não mexe.
  await fala('m6', 'admin', 'adm', 'Obrigado pela ideia', '2027-01-02T13:00:00.000Z');
  await fala('m7', 'promoter', 'p1', 'e o pix?', '2027-01-02T14:00:00.000Z');
  expect(await encerrarCobrancaPaga(db, 'p1')).toBe(false);
});
