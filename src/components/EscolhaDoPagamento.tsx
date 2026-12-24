import { CreditCard, FileText, QrCode, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MetodoDePagamento = 'PIX' | 'CREDIT_CARD' | 'BOLETO';

/**
 * Pix e cartão lado a lado, do mesmo tamanho e SEM nada marcado antes: quem escolhe é a
 * pessoa (pedido do dono, 24/12/2026; encerrou o teste de 12/12 que já trazia um marcado).
 */
export default function EscolhaDoPagamento({ escolhido, gerando, semBoleto, tokensNoCartao, onEscolher }: {
  escolhido: MetodoDePagamento | null; gerando: boolean; semBoleto?: boolean; tokensNoCartao?: number;
  onEscolher: (metodo: MetodoDePagamento) => void;
}) {
  const girando = (m: MetodoDePagamento) => gerando && escolhido === m;
  const grande = (m: 'PIX' | 'CREDIT_CARD', nome: string, texto: string, Icone: typeof QrCode) => (
    <button key={m} type="button" disabled={gerando} aria-pressed={escolhido === m} onClick={() => onEscolher(m)}
      className={cn('flex min-h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-3 text-center transition-all active:scale-[0.98] disabled:opacity-70',
        escolhido === m ? 'border-primary bg-primary/15' : 'border-primary/50 bg-primary/5 hover:border-primary')}>
      {girando(m) ? <RefreshCw className="h-6 w-6 animate-spin text-brand-pink" /> : <Icone className="h-6 w-6 text-brand-pink" />}
      <span className="text-base font-bold text-foreground">{nome}</span>
      <span className="text-xs leading-snug text-muted-foreground">{girando(m) ? 'Abrindo…' : texto}</span>
    </button>
  );
  return (
    <div className="space-y-3">
      <p className="text-center text-base font-bold">Como você quer pagar?</p>
      <div className="grid grid-cols-2 gap-3">
        {grande('PIX', 'Pix', 'Paga uma vez, vale por 1 mês', QrCode)}
        {grande('CREDIT_CARD', 'Cartão', tokensNoCartao ? `Renova sozinho e ganha +${tokensNoCartao} tokens` : 'Renova sozinho todo mês', CreditCard)}
      </div>
      {!semBoleto && (
        <button type="button" disabled={gerando} aria-pressed={escolhido === 'BOLETO'} onClick={() => onEscolher('BOLETO')}
          className={cn('flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border text-sm font-medium', escolhido === 'BOLETO' ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground')}>
          <FileText className="h-4 w-4" /> Pagar com boleto
        </button>
      )}
    </div>
  );
}
