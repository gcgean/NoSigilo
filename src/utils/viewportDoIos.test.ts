import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acertarTelaNoIos } from './viewportDoIos';

const aparelho = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const rolar = vi.fn();

describe('tela deslocada no iPhone (25/12/2026)', () => {
  beforeEach(() => {
    rolar.mockReset();
    vi.stubGlobal('scrollTo', rolar);
    vi.stubGlobal('visualViewport', { scale: 1, offsetTop: 0 });
    document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
  });
  afterEach(() => {
    vi.unstubAllGlobals(); vi.restoreAllMocks();
    document.documentElement.style.overflow = ''; document.body.style.overflow = ''; document.body.innerHTML = '';
  });

  it('solta a trava só para voltar ao topo e trava de novo', () => {
    aparelho('iPhone');
    const travas: string[] = [];
    rolar.mockImplementation(() => travas.push(document.body.style.overflow));
    acertarTelaNoIos();
    expect(rolar.mock.calls).toEqual([[0, 1], [0, 0]]);
    expect(travas).toEqual(['', '']);
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');
  });

  it('não mexe com alguém digitando, com a página solta ou no Android', () => {
    aparelho('iPhone');
    const campo = document.body.appendChild(document.createElement('input')); campo.focus();
    acertarTelaNoIos();
    campo.blur(); document.documentElement.style.overflow = ''; document.body.style.overflow = '';
    acertarTelaNoIos();
    document.body.style.overflow = 'hidden'; aparelho('Android');
    acertarTelaNoIos();
    expect(rolar).not.toHaveBeenCalled();
  });
});
