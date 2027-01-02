import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Mic, MicOff, Minimize2, RefreshCw, X, Zap, ZapOff } from 'lucide-react';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import apiClient from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { publicar, type Publicacao } from '@/utils/plateia';
import { abrirCamera, EVENTO_CAMERA_DA_CABINE } from '@/components/AoVivoDaCabine';
import VerAoVivo from '@/components/VerAoVivo';
import { useMusicaBaixa } from '@/utils/musicaDaCasa';
import { ehCelular, ligarFlash, temFlash } from '@/utils/flash';
import { CampoDaLive, ComentariosDaLive, useConversaDaLive } from '@/components/ConversaDaLive';

export type Exibicao = { id: string; minha: boolean; dono: { id: string; nome: string; avatar: string | null; cat: string }; ate: number; assistindo: number; /** Quem se exibe foi para outra sala: não dá para chamar pra cabine. */ fora?: boolean };
const OCULTO_MS = 20_000;
/** Igual ao servidor (MAX_EXIBINDO_SALA): só para avisar antes de abrir a câmera. */
const MAX_EXIBINDO = 6;
const MINIATURA_MS = 10_000;
const MINI_L = 168, MINI_A = 224;

/** Foto pequena do vídeo (recorte do meio, em pé), para a miniatura que os outros veem. */
function tirarMiniatura(v: HTMLVideoElement | null): string | null {
  if (!v || !v.videoWidth || document.visibilityState === 'hidden') return null;
  const c = document.createElement('canvas');
  c.width = MINI_L; c.height = MINI_A;
  const escala = Math.max(MINI_L / v.videoWidth, MINI_A / v.videoHeight);
  const l = v.videoWidth * escala, a = v.videoHeight * escala;
  try {
    c.getContext('2d')!.drawImage(v, (MINI_L - l) / 2, (MINI_A - a) / 2, l, a);
    return c.toDataURL('image/jpeg', 0.6);
  } catch { return null; }
}

/**
 * "Me exibir ao vivo" na sala (backend: casaPlateia.ts): até 6 ao mesmo tempo.
 * Aviso → prévia → no ar. Quem está na sala vê as miniaturas, toca numa e ela abre grande
 * (um vídeo por vez), com o chat embaixo ou em tela cheia. Dá para comentar e
 * chamar para a cabine.
 *
 * Trocou de sala, entrou numa cabine ou voltou para a entrada: o ao vivo continua na sala onde
 * começou (pedido do dono, 02/01/2027), sem som e com um quadro sempre à vista, para ninguém
 * ficar no ar sem ver. Sair da página d'A Casa encerra.
 */
