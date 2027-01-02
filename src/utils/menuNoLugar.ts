/**
 * iPhone: o Safari às vezes deixa o menu de baixo parado no meio da tela (prints
 * de 04/12/2026 e 01/01/2027, no feed e n'A Casa, cada vez numa altura). Aqui fica
 * a conferência que o devolve ao fim da tela.
 *
 * A primeira versão (04/12) nunca rodou: ela saía quando `offsetParent` era null,
 * e num elemento `position: fixed` ele é SEMPRE null. Para saber se o menu está
 * escondido, use getClientRects().
 */
const FOLGA = 60; // margem de 0.5rem + área segura do iPhone (até ~34px)
const MAX_TENTATIVAS = 3; // não fica piscando se o Safari insistir na medida errada

const digitando = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

export type MedidasDoMenu = { fimDoMenu: number; fimVisivel: number; alturaDaPagina: number; larguraDaPagina: number; alturaDoAparelho: number };

/** Só conta menu alto demais: com a medida da área visível atrasada (menor que a real) ele está certo. */
export function menuForaDoLugar(m: MedidasDoMenu) {
  if (m.fimDoMenu < Math.min(m.fimVisivel, m.alturaDaPagina) - FOLGA) return true;
  // Em pé e sem teclado, nem com todas as barras o Safari deixa a página com menos
  // de 70% do aparelho: a altura ficou velha (teclado ou tela cheia) e o menu junto.
  return m.alturaDaPagina > m.larguraDaPagina && m.alturaDaPagina < m.alturaDoAparelho * 0.7;
}

/**
 * Quanto a tela ficou deslocada para cima em relação à página (print de 02/01/2027,
 * num perfil: cabeçalho fora da tela e menu no meio). Ao fechar o teclado, o iOS 26
 * pode guardar o deslocamento dele, e tudo que é fixo sobe junto. Medido dentro da
 * página o menu parece certo, por isso a conta é com a área visível. Com o teclado
 * ainda descontado da altura a soma dá zero: aí o menu está mesmo no fim.
 */
export function telaDeslocada(vv: { offsetTop: number; height: number; scale: number }, alturaDaPagina: number) {
  if (vv.scale > 1.01 || vv.offsetTop < 12) return 0; // zoom de pinça ou tudo certo
  const sobra = Math.round(vv.offsetTop + vv.height - alturaDaPagina);
  return sobra < 12 ? 0 : Math.min(sobra, Math.round(vv.offsetTop));
}

export function manterMenuNoLugar(pegarMenu: () => HTMLElement | null) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  let timer = 0, tentativas = 0, dedoNaTela = false, ajuste = 0, descida = 0;

  const podeMexer = (el: HTMLElement | null): el is HTMLElement =>
    !!el && !dedoNaTela && vv.scale <= 1.05 && !digitando() && !document.fullscreenElement && el.getClientRects().length > 0;

  const descer = (el: HTMLElement, quanto: number) => {
    if (quanto === descida) return;
    descida = quanto;
    el.style.transform = quanto ? `translate3d(0, ${quanto}px, 0)` : '';
  };

  const reposicionar = (el: HTMLElement) => {
    el.style.display = 'none';
    void el.offsetHeight;
    el.style.display = '';
    // Um ponto de rolagem, ida e volta, faz o Safari medir a tela de novo.
    if (document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden') return;
    // Em dois tempos: no mesmo instante o Safari junta os dois e não faz nada.
    const y = window.scrollY, alvo = y > 0 ? y - 1 : 1;
    window.scrollTo(0, alvo);
    window.setTimeout(() => { if (!dedoNaTela && Math.abs(window.scrollY - alvo) < 2) window.scrollTo(0, y); }, 32);
  };

  const conferir = (forcar: boolean) => {
    const el = pegarMenu();
    if (!podeMexer(el)) { if (el && digitando()) descer(el, 0); return; }
    const deslocada = telaDeslocada(vv, window.innerHeight);
    const fora = deslocada > 0 || menuForaDoLugar({
      fimDoMenu: el.getBoundingClientRect().bottom - descida, fimVisivel: vv.offsetTop + vv.height,
      alturaDaPagina: window.innerHeight, larguraDaPagina: window.innerWidth, alturaDoAparelho: window.screen.height,
    });
    // Enquanto o Safari não desfaz o deslocamento, o menu desce o tanto que subiu.
    descer(el, deslocada);
    if (!fora) tentativas = 0;
    if (forcar || (fora && tentativas++ < MAX_TENTATIVAS)) return reposicionar(el);
    // A medida pode dizer que está certo com o desenho fora do lugar. Mudar a
    // posição em 1/50 de ponto (invisível) obriga o Safari a prender o menu de novo.
    if (!fora) { ajuste = ajuste ? 0 : 0.02; el.style.marginBottom = `${ajuste}px`; }
  };

  let forcarNaProxima = false;
  const agendar = (forcar: boolean) => {
    forcarNaProxima = forcarNaProxima || forcar;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { const f = forcarNaProxima; forcarNaProxima = false; conferir(f); }, forcarNaProxima ? 350 : 180);
  };
  const aoParar = () => agendar(false);
  const aoVoltar = () => agendar(true);
  const aoTocar = () => { dedoNaTela = true; };
  const aoSoltar = (e: Event) => { dedoNaTela = ((e as TouchEvent).touches?.length ?? 0) > 0; agendar(false); };
  const aoAparecer = () => { dedoNaTela = false; if (document.visibilityState === 'visible') agendar(true); };

  const passivo = { passive: true } as const;
  window.addEventListener('scroll', aoParar, passivo);
  window.addEventListener('touchstart', aoTocar, passivo);
  window.addEventListener('touchend', aoSoltar, passivo);
  window.addEventListener('touchcancel', aoSoltar, passivo);
  vv.addEventListener('resize', aoParar);
  vv.addEventListener('scroll', aoParar);
  // Saiu do vídeo em tela cheia (o evento do iPhone não sobe, por isso a captura),
  // fechou o teclado, girou o aparelho ou voltou de outro app.
  document.addEventListener('webkitendfullscreen', aoVoltar, true);
  document.addEventListener('fullscreenchange', aoVoltar);
  document.addEventListener('focusout', aoVoltar);
  window.addEventListener('orientationchange', aoVoltar);
  document.addEventListener('visibilitychange', aoAparecer);
  // Se ele se perder depois da última conferência, não espera a próxima rolagem.
  const intervalo = window.setInterval(aoParar, 2000);
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(intervalo);
    window.removeEventListener('scroll', aoParar);
    window.removeEventListener('touchstart', aoTocar);
    window.removeEventListener('touchend', aoSoltar);
    window.removeEventListener('touchcancel', aoSoltar);
    vv.removeEventListener('resize', aoParar);
    vv.removeEventListener('scroll', aoParar);
    document.removeEventListener('webkitendfullscreen', aoVoltar, true);
    document.removeEventListener('fullscreenchange', aoVoltar);
    document.removeEventListener('focusout', aoVoltar);
    window.removeEventListener('orientationchange', aoVoltar);
    document.removeEventListener('visibilitychange', aoAparecer);
  };
}
