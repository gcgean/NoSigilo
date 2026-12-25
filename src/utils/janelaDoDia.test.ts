import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { abrirJanelaDoDia, casaLiberouAVez, diaDeCasa, esperarACasa, esquecerJanelas, faltaNoPerfil } from './janelaDoDia';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-25T15:00:00Z')); localStorage.clear(); esquecerJanelas(); });
afterEach(() => vi.useRealTimers());

it('só a primeira janela do dia abre; no dia seguinte a vez volta', () => {
  expect(abrirJanelaDoDia('casa')).toBe(true);
  expect(abrirJanelaDoDia('casa')).toBe(true);
  expect(abrirJanelaDoDia('disponibilidade')).toBe(false);
  vi.setSystemTime(new Date('2026-12-26T15:00:00Z'));
  expect(abrirJanelaDoDia('disponibilidade')).toBe(true);
});

it('sexta e sábado espera a Casa; nos outros dias segue na hora; sem resposta, segue em 10 s', () => {
  const seguir = vi.fn();
  expect(diaDeCasa()).toBe(true);
  esperarACasa(seguir);
  expect(seguir).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10_000);
  casaLiberouAVez();
  expect(seguir).toHaveBeenCalledTimes(1);
  esquecerJanelas();
  vi.setSystemTime(new Date('2026-12-28T15:00:00Z')); // segunda
  esperarACasa(seguir);
  expect(seguir).toHaveBeenCalledTimes(2);
});

it('fetiches não abrem janela: só idade e o que busca', () => {
  expect(faltaNoPerfil({ birthDate: '1990-01-01', lookingFor: ['Mulher'] })).toBe(false);
  expect(faltaNoPerfil({ birthDate: null, lookingFor: ['Mulher'] })).toBe(true);
  expect(faltaNoPerfil({ birthDate: null, isAdmin: true })).toBe(false);
});
