import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirNoChrome, presoEmAppNoAndroid } from './abrirNoChrome';
import { sugerirApelido } from './apelido';

const IG = 'Mozilla/5.0 (Linux; Android 14; SM-A155M; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Instagram 310.0.0.0 Android';
const esconder = (v: boolean) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); };

describe('Google dentro do Instagram no Android', () => {
  beforeEach(() => { vi.useFakeTimers(); esconder(false); });
  afterEach(() => { vi.useRealTimers(); esconder(false); });

  it('só vale para Instagram e Facebook no Android', () => {
    expect(presoEmAppNoAndroid(IG)).toBe(true);
    expect(presoEmAppNoAndroid(IG.replace('Android 14', 'iPhone').replace('Android', ''))).toBe(false);
    expect(presoEmAppNoAndroid('Mozilla/5.0 (Linux; Android 10; K) Chrome/120 Mobile Safari/537.36')).toBe(false);
  });
  it('abre o Chrome e, se ele abriu, não mexe na página do Instagram', () => {
    const ir = vi.fn();
    abrirNoChrome('/ir-google?name=Ana%3B1&ir=%2Fcasa', '/api/auth/google?name=Ana%3B1', ir);
    expect(ir.mock.calls[0][0]).toMatch(/^intent:\/\/[^/]+\/ir-google\?name=Ana%3B1&ir=%2Fcasa#Intent;scheme=https;package=com\.android\.chrome;S\.browser_fallback_url=http[^;]+;end$/);
    esconder(true); document.dispatchEvent(new Event('visibilitychange')); esconder(false);
    vi.advanceTimersByTime(3000);
    expect(ir).toHaveBeenCalledTimes(1);
  });
  it('se o aplicativo não deixar abrir, segue pelo caminho de sempre', () => {
    const ir = vi.fn();
    abrirNoChrome('/ir-google?a=1', '/api/auth/google?a=1', ir);
    vi.advanceTimersByTime(3000);
    expect(ir).toHaveBeenLastCalledWith('/api/auth/google?a=1');
  });
});

describe('apelido pronto', () => {
  it('combina com o perfil e nunca repete a palavra ao trocar', () => {
    expect(sugerirApelido('Homem', '', () => 0)).toBe('Curioso100');
    expect(sugerirApelido('Casal (Ela/Ela)', '', () => 0)).toBe('CasalDiscreto100');
    expect(sugerirApelido('Travesti', '', () => 0.99)).toBe('Desejo991');
    expect(sugerirApelido('Homem', 'Curioso100', () => 0)).toBe('Discreto100');
  });
});
