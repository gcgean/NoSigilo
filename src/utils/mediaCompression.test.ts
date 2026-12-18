import { describe, it, expect } from 'vitest';
import { pixelsTodosBrancos, fotoLidaNaMemoria, FOTO_NAO_LE } from './mediaCompression';

// 18/12/2026: em alguns Android a foto não era desenhada e o post saía todo branco.
describe('foto que saiu em branco', () => {
  it('reconhece só o fundo branco', () => {
    expect(pixelsTodosBrancos([255, 255, 255, 255, 254, 255, 255, 255])).toBe(true);
    expect(pixelsTodosBrancos([255, 255, 255, 255, 250, 255, 255, 255])).toBe(false);
    expect(pixelsTodosBrancos([0, 0, 0, 255])).toBe(false);
    expect(pixelsTodosBrancos([])).toBe(false);
  });
});

// 18/12/2026: foto que o celular não lê (só na nuvem) virava "Network Error".
describe('foto que o celular não consegue ler', () => {
  it('copia os bytes de uma foto legível', async () => {
    const f = new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' });
    const copia = await fotoLidaNaMemoria(f);
    expect(copia.size).toBe(3);
    expect(copia.type).toBe('image/jpeg');
    expect(copia.name).toBe('a.jpg');
  });

  it('avisa em português quando a leitura falha', async () => {
    const f = new File([new Uint8Array([1])], 'b.jpg', { type: 'image/jpeg' });
    Object.defineProperty(f, 'arrayBuffer', { value: () => Promise.reject(new DOMException('x', 'NotReadableError')) });
    await expect(fotoLidaNaMemoria(f)).rejects.toThrow(FOTO_NAO_LE);
  });
});
