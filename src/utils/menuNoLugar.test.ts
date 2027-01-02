import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manterMenuNoLugar, menuForaDoLugar } from './menuNoLugar';

const base = { fimDoMenu: 810, fimVisivel: 852, alturaDaPagina: 852, larguraDaPagina: 393, alturaDoAparelho: 852 };

describe('menu de baixo no meio da tela (iPhone)', () => {
  const rolar = vi.fn();
  let menu: HTMLElement, fim = 810, parar = () => {};
  beforeEach(() => {
    vi.useFakeTimers(); rolar.mockReset(); fim = 810;
    vi.stubGlobal('scrollTo', rolar);
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, height: 852 }));
    vi.stubGlobal('innerHeight', 852); vi.stubGlobal('innerWidth', 393); vi.stubGlobal('screen', { height: 852 });
    menu = document.body.appendChild(document.createElement('nav'));
    menu.style.position = 'fixed';
    menu.getClientRects = () => [{}] as unknown as DOMRectList;
    menu.getBoundingClientRect = () => ({ bottom: fim }) as DOMRect;
    parar = manterMenuNoLugar(() => menu);
  });
  afterEach(() => { parar(); document.body.innerHTML = ''; vi.useRealTimers(); vi.unstubAllGlobals(); });
  const rolou = () => { window.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(400); };

  it('reconhece o menu alto demais e não se engana com as barras do Safari', () => {
    expect(menuForaDoLugar(base)).toBe(false);
    expect(menuForaDoLugar({ ...base, fimDoMenu: 528 })).toBe(true);
    expect(menuForaDoLugar({ ...base, fimDoMenu: 528, fimVisivel: 570, alturaDaPagina: 570 })).toBe(true);
    expect(menuForaDoLugar({ ...base, fimDoMenu: 620, fimVisivel: 660, alturaDaPagina: 660 })).toBe(false);
    expect(menuForaDoLugar({ ...base, fimVisivel: 500 })).toBe(false); // medida atrasada, menu certo
    expect(menuForaDoLugar({ fimDoMenu: 340, fimVisivel: 380, alturaDaPagina: 380, larguraDaPagina: 852, alturaDoAparelho: 852 })).toBe(false); // deitado
  });

  it('põe de volta quando a rolagem para, com limite de tentativas', () => {
    rolou(); expect(rolar).not.toHaveBeenCalled();
    fim = 528;
    for (let i = 0; i < 6; i++) rolou();
    expect(rolar).toHaveBeenCalledTimes(6); // 3 tentativas, ida e volta
    expect(menu.style.display).toBe('');
  });

  it('não mexe com o dedo na tela nem com alguém digitando', () => {
    fim = 528;
    window.dispatchEvent(new Event('touchstart')); rolou();
    expect(rolar).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('touchend'));
    document.body.appendChild(document.createElement('input')).focus(); rolou();
    expect(rolar).not.toHaveBeenCalled();
  });

  it('confere sempre ao sair do vídeo em tela cheia', () => {
    const video = document.body.appendChild(document.createElement('video'));
    video.dispatchEvent(new Event('webkitendfullscreen'));
    vi.advanceTimersByTime(400);
    expect(rolar).toHaveBeenCalledTimes(2);
  });
});
