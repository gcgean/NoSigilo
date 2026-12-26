import { outrasJanelasEsperam } from '@/utils/primeiroAcesso';
import { CHAVE_DOMINGO, CHAVE_PERGUNTA, diaDePlano, encontrosPendentes, marcarEncontrosVistos, quandoPerguntar, respostasPendentes } from '@/utils/disponibilidade';
import { planosNoMenu, planosPodemEstarAbertos } from '@/utils/planos';
import { abrirJanelaDoDia, diaDeCasa, esperarACasa, faltaNoPerfil, perguntaDoPerfilFeita, temCidade } from '@/utils/janelaDoDia';
import { planosService, type RespostaPlanos } from '@/services/api';
import ResponderEncontros from '@/components/ResponderEncontros';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Zap, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';

// As cores tinham só a versão do tema escuro (texto 400 sobre 10% de cor).
// No tema claro isso vira texto claro sobre fundo quase branco e some. Cada
// opção agora traz o par: tom escuro por padrão, o original em `dark:`.
const OPTIONS = [
  { value: 'now',         emoji: '⚡', label: 'Disponível hoje',     hint: 'Expira em 24h',     color: 'border-emerald-600/70 bg-emerald-500/20 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-500/10 dark:text-emerald-400' },
  { value: 'week',        emoji: '📅', label: 'Esta semana',         hint: 'Expira em 7 dias',  color: 'border-orange-600/70 bg-orange-500/20 text-orange-800 dark:border-orange-500 dark:bg-orange-500/10 dark:text-orange-400' },
  { value: 'month',       emoji: '🗓️', label: 'Este mês',            hint: 'Expira em 30 dias', color: 'border-violet-600/70 bg-violet-500/20 text-violet-800 dark:border-violet-500 dark:bg-violet-500/10 dark:text-violet-400' },
  { value: 'online_only', emoji: '💬', label: 'Só online',           hint: 'Sem encontros · vale 30 dias',     color: 'border-sky-600/70 bg-sky-500/20 text-sky-800 dark:border-sky-500 dark:bg-sky-500/10 dark:text-sky-400' },
  { value: 'not_looking', emoji: '🔒', label: 'Não estou buscando',  hint: 'Oculto nos filtros · vale 30 dias',color: 'border-zinc-600/70 bg-zinc-500/20 text-zinc-800 dark:border-zinc-500 dark:bg-zinc-500/10 dark:text-zinc-400' },
] as const;

const marcarPerguntaDeHoje = () => { try { localStorage.setItem(CHAVE_PERGUNTA, new Date().toDateString()); } catch { /* sem armazenamento */ } };
const ler = (chave: string) => { try { return localStorage.getItem(chave); } catch { return new Date().toDateString(); } };
/** De quinta a domingo, onde os "Planos do fim de semana" já chegaram, quem quer sair segue para eles. */
const planosAbertos = () => planosNoMenu() && diaDePlano(new Date());

