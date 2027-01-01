/** O que o Pix compra, do jeito que aparece ao lado do preço. */
export const mesesDePremium = (meses?: number) => `${meses || 1} ${(meses || 1) === 1 ? 'mês' : 'meses'} de Premium`;
