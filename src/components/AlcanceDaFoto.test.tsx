import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AlcanceDaFoto, { quemVeria } from './AlcanceDaFoto';

const alcanceDaFoto = vi.hoisted(() => vi.fn());
vi.mock('@/services/api', () => ({ profileService: { alcanceDaFoto } }));
const a = (casais: number, mulheres: number, homens = 0, outros = 0) => ({ casais, mulheres, homens, outros, onde: 'de Natal e região' });

it('diz quem veria, no singular e no plural', () => {
  expect(quemVeria(a(27, 1, 9))).toBe('27 casais e 1 mulher');
  expect(quemVeria(a(0, 0, 1))).toBe('1 homem');
  expect(quemVeria(a(0, 0, 0, 7))).toBe('7 perfis');
});
it('mostra o número da região; sem ele fica só o texto comum', async () => {
  alcanceDaFoto.mockResolvedValueOnce(a(27, 6));
  const t = render(<AlcanceDaFoto genero="Homem" />);
  expect((await screen.findByText('27 casais e 6 mulheres')).parentElement?.textContent).toBe('27 casais e 6 mulheres de Natal e região curtem homens');
  t.unmount();
  alcanceDaFoto.mockRejectedValueOnce(new Error('rede'));
  render(<AlcanceDaFoto genero="Homem" />);
  expect(screen.getByText(/não aparece na Busca/)).toBeTruthy();
  expect(screen.queryByText(/curtem/)).toBeNull();
});
