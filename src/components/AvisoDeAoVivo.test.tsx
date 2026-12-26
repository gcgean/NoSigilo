import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import AvisoDeAoVivo from './AvisoDeAoVivo';

const ouvintes = new Map<string, (d: any) => void>();
const socket = { on: (e: string, f: any) => { ouvintes.set(e, f); }, off: (e: string) => { ouvintes.delete(e); } };
vi.mock('@/contexts/SocketContext', () => ({ useSocket: () => socket }));
const navegar = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navegar }));
const chega = (e: string, d: any) => act(() => { ouvintes.get(e)!(d); });
const aviso = { id: 'e1', nome: 'Bia', avatar: null, sala: 'Salão Principal', url: '/casa?sala=salao&vivo=e1' };

describe('aviso de quem está ao vivo, fora da Casa', () => {
  it('mostra, abre o vídeo ao tocar e some quando o ao vivo termina', () => {
    render(<AvisoDeAoVivo />);
    expect(screen.queryByRole('status')).toBeNull();
    chega('casa.vivo.aviso', aviso);
    chega('casa.vivo.fim', { id: 'outro' });
    fireEvent.click(screen.getByText('Bia está ao vivo'));
    expect(navegar).toHaveBeenCalledWith('/casa?sala=salao&vivo=e1');
    expect(screen.queryByRole('status')).toBeNull();
    chega('casa.vivo.aviso', aviso);
    chega('casa.vivo.fim', { id: 'e1' });
    expect(screen.queryByRole('status')).toBeNull();
  });
  it("dentro d'A Casa não aparece", () => {
    render(<AvisoDeAoVivo escondido />);
    chega('casa.vivo.aviso', aviso);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
