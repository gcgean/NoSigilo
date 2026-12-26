import apiClient from '@/utils/apiClient';
import { reforcarVoz } from '@/utils/reforcoDeVoz';

/**
 * Ao vivo com plateia (backend: casaPlateia.ts). Quem se exibe manda uma cópia do vídeo para a
 * Cloudflare e ela entrega a cada pessoa autorizada. Ninguém se conecta ao aparelho de ninguém.
 */
/** ~0,3 GB por hora para cada pessoa assistindo. Subir isto gasta mais: ver a trava no servidor. */
const MAX_BITS = 600_000;
const PULSO_MS = 15_000;
const ESPERA_CONECTAR_MS = 20_000;
const SERVIDORES: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];

export type Publicacao = { id: string; parar: () => void; trocarVideo: (t: MediaStreamTrack) => void };
export type Assistencia = { parar: () => void };
export class ErroDaPlateia extends Error {}

const mensagemDe = (e: unknown, padrao: string) => (e as any)?.response?.data?.message || (e instanceof ErroDaPlateia ? e.message : padrao);
const statusDe = (e: unknown) => (e as any)?.response?.status as number | undefined;

/** A Cloudflare não recebe caminhos aos poucos: espera juntar (com limite, rede ruim não trava). */
const juntarCaminhos = (pc: RTCPeerConnection) => new Promise<void>((ok) => {
  if (pc.iceGatheringState === 'complete') { ok(); return; }
  const fim = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', ver); ok(); };
  const ver = () => { if (pc.iceGatheringState === 'complete') fim(); };
  const t = setTimeout(fim, 2000);
  pc.addEventListener('icegatheringstatechange', ver);
});

const esperarLigar = (pc: RTCPeerConnection) => new Promise<void>((ok, falha) => {
  const limpar = () => { clearTimeout(t); pc.removeEventListener('connectionstatechange', ver); };
  const ver = () => {
    if (pc.connectionState === 'connected') { limpar(); ok(); }
    else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { limpar(); falha(new ErroDaPlateia('Não deu para conectar o vídeo.')); }
  };
  const t = setTimeout(() => { limpar(); falha(new ErroDaPlateia('Não deu para conectar o vídeo.')); }, ESPERA_CONECTAR_MS);
  pc.addEventListener('connectionstatechange', ver);
  ver();
});

/** VP8 é o único que todo aparelho mostra: sem isso, um iPhone poderia escolher outro. */
const preferirVp8 = (t: RTCRtpTransceiver) => {
  const lista = typeof RTCRtpSender !== 'undefined' ? RTCRtpSender.getCapabilities?.('video')?.codecs : undefined;
  if (!lista || !t.setCodecPreferences) return;
  const vp8 = (c: { mimeType: string }) => /vp8/i.test(c.mimeType);
  try { t.setCodecPreferences([...lista.filter(vp8), ...lista.filter((c) => !vp8(c))]); } catch { /* o navegador escolhe */ }
};

/** Sinal de vida. O servidor respondeu que acabou → fim. Falha de rede não derruba. */
const manterVivo = (id: string, onFim: () => void, onAssistindo?: (n: number) => void) => setInterval(() => {
  void apiClient.post(`/casa/plateia/${id}/pulso`)
    .then((r) => onAssistindo?.(Number(r.data?.assistindo) || 0))
    .catch((e) => { if (statusDe(e) === 410) onFim(); });
}, PULSO_MS);

