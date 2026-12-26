import { useEffect, useRef, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import apiClient from '@/utils/apiClient';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { assistir, type Assistencia } from '@/utils/plateia';

const MOTIVOS = ['Mostrou outra pessoa ou o rosto de alguém', 'Parece ser menor de idade', 'Fez algo que não pode aqui', 'Vídeo falso, não é a pessoa'];
/** Saiu da tela: segura um pouco (trocou de app rapidinho) e depois para de gastar internet. */
const OCULTO_MS = 20_000;

/** Vídeo ao vivo de alguém (exibição na sala ou câmera da cabine, para quem espia). */
export default function VerAoVivo({ id, nome, meuNome, onAcabou, className }: {
  id: string;
  nome: string;
  /** Marca d'água: se vazar, mostra de qual conta saiu. */
  meuNome?: string;
  onAcabou?: () => void;
  className?: string;
}) {
  const { on, off } = useSocket();
  const { toast } = useToast();
  const video = useRef<HTMLVideoElement | null>(null);
  const [fase, setFase] = useState<'abrindo' | 'vendo' | 'falhou' | 'acabou'>('abrindo');
  const [erro, setErro] = useState('');
  const [mudo, setMudo] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [denunciando, setDenunciando] = useState(false);
  const acabouRef = useRef(onAcabou);
  acabouRef.current = onAcabou;
  const fimRef = useRef<() => void>(() => {});

  useEffect(() => {
    const aoFim = (d: { id: string }) => { if (d.id === id) fimRef.current(); };
    on('casa.plateia.fim', aoFim);
    return () => off('casa.plateia.fim', aoFim);
  }, [id, on, off]);

  useEffect(() => {
    let vivo = true;
    let ligacao: Assistencia | null = null;
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const fim = () => { if (!vivo) return; ligacao?.parar(); setFase('acabou'); acabouRef.current?.(); };
    fimRef.current = fim;
    setFase('abrindo'); setErro('');
    const mostrar = (s: MediaStream) => {
      const el = video.current;
      if (!vivo || !el) return;
      el.srcObject = s;
      // O iPhone só toca com som depois de um toque: começa mudo e mostra "Ouvir".
      void Promise.resolve(el.play?.()).catch((e) => {
        if (e?.name !== 'NotAllowedError') return;
        el.muted = true; setMudo(true);
        void el.play()?.catch?.(() => {});
      });
    };
    assistir(id, mostrar, fim, () => !vivo)
      .then((l) => { ligacao = l; if (!vivo) l.parar(); else setFase((f) => (f === 'acabou' ? f : 'vendo')); })
      .catch((e: Error) => { if (vivo) { setErro(e.message); setFase((f) => (f === 'acabou' ? f : 'falhou')); } });
    const aoMudar = () => {
      clearTimeout(relogio);
      if (document.visibilityState === 'hidden') relogio = setTimeout(() => { if (vivo) { ligacao?.parar(); setErro('O vídeo pausou porque você saiu da tela.'); setFase('falhou'); } }, OCULTO_MS);
    };
    document.addEventListener('visibilitychange', aoMudar);
    return () => {
      vivo = false;
      clearTimeout(relogio);
      ligacao?.parar();
      document.removeEventListener('visibilitychange', aoMudar);
    };
  }, [id, tentativa]);

  const denunciar = async (motivo: string) => {
    setDenunciando(false);
    try {
      await apiClient.post(`/casa/plateia/${id}/denunciar`, { motivo });
      toast({ title: 'Denúncia enviada', description: 'O vídeo fechou para você e a equipe já foi avisada.' });
    } catch { toast({ title: 'Não foi possível agora.', variant: 'destructive' }); }
  };

  return (
    <div className={cn('relative overflow-hidden bg-black', className)} data-testid="ver-ao-vivo">
      <video ref={video} autoPlay playsInline className="h-full w-full object-contain" onContextMenu={(e) => e.preventDefault()} />
      {meuNome && (
        <div className="pointer-events-none absolute inset-0 flex select-none flex-col justify-around overflow-hidden" aria-hidden="true">
          {[0, 1, 2].map((i) => <p key={i} className={cn('whitespace-nowrap text-sm font-bold text-white/25 [text-shadow:0_0_3px_rgba(0,0,0,0.6)]', i === 1 ? 'text-right' : 'pl-6')}>visto por {meuNome} · NoSigilo</p>)}
        </div>
      )}
      <span className="absolute left-2 top-2 max-w-[60%] truncate rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-black">● {nome}</span>
      <button type="button" onClick={() => setDenunciando(true)} aria-label="Denunciar" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60"><Flag className="h-3.5 w-3.5" /></button>
      {mudo && fase === 'vendo' && (
        <button type="button" onClick={() => { const el = video.current; if (el) { el.muted = false; void el.play()?.catch?.(() => {}); } setMudo(false); }}
          className="absolute bottom-2 left-2 min-h-10 rounded-full bg-black/70 px-3 text-xs font-bold">🔊 Ouvir</button>
      )}
      {fase !== 'vendo' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 px-4 text-center text-sm">
          {fase === 'abrindo' && <><Loader2 className="h-6 w-6 animate-spin" />Abrindo o vídeo…</>}
          {fase === 'acabou' && <>O ao vivo terminou.</>}
          {fase === 'falhou' && <>{erro}<button type="button" onClick={() => setTentativa((n) => n + 1)} className="min-h-10 rounded-full bg-white/15 px-4 text-xs font-bold">Tentar de novo</button></>}
        </div>
      )}
      {denunciando && (
        <div className="absolute inset-0 z-10 flex flex-col gap-1.5 overflow-y-auto bg-black/90 p-3" role="dialog" aria-label="Denunciar">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">O que aconteceu?</p>
            <button type="button" onClick={() => setDenunciando(false)} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center"><X className="h-5 w-5" /></button>
          </div>
          {MOTIVOS.map((m) => <button key={m} type="button" onClick={() => void denunciar(m)} className="min-h-10 rounded-xl bg-white/10 px-3 py-2 text-left text-sm active:bg-white/20">{m}</button>)}
        </div>
      )}
    </div>
  );
}
