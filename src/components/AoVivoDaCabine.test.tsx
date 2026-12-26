import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import apiClient from '@/utils/apiClient';
import AoVivoDaCabine, { type VivoDaCabine } from './AoVivoDaCabine';

vi.mock('@/utils/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
const toast = vi.fn();
const ouvintes = new Map<string, (d: any) => void>();
const on = (ev: string, fn: (d: any) => void) => { ouvintes.set(ev, fn); };
const off = vi.fn();
vi.mock('@/contexts/SocketContext', () => ({ useSocket: () => ({ on, off }) }));

const trilha = (kind: string) => ({ kind, enabled: true, stop: vi.fn() });
let video: ReturnType<typeof trilha>, som: ReturnType<typeof trilha>;
const conexoes: any[] = [];
class Conexao {
  remoteDescription: any = null; localDescription: any = null; connectionState = 'new';
  close = vi.fn(); addTrack = vi.fn(); addIceCandidate = vi.fn(async () => {}); getSenders = () => [];
  onconnectionstatechange: (() => void) | null = null;
  constructor(public config: any) { conexoes.push(this); }
  async createOffer() { return { type: 'offer', sdp: 'v=0 oferta' }; }
  async createAnswer() { return { type: 'answer', sdp: 'v=0 resposta' }; }
  async setLocalDescription(d: any) { this.localDescription = d; }
  async setRemoteDescription(d: any) { this.remoteDescription = d; }
}
const abrirCamera = vi.fn();
const convite: VivoDaCabine = { id: 'v1', fase: 'convite', euChamei: false, com: 'Bia' };
const tela = (vivo: VivoDaCabine | null, pedindo = false) =>
  <AoVivoDaCabine cabineId="c1" vivo={vivo} pedindo={pedindo} onFecharPedido={() => {}} onCabine={() => {}} meuNome="Ana" />;
const chamadas = (rota: string) => vi.mocked(apiClient.post).mock.calls.filter((c) => c[0] === `/casa/cabine/c1/${rota}`).map((c) => c[1] as any);

beforeEach(() => {
  video = trilha('video'); som = trilha('audio'); conexoes.length = 0; toast.mockReset(); ouvintes.clear();
  const s = { getTracks: () => [video, som], getVideoTracks: () => [video], getAudioTracks: () => [som] };
  abrirCamera.mockReset().mockResolvedValue(s);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: abrirCamera } });
  vi.stubGlobal('RTCPeerConnection', Conexao);
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  vi.mocked(apiClient.get).mockReset().mockResolvedValue({ data: { iceServers: [{ urls: ['turn:x'] }], soRetransmissor: true } } as any);
  vi.mocked(apiClient.post).mockReset().mockResolvedValue({ data: { ok: true, cabine: { vivo: { id: 'v1' } } } } as any);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Câmera ao vivo na cabine', () => {
  it('chamar passa pelo aviso e pela prévia, com o microfone desligado, e só então avisa o outro', async () => {
    render(tela(null, true));
    expect(screen.getByText(/Não mostre o rosto/)).toBeTruthy();
    expect(abrirCamera).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    await screen.findByText('Confira antes de aparecer');
    expect(som.enabled).toBe(false);
    expect(chamadas('vivo')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /Chamar para o ao vivo/ }));
    await waitFor(() => expect(chamadas('vivo')).toEqual([{ acao: 'chamar' }]));
    expect(conexoes).toHaveLength(0);
  });

  it('desistir na prévia desliga a câmera e não avisa ninguém', async () => {
    render(tela(null, true));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Desistir' }));
    expect(video.stop).toHaveBeenCalled();
    expect(chamadas('vivo')).toEqual([]);
  });

  it('"Agora não" recusa sem abrir a câmera', () => {
    render(tela(convite));
    fireEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(chamadas('vivo')).toEqual([{ acao: 'recusar', vivoId: 'v1' }]);
    expect(abrirCamera).not.toHaveBeenCalled();
  });

  it('aceitar liga só pelo retransmissor, responde a oferta que chegou antes e desliga quando o outro encerra', async () => {
    const r = render(tela(convite));
    fireEvent.click(screen.getByRole('button', { name: /Topo/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    // A configuração demora: a oferta chega antes e não pode se perder.
    let soltar: (v: any) => void = () => {};
    vi.mocked(apiClient.get).mockReturnValue(new Promise((ok) => { soltar = ok; }) as any);
    fireEvent.click(await screen.findByRole('button', { name: /Entrar ao vivo/ }));
    await waitFor(() => expect(apiClient.get).toHaveBeenCalled());
    r.rerender(tela({ ...convite, fase: 'ligado' }));
    act(() => ouvintes.get('casa.cabine.vivo.sinal')!({ cabineId: 'c1', vivoId: 'v1', sinal: { tipo: 'oferta', sdp: 'v=0 oferta' } }));
    await act(async () => { soltar({ data: { iceServers: [], soRetransmissor: true } }); });
    await waitFor(() => expect(chamadas('vivo/sinal')).toEqual([{ vivoId: 'v1', sinal: { tipo: 'resposta', sdp: 'v=0 resposta' } }]));
    expect(conexoes[0].config.iceTransportPolicy).toBe('relay');
    expect(screen.getAllByText(/visto por Ana/).length).toBeGreaterThan(0);

    r.rerender(tela(null));
    expect(conexoes[0].close).toHaveBeenCalled();
    expect(video.stop).toHaveBeenCalled();
    expect(screen.queryByTestId('ao-vivo')).toBeNull();
  });

  it('denunciar desliga na hora; sair da cabine com a câmera ligada avisa o outro', async () => {
    const ligar = async () => {
      const r = render(tela(null, true));
      fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
      fireEvent.click(await screen.findByRole('button', { name: /Chamar para o ao vivo/ }));
      await waitFor(() => expect(chamadas('vivo').some((c) => c.acao === 'chamar')).toBe(true));
      await act(async () => {});
      r.rerender(tela({ id: 'v1', fase: 'ligado', euChamei: true, com: 'Bia' }));
      await waitFor(() => expect(chamadas('vivo/sinal')[0]?.sinal.tipo).toBe('oferta'));
      return r;
    };
    const um = await ligar();
    fireEvent.click(screen.getByRole('button', { name: /Denunciar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Fez algo que eu não aceitei' }));
    expect(video.stop).toHaveBeenCalled();
    await waitFor(() => expect(chamadas('vivo').at(-1)).toEqual({ acao: 'denunciar', vivoId: 'v1', motivo: 'Fez algo que eu não aceitei' }));
    um.unmount();
    vi.mocked(apiClient.post).mockClear();

    const dois = await ligar();
    dois.unmount();
    expect(chamadas('vivo').at(-1)).toEqual({ acao: 'encerrar', vivoId: 'v1' });
  });

  it('só assistir: entra sem abrir a câmera e pode ligar a sua depois, sem mandar nada antes de confirmar', async () => {
    const lugares = ['audio', 'video'].map((kind) => ({ receiver: { track: { kind } }, direction: 'recvonly', sender: { replaceTrack: vi.fn(async () => {}) } }));
    (Conexao.prototype as any).getTransceivers = () => lugares;
    const r = render(tela({ ...convite, assistindo: null }));
    fireEvent.click(screen.getByRole('button', { name: /Só assistir/ }));
    await waitFor(() => expect(chamadas('vivo')).toEqual([{ acao: 'aceitar', vivoId: 'v1', soAssistir: true }]));
    r.rerender(tela({ ...convite, fase: 'ligado', assistindo: 'eu' }));
    await waitFor(() => expect(conexoes).toHaveLength(1));
    await act(async () => ouvintes.get('casa.cabine.vivo.sinal')!({ cabineId: 'c1', vivoId: 'v1', sinal: { tipo: 'oferta', sdp: 'v=0 oferta' } }));
    await waitFor(() => expect(chamadas('vivo/sinal')).toHaveLength(1));
    expect(abrirCamera).not.toHaveBeenCalled();
    expect(conexoes[0].addTrack).not.toHaveBeenCalled();
    expect(lugares.every((l) => l.direction === 'sendrecv')).toBe(true);
    expect(screen.queryByLabelText('Esconder a minha câmera')).toBeNull();

    // Desistir na prévia continua assistindo.
    fireEvent.click(screen.getByRole('button', { name: /Ligar a minha/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Desistir' }));
    expect(video.stop).toHaveBeenCalled();
    expect(conexoes[0].close).not.toHaveBeenCalled();
    expect(lugares[1].sender.replaceTrack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Ligar a minha/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    fireEvent.click(await screen.findByRole('button', { name: /Ligar a minha câmera/ }));
    await waitFor(() => expect(lugares[1].sender.replaceTrack).toHaveBeenCalledWith(video));
    expect(chamadas('vivo').at(-1)).toEqual({ acao: 'camera', vivoId: 'v1' });
    expect(som.enabled).toBe(false);
  });

  it('servidor antigo não mostra "Só assistir"', () => {
    render(tela(convite));
    expect(screen.queryByRole('button', { name: /Só assistir/ })).toBeNull();
  });
});