export default function DailyAvailabilityModal() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const levaAoPlano = (valor: string) => planosAbertos() && (valor === 'now' || valor === 'week');
  const { pathname } = useLocation();
  // Ainda não viu os Encontros neste fim de semana: esta pergunta vem antes das outras janelas.
  // Marcou e falta responder a quem combina: também passa na frente, uma vez por dia.
  const [perguntaPrimeiro] = useState(() => encontrosPendentes(user?.availabilityStatus));
  const [primeiraDoFds] = useState(() => perguntaPrimeiro || respostasPendentes() !== 'nao');
  const [responder, setResponder] = useState<RespostaPlanos | null>(null);
  // Decide uma vez, ao abrir o app; 'planos' ainda olha no servidor se a pessoa já marcou.
  const [decisao] = useState(() => (!user || !user.avatar || user.isAdmin || !temCidade(user) || outrasJanelasEsperam(user.id)
    || (!primeiraDoFds && faltaNoPerfil(user) && !perguntaDoPerfilFeita(user.id))
    ? 'nao' as const
    : quandoPerguntar({ status: user.availabilityStatus, planosLiberados: planosPodemEstarAbertos(), encontrosPendentes: primeiraDoFds, caminho: pathname, agora: new Date(), perguntadoEm: ler(CHAVE_PERGUNTA), domingoVistoEm: ler(CHAVE_DOMINGO) })));
  const semResposta = !user?.availabilityStatus;
  const [visible, setVisible] = useState(() => decisao === 'sim' && !diaDeCasa() && abrirJanelaDoDia('disponibilidade'));
  const caminhoAtual = useRef(pathname);
  caminhoAtual.current = pathname;
  const [saving, setSaving] = useState(false);
  const painelRef = useRef<HTMLDivElement>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (decisao === 'nao' || visible) return;
    let vivo = true;
    let pararDeEsperar = () => { /* nada esperando */ };
    // A resposta do servidor pode chegar com a pessoa já em outra tela.
    const livre = () => vivo && !/^\/(planos|chat|casa)(\/|$)/.test(caminhoAtual.current) && !document.querySelector('[role="dialog"]');
    const mostrar = () => { if (livre() && abrirJanelaDoDia('disponibilidade')) setVisible(true); };
    const perguntar = () => {
      if (decisao === 'sim') { mostrar(); return; }
      planosService.ver()
        .then((r) => {
          if (r.liberado && r.aberto && r.plano && r.perfis?.length) {
            marcarEncontrosVistos();
            if (livre() && abrirJanelaDoDia('disponibilidade')) { marcarPerguntaDeHoje(); setResponder(r); }
          }
          // Passou na frente só para saber se faltava responder: a pergunta espera a vez d'A Casa.
          else if (r.liberado && r.aberto ? !r.plano : semResposta) { if (perguntaPrimeiro) mostrar(); else pararDeEsperar = esperarACasa(mostrar); }
          else marcarEncontrosVistos(); // já marcou (ou fechou): a vez é das outras janelas
        })
        .catch(() => { /* sem a consulta, fica para a próxima */ });
    };
    // Quem já viu os Encontros neste fim de semana: sexta e sábado o convite d'A Casa vem antes.
    if (primeiraDoFds) perguntar();
    else pararDeEsperar = esperarACasa(perguntar);
    return () => { vivo = false; pararDeEsperar(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisao]);

  const fecharResposta = useCallback(() => setResponder(null), []);
  const dismiss = useCallback(() => {
    setVisible(false);
  }, []);

  // Conta como vista ao aparecer: recarregar o app sem responder não traz a pergunta de novo.
  useEffect(() => {
    if (!visible) return;
    marcarPerguntaDeHoje();
    if (planosAbertos()) marcarEncontrosVistos();
  }, [visible]);

  // Limpa travas de scroll/pointer-events deixadas por Radix Dialog após navegação SPA
  useEffect(() => {
    if (!visible) return;
    const cleanup = () => {
      document.body.style.overflow = '';
      document.body.style.pointerEvents = '';
      document.documentElement.style.overflow = '';
      document.body.removeAttribute('data-scroll-locked');
    };
    cleanup();
    const t = setTimeout(cleanup, 100);
    return () => clearTimeout(t);
  }, [visible]);

  // Escape fecha e o foco fica preso dentro do modal enquanto ele está aberto.
  useEffect(() => {
    if (!visible) return;
    const painel = painelRef.current;
    const focavel = () =>
      Array.from(
        painel?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        ) ?? []
      );

    const anterior = document.activeElement as HTMLElement | null;
    fecharRef.current?.focus();

    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
        return;
      }
      if (e.key !== 'Tab') return;
      const itens = focavel();
      if (itens.length === 0) return;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const ativo = document.activeElement;
      if (e.shiftKey && (ativo === primeiro || !painel?.contains(ativo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && ativo === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };

    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      anterior?.focus?.();
    };
  }, [visible, dismiss]);

  if (responder) return <ResponderEncontros dados={responder} onFechar={fecharResposta} />;
  if (!visible) return null;

  const handleSelect = async (value: string) => {
    setSaving(true);
    try {
      await updateUser({ availabilityStatus: value as any });
    } finally {
      setSaving(false);
      dismiss();
      if (levaAoPlano(value)) navigate(value === 'now' ? '/planos?dia=hoje' : '/planos');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      style={{ WebkitOverflowScrolling: 'auto' }}
      // Tocar no fundo fecha. `onMouseDown` (e não onClick) evita fechar quando
      // o gesto começa dentro do painel e termina fora.
      onMouseDown={(e) => { if (e.target === e.currentTarget) dismiss(); }}
    >
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-disponibilidade"
        className="relative flex max-h-full w-full max-w-sm flex-col rounded-3xl border border-primary/20 bg-background shadow-2xl overflow-hidden"
      >

        <button
          ref={fecharRef}
          type="button"
          onClick={dismiss}
          aria-label="Fechar sem responder"
          className="absolute right-1 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:space-y-5 sm:p-6">
          <div className="text-center space-y-1">
            <div className="mb-2 hidden justify-center sm:flex">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                <Zap className="h-6 w-6 text-primary" />
              </div>
            </div>
            <h2 id="titulo-disponibilidade" className="px-8 text-lg font-bold leading-6">{!planosAbertos() ? 'Qual sua disponibilidade hoje?' : user?.gender?.startsWith('Casal') ? 'Querem sair neste fim de semana?' : 'Quer sair neste fim de semana?'}</h2>
            <p className="text-sm text-muted-foreground">
              {planosAbertos() ? 'Novidade: Encontros. Responda e veja quem quer o mesmo perto de você.' : 'Aparece como badge nos cards da busca. Outros usuários vão saber na hora.'}
            </p>
          </div>

          <div className="space-y-2">
            {OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={saving}
                onClick={() => void handleSelect(opt.value)}
                className={`w-full flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 ${opt.color}`}
              >
                <span className="text-xl leading-none">{opt.emoji}</span>
                <div>
                  <p className="text-sm font-semibold">{opt.label}</p>
                  <p className="text-[11px] opacity-80 dark:opacity-70">{levaAoPlano(opt.value) ? (opt.value === 'now' && new Date().getDay() === 4 ? 'E veja quem quer sair' : 'E veja quem quer o mesmo') : opt.hint}</p>
                </div>
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            className="w-full text-xs text-muted-foreground"
            onClick={dismiss}
            disabled={saving}
          >
            {user?.availabilityStatus ? 'Manter status atual' : 'Pular por hoje'}
          </Button>
        </div>
      </div>
    </div>
  );
}
