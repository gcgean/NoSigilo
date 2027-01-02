import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/utils/apiClient';
import CabineDaCasa from './CabineDaCasa';

vi.mock('@/utils/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/utils/somDaCasa', async (orig) => ({ ...(await orig<any>()), tocarSomDaCasa: vi.fn() }));
const ouvintes = new Map<string, (d: any) => void>();
vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => ({ on: (ev: string, fn: (d: any) => void) => ouvintes.set(ev, fn), off: vi.fn() }),
}));

const eu = { id: 'eu', nome: 'Casal A', avatar: null, cat: 'casal' };
const ela = { id: 'ela', nome: 'Bia', avatar: null, cat: 'mulher' };
const lola = (id: string, texto: string, convite?: string) => ({ id, tipo: 'lola', texto, criadoEm: new Date().toISOString(), convite });
const cabine = (extra: Record<string, unknown>) => ({
  id: 'c1', membros: [eu, ela], aberta: false, votosPorta: 0, voteiPorta: false, espectadores: 0, eu: 'eu', decido: true,
  souMembro: true, souEspectador: false, entradas: [], pedi: false, quente: false, votosQuente: 0, voteiQuente: false,
  nivel: 0, calor: 0, nivelLiberado: 0, mensagens: [], ...extra,
});

const abrir = async (cab: Record<string, unknown>) => {
  vi.mocked(apiClient.post).mockImplementation(async (url: string) => (url.endsWith('/estado') ? { data: { cabine: cab } } : { data: { ok: true } }) as any);
  render(<MemoryRouter><CabineDaCasa cabineId="c1" modo="membro" meuIdPublico="eu" convidaveis={[]} onVoltar={() => {}} onSaiu={() => {}} /></MemoryRouter>);
  await screen.findByText(/Lola · anfitriã IA/i, undefined, { timeout: 3000 }).catch(() => null);
};

beforeEach(() => {
  vi.mocked(apiClient.post).mockReset(); ouvintes.clear();
  Element.prototype.scrollTo = vi.fn() as any; Element.prototype.scrollBy = vi.fn() as any; Element.prototype.scrollIntoView = vi.fn();
});

