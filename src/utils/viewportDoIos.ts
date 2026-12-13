/**
 * iPhone: depois que o teclado fecha, o Safari às vezes deixa a "janela
 * visível" deslocada para cima. Nas telas de tela cheia (sala e cabine
 * d'A Casa, stories), que travam a rolagem da página, isso empurra o topo
 * para baixo da barra de status e deixa uma faixa vazia embaixo (prints de
 * 12/12/2026). Quando a página está travada e ninguém está digitando,
 * volta a janela para o topo. Não faz nada fora do iPhone/iPad nem com zoom.
 */
export function corrigeViewportDoIos() {
  if (typeof window === 'undefined') return;
  const vv = window.visualViewport;
  if (!vv) return;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios) return;

  let timer = 0;
  const conferir = () => {
    const travada = document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden';
    if (!travada || vv.scale > 1.05) return;
    const ativo = document.activeElement as HTMLElement | null;
    if (ativo && (ativo.tagName === 'INPUT' || ativo.tagName === 'TEXTAREA' || ativo.isContentEditable)) return;
    if (window.scrollY !== 0 || vv.offsetTop > 0) window.scrollTo(0, 0);
  };
  const agendar = () => { window.clearTimeout(timer); timer = window.setTimeout(conferir, 150); };
  vv.addEventListener('resize', agendar);
  vv.addEventListener('scroll', agendar);
  window.addEventListener('focusout', agendar);
  window.addEventListener('scroll', agendar, { passive: true });
}
