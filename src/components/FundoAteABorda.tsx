import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * iPhone: às vezes o sistema desenha a tela cheia (sala e cabine d'A Casa) uns 60
 * pontos para cima e sobra uma faixa embaixo mostrando a página de trás (prints de
 * 25/12/2026). O cenário fica aqui, num fundo que passa das bordas: a faixa vira
 * continuação do ambiente.
 */
export default function FundoAteABorda({ className, children }: { className?: string; children?: ReactNode }) {
  return <div aria-hidden="true" data-testid="fundo-ate-a-borda" className={cn('pointer-events-none fixed inset-x-0 -bottom-24 -top-24 overflow-hidden', className)}>{children}</div>;
}
