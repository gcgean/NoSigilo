import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// 01/01/2027: a cada "Pagar" a aba virava a rodinha de carregando e a página
// voltava ao topo. A seção precisa continuar na tela do começo ao fim.
const promotor = (userId: string, fullName: string, approvedCents: number) => ({
  id: userId, userId, fullName, pixKey: `${userId}@teste.com`, whatsapp: null, contactEmail: null, status: 'active',
  activatedAt: '2026-12-01T00:00:00Z', userName: fullName, userEmail: `${userId}@teste.com`, userAvatar: null,
  totalSubscriptions: 5, pendingCents: 0, approvedCents, paidCents: 0,
});
const api = vi.hoisted(() => ({ listas: [] as Array<Promise<unknown>>, batchPay: null as unknown as ReturnType<typeof import('vitest').vi.fn> }));

vi.mock('@/services/api', async (original) => {
  const real = await original<Record<string, unknown>>();
  const falha = (extra: Record<string, unknown>) => new Proxy({}, {
    get: (_alvo, nome: string) => extra[nome] ?? (async () => { throw new Error('sem resposta'); }),
  });
  api.batchPay = vi.fn(async () => ({ ok: true, paid: 3, promotersPaid: 1, receiptsSent: 1, skippedBelowThreshold: 0 }));
  return {
    ...real,
    adminService: falha({}),
    adminPromoterService: falha({
      listPromoters: () => api.listas.shift(),
      listCommissions: async () => ({ commissions: [] }),
      listSupportChats: async () => ({ chats: [] }),
      batchPay: (d: unknown) => api.batchPay(d),
    }),
  };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'adm', name: 'Admin', isAdmin: true }, isAuthenticated: true }) }));

import Admin from './Admin';

it('pagar um promotor mantém a fila na tela e tira só ele da lista', async () => {
  let responder!: (v: unknown) => void;
  const segunda = new Promise((ok) => { responder = ok; });
  api.listas = [
    Promise.resolve({ promoters: [promotor('ana', 'Ana', 5000), promotor('bia', 'Bia', 3000)], minPayoutCents: 1000 }),
    segunda,
  ];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><Admin /></MemoryRouter>
    </QueryClientProvider>,
  );
  const aba = (await screen.findAllByRole('tab')).find((t) => /Promotores/.test(t.textContent || ''))!;
  fireEvent.mouseDown(aba, { button: 0 });
  const secao = await screen.findByText(/Fila de pagamento \(2\)/);

  fireEvent.click(screen.getByRole('button', { name: /Pagar.*50,00/ }));
  // Só abre a janela com o QR Code: nada é registrado antes do "Já fiz o Pix".
  expect(await screen.findByAltText(/QR Code do Pix de R\$.50,00 para Ana/)).toBeInTheDocument();
  expect(api.batchPay).not.toHaveBeenCalled();
  const jaFiz = screen.getByRole('button', { name: /Já fiz o Pix/ });
  fireEvent.click(jaFiz); fireEvent.click(jaFiz); // clique duplo registra uma vez só

  // A lista nova ainda não chegou: a seção é a mesma e a Ana já saiu da fila.
  await screen.findByText('Pagamento registrado');
  expect(api.batchPay).toHaveBeenCalledTimes(1);
  expect(api.batchPay).toHaveBeenCalledWith({ promoterUserId: 'ana', valorCents: 5000 });
  expect(screen.queryByText(/Pagar.*50,00/)).toBeNull();
  expect(secao.isConnected).toBe(true);

  await act(async () => { responder({ promoters: [promotor('ana', 'Ana', 0), promotor('bia', 'Bia', 3000)], minPayoutCents: 1000 }); });
  fireEvent.click(screen.getByRole('button', { name: /Próximo: Bia/ }));
  expect(await screen.findByAltText(/30,00 para Bia/)).toBeInTheDocument();
  expect(api.batchPay).toHaveBeenCalledTimes(1);

  // Se o servidor recusar, a janela continua aberta e a Bia segue na fila.
  api.batchPay.mockRejectedValueOnce({ response: { data: { message: 'O saldo deste promotor mudou' } } });
  fireEvent.click(screen.getByRole('button', { name: /Já fiz o Pix/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Já fiz o Pix/ })).toBeEnabled());
  expect(screen.queryByText('Pagamento registrado')).toBeNull();
  expect(screen.getByText(/Pagar.*30,00/)).toBeInTheDocument();
  expect(secao.isConnected).toBe(true);
}, 30_000);
