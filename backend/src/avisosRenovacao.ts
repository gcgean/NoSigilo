// ─── Avisos de renovação dentro do app (22/12/2026, aprovado pelo dono) ──────
// Só 14% renovam em até 38 dias, e 80% de quem renova paga depois de vencer,
// quando ninguém avisava nada. O e-mail quase não gera clique (19 em 3.362) e o
// push alcança pouca gente: estes avisos vão no sino e no chat da Lola.
// Documentado em docs/avisos-de-renovacao.md.

export type EtapaAviso = 'a3' | 'a0' | 'p1' | 'p5';

const DIA = 86_400_000;
const diaBrt = (ms: number) => Math.floor((ms - 3 * 3_600_000) / DIA);

/** Qual aviso cabe agora para quem tem licença até `fimMs` (null = nenhum). */
export function etapaDoAviso(fimMs: number, agoraMs: number): EtapaAviso | null {
  const dias = diaBrt(fimMs) - diaBrt(agoraMs);
  if (fimMs > agoraMs) return dias === 0 ? 'a0' : dias <= 3 ? 'a3' : null;
  if (dias === -1) return 'p1';
  return dias <= -5 && dias >= -7 ? 'p5' : null;
}

/** 1 em cada 5 fica sem os avisos novos, para comparar a renovação. O pedaço do
 *  id é outro: os testes do cadeado, do Pix e dos vídeos usam os 3 últimos. */
export function grupoSemAviso(userId: string): boolean {
  const n = parseInt(userId.slice(-6, -3), 16);
  return Number.isFinite(n) && n % 5 === 0;
}

/** Quem pode receber: paga todo mês à mão (Pix), fora mulher, Portugal e acesso sem prazo. */
export function podeReceberAviso(u: any): boolean {
  if (!u || !u.hub_license_end_at || grupoSemAviso(String(u.id))) return false;
  if (String(u.hub_subscription_id || '').trim()) return false;
  if (String(u.gender || '') === 'Mulher' || String(u.state || '').trim().toUpperCase() === 'PT') return false;
  if (u.trial_ends_at && new Date(String(u.trial_ends_at)).getTime() >= Date.UTC(2090, 0, 1)) return false;
  return Number(u.is_banned || 0) !== 1 && Number(u.is_deactivated || 0) !== 1 && !u.deleted_at;
}

export type DadosAviso = {
  nome: string; fimMs: number; preco: string; link: string;
  tokensRenovar: number; tokensVolta: number; visitas: number; curtidas: number;
  /** Só para quem pode levar o plano anual (planoAnual.ts). */
  anual?: { preco: string; tokens: number } | null;
};

export function textoRenovacao(etapa: EtapaAviso, d: DadosAviso): { chat: string | null; titulo: string; descricao: string } {
  const nome = d.nome.trim().split(/\s+/)[0] || '';
  const [, mes, dia] = new Date(d.fimMs - 3 * 3_600_000).toISOString().slice(0, 10).split('-');
  const ouAnual = d.anual ? `, ou leve 12 meses por R$ ${d.anual.preco} e ganhe +${d.anual.tokens}` : '';
  const inicio = (resto: string) => (nome ? `${nome}, ${resto}` : resto.charAt(0).toUpperCase() + resto.slice(1));
  if (etapa === 'a3') return {
    chat: `💋 Lola: Oi${nome ? `, ${nome}` : ''}! Seu Premium vai até ${dia}/${mes}. Como foi no Pix, ele não renova sozinho. Renove por R$ ${d.preco} e ganhe +${d.tokensRenovar} tokens${ouAnual}: ${d.link}`,
    titulo: `Seu Premium vai até ${dia}/${mes}`,
    descricao: `Ele não renova sozinho. Renove por R$ ${d.preco} no Pix e ganhe +${d.tokensRenovar} tokens.`,
  };
  if (etapa === 'a0') return {
    chat: null,
    titulo: 'Seu Premium vence hoje ⏳',
    descricao: 'Renove no Pix em 1 minuto e continue conversando sem parar.',
  };
  if (etapa === 'p1') {
    const partes = [
      d.visitas > 0 ? `${d.visitas} ${d.visitas === 1 ? 'visita' : 'visitas'}` : '',
      d.curtidas > 0 ? `${d.curtidas} ${d.curtidas === 1 ? 'curtida' : 'curtidas'}` : '',
    ].filter(Boolean);
    const novidade = partes.length ? ` Desde então você teve ${partes.join(' e ')} 👀` : '';
    return {
      chat: `💋 Lola: ${inicio('seu Premium venceu ontem, mas seu perfil continua aqui.')}${novidade} Volte por R$ ${d.preco} no Pix${ouAnual}${ouAnual ? ' tokens' : ''}: ${d.link}`,
      titulo: 'Seu Premium venceu ontem',
      descricao: `${partes.length ? `Desde então você teve ${partes.join(' e ')}. ` : ''}Volte por R$ ${d.preco} no Pix.`,
    };
  }
  return {
    chat: `💋 Lola: ${inicio('separei um presente para você voltar:')} +${d.tokensVolta} tokens, além dos ${d.tokensRenovar} da renovação 🎁 Vale por 7 dias: ${d.link}`,
    titulo: `🎁 +${d.tokensVolta} tokens para você voltar`,
    descricao: `Além dos ${d.tokensRenovar} da renovação. Vale por 7 dias.`,
  };
}
