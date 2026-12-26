/**
 * Deixa a voz de quem se exibe mais alta (com um limitador, para não estourar).
 * No iPhone fica o microfone normal, que já se ajusta sozinho: lá o processamento de
 * som do navegador para quando chega ligação ou a tela troca. Qualquer falha também
 * volta para o microfone normal.
 */
const GANHO = 1.9;
const ehIphone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function reforcarVoz(mic: MediaStreamTrack): Promise<{ trilha: MediaStreamTrack; soltar: () => void }> {
  const normal = { trilha: mic, soltar: () => {} };
  if (typeof AudioContext === 'undefined' || ehIphone()) return normal;
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((ok) => setTimeout(ok, 800))]);
    if (ctx.state !== 'running') { void ctx.close(); return normal; }
    const ganho = ctx.createGain();
    ganho.gain.value = GANHO;
    const limite = ctx.createDynamicsCompressor();
    limite.threshold.value = -10; limite.ratio.value = 12; limite.attack.value = 0.003; limite.release.value = 0.2;
    const saida = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(new MediaStream([mic])).connect(ganho).connect(limite).connect(saida);
    const c = ctx;
    return { trilha: saida.stream.getAudioTracks()[0], soltar: () => { void c.close().catch(() => {}); } };
  } catch {
    void ctx?.close().catch(() => {});
    return normal;
  }
}
