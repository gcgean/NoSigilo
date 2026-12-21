import { describe, it, expect, vi } from 'vitest';
import { pixelsTodosBrancos, fixarNaMemoria, fotoLidaNaMemoria, FOTO_NAO_LE } from './mediaCompression';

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
    // A segunda tentativa (FileReader) também falha.
    const leitura = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>);
    });
    await expect(fotoLidaNaMemoria(f)).rejects.toThrow(FOTO_NAO_LE);
    leitura.mockRestore();
  });

  it('tenta de novo antes de desistir', async () => {
    const f = new File([new Uint8Array([7, 8])], 'c.jpg', { type: 'image/jpeg' });
    Object.defineProperty(f, 'arrayBuffer', { value: () => Promise.reject(new DOMException('x', 'NotReadableError')) });
    expect((await fotoLidaNaMemoria(f)).size).toBe(2);
  });

  // 20/12/2026 (FECTOR): escolhia a foto, escrevia o texto e o Android cortava o acesso.
  it('foto e vídeo fixados na escolha continuam legíveis depois que o celular corta o acesso', async () => {
    for (const type of ['image/jpeg', 'video/mp4']) {
      let cortado = false;
      const original = new File([new Uint8Array([1, 2, 3, 4])], 'd', { type });
      const ler = original.arrayBuffer?.bind(original) ?? (async () => new Uint8Array([1, 2, 3, 4]).buffer);
      Object.defineProperty(original, 'arrayBuffer', { value: () => (cortado ? Promise.reject(new DOMException('x', 'NotReadableError')) : ler()) });
      const copia = await fixarNaMemoria(original);
      cortado = true;
      expect((await fotoLidaNaMemoria(copia)).size).toBe(4);
      expect(copia.type).toBe(type);
    }
  });
});
