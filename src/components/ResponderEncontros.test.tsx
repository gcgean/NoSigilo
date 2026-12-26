import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import ResponderEncontros from './ResponderEncontros';
import { planosService } from '@/services/api';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'eu' } }) }));
vi.mock('@/services/api', () => ({ planosService: { responder: vi.fn() } }));
const perfil = (n: number) => ({ id: `p${n}`, name: `Perfil ${n}`, avatar: null, distanceKm: 5, city: 'Fortaleza', emComum: { dias: ['sabado', 'domingo'], oQue: ['conhecer'] } });
const dados = (n: number, extra = {}) => ({ liberado: true, aberto: true, tipo: 'casal', plano: { dias: ['sabado'] }, perfis: Array.from({ length: n }, (_, i) => perfil(i + 1)), ...extra }) as any;
const Onde = () => { const l = useLocation(); return <i data-testid="onde">{l.pathname + l.search}</i>; };
const abrir = (d: any) => { const onFechar = vi.fn(); render(<MemoryRouter initialEntries={['/feed']}><ResponderEncontros dados={d} onFechar={onFechar} /><Onde /></MemoryRouter>); return onFechar; };
const tocar = async (nome: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: nome })); }); };

describe('responder os Encontros ao abrir o app', () => {
  beforeEach(() => { vi.mocked(planosService.responder).mockReset(); vi.mocked(planosService.responder).mockResolvedValue({ combinou: false }); });

  it('uma foto por vez, até cinco, e o resto fica em /planos', async () => {
    abrir(dados(7));
    expect(screen.getByText('Vocês topam sair?')).toBeTruthy();
    expect(screen.getByText('1 de 5')).toBeTruthy();
    expect(screen.getByText('Sábado e domingo: barzinho')).toBeTruthy();
    await tocar('Topamos');
    expect(planosService.responder).toHaveBeenCalledWith('p1', 'topo');
    expect(screen.getByText('Perfil 2')).toBeTruthy();
    for (let i = 0; i < 4; i++) await tocar('Passar');
    expect(screen.getByText('Se toparem também, o chat abre e a gente avisa.')).toBeTruthy();
    await tocar('Ver mais 2');
    expect(screen.getByTestId('onde').textContent).toBe('/planos');
  });
  it('os dois toparam: fecha e abre a conversa', async () => {
    vi.mocked(planosService.responder).mockResolvedValue({ combinou: true, conversationId: 'c9', nome: 'Perfil 1' });
    const onFechar = abrir(dados(2));
    await tocar('Topamos');
    expect(onFechar).toHaveBeenCalled();
    expect(screen.getByTestId('onde').textContent).toBe('/chat?conversationId=c9');
  });
  it('erro mantém a mesma pessoa; quem saiu da lista é pulado', async () => {
    vi.mocked(planosService.responder).mockRejectedValueOnce({ response: { status: 500 } });
    abrir(dados(2));
    await tocar('Topamos');
    expect(screen.getByText('Perfil 1')).toBeTruthy();
    vi.mocked(planosService.responder).mockRejectedValueOnce({ response: { status: 404 } });
    await tocar('Topamos');
    expect(screen.getByText('Perfil 2')).toBeTruthy();
  });
  it('não diz quem topou, só que alguém topou', () => {
    abrir(dados(2, { alguemTopou: true, tipo: 'homem' }));
    expect(screen.getByText('Você topa sair?')).toBeTruthy();
    expect(screen.getByText('Alguém desta lista já topou. Responda para descobrir.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Topo' })).toBeTruthy();
  });
});
