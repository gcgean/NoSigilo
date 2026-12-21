import { describe, expect, it } from 'vitest';
import { diaDaConversa } from './diaDaConversa';

const em = (ano: number, mes: number, dia: number, h = 12) => new Date(ano, mes - 1, dia, h).toISOString();

describe('dia entre as mensagens do chat', () => {
  const agora = new Date(2026, 11, 20, 0, 30);
  it('hoje e ontem mudam à meia-noite, não a cada 24h', () => {
    expect(diaDaConversa(em(2026, 12, 20, 0), agora)).toBe('Hoje');
    expect(diaDaConversa(em(2026, 12, 19, 23), agora)).toBe('Ontem');
  });
  it('na semana mostra o dia; antes disso, a data', () => {
    expect(diaDaConversa(em(2026, 12, 16), agora)).toBe('quarta-feira');
    expect(diaDaConversa(em(2026, 12, 13), agora)).toBe('13/12');
    expect(diaDaConversa(em(2025, 12, 31), agora)).toBe('31/12/2025');
    expect(diaDaConversa('x', agora)).toBe('');
  });
});
