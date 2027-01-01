/**
 * Cobrança do Pix das comissões no suporte (01/01/2027): no dia do pagamento a
 * Lola dizia "sai ao longo do dia", os promotores cobravam de hora em hora e o
 * chamado continuava aberto mesmo depois de pago.
 */
import { queryAll, queryOne, run, type DbHandle } from './db.js';

/** Hora de Brasília até quando o Pix do dia 01 é enviado (combinado com o dono). */
export const HORA_LIMITE_DO_PIX = 20;
const MINIMO_CENTS = 1000;

const limpar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

// Fala do dinheiro que tem a receber.
const COBRANCA = /\b(pix|paga|pagar|pagam|pagamento|pagamentos|pago|comissao|comissoes|receb\w*|cai|caiu|cair|deposit\w*|saldo|dinheiro|reais)\b/;
// Qualquer sinal de outro assunto: na dúvida o chamado fica aberto para a equipe.
const OUTRO_ASSUNTO = /\b(paguei|pagou|fiz (o|um) pix|liber\w*|premium|assin\w*|cartao|boleto|cobra\w*|estorn\w*|reembols\w*|cancel\w*|compr\w*|tokens?|denunci\w*|fake|falso\w*|golp\w*|ban(ir|ido|ida|am|iram|imento)|bloque\w*|perfil|fotos?|videos?|senha|email|chaves?|troc\w*|mud\w*|errad\w*|erro|diferente|falt\w*|menos|metade|convid\w*|indiq\w*|indic\w*|link|renov\w*|excluir|conta (hackeada|invadida))\b/;
// Insistência e educação, sem assunto próprio.
const SEM_ASSUNTO = /^((quero|falar|com|um|uma|o|a|e|atendente|atendimento|suporte|equipe|lola|alguem|o+i+e*|ola+|opa|bom|boa|dia|tarde|noite|tudo|bem|ta|esta|ok|certo|blz|beleza|sim|nao|obrigad[oa]|obg|valeu|aguardo|aguardando|no|tenta|tente|por|favor|pf|pfv|sem|r\w*orno|resposta|responde|responda|respondam|me|ajuda|ai|ainda|nada|hoje|agora|cade|urgente|ate)\s?)+$/;

/** Todas as mensagens são só cobrança do Pix (pelo menos uma fala dele)? */
export function soCobrancaDoPix(mensagens: Array<{ message?: unknown; image_url?: unknown }>): boolean {
  let cobrou = false;
  for (const m of mensagens) {
    if (m.image_url) return false;
    const t = limpar(String(m.message ?? ''));
    if (!t) continue; // só "???" ou emoji
    if (t.length > 160 || OUTRO_ASSUNTO.test(t)) return false;
    if (COBRANCA.test(t)) cobrou = true;
    else if (!SEM_ASSUNTO.test(t)) return false;
  }
  return cobrou;
}

const reais = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const brasilia = (agora: Date) => new Date(agora.getTime() - 3 * 3_600_000);

/** O Pix do dia 01 paga o que foi vendido antes deste instante (virada do mês em Brasília). */
export function inicioDoMesDoPix(agora: Date): string {
  const br = brasilia(agora);
  return new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), 1, 3)).toISOString();
}

export type SituacaoDoPix = {
  situacao: 'sai_hoje' | 'atrasado' | 'proximo_mes' | 'abaixo_do_minimo';
  centavos: number;
  chaveFim: string;
  explicacao: string;
};

