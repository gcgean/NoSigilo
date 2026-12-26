import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExibicaoDaSala, { type Exibicao } from './ExibicaoDaSala';
import AoVivoDaCabine from './AoVivoDaCabine';
import apiClient from '@/utils/apiClient';
import { assistir, publicar } from '@/utils/plateia';

vi.mock('@/utils/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/utils/plateia', () => ({ publicar: vi.fn(), assistir: vi.fn() }));
const toast = vi.fn();
const ouvintes = new Map<string, Set<(d: any) => void>>();
const on = (ev: string, fn: (d: any) => void) => { if (!ouvintes.has(ev)) ouvintes.set(ev, new Set()); ouvintes.get(ev)!.add(fn); };
const off = (ev: string, fn: (d: any) => void) => { ouvintes.get(ev)?.delete(fn); };
const avisa = (ev: string, d: any) => act(() => { ouvintes.get(ev)?.forEach((f) => f(d)); });
vi.mock('@/contexts/SocketContext', () => ({ useSocket: () => ({ on, off }) }));

const trilha = (kind: string) => ({ kind, enabled: true, stop: vi.fn() });
let video: ReturnType<typeof trilha>, som: ReturnType<typeof trilha>;
const abrirCamera = vi.fn();
const pararPub = vi.fn(), pararVer = vi.fn(), onChamar = vi.fn(), onPrecisaAssinar = vi.fn(), onVideoAberto = vi.fn(), fechar = vi.fn();
const doLeo: Exibicao = { id: 'e1', minha: false, dono: { id: 'p1', nome: 'Leo', avatar: null, cat: 'homem' }, ate: 0, assistindo: 3 };
const daBia: Exibicao = { ...doLeo, id: 'e2', dono: { id: 'p2', nome: 'Bia', avatar: null, cat: 'mulher' } };
const FOTO = 'data:image/jpeg;base64,/9j/AAAA';
const tela = (p: Partial<Parameters<typeof ExibicaoDaSala>[0]> = {}) => (
  <ExibicaoDaSala sala="salao" exibicoes={[]} pedindo={false} onFecharPedido={fechar} soOlhando={false} onPrecisaAssinar={onPrecisaAssinar}
    meuNome="Ana" naCabine={false} onChamar={onChamar} onVideoAberto={onVideoAberto} {...p} />
);
const visibilidade = (v: string) => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: v }); act(() => { document.dispatchEvent(new Event('visibilitychange')); }); };

beforeEach(() => {
  vi.clearAllMocks(); ouvintes.clear();
  video = trilha('video'); som = trilha('audio');
  abrirCamera.mockResolvedValue({ getTracks: () => [video, som], getVideoTracks: () => [video], getAudioTracks: () => [som] });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: abrirCamera } });
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  vi.mocked(publicar).mockResolvedValue({ id: 'e9', parar: pararPub, trocarVideo: vi.fn() });
  vi.mocked(assistir).mockResolvedValue({ parar: pararVer });
  vi.mocked(apiClient.get).mockResolvedValue({ data: { fotos: {} } } as any);
  vi.mocked(apiClient.post).mockResolvedValue({ data: { cabine: { vivo: null } } } as any);
});
afterEach(() => { vi.useRealTimers(); visibilidade('visible'); });

const entrarNoAr = async () => {
  abrirCamera.mockClear(); vi.mocked(publicar).mockClear();
  const r = render(tela({ pedindo: true }));
  expect(screen.getByText(/Não mostre o rosto/)).toBeTruthy();
  expect(abrirCamera).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
  const botao = await screen.findByRole('button', { name: /Me exibir pra sala/ });
  expect(som.enabled).toBe(false);
  expect(publicar).not.toHaveBeenCalled();
  fireEvent.click(botao);
  await screen.findByTestId('minha-exibicao');
  return r;
};

