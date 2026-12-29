import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Dado do painel que não chegou. Existe para o admin nunca ler um zero de
 * mentira: em 29/12/2026 o painel mostrou "R$ 0" e "0 assinantes" quando o
 * servidor só estava demorando.
 */
export default function NaoCarregou({ oQue, onTentar, tentando = false, className = '' }: {
  oQue: string;
  onTentar: () => void;
  tentando?: boolean;
  className?: string;
}) {
  return (
    <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 ${className}`}>
      <p className="flex min-w-0 items-start gap-2 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span><strong>{oQue}: não carregou.</strong> O servidor demorou a responder. Nenhum dado foi perdido.</span>
      </p>
      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onTentar} disabled={tentando}>
        {tentando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        {tentando ? 'Tentando...' : 'Tentar de novo'}
      </Button>
    </div>
  );
}

/** "…" enquanto carrega, "—" se não chegou, e só então o número de verdade. */
export const numeroDoPainel = (carregou: boolean, carregando: boolean, valor: string | number): string =>
  carregou ? String(valor) : carregando ? '…' : '—';
