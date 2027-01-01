import { describe, expect, it } from 'vitest';
import { lerCpu, usoEntre } from './usoDeCpu.js';

describe('uso de CPU entre duas leituras', () => {
  it('um pico curto não vira a média dos 5 minutos', () => {
    // 300 s livres em 95% do tempo, com meio segundo a 100% no meio.
    expect(usoEntre({ ocioso: 1000, total: 2000 }, { ocioso: 1950, total: 3000 })).toBeCloseTo(5);
  });
  it('fica entre 0 e 100 e aguenta leituras iguais ou contador zerado', () => {
    const a = lerCpu();
    expect(usoEntre(a, a)).toBe(0);
    expect(usoEntre({ ocioso: 900, total: 1000 }, { ocioso: 5, total: 10 })).toBe(0);
    expect(usoEntre({ ocioso: 0, total: 0 }, { ocioso: 0, total: 50 })).toBe(100);
  });
});
