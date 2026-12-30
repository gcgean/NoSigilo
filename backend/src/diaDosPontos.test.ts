import { describe, expect, it } from 'vitest';
import { diaDosPontos, inicioDoLimite } from './diaDosPontos.js';

const em = (iso: string) => Date.parse(iso);

describe('dia dos pontos', () => {
  it('no Brasil vira à meia-noite de Brasília, não às 21h', () => {
    expect(diaDosPontos('MG', em('2026-12-27T00:46:00Z'))).toEqual({ dia: '2026-12-26', desde: '2026-12-26T03:00:00.000Z' });
    expect(diaDosPontos('MG', em('2026-12-27T02:59:59Z')).dia).toBe('2026-12-26');
    expect(diaDosPontos('MG', em('2026-12-27T03:00:00Z'))).toEqual({ dia: '2026-12-27', desde: '2026-12-27T03:00:00.000Z' });
    expect(diaDosPontos(null, em('2026-12-27T03:00:00Z')).dia).toBe('2026-12-27');
  });
  it('em Portugal segue Lisboa, com horário de verão', () => {
    expect(diaDosPontos('PT', em('2026-12-27T00:10:00Z'))).toEqual({ dia: '2026-12-27', desde: '2026-12-27T00:00:00.000Z' });
    expect(diaDosPontos('PT', em('2026-07-10T23:30:00Z'))).toEqual({ dia: '2026-07-11', desde: '2026-07-10T23:00:00.000Z' });
  });
  it("o limite d'A Casa não vira no meio da noite", () => {
    const antes = inicioDoLimite('casa_quiz', 'MG', em('2026-12-27T02:50:00Z'));
    expect(inicioDoLimite('casa_quiz', 'MG', em('2026-12-27T03:10:00Z'))).toBe(antes);
    expect(inicioDoLimite('like', 'MG', em('2026-12-27T03:10:00Z'))).toBe('2026-12-27T03:00:00.000Z');
  });
});
