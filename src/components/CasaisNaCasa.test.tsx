import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CasaisNaCasa from './CasaisNaCasa';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(async () => ({ data: {} })) }));
vi.mock('@/utils/apiClient', () => ({ default: { get, post } }));

const ana = { id: 'a', nome: 'Ana', avatar: null, cat: 'mulher', cidade: 'Fortaleza', combina: null, sala: null };
const bia = { id: 'b', nome: 'Bia e Leo', avatar: null, cat: 'casal', cidade: null, combina: null, sala: 'Salão' };
const montar = (props = {}) => render(<CasaisNaCasa sala="cuckold" avatar={() => null} onChamar={vi.fn(async () => true)} onVerPerfil={vi.fn()} {...props} />);
const abrir = async () => { fireEvent.click(await screen.findByText('Ver')); };

describe('Combinam com vocês', () => {
  beforeEach(() => { localStorage.clear(); get.mockReset(); get.mockResolvedValue({ data: { pessoas: [ana, bia] } }); });

  it('mostra onde cada um está e chama com um toque; os outros esperam o prazo do servidor', async () => {
    const onChamar = vi.fn(async () => true);
    montar({ onChamar });
    await abrir();
    expect(await screen.findByText('Fortaleza')).toBeTruthy();
    expect(screen.getByText('No Salão')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Chamar pra cabine')[0]);
    await waitFor(() => expect(screen.getByText('Convite enviado')).toBeTruthy());
    expect(onChamar).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect((screen.getByText('Chamar pra cabine') as HTMLButtonElement).disabled).toBe(true);
  });

  it('nasce como uma linha e só mostra os cartões no toque', async () => {
    montar();
    expect(await screen.findByText('2 perfis combinam com vocês')).toBeTruthy();
    expect(screen.queryByText('Chamar pra cabine')).toBeNull();
    await abrir();
    expect(screen.getAllByText('Chamar pra cabine')).toHaveLength(2);
    fireEvent.click(screen.getByText('Recolher'));
    expect(screen.queryByText('Chamar pra cabine')).toBeNull();
  });

  it('convite que não saiu deixa tentar de novo', async () => {
    montar({ onChamar: vi.fn(async () => false) });
    await abrir();
    fireEvent.click((await screen.findAllByText('Chamar pra cabine'))[0]);
    await waitFor(() => expect(screen.getAllByText('Chamar pra cabine').every((b) => !(b as HTMLButtonElement).disabled)).toBe(true));
  });

  it('atualiza sem trocar a ordem de quem já está na tela', async () => {
    vi.useFakeTimers();
    try {
      const { container } = montar();
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      fireEvent.click(screen.getByText('Ver'));
      get.mockResolvedValue({ data: { pessoas: [{ ...ana, id: 'c', nome: 'Caio e Lu' }, bia, ana] } });
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect([...container.querySelectorAll('li')].map((li) => li.querySelector('p')?.textContent)).toEqual(['Ana', 'Bia e Leo', 'Caio e Lu']);
    } finally { vi.useRealTimers(); }
  });

  it('marcou o que quer: refaz a lista na hora, com quem combina primeiro', async () => {
    const props = { sala: 'cuckold', avatar: () => null, onChamar: vi.fn(async () => true), onVerPerfil: vi.fn() };
    const { container, rerender } = render(<CasaisNaCasa {...props} vontades="" />);
    await abrir();
    await screen.findByText('Ana');
    get.mockResolvedValue({ data: { pessoas: [{ ...bia, combina: '🔄 troca de casal' }, ana] } });
    rerender(<CasaisNaCasa {...props} vontades="troca" />);
    expect(await screen.findByText('Vontades combinam')).toBeTruthy();
    expect([...container.querySelectorAll('li')].map((li) => li.querySelector('p')?.textContent)).toEqual(['Bia e Leo', 'Ana']);
  });

  it('fechou: não volta na mesma noite; sem ninguém, não aparece', async () => {
    const { unmount } = montar();
    fireEvent.click(await screen.findByLabelText('Fechar'));
    expect(screen.queryByTestId('casais-na-casa')).toBeNull();
    unmount(); get.mockClear();
    montar();
    expect(get).not.toHaveBeenCalled();
    localStorage.clear(); get.mockResolvedValue({ data: { pessoas: [] } });
    montar();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByTestId('casais-na-casa')).toBeNull();
  });
});
