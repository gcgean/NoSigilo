import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDb, run, type DbHandle } from './db.js';
import { avisarVerificacoesParadas, textoVerificacoesParadas } from './avisoVerificacoesParadas.js';

const AS_10H = Date.parse('2026-12-31T13:05:00.000Z'); // 10h05 em Brasília
const haHoras = (h: number) => new Date(AS_10H - h * 3_600_000).toISOString();

describe('aviso de verificações paradas', () => {
  let db: DbHandle;
  let pasta: string;
  let ultimoDia: string | null = null;
  let enviados: string[] = [];

  const rodar = (agora = AS_10H) => avisarVerificacoesParadas({
    db, agora,
    lerUltimoDia: async () => ultimoDia,
    gravarUltimoDia: async (dia) => { ultimoDia = dia; },
    enviar: async (t) => { enviados.push(t); },
  });
  const pedido = async (horas: number | null, status = 'em_analise') => {
    const id = randomUUID();
    await run(db, "INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, 'x', 'Teste', ?)", [id, `${id}@example.com`, haHoras(500)]);
    await run(db, 'INSERT INTO verificacoes_perfil (id, user_id, codigo, status, created_at, enviado_em) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), id, '1234', status, haHoras(400), horas === null ? null : haHoras(horas)]);
  };

  beforeAll(async () => {
    pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'verif-paradas-'));
    db = await initDb({ databaseFile: path.join(pasta, 't.sqlite'), migrationsDir: path.join(process.cwd(), 'migrations') } as any);
  });
  afterAll(() => { try { fs.rmSync(pasta, { recursive: true, force: true }); } catch { /* arquivo ainda aberto no Windows */ } });
  beforeEach(async () => {
    await run(db, 'DELETE FROM verificacoes_perfil');
    ultimoDia = null;
    enviados = [];
  });

  it('avisa uma vez no dia, só com o que está parado na fila', async () => {
    await pedido(75);
    await pedido(30);
    await pedido(3);
    await pedido(200, 'aprovada');
    await pedido(null, 'aguardando_foto');
    expect(await rodar()).toBe(true);
    expect(enviados).toEqual([
      '⏳ <b>2 pedidos de verificação esperando há mais de 24 horas</b>\n\nO mais antigo está na fila há 3 dias. Há mais 1 recente.\n\nAnalise em Admin › Usuários.',
    ]);
    expect(await rodar(AS_10H + 5 * 60_000)).toBe(false);
    expect(enviados).toHaveLength(1);
    expect(await rodar(AS_10H + 24 * 3_600_000)).toBe(true);
  });

  it('não manda nada com a fila vazia ou só com pedidos recentes', async () => {
    expect(await rodar()).toBe(false);
    ultimoDia = null;
    await pedido(23);
    expect(await rodar()).toBe(false);
    expect(enviados).toEqual([]);
  });

  it('fora das 10h de Brasília espera', async () => {
    await pedido(75);
    expect(await rodar(AS_10H - 3_600_000)).toBe(false);
    expect(await rodar(AS_10H + 3_600_000)).toBe(false);
    expect(ultimoDia).toBeNull();
  });

  it('texto de um pedido só', () => {
    expect(textoVerificacoesParadas({ parados: 1, naFila: 1, maisAntigoHoras: 36.7 })).toBe(
      '⏳ <b>1 pedido de verificação esperando há mais de 24 horas</b>\n\nEstá na fila há 36 horas.\n\nAnalise em Admin › Usuários.');
    expect(textoVerificacoesParadas({ parados: 0, naFila: 4, maisAntigoHoras: 5 })).toBeNull();
  });
});
