/**
 * Flash (lanterna) da câmera no ao vivo. Só a câmera de trás tem, e só onde o navegador
 * deixa ligar (Chrome no Android sim; no iPhone depende da versão do iOS).
 */
export const temFlash = (t: MediaStreamTrack | null | undefined): boolean => {
  if (!t || t.readyState !== 'live') return false;
  try { return !!(t.getCapabilities?.() as { torch?: boolean } | undefined)?.torch; } catch { return false; }
};

/** Liga ou desliga. Devolve se deu certo. */
export const ligarFlash = async (t: MediaStreamTrack | null | undefined, ligar: boolean): Promise<boolean> => {
  if (!t || !temFlash(t)) return false;
  try {
    await t.applyConstraints({ advanced: [{ torch: ligar } as MediaTrackConstraintSet] });
    return true;
  } catch { return false; }
};

/** Celular: vale mostrar o botão na câmera da frente (o toque vira para a de trás). */
export const ehCelular = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
