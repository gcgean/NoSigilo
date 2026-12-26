import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Register from './Register';
import { authService, marcarPassoCadastro } from '@/services/api';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, register: vi.fn() }) }));
vi.mock('@/contexts/FavoritesContext', () => ({ useFavorites: () => ({ addFavorite: vi.fn() }) }));
vi.mock('@/contexts/AgeGateContext', () => ({ useAgeGate: () => ({ confirmAge: vi.fn() }) }));
vi.mock('@/utils/apiClient', () => ({ default: { get: vi.fn().mockResolvedValue({ data: {} }), post: vi.fn().mockResolvedValue({ data: {} }) } }));
vi.mock('@/services/api', () => ({
  marcarPassoCadastro: vi.fn(), onboardingService: { getSuggestions: vi.fn().mockResolvedValue([]) },
  authService: { checkName: vi.fn(), checkEmail: vi.fn() },
}));
const abrir = async (url = '/register?profile=Homem') => { render(<MemoryRouter initialEntries={[url]}><Register /></MemoryRouter>); await act(async () => {}); };
const nome = () => screen.getByLabelText(/Como (quer|vocês querem) ser chamad/) as HTMLInputElement;
const esperar = () => act(async () => { await vi.advanceTimersByTimeAsync(600); });

describe('cadastro: apelido pronto', () => {
  beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); vi.clearAllMocks(); vi.mocked(authService.checkName).mockResolvedValue({ available: true } as any); });

  it('já vem preenchido e um toque passa para o e-mail', async () => {
    await abrir(); await esperar();
    expect(nome().value).toMatch(/^[A-Z][a-z]+\d{3}$/);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Próximo/ })); });
    expect(marcarPassoCadastro).toHaveBeenCalledWith('passo1_ok');
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
    expect(screen.getByText(/Seu apelido:/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar' }));
    expect(nome()).toBeTruthy();
  });
  it('acompanha o perfil enquanto a pessoa não mexe; o que ela escreveu fica', async () => {
    await abrir('/register');
    expect(nome().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Sou homem/ }));
    fireEvent.click(screen.getByRole('button', { name: /Somos um casal/ }));
    expect(nome().value).toMatch(/^Casal/);
    fireEvent.change(nome(), { target: { value: 'Ana e Beto' } });
    fireEvent.click(screen.getByRole('button', { name: /Sou homem/ }));
    expect(nome().value).toBe('Ana e Beto');
  });
  it('sugestão já usada é trocada sozinha, sem erro; apagar e sair traz outra', async () => {
    vi.mocked(authService.checkName).mockResolvedValueOnce({ available: false, reason: 'in_use', sugestoes: [] } as any);
    await abrir();
    const antes = nome().value;
    await esperar(); await esperar();
    expect(nome().value).not.toBe(antes);
    expect(screen.queryByText(/já está em uso/)).toBeNull();
    fireEvent.change(nome(), { target: { value: '' } });
    fireEvent.blur(nome());
    expect(nome().value).toMatch(/\d{3}$/);
  });
  it('nome escrito pela pessoa e já usado continua avisando', async () => {
    vi.mocked(authService.checkName).mockResolvedValue({ available: false, reason: 'in_use', sugestoes: ['Beto7'] } as any);
    await abrir();
    fireEvent.change(nome(), { target: { value: 'Beto' } });
    await esperar();
    expect(screen.getByText(/já está em uso/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Beto7' })).toBeTruthy();
  });
});
