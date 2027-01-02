import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { combinar, encontroParaTela, fimDeSemana, instante, planosLiberados, type Plano } from './planosFds.js';

const BR = 'America/Sao_Paulo';
import { ordenarParaResponder } from './planosFds.js';

describe('ordem de quem falta responder', () => {
  const lista = Array.from({ length: 30 }, (_, i) => `p${i}`); const id = (x: string) => x;
  it('quem topou entra nos 5 primeiros; ninguém some nem repete', () => {
    const r = ordenarParaResponder(lista, id, new Set(['p25', 'p28']), 's:eu');
    expect(r.slice(0, 5)).toEqual(expect.arrayContaining(['p0', 'p25', 'p28']));
    expect([...r].sort()).toEqual([...lista].sort());
    expect(ordenarParaResponder(lista, id, new Set(['p25', 'p28']), 's:eu')).toEqual(r);
  });
  it('a ordem não entrega quem topou: no máximo 3, misturados, e a mistura existe mesmo sem ninguém', () => {
    const muitos = ordenarParaResponder(lista, id, new Set(lista.slice(10)), 's:eu').slice(0, 5);
    expect(muitos).toContain('p0');
    const posicoes = new Set(Array.from({ length: 40 }, (_, n) => ordenarParaResponder(lista, id, new Set(['p25']), `s:${n}`).indexOf('p25')));
    expect(posicoes.size).toBe(5);
    expect(ordenarParaResponder(lista, id, new Set(), 's:eu').slice(0, 5)).not.toEqual(lista.slice(0, 5));
    expect(ordenarParaResponder(lista.slice(0, 4), id, new Set(['p3']), 's:eu')).toEqual(lista.slice(0, 4));
  });
});

describe('planos do fim de semana', () => {
  it('abre na quinta, fecha no fim do domingo e tira os dias que passaram', () => {
    const em = (s: string, f = BR) => fimDeSemana(new Date(s), f);
    expect(em('2026-12-24T02:59:00Z')).toBeNull(); // quarta 23h59
    expect(em('2026-12-24T03:00:00Z')).toMatchObject({ chave: '2026-12-26', dias: ['sexta', 'sabado', 'domingo'] });
    expect(em('2026-12-26T12:00:00Z')?.dias).toEqual(['sabado', 'domingo']);
    expect(em('2026-12-28T02:59:00Z')).toMatchObject({ chave: '2026-12-26', dias: ['domingo'] });
    expect(em('2026-12-28T03:00:00Z')).toBeNull();
    expect(em('2026-12-24T00:30:00Z', 'Europe/Lisbon')?.chave).toBe('2026-12-26');
  });
  it('só combina com aceite dos dois, dia e vontade em comum; vale a distância de quem vai mais longe', () => {
    const p = (tipo: any, x: Partial<Plano> = {}) => ({ tipo, dias: ['sabado'], comQuem: ['casal'], oQue: ['casa'], raioKm: 50, ...x } as any);
    const dias = ['sexta', 'sabado', 'domingo'] as const;
    expect(combinar(p('casal'), p('casal'), 10, dias)).toEqual({ dias: ['sabado'], oQue: ['casa'] });
    expect(combinar(p('homem'), p('casal'), 10, dias)).toBeNull();
    expect(combinar(p('homem'), p('casal', { comQuem: ['homem'] }), 10, dias)).not.toBeNull();
    expect(combinar(p('casal', { raioKm: 200 }), p('casal'), 60, dias)).not.toBeNull();
    expect(combinar(p('casal'), p('casal', { raioKm: 200 }), 60, dias)).not.toBeNull();
    expect(combinar(p('casal'), p('casal'), 60, dias)).toBeNull();
    expect(combinar(p('casal'), p('casal', { oQue: ['intimo'] }), 10, dias)).toBeNull();
    expect(combinar(p('casal'), p('casal'), 10, ['domingo'])).toBeNull();
    expect(combinar(p('casal'), p('casal'), NaN, dias)).toBeNull();
  });
  it('hora local vira instante certo e data inexistente é recusada', () => {
    expect(new Date(instante('2026-12-26', '21:00', BR)).toISOString()).toBe('2026-12-27T00:00:00.000Z');
    expect(new Date(instante('2026-07-04', '21:00', 'Europe/Lisbon')).toISOString()).toBe('2026-07-04T20:00:00.000Z');
    expect(instante('2026-02-31', '21:00', BR)).toBeNaN();
  });
  it('libera por estado e nasce desligado', () => {
    expect(planosLiberados(null, 'SP')).toBe(false);
    expect(planosLiberados('UF:SP, rj', 'RJ')).toBe(true);
    expect(planosLiberados('UF:SP', '')).toBe(false);
    expect(planosLiberados('todos', null)).toBe(true);
  });
  it('a resposta do outro em "aconteceu?" nunca aparece', () => {
    const r = { id: 'e', message_id: 'm', criado_por: 'a', dia: '2026-12-26', hora: '21:00', lugar: 'bar', inicio_em: '2026-12-27T00:00:00.000Z', status: 'aceito', aconteceu_criador: 0 };
    const sem = encontroParaTela({ ...r, aconteceu_criador: null }, 'b', Date.parse('2026-12-27T15:00:00Z'), BR);
    expect(encontroParaTela(r, 'b', Date.parse('2026-12-27T15:00:00Z'), BR)).toEqual(sem);
  });
});

// 26/12/2026: no Postgres is_delivered é BOOLEAN e o número escrito direto no SQL é recusado
// (o SQLite dos testes aceita). Tem que ir como parâmetro.
it('mensagem nova: nada de 0 ou 1 escrito direto no VALUES', () => {
  const pasta = path.join(process.cwd(), 'src');
  const ruins = readdirSync(pasta).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).flatMap((f) =>
    [...readFileSync(path.join(pasta, f), 'utf8').matchAll(/INSERT INTO messages \([^)]*\)\s*VALUES \(([^)]*)\)/g)]
      .filter((m) => m[1].split(',').some((v) => /^\s*[01]\s*$/.test(v))).map((m) => `${f}: ${m[0]}`));
  expect(ruins).toEqual([]);
});
