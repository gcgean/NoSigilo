import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { initDb, queryAll, run, type DbHandle } from './db.js';
import { contarChegadas, horaDoConvite, recebeConvite, runVoltaNoMesmoDia, visitaCurta } from './voltaNoMesmoDia.js';
import { alcanceDaFoto, escolherMovimento } from './movimentoDaRegiao.js';
import { montarVoltaNoMesmoDiaEmail } from './email.js';

const NOITE = Date.parse('2026-12-28T22:00:00.000Z'); // 19h em Brasília
const ha = (horas: number, min = 0) => new Date(NOITE - horas * 3_600_000 + min * 60_000).toISOString();

describe('convite de volta no mesmo dia: regras', () => {
  it('só das 18h30 às 20h30, e só quem ficou menos de 10 minutos', () => {
    expect(horaDoConvite(Date.parse('2026-12-28T21:29:00Z'))).toBe(false);
    expect(horaDoConvite(Date.parse('2026-12-28T21:30:00Z'))).toBe(true);
    expect(horaDoConvite(Date.parse('2026-12-28T23:30:00Z'))).toBe(false);
    expect(visitaCurta(ha(5), ha(5, 9))).toBe(true);
    expect(visitaCurta(ha(5), ha(5, 11))).toBe(false);
  });
  it('divide perto da metade, sempre no mesmo grupo', () => {
    const sim = Array.from({ length: 1000 }, (_, i) => recebeConvite(`conta-${i}`)).filter(Boolean).length;
    expect(sim).toBeGreaterThan(430); expect(sim).toBeLessThan(570);
    expect(recebeConvite('conta-7')).toBe(recebeConvite('conta-7'));
  });
  it('conta quem está perto; sem ninguém perto, o estado', () => {
    expect(contarChegadas([{ gender: 'Casal (Ele/Ela)', grupo: 0 }, { gender: 'Mulher', grupo: 1 }, { gender: 'Mulher', grupo: 2 }])).toEqual({ casais: 1, mulheres: 1, outros: 0, onde: 'perto' });
    expect(contarChegadas([{ gender: 'Mulher', grupo: 2 }])).toEqual({ casais: 0, mulheres: 1, outros: 0, onde: 'estado' });
    expect(contarChegadas([]).onde).toBeNull();
  });
  it('e-mail: singular certo, sem preço e sem falar de acesso grátis', () => {
    const base = { nome: 'Leo', casais: 12, mulheres: 3, outros: 0, onde: 'perto' as const, cidade: 'Natal', visitas: 1, curtidas: 0, semFoto: true, entrar: 'https://nosigilo.net/entrar#t=x' };
    const m = montarVoltaNoMesmoDiaEmail(base);
    expect(m.assunto).toBe('Leo, 12 casais e 3 mulheres chegaram perto de você');
    expect(m.html).toContain('em Natal e região'); expect(m.html).toContain('pessoa visitou');
    expect(m.html).not.toMatch(/R\$|gr[aá]tis|premium|assin/i);
    expect(montarVoltaNoMesmoDiaEmail({ ...base, casais: 1, mulheres: 0, onde: 'estado' }).assunto).toBe('Leo, 1 casal chegou no seu estado');
    expect(montarVoltaNoMesmoDiaEmail({ ...base, casais: 0, mulheres: 0, onde: null }).assunto).toBe('Leo, 1 pessoa visitou seu perfil');
  });
});

describe('números da região', () => {
  it('estado com pouca gente mostra o Brasil; Portugal não entra; poucas mulheres não aparecem', () => {
    const l = [{ uf: 'CE', gender: 'Casal (Ele/Ela)', c: 150 }, { uf: 'CE', gender: 'Mulher', c: 29 }, { uf: 'MA', gender: 'Casal (Ele/Ela)', c: 26 }, { uf: 'MA', gender: 'Mulher', c: 2 }, { uf: 'AC', gender: 'Casal (Ele/Ela)', c: 6 }, { uf: 'PT', gender: 'Casal (Ele/Ela)', c: 900 }];
    expect(escolherMovimento(l, 'CE')).toEqual({ casais: 150, mulheres: 29, lugar: 'do Ceará' });
    expect(escolherMovimento(l, 'MA')).toEqual({ casais: 26, mulheres: 0, lugar: 'do Maranhão' });
    expect(escolherMovimento(l, 'AC')).toEqual({ casais: 182, mulheres: 31, lugar: 'do Brasil' });
    expect(escolherMovimento(l, '')?.lugar).toBe('do Brasil');
    expect(escolherMovimento([], 'CE')).toBeNull();
  });
});

