import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import apiClient from '@/utils/apiClient';
import { PHOTO_REACTIONS, REACTION_EMOJI, type PhotoReaction } from '@/lib/reactions';

export type Comentario = {
  id: string; autor: { id: string; nome: string; avatar: string | null }; texto: string;
  resposta?: { id: string; nome: string; trecho: string };
  doDono: boolean; meu: boolean; reacoes: { id: PhotoReaction; n: number }[]; minhaReacao: PhotoReaction | null; donoReagiu: PhotoReaction | null;
};
type Coracao = { chave: number; x: number; emoji: string };
const MAX_NA_TELA = 40;
const CORACAO_MS = 1800;

/** Conversa e curtidas de um ao vivo da sala (backend: casaPlateia.ts). Não fica guardada. */
export function useConversaDaLive(id: string | null) {
  const { on, off } = useSocket();
  const { toast } = useToast();
  const [comentarios, setComentarios] = useState<Comentario[]>([]);
  const [curtidas, setCurtidas] = useState(0);
  const [coracoes, setCoracoes] = useState<Coracao[]>([]);
  const [respondendo, setRespondendo] = useState<Comentario | null>(null);
  const chave = useRef(0);
  /** Toques juntados: várias reações seguidas vão num pedido só. */
  const guardados = useRef(new Map<PhotoReaction, number>());
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);

  const soltar = useCallback((n: number, reacao: PhotoReaction) => {
    const novos = Array.from({ length: Math.min(n, 5) }, () => ({ chave: ++chave.current, x: Math.round(Math.random() * 28), emoji: REACTION_EMOJI[reacao] ?? '💜' }));
    setCoracoes((c) => [...c, ...novos].slice(-20));
    setTimeout(() => setCoracoes((c) => c.filter((x) => !novos.includes(x))), CORACAO_MS);
  }, []);
  const erro = useCallback((e: unknown) => {
    toast({ title: (e as any)?.response?.data?.message || 'Não foi agora. Tente de novo.' });
  }, [toast]);
  const mandar = useCallback((acao: string, corpo: object) => apiClient.post(`/casa/plateia/${id}/${acao}`, corpo), [id]);

  useEffect(() => {
    setComentarios([]); setCurtidas(0); setCoracoes([]); setRespondendo(null);
    guardados.current.clear();
    if (!id) return;
    let vivo = true;
    const juntar = (lista: Comentario[], c: Comentario) => (lista.some((x) => x.id === c.id) ? lista.map((x) => (x.id === c.id ? c : x)) : [...lista, c].slice(-MAX_NA_TELA));
    const aoComentario = (d: { id: string; comentario: Comentario }) => { if (d.id === id) setComentarios((l) => juntar(l, d.comentario)); };
    const aoCoracao = (d: { id: string; curtidas: number; n: number; reacao: PhotoReaction }) => { if (d.id === id) { setCurtidas((v) => Math.max(v, d.curtidas)); soltar(d.n, d.reacao); } };
    const aoApagado = (d: { id: string; comentarios: string[] }) => {
      if (d.id !== id) return;
      setComentarios((l) => l.filter((x) => !d.comentarios.includes(x.id)));
      setRespondendo((r) => (r && d.comentarios.includes(r.id) ? null : r));
    };
    on('casa.plateia.comentario', aoComentario); on('casa.plateia.reacao', aoCoracao); on('casa.plateia.apagado', aoApagado);
    void apiClient.get(`/casa/plateia/${id}/conversa`)?.then((r) => {
      if (!vivo || !Array.isArray(r?.data?.comentarios)) return;
      setCurtidas((v) => Math.max(v, Number(r.data.curtidas) || 0));
      // O que chegou ao vivo enquanto carregava é mais novo: vale o de lá.
      setComentarios((l) => [...(r.data.comentarios as Comentario[]).filter((c) => !l.some((x) => x.id === c.id)), ...l].slice(-MAX_NA_TELA));
    })?.catch(() => {});
    return () => {
      vivo = false;
      if (relogio.current) { clearTimeout(relogio.current); relogio.current = null; }
      off('casa.plateia.comentario', aoComentario); off('casa.plateia.reacao', aoCoracao); off('casa.plateia.apagado', aoApagado);
    };
  }, [id, on, off, soltar]);

  const comentar = useCallback(async (texto: string): Promise<boolean> => {
    try {
      await mandar('comentar', { texto, ...(respondendo ? { respostaA: respondendo.id } : {}) });
      setRespondendo(null);
      return true;
    } catch (e) { erro(e); return false; }
  }, [mandar, respondendo, erro]);
  const reagir = useCallback((reacao: PhotoReaction) => {
    guardados.current.set(reacao, Math.min(10, (guardados.current.get(reacao) ?? 0) + 1));
    if (relogio.current) return;
    relogio.current = setTimeout(() => {
      relogio.current = null;
      const juntas = [...guardados.current];
      guardados.current.clear();
      for (const [qual, n] of juntas) void mandar('reagir', { reacao: qual, n })?.catch?.(erro);
    }, 500);
  }, [mandar, erro]);
  const noComentario = useCallback((acao: 'reagir-comentario' | 'apagar-comentario' | 'tirar', c: Comentario, reacao?: PhotoReaction) => { void mandar(acao, { comentarioId: c.id, ...(reacao ? { reacao } : {}) })?.catch?.(erro); }, [mandar, erro]);

  return { comentarios, curtidas, coracoes, respondendo, setRespondendo, comentar, reagir, noComentario };
}
export type Conversa = ReturnType<typeof useConversaDaLive>;

