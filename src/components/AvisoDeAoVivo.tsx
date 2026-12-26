import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useSocket } from '@/contexts/SocketContext';
import { resolveServerUrl } from '@/utils/serverUrl';

type Aviso = { id: string; nome: string; avatar: string | null; sala: string; url: string };
const NA_TELA_MS = 60_000;

/**
 * Faixa para quem está no site, fora d'A Casa: alguém do mesmo estado, que a pessoa já
 * curtiu, está se exibindo agora. Só chega se quem se exibe escolheu avisar.
 */
export default function AvisoDeAoVivo({ escondido }: { escondido?: boolean }) {
  const { on, off } = useSocket();
  const navigate = useNavigate();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  useEffect(() => {
    const aoAviso = (d: Aviso) => setAviso(d);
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
  return (
    <div role="status" className="fixed inset-x-2 z-[70] mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-red-500/60 bg-zinc-950 p-2 text-white shadow-xl" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 4rem)' }}>
      <button type="button" onClick={() => { setAviso(null); navigate(aviso.url); }} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left active:opacity-80">
        {aviso.avatar
          ? <img src={resolveServerUrl(aviso.avatar)} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-red-500" />
          : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fuchsia-950 text-lg font-black ring-2 ring-red-500">{aviso.nome.trim().charAt(0).toUpperCase()}</span>}
        <span className="min-w-0 flex-1 text-sm leading-snug"><b className="block truncate">{aviso.nome} está ao vivo</b><span className="block text-xs text-white/70">Você curtiu esse perfil. {aviso.sala}, n'A Casa.</span></span>
        <span className="shrink-0 rounded-full bg-red-600 px-3 py-2 text-xs font-bold">Ver</span>
      </button>
      <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso" className="flex h-11 w-9 shrink-0 items-center justify-center text-white/70"><X className="h-4 w-4" /></button>
    </div>
  );
}
