import { useEffect, useLayoutEffect, useState } from 'react';

/**
 * Mini tutorial guiado da cabine d'A Casa (30/11/2026): aparece só na primeira
 * vez que a pessoa entra numa cabine como membro. Cada passo acende o pedaço da
 * tela de que fala (marcado com data-tour="...") e escurece o resto.
 * Sem Radix: a cabine já é uma camada fixa e o scroll-lock trava os toques.
 */
const CHAVE = 'nosigilo:tutorial-cabine-v1';

export function tutorialDaCabineVisto() {
  try { return localStorage.getItem(CHAVE) === '1'; } catch { return true; }
}
function marcarVisto() {
  try { localStorage.setItem(CHAVE, '1'); } catch { /* modo restrito: só não lembra */ }
}

export type PassoDaCabine = { alvo: string | null; titulo: string; texto: string; precisaAcoes?: boolean };

export const PASSOS_DA_CABINE: PassoDaCabine[] = [
  { alvo: null, titulo: '🚪 Bem-vindo(a) à cabine', texto: 'Aqui é um cantinho só de quem está dentro. Vou te mostrar rapidinho como funciona.' },
  { alvo: 'conversa', titulo: '💬 Conversem à vontade', texto: 'Escreva aqui embaixo. No 📷 você manda foto ou vídeo (dá para mandar de visualização única).' },
  { alvo: 'porta', titulo: '👀 Porta aberta ou fechada', texto: 'Porta aberta: quem está na sala pode espiar. Quer privacidade? Toque em "Fechar porta".' },
  { alvo: 'fogo', titulo: '🔥 Ações', texto: 'Toque no 🔥 para abrir as ações: beijar, tocar, provocar… Cada uma aparece na conversa.', precisaAcoes: true },
  { alvo: 'tesao', titulo: '🌡️ Tesão da cabine', texto: 'Cada ação sobe o Tesão. Quando esquenta, a Lola libera Preliminares e depois Transa — só se todos aqui dentro toparem.', precisaAcoes: true },
  { alvo: 'sair', titulo: '↩️ Voltar ou sair', texto: 'A seta volta para a sala sem sair da cabine. O botão do lado de lá sai de vez. Divirtam-se! 😈' },
];

export default function TutorialDaCabine({ onPasso, onFim }: { onPasso?: (p: PassoDaCabine) => void; onFim?: () => void }) {
  const [i, setI] = useState(0);
  const [caixa, setCaixa] = useState<DOMRect | null>(null);
  const passo = PASSOS_DA_CABINE[i];

  useEffect(() => { onPasso?.(passo); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mede o alvo depois que a tela se ajustou (o painel de ações pode ter acabado de abrir).
  useLayoutEffect(() => {
    if (!passo.alvo) { setCaixa(null); return; }
    let vivo = true;
    const medir = () => {
      const el = document.querySelector(`[data-tour="${passo.alvo}"]`) as HTMLElement | null;
      if (!vivo) return;
      if (!el) { setCaixa(null); return; }
      el.scrollIntoView({ block: 'nearest' });
      setCaixa(el.getBoundingClientRect());
    };
    const t = window.setTimeout(medir, 60);
    window.addEventListener('resize', medir);
    return () => { vivo = false; window.clearTimeout(t); window.removeEventListener('resize', medir); };
  }, [passo.alvo, i]);

  const terminar = () => { marcarVisto(); onFim?.(); };
  const ultimo = i === PASSOS_DA_CABINE.length - 1;
  // O cartão fica do lado oposto ao que está aceso.
  const cartaoEmCima = !!caixa && caixa.top + caixa.height / 2 > window.innerHeight / 2;
  const folga = 6;

  return (
    <div className="fixed inset-0 z-[9996]" role="dialog" aria-modal="true" aria-label="Como funciona a cabine" data-testid="tutorial-cabine">
      {caixa ? (
        <div className="pointer-events-none absolute rounded-2xl ring-2 ring-amber-300 transition-all duration-300"
          style={{
            top: caixa.top - folga, left: caixa.left - folga, width: caixa.width + folga * 2, height: caixa.height + folga * 2,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.72), 0 0 22px rgba(252,211,77,0.6)',
          }} />
      ) : (
        <div className="absolute inset-0 bg-black/75" />
      )}
      <div className={`absolute inset-x-3 mx-auto max-w-sm rounded-2xl bg-gradient-to-b from-[#3a0016] to-zinc-950 p-4 text-white shadow-2xl ring-1 ring-rose-400/50 ${
        !caixa ? 'top-1/2 -translate-y-1/2' : cartaoEmCima ? 'top-[max(1rem,env(safe-area-inset-top))]' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'}`}>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-200/80">💋 Lola explica · {i + 1}/{PASSOS_DA_CABINE.length}</p>
        <p className="mt-1 text-base font-bold">{passo.titulo}</p>
        <p className="mt-1 text-sm leading-snug text-white/85">{passo.texto}</p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={terminar} className="rounded-full px-2 py-1.5 text-xs text-white/60 hover:text-white">Pular</button>
          <div className="ml-auto flex gap-2">
            {i > 0 && (
              <button type="button" onClick={() => setI(i - 1)} className="rounded-full border border-white/25 px-3 py-1.5 text-xs">Voltar</button>
            )}
            <button type="button" onClick={() => (ultimo ? terminar() : setI(i + 1))}
              className="rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 py-1.5 text-xs font-bold">
              {ultimo ? 'Entendi 😈' : 'Próximo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
