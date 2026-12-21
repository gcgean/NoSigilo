import { describe, expect, it } from 'vitest';
import { comoLiberarPermissao } from './modoDeUso';

describe('como liberar câmera e localização', () => {
  it('no iPhone manda aos Ajustes: lá não existe cadeado', () => {
    expect(comoLiberarPermissao('Câmera', true)).toMatch(/Ajustes do iPhone.*Câmera/);
    expect(comoLiberarPermissao('Localização', true)).toMatch(/Serviços de Localização/);
    expect(comoLiberarPermissao('Câmera', true)).not.toContain('cadeado');
  });

  it('no navegador diz onde fica o ícone, sem falar em cadeado', () => {
    const t = comoLiberarPermissao('Localização', false, false);
    expect(t).toMatch(/^Toque no ícone à esquerda do endereço.*Localização › Permitir/);
    expect(t).not.toContain('cadeado');
  });

  it('no app instalado (sem barra de endereço) manda abrir o navegador primeiro', () => {
    const t = comoLiberarPermissao('Localização', false, true, 'Chrome');
    expect(t).toMatch(/^Abra o Chrome, entre em nosigilo\.net.*Depois volte aqui/);
    expect(comoLiberarPermissao('Câmera', false, true, 'Samsung Internet')).toMatch(/^Abra o Samsung Internet.*Câmera › Permitir/);
  });
});
