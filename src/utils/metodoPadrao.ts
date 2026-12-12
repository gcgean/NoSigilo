// Teste de 12/12/2026 (pedido do dono): metade de quem abre os planos vê o Pix já
// escolhido; a outra metade segue com o cartão (decisão anterior do dono). O grupo
// sai do PENÚLTIMO caractere do id, para não misturar com o teste dos 5 vídeos
// grátis (que usa o último). Portugal fica igual (cartão).
export const PIX_PADRAO_DESDE = '2026-12-12';

export function grupoPixPadrao(userId?: string | null): 'pix' | 'cartao' {
  const c = String(userId || '').slice(-2, -1);
  const n = parseInt(c, 16);
  return Number.isFinite(n) && n % 2 === 0 ? 'pix' : 'cartao';
}

export function metodoPadrao(user: { id?: string | null; dePortugal?: boolean | null } | null | undefined): 'PIX' | 'CREDIT_CARD' {
  if (!user || user.dePortugal) return 'CREDIT_CARD';
  return grupoPixPadrao(user.id) === 'pix' ? 'PIX' : 'CREDIT_CARD';
}
