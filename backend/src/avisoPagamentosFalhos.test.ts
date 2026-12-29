import { describe, expect, it } from 'vitest';
import { textoDosPagamentosFalhos, type FalhaDePagamento } from './avisoPagamentosFalhos.js';

const falha = (p: Partial<FalhaDePagamento> = {}): FalhaDePagamento => ({
  tipo: 'pix_nao_pago', em: '2026-12-29T20:23:11.000Z', valorCents: 990, chave: 'a', quem: 'Ana (ana@example.com)', ...p,
});
const texto = (f: FalhaDePagamento[]) => (textoDosPagamentosFalhos(f) ?? '').replace(/\u00a0/g, ' ');

describe('aviso de pagamentos não aprovados', () => {
  it('dois Pix da mesma pessoa viram uma entrada só', () => {
    expect(texto([falha(), falha({ em: '2026-12-29T20:23:26.000Z' })])).toBe(
      '❌ <b>Pagamentos não aprovados (1 pessoa)</b>\n\n⏳ Pix gerado e não pago (2 h) · 2 vezes · 17:23 · R$ 9,90\n   Ana (ana@example.com)');
  });

  it('mostra tudo o que a pessoa tentou, com horários e valores', () => {
    const t = texto([falha({ em: '2026-12-29T20:40:00.000Z', valorCents: 2990 }), falha({ tipo: 'cartao_recusado' })]);
    expect(t).toContain('💳 Cartão recusado + ⏳ Pix gerado e não pago (2 h) · 17:23 a 17:40 · R$ 9,90 ou R$ 29,90');
  });

  it('pessoas diferentes, ou sem identificação, nunca se juntam', () => {
    const t = texto([falha(), falha({ chave: 'b', quem: 'Bia' }), falha({ chave: '', quem: 'cliente sem e-mail' }), falha({ chave: '', quem: 'cliente sem e-mail' })]);
    expect(t).toContain('(4 pessoas)');
    expect(t.match(/cliente sem e-mail/g)).toHaveLength(2);
  });

  it('sem falhas não manda nada, e a lista longa é cortada por pessoa', () => {
    expect(textoDosPagamentosFalhos([])).toBeNull();
    const t = texto(Array.from({ length: 30 }, (_, i) => falha({ chave: `p${i}`, quem: `Pessoa ${i}` })));
    expect(t).toContain('(30 pessoas)');
    expect(t).toContain('… e mais 5');
  });
});
