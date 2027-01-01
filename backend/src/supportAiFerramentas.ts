import type { DbHandle } from './db.js';
import { queryAll, queryOne } from './db.js';
import { situacaoDoPix } from './suporteDoPix.js';

// ─── Consultas que a IA do suporte pode fazer ───────────────────────────────
//
// A regra de segurança está no código, não no prompt: toda consulta recebe o
// userId de quem está no chat, vindo do servidor, e nenhuma aceita id, e-mail
// ou nome vindo da IA. Assim, por mais que alguém peça "veja a conta de fulano",
// não existe caminho para a IA enxergar outra conta.
//
// O que sai daqui é só o necessário para atender: nada de e-mail, IP, senha,
// token, id interno, nem nome ou dado de outras pessoas (assinantes de um
// promotor e convidados aparecem só como contagem).

export type VerificarPagamento = (userId: string) => Promise<void>;

export const FERRAMENTAS = [
  {
    type: 'function',
    function: {
      name: 'minha_conta',
      description:
        'Situação da conta de quem está no chat: tipo de perfil, cidade, se está verificado, desativado ou suspenso, se o Premium está ativo e até quando (pago, período grátis ou dias ganhos), saldo de tokens e destaque. Use antes de responder dúvidas sobre acesso, Premium, bloqueio de recursos ou tokens.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'verificar_pagamento',
      description:
        'Confere no sistema de pagamentos se há pagamento confirmado para quem está no chat e atualiza o Premium se houver (o mesmo que o botão "Já paguei — verificar"). Traz também as compras de TOKENS dos últimos 7 dias: tokens NÃO liberam o Premium, então se a pessoa pagou um pacote de tokens achando que era a assinatura, explique que aquele Pix foi a compra de tokens (já creditados na conta, se a compra estiver paga) e que o acesso é pela assinatura. Use quando a pessoa disser que pagou e o Premium não liberou.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'minhas_comissoes',
      description:
        'Para promotores: quantos se cadastraram pelo link e quantos já pagaram, saldo de comissões por situação (em análise, aprovada, paga), se a chave Pix está cadastrada e as últimas comissões. Use para qualquer dúvida de promotor sobre ganhos, "indiquei e não ganhei", comissão e Pix.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'meus_convites',
      description:
        'Programa de CONVITES (dias grátis de Premium, não comissão): quantas pessoas se cadastraram pelo convite e em que situação de validação estão (validado, aguardando, expirado ou recusado). Para promotor perguntando de dinheiro/comissão, use minhas_comissoes. Expirado/aguardando aqui NÃO afeta comissão: se o convidado assinar quando for, o promotor ganha.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
] as const;

const reais = (centavos: unknown) => `R$ ${(Number(centavos || 0) / 100).toFixed(2).replace('.', ',')}`;
const data = (valor: unknown) => {
  if (!valor) return null;
  const t = new Date(String(valor));
  return Number.isNaN(t.getTime()) ? null : t.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const vigente = (valor: unknown) => {
  if (!valor) return false;
  const t = new Date(String(valor)).getTime();
  return !Number.isNaN(t) && t > Date.now();
};

async function minhaConta(db: DbHandle, userId: string) {
  const u = (await queryOne(
    db,
    `SELECT gender, city, state, created_at, is_verified, is_premium, hub_license_end_at, hub_subscription_id, trial_ends_at,
            is_deactivated, is_banned, invite_status, token_points, token_free_days, boost_until,
            app_instalado_em, app_recompensa_em
       FROM users WHERE id = ? LIMIT 1`,
    [userId]
  )) as any;
  if (!u) return { erro: 'conta não encontrada' };

  const pedidoVerificacao = (await queryOne(
    db,
    'SELECT status, motivo, media_id FROM verificacoes_perfil WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
    [userId]
  )) as any;
  const pagoAtivo = Number(u.is_premium || 0) === 1 && (!u.hub_license_end_at || vigente(u.hub_license_end_at));
  const gratisAtivo = vigente(u.trial_ends_at);
  return {
    tipo_de_perfil: u.gender || 'não informado',
    cidade: [u.city, u.state].filter(Boolean).join('/') || 'não informada',
    conta_criada_em: data(u.created_at),
    verificado: !!Number(u.is_verified || 0),
    verificacao_ultimo_pedido: pedidoVerificacao ? String(pedidoVerificacao.status) : null,
    verificacao_motivo_da_recusa: pedidoVerificacao?.status === 'recusada' && pedidoVerificacao.motivo ? String(pedidoVerificacao.motivo) : null,
    verificacao_foto_recusada_ainda_guardada: pedidoVerificacao?.status === 'recusada' && !!pedidoVerificacao.media_id,
    perfil_desativado: !!Number(u.is_deactivated || 0),
    conta_suspensa: !!Number(u.is_banned || 0),
    cadastro_aguardando_aprovacao: String(u.invite_status || '') === 'pending',
    premium_ativo: pagoAtivo || gratisAtivo,
    assinatura_paga_ativa: pagoAtivo,
    assinatura_paga_ate: data(u.hub_license_end_at),
    // Só o cartão com renovação tem esse vínculo: Pix e boleto são pacotes avulsos.
    renova_sozinha_no_cartao: !!String(u.hub_subscription_id || '').trim(),
    periodo_gratis_ou_dias_ganhos_ativos: gratisAtivo,
    periodo_gratis_ou_dias_ganhos_ate: data(u.trial_ends_at),
    tokens_pontos_atuais: Number(u.token_points || 0),
    tokens_pontos_para_proximo_dia_gratis: Math.max(0, 100 - Number(u.token_points || 0)),
    dias_gratis_ja_ganhos_com_tokens: Number(u.token_free_days || 0),
    destaque_ativo_ate: vigente(u.boost_until) ? data(u.boost_until) : null,
    // 20 tokens do app: só quando a pessoa abre pelo app INSTALADO (não pelo
    // navegador nem por atalho). ultimo_acesso_por diz como ela abriu por último.
    ja_abriu_pelo_app_instalado: !!u.app_instalado_em,
    ja_recebeu_20_tokens_do_app: !!u.app_recompensa_em,
    ultimo_acesso_por: await ultimoModoDeAcesso(db, userId),
  };
}

async function ultimoModoDeAcesso(db: DbHandle, userId: string): Promise<'app_instalado' | 'navegador' | 'desconhecido'> {
  try {
    const v = (await queryOne(db, 'SELECT display_mode FROM site_visits WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId])) as any;
    const modo = String(v?.display_mode || '');
    return modo === 'navegador' ? 'navegador' : modo ? 'app_instalado' : 'desconhecido';
  } catch { return 'desconhecido'; }
}

async function minhasComissoes(db: DbHandle, userId: string) {
  const p = (await queryOne(db, 'SELECT pix_key, status FROM promoters WHERE user_id = ? LIMIT 1', [userId])) as any;
  if (!p) return { promotor: false };

  const saldo = (await queryOne(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'pending' THEN commission_amount ELSE 0 END), 0) AS pendente,
       COALESCE(SUM(CASE WHEN status = 'approved' THEN commission_amount ELSE 0 END), 0) AS aprovado,
       COALESCE(SUM(CASE WHEN status = 'paid' THEN commission_amount ELSE 0 END), 0) AS pago
     FROM promoter_commissions WHERE promoter_user_id = ?`,
    [userId]
  )) as any;
  const ultimas = (await queryAll(
    db,
    `SELECT period, commission_amount, status, event_type, paid_at, created_at
       FROM promoter_commissions
      WHERE promoter_user_id = ? AND status <> 'cancelled'
      ORDER BY created_at DESC LIMIT 15`,
    [userId]
  )) as any[];

  // Quem entrou pelo link e quantos chegaram a pagar: é isso que gera comissão.
  // Sem esses números a IA respondia com a regra de validação de convites
  // (7 dias, dias grátis), que é outro programa — e o promotor achava enrolação.
  const funil = (await queryOne(
    db,
    `SELECT COUNT(DISTINCT u.id) AS cadastros,
            COUNT(DISTINCT CASE WHEN u.hub_license_end_at IS NOT NULL AND u.hub_license_end_at <> '' THEN u.id END) AS assinaram,
            COUNT(DISTINCT CASE WHEN u.is_premium = 1 THEN u.id END) AS assinantes_ativos,
            COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM checkout_generations c WHERE c.user_id = u.id)
                                 AND (u.hub_license_end_at IS NULL OR u.hub_license_end_at = '') THEN u.id END) AS tentaram_pagar_e_nao_pagaram
       FROM users u
      WHERE u.invited_by_user_id = ?
         OR u.id IN (SELECT e.invitee_user_id FROM invite_link_entries e JOIN invite_links l ON l.id = e.invite_link_id WHERE l.inviter_user_id = ?)`,
    [userId, userId]
  )) as any;

  const situacao: Record<string, string> = { pending: 'em análise', approved: 'aprovada', paid: 'paga' };
  const aprovado = Number(saldo?.aprovado || 0);
  const pix = String(p.pix_key || '').trim();
  return {
    promotor: true,
    regra: 'Comissão de promotor = 20% de cada pagamento de quem se cadastrou pelo link. Só existe quando o convidado ASSINA e PAGA. Cadastro sem pagamento não gera comissão. (A validação de convites em 7 dias é de outro programa, o de dias grátis, e não vale para comissão.)',
    cadastros_pelo_link: Number(funil?.cadastros || 0),
    convidados_que_ja_pagaram: Number(funil?.assinaram || 0),
    convidados_assinantes_agora: Number(funil?.assinantes_ativos || 0),
    convidados_que_geraram_pagamento_e_nao_pagaram: Number(funil?.tentaram_pagar_e_nao_pagaram || 0),
    situacao_do_promotor: p.status,
    chave_pix_cadastrada: !!pix,
    // Só o fim da chave, para a pessoa conferir se é a dela sem expor o valor todo no chat.
    chave_pix_termina_em: pix ? pix.slice(-4) : null,
    em_analise: reais(saldo?.pendente),
    aprovada_aguardando_pix: reais(aprovado),
    ja_paga: reais(saldo?.pago),
    quando_sai_o_pix: (await situacaoDoPix(db, userId))?.explicacao ?? null,
    minimo_para_pix: reais(1000),
    falta_para_o_minimo: aprovado >= 1000 ? reais(0) : reais(1000 - aprovado),
    ultimas_comissoes: ultimas.map((c) => ({
      mes_de_referencia: String(c.period || ''),
      valor: reais(c.commission_amount),
      situacao: situacao[String(c.status)] || String(c.status),
      origem: /renov|renewed|backfill/i.test(String(c.event_type || '')) ? 'renovação' : 'pagamento do assinante',
      paga_em: data(c.paid_at),
    })),
  };
}

async function meusConvites(db: DbHandle, userId: string) {
  const linhas = (await queryAll(
    db,
    `SELECT e.validation_status AS situacao, e.failed_reason AS motivo, COUNT(*) AS total
       FROM invite_link_entries e
       JOIN invite_links l ON l.id = e.invite_link_id
      WHERE l.inviter_user_id = ?
      GROUP BY e.validation_status, e.failed_reason`,
    [userId]
  )) as any[];
  const nomes: Record<string, string> = {
    validated: 'validados', pending: 'aguardando', expired: 'expirados', failed: 'recusados',
  };
  // Recusado é definitivo (14/11/2026): a IA dizia "ainda não validado, faça
  // tal coisa que valida" para convite recusado por mesma conexão — e nunca ia validar.
  const motivos: Record<string, string> = {
    same_ip_as_inviter: 'cadastro feito da mesma conexão (internet/aparelho) de quem convidou',
    same_ip_as_other_invitee: 'cadastro feito da mesma conexão de outro convidado',
    deadline_passed: 'o prazo de 7 dias acabou sem as ações',
  };
  const resumo: Record<string, number> = { validados: 0, aguardando: 0, expirados: 0, recusados: 0 };
  const motivosDaRecusa: string[] = [];
  for (const l of linhas) {
    const chave = nomes[String(l.situacao)] || String(l.situacao);
    resumo[chave] = (resumo[chave] || 0) + Number(l.total || 0);
    if (chave === 'recusados') {
      const m = motivos[String(l.motivo || '')] || 'não passou na checagem contra fraude';
      motivosDaRecusa.push(`${Number(l.total || 0)}: ${m}`);
    }
  }
  return {
    ...resumo,
    total_de_cadastros_pelo_convite: Object.values(resumo).reduce((a, b) => a + b, 0),
    ...(motivosDaRecusa.length ? {
      motivos_da_recusa: motivosDaRecusa,
      atencao: 'Convite RECUSADO é definitivo: nenhuma ação do convidado faz ele validar depois. Diga o motivo e não prometa que vai validar. Para ganhar os dias, precisa convidar outra pessoa, que se cadastre da conexão e do aparelho dela.',
    } : {}),
  };
}

/**
 * Executa a consulta pedida pela IA para a conta de quem está no chat.
 * Devolve sempre um texto JSON (inclusive em erro), que volta para a IA.
 */
export async function executarFerramenta(
  nome: string,
  ctx: { db: DbHandle; userId: string; verificarPagamento?: VerificarPagamento }
): Promise<string> {
  try {
    switch (nome) {
      case 'minha_conta':
        return JSON.stringify(await minhaConta(ctx.db, ctx.userId));
      case 'verificar_pagamento': {
        if (!ctx.verificarPagamento) return JSON.stringify({ erro: 'verificação indisponível agora' });
        await ctx.verificarPagamento(ctx.userId);
        const conta = await minhaConta(ctx.db, ctx.userId);
        // 19/12/2026 (Pimpão): pagou R$ 9,90 de tokens achando que era a
        // assinatura, e a consulta só olhava a assinatura: "não apareceu nada".
        const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
        const compras = (await queryAll(ctx.db,
          'SELECT pacote, tokens, valor_cents, metodo, status, criado_em FROM compras_tokens WHERE user_id = ? AND criado_em >= ? ORDER BY criado_em DESC LIMIT 5',
          [ctx.userId, desde])) as any[];
        return JSON.stringify({
          verificado_agora: true,
          premium_ativo: (conta as any).premium_ativo,
          assinatura_paga_ate: (conta as any).assinatura_paga_ate,
          compras_de_tokens_7_dias: compras.map((c) => ({
            tokens: Number(c.tokens || 0),
            valor: `R$ ${(Number(c.valor_cents || 0) / 100).toFixed(2).replace('.', ',')}`,
            forma: c.metodo ? String(c.metodo) : null,
            situacao: String(c.status || '') === 'paga' ? 'paga, tokens creditados' : String(c.status || ''),
            quando_horario_de_brasilia: (() => { const t = new Date(String(c.criado_em || '')).getTime(); if (Number.isNaN(t)) return null; const b = new Date(t - 3 * 3_600_000).toISOString(); return `${b.slice(8, 10)}/${b.slice(5, 7)} às ${b.slice(11, 16)}`; })(),
          })),
          lembrete: 'Compra de tokens não libera o Premium. Se o valor que a pessoa diz ter pago bate com uma compra de tokens, explique isso.',
        });
      }
      case 'minhas_comissoes':
        return JSON.stringify(await minhasComissoes(ctx.db, ctx.userId));
      case 'meus_convites':
        return JSON.stringify(await meusConvites(ctx.db, ctx.userId));
      default:
        return JSON.stringify({ erro: `consulta desconhecida: ${nome}` });
    }
  } catch (err) {
    console.error(`[suporte-ia] consulta ${nome} falhou:`, err);
    return JSON.stringify({ erro: 'não foi possível consultar agora' });
  }
}
