import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Vem from './Vem';
import { marcarPassoCadastro } from '@/services/api';

const auth = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
const semana = vi.hoisted(() => vi.fn());
vi.mock('@/services/api', () => ({ marcarPassoCadastro: vi.fn(), movimentoService: { semana } }));

describe('página do Instagram', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.user = null; localStorage.clear(); semana.mockResolvedValue(null); });

  it('metade vê o número da semana, metade não, e cada lado fica anotado', async () => {
    semana.mockResolvedValue({ casais: 1682, mulheres: 247, lugar: 'do Brasil' });
    localStorage.setItem('nosigilo:vem-numero', 'sim');
    const tela = render(<MemoryRouter><Vem /></MemoryRouter>);
    expect((await screen.findByText(/estiveram aqui nesta semana/)).textContent).toBe('1.682 casais e 247 mulheres do Brasil estiveram aqui nesta semana');
    expect(marcarPassoCadastro).toHaveBeenCalledWith('ig_num_sim');
    tela.unmount();
    localStorage.setItem('nosigilo:vem-numero', 'nao');
    render(<MemoryRouter><Vem /></MemoryRouter>);
    await vi.waitFor(() => expect(marcarPassoCadastro).toHaveBeenCalledWith('ig_num_nao'));
    expect(screen.queryByText(/estiveram aqui nesta semana/)).toBeNull();
  });

  it('sem número suficiente, a página fica como era e não conta no teste', async () => {
    render(<MemoryRouter><Vem /></MemoryRouter>);
    await vi.waitFor(() => expect(semana).toHaveBeenCalled());
    expect(vi.mocked(marcarPassoCadastro).mock.calls).toEqual([['ig_abriu']]);
  });

  it('diz que é adulto, mede a abertura e leva ao cadastro com o perfil escolhido', () => {
    render(<MemoryRouter><Vem /></MemoryRouter>);
    expect(screen.getByText(/maiores de 18/)).toBeTruthy();
    expect(marcarPassoCadastro).toHaveBeenCalledWith('ig_abriu');
    const casal = screen.getByRole('link', { name: /Somos um casal/ });
    expect(casal.getAttribute('href')).toBe('/register?profile=Casal%20(Ele%2FEla)');
    expect(screen.getByRole('link', { name: /Sou mulher/ }).getAttribute('href')).toBe('/register?profile=Mulher');
    fireEvent.click(screen.getByRole('link', { name: /Sou homem/ }));
    expect(marcarPassoCadastro).toHaveBeenCalledWith('ig_homem');
  });

  it('quem já está logado não vê a página', () => {
    auth.user = { id: 'u' };
    render(<MemoryRouter><Vem /></MemoryRouter>);
    expect(screen.queryByText(/Quem vai entrar/)).toBeNull();
  });
});
