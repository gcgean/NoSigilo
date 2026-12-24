/** Telas onde a pessoa está assinando ou acabou de pagar: nenhuma janela abre por cima. */
export const telaDePagamento = (pathname: string) => /^\/(subscriptions|plans|renovar|bem-vindo)(\/|$)/.test(pathname);