describe('com o banco', () => {
  let db: DbHandle; let arquivo: string;
  const criar = async (id: string, p: { gender?: string; criado?: string; visto?: string; premium?: number; uf?: string; foto?: boolean; procura?: string[]; notify?: number } = {}) => {
    const criado = p.criado ?? ha(6);
    await run(db, `INSERT INTO users (id, email, password_hash, name, gender, city, state, lat, lon, is_verified, is_premium, is_admin, created_at, trial_started_at, trial_ends_at, invite_status, looking_for_json, last_seen_at, notify_email)
      VALUES (?, ?, 'x', ?, ?, 'Natal', ?, -5.79, -35.2, 1, ?, 0, ?, ?, ?, 'approved', ?, ?, ?)`,
      [id, `${id}@example.com`, id, p.gender ?? 'Homem', p.uf ?? 'RN', p.premium ?? 0, criado, criado, criado, JSON.stringify(p.procura ?? []), p.visto ?? ha(6, 4), p.notify ?? 1]);
    if (p.foto) await run(db, "INSERT INTO media (id, user_id, filename, original_name, mime_type, size, is_private, is_main, created_at) VALUES (?, ?, 'a.jpg', 'a.jpg', 'image/jpeg', 1, 0, 1, ?)", [`m-${id}`, id, criado]);
  };
  beforeAll(async () => {
    arquivo = path.join(process.cwd(), 'data', `test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
    db = await initDb({ databaseFile: arquivo, migrationsDir: path.join(process.cwd(), 'migrations'), pgMigrationsDir: path.join(process.cwd(), 'pg-migrations') });
  }, 90_000);
  afterAll(async () => { try { await db.close(); } catch { /* já fechou */ } if (existsSync(arquivo)) unlinkSync(arquivo); });

  it('manda uma vez, só para homem que saiu logo, com novidade real; a outra metade fica anotada', async () => {
    const emails: any[] = []; const pushes: string[] = [];
    const rodar = (modo: string | null, agora = NOITE) => runVoltaNoMesmoDia(db, { modo, agora, email: async (p) => { emails.push(p); return true; }, push: async (id) => { pushes.push(id); } });
    await criar('curto');
    // Visita de perfil de vitrine não é novidade.
    await criar('vitrine', { gender: 'Mulher', criado: ha(500), visto: ha(500) });
    await run(db, "UPDATE users SET is_showcase = 1 WHERE id = 'vitrine'", []);
    await run(db, "INSERT INTO profile_visits (id, visitor_user_id, visited_user_id, created_at) VALUES ('pv1', 'vitrine', 'curto', ?)", [ha(6)]);
    expect(await rodar('todos')).toEqual({ enviados: 0, comparacao: 0 }); // nada aconteceu: não inventa
    await criar('casal', { gender: 'Casal (Ele/Ela)', foto: true, criado: ha(30), visto: ha(1), procura: ['Homem'] });
    await criar('ficou', { visto: ha(5) });
    await criar('assinante', { premium: 1 });
    await criar('portugues', { uf: 'PT' });
    await criar('semaviso', { notify: 0 });
    await criar('agora', { criado: ha(1), visto: ha(1) });
    await criar('antigo', { criado: ha(40), visto: ha(40) });
    await criar('mulher', { gender: 'Mulher' });
    expect(await rodar(null)).toEqual({ enviados: 0, comparacao: 0 }); // desligado
    expect(await rodar('todos', NOITE + 5 * 3_600_000)).toEqual({ enviados: 0, comparacao: 0 }); // fora da hora
    expect(await rodar('todos')).toEqual({ enviados: 1, comparacao: 0 });
    expect(emails).toMatchObject([{ userId: 'curto', casais: 1, onde: 'perto', cidade: 'Natal', semFoto: true, visitas: 0, curtidas: 0 }]);
    expect(pushes).toEqual(['curto']);
    expect(await rodar('todos')).toEqual({ enviados: 0, comparacao: 0 });

    for (let i = 0; i < 12; i += 1) await criar(`teste${i}`);
    const r = await rodar('1');
    expect(r.enviados + r.comparacao).toBe(12); expect(r.comparacao).toBeGreaterThan(0);
    const anotados = (await queryAll(db, "SELECT user_id FROM funil_assinatura WHERE evento = 'volta_dia_comparacao'", [])) as any[];
    expect(anotados.every((x) => !recebeConvite(String(x.user_id)))).toBe(true);
    expect(await rodar('1')).toEqual({ enviados: 0, comparacao: 0 });
  }, 60_000);

  it('alcance da foto: só quem declarou que curte; com menos de 5 não mostra', async () => {
    const eu = { id: 'curto', gender: 'Homem', city: 'Natal', state: 'RN', lat: -5.79, lon: -35.2, lookingFor: [] as string[] };
    const ver = () => alcanceDaFoto(db, eu, () => 3, (procura, g) => procura.length === 0 || procura.includes(g), NOITE);
    expect(await ver()).toBeNull();
    for (let i = 0; i < 4; i += 1) await criar(`m${i}`, { gender: 'Mulher', visto: ha(20), procura: ['Homem'] });
    await criar('semopcao', { gender: 'Mulher', visto: ha(20) });
    expect(await ver()).toEqual({ casais: 1, mulheres: 4, homens: 0, outros: 0, onde: 'de Natal e região' });
  });
});
