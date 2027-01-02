import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import Planos from './Planos';
import { planosService } from '@/services/api';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'eu', lookingFor: [] } }) }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/services/api', () => ({ planosService: { ver: vi.fn(), salvar: vi.fn(), responder: vi.fn(), apagar: vi.fn() }, chatService: {} }));

const perfil = (id: string, extra: object = {}) => ({ id, name: `Perfil ${id}`, avatar: null, city: 'Natal', distanceKm: 40, emComum: { dias: ['sabado'], oQue: ['conhecer'] }, ...extra });
const plano = { dias: ['sexta', 'sabado'], comQuem: ['casal'], oQue: ['conhecer'], raioKm: 25, cidade: null, uf: null };
const dados = (extra: object = {}) => ({ liberado: true, aberto: true, temLocal: true, tipo: 'casal', dias: ['sabado', 'domingo'], datas: {}, plano, perfis: [], toparam: [], respondidos: [], encontros: [], alguemTopou: false, sugestao: null, ...extra });
const Rota = () => { const l = useLocation(); return <i data-testid="rota">{l.pathname + l.search}</i>; };
const abrir = async (extra: object, url = '/planos') => { vi.mocked(planosService.ver).mockResolvedValue(dados(extra) as any); render(<MemoryRouter initialEntries={[url]}><Planos /><Rota /></MemoryRouter>); await act(async () => {}); };

describe('Encontros: lista', () => {
  beforeEach(() => vi.clearAllMocks());
  it('avisa que alguém topou, sem dizer quem, e o texto do segredo é verdadeiro', async () => {
    vi.mocked(planosService.responder).mockResolvedValue({ combinou: false });
    await abrir({ alguemTopou: true, perfis: [perfil('1', { vemAteVoce: true }), perfil('2')] });
    expect(screen.getByText('🤫 Alguém topou com você')).toBeTruthy();
    expect(screen.getAllByText(/topa ir até você/)).toHaveLength(1);
    expect(screen.getByText(/não mostra o seu nome/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Topamos' })[0]); });
    expect(toast.mock.calls[0][0].description).toContain('sem o seu nome');
    expect(screen.queryByText(/Ninguém é avisado/)).toBeNull();
  });
  it('lista vazia: um toque aumenta a distância e mantém o resto', async () => {
    vi.mocked(planosService.salvar).mockResolvedValue({ ok: true });
    await abrir({ sugestao: { raioKm: 100, quantos: 3 } });
    expect(screen.getByText('Tem 3 perfis que querem o mesmo a até 100 km')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ver até 100 km' })); });
    expect(planosService.salvar).toHaveBeenCalledWith({ ...plano, raioKm: 100, dias: ['sabado'] });
    expect(planosService.ver).toHaveBeenCalledTimes(2);
  });
  it('os dois toparam: vai direto para a conversa', async () => {
    vi.mocked(planosService.responder).mockResolvedValue({ combinou: true, conversationId: 'c9', nome: 'Perfil 1' });
    await abrir({ perfis: [perfil('1')] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Topamos' })); });
    expect(screen.getByTestId('rota').textContent).toBe('/chat?conversationId=c9');
    expect(toast.mock.calls[0][0].title).toContain('Perfil 1 também topou');
  });
  it('pelo aviso: abre direto nas fotos para responder e, ao fechar, mostra a lista', async () => {
    await abrir({ perfis: [perfil('1'), perfil('2')] }, '/planos?responder=1');
    expect(screen.getByText('Vocês topam sair?')).toBeTruthy(); expect(screen.getByText('1 de 2')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Fechar sem responder' })); });
    expect(screen.queryByText('Vocês topam sair?')).toBeNull();
    expect(screen.getByTestId('rota').textContent).toBe('/planos');
    expect(planosService.ver).toHaveBeenCalledTimes(2);
  });
  it('pelo menu, ou sem ninguém para responder: só a página', async () => {
    await abrir({ perfis: [perfil('1')] });
    expect(screen.queryByText('Vocês topam sair?')).toBeNull();
  });
  it('sem ninguém nem mais longe, não oferece botão', async () => {
    await abrir({});
    expect(screen.queryByRole('button', { name: /Ver até/ })).toBeNull();
  });
});
