import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useSocket } from '@/contexts/SocketContext';
import { cn } from '@/lib/utils';
import { resolveServerUrl } from '@/utils/serverUrl';

type Aviso = { id: string; nome: string; avatar: string | null; sala: string; url: string; motivo?: 'curtiu' | 'procura' };
const NA_TELA_MS = 60_000;

/**
 * Faixa "Fulano está ao vivo": alguém que a pessoa já curtiu (se quem se exibe escolheu
 * avisar) ou do tipo de perfil que ela procura. Aparece no site todo e, com `naCasa`, também
 * dentro das salas. O que chega enquanto está escondida não fica guardado para depois.
 */
export default function AvisoDeAoVivo({ escondido, naCasa }: { escondido?: boolean; naCasa?: boolean }) {
  const { on, off } = useSocket();
  const navigate = useNavigate();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const escondidoRef = useRef(escondido);
  escondidoRef.current = escondido;
  useEffect(() => {
    const aoAviso = (d: Aviso) => { if (!escondidoRef.current) setAviso(d); };
    const aoFim = (d: { id: string }) => setAviso((a) => (a?.id === d.id ? null : a));
    on('casa.vivo.aviso', aoAviso); on('casa.vivo.fim', aoFim);
    return () => { off('casa.vivo.aviso', aoAviso); off('casa.vivo.fim', aoFim); };
  }, [on, off]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), NA_TELA_MS);
    return () => clearTimeout(t);
  }, [aviso]);
  if (!aviso || escondido) return null;
  const faixa = (
    <div role="status" className={cn('fixed inset-x-2 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-red-500/60 bg-zinc-950 p-2 text-white shadow-xl', naCasa ? 'z-[9992]' : 'z-[70]')} style={{ top: 'calc(env(safe-area-inset-top, 0px) + 4rem)' }}>
      <button type="button" onClick={() => { setAviso(null); navigate(aviso.url); }} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left active:opacity-80">
        {aviso.avatar
          ? <img src={resolveServerUrl(aviso.avatar)} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-red-500" />
          : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fuchsia-950 text-lg font-black ring-2 ring-red-500">{aviso.nome.trim().charAt(0).toUpperCase()}</span>}
        <span className="min-w-0 flex-1 text-sm leading-snug"><b className="block truncate">{aviso.nome} está ao vivo</b><span className="block text-xs text-white/70">{aviso.motivo === 'procura' ? 'Se exibindo agora.' : 'Você curtiu esse perfil.'} {aviso.sala}, n'A Casa.</span></span>
        <span className="shrink-0 rounded-full bg-red-600 px-3 py-2 text-xs font-bold">Ver</span>
      </button>
      <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso" className="flex h-11 w-9 shrink-0 items-center justify-center text-white/70"><X className="h-4 w-4" /></button>
    </div>
  );
  // A sala é desenhada direto na página e esconde a entrada: a faixa também vai para lá.
  return naCasa ? createPortal(faixa, document.body) : faixa;
}
