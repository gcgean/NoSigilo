import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Dices, Flame, Lock, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { EsquentarOpcoes } from '@/services/api';

export type EsquentarDaMensagem = {
  tipo: 'verdade' | 'desafio' | 'vontades' | 'resultado' | 'recusou';
  combinou?: Record<string, { emoji: string; sobre: string; rotulo: string }>[];
};
type Envio = { acao: 'verdade' | 'desafio' | 'vontades' | 'responder'; perguntaId?: string; vontades?: string[] };

const sortear = <T,>(lista: T[], menos?: T): T => {
  const resto = lista.length > 1 ? lista.filter((x) => x !== menos) : lista;
  return resto[Math.floor(Math.random() * resto.length)];
};

/**
 * Painel que sobe de baixo. Sem Radix de propósito: no celular a conversa é uma camada
 * fixa e o bloqueio de rolagem dele trava os toques (mesmo motivo dos outros painéis).
 */
export function PainelEsquentar({ opcoes, nome, respondendo, enviando, onFechar, onEnviar }: {
  opcoes: EsquentarOpcoes; nome: string;
  /** Aberto pelo cartão "marque as suas": vai direto para as vontades. */
  respondendo: boolean; enviando: boolean;
  onFechar: () => void; onEnviar: (e: Envio) => void;
}) {
  const [tela, setTela] = useState<'inicio' | 'verdade' | 'desafio' | 'vontades'>(respondendo ? 'vontades' : 'inicio');
  const [pergunta, setPergunta] = useState<{ id: string; texto: string } | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);

  const listaDe = (t: 'verdade' | 'desafio') => (t === 'verdade' ? opcoes.verdades : opcoes.desafios);
  const abrirPergunta = (t: 'verdade' | 'desafio') => { setPergunta(sortear(listaDe(t))); setTela(t); };
  const marcar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length < opcoes.maxVontades ? [...m, id] : m));

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-labelledby="esquentar-titulo">
      <button type="button" className="absolute inset-0 bg-black/60" aria-label="Fechar" tabIndex={-1} onClick={onFechar} />
      <div className="relative flex max-h-[85svh] w-full max-w-md flex-col rounded-t-3xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-8 duration-200 md:rounded-3xl">
        <div className="mb-3 flex shrink-0 items-center gap-2">
          {tela !== 'inicio' && !respondendo && (
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Voltar" onClick={() => setTela('inicio')}><ArrowLeft /></Button>
          )}
          <h2 id="esquentar-titulo" className="min-w-0 flex-1 truncate text-base font-bold min-[360px]:text-lg">
            {tela === 'inicio' ? '🔥 Esquentar a conversa' : tela === 'verdade' ? '💬 Verdade' : tela === 'desafio' ? '😈 Desafio' : '🤫 Vontades em segredo'}
          </h2>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Fechar painel" onClick={onFechar}><X /></Button>
        </div>

        {tela === 'inicio' && (
          <div className="grid gap-2">
            {([
              ['verdade', '💬', 'Verdade', 'Uma pergunta picante para responder'],
              ['desafio', '😈', 'Desafio', 'Um desafio leve, só por mensagem'],
              ['vontades', '🤫', 'Vontades em segredo', 'Cada um marca as suas. Só aparece o que combinar'],
            ] as const).map(([id, emoji, titulo, texto]) => (
              <button key={id} type="button" onClick={() => (id === 'vontades' ? setTela('vontades') : abrirPergunta(id))}
                className="flex min-h-16 items-center gap-3 rounded-2xl border border-border px-4 py-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5">
                <span className="text-2xl" aria-hidden="true">{emoji}</span>
                <span className="min-w-0"><b className="block">{titulo}</b><span className="block text-sm text-muted-foreground">{texto}</span></span>
              </button>
            ))}
          </div>
        )}

        {(tela === 'verdade' || tela === 'desafio') && pergunta && (
          <>
            <p className="flex min-h-28 items-center justify-center rounded-2xl bg-primary/10 p-4 text-center text-lg font-semibold leading-7">{pergunta.texto}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" className="h-12 gap-2" onClick={() => setPergunta(sortear(listaDe(tela), pergunta))}><Dices className="h-5 w-5" /> Outra</Button>
              <Button type="button" className="h-12 bg-gradient-primary" disabled={enviando} onClick={() => onEnviar({ acao: tela, perguntaId: pergunta.id })}>{enviando ? 'Mandando…' : 'Mandar'}</Button>
            </div>
          </>
        )}

        {tela === 'vontades' && (
          <>
            <p className="mb-3 flex shrink-0 items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Marque até {opcoes.maxVontades}. {nome} só vê se combinar com o que marcar também.</span>
            </p>
            <div className="grid min-h-0 gap-2 overflow-y-auto overscroll-contain">
              {opcoes.vontades.map((v) => {
                const ativa = marcadas.includes(v.id);
                return (
                  <button key={v.id} type="button" aria-pressed={ativa} disabled={!ativa && marcadas.length >= opcoes.maxVontades} onClick={() => marcar(v.id)}
                    className={cn('flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-left text-[15px] transition-colors disabled:opacity-40', ativa ? 'border-primary bg-primary/10 font-semibold' : 'border-border')}>
                    <span className="text-xl" aria-hidden="true">{v.emoji}</span>
                    <span className="min-w-0 flex-1">{v.rotulo}</span>
                    {ativa && <Check className="h-5 w-5 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
            <Button type="button" className="mt-3 h-12 w-full shrink-0 bg-gradient-primary" disabled={!marcadas.length || enviando}
              onClick={() => onEnviar({ acao: respondendo ? 'responder' : 'vontades', vontades: marcadas })}>
              {enviando ? 'Enviando…' : respondendo ? 'Ver se combina' : 'Mandar em segredo'}
            </Button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** O cartão dentro da conversa. */
export function CartaoEsquentar({ dados, texto, minha, eu, nome, respondida, ocupado, onResponder, onMarcar, onRecusar }: {
  dados: EsquentarDaMensagem; texto: string; minha: boolean; eu: string; nome: string;
  respondida: boolean; ocupado: boolean;
  onResponder: () => void; onMarcar: () => void; onRecusar: () => void;
}) {
  if (dados.tipo === 'recusou') return <p className="text-[14px] italic opacity-80">{minha ? 'Você disse "agora não"' : 'Agora não 😉'}</p>;
  if (dados.tipo === 'resultado') {
    if (!dados.combinou?.length) {
      return (
        <div>
          <p className="text-[15px] font-semibold">🤫 Desta vez não combinou</p>
          <p className="mt-0.5 text-[13px] opacity-85">O que cada um marcou continua em segredo.</p>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[16px] font-bold">💞 Vocês combinam!</p>
        {dados.combinou.map((par, i) => {
          const outro = Object.keys(par).find((id) => id !== eu);
          const dela = outro ? par[outro] : null;
          const meu = par[eu];
          if (!dela || !meu) return null;
          return (
            <div key={i} className="rounded-xl bg-foreground/10 px-3 py-2 text-[14px] leading-5">
              <p>{dela.emoji} <b>{nome}</b> {dela.sobre}</p>
              <p className="mt-0.5 opacity-85">{meu.emoji} Você marcou: {meu.rotulo}</p>
            </div>
          );
        })}
      </div>
    );
  }
  const vontades = dados.tipo === 'vontades';
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1 text-[12px] font-bold uppercase tracking-wide opacity-85">
        <Flame className="h-3.5 w-3.5" /> {vontades ? 'Vontades em segredo' : dados.tipo === 'verdade' ? 'Verdade' : 'Desafio'}
      </p>
      <p className="whitespace-pre-wrap break-words text-[16px] font-medium leading-6">
        {!vontades ? texto : minha ? 'Você marcou as suas. Só aparece o que combinar.' : respondida ? `${nome} e você já marcaram.` : `${nome} marcou as vontades. Marque as suas: só aparece o que combinar.`}
      </p>
      {!minha && !respondida && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={ocupado} onClick={vontades ? onMarcar : onResponder}
            className="min-h-10 rounded-full bg-gradient-primary px-4 text-[14px] font-semibold text-white disabled:opacity-50">
            {vontades ? 'Marcar as minhas' : 'Responder'}
          </button>
          <button type="button" disabled={ocupado} onClick={onRecusar} className="min-h-10 rounded-full px-3 text-[13px] opacity-80 hover:bg-foreground/5 disabled:opacity-50">Agora não</button>
        </div>
      )}
    </div>
  );
}
