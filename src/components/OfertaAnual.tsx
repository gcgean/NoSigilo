import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { registrarFunil } from '@/utils/funil';
import type { OfertaAnual as Oferta } from '@/services/api';

const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
/** R$ 59,90 em 12 meses é "R$ 4,99 por mês": arredonda para baixo só o centavo que sobra. */
const porMes = (cents: number) => brl(Math.floor(cents / 12));

/**
 * Plano anual na renovação (30/12/2026). Um toque já gera o Pix de 12 meses; o
 * mensal continua na tela, sem mudar nada. Regras de quem vê: backend/src/planoAnual.ts.
 */
export default function OfertaAnual({ oferta, gerando, onEscolher }: { oferta: Oferta; gerando?: boolean; onEscolher: () => void }) {
  useEffect(() => { registrarFunil('anual_viu'); }, []);
  const economia = oferta.mensalCents * 12 - oferta.precoCents;
  return (
    <button
      type="button"
      disabled={gerando}
      onClick={() => { registrarFunil('anual_tocou'); onEscolher(); }}
      className="block w-full rounded-2xl border-2 border-gold/60 bg-card px-5 py-4 text-left transition-transform active:scale-[0.98] disabled:opacity-70"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-muted-foreground">12 meses de Premium</span>
          <span className="block text-3xl font-extrabold text-foreground">{brl(oferta.precoCents)}</span>
        </span>
        {economia > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">Economize {brl(economia)}</span>
        )}
      </span>
      <span className="mt-1 block text-sm text-muted-foreground">
        Dá {porMes(oferta.precoCents)} por mês, e você ganha <strong className="text-foreground">{oferta.tokens} tokens</strong>.
      </span>
      <span className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-full bg-gold px-6 text-sm font-bold text-black">
        {gerando ? <><RefreshCw className="h-4 w-4 animate-spin" /> Gerando o Pix…</> : 'Levar 12 meses no Pix'}
      </span>
      <span className="mt-2 block text-center text-xs text-muted-foreground">Pagamento único. Não renova sozinho.</span>
    </button>
  );
}
