import { describe, expect, it } from 'vitest';
import { comoLiberarPermissao } from './modoDeUso';

describe('como liberar câmera e localização', () => {
  it('no iPhone manda aos Ajustes: lá não existe cadeado', () => {
    expect(comoLiberarPermissao('Câmera', true)).toMatch(/Ajustes do iPhone.*Câmera/);
    expect(comoLiberarPermissao('Localização', true)).toMatch(/Serviços de Localização/);
    expect(comoLiberarPermissao('Câmera', true)).not.toContain('cadeado');
  });

  it('nos outros aparelhos continua no cadeado do endereço', () => {
    expect(comoLiberarPermissao('Localização', false)).toMatch(/cadeado.*Localização › Permitir/);
  });
});
