import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CabinesFechadas, { CabinesAbertas, quemEstaDentro } from './CabinesFechadas';

describe('cabines fechadas na entrada da Casa', () => {
  it('descreve quem está dentro só pelo tipo de perfil', () => {
    expect(quemEstaDentro(['casal', 'mulher', 'mulher'])).toBe('👫 casal + 👩 2 mulheres');
    expect(quemEstaDentro(['homem', 'casal'])).toBe('👨 homem + 👫 casal');
  });

  it('pede para entrar e trava o botão depois do pedido', () => {
    const onPedir = vi.fn();
    const cab = { id: 'c1', sala: 'salao', salaNome: 'Salão Principal', salaEmoji: '🍸', tipos: ['casal', 'mulher'], desde: new Date().toISOString(), pedi: false };
    const { rerender } = render(<CabinesFechadas cabines={[cab]} pedindo={null} onPedir={onPedir} />);
    fireEvent.click(screen.getByText('🙋 Pedir para entrar'));
    expect(onPedir).toHaveBeenCalledWith(cab);
    rerender(<CabinesFechadas cabines={[{ ...cab, pedi: true }]} pedindo={null} onPedir={onPedir} />);
    expect((screen.getByText('Pedido enviado') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem cabine rolando, não mostra nada', () => {
    const { container } = render(<CabinesFechadas cabines={[]} pedindo={null} onPedir={() => {}} />);
    expect(container.textContent).toBe('');
  });

  it('porta aberta: mostra as carinhas e põe no topo onde falaram por último', () => {
    const ha = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const cab = (id: string, nivel: number, min: number, nomes: string[]) => ({ id, aberta: true, pessoas: nomes.length, espiando: 0, tipos: ['homem'], nivel, ultimaFala: ha(min), membros: nomes.map((nome, i) => ({ nome, avatar: i ? null : '/uploads/a.jpg' })) });
    render(<CabinesAbertas onEspiar={() => {}} salas={[
      { id: 'salao', nome: 'Salão', emoji: '🍸', cabines: [cab('quente', 2, 28, ['Ana', 'Leo'])] },
      { id: 'cuckold', nome: 'Cuckold', emoji: '😈', cabines: [cab('fria', 0, 3, ['Bia', 'Rui', 'Caio', 'Lia', 'Davi'])] },
    ]} />);
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['Bia', 'Ana']);
    expect(screen.getByText('+2')).toBeTruthy();
  });
});
