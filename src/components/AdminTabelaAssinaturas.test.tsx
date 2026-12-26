import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AdminTabelaAssinaturas from './AdminTabelaAssinaturas';

const linha = { revenueCents: 1000, cardRevenueCents: 0, renewals: 2, churned: 1 };
const a = {
  monthly: [{ month: '2026-12', newCustomers: 1801, ...linha }], daily: [{ day: '2026-12-25', newCustomers: 57, ...linha }, { day: '2026-12-26', newCustomers: 0, ...linha }],
  triais: null, tokens: null,
  cadastros: { porMes: { '2026-12': { cadastros: 10040, assinaram: 1356 } }, porDia: { '2026-12-25': { cadastros: 345, assinaram: 39 } } },
} as any;
const linhas = () => screen.getAllByRole('row').slice(1).map((r) => r.textContent);

describe('assinantes por cadastro no painel', () => {
  it('por mês: cadastros, novos, porcentagem e a leva', () => {
    const onVista = vi.fn();
    render(<AdminTabelaAssinaturas a={a} vista="mes" onVista={onVista} />);
    expect(linhas()[0]).toContain('10.040+180117,9%1.356 (13,5%)');
    fireEvent.click(screen.getByRole('button', { name: 'Por dia (60 dias)' }));
    expect(onVista).toHaveBeenCalledWith('dia');
  });
  it('por dia: o mais recente primeiro, e dia sem cadastro não divide por zero', () => {
    render(<AdminTabelaAssinaturas a={a} vista="dia" onVista={vi.fn()} />);
    expect(linhas()[0]).toContain('0+0—0 (—)');
    expect(linhas()[1]).toContain('345+5716,5%39 (11,3%)');
  });
  it('sem o extrato, a tabela antiga continua', () => {
    render(<AdminTabelaAssinaturas a={{ ...a, cadastros: null }} vista="mes" onVista={vi.fn()} />);
    expect(screen.queryByText('% por cadastro')).toBeNull();
    expect(linhas()[0]).toContain('+1801');
  });
});
