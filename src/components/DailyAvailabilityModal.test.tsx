import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import DailyAvailabilityModal from './DailyAvailabilityModal';
import { planosService } from '@/services/api';

const { user, updateUser } = vi.hoisted(() => ({ user: { id: 'u1', avatar: 'a.jpg', gender: 'Casal (Ele/Ela)', availabilityStatus: 'week' as string | null }, updateUser: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, updateUser }) }));
vi.mock('@/services/api', () => ({ planosService: { ver: vi.fn() } }));

const Onde = () => <i data-testid="onde">{useLocation().pathname}</i>;
const abrir = async (rota = '/feed') => { await act(async () => { render(<MemoryRouter initialEntries={[rota]}><DailyAvailabilityModal /><Onde /></MemoryRouter>); }); };

describe('pergunta de disponibilidade no fim de semana', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 25, 12)); // sexta
    vi.clearAllMocks(); localStorage.clear(); localStorage.setItem('nosigilo:planos-liberado', '1'); user.availabilityStatus = 'week';
  });
  afterEach(() => vi.useRealTimers());

  it('pergunta a quem não marcou, mesmo com "Esta semana", e leva ao plano', async () => {
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: null } as any);
    await abrir();
    expect(screen.getByText('Querem sair neste fim de semana?')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText('Disponível hoje')); });
    expect(updateUser).toHaveBeenCalledWith({ availabilityStatus: 'now' });
    expect(screen.getByTestId('onde').textContent).toBe('/planos');
  });
  it('não pergunta a quem já marcou o plano, nem duas vezes no dia, nem na tela dos planos', async () => {
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: { dias: ['sabado'] } } as any);
    await abrir();
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.mocked(planosService.ver).mockClear();
    await abrir('/planos');
    localStorage.setItem('nosigilo:avail-shown-date', new Date().toDateString());
    await abrir();
    expect(planosService.ver).not.toHaveBeenCalled();
  });
});
