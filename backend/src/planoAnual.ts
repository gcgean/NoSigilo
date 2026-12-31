// ─── Plano anual na renovação (30/12/2026, pedido do dono) ───────────────────
// Quem já pagou no Pix e vai renovar pode levar 12 meses de uma vez e ganhar
// tokens. O mensal continua a um toque e a primeira compra não muda. Fica fora
// quem paga no cartão (já renova sozinho), mulher, Portugal e acesso sem prazo.
//
// Liga sem deploy em system_settings.plano_anual:
//   '' desligado · 'teste' só os e-mails de plano_anual_emails ·
//   'metade' metade das contas (para comparar) · 'todos'
// O plano também precisa estar ativo no Hub (código ANUAL_PREMIUM).

export const CODIGO_PLANO_ANUAL = 'ANUAL_PREMIUM';
export const TOKENS_DO_ANUAL = 400;
export const PRECO_ANUAL_PADRAO_CENTS = 5990;
/** Prazo de arrependimento: a comissão do promotor espera antes de ser aprovada. */
export const DIAS_DE_ARREPENDIMENTO = 7;
export const EVENTO_COMISSAO_ANUAL = 'plano_anual';

const DIA = 86_400_000;

export type OfertaAnual = { planId: string; precoCents: number; mensalCents: number; tokens: number };

export const ehPlanoAnual = (plan: { code?: unknown }) => String(plan?.code ?? '').toUpperCase() === CODIGO_PLANO_ANUAL;

/** Metade fixa das contas. Usa o começo do id: os outros testes usam o fim. */
export function noGrupoDoAnual(userId: string): boolean {
  const n = parseInt(userId.slice(0, 3), 16);
  return Number.isFinite(n) && n % 2 === 0;
}

/** A pessoa está renovando no Pix e pode ver o anual? */
export function podeVerAnual(u: any, modo: string, emailsDeTeste: string, agoraMs = Date.now()): boolean {
  if (!u || !['teste', 'metade', 'todos'].includes(modo)) return false;
  if (modo === 'teste') {
    const lista = emailsDeTeste.toLowerCase().split(/[\s,;]+/).filter(Boolean);
    if (!lista.includes(String(u.email || '').trim().toLowerCase())) return false;
  }
  if (modo === 'metade' && !noGrupoDoAnual(String(u.id))) return false;
  const fim = Date.parse(String(u.hub_license_end_at || ''));
  if (!Number.isFinite(fim)) return false; // nunca pagou: a primeira compra não muda
  if (fim - agoraMs > 60 * DIA) return false; // já tem bastante tempo pago
  if (String(u.hub_subscription_id || '').trim()) return false;
  if (String(u.gender || '') === 'Mulher' || String(u.state || '').trim().toUpperCase() === 'PT') return false;
  if (u.trial_ends_at && Date.parse(String(u.trial_ends_at)) >= Date.UTC(2090, 0, 1)) return false;
  return Number(u.is_banned || 0) !== 1 && Number(u.is_deactivated || 0) !== 1 && !u.deleted_at;
}

/** O pagamento que acabou de entrar é do anual? (a validade andou quase um ano) */
export function pagouOAnual(planCode: unknown, fimAntesMs: number, fimDepoisMs: number): boolean {
  return ehPlanoAnual({ code: planCode }) && fimDepoisMs - fimAntesMs >= 300 * DIA;
}
