import { useEffect, useSyncExternalStore } from 'react';

/**
 * Som da música d'A Casa durante um ao vivo (pedido do dono, 26/12/2026): a voz de quem se
 * exibe tem que aparecer. Com um vídeo aberto a música abaixa sozinha e volta quando ele
 * fecha; com o MEU microfone ligado ela para neste aparelho, para não entrar no microfone.
 */
const CHAVE = 'nosigilo:casa-musica-no-vivo';
const PADRAO = 0.12;
type Motivo = 'assistindo' | 'microfone';

const ativos = new Map<symbol, Motivo>();
const ouvintes = new Set<() => void>();
let nivel = (() => { try { const v = localStorage.getItem(CHAVE); return v === null ? PADRAO : Math.min(1, Math.max(0, Number(v) || 0)); } catch { return PADRAO; } })();
const avisar = () => ouvintes.forEach((f) => f());
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

/** Quanto da música toca agora: 1 = o volume normal da pessoa. */
export const fatorDaMusica = () => {
  const motivos = [...ativos.values()];
  return motivos.includes('microfone') ? 0 : motivos.length ? nivel : 1;
};
export const useFatorDaMusica = () => useSyncExternalStore(assinar, fatorDaMusica, () => 1);
export const useNivelNoVivo = () => useSyncExternalStore(assinar, () => nivel, () => PADRAO);
export function mudarNivelNoVivo(v: number) {
  nivel = Math.min(1, Math.max(0, v));
  try { localStorage.setItem(CHAVE, String(nivel)); } catch { /* modo restrito */ }
  avisar();
}
/** Abaixa a música enquanto `ligado`. */
export function useMusicaBaixa(ligado: boolean, motivo: Motivo) {
  useEffect(() => {
    if (!ligado) return;
    const eu = Symbol(motivo);
    ativos.set(eu, motivo);
    avisar();
    return () => { ativos.delete(eu); avisar(); };
  }, [ligado, motivo]);
}

/** No iPhone o site não muda o volume, só liga e desliga: lá a música fica muda. */
let ajusta: boolean | null = null;
export function volumeAjustavel() {
  if (ajusta === null) {
    try { const a = new Audio(); a.volume = 0.5; ajusta = Math.abs(a.volume - 0.5) < 0.01; } catch { ajusta = true; }
  }
  return ajusta;
}
export function aplicarVolume(el: HTMLMediaElement, volume: number, fator: number) {
  el.volume = Math.min(1, Math.max(0, volume * fator));
  el.muted = fator === 0 || (fator < 1 && !volumeAjustavel());
}
