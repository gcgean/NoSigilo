import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { aplicarVolume, fatorDaMusica, mudarNivelNoVivo, useMusicaBaixa } from './musicaDaCasa';

describe("música d'A Casa durante o ao vivo", () => {
  it('abaixa sozinha, para com o meu microfone ligado e volta ao normal', () => {
    expect(fatorDaMusica()).toBe(1);
    const video = renderHook(() => useMusicaBaixa(true, 'assistindo'));
    expect(fatorDaMusica()).toBeLessThan(0.2);
    mudarNivelNoVivo(0.4);
    expect(fatorDaMusica()).toBe(0.4);
    const mic = renderHook(() => useMusicaBaixa(true, 'microfone'));
    expect(fatorDaMusica()).toBe(0);
    mic.unmount();
    expect(fatorDaMusica()).toBe(0.4);
    video.unmount();
    expect(fatorDaMusica()).toBe(1);
  });
  it('aplica sobre o volume que a pessoa escolheu', () => {
    const el = document.createElement('audio');
    aplicarVolume(el, 0.6, 0.5);
    expect(el.volume).toBeCloseTo(0.3);
    expect(el.muted).toBe(false);
    aplicarVolume(el, 0.6, 0);
    expect(el.muted).toBe(true);
    aplicarVolume(el, 0.6, 1);
    expect(el.muted).toBe(false);
    expect(el.volume).toBeCloseTo(0.6);
  });
});