/** Em que pé está o próximo Pix deste promotor. null = não é promotor. */
export async function situacaoDoPix(db: DbHandle, userId: string, agora = new Date()): Promise<SituacaoDoPix | null> {
  const p = (await queryOne(db, 'SELECT pix_key FROM promoters WHERE user_id = ? LIMIT 1', [userId])) as any;
  if (!p) return null;
  const br = brasilia(agora);
  const inicioDoMes = inicioDoMesDoPix(agora);
  const s = (await queryOne(
    db,
    `SELECT COALESCE(SUM(commission_amount), 0) AS total,
            COALESCE(SUM(CASE WHEN created_at < ? THEN commission_amount ELSE 0 END), 0) AS antes
       FROM promoter_commissions WHERE promoter_user_id = ? AND status = 'approved'`,
    [inicioDoMes, userId]
  )) as any;
  const total = Number(s?.total || 0);
  const antes = Number(s?.antes || 0);
  const chaveFim = String(p.pix_key || '').trim().slice(-4);
  const noPrazo = br.getUTCDate() === 1 && br.getUTCHours() < HORA_LIMITE_DO_PIX;
  const proximo = new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth() + 1, 1));
  const dataProxima = `01/${String(proximo.getUTCMonth() + 1).padStart(2, '0')}`;

  if (noPrazo && antes >= MINIMO_CENTS) {
    return { situacao: 'sai_hoje', centavos: antes, chaveFim, explicacao: `O Pix de ${reais(antes)} sai HOJE até as ${HORA_LIMITE_DO_PIX}h (Brasília). Está no prazo: diga o horário e não chame a equipe só por causa disso.` };
  }
  if (antes >= MINIMO_CENTS) {
    return { situacao: 'atrasado', centavos: antes, chaveFim, explicacao: `O Pix de ${reais(antes)} deveria ter saído no dia 01 até as ${HORA_LIMITE_DO_PIX}h e passou do prazo: peça desculpas e passe para a equipe.` };
  }
  if (total >= MINIMO_CENTS) {
    return { situacao: 'proximo_mes', centavos: total, chaveFim, explicacao: `O Pix de ${reais(total)} sai no dia ${dataProxima}, até as ${HORA_LIMITE_DO_PIX}h (Brasília).` };
  }
  return { situacao: 'abaixo_do_minimo', centavos: total, chaveFim, explicacao: `Saldo de ${reais(total)}, abaixo do mínimo de ${reais(MINIMO_CENTS)}. Quando completar, sai no dia 01 seguinte, até as ${HORA_LIMITE_DO_PIX}h (Brasília).` };
}

/** Resposta pronta da Lola para quem cobra o Pix no dia 01, ainda no prazo. */
export function textoDoPixHoje(s: SituacaoDoPix, jaAvisado: boolean): string {
  return jaAvisado
    ? `Ainda está no prazo: seu Pix de ${reais(s.centavos)} sai hoje, até as ${HORA_LIMITE_DO_PIX}h. Se passar desse horário e não cair, me chame aqui que aciono a equipe.`
    : `Oi! Seu Pix de ${reais(s.centavos)} está aprovado e sai hoje, até as ${HORA_LIMITE_DO_PIX}h, na chave terminada em ${s.chaveFim}. Assim que for enviado, o aviso aparece aqui no chat.`;
}

/**
 * Pix registrado: encerra o chamado se a pessoa só estava cobrando o pagamento.
 * Chamar ANTES de gravar o aviso de pagamento, que conta como resposta da equipe.
 */
export async function encerrarCobrancaPaga(db: DbHandle, userId: string, agora = new Date()): Promise<boolean> {
  const chave = `support_handoff:${userId}`;
  const ultimaDaEquipe = String(((await queryOne(
    db,
    `SELECT created_at FROM promoter_support_messages
      WHERE promoter_user_id = ? AND sender_type = 'admin' AND sender_id <> 'ia' ORDER BY created_at DESC LIMIT 1`,
    [userId]
  )) as any)?.created_at || '');
  const chamado = String(((await queryOne(db, 'SELECT value FROM system_settings WHERE key = ?', [chave])) as any)?.value || '').trim();
  // Chamado aberto antes da última resposta da equipe: há algo pendente que as mensagens novas não contam.
  if (chamado && chamado < ultimaDaEquipe) return false;
  // Já lidas também contam, se são deste chamado (do dia anterior a ele em diante).
  const desde = chamado ? new Date(new Date(chamado).getTime() - 24 * 3_600_000).toISOString() : '9999';
  const abertas = (await queryAll(
    db,
    `SELECT id, message, image_url FROM promoter_support_messages
      WHERE promoter_user_id = ? AND sender_type = 'promoter' AND (read_at IS NULL OR (created_at > ? AND created_at >= ?))`,
    [userId, ultimaDaEquipe, desde]
  )) as any[];
  if (!soCobrancaDoPix(abertas)) return false;
  await run(db, 'UPDATE system_settings SET value = ? WHERE key = ?', ['', chave]);
  for (const m of abertas) await run(db, 'UPDATE promoter_support_messages SET read_at = ? WHERE id = ? AND read_at IS NULL', [agora.toISOString(), m.id]);
  return true;
}
