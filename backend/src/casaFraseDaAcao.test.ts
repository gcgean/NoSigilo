import { describe, expect, it } from 'vitest';
import { fraseDaAcao } from './casa.js';

describe('frase da ação na cabine', () => {
  const acao = { texto: 'deu pra', textoTrocado: 'comeu' };
  it('muda de lado com uma mulher, ou de homem para casal', () => {
    expect(fraseDaAcao(acao, 'casal', 'casal')).toBe('deu pra');
    expect(fraseDaAcao(acao, 'mulher', 'homem')).toBe('deu pra');
    expect(fraseDaAcao(acao, 'homem', 'mulher')).toBe('comeu');
    expect(fraseDaAcao(acao, 'homem', 'casal')).toBe('comeu');
    expect(fraseDaAcao({ texto: 'beijou' }, 'homem', 'mulher')).toBe('beijou');
  });
});
