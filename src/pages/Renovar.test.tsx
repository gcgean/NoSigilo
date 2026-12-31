import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/utils/apiClient';
import Renovar from './Renovar';

vi.mock('@/utils/funil', () => ({ registrarFunil: vi.fn() }));
vi.mock('@/utils/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const info = { nome: 'Ana', licencaAte: null, ativo: false, precoCents: 990, podePix: true, tokensCartao: 50, tokensRenovar: 30 };
const anual = { planId: 'a', precoCents: 5990, mensalCents: 990, tokens: 400 };
const abrir = () => render(<MemoryRouter initialEntries={['/renovar?t=x']}><Renovar /></MemoryRouter>);

beforeEach(() => {
  vi.mocked(apiClient.post).mockReset().mockImplementation(async (_u: string, d: any) => ({ data: { checkout: { pixCode: d.plano === 'anual' ? 'PIX-ANO' : 'PIX-MES' } } }) as any);
});

describe('Renovar pelo link do e-mail', () => {
  it('abre no mensal; trocar de plano e voltar não gera cobrança de novo', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { ...info, anual } } as any);
    abrir();
    await screen.findByText('PIX-MES');
    fireEvent.click(screen.getByRole('button', { name: /12 meses de Premium/ }));
    await screen.findByText('PIX-ANO');
    expect(screen.getByText('400 tokens')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Prefiro 1 mês/ }));
    await screen.findByText('PIX-MES');
    fireEvent.click(screen.getByRole('button', { name: /12 meses de Premium/ }));
    await screen.findByText('PIX-ANO');
    await waitFor(() => expect(vi.mocked(apiClient.post).mock.calls.map((c) => (c[1] as any).plano)).toEqual([undefined, 'anual']));
  });

  it('sem a oferta fica só o mensal', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { ...info, anual: null } } as any);
    abrir();
    await screen.findByText('PIX-MES');
    expect(screen.queryByText(/12 meses/)).toBeNull();
  });
});