/** Comentários por cima do vídeo. Tocar num deles abre responder, curtir e, para quem se exibe, apagar e tirar da live. */
export function ComentariosDaLive({ conversa, souDono, className }: { conversa: Conversa; souDono: boolean; className?: string }) {
  const [aberto, setAberto] = useState<Comentario | null>(null);
  const [tirando, setTirando] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const { comentarios, coracoes } = conversa;
  const ultimo = comentarios[comentarios.length - 1]?.id;
  useEffect(() => { const el = lista.current; if (el) el.scrollTop = el.scrollHeight; }, [ultimo]);
  const fechar = () => { setAberto(null); setTirando(false); };
  const agora = aberto ? comentarios.find((c) => c.id === aberto.id) : undefined;
  const item = 'min-h-12 rounded-2xl bg-white/10 px-4 text-left text-sm font-semibold active:bg-white/20';

  return (
    <>
      <div className={cn('pointer-events-none absolute left-2 right-16 flex max-h-[45%] flex-col', className)}>
        <div ref={lista} aria-live="polite" data-testid="comentarios" className="pointer-events-auto space-y-1 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_16px)] [scrollbar-width:none]">
          {comentarios.length > 0 && <div className="h-3" />}
          {comentarios.map((c) => (
            <button key={c.id} type="button" onClick={() => setAberto(c)} className="block w-fit max-w-full rounded-2xl bg-black/50 px-2.5 py-1 text-left text-[13px] leading-snug active:bg-black/70">
              {c.resposta && <span className="block truncate text-[11px] text-white/60">↩ {c.resposta.nome}: {c.resposta.trecho}</span>}
              <b className={c.doDono ? 'text-amber-300' : 'text-fuchsia-300'}>{c.doDono ? `🎥 ${c.autor.nome}` : c.autor.nome}</b>{' '}
              <span className="break-words">{c.texto}</span>
              {c.reacoes.length > 0 && <span className="ml-1.5 whitespace-nowrap text-[11px] text-white/80">{c.reacoes.map((r) => `${REACTION_EMOJI[r.id]}${r.n > 1 ? r.n : ''}`).join(' ')}</span>}
              {c.donoReagiu && !c.doDono && <span className="block text-[11px] font-semibold text-amber-300">{REACTION_EMOJI[c.donoReagiu]} de quem está ao vivo</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-14 right-2 h-40 w-14 overflow-hidden" aria-hidden="true">
        {coracoes.map((c) => <span key={c.chave} className="absolute bottom-0 text-2xl motion-safe:animate-[coracao-da-live_1.8s_ease-out_forwards]" style={{ left: c.x }}>{c.emoji}</span>)}
      </div>
      {agora && (
        <div className="fixed inset-0 z-[9996] flex items-end justify-center bg-black/60 sm:items-center" onClick={fechar}>
          <div role="dialog" aria-modal="true" aria-label={`Comentário de ${agora.autor.nome}`} onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col gap-2 rounded-t-3xl bg-zinc-900 p-4 text-white sm:rounded-3xl" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
            <p className="line-clamp-3 px-1 pb-1 text-sm text-white/80"><b className="text-white">{agora.autor.nome}</b> {agora.texto}</p>
            {tirando ? (
              <>
                <p className="px-1 text-sm">Tirar {agora.autor.nome} deste ao vivo? A pessoa para de ver você e não é avisada do motivo.</p>
                <button type="button" className="min-h-12 rounded-2xl bg-red-600 px-4 text-sm font-bold" onClick={() => { conversa.noComentario('tirar', agora); fechar(); }}>Tirar do ao vivo</button>
                <button type="button" className={item} onClick={() => setTirando(false)}>Voltar</button>
              </>
            ) : (
              <>
                {!agora.meu && <button type="button" className={item} onClick={() => { conversa.setRespondendo(agora); fechar(); }}>↩ Responder</button>}
                <div className="flex justify-between gap-1 py-1">
                  {PHOTO_REACTIONS.map((r) => (
                    <button key={r.id} type="button" aria-label={`Reagir com ${r.emoji}`} aria-pressed={agora.minhaReacao === r.id} onClick={() => { conversa.noComentario('reagir-comentario', agora, r.id); fechar(); }}
                      className={cn('flex h-12 w-12 items-center justify-center rounded-full text-2xl active:scale-90', agora.minhaReacao === r.id ? 'bg-primary/40 ring-1 ring-primary' : 'bg-white/10')}>{r.emoji}</button>
                  ))}
                </div>
                {(souDono || agora.meu) && <button type="button" className={item} onClick={() => { conversa.noComentario('apagar-comentario', agora); fechar(); }}>🗑️ Apagar comentário</button>}
                {souDono && !agora.meu && <button type="button" className={cn(item, 'text-red-300')} onClick={() => setTirando(true)}>🚫 Tirar do ao vivo</button>}
                <button type="button" className="min-h-11 text-sm text-white/60" onClick={fechar}>Fechar</button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Campo de comentar com as reações do feed (quem assiste) ou só o de responder (quem se exibe). */
export function CampoDaLive({ conversa, souDono, nome, children }: { conversa: Conversa; souDono: boolean; nome?: string; children?: React.ReactNode }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [reacoes, setReacoes] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const { respondendo, setRespondendo } = conversa;
  useEffect(() => { if (respondendo) campo.current?.focus(); }, [respondendo]);
  const enviar = async () => {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    if (await conversa.comentar(t)) setTexto('');
    setEnviando(false);
  };
  return (
    <div className="relative shrink-0 bg-black/60 px-3 py-1.5">
      {reacoes && !souDono && (
        <div className="flex justify-between gap-1 pb-1.5" role="group" aria-label="Reações">
          {PHOTO_REACTIONS.map((r) => <button key={r.id} type="button" aria-label={`Reagir ao vivo com ${r.emoji}`} onClick={() => conversa.reagir(r.id)} className="flex h-11 flex-1 items-center justify-center rounded-full bg-white/10 text-xl active:scale-90 active:bg-white/25">{r.emoji}</button>)}
        </div>
      )}
      {respondendo && (
        <div className="flex items-center gap-2 pb-1 text-xs text-white/70">
          <span className="min-w-0 flex-1 truncate">↩ Respondendo <b>{respondendo.autor.nome}</b>: {respondendo.texto}</span>
          <button type="button" onClick={() => setRespondendo(null)} aria-label="Cancelar resposta" className="flex h-9 w-9 items-center justify-center"><X className="h-4 w-4" /></button>
        </div>
      )}
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <input ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={160} enterKeyHint="send" autoComplete="off"
          aria-label={souDono ? 'Falar com quem está assistindo' : `Comentar no ao vivo de ${nome}`}
          placeholder={souDono ? 'Fale com quem assiste…' : 'Comentar…'}
          className="h-11 min-w-0 flex-1 rounded-full bg-white/10 px-4 text-[16px] text-white outline-none placeholder:text-white/50" />
        {texto.trim()
          ? <button type="submit" disabled={enviando} aria-label="Enviar comentário" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-600 active:scale-95 disabled:opacity-50"><Send className="h-4 w-4" /></button>
          : <>
              {!souDono && <button type="button" onClick={() => { if (!reacoes) conversa.reagir('heart'); setReacoes((v) => !v); }} aria-label={reacoes ? 'Fechar reações' : 'Curtir o ao vivo'} aria-expanded={reacoes} className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl active:scale-90', reacoes ? 'bg-white/25' : 'bg-white/10')}>{reacoes ? <X className="h-5 w-5" /> : '💜'}</button>}
              {children}
            </>}
      </form>
    </div>
  );
}
