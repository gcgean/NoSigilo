import { expect, it } from 'vitest';
import { primeiroForaDoRaio } from './raioDoFeed';

it('acha onde o raio termina', () => {
  const p = (...kms: Array<number | null>) => kms.map((distanceKm) => ({ distanceKm }));
  expect(primeiroForaDoRaio(p(3, 50, 51, 900), 50)).toBe(2);
  expect(primeiroForaDoRaio(p(80, 90), 50)).toBe(0);
  expect(primeiroForaDoRaio(p(10, null), 50)).toBe(1); // sem localização conta como fora
  expect(primeiroForaDoRaio(p(1, 2), 50)).toBe(-1);
  expect(primeiroForaDoRaio([], 50)).toBe(-1);
});
