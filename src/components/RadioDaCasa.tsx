import { useCallback, useEffect, useRef, useState } from 'react';
import { Music2, Radio, Volume1, Volume2, VolumeX } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import BotaoSomDaCasa from '@/components/BotaoSomDaCasa';
import BotaoEfeitosDaCasa from '@/components/BotaoEfeitosDaCasa';
import apiClient from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { cn } from '@/lib/utils';
import { aplicarVolume, useFatorDaMusica } from '@/utils/musicaDaCasa';

/**
 * Rádio d'A Casa: todo mundo ouve a mesma faixa no mesmo ponto (o servidor diz
 * qual faixa e em que segundo). Começa tocando ao entrar (o clique em "Entrar"
 * já libera o som); se o celular barrar, o primeiro toque na tela liga. O volume
 * e o "mudo" de cada pessoa ficam guardados.
 */
type Tocando = { id: string; titulo: string; artista: string; url: string; duracao: number; offset: number };

const CHAVE_VOLUME = 'nosigilo:casa-volume';
const CHAVE_LIGADO = 'nosigilo:casa-som';

function ler(chave: string, padrao: string) {
  try { return localStorage.getItem(chave) ?? padrao; } catch { return padrao; }
}
function gravar(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor); } catch { /* modo restrito */ }
}

// Um só elemento de áudio para a Casa inteira: o celular libera o som por elemento,
// então a música liberada na entrada continua liberada ao entrar numa sala.
let audioUnico: HTMLAudioElement | null = null;
function audioDaCasa() {
  if (!audioUnico) {
    audioUnico = new Audio();
    audioUnico.preload = 'auto';
  }
  return audioUnico;
}

