import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { subscriptionsService } from '@/services/api';
import Subscriptions from './Subscriptions';

const user = { id: 'u1', gender: 'Homem', isPremium: false };
const updateUser = vi.fn();
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, updateUser }) }));
vi.mock('@/utils/funil', () => ({ registrarFunil: vi.fn() }));
vi.mock('@/components/VerificacaoPerfil', () => ({ default: () => null }));
vi.mock('@/services/api', () => ({
  subscriptionsService: { getPlans: vi.fn(), getStatus: vi.fn(), getPaymentMethods: vi.fn(), checkout: vi.fn() },
  authService: { getMe: vi.fn(async () => ({ id: 'u1' })) },
  invitesService: { getRewardProgress: vi.fn(async () => ({ validatedCount: 0 })) },
  profileService: { getStats: vi.fn(async () => ({ visits: 0, followers: 0 })) },
}));

const plano = (id: string, price: number, intervalCount = 1) => ({ id, name: id, price, interval: 'mês', intervalCount, description: null });
const metodo = (method: string, exige = false) => ({ method, gateway: '', documentRequired: exige, nameRequired: exige });
const abrir = async () => {
  render(<MemoryRouter><Subscriptions /></MemoryRouter>);
  return screen.findByRole('button', { name: /Acesso completo por apenas/ });
};
const rolou = vi.fn();

beforeEach(() => {
  rolou.mockReset();
  Element.prototype.scrollIntoView = rolou;
  vi.mocked(subscriptionsService.getStatus).mockResolvedValue({ subscriptionsEnabled: true } as any);
  vi.mocked(subscriptionsService.getPlans).mockResolvedValue([plano('mensal', 9.9)] as any);
  vi.mocked(subscriptionsService.getPaymentMethods).mockResolvedValue([metodo('PIX'), metodo('CREDIT_CARD'), metodo('BOLETO', true)] as any);
  vi.mocked(subscriptionsService.checkout).mockReset().mockResolvedValue({ checkout: { status: 'pending' } } as any);
});

const metodos = () => vi.mocked(subscriptionsService.checkout).mock.calls.map((c) => c[1]);

describe('Assinar: a pessoa escolhe entre Pix e cartão', () => {
  it('nada vem marcado, e tocar no preço leva à escolha sem cobrar', async () => {
    const preco = await abrir();
    for (const nome of [/^Pix/, /^Cartão/]) expect(screen.getByRole('button', { name: nome }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('button', { name: /Assinar com cartão|Gerar PIX/ })).toBeNull();
    fireEvent.click(preco);
    expect(rolou).toHaveBeenCalled();
    expect(subscriptionsService.checkout).not.toHaveBeenCalled();
  });

  it('escolheu Pix: gera o Pix na hora, uma vez só; escolheu cartão: abre o cartão', async () => {
    await abrir();
    const pix = screen.getByRole('button', { name: /^Pix/ });
    fireEvent.click(pix); fireEvent.click(pix);
    await screen.findByText('Pague com PIX');
    expect(metodos()).toEqual(['PIX']);
    fireEvent.click(await screen.findByRole('button', { name: 'Prefiro pagar com cartão' }));
    await screen.findByText('Assinatura no cartão');
    expect(metodos()).toEqual(['PIX', 'CREDIT_CARD']);
  });

  it('voltou do cartão sem pagar: o Pix está à mão', async () => {
    vi.mocked(subscriptionsService.checkout).mockResolvedValueOnce({ checkout: { status: 'pending', checkoutUrl: '' } } as any);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /^Cartão/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Prefiro pagar com Pix' }));
    await screen.findByText('Pague com PIX');
    expect(metodos()).toEqual(['CREDIT_CARD', 'PIX']);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver todas as formas de pagamento' }));
    expect(screen.getByRole('button', { name: /^Pix/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('boleto pede os dados antes de cobrar', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /boleto/ }));
    expect(subscriptionsService.checkout).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Fulano de Teste' } });
    fireEvent.change(screen.getByLabelText('CPF ou CNPJ'), { target: { value: '00000000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar boleto/ }));
    await waitFor(() => expect(metodos()).toEqual(['BOLETO']));
  });

  it('com mais de um plano, a forma escolhida não cobra antes de a pessoa confirmar', async () => {
    vi.mocked(subscriptionsService.getPlans).mockResolvedValue([plano('mensal', 9.9), plano('anual', 99, 12)] as any);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /^Pix/ }));
    expect(subscriptionsService.checkout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Gerar PIX agora/ }));
    await waitFor(() => expect(metodos()).toEqual(['PIX']));
  });
});
