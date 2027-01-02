import { useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Loader2, Maximize2, Mic, MicOff, Minimize2, PhoneOff, RefreshCw, Video, VideoOff, X } from 'lucide-react';
import apiClient from '@/utils/apiClient';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useMusicaBaixa } from '@/utils/musicaDaCasa';
import { publicar, type Publicacao } from '@/utils/plateia';

/**
 * Câmera ao vivo entre os dois da cabine (backend: casaAoVivo.ts).
 * Aviso obrigatório → prévia para conferir o enquadramento → chamar ou entrar.
 * O microfone começa desligado (a voz também identifica) e a câmera pausa quando a
 * pessoa sai da tela. Nada é gravado.
 */
export type VivoDaCabine = { id: string; fase: 'convite' | 'ligado'; euChamei: boolean; com: string; /** Quem está só assistindo, sem câmera (undefined = servidor antigo). */ assistindo?: 'eu' | 'outro' | null; /** Os dois toparam: quem espia vê as câmeras. */ plateia?: boolean };
type Sinal = { tipo: 'oferta' | 'resposta'; sdp: string } | { tipo: 'caminho'; candidato: RTCIceCandidateInit | null };

const ESPERA_CONECTAR_MS = 25_000;
const ESPERA_VOLTAR_MS = 12_000;
/** Teto do vídeo: bom para a tela do celular e controla o consumo do retransmissor e do 4G. */
const MAX_BITS_VIDEO = 1_000_000;
const MOTIVOS = ['Mostrou outra pessoa ou o rosto de alguém', 'Parece ser menor de idade', 'Fez algo que eu não aceitei', 'Vídeo falso, não é a pessoa'];

/** A câmera da cabine vai abrir: quem estiver no ar na sala solta a dela (ExibicaoDaSala). */
export const EVENTO_CAMERA_DA_CABINE = 'casa:camera-da-cabine';
export const temCameraAoVivo = () =>
  typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export const abrirCamera = async (frente: boolean, comSom: boolean) => {
  const video = { facingMode: frente ? 'user' : 'environment', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } };
  if (!comSom) return navigator.mediaDevices.getUserMedia({ video });
  // Microfone negado não impede a câmera.
  const audio = { autoGainControl: true, echoCancellation: true, noiseSuppression: true };
  return navigator.mediaDevices.getUserMedia({ video, audio }).catch(() => navigator.mediaDevices.getUserMedia({ video }));
};

