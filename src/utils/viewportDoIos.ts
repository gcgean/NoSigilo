/**
 * iPhone: depois que o teclado fecha ou a pessoa volta de outro app, o Safari às
 * vezes deixa a "janela visível" deslocada. Nas telas de tela cheia (sala e cabine
 * d'A Casa, stories), que travam a rolagem da página, isso empurra o topo para
 * baixo da barra de status e deixa uma faixa vazia embaixo (prints de 12 e
 * 25/12/2026). Quando a página está travada e ninguém está digitando, volta a
 * janela para o topo. Não faz nada fora do iPhone/iPad nem com zoom.
 */
const ehIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Com a rolagem travada o Safari ignora o scrollTo: solta, mexe 1 ponto, volta e trava de novo. */
export function acertarTelaNoIos() {
  if (typeof window === 'undefined' || !window.visualViewport || !ehIos()) return;
  const html = document.documentElement, body = document.body;
  if (body.style.overflow !== 'hidden' && html.style.overflow !== 'hidden') return;
  if (window.visualViewport.scale > 1.05) return;
  const ativo = document.activeElement as HTMLElement | null;
  if (ativo && (ativo.tagName === 'INPUT' || ativo.tagName === 'TEXTAREA' || ativo.isContentEditable)) return;
  const antes = { html: html.style.overflow, body: body.style.overflow };
  html.style.overflow = ''; body.style.overflow = '';
  window.scrollTo(0, 1);
  window.scrollTo(0, 0);
  html.style.overflow = antes.html; body.style.overflow = antes.body;
}

export function corrigeViewportDoIos() {
  if (typeof window === 'undefined') return;
  const vv = window.visualViewport;
  if (!vv || !ehIos()) return;

  let timer = 0;
  const depois = (forcar: boolean) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { if (forcar || window.scrollY !== 0 || vv.offsetTop > 0) acertarTelaNoIos(); }, forcar ? 350 : 150);
  };
  const seDeslocou = () => depois(false);
  vv.addEventListener('resize', seDeslocou);
  vv.addEventListener('scroll', seDeslocou);
  window.addEventListener('scroll', seDeslocou, { passive: true });
  // Teclado fechou ou voltou de outro app: o Safari nem sempre informa o deslocamento, então acerta de qualquer jeito.
  window.addEventListener('focusout', () => depois(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') depois(true); });
}
