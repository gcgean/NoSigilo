import { describe, expect, it } from 'vitest';
import { localCitaTermo } from './localDoEvento.js';

describe('localCitaTermo', () => {
  it('não confunde a sigla do estado com pedaço do nome da cidade', () => {
    expect(localCitaTermo('maceio ', 'ce')).toBe(false);
    expect(localCitaTermo('juazeiro do norte, ce', 'ce')).toBe(true);
    expect(localCitaTermo('sao paulo - sp', 'sao paulo')).toBe(true);
    expect(localCitaTermo('sao paulo', '')).toBe(false);
  });
});