export default function AoVivoDaCabine({ cabineId, vivo, pedindo, onFecharPedido, onCabine, meuNome, podePlateia, espiando = 0 }: {
  /** Porta aberta e recurso liberado: quem espia também vê a câmera. */
  podePlateia?: boolean;
  espiando?: number;
  /** Marca d'água sobre o vídeo do outro: se vazar, mostra de qual conta saiu. */
  meuNome?: string;
  cabineId: string;
  vivo: VivoDaCabine | null;
  /** Tocou no botão 🎥 da cabine. */
  pedindo: boolean;
  onFecharPedido: () => void;
  /** Estado novo da cabine, devolvido pelo servidor. */
  onCabine: (cabine: any) => void;
}) {
  const { on, off } = useSocket();
  const { toast } = useToast();
  const [passo, setPasso] = useState<'nada' | 'aviso' | 'previa'>('nada');
  const [abrindo, setAbrindo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [frente, setFrente] = useState(true);
  const [somLigado, setSomLigado] = useState(false);
  const [temSom, setTemSom] = useState(false);
  const [imagemLigada, setImagemLigada] = useState(true);
  const [conexao, setConexao] = useState<'ligando' | 'ligada' | 'voltando'>('ligando');
  const [grande, setGrande] = useState(false);
  const [denunciando, setDenunciando] = useState(false);
  const [temImagemDoOutro, setTemImagemDoOutro] = useState(false);
  const [mudo, setMudo] = useState(false);
  const [jaLigou, setJaLigou] = useState(false);
  const pub = useRef<Publicacao | null>(null);

  const minha = useRef<MediaStream | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  /** O ao vivo que ESTA tela combinou (a conta pode estar aberta em outro aparelho). */
  const meuVivo = useRef<string | null>(null);
  /** Entrei só para assistir: a conexão abre sem a minha câmera. */
  const assisto = useRef(false);
  const fila = useRef<Sinal[]>([]);
  const caminhosAntes = useRef<RTCIceCandidateInit[]>([]);
  const imagemRef = useRef(true);
  imagemRef.current = imagemLigada;
  const videoMeu = useRef<HTMLVideoElement | null>(null);
  const videoDoOutro = useRef<HTMLVideoElement | null>(null);
  const streamDoOutro = useRef<MediaStream | null>(null);

  const mostrarMinha = useCallback((el: HTMLVideoElement | null) => {
    videoMeu.current = el;
    if (el && el.srcObject !== minha.current) { el.srcObject = minha.current; void el.play?.()?.catch?.(() => {}); }
  }, []);
  const mostrarDoOutro = useCallback((el: HTMLVideoElement | null) => {
    videoDoOutro.current = el;
    if (el && streamDoOutro.current && el.srcObject !== streamDoOutro.current) { el.srcObject = streamDoOutro.current; void tocar(el); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // O iPhone só toca vídeo com som depois de um toque: começa mudo e mostra "Ouvir".
  const tocar = (el: HTMLVideoElement) => Promise.resolve(el.play?.()).catch((e) => {
    if (e?.name !== 'NotAllowedError') return;
    el.muted = true; setMudo(true);
    void el.play()?.catch?.(() => {});
  });

  const desligarTudo = useCallback(() => {
    if (pc.current) { pc.current.onicecandidate = null; pc.current.ontrack = null; pc.current.onconnectionstatechange = null; pc.current.close(); pc.current = null; }
    minha.current?.getTracks().forEach((t) => t.stop());
    minha.current = null;
    streamDoOutro.current = null;
    if (videoMeu.current) videoMeu.current.srcObject = null;
    if (videoDoOutro.current) videoDoOutro.current.srcObject = null;
    meuVivo.current = null;
    assisto.current = false;
    fila.current = [];
    caminhosAntes.current = [];
    setPasso('nada'); setSomLigado(false); setTemSom(false); setImagemLigada(true); setConexao('ligando');
    setGrande(false); setDenunciando(false); setTemImagemDoOutro(false); setMudo(false); setJaLigou(false);
  }, []);

  const agir = useCallback(async (acao: string, extra: Record<string, unknown> = {}) => {
    try {
      const { data } = await apiClient.post(`/casa/cabine/${cabineId}/vivo`, { acao, ...extra });
      if (data?.cabine) onCabine(data.cabine);
      return data;
    } catch (e) {
      toast({ title: (e as any)?.response?.data?.message || 'Não foi possível agora.', variant: 'destructive' });
      return null;
    }
  }, [cabineId, onCabine, toast]);

  const encerrar = useCallback(async (aviso?: string) => {
    const id = meuVivo.current;
    desligarTudo();
    if (aviso) toast({ title: aviso });
    if (id) await agir('encerrar', { vivoId: id });
  }, [agir, desligarTudo, toast]);

  // Tocou no botão 🎥: começa pelo aviso.
  useEffect(() => { if (pedindo && passo === 'nada' && !vivo) setPasso('aviso'); }, [pedindo]); // eslint-disable-line react-hooks/exhaustive-deps

  const desistir = () => {
    if (assisto.current && meuVivo.current) {
      // Desistiu de ligar a câmera, mas continua assistindo.
      minha.current?.getTracks().forEach((t) => t.stop());
      minha.current = null;
      setPasso('nada');
      return;
    }
    desligarTudo(); onFecharPedido();
  };

  const irParaPrevia = async () => {
    window.dispatchEvent(new Event(EVENTO_CAMERA_DA_CABINE));
    setAbrindo(true);
    try {
      const s = await abrirCamera(frente, true);
      minha.current = s;
      s.getAudioTracks().forEach((t) => { t.enabled = false; });
      setTemSom(s.getAudioTracks().length > 0);
      setPasso('previa');
    } catch {
      toast({ title: 'Não consegui abrir a câmera', description: 'Libere a câmera para o site nas configurações do navegador e tente de novo.', variant: 'destructive' });
      desistir();
    } finally { setAbrindo(false); }
  };

  const trocarCamera = async () => {
    const atual = minha.current;
    if (!atual) return;
    const nova = !frente;
    // No celular só uma câmera abre por vez: solta a de agora antes.
    atual.getVideoTracks().forEach((t) => { t.stop(); atual.removeTrack(t); });
    const s = await abrirCamera(nova, false).catch(() => abrirCamera(frente, false).catch(() => null));
    const trilha = s?.getVideoTracks()[0];
    if (!trilha || minha.current !== atual) { trilha?.stop(); return; }
    trilha.enabled = imagemRef.current;
    atual.addTrack(trilha);
    // Na prévia de quem só assiste, nada sai antes de confirmar.
    if (!assisto.current) await pc.current?.getSenders().find((x) => x.track?.kind === 'video' || (!x.track && x))?.replaceTrack(trilha).catch(() => {});
    pub.current?.trocarVideo(trilha);
    if (videoMeu.current) { videoMeu.current.srcObject = null; videoMeu.current.srcObject = atual; void videoMeu.current.play?.()?.catch?.(() => {}); }
    setFrente(nova);
  };

  const assistir = async () => {
    if (enviando || !vivo) return;
    setEnviando(true);
    try {
      const r = await agir('aceitar', { vivoId: vivo.id, soAssistir: true });
      if (r?.cabine?.vivo?.id !== vivo.id) return;
      meuVivo.current = vivo.id;
      assisto.current = true;
      void ligar(vivo.id, false);
    } finally { setEnviando(false); }
  };

  const limitarEnvio = (envio?: RTCRtpSender) => {
    const params = envio?.getParameters?.();
    if (envio && params?.encodings?.[0]) { params.encodings[0].maxBitrate = MAX_BITS_VIDEO; void envio.setParameters(params).catch(() => {}); }
  };

  /** Estava só assistindo: a conexão já tem o lugar da minha câmera, é só pôr a imagem. */
  const ligarMinhaTambem = async () => {
    const id = meuVivo.current;
    const p = pc.current;
    if (!id || !p || !minha.current || !(await agir('camera', { vivoId: id }))) { desistir(); return; }
    if (meuVivo.current !== id || !minha.current) return;
    assisto.current = false;
    let som = false;
    for (const t of minha.current.getTracks()) {
      const lugar = p.getTransceivers().find((x) => x.receiver.track.kind === t.kind);
      if (!lugar) continue;
      await lugar.sender.replaceTrack(t).catch(() => {});
      if (t.kind === 'video') limitarEnvio(lugar.sender); else som = true;
    }
    setTemSom(som);
    setPasso('nada');
  };

  const confirmar = async (plateia = false) => {
    setEnviando(true);
    try {
      if (assisto.current) { await ligarMinhaTambem(); return; }
      const convite = vivo && vivo.fase === 'convite' && !vivo.euChamei ? vivo : null;
      const r = convite ? await agir('aceitar', { vivoId: convite.id }) : await agir('chamar', plateia ? { plateia: true } : {});
      const id = r?.cabine?.vivo?.id as string | undefined;
      if (!id) { desistir(); return; }
      meuVivo.current = id;
      setPasso('nada');
      onFecharPedido();
      if (convite) void ligar(id, false);
    } finally { setEnviando(false); }
  };

  const mandarSinal = useCallback((id: string, sinal: Sinal) =>
    apiClient.post(`/casa/cabine/${cabineId}/vivo/sinal`, { vivoId: id, sinal }).catch(() => {}), [cabineId]);

  const receber = async (sinal: Sinal) => {
    const p = pc.current;
    const id = meuVivo.current;
    if (!p || !id) { fila.current.push(sinal); return; }
    try {
      if (sinal.tipo === 'caminho') {
        if (!sinal.candidato) return;
        if (!p.remoteDescription) { caminhosAntes.current.push(sinal.candidato); return; }
        await p.addIceCandidate(sinal.candidato);
        return;
      }
      await p.setRemoteDescription({ type: sinal.tipo === 'oferta' ? 'offer' : 'answer', sdp: sinal.sdp });
      for (const c of caminhosAntes.current.splice(0)) await p.addIceCandidate(c).catch(() => {});
      if (sinal.tipo === 'oferta') {
        // Só assistindo: já deixa o lugar da minha câmera, para ligar depois sem refazer a conexão.
        if (assisto.current) p.getTransceivers().forEach((t) => { t.direction = 'sendrecv'; });
        await p.setLocalDescription(await p.createAnswer());
        await mandarSinal(id, { tipo: 'resposta', sdp: p.localDescription!.sdp });
      }
    } catch (e) { console.warn('[ao vivo] sinal', e); }
  };
  const receberRef = useRef(receber);
  receberRef.current = receber;

  const ligar = async (id: string, euOfereço: boolean) => {
    if (pc.current || (!minha.current && !assisto.current)) return;
    setConexao('ligando');
    let config: { iceServers: RTCIceServer[]; soRetransmissor: boolean };
    try { config = (await apiClient.get(`/casa/cabine/${cabineId}/vivo/config`)).data; }
    catch { void encerrar('A câmera ao vivo está indisponível agora.'); return; }
    // Enquanto buscava, alguém encerrou ou outra tentativa já ligou.
    if (meuVivo.current !== id || pc.current || (!minha.current && !assisto.current)) return;
    const p = new RTCPeerConnection({ iceServers: config.iceServers, iceTransportPolicy: config.soRetransmissor ? 'relay' : 'all' });
    pc.current = p;
    const stream = minha.current;
    stream?.getTracks().forEach((t) => p.addTrack(t, stream));
    p.onicecandidate = (e) => { if (e.candidate) void mandarSinal(id, { tipo: 'caminho', candidato: e.candidate.toJSON() }); };
    p.ontrack = (e) => {
      if (e.streams[0]) streamDoOutro.current = e.streams[0];
      else { streamDoOutro.current ??= new MediaStream(); streamDoOutro.current.addTrack(e.track); }
      setTemImagemDoOutro(true);
      mostrarDoOutro(videoDoOutro.current);
    };
    p.onconnectionstatechange = () => {
      if (pc.current !== p) return;
      if (p.connectionState === 'connected') {
        setConexao('ligada'); setJaLigou(true);
        limitarEnvio(p.getSenders().find((x) => x.track?.kind === 'video'));
      }
      else if (p.connectionState === 'disconnected') setConexao('voltando');
      else if (p.connectionState === 'failed') void encerrar('A conexão da câmera caiu.');
    };
    if (euOfereço) {
      await p.setLocalDescription(await p.createOffer());
      await mandarSinal(id, { tipo: 'oferta', sdp: p.localDescription!.sdp });
    }
    for (const s of fila.current.splice(0)) await receberRef.current(s);
  };

  // Sinais do outro aparelho.
  useEffect(() => {
    const aoSinal = (d: { cabineId: string; vivoId: string; sinal: Sinal }) => {
      if (d.cabineId === cabineId && d.vivoId === meuVivo.current) void receberRef.current(d.sinal);
    };
    on('casa.cabine.vivo.sinal', aoSinal);
    return () => off('casa.cabine.vivo.sinal', aoSinal);
  }, [on, off, cabineId]);

  // O servidor manda no estado: aceitou → liga; acabou → desliga aqui também.
  useEffect(() => {
    const id = meuVivo.current;
    if (id && vivo?.id === id && vivo.fase === 'ligado' && vivo.euChamei) void ligar(id, true);
    else if (id && vivo?.id !== id) desligarTudo();
    // Convite cancelado ou vencido enquanto eu lia o aviso para responder.
    else if (!id && !vivo && !pedindo && passo !== 'nada') desligarTudo();
  }, [vivo?.id, vivo?.fase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Os dois toparam mostrar para quem espia: minha câmera vai também para a plateia.
  // Fechar a porta (qualquer um dos dois) para na hora.
  const mostrarParaPlateia = !!vivo && vivo.fase === 'ligado' && meuVivo.current === vivo.id && !!vivo.plateia && vivo.assistindo !== 'eu' && jaLigou && passo === 'nada';
  useEffect(() => {
    if (!mostrarParaPlateia) return;
    let vale = true;
    let relogio: number | undefined;
    const tentar = (vezes: number) => {
      const stream = minha.current;
      if (!vale || !stream) return;
      const deNovo = () => { pub.current = null; if (vale && vezes > 0) relogio = window.setTimeout(() => tentar(vezes - 1), 4000); };
      publicar(stream, { cabineId }, deNovo, () => !vale).then((p) => {
        if (!vale) { p.parar(); return; }
        pub.current = p;
        // Trocou de câmera enquanto conectava: manda a de agora.
        const v = minha.current?.getVideoTracks()[0];
        if (v) p.trocarVideo(v);
      }).catch((e: Error) => { console.warn('[ao vivo] plateia', e.message); deNovo(); });
    };
    tentar(3);
    return () => { vale = false; window.clearTimeout(relogio); pub.current?.parar(); pub.current = null; };
  }, [mostrarParaPlateia, cabineId]);

  // Não conectou, ou caiu e não voltou: encerra em vez de deixar a tela preta.
  const naChamada = !!vivo && vivo.fase === 'ligado' && meuVivo.current === vivo.id;
  useMusicaBaixa(naChamada, 'assistindo');
  useMusicaBaixa(naChamada && somLigado, 'microfone');
  useEffect(() => {
    if (!naChamada || conexao === 'ligada') return;
    const t = window.setTimeout(() => void encerrar(conexao === 'ligando' ? 'Não deu para conectar as câmeras. Tente de novo.' : 'A conexão da câmera caiu.'),
      conexao === 'ligando' ? ESPERA_CONECTAR_MS : ESPERA_VOLTAR_MS);
    return () => window.clearTimeout(t);
  }, [naChamada, conexao, encerrar]);

  // Saiu da tela (outro app, tela bloqueada): a câmera e o microfone pausam.
  useEffect(() => {
    const aoMudar = () => {
      const oculto = document.visibilityState === 'hidden';
      minha.current?.getVideoTracks().forEach((t) => { t.enabled = !oculto && imagemRef.current; });
      if (oculto) { minha.current?.getAudioTracks().forEach((t) => { t.enabled = false; }); setSomLigado(false); }
    };
    document.addEventListener('visibilitychange', aoMudar);
    return () => document.removeEventListener('visibilitychange', aoMudar);
  }, []);

  // Fechou a cabine com a câmera ligada: desliga e avisa o outro.
  useEffect(() => () => {
    const id = meuVivo.current;
    pc.current?.close(); pc.current = null;
    minha.current?.getTracks().forEach((t) => t.stop()); minha.current = null;
    meuVivo.current = null;
    if (id) void apiClient.post(`/casa/cabine/${cabineId}/vivo`, { acao: 'encerrar', vivoId: id })?.catch?.(() => {});
  }, [cabineId]);

  const alternarSom = () => {
    const ligado = !somLigado;
    minha.current?.getAudioTracks().forEach((t) => { t.enabled = ligado; });
    setSomLigado(ligado);
  };
  const alternarImagem = () => {
    const ligada = !imagemLigada;
    minha.current?.getVideoTracks().forEach((t) => { t.enabled = ligada; });
    setImagemLigada(ligada);
  };
  const denunciar = async (motivo: string) => {
    const id = meuVivo.current;
    desligarTudo();
    if (id && await agir('denunciar', { vivoId: id, motivo })) toast({ title: 'Denúncia enviada', description: 'A câmera foi desligada e a equipe já foi avisada.' });
  };

  const recebi = vivo?.fase === 'convite' && !vivo.euChamei;
  const souSoPlateia = vivo?.assistindo === 'eu';
  const outroSoAssiste = vivo?.assistindo === 'outro';
  const redondo = 'flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white active:scale-95';

  return (
    <>
      {recebi && passo === 'nada' && (
        <div className="relative flex flex-wrap items-center justify-end gap-2 border-b border-fuchsia-400/50 bg-fuchsia-600/20 px-3 py-2" role="alert">
          <p className="w-full text-sm font-semibold">🎥 <b>{vivo!.com}</b> quer ligar a câmera ao vivo com você{vivo!.plateia && <>, e <b>quem espia vai assistir</b> 👀</>}. Topa?</p>
          <button type="button" onClick={() => void agir('recusar', { vivoId: vivo!.id })} className="min-h-9 shrink-0 rounded-full px-3 text-xs text-white/75">Agora não</button>
          {vivo!.assistindo !== undefined && <button type="button" disabled={enviando} onClick={() => void assistir()} className="min-h-10 shrink-0 rounded-full bg-white/15 px-4 text-xs font-bold active:scale-95 disabled:opacity-60">👀 Só assistir</button>}
          <button type="button" onClick={() => setPasso('aviso')} className="min-h-10 shrink-0 rounded-full bg-gradient-to-r from-fuchsia-600 to-rose-600 px-4 text-xs font-bold active:scale-95">Topo 🔥</button>
        </div>
      )}
      {vivo?.fase === 'convite' && vivo.euChamei && (
        <div className="relative flex items-center gap-2 border-b border-fuchsia-400/50 bg-fuchsia-600/20 px-3 py-2">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <p className="min-w-0 flex-1 text-sm">Esperando <b>{vivo.com}</b> aceitar a câmera…</p>
          <button type="button" onClick={() => { if (meuVivo.current) void encerrar(); else void agir('encerrar', { vivoId: vivo.id }); }} className="min-h-9 shrink-0 rounded-full bg-white/10 px-3 text-xs font-semibold">Cancelar</button>
        </div>
      )}
      {vivo?.fase === 'ligado' && !naChamada && (
        <div className="relative flex items-center gap-2 border-b border-fuchsia-400/50 bg-fuchsia-600/20 px-3 py-2">
          <p className="min-w-0 flex-1 text-sm">🎥 A câmera ao vivo está ligada em outra tela.</p>
          <button type="button" onClick={() => void agir('encerrar', { vivoId: vivo.id })} className="min-h-9 shrink-0 rounded-full bg-white/10 px-3 text-xs font-semibold">Encerrar</button>
        </div>
      )}

      {naChamada && (
        <div className={cn('relative w-full shrink-0 overflow-hidden bg-black', grande ? 'h-[70dvh]' : 'h-[42dvh]')} data-testid="ao-vivo">
          {/* O outro só assiste: no lugar da imagem dele, vejo a minha grande, para me enquadrar. */}
          {outroSoAssiste
            ? <video key="minha" ref={mostrarMinha} autoPlay muted playsInline className={cn('h-full w-full object-contain', frente && '-scale-x-100', !imagemLigada && 'opacity-0')} />
            : <video key="outro" ref={mostrarDoOutro} autoPlay playsInline className="h-full w-full object-contain" onContextMenu={(e) => e.preventDefault()} />}
          {meuNome && !outroSoAssiste && (
            <div className="pointer-events-none absolute inset-0 flex select-none flex-col justify-around overflow-hidden" aria-hidden="true">
              {[0, 1, 2].map((i) => <p key={i} className={cn('whitespace-nowrap text-sm font-bold text-white/25 [text-shadow:0_0_3px_rgba(0,0,0,0.6)]', i === 1 ? 'text-right' : 'pl-6')}>visto por {meuNome} · NoSigilo</p>)}
            </div>
          )}
          {((!temImagemDoOutro && !outroSoAssiste) || conexao !== 'ligada') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-sm">
              <Loader2 className="h-6 w-6 animate-spin" />{conexao === 'voltando' ? 'Reconectando…' : 'Ligando as câmeras…'}
            </div>
          )}
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-black">● AO VIVO</span>
          {outroSoAssiste && <span className="absolute left-2 top-10 max-w-[70%] truncate rounded-full bg-black/60 px-2.5 py-1 text-xs">👀 {vivo!.com} está só assistindo você</span>}
          {vivo?.plateia && <span className="absolute left-24 top-2 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-black">👀 {espiando} espiando</span>}
          {mudo && !outroSoAssiste && (
            <button type="button" onClick={() => { const el = videoDoOutro.current; if (el) { el.muted = false; void el.play()?.catch?.(() => {}); } setMudo(false); }}
              className="absolute left-2 top-10 min-h-10 rounded-full bg-black/70 px-3 text-xs font-bold">🔊 Ouvir</button>
          )}
          <button type="button" onClick={() => setDenunciando(true)} className="absolute right-2 top-2 flex min-h-9 items-center gap-1 rounded-full bg-black/60 px-3 text-xs"><Flag className="h-3.5 w-3.5" /> Denunciar</button>
          {!outroSoAssiste && !souSoPlateia && <div className="absolute bottom-16 right-2 h-28 w-20 overflow-hidden rounded-xl border border-white/40 bg-zinc-900">
            <video ref={mostrarMinha} autoPlay muted playsInline className={cn('h-full w-full object-cover', frente && '-scale-x-100', !imagemLigada && 'opacity-0')} />
            {!imagemLigada && <VideoOff className="absolute inset-0 m-auto h-5 w-5 text-white/60" />}
          </div>}
          <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2">
            {souSoPlateia && <button type="button" onClick={() => setPasso('aviso')} className="flex h-11 items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-600 to-rose-600 px-4 text-sm font-bold active:scale-95"><Video className="h-5 w-5" /> Ligar a minha</button>}
            {!souSoPlateia && temSom && <button type="button" onClick={alternarSom} aria-label={somLigado ? 'Desligar o microfone' : 'Ligar o microfone'} className={cn(redondo, somLigado && 'bg-white text-black')}>{somLigado ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>}
            {!souSoPlateia && <button type="button" onClick={alternarImagem} aria-label={imagemLigada ? 'Esconder a minha câmera' : 'Mostrar a minha câmera'} className={cn(redondo, !imagemLigada && 'bg-white text-black')}>{imagemLigada ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</button>}
            {!souSoPlateia && <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className={redondo}><RefreshCw className="h-5 w-5" /></button>}
            <button type="button" onClick={() => setGrande((v) => !v)} aria-label={grande ? 'Diminuir o vídeo' : 'Aumentar o vídeo'} className={redondo}>{grande ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}</button>
            <button type="button" onClick={() => void encerrar()} className="flex h-11 items-center gap-1.5 rounded-full bg-red-600 px-4 text-sm font-bold active:scale-95"><PhoneOff className="h-5 w-5" /> Encerrar</button>
          </div>
          {denunciando && (
            <div className="absolute inset-0 z-10 flex flex-col gap-1.5 overflow-y-auto bg-black/90 p-3" role="dialog" aria-label="Denunciar">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">O que aconteceu?</p>
                <button type="button" onClick={() => setDenunciando(false)} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center"><X className="h-5 w-5" /></button>
              </div>
              {MOTIVOS.map((m) => <button key={m} type="button" onClick={() => void denunciar(m)} className="min-h-10 rounded-xl bg-white/10 px-3 py-2 text-left text-sm active:bg-white/20">{m}</button>)}
              <p className="text-[11px] text-white/60">A câmera desliga na hora e a equipe é avisada.</p>
            </div>
          )}
        </div>
      )}

      {passo !== 'nada' && (
        <div className="fixed inset-0 z-[9997] flex items-end justify-center bg-black/80 sm:items-center" role="dialog" aria-modal="true" aria-label="Câmera ao vivo">
          <div className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-gradient-to-b from-[#2a0010] to-black p-5 ring-1 ring-rose-500/40 sm:rounded-3xl"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)' }}>
            {passo === 'aviso' ? (
              <>
                <p className="text-lg font-black">🎥 Antes de ligar a câmera</p>
                <ul className="space-y-2.5 text-sm leading-snug">
                  {(vivo?.plateia || (!recebi && !vivo && podePlateia)) && <li>👀 {vivo?.plateia ? <><b>Quem espia pela porta vai ver vocês.</b></> : <>A porta está aberta: <b>quem espia vai ver vocês</b>. Para ficar só entre os dois, feche a porta antes.</>}</li>}
                  <li>🙈 <b>Não mostre o rosto</b> nem nada que identifique vocês.</li>
                  <li>📵 Não gravamos, mas <b>a outra pessoa pode filmar a tela</b>.</li>
                  <li>🛑 Encerre ou denuncie quando quiser.</li>
                  {!recebi && !souSoPlateia && <li>👀 A outra pessoa pode ligar a câmera também ou <b>só assistir</b>.</li>}
                  <li>🔞 Só maiores de 18, e só quem topou aparecer.</li>
                </ul>
                <button type="button" disabled={abrindo} onClick={() => void irParaPrevia()} className="min-h-12 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 font-bold active:scale-[0.98] disabled:opacity-60">{abrindo ? 'Abrindo a câmera…' : 'Entendi'}</button>
                <button type="button" onClick={desistir} className="min-h-11 text-sm text-white/70">Agora não</button>
              </>
            ) : (
              <>
                <p className="text-lg font-black">Confira antes de aparecer</p>
                <div className="relative overflow-hidden rounded-2xl bg-black">
                  <video ref={mostrarMinha} autoPlay muted playsInline className={cn('max-h-[45dvh] w-full object-contain', frente && '-scale-x-100')} />
                  <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60"><RefreshCw className="h-5 w-5" /></button>
                </div>
                <p className="text-sm text-white/80">Só você está vendo. O microfone começa <b>desligado</b>.</p>
                {/* Porta aberta = quem espia assiste (pedido do dono, 26/12/2026). Para ficar a dois, fecha a porta. */}
                {!vivo && podePlateia && <p className="text-sm font-semibold text-amber-200">👀 A porta está aberta: quem espia vai ver.</p>}
                <button type="button" disabled={enviando} onClick={() => void confirmar(!vivo && !!podePlateia)} className="min-h-12 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 font-bold active:scale-[0.98] disabled:opacity-60">{souSoPlateia ? 'Ligar a minha câmera 🔥' : recebi ? 'Entrar ao vivo 🔥' : 'Chamar para o ao vivo 🔥'}</button>
                <button type="button" onClick={desistir} className="min-h-11 text-sm text-white/70">Desistir</button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