describe('Convites da Lola dentro da cabine', () => {
  it('convite "brincar" mostra as 3 ações leves e faz a ação direto (sem abrir o painel)', async () => {
    await abrir(cabine({ mensagens: [lola('m1', 'Querem esquentar?', 'brincar')] }));
    const beijo = await screen.findByRole('button', { name: /Beijar/i });
    expect(screen.getAllByRole('button').filter((b) => /Beijar|Pescoço|Passar a mão/i.test(b.textContent || ''))).toHaveLength(3);
    fireEvent.click(beijo);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/acao', { acao: 'beijo', alvo: 'ela' }));
    expect(screen.queryByText(/Tesão/)).toBeNull();
  });

  it('as ações leves somem quando a Lola já liberou o próximo nível', async () => {
    await abrir(cabine({ nivelLiberado: 1, calor: 30, mensagens: [lola('m1', 'Querem esquentar?', 'brincar')] }));
    await screen.findByText('Querem esquentar?');
    expect(screen.queryByRole('button', { name: /Beijar/i })).toBeNull();
  });

  it('convite "liberar" mostra o botão de topar só na última mensagem desse tipo', async () => {
    await abrir(cabine({ nivelLiberado: 2, calor: 60, mensagens: [lola('m1', 'liberei as PRELIMINARES', 'liberar'), lola('m2', 'liberei a TRANSA', 'liberar')] }));
    const botoes = await screen.findAllByRole('button', { name: /Topo esquentar/i });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/esquentar', { quer: true }));
  });

  it('convite "jogos" mostra dado e provocação com a cabine quente', async () => {
    await abrir(cabine({ quente: true, voteiQuente: true, mensagens: [lola('m1', 'Todos toparam', 'jogos')] }));
    fireEvent.click(await screen.findByRole('button', { name: /Jogar o dado/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/provocacao', { dado: true }));
    // Dado/provocação não ficam mais na barra do topo.
    expect(screen.getAllByRole('button', { name: /Provocação/i })).toHaveLength(1);
  });

  it('pedido para esquentar aparece como faixa compacta, sem abrir o painel por cima do chat', async () => {
    await abrir(cabine({}));
    await waitFor(() => expect(ouvintes.has('casa.cabine.esquentar')).toBe(true));
    act(() => ouvintes.get('casa.cabine.esquentar')!({ cabineId: 'c1', nome: 'Bia' }));
    expect(await screen.findByText(/quer esquentar\. Topa\?/)).toBeTruthy();
    expect(screen.queryByText(/Tesão/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Topo 🔥/ }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/esquentar', { quer: true }));
    expect(screen.queryByText(/quer esquentar\. Topa\?/)).toBeNull();
  });
});

describe('Cabine com pouco texto e porta aberta', () => {
  it('entra direto na conversa, sem tutorial, com a porta aberta à vista', async () => {
    localStorage.clear();
    await abrir(cabine({ aberta: true, espectadores: 2 }));
    expect(await screen.findByText('👀 Porta aberta · 2 espiando')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Fechar porta/ }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/porta', { abrir: false }));
  });

  const espiar = async (paraEspiar: string[], onPular = vi.fn(), onVerOutras?: () => void) => {
    const cab = cabine({ aberta: true, souMembro: false, souEspectador: true, espectadores: 1 });
    vi.mocked(apiClient.post).mockImplementation(async () => ({ data: { cabine: cab } }) as any);
    const tela = render(<MemoryRouter><CabineDaCasa cabineId="c1" modo="espiar" meuIdPublico="eu" convidaveis={[]} onVoltar={() => {}} onSaiu={() => {}} paraEspiar={paraEspiar} onPular={onPular} onVerOutras={onVerOutras} /></MemoryRouter>);
    await screen.findByRole('button', { name: /Quero entrar/ });
    return { ...tela, onPular };
  };

  it('quem espia pula de cabine nas setas ou arrastando, e sai da lista ao trocar', async () => {
    const { onPular, container, unmount } = await espiar(['c0', 'c1', 'c2']);
    expect(screen.getByText('👀 Você está espiando · 2 de 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima cabine' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cabine anterior' }));
    const arrastar = (x: number, y = 0) => {
      fireEvent.touchStart(container.lastElementChild!, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(container.lastElementChild!, { changedTouches: [{ clientX: 200 + x, clientY: 200 + y }] });
    };
    arrastar(-120); arrastar(120);
    arrastar(-90, 300); // rolando a conversa: não troca
    expect(onPular.mock.calls.map((c) => c[0])).toEqual(['c2', 'c0', 'c2', 'c0']);
    unmount();
    expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/sair', { soEspiar: true });
  });

  it('só uma na sala: sem setas, e oferece as outras da Casa', async () => {
    const verOutras = vi.fn();
    await espiar(['c1'], vi.fn(), verOutras);
    expect(screen.queryByRole('button', { name: 'Próxima cabine' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Outras/ }));
    expect(verOutras).toHaveBeenCalled();
  });

  it('sem assinatura: abre a oferta direto, em vez de só avisar', async () => {
    const assinar = vi.fn(), saiu = vi.fn();
    vi.mocked(apiClient.post).mockRejectedValue({ response: { status: 403, data: { error: 'premium_required' } } });
    render(<MemoryRouter><CabineDaCasa cabineId="c1" modo="espiar" meuIdPublico="eu" convidaveis={[]} onVoltar={() => {}} onSaiu={saiu} onPrecisaAssinar={assinar} /></MemoryRouter>);
    await waitFor(() => expect(assinar).toHaveBeenCalled());
    expect(saiu).not.toHaveBeenCalled();
  });
});

describe('teclado do iPhone na cabine (01/01/2027)', () => {
  it('sobe o campo de escrever, esconde as ações e volta ao normal ao fechar', async () => {
    const vv = Object.assign(new EventTarget(), { height: 932, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', vv); vi.stubGlobal('innerHeight', 932);
    try {
      await abrir(cabine({ calor: 30, mensagens: [lola('m1', 'Oi')] }));
      const campo = await screen.findByPlaceholderText(/Escreva/);
      const tela = campo.closest('.fixed') as HTMLElement;
      expect(screen.getByTestId('respostas-quentes')).toBeTruthy();
      act(() => { campo.focus(); vv.height = 590; vv.dispatchEvent(new Event('resize')); });
      expect(tela.style.paddingBottom).toBe('342px');
      expect(screen.queryByTestId('respostas-quentes')).toBeNull();
      // O iPhone deslocou a área visível: o recuo se divide entre cima e baixo.
      act(() => { vv.offsetTop = 100; vv.dispatchEvent(new Event('scroll')); });
      expect(tela.style.paddingBottom).toBe('242px');
      act(() => { campo.blur(); vv.height = 932; vv.offsetTop = 0; vv.dispatchEvent(new Event('resize')); });
      expect(screen.getByTestId('respostas-quentes')).toBeTruthy();
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('nomes das ações da transa (02/01/2027)', () => {
  const botoes = async (minha: string, dela: string) => {
    await abrir(cabine({ quente: true, voteiQuente: true, calor: 100, nivel: 2, nivelLiberado: 2, membros: [{ ...eu, cat: minha }, { ...ela, cat: dela }], mensagens: [lola('m1', 'Oi')] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir as ações na cabine' }));
    fireEvent.click(await screen.findByRole('button', { name: /Transa/ }));
    return screen.getAllByRole('button').map((b) => b.textContent?.trim());
  };
  it('casal com casal: cavalgar na pica e dar o cuzinho', async () => {
    const b = await botoes('casal', 'casal');
    expect(b).toContain('🔥 Cavalgar na pica'); expect(b).toContain('🍑 Dar o cuzinho'); expect(b).not.toContain('🍑 Anal');
  });
  it('homem com mulher: o botão muda de lado', async () => {
    const b = await botoes('homem', 'mulher');
    expect(b).toContain('🔥 Cavalgar'); expect(b).toContain('🍑 Comer o cuzinho');
  });
});

describe('com dois topando já libera, só entre quem topou (02/01/2027)', () => {
  const leo = { id: 'leo', nome: 'Leo', avatar: null, cat: 'homem' };
  const tres = (eu_: boolean) => cabine({ quente: true, votosQuente: 2, voteiQuente: eu_, calor: 100, nivel: 2, nivelLiberado: 2,
    membros: [{ ...eu, topou: eu_ }, { ...ela, topou: true }, { ...leo, topou: !eu_ }], mensagens: [lola('m1', 'Oi')] });
  const abrirAcoes = async () => fireEvent.click(await screen.findByRole('button', { name: 'Abrir as ações na cabine' }));
  const quentes = () => vi.mocked(apiClient.post).mock.calls.filter((x) => String(x[0]).endsWith('/acao')).map((x) => x[1]);

  it('topei: a ação vai direto para quem topou; quem não topou fica com cadeado', async () => {
    await abrir(tres(true)); await abrirAcoes();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Cavalgar/ })); });
    expect(quentes()).toEqual([{ acao: 'cavalgar', alvo: 'ela' }]);
    fireEvent.click(screen.getByRole('button', { name: '🔒 Leo' }));
    expect(screen.getByText(/Leo ainda não topou/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cavalgar/ })).toHaveProperty('disabled', true);
  });
  it('não topei: nada liberado para mim até tocar em Liberar', async () => {
    await abrir(tres(false)); await abrirAcoes();
    expect(screen.getByRole('button', { name: /Cavalgar/ })).toHaveProperty('disabled', true);
    expect(screen.queryByRole('button', { name: /Dado/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Liberar preliminares e transa/ }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/esquentar', { quer: true }));
  });
});
