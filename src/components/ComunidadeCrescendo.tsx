import { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { locationService } from '@/services/api';
import { numeroComMais } from '@/components/GenteNaRegiao';

type Crescimento = Awaited<ReturnType<typeof locationService.getCrescimento>>;

/**
 * Aviso para quem quer sair ou dá nota baixa por "pouca gente perto" (08/12/2026,
 * pedido do dono): a comunidade cresce rápido, inclusive no estado da pessoa.
 * Só números reais de cadastros dos últimos 30 dias; se o estado tem poucos,
 * fala do país e não inventa nada sobre a região.
 */
export function ComunidadeCrescendo({ className = '' }: { className?: string }) {
  const [c, setC] = useState<Crescimento | null>(null);

  useEffect(() => {
    let vivo = true;
    locationService.getCrescimento().then((r) => { if (vivo) setC(r); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);

  if (!c || c.novosPais30d < 20) return null;
  const pais = c.portugal ? 'em Portugal' : 'no Brasil';
  const estadoForte = c.uf && (c.novosEstado30d ?? 0) >= 20;

  return (
    <div className={`rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 ${className}`}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <TrendingUp className="h-4 w-4 text-emerald-500" />
        {c.portugal ? 'A comunidade liberal que mais cresce' : 'A comunidade liberal que mais cresce no Brasil'}
      </p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        {estadoForte ? (
          <>
            Só no <b className="text-foreground">{c.uf}</b> entraram <b className="text-foreground">{numeroComMais(c.novosEstado30d!)}</b> perfis novos nos últimos 30 dias
            {c.altaEstadoPct ? <>, <b className="text-foreground">{c.altaEstadoPct}% a mais</b> que no mês anterior</> : null}.
          </>
        ) : (
          <>
            Entraram <b className="text-foreground">{numeroComMais(c.novosPais30d)}</b> perfis novos {pais} nos últimos 30 dias
            {c.altaPaisPct ? <>, <b className="text-foreground">{c.altaPaisPct}% a mais</b> que no mês anterior</> : null}.
          </>
        )}{' '}
        Toda semana chega mais gente perto de você, e logo a sua região vai estar ainda mais movimentada. Fica com a gente! 💜
      </p>
    </div>
  );
}
