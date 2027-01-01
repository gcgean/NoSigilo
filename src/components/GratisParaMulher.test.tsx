import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const eu = vi.hoisted(() => ({ user: { id: 'u1', gender: 'Mulher' } as { id: string; gender: string } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: eu.user, updateUser: vi.fn() }) }));
vi.mock('@/utils/funil', () => ({ registrarFunil: vi.fn() }));
vi.mock('@/services/api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  invitesService: { getRewardProgress: vi.fn(async () => ({ validatedCount: 0 })) },
  subscriptionsService: { getPlans: vi.fn(async () => [{ id: 'm', name: 'Premium', price: 9.9, interval: 'mês', intervalCount: 1 }]), getStatus: vi.fn(async () => ({})), getPaymentMethods: vi.fn(async () => []), checkout: vi.fn() },
  verificacaoService: { situacao: vi.fn(async () => ({ podeVerificar: true, verificada: false, acessoVitalicio: eu.user.gender === 'Mulher', genero: eu.user.gender, pedido: null, acessoAte: null })), gerarCodigo: vi.fn(), enviar: vi.fn() },
}));

import ReferralPaywallModal from './ReferralPaywallModal';
import SubscribeModal from './SubscribeModal';

const abrir = (qual: 'bloqueio' | 'assinatura') => render(
  <MemoryRouter>{qual === 'bloqueio' ? <ReferralPaywallModal open contexto="chat" onClose={vi.fn()} /> : <SubscribeModal open onClose={vi.fn()} />}</MemoryRouter>,
);
beforeEach(() => { eu.user = { id: 'u1', gender: 'Mulher' }; });

it.each(['bloqueio', 'assinatura'] as const)('%s: mulher vê a verificação, nunca o preço', async (qual) => {
  abrir(qual);
  expect(await screen.findByText('Para você, é grátis')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Quero verificar meu perfil' })).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/R\$|Assine|Pix/i);
});

it.each(['Homem', 'Casal (Ele/Ela)'])('%s continua com a oferta e nada fala de grátis para mulher', async (gender) => {
  eu.user = { id: 'u1', gender };
  abrir('bloqueio');
  await waitFor(() => expect(document.body.textContent).toContain('R$ 9,90'));
  expect(document.body.textContent).not.toContain('Para você, é grátis');
  expect(document.body.textContent).not.toMatch(/grátis para mulher|mulher verificada/i);
});
