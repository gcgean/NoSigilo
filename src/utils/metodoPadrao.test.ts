import { describe, it, expect } from 'vitest';
import { grupoPixPadrao, metodoPadrao } from './metodoPadrao';

describe('teste do Pix já escolhido (12/12/2026)', () => {
  it('divide pelo penúltimo caractere do id e deixa Portugal no cartão', () => {
    expect(grupoPixPadrao('abc-...-0a')).toBe('pix');
    expect(grupoPixPadrao('abc-...-1a')).toBe('cartao');
    expect(metodoPadrao({ id: 'x-2f' })).toBe('PIX');
    expect(metodoPadrao({ id: 'x-3f' })).toBe('CREDIT_CARD');
    expect(metodoPadrao({ id: 'x-2f', dePortugal: true })).toBe('CREDIT_CARD');
    expect(metodoPadrao(null)).toBe('CREDIT_CARD');
  });
  it('não depende do último caractere (o do teste dos vídeos)', () => {
    expect(grupoPixPadrao('x-40')).toBe(grupoPixPadrao('x-41'));
  });
});
