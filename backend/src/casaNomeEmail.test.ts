import { describe, it, expect } from 'vitest';
import { nomeNaCasa } from './casa.js';

// 28/11/2026: a Lola anunciou o sorteio com o e-mail inteiro de quem cadastrou o e-mail como nome.
describe('nomeNaCasa', () => {
  it('mostra só a parte antes do @ quando o nome é e-mail', () => {
    expect(nomeNaCasa('fulano2939@gmail.com')).toBe('fulano2939');
    expect(nomeNaCasa('Casal fulano@hotmail.com.br')).toBe('Casal fulano');
  });
  it('não mexe em nome normal nem em @ de apelido', () => {
    expect(nomeNaCasa('Casal Quente')).toBe('Casal Quente');
    expect(nomeNaCasa('@casalquente')).toBe('@casalquente');
    expect(nomeNaCasa('')).toBe('Alguém');
  });
});
