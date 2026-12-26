/**
 * No Android, dentro do Instagram ou do Facebook, o navegador do aplicativo não conhece a conta
 * Google do celular: a pessoa teria de digitar e-mail e senha do Google, e desiste. Medido em
 * 7 dias (dez/2026): só 2% voltavam do Google por ali, contra 96% no Chrome, onde a conta já está.
 */
export const presoEmAppNoAndroid = (ua = navigator.userAgent) => /Android/i.test(ua) && /Instagram|FBAN|FBAV|FB_IAB/i.test(ua);

/** Abre o caminho no Chrome. Se o aplicativo não deixar, segue pelo caminho de sempre. */
export function abrirNoChrome(caminho: string, caminhoDeSempre: string, ir: (url: string) => void = (url) => { window.location.href = url; }) {
  const { host, origin } = window.location;
  let saiu = false;
  const marcar = () => { if (document.hidden) saiu = true; };
  document.addEventListener('visibilitychange', marcar);
  ir(`intent://${host}${caminho}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(origin + caminhoDeSempre)};end`);
  window.setTimeout(() => {
    document.removeEventListener('visibilitychange', marcar);
    if (!saiu && !document.hidden) ir(caminhoDeSempre);
  }, 2500);
}