/** Começa a transmitir. `onFim` só é chamado quando acaba por fora (servidor, rede). */
export async function publicar(stream: MediaStream, onde: { sala: string } | { cabineId: string }, onFim: () => void, cancelou: () => boolean = () => false, avisar = false): Promise<Publicacao> {
  const pc = new RTCPeerConnection({ iceServers: SERVIDORES, bundlePolicy: 'max-bundle' });
  let pulso: ReturnType<typeof setInterval> | undefined;
  let id = '';
  let parado = false;
  let voz: Awaited<ReturnType<typeof reforcarVoz>> | null = null;
  const parar = () => {
    if (parado) return;
    parado = true;
    clearInterval(pulso);
    pc.close();
    voz?.soltar();
    if (id) void apiClient.post(`/casa/plateia/${id}/encerrar`)?.catch?.(() => {});
  };
  const acabou = () => { if (!parado) { parar(); onFim(); } };
  try {
    const mic = stream.getAudioTracks()[0];
    if (mic) { voz = await reforcarVoz(mic); if (parado || cancelou()) throw new ErroDaPlateia(''); }
    const lugares = stream.getTracks().map((t) => ({ tipo: t.kind as 'video' | 'audio', lugar: pc.addTransceiver(t === mic && voz ? voz.trilha : t, { direction: 'sendonly', streams: [stream] }) }));
    const video = lugares.find((l) => l.tipo === 'video')?.lugar;
    if (!video) throw new ErroDaPlateia('Sem câmera.');
    preferirVp8(video);
    await pc.setLocalDescription(await pc.createOffer());
    await juntarCaminhos(pc);
    if (cancelou()) throw new ErroDaPlateia('');
    const { data } = await apiClient.post('/casa/plateia/publicar', {
      ...onde, sdp: pc.localDescription!.sdp, faixas: lugares.map((l) => ({ mid: l.lugar.mid, tipo: l.tipo })),
    });
    id = String(data.id);
    if (cancelou()) throw new ErroDaPlateia('');
    await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
    await esperarLigar(pc);
    const params = video.sender.getParameters();
    if (params.encodings?.[0]) { params.encodings[0].maxBitrate = MAX_BITS; await video.sender.setParameters(params).catch(() => {}); }
    if (cancelou()) throw new ErroDaPlateia('');
    await apiClient.post(`/casa/plateia/${id}/pronta`, avisar ? { avisar: true } : {});
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') acabou(); });
    pulso = manterVivo(id, acabou);
    return { id, parar, trocarVideo: (t) => { void video.sender.replaceTrack(t).catch(() => {}); } };
  } catch (e) {
    parar();
    throw new ErroDaPlateia(mensagemDe(e, 'Não consegui abrir o ao vivo agora. Tente de novo.'));
  }
}

/** Assiste a uma transmissão. O vídeo chega em `onStream`. */
export async function assistir(id: string, onStream: (s: MediaStream) => void, onFim: () => void, cancelou: () => boolean = () => false): Promise<Assistencia> {
  const pc = new RTCPeerConnection({ iceServers: SERVIDORES, bundlePolicy: 'max-bundle' });
  const stream = new MediaStream();
  let pulso: ReturnType<typeof setInterval> | undefined;
  let entrou = false;
  let parado = false;
  const parar = () => {
    if (parado) return;
    parado = true;
    clearInterval(pulso);
    pc.close();
    if (entrou) void apiClient.post(`/casa/plateia/${id}/sair`)?.catch?.(() => {});
  };
  const acabou = () => { if (!parado) { parar(); onFim(); } };
  pc.addEventListener('track', (e) => { stream.addTrack(e.track); if (e.track.kind === 'video') onStream(stream); });
  try {
    const { data } = await apiClient.post(`/casa/plateia/${id}/assistir`);
    entrou = true;
    if (cancelou()) throw new ErroDaPlateia('');
    await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await juntarCaminhos(pc);
    await apiClient.post(`/casa/plateia/${id}/resposta`, { sdp: pc.localDescription!.sdp });
    await esperarLigar(pc);
    if (cancelou()) throw new ErroDaPlateia('');
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') acabou(); });
    pulso = manterVivo(id, acabou);
    return { parar };
  } catch (e) {
    parar();
    throw new ErroDaPlateia(mensagemDe(e, 'Não consegui abrir o vídeo agora.'));
  }
}
