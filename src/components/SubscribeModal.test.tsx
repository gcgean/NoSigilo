import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { subscriptionsService } from '@/services/api';
import SubscribeModal from './SubscribeModal';

const user = { id: 'u1', gender: 'Homem', isPremium: false };
const updateUser = vi.fn();
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, updateUser }) }));
vi.mock('@/utils/funil', () => ({ registrarFunil: vi.fn() }));
vi.mock('@/services/api', () => ({
  subscriptionsService: { getPlans: vi.fn(), getStatus: vi.fn(async () => ({})), getPaymentMethods: vi.fn(), checkout: vi.fn() },
  authService: { getMe: vi.fn(async () => ({ id: 'u1' })) },
}));

const rolou = vi.fn();
const metodos = () => vi.mocked(subscriptionsService.checkout).mock.calls.map((c) => c[1]);

beforeEach(() => {
  Element.prototype.scrollIntoView = rolou;
  vi.mocked(subscriptionsService.getPlans).mockResolvedValue([{ id: 'mensal', name: 'Premium', price: 9.9, interval: 'mês', intervalCount: 1 }] as any);
  vi.mocked(subscriptionsService.getPaymentMethods).mockResolvedValue([
    { method: 'PIX', documentRequired: false, nameRequired: false }, { method: 'CREDIT_CARD', documentRequired: false, nameRequired: false }] as any);
  vi.mocked(subscriptionsService.checkout).mockReset().mockResolvedValue({ checkout: { status: 'pending' } } as any);
});

it('janela de assinatura: nada marcado, preço leva à escolha, e a outra forma fica à mão', async () => {
  render(<MemoryRouter><SubscribeModal open onClose={vi.fn()} /></MemoryRouter>);
  const cartao = await screen.findByRole('button', { name: /^Cartão/ });
  for (const b of [cartao, screen.getByRole('button', { name: /^Pix/ })]) expect(b.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: /9,90/ }));
  expect(rolou).toHaveBeenCalled();
  expect(metodos()).toEqual([]);
  fireEvent.click(cartao); fireEvent.click(cartao);
  fireEvent.click(await screen.findByRole('button', { name: 'Prefiro pagar com Pix' }));
  await screen.findByRole('button', { name: 'Prefiro pagar com cartão' });
  expect(metodos()).toEqual(['CREDIT_CARD', 'PIX']);
});
