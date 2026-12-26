import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import DailyAvailabilityModal from './DailyAvailabilityModal';
import { planosService } from '@/services/api';
import { encontrosPendentes, guardarRespostasPendentes, marcarEncontrosVistos, respostasPendentes } from '@/utils/disponibilidade';
import { abrirJanelaDoDia, casaLiberouAVez, esquecerJanelas } from '@/utils/janelaDoDia';

const { user, updateUser } = vi.hoisted(() => ({ user: { id: 'u1', avatar: 'a.jpg', gender: 'Casal (Ele/Ela)', city: 'Fortaleza', birthDate: '1990-05-05', lookingFor: ['Mulher'], availabilityStatus: 'week' as string | null }, updateUser: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, updateUser }) }));
vi.mock('@/services/api', () => ({ planosService: { ver: vi.fn(), responder: vi.fn() } }));

const Onde = () => <i data-testid="onde">{useLocation().pathname}</i>;
const abrir = async (rota = '/feed') => { await act(async () => { render(<MemoryRouter initialEntries={[rota]}><DailyAvailabilityModal /><Onde /></MemoryRouter>); }); };

describe('pergunta de disponibilidade no fim de semana', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 25, 12)); // sexta
    vi.clearAllMocks(); localStorage.clear(); esquecerJanelas(); casaLiberouAVez(); localStorage.setItem('nosigilo:planos-liberado', '1'); user.availabilityStatus = 'week';
  });
  afterEach(() => vi.useRealTimers());

  it('pergunta a quem não marcou, mesmo com "Esta semana", e leva ao plano', async () => {
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: null } as any);
    await abrir();
    expect(screen.getByText('Querem sair neste fim de semana?')).toBeTruthy();
    expect(localStorage.getItem('nosigilo:avail-shown-date')).toBe(new Date().toDateString());
    await act(async () => { fireEvent.click(screen.getByText('Disponível hoje')); });
    expect(updateUser).toHaveBeenCalledWith({ availabilityStatus: 'now' });
    expect(screen.getByTestId('onde').textContent).toBe('/planos');
  });
  it('na sexta vem antes da Casa até ser vista uma vez no fim de semana, mesmo na 1ª abertura do aparelho', async () => {
    vi.mocked(planosService.ver).mockImplementation(async () => { localStorage.setItem('nosigilo:planos-liberado', '1'); return { liberado: true, aberto: true, plano: null } as any; });
    localStorage.removeItem('nosigilo:planos-liberado'); esquecerJanelas();
    expect(encontrosPendentes('week')).toBe(true);
    await abrir();
    expect(screen.getByText(/Novidade: Encontros/)).toBeTruthy();
    expect(encontrosPendentes('week')).toBe(false); // vista: no sábado a vez volta para a Casa
    expect(encontrosPendentes('week', new Date(2026, 11, 27, 12))).toBe(false);
    expect(encontrosPendentes('week', new Date(2027, 0, 1, 12))).toBe(true); // próximo fim de semana
  });
  it('quem já marcou não segura a vez das outras janelas; quem não quer sair não é chamado', async () => {
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: { dias: ['sabado'] } } as any);
    expect(encontrosPendentes('not_looking')).toBe(false);
    await abrir();
    expect(encontrosPendentes('week')).toBe(false);
  });
  it('já vista no fim de semana: na sexta espera a Casa, e não abre se ela já apareceu hoje', async () => {
    marcarEncontrosVistos();
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: null } as any);
    esquecerJanelas();
    await abrir();
    expect(screen.queryByRole('dialog')).toBeNull();
    abrirJanelaDoDia('casa');
    await act(async () => { casaLiberouAVez(); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('sem o convite da Casa, a pergunta aparece quando chega a vez', async () => {
    marcarEncontrosVistos();
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, plano: null } as any);
    esquecerJanelas();
    await abrir();
    await act(async () => { casaLiberouAVez(); });
    expect(screen.getByRole('dialog')).toBeTruthy();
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
  it('marcou e falta responder: na sexta passa na frente da Casa, uma vez por dia', async () => {
    marcarEncontrosVistos(); guardarRespostasPendentes(2); esquecerJanelas();
    expect(encontrosPendentes('week')).toBe(true);
    const perfis = [{ id: 'p1', name: 'Perfil 1', avatar: null, distanceKm: 3, emComum: { dias: ['sabado'], oQue: ['conhecer'] } }];
    vi.mocked(planosService.ver).mockResolvedValue({ liberado: true, aberto: true, tipo: 'casal', plano: { dias: ['sabado'] }, perfis } as any);
    await abrir();
    expect(screen.getByText('Vocês topam sair?')).toBeTruthy();
    expect(abrirJanelaDoDia('casa')).toBe(false);
    expect(respostasPendentes()).toBe('nao');
    expect(respostasPendentes(new Date(2026, 11, 26, 12))).toBe('sim');
  });
});