describe('Me exibir ao vivo na sala', () => {
  it('aviso, prévia e só então vai ao ar, sem som; encerrar desliga a câmera', async () => {
    await entrarNoAr();
    expect(vi.mocked(publicar).mock.calls[0][1]).toEqual({ sala: 'salao' });
    expect(som.enabled).toBe(false);
    expect(onVideoAberto).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));
    expect(video.stop).toHaveBeenCalled();
    expect(pararPub).toHaveBeenCalled();
    expect(screen.queryByTestId('minha-exibicao')).toBeNull();
  });

  it('entrar numa cabine, sair da Casa ou o servidor encerrar desligam a câmera', async () => {
    const r = await entrarNoAr();
    r.rerender(tela({ naCabine: true }));
    expect(video.stop).toHaveBeenCalledTimes(1);
    r.unmount();
    const r2 = await entrarNoAr();
    avisa('casa.plateia.fim', { id: 'outra' });
    expect(screen.getByTestId('minha-exibicao')).toBeTruthy();
    avisa('casa.plateia.fim', { id: 'e9' });
    expect(screen.queryByTestId('minha-exibicao')).toBeNull();
    r2.unmount();
    const r3 = await entrarNoAr();
    const antes = video.stop.mock.calls.length;
    r3.unmount();
    expect(video.stop.mock.calls.length).toBeGreaterThan(antes);
  });

  it('desistiu enquanto conectava: o que chegou depois é encerrado', async () => {
    let pronto!: (p: any) => void;
    vi.mocked(publicar).mockReturnValue(new Promise((ok) => { pronto = ok; }));
    render(tela({ pedindo: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    fireEvent.click(await screen.findByRole('button', { name: /Me exibir pra sala/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Desistir' }));
    expect(video.stop).toHaveBeenCalled();
    await act(async () => { pronto({ id: 'e9', parar: pararPub, trocarVideo: vi.fn() }); });
    expect(pararPub).toHaveBeenCalled();
    expect(screen.queryByTestId('minha-exibicao')).toBeNull();
  });

  it('saiu da tela: a imagem some na hora e o ao vivo termina em 20 s', async () => {
    await entrarNoAr();
    vi.useFakeTimers();
    visibilidade('hidden');
    expect(video.enabled).toBe(false);
    act(() => { vi.advanceTimersByTime(21_000); });
    expect(video.stop).toHaveBeenCalled();
  });
});

describe('Assistir ao vivo da sala', () => {
  it('o vídeo só abre quando a pessoa toca; dá para chamar pra cabine e fechar', async () => {
    render(tela({ exibicoes: [doLeo] }));
    expect(assistir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('card-exibicao'));
    await waitFor(() => expect(assistir).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText(/visto por Ana/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Chamar pra cabine/ }));
    expect(onChamar).toHaveBeenCalledWith(doLeo.dono);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o vídeo' }));
    expect(pararVer).toHaveBeenCalled();
  });

  it('quem não assina vai para a oferta e o vídeo não abre', () => {
    render(tela({ exibicoes: [doLeo], soOlhando: true }));
    fireEvent.click(screen.getByTestId('card-exibicao'));
    expect(onPrecisaAssinar).toHaveBeenCalled();
    expect(assistir).not.toHaveBeenCalled();
  });

  it('várias ao vivo: miniaturas com foto; tocar abre uma por vez, e trocar fecha a anterior', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { fotos: { e1: FOTO } } } as any);
    render(tela({ exibicoes: [doLeo, daBia] }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Assistir Leo ao vivo' }).querySelector('img')?.getAttribute('src')).toBe(FOTO));
    expect(apiClient.get).toHaveBeenCalledWith('/casa/plateia/miniaturas/salao');
    expect(assistir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Assistir Leo ao vivo' }));
    await act(async () => {});
    expect(screen.getAllByTestId('card-exibicao')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Assistir Bia ao vivo' }));
    await act(async () => {});
    expect(pararVer).toHaveBeenCalledTimes(1);
    expect(vi.mocked(assistir).mock.calls.map((c) => c[0])).toEqual(['e1', 'e2']);
    expect(screen.getAllByTestId('ver-ao-vivo')).toHaveLength(1);
  });

  it('tela cheia não reabre o vídeo; voltar do celular só diminui; terminou, some', async () => {
    const r = render(tela({ exibicoes: [doLeo] }));
    fireEvent.click(screen.getByTestId('card-exibicao'));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Vídeo em tela cheia' }));
    expect(screen.getByTestId('video-aberto').className).toContain('fixed');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(screen.getByTestId('video-aberto').className).not.toContain('fixed');
    expect(assistir).toHaveBeenCalledTimes(1);
    r.rerender(tela({ exibicoes: [] }));
    expect(screen.queryByTestId('video-aberto')).toBeNull();
  });

  it('no ar também vê e assiste os outros; sala cheia avisa antes de abrir a câmera', async () => {
    const r = await entrarNoAr();
    r.rerender(tela({ exibicoes: [{ ...doLeo, id: 'e9', minha: true, assistindo: 4 }, daBia] }));
    expect(screen.getByText(/4 assistindo/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Assistir Bia ao vivo' }));
    await waitFor(() => expect(assistir).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('minha-exibicao')).toBeTruthy();
    r.unmount();
    abrirCamera.mockClear();
    render(tela({ pedindo: true, exibicoes: Array.from({ length: 6 }, (_, i) => ({ ...doLeo, id: `x${i}` })) }));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringContaining('Já tem 6 ao vivo') });
    expect(screen.queryByText(/Não mostre o rosto/)).toBeNull();
  });

  it('quem não assina não recebe miniatura', () => {
    render(tela({ exibicoes: [doLeo], soOlhando: true }));
    expect(apiClient.get).not.toHaveBeenCalled();
  });

  it('denunciar manda o motivo', async () => {
    render(tela({ exibicoes: [doLeo] }));
    fireEvent.click(screen.getByTestId('card-exibicao'));
    fireEvent.click(screen.getByRole('button', { name: 'Denunciar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Parece ser menor de idade' }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/plateia/e1/denunciar', { motivo: 'Parece ser menor de idade' }));
  });
});

describe('Cabine com plateia', () => {
  const cabine = (vivo: any, podePlateia: boolean, pedindo = false) => <AoVivoDaCabine cabineId="c1" vivo={vivo} pedindo={pedindo} onFecharPedido={() => {}} onCabine={() => {}} podePlateia={podePlateia} />;
  it('com a porta aberta, quem chama escolhe; quem é chamado é avisado', async () => {
    const r = render(cabine(null, true, true));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    fireEvent.click(await screen.findByRole('button', { name: /deixar espiarem/ }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/casa/cabine/c1/vivo', { acao: 'chamar', plateia: true }));
    r.unmount();
    render(cabine({ id: 'v1', fase: 'convite', euChamei: false, com: 'Bia', assistindo: null, plateia: true }, true));
    expect(screen.getByText('quem espia vai assistir')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Topo/ }));
    expect(screen.getByText(/Quem espia pela porta vai ver vocês/)).toBeTruthy();
  });
  it('sem o recurso, a tela fica como antes', async () => {
    render(cabine(null, false, true));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(await screen.findByRole('button', { name: /Chamar para o ao vivo/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /espiarem/ })).toBeNull();
  });
});