export default function ExibicaoDaSala({ sala, exibicoes, pedindo, onFecharPedido, soOlhando, onPrecisaAssinar, meuNome, naCabine, onChamar, onVideoAberto, abrirVivo, onVivoAberto, nomeDaSala, slot, onNoAr }: {
  /** null = na entrada d'A Casa, fora das salas. */
  sala: string | null;
  nomeDaSala?: string;
  /** Onde desenhar dentro da sala (o componente mora fora dela para não desligar na troca). Sem isto, desenha no lugar. */
  slot?: HTMLElement | null;
  onNoAr?: (noAr: boolean) => void;
  exibicoes: Exibicao[];
  pedindo: boolean;
  onFecharPedido: () => void;
  soOlhando: boolean;
  onPrecisaAssinar: () => void;
  meuNome?: string;
  naCabine: boolean;
  onChamar: (p: { id: string; nome: string }) => void;
  /** Vídeo na tela: a sala recolhe as faixas de cima para sobrar espaço para a conversa. */
  onVideoAberto?: (aberto: boolean) => void;
  /** Veio do aviso "está ao vivo": abre esse vídeo assim que ele aparecer na sala. */
  abrirVivo?: string | null;
  onVivoAberto?: () => void;
}) {
  const { on, off } = useSocket();
  const { toast } = useToast();
  const [passo, setPasso] = useState<'nada' | 'aviso' | 'previa' | 'entrando' | 'noar'>('nada');
  const [abrindo, setAbrindo] = useState(false);
  const [frente, setFrente] = useState(true);
  const [temSom, setTemSom] = useState(false);
  const [som, setSom] = useState(false);
  const [flash, setFlash] = useState(false);
  const [vendo, setVendo] = useState<string | null>(null);
  const [cheio, setCheio] = useState(false);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  /** Sala onde o ao vivo começou. */
  const [origem, setOrigem] = useState<{ id: string; nome: string } | null>(null);
  const [assistindoDeFora, setAssistindoDeFora] = useState<number | null>(null);
  const [ladoEsquerdo, setLadoEsquerdo] = useState(false);
  const minha = useRef<MediaStream | null>(null);
  const pub = useRef<Publicacao | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  /** Muda a cada parada: o que ainda estava conectando percebe e desiste. */
  const vez = useRef(0);

  const mostrarMinha = useCallback((el: HTMLVideoElement | null) => {
    video.current = el;
    if (el && el.srcObject !== minha.current) { el.srcObject = minha.current; void el.play?.()?.catch?.(() => {}); }
  }, []);
  const parar = useCallback((aviso?: string) => {
    const estava = !!minha.current;
    vez.current += 1;
    pub.current?.parar(); pub.current = null;
    minha.current?.getTracks().forEach((t) => t.stop()); minha.current = null;
    if (video.current) video.current.srcObject = null;
    setPasso('nada'); setSom(false); setTemSom(false); setAbrindo(false); setFlash(false);
    if (aviso && estava) toast({ title: aviso });
  }, [toast]);
  const pararRef = useRef(parar);
  pararRef.current = parar;
  const passoRef = useRef(passo);
  passoRef.current = passo;
  const noAr = passo === 'noar';
  /** No ar, mas olhando para outro lugar: outra sala, uma cabine ou a entrada. */
  const deFora = noAr && (naCabine || sala !== origem?.id);

  const minhaExibicao = exibicoes.find((x) => x.minha);
  const outras = exibicoes.filter((x) => !x.minha);
  const lotada = outras.length >= MAX_EXIBINDO;
  useEffect(() => {
    if (!pedindo) return;
    if (lotada) toast({ title: `Já tem ${MAX_EXIBINDO} ao vivo nesta sala. Sua vez já vem 😈` });
    else setPasso((p) => (p === 'nada' ? 'aviso' : p));
    onFecharPedido();
  }, [pedindo, onFecharPedido, lotada, toast]);
  // Saiu da página d'A Casa: desliga tudo. Só trocou de sala ou entrou numa cabine: quem já está
  // no ar continua; quem ainda estava na prévia ou conectando, para.
  useEffect(() => () => pararRef.current(), []);
  useEffect(() => { setVendo(null); if (passoRef.current !== 'noar' && passoRef.current !== 'nada') pararRef.current(); }, [sala, naCabine]);
  // Longe da sala, o que a pessoa fala é com outra gente: o microfone desliga.
  useEffect(() => {
    if (!deFora) return;
    minha.current?.getAudioTracks().forEach((t) => { t.enabled = false; });
    setSom(false);
  }, [deFora]);
  useEffect(() => { onNoAr?.(noAr); if (!noAr) { setOrigem(null); setAssistindoDeFora(null); } }, [noAr, onNoAr]);
  useEffect(() => {
    const aoFim = (d: { id: string }) => { if (pub.current?.id === d.id) pararRef.current('Seu ao vivo terminou.'); };
    const aoMinha = (d: { id: string; assistindo: number }) => { if (pub.current?.id === d.id) setAssistindoDeFora(d.assistindo); };
    // No iPhone só uma câmera abre por vez: a da cabine fica com a vez.
    const aoUsarCamera = () => pararRef.current('Seu ao vivo na sala terminou para abrir a câmera da cabine.');
    on('casa.plateia.fim', aoFim); on('casa.exibicao.minha', aoMinha);
    window.addEventListener(EVENTO_CAMERA_DA_CABINE, aoUsarCamera);
    return () => { off('casa.plateia.fim', aoFim); off('casa.exibicao.minha', aoMinha); window.removeEventListener(EVENTO_CAMERA_DA_CABINE, aoUsarCamera); };
  }, [on, off]);
  // Saiu da tela: a imagem some na hora; passou de 20 s, o ao vivo termina.
  useEffect(() => {
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const aoMudar = () => {
      clearTimeout(relogio);
      const oculto = document.visibilityState === 'hidden';
      minha.current?.getVideoTracks().forEach((t) => { t.enabled = !oculto; });
      if (oculto) {
        minha.current?.getAudioTracks().forEach((t) => { t.enabled = false; });
        setSom(false);
        void ligarFlash(minha.current?.getVideoTracks()[0], false); setFlash(false);
        relogio = setTimeout(() => pararRef.current('Seu ao vivo terminou porque você saiu da tela.'), OCULTO_MS);
      }
    };
    document.addEventListener('visibilitychange', aoMudar);
    return () => { clearTimeout(relogio); document.removeEventListener('visibilitychange', aoMudar); };
  }, []);

  const irParaPrevia = async () => {
    const minhaVez = vez.current;
    setAbrindo(true);
    try {
      const s = await abrirCamera(frente, true);
      if (minhaVez !== vez.current) { s.getTracks().forEach((t) => t.stop()); return; }
      minha.current = s;
      s.getAudioTracks().forEach((t) => { t.enabled = false; });
      setTemSom(s.getAudioTracks().length > 0);
      setPasso('previa');
    } catch {
      toast({ title: 'Não consegui abrir a câmera', description: 'Libere a câmera para o site nas configurações do navegador e tente de novo.', variant: 'destructive' });
      parar();
    } finally { setAbrindo(false); }
  };
  /** Devolve se trocou. A câmera nova começa com o flash apagado. */
  const trocarCamera = async (): Promise<boolean> => {
    const atual = minha.current;
    if (!atual) return false;
    const nova = !frente;
    // No celular só uma câmera abre por vez: solta a de agora antes.
    atual.getVideoTracks().forEach((t) => { t.stop(); atual.removeTrack(t); });
    const s = await abrirCamera(nova, false).catch(() => abrirCamera(frente, false).catch(() => null));
    const trilha = s?.getVideoTracks()[0];
    if (!trilha || minha.current !== atual) { trilha?.stop(); return false; }
    trilha.enabled = document.visibilityState !== 'hidden';
    atual.addTrack(trilha);
    pub.current?.trocarVideo(trilha);
    if (video.current) { video.current.srcObject = null; video.current.srcObject = atual; void video.current.play?.()?.catch?.(() => {}); }
    setFrente(nova);
    setFlash(false);
    return true;
  };
  // Flash só existe na câmera de trás: na da frente, o toque vira a câmera e já acende.
  const alternarFlash = async () => {
    const quer = frente ? true : !flash;
    if (frente && !(await trocarCamera())) return;
    if (await ligarFlash(minha.current?.getVideoTracks()[0], quer)) setFlash(quer);
    else toast({ title: 'Este aparelho não deixa ligar o flash pelo navegador 😕', description: 'A câmera de trás continua ligada: dá para usar a luz do ambiente.' });
  };
  const trilhaDeVideo = minha.current?.getVideoTracks()[0];
  const mostrarFlash = temFlash(trilhaDeVideo) || (frente && ehCelular());
  const botaoDoFlash = (classe: string) => mostrarFlash && (
    <button type="button" onClick={() => void alternarFlash()} aria-label={flash ? 'Apagar o flash' : 'Acender o flash'} aria-pressed={flash}
      className={cn(classe, flash && 'bg-amber-300 text-black')}>{flash ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}</button>
  );
  const entrarNoAr = async (avisar = false) => {
    const stream = minha.current;
    if (!stream || !sala) return;
    const minhaVez = vez.current;
    setPasso('entrando');
    try {
      const p = await publicar(stream, { sala }, () => pararRef.current('A conexão do ao vivo caiu.'), () => minhaVez !== vez.current, avisar);
      if (minhaVez !== vez.current) { p.parar(); return; }
      pub.current = p;
      // Trocou de câmera enquanto conectava: manda a de agora.
      const v = stream.getVideoTracks()[0];
      if (v) p.trocarVideo(v);
      setOrigem({ id: sala, nome: nomeDaSala ?? '' });
      setPasso('noar');
    } catch (e) {
      if (minhaVez !== vez.current) return;
      toast({ title: (e as Error).message, variant: 'destructive' });
      setPasso('previa');
    }
  };
  const alternarSom = () => {
    minha.current?.getAudioTracks().forEach((t) => { t.enabled = !som; });
    setSom(!som);
  };

  const vendo_ = soOlhando ? undefined : outras.find((x) => x.id === vendo);
  const conversa = useConversaDaLive(vendo_?.id ?? null);
  const minhaConversa = useConversaDaLive(noAr ? minhaExibicao?.id ?? null : null);
  const chegou = !!abrirVivo && !soOlhando && outras.some((x) => x.id === abrirVivo);
  useEffect(() => { if (chegou && abrirVivo) { setVendo(abrirVivo); onVivoAberto?.(); } }, [chegou, abrirVivo, onVivoAberto]);
  const miniaturas = outras.filter((x) => x !== vendo_);
  const noArAqui = noAr && !deFora;
  const videoAberto = noArAqui || !!vendo_;
  useMusicaBaixa(noAr && som, 'microfone');
  const assistindo = !!vendo_;
  // O vídeo fechou ou terminou: a próxima miniatura abre no tamanho normal.
  useEffect(() => { if (!assistindo) setCheio(false); }, [assistindo]);
  // Tela cheia: o "voltar" do celular só diminui o vídeo, não sai da Casa.
  useEffect(() => {
    if (!cheio) return;
    window.history.pushState({ ...window.history.state, videoCheio: true }, '');
    let voltou = false;
    const aoVoltar = () => { voltou = true; setCheio(false); };
    window.addEventListener('popstate', aoVoltar);
    return () => { window.removeEventListener('popstate', aoVoltar); if (!voltou && window.history.state?.videoCheio) window.history.back(); };
  }, [cheio]);
  // No ar: manda uma foto pequena a cada 10 s (é a miniatura que os outros veem).
  useEffect(() => {
    if (passo !== 'noar') return;
    const mandar = () => {
      const img = tirarMiniatura(video.current);
      if (img && pub.current) void apiClient.post(`/casa/plateia/${pub.current.id}/miniatura`, { img })?.catch?.(() => {});
    };
    const logo = setTimeout(mandar, 500);
    const t = setInterval(mandar, MINIATURA_MS);
    return () => { clearTimeout(logo); clearInterval(t); };
  }, [passo]);
  const quais = miniaturas.map((x) => x.id).join();
  useEffect(() => {
    if (!quais || soOlhando || naCabine || !sala) return;
    let vivo = true;
    const buscar = () => {
      if (document.visibilityState === 'hidden') return;
      void apiClient.get(`/casa/plateia/miniaturas/${sala}`)?.then((r) => { if (vivo) setFotos(r?.data?.fotos ?? {}); })?.catch(() => {});
    };
    buscar();
    // Quem acabou de entrar no ar manda a primeira foto em instantes.
    const logo = setTimeout(buscar, 2500);
    const t = setInterval(buscar, MINIATURA_MS);
    return () => { vivo = false; clearTimeout(logo); clearInterval(t); };
  }, [quais, soOlhando, naCabine, sala]);
  useEffect(() => { onVideoAberto?.(videoAberto); }, [videoAberto, onVideoAberto]);
  const redondo = 'flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white active:scale-95';

  const assistem = minhaExibicao?.assistindo ?? assistindoDeFora ?? 0;
  const quadro = deFora && createPortal(
    <div className={cn('fixed z-[9997] w-28 overflow-hidden rounded-2xl bg-black text-white shadow-2xl ring-2 ring-red-500', ladoEsquerdo ? 'left-2' : 'right-2')}
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 9rem)' }} data-testid="exibicao-de-fora">
      <button type="button" onClick={() => setLadoEsquerdo((v) => !v)} aria-label="Mudar o quadro de lado" className="relative block h-36 w-full">
        <video ref={mostrarMinha} autoPlay muted playsInline className={cn('h-full w-full object-cover', frente && '-scale-x-100')} />
        <span className="absolute left-1 top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-black leading-4">● AO VIVO</span>
        <span className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold leading-4">👀 {assistem}</span>
        {origem?.nome && <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-1 pb-0.5 pt-3 text-[10px] font-bold">{origem.nome}</span>}
      </button>
      <button type="button" onClick={() => parar()} className="h-11 w-full bg-red-600 text-sm font-bold active:bg-red-700">Encerrar</button>
    </div>,
    document.body,
  );

  const dentro = (
    <>
      {noArAqui && (
        <div className={cn('relative w-full shrink-0 overflow-hidden bg-black', vendo_ ? 'h-[20dvh]' : 'h-[34dvh]')} data-testid="minha-exibicao">
          <video ref={mostrarMinha} autoPlay muted playsInline className={cn('h-full w-full object-contain', frente && '-scale-x-100')} />
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-black">● VOCÊ ESTÁ AO VIVO</span>
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold">👀 {assistem} assistindo{minhaConversa.curtidas > 0 && ` · 💜 ${minhaConversa.curtidas}`}</span>
          <ComentariosDaLive conversa={minhaConversa} souDono className="bottom-14" />
          <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2">
            {temSom && <button type="button" onClick={alternarSom} aria-label={som ? 'Desligar o microfone' : 'Ligar o microfone'} className={cn(redondo, som && 'bg-white text-black')}>{som ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>}
            {botaoDoFlash(redondo)}
            <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className={redondo}><RefreshCw className="h-5 w-5" /></button>
            <button type="button" onClick={() => parar()} className="h-11 rounded-full bg-red-600 px-5 text-sm font-bold active:scale-95">Encerrar</button>
          </div>
        </div>
      )}
      {noArAqui && (!vendo_ || !!minhaConversa.respondendo) && <CampoDaLive conversa={minhaConversa} souDono />}

      {vendo_ && (
        <div className={cn(cheio ? 'fixed inset-0 z-[9994] flex flex-col bg-black text-white' : 'shrink-0 border-b border-red-500/40')}
          style={cheio ? { paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined} data-testid="video-aberto">
          <div className={cn('relative w-full', cheio ? 'min-h-0 flex-1' : noArAqui ? 'h-[26dvh]' : 'h-[34dvh]')}>
            <VerAoVivo key={vendo_.id} id={vendo_.id} nome={vendo_.dono.nome} meuNome={meuNome} className="h-full w-full" />
            <span className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">👀 {vendo_.assistindo} assistindo{conversa.curtidas > 0 && ` · 💜 ${conversa.curtidas}`}</span>
            <ComentariosDaLive conversa={conversa} souDono={false} className="bottom-2" />
            <button type="button" onClick={() => setCheio((v) => !v)} aria-label={cheio ? 'Diminuir o vídeo' : 'Vídeo em tela cheia'}
              className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 active:scale-95">{cheio ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}</button>
          </div>
          <CampoDaLive key={vendo_.id} conversa={conversa} souDono={false} nome={vendo_.dono.nome}>
            {!vendo_.fora && <button type="button" onClick={() => { setCheio(false); onChamar(vendo_.dono); }} aria-label="Chamar pra cabine" className="min-h-11 shrink-0 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-3 text-xs font-bold active:scale-95">🚪 Cabine</button>}
            <button type="button" onClick={() => setVendo(null)} aria-label="Fechar o vídeo" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
          </CampoDaLive>
        </div>
      )}

      {/* Quem está ao vivo agora, em miniatura: tocou, o vídeo abre grande. */}
      {miniaturas.length > 0 && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto overscroll-x-contain border-b border-red-500/40 bg-gradient-to-r from-red-950/70 to-fuchsia-950/50 px-3 py-2 [scrollbar-width:none]" data-testid="miniaturas">
          {miniaturas.map((x) => {
            const foto = soOlhando ? undefined : fotos[x.id];
            return (
              <button key={x.id} type="button" data-testid="card-exibicao" onClick={() => { if (soOlhando) onPrecisaAssinar(); else setVendo(x.id); }}
                aria-label={soOlhando ? `${x.dono.nome} está ao vivo. Assine pra ver` : `Assistir ${x.dono.nome} ao vivo`}
                className={cn('relative shrink-0 overflow-hidden rounded-xl bg-fuchsia-950 ring-2 ring-red-500 active:scale-95', videoAberto ? 'h-16 w-14' : 'h-32 w-24')}>
                {foto
                  ? <img src={foto} alt="" draggable={false} onContextMenu={(e) => e.preventDefault()} className="h-full w-full object-cover" />
                  : x.dono.avatar
                    ? <img src={resolveServerUrl(x.dono.avatar)} alt="" draggable={false} className={cn('h-full w-full object-cover', !soOlhando && 'opacity-70')} />
                    : <span className="flex h-full w-full items-center justify-center text-2xl font-black">{x.dono.nome.trim().charAt(0).toUpperCase()}</span>}
                <span className="absolute left-1 top-1 rounded-full bg-red-600 px-1.5 text-[9px] font-black leading-4">{videoAberto ? '●' : '● AO VIVO'}</span>
                {!videoAberto && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    {soOlhando
                      ? <span className="rounded-full bg-black/70 px-2 py-1 text-[10px] font-bold">🔒 Assine pra ver</span>
                      : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 pl-0.5 text-sm">▶</span>}
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-1 pb-0.5 pt-3 text-[10px] font-bold leading-tight">
                  {x.dono.nome}{!videoAberto && x.assistindo > 0 && <span className="font-normal text-white/80"> · 👀 {x.assistindo}</span>}
                </span>
              </button>
            );
          })}
          {miniaturas.length === 1 && !videoAberto && (
            <button type="button" onClick={() => { if (soOlhando) onPrecisaAssinar(); else setVendo(miniaturas[0].id); }} className="min-h-11 min-w-0 flex-1 text-left text-sm leading-snug"><b>{miniaturas[0].dono.nome}</b> está ao vivo 🔥<br /><span className="text-xs text-white/70">{soOlhando ? 'Assine pra ver.' : 'Toque pra assistir.'}</span></button>
          )}
        </div>
      )}

      {passo !== 'nada' && passo !== 'noar' && (
        <div className="fixed inset-0 z-[9995] flex items-end justify-center bg-black/80 text-white sm:items-center" role="dialog" aria-modal="true" aria-label="Me exibir ao vivo">
          <div className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-gradient-to-b from-[#2a0010] to-black p-5 ring-1 ring-rose-500/40 sm:rounded-3xl"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)' }}>
            {passo === 'aviso' ? (
              <>
                <p className="text-lg font-black">🎥 Antes de se exibir</p>
                <ul className="space-y-2.5 text-sm leading-snug">
                  <li>👀 <b>Quem está na sala pode assistir</b> e comentar.</li>
                  <li>📣 Quem está online e <b>procura o seu tipo de perfil</b> recebe um aviso.</li>
                  <li>🎥 Trocou de sala ou foi pra cabine? <b>Você continua no ar</b>, sem som, até tocar em Encerrar.</li>
                  <li>🙈 <b>Não mostre o rosto</b> nem nada que identifique vocês.</li>
                  <li>📵 Não gravamos, mas <b>alguém pode filmar a tela</b>.</li>
                  <li>🔞 Só maiores de 18, e só quem topou aparecer.</li>
                </ul>
                <button type="button" disabled={abrindo} onClick={() => void irParaPrevia()} className="min-h-12 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 font-bold active:scale-[0.98] disabled:opacity-60">{abrindo ? 'Abrindo a câmera…' : 'Entendi'}</button>
                <button type="button" onClick={() => parar()} className="min-h-11 text-sm text-white/70">Agora não</button>
              </>
            ) : (
              <>
                <p className="text-lg font-black">Confira antes de aparecer</p>
                <div className="relative overflow-hidden rounded-2xl bg-black">
                  <video ref={mostrarMinha} autoPlay muted playsInline className={cn('max-h-[45dvh] w-full object-contain', frente && '-scale-x-100')} />
                  {passo === 'previa' && botaoDoFlash('absolute bottom-2 right-16 flex h-11 w-11 items-center justify-center rounded-full bg-black/60')}
                  {passo === 'previa' && <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60"><RefreshCw className="h-5 w-5" /></button>}
                </div>
                <p className="text-sm text-white/80">Só você está vendo. O microfone começa <b>desligado</b>. Dura até 15 minutos.</p>
                <button type="button" disabled={passo === 'entrando'} onClick={() => void entrarNoAr()} className="min-h-12 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 font-bold active:scale-[0.98] disabled:opacity-60">{passo === 'entrando' ? 'Entrando no ar…' : 'Me exibir pra sala 🔥'}</button>
                {passo === 'previa' && (
                  <button type="button" onClick={() => void entrarNoAr(true)} className="min-h-12 rounded-2xl border border-rose-400/60 px-4 py-2 text-sm font-bold leading-snug active:scale-[0.98]">📣 Me exibir e avisar quem já me curtiu
                    <span className="block text-xs font-normal text-white/70">Chega para quem é do seu estado e está fora d'A Casa</span></button>
                )}
                <button type="button" onClick={() => parar()} className="min-h-11 text-sm text-white/70">Desistir</button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
  // `slot` ainda não montado (entrada d'A Casa): só o quadro aparece.
  return <>{slot === undefined ? dentro : slot && sala ? createPortal(dentro, slot) : null}{quadro}</>;
}
