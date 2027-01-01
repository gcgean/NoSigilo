import { describe, expect, it } from 'vitest';
import { cnpjValido, cpfValido, crc16, lerChavePix, montarCodigoPix } from './pixParaPagar';

// Números de teste (gerados pela conta do dígito, não são de ninguém conhecido).
describe('lerChavePix', () => {
  it('reconhece cada tipo e devolve no formato do banco', () => {
    expect(lerChavePix(' Fulano@Hotmail.com ')).toEqual({ tipo: 'email', chave: 'fulano@hotmail.com' });
    expect(lerChavePix('529.982.247-25')).toEqual({ tipo: 'cpf', chave: '52998224725' });
    expect(lerChavePix('52998224725')).toEqual({ tipo: 'cpf', chave: '52998224725' }); // DDD 52 não existe
    expect(lerChavePix('11.222.333/0001-81')).toEqual({ tipo: 'cnpj', chave: '11222333000181' });
    expect(lerChavePix('(85) 98765-4321')).toEqual({ tipo: 'celular', chave: '+5585987654321' });
    expect(lerChavePix('+55 85 98765-4321')).toEqual({ tipo: 'celular', chave: '+5585987654321' });
    expect(lerChavePix('5585987654321')).toEqual({ tipo: 'celular', chave: '+5585987654321' });
    expect(lerChavePix('123E4567E89B12D3A456426655440000')).toEqual({ tipo: 'aleatoria', chave: '123e4567-e89b-12d3-a456-426655440000' });
  });

  it('11 números que servem para CPF e celular: avisa, e o WhatsApp desempata', () => {
    let duplo = '';
    for (let n = 0; !duplo; n += 1) { const d = `119${String(n).padStart(8, '0')}`; if (cpfValido(d)) duplo = d; }
    expect(lerChavePix(duplo)).toMatchObject({ tipo: 'cpf', alternativa: { tipo: 'celular', chave: `+55${duplo}` } });
    expect(lerChavePix(duplo, `55${duplo}`)).toMatchObject({ tipo: 'celular', alternativa: { tipo: 'cpf', chave: duplo } });
  });

  it('recusa o que não é chave', () => {
    for (const ruim of ['', '529.982.247-26', '11111111111', '8587654321', 'meu pix é 52998224725', 'fulano@', '+1 305 555 1234']) {
      expect(lerChavePix(ruim), ruim).toBeNull();
    }
    expect(cnpjValido('11222333000182')).toBe(false);
  });
});

describe('montarCodigoPix', () => {
  it('a conta final bate com o valor de referência do padrão', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  // Exemplo publicado no manual do BR Code do Banco Central.
  it('bate com o exemplo oficial do Banco Central', () => {
    const oficial = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(oficial)).toBe('1D3D');
  });

  it('leva chave, valor e nome simples', () => {
    const codigo = montarCodigoPix({ chave: '+5585987654321', nome: 'José da Conceição Araújo Neto Júnior', centavos: 37786 });
    expect(codigo).toContain('0014br.gov.bcb.pix0114+5585987654321');
    expect(codigo).toContain('5406377.86');
    expect(codigo).toContain('5924JOSE DA CONCEICAO ARAUJO6006BRASIL');
    expect(codigo.slice(-4)).toBe(crc16(codigo.slice(0, -4)));
  });
});
