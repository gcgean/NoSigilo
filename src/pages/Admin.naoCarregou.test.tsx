import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// 29/12/2026: com o servidor lento, o painel mostrou "R$ 0" e "0 assinantes"
// como se fossem reais. Aqui todas as respostas falham e depois voltam.
const chamadas = vi.hoisted(() => ({ respostas: {} as Record<string, unknown>, contagem: {} as Record<string, number> }));

vi.mock('@/services/api', async (original) => {
  const real = await original<Record<string, unknown>>();
  const falso = new Proxy({}, {
    get: (_alvo, nome: string) => async () => {
      chamadas.contagem[nome] = (chamadas.contagem[nome] || 0) + 1;
      if (nome in chamadas.respostas) return chamadas.respostas[nome];
      throw new Error('timeout');
    },
  });
  return { ...real, adminService: falso };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'adm', name: 'Admin', isAdmin: true }, isAuthenticated: true }) }));

import Admin from './Admin';

const abrir = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter><Admin /></MemoryRouter>
  </QueryClientProvider>,
);

describe('painel com o servidor sem responder', () => {
  beforeEach(() => { chamadas.respostas = {}; chamadas.contagem = {}; });

  it('avisa em vez de mostrar zeros e, ao tentar de novo, busca só o que faltou', async () => {
    chamadas.respostas = { getPendingPhotos: [], getLogs: [], getReports: [], getSettings: { subscriptionsEnabled: true } };
    abrir();
    const aviso = (await screen.findAllByRole('alert')).find((a) => a.textContent?.includes('Finanças'))!;
    // A aba Métricas quebrava a tela inteira sem resposta; agora também só avisa.
    await waitFor(() => expect(screen.getAllByRole('alert').some((a) => a.textContent?.includes('Métricas'))).toBe(true));
    expect(aviso.textContent).toContain('Finanças');
    expect(aviso.textContent).toContain('Usuários');
    expect(aviso.textContent).not.toContain('Fotos');
    expect(document.body.textContent).not.toContain('R$ 0');

    chamadas.respostas = {
      ...chamadas.respostas,
      getFinanceSummary: { revenue: 1234, subscribers: 56, newToday: 7, churnRate: 0 },
      getUsers: { users: [], total: 789, page: 1, hasMore: false },
      getRevenueReport: null, getPixAbandonment: null,
    };
    fireEvent.click(within(aviso).getByRole('button', { name: /Tentar de novo/ }));
    await waitFor(() => expect(document.body.textContent).toContain('R$ 1.234'));
    expect(document.body.textContent).toContain('789');
    expect(screen.queryAllByRole('alert').some((a) => a.textContent?.includes('Finanças'))).toBe(false);
    expect(chamadas.contagem.getLogs).toBe(1); // o que já tinha vindo não é pedido de novo
    expect(chamadas.contagem.getFinanceSummary).toBe(2);
  }, 30_000);
});
