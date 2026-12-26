import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, RefreshCw, X } from 'lucide-react';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { resolveServerUrl } from '@/utils/serverUrl';
import { publicar, type Publicacao } from '@/utils/plateia';
import { abrirCamera } from '@/components/AoVivoDaCabine';
import VerAoVivo from '@/components/VerAoVivo';

export type Exibicao = { id: string; minha: boolean; dono: { id: string; nome: string; avatar: string | null; cat: string }; ate: number; assistindo: number };
const OCULTO_MS = 20_000;

/**
 * "Me exibir ao vivo" na sala (backend: casaPlateia.ts): uma pessoa ou casal por vez.
 * Aviso → prévia → no ar. Quem está na sala toca em Assistir, comenta no chat e pode
 * chamar para a cabine. Entrou numa cabine, a exibição termina (ninguém fica no ar sem ver).
 */
export default function ExibicaoDaSala({ sala, exibicao, pedindo, onFecharPedido, soOlhando, onPrecisaAssinar, meuNome, naCabine, onChamar, onVideoAberto }: {
  sala: string;
  exibicao: Exibicao | null;
  pedindo: boolean;
  onFecharPedido: () => void;
  soOlhando: boolean;
  onPrecisaAssinar: () => void;
  meuNome?: string;
  naCabine: boolean;
  onChamar: (p: { id: string; nome: string }) => void;
  /** Vídeo na tela: a sala recolhe as faixas de cima para sobrar espaço para a conversa. */
  onVideoAberto?: (aberto: boolean) => void;
}) {
  const { on, off } = useSocket();
  const { toast } = useToast();
  const [passo, setPasso] = useState<'nada' | 'aviso' | 'previa' | 'entrando' | 'noar'>('nada');
  const [abrindo, setAbrindo] = useState(false);
  const [frente, setFrente] = useState(true);
  const [temSom, setTemSom] = useState(false);
  const [som, setSom] = useState(false);
  const [vendo, setVendo] = useState<string | null>(null);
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
    setPasso('nada'); setSom(false); setTemSom(false); setAbrindo(false);
    if (aviso && estava) toast({ title: aviso });
  }, [toast]);
  const pararRef = useRef(parar);
  pararRef.current = parar;

  useEffect(() => { if (pedindo) { setPasso((p) => (p === 'nada' ? 'aviso' : p)); onFecharPedido(); } }, [pedindo, onFecharPedido]);
  // Trocou de sala ou saiu da Casa: desliga tudo.
  useEffect(() => () => pararRef.current(), [sala]);
  useEffect(() => { setVendo(null); }, [sala]);
  useEffect(() => { if (naCabine) { setVendo(null); pararRef.current('Seu ao vivo na sala terminou porque você foi pra cabine.'); } }, [naCabine]);
  useEffect(() => {
    const aoFim = (d: { id: string }) => { if (pub.current?.id === d.id) pararRef.current('Seu ao vivo terminou.'); };
    on('casa.plateia.fim', aoFim);
    return () => off('casa.plateia.fim', aoFim);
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
  const trocarCamera = async () => {
    const atual = minha.current;
    if (!atual) return;
    const nova = !frente;
    // No celular só uma câmera abre por vez: solta a de agora antes.
    atual.getVideoTracks().forEach((t) => { t.stop(); atual.removeTrack(t); });
    const s = await abrirCamera(nova, false).catch(() => abrirCamera(frente, false).catch(() => null));
    const trilha = s?.getVideoTracks()[0];
    if (!trilha || minha.current !== atual) { trilha?.stop(); return; }
    trilha.enabled = document.visibilityState !== 'hidden';
    atual.addTrack(trilha);
    pub.current?.trocarVideo(trilha);
    if (video.current) { video.current.srcObject = null; video.current.srcObject = atual; void video.current.play?.()?.catch?.(() => {}); }
    setFrente(nova);
  };
  const entrarNoAr = async () => {
    const stream = minha.current;
    if (!stream) return;
    const minhaVez = vez.current;
    setPasso('entrando');
    try {
      const p = await publicar(stream, { sala }, () => pararRef.current('A conexão do ao vivo caiu.'), () => minhaVez !== vez.current);
      if (minhaVez !== vez.current) { p.parar(); return; }
      pub.current = p;
      // Trocou de câmera enquanto conectava: manda a de agora.
      const v = stream.getVideoTracks()[0];
      if (v) p.trocarVideo(v);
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

  const dono = exibicao?.dono;
  const assistindo = !!exibicao && !exibicao.minha && vendo === exibicao.id && !soOlhando;
  const videoAberto = passo === 'noar' || assistindo;
  useEffect(() => { onVideoAberto?.(videoAberto); }, [videoAberto, onVideoAberto]);
  const redondo = 'flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white active:scale-95';

  return (
    <>
      {passo === 'noar' && (
        <div className="relative h-[34dvh] w-full shrink-0 overflow-hidden bg-black" data-testid="minha-exibicao">
          <video ref={mostrarMinha} autoPlay muted playsInline className={cn('h-full w-full object-contain', frente && '-scale-x-100')} />
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-black">● VOCÊ ESTÁ AO VIVO</span>
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold">👀 {exibicao?.minha ? exibicao.assistindo : 0} assistindo</span>
          <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2">
            {temSom && <button type="button" onClick={alternarSom} aria-label={som ? 'Desligar o microfone' : 'Ligar o microfone'} className={cn(redondo, som && 'bg-white text-black')}>{som ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>}
            <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className={redondo}><RefreshCw className="h-5 w-5" /></button>
            <button type="button" onClick={() => parar()} className="h-11 rounded-full bg-red-600 px-5 text-sm font-bold active:scale-95">Encerrar</button>
          </div>
        </div>
      )}

      {exibicao && !exibicao.minha && dono && (assistindo ? (
        <div className="shrink-0 border-b border-red-500/40">
          <VerAoVivo id={exibicao.id} nome={dono.nome} meuNome={meuNome} className="h-[34dvh] w-full" />
          <div className="flex items-center gap-2 bg-black/50 px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate text-xs text-white/70">👀 {exibicao.assistindo} assistindo · comente no chat</span>
            <button type="button" onClick={() => onChamar(dono)} className="min-h-10 shrink-0 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-3 text-xs font-bold active:scale-95">🚪 Chamar pra cabine</button>
            <button type="button" onClick={() => setVendo(null)} aria-label="Fechar o vídeo" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => { if (soOlhando) onPrecisaAssinar(); else setVendo(exibicao.id); }}
          className="flex w-full shrink-0 items-center gap-2.5 border-b border-red-500/40 bg-gradient-to-r from-red-700/50 to-fuchsia-800/40 px-3 py-2 text-left active:bg-red-700/60" data-testid="card-exibicao">
          {dono.avatar
            ? <img src={resolveServerUrl(dono.avatar)} alt="" draggable={false} className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-red-500" />
            : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fuchsia-900 text-sm font-bold ring-2 ring-red-500">{dono.nome.trim().charAt(0).toUpperCase()}</span>}
          <span className="min-w-0 flex-1 truncate text-sm"><b>{dono.nome}</b> está ao vivo 🔥</span>
          <span className="shrink-0 rounded-full bg-red-600 px-3 py-2 text-xs font-bold">{soOlhando ? 'Assine pra ver' : '▶ Assistir'}</span>
        </button>
      ))}

      {passo !== 'nada' && passo !== 'noar' && (
        <div className="fixed inset-0 z-[9995] flex items-end justify-center bg-black/80 text-white sm:items-center" role="dialog" aria-modal="true" aria-label="Me exibir ao vivo">
          <div className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-gradient-to-b from-[#2a0010] to-black p-5 ring-1 ring-rose-500/40 sm:rounded-3xl"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)' }}>
            {passo === 'aviso' ? (
              <>
                <p className="text-lg font-black">🎥 Antes de se exibir</p>
                <ul className="space-y-2.5 text-sm leading-snug">
                  <li>👀 <b>Quem está na sala pode assistir</b> e comentar.</li>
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
                  {passo === 'previa' && <button type="button" onClick={() => void trocarCamera()} aria-label="Trocar de câmera" className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60"><RefreshCw className="h-5 w-5" /></button>}
                </div>
                <p className="text-sm text-white/80">Só você está vendo. O microfone começa <b>desligado</b>. Dura até 15 minutos.</p>
                <button type="button" disabled={passo === 'entrando'} onClick={() => void entrarNoAr()} className="min-h-12 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 font-bold active:scale-[0.98] disabled:opacity-60">{passo === 'entrando' ? 'Entrando no ar…' : 'Me exibir pra sala 🔥'}</button>
                <button type="button" onClick={() => parar()} className="min-h-11 text-sm text-white/70">Desistir</button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
