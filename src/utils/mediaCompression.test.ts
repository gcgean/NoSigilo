import { describe, it, expect } from 'vitest';
import { pixelsTodosBrancos } from './mediaCompression';

// 18/12/2026: em alguns Android a foto não era desenhada e o post saía todo branco.
describe('foto que saiu em branco', () => {
  it('reconhece só o fundo branco', () => {
    expect(pixelsTodosBrancos([255, 255, 255, 255, 254, 255, 255, 255])).toBe(true);
    expect(pixelsTodosBrancos([255, 255, 255, 255, 250, 255, 255, 255])).toBe(false);
    expect(pixelsTodosBrancos([0, 0, 0, 255])).toBe(false);
    expect(pixelsTodosBrancos([])).toBe(false);
  });
});
