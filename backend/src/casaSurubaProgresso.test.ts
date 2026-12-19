import { describe, it, expect } from 'vitest';
import { textoDaSuruba } from './casa.js';

// 19/12/2026: em 18/12 a Suruba barrou 112 solteiros e nenhum entrou depois.
describe('A Casa: recusa da Suruba mostra quanto falta', () => {
  it('mostra pontos, curtidas e o que falta', () => {
    const t = textoDaSuruba(3, 1, null);
    expect(t.titulo).toBe('🔒 Suruba: você tem 3 de 10 pontos e 1 de 2 curtidas de casais/mulheres');
    expect(t.dica).toContain('Faltam 7 pontos ou 1 curtida.');
    expect(t.dica).toContain('Quero brincar');
  });

  it('avisa da brincadeira que está rolando agora', () => {
    const t = textoDaSuruba(0, 0, 'Agora mesmo tem um ⚡ Relâmpago no Salão Principal: cumpre e já ganha pontos!');
    expect(t.dica.startsWith('Agora mesmo tem um ⚡ Relâmpago')).toBe(true);
    expect(t.dica).toContain('Faltam 10 pontos ou 2 curtidas.');
  });
});