/** No cabeçalho, a rádio abre os detalhes da faixa e o controle de som. */
export default function RadioDaCasa({ compacto = false }: { compacto?: boolean } = {}) {
  const audio = useRef<HTMLAudioElement>(audioDaCasa());
  const [tocando, setTocando] = useState<Tocando | null>(null);
  // Som ligado por padrão ao entrar na Casa; só fica mudo para quem silenciou antes.
  const [ligado, setLigado] = useState(() => ler(CHAVE_LIGADO, '1') === '1');
  const [volume, setVolume] = useState(() => Number(ler(CHAVE_VOLUME, '0.6')) || 0.6);
  const [bloqueado, setBloqueado] = useState(false);
  const [mostrarVolume, setMostrarVolume] = useState(false);
  /** Com um ao vivo aberto a música abaixa sozinha, sem mexer no volume guardado. */
  const fator = useFatorDaMusica();

  const sintonizar = useCallback(async (soSeMudou = false) => {
    try {
      const pedidoEm = Date.now();
      const { data } = await apiClient.get('/casa/radio');
      const t: Tocando | null = data?.tocando ?? null;
      setTocando(t);
      const el = audio.current;
      if (!el || !t) return;
      const atraso = (Date.now() - pedidoEm) / 2000;
      const alvo = Math.min(t.offset + atraso, Math.max(0, t.duracao - 0.5));
      const src = resolveServerUrl(t.url);
      const mesmaFaixa = el.src.endsWith(t.url);
      // Conferência periódica: só mexe se a faixa mudou (ex.: vinheta de fechamento)
      // ou se o áudio daqui ficou mais de 3s fora do tempo da Casa.
      if (soSeMudou && mesmaFaixa && Math.abs(el.currentTime - alvo) < 3) return;
      if (!mesmaFaixa) el.src = src;
      const posicionar = () => { try { el.currentTime = alvo; } catch { /* ainda carregando */ } };
      if (el.readyState >= 1) posicionar(); else el.addEventListener('loadedmetadata', posicionar, { once: true });
      if (ligado) {
        el.play().then(() => setBloqueado(false)).catch(() => setBloqueado(true));
      }
    } catch { /* sem rádio agora */ }
  }, [ligado]);

  useEffect(() => { void sintonizar(); }, [sintonizar]);
  useEffect(() => {
    const el = audio.current;
    el.onended = () => { void sintonizar(); };
    return () => { el.onended = null; };
  }, [sintonizar]);
  useEffect(() => {
    const t = setInterval(() => { void sintonizar(true); }, 20_000);
    return () => clearInterval(t);
  }, [sintonizar]);
  useEffect(() => {
    if (audio.current) aplicarVolume(audio.current, volume, fator);
  }, [volume, fator]);
  useEffect(() => { gravar(CHAVE_VOLUME, String(volume)); }, [volume]);
  useEffect(() => {
    gravar(CHAVE_LIGADO, ligado ? '1' : '0');
    const el = audio.current;
    if (!el) return;
    if (!ligado) el.pause();
  }, [ligado]);
  // Voltou para a aba: ressincroniza (o celular pausa o áudio em segundo plano).
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') void sintonizar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [sintonizar]);
  useEffect(() => () => { audio.current?.pause(); }, []);
  // O navegador barrou o som (iPhone, por exemplo): o primeiro toque em qualquer
  // lugar da tela libera, sem precisar achar o botão.
  useEffect(() => {
    if (!ligado || !bloqueado) return;
    const liberar = () => { audio.current?.play().then(() => setBloqueado(false)).catch(() => {}); };
    const eventos = ['pointerdown', 'touchend', 'keydown'] as const;
    eventos.forEach((e) => document.addEventListener(e, liberar, { once: true }));
    return () => eventos.forEach((e) => document.removeEventListener(e, liberar));
  }, [ligado, bloqueado]);

  const alternar = () => {
    const novo = !(ligado && !bloqueado);
    setLigado(novo);
    if (novo) {
      // Toque do usuário: o celular libera o som aqui.
      audio.current?.play().then(() => setBloqueado(false)).catch(() => setBloqueado(true));
      void sintonizar();
    }
  };

  const somAtivo = ligado && !bloqueado;
  const IconeVolume = !somAtivo || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  if (compacto) return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Rádio da Casa: ver música atual"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-fuchsia-300/40 bg-black/35 px-3 text-xs font-semibold text-white">
          <Radio aria-hidden="true" className="h-4 w-4 text-fuchsia-300" /> <span className="hidden sm:inline">Rádio</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} aria-label="Rádio da Casa" className="z-[9992] max-w-[calc(100vw-24px)]">
        <p className="text-xs font-semibold text-muted-foreground">Rádio da Casa{tocando && ' · Tocando agora'}</p>
        <div aria-live="polite" className="mt-1 break-words">
          <p className="font-semibold">{tocando?.titulo || 'Nenhuma faixa disponível no momento.'}</p>
          {tocando?.artista && <p className="text-sm text-muted-foreground">{tocando.artista}</p>}
        </div>
        {tocando && <button type="button" onClick={alternar} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm">
          <IconeVolume aria-hidden="true" className="h-4 w-4" />{somAtivo ? 'Silenciar música' : 'Ligar o som'}
        </button>}
      </PopoverContent>
    </Popover>
  );
  return (
    <div className={cn('flex items-center gap-2 border-b border-white/10 bg-black/40 px-3 py-1.5', !tocando && 'hidden')}>
      {tocando && (<>
      <Music2 className={cn('h-4 w-4 shrink-0 text-fuchsia-300', somAtivo && 'animate-pulse')} />
      <p className="min-w-0 flex-1 truncate text-[11px] text-white/80">
        <b className="text-white">{tocando.titulo}</b>{tocando.artista ? ` · ${tocando.artista}` : ''}
      </p>
      {mostrarVolume && somAtivo && (
        <input
          type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          className="w-24 accent-fuchsia-500" aria-label="Volume da música"
        />
      )}
      {somAtivo ? (
        <>
          <button type="button" onClick={() => setMostrarVolume((v) => !v)} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Ajustar volume">
            <IconeVolume className="h-4 w-4" />
          </button>
          <button type="button" onClick={alternar} className="rounded-full px-2 py-1 text-[11px] text-white/70 hover:bg-white/10">Silenciar</button>
          <BotaoSomDaCasa />
        </>
      ) : (
        <button type="button" onClick={alternar} className="rounded-full bg-fuchsia-600 px-3 py-1 text-[11px] font-semibold text-white">
          🔊 Ligar o som
        </button>
      )}
      <BotaoEfeitosDaCasa />
      </>)}
    </div>
  );
}
