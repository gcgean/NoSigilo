// Quem vai para a página do cartão (Stripe) e volta sem pagar pela seta do
// navegador não passa pela /bem-vindo (que já oferece o Pix). Antes de sair,
// marcamos a hora; ao voltar ao app, a OfertaPixAposCartao lê a marca e
// oferece o Pix (aprovado na hora). A marca vale 2 h e só é usada uma vez.
const CHAVE = 'nosigilo_saiu_para_cartao';
const VALIDADE_MS = 2 * 60 * 60 * 1000;

export function marcarSaidaParaCartao() {
  try { sessionStorage.setItem(CHAVE, String(Date.now())); } catch { /* sem storage */ }
}

export function limparSaidaParaCartao() {
  try { sessionStorage.removeItem(CHAVE); } catch { /* sem storage */ }
}

/** true se a pessoa saiu para o cartão há menos de 2 h (e apaga a marca). */
export function consumirSaidaParaCartao(): boolean {
  try {
    const v = Number(sessionStorage.getItem(CHAVE) || 0);
    if (!v) return false;
    sessionStorage.removeItem(CHAVE);
    return Date.now() - v < VALIDADE_MS;
  } catch {
    return false;
  }
}
