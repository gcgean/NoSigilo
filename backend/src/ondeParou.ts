import type { DbHandle } from './db.js';
import { queryAll } from './db.js';

// ─── Onde parou: por que o cadastro novo não virou assinante ─────────────────
// 19/12/2026, pedido do dono: "deixe mapeado e documentado pra eu sempre saber
// por que os usuários novos não viraram assinantes".
//
// Cada pessoa do período entra em UMA etapa só, a mais longe que ela alcançou
// (a soma das etapas fecha com o total). A fonte é o funil_assinatura, que o
// app grava sozinho (src/utils/funil.ts), mais checkout_generations (cobrança
// gerada no Hub). Documentado em docs/por-que-nao-assinaram.md: mudou uma
// etapa aqui, atualize lá também.

export type EtapaParou = 'assinou' | 'gratis' | 'gerou' | 'pagamento' | 'planos' | 'cadeado' | 'navegou' | 'cadastro';

export const ETAPAS_PAROU: Array<{ key: EtapaParou; label: string; acao: string }> = [
  { key: 'cadastro', label: 'Saiu no cadastro, não chegou a usar o app', acao: 'Revisar cadastro e primeiros passos' },
  { key: 'navegou', label: 'Usou o app e saiu sem esbarrar no cadeado', acao: 'Trazer de volta: push e e-mail no dia seguinte' },
  { key: 'cadeado', label: 'Viu o cadeado e não abriu os planos', acao: 'Tela de bloqueio nova e 1 perfil grátis (testes A/B, 20/12)' },
  { key: 'planos', label: 'Abriu os planos e saiu', acao: 'Recado da Lola 1 h depois (desde 12/12)' },
  { key: 'pagamento', label: 'Escolheu a forma de pagamento e desistiu', acao: 'Oferta de Pix para quem desistiu no cartão (desde 09/12)' },
  { key: 'gerou', label: 'Gerou o Pix ou o cartão e não pagou', acao: 'Lembrete do Pix 20 min depois (novo, 20/12)' },
  { key: 'gratis', label: 'Ainda está com dias grátis (tokens ou convite)', acao: 'Nada a fazer: o aviso de fim do teste sai 3 dias antes' },
];

// Eventos do funil por etapa (a mais longe vence).
const EVENTOS_PAGAMENTO = new Set(['plano_escolheu', 'metodo_escolheu', 'cobranca_pediu', 'cobranca_erro', 'cartao_abriu', 'pix_copiou']);
const EVENTOS_PLANOS = new Set(['planos_abriu', 'planos_fechou', 'bloqueio_ver_planos']);
const EVENTOS_CADEADO = new Set(['bloqueio_viu', 'bloqueio_fechou', 'bloqueio_convidar']);

export type LinhaPessoa = {
  pagou: boolean;
  gratisAte: string | null;
  eventos: Set<string>;
  gerouCobranca: boolean;
};

/** A etapa mais longe que a pessoa alcançou. */
export function etapaDaPessoa(p: LinhaPessoa, agoraMs: number = Date.now()): EtapaParou {
  if (p.pagou || p.eventos.has('pagou')) return 'assinou';
  if (p.gratisAte && new Date(p.gratisAte).getTime() > agoraMs && new Date(p.gratisAte).getTime() < Date.UTC(2090, 0, 1)) return 'gratis';
  if (p.gerouCobranca || p.eventos.has('cobranca_gerou')) return 'gerou';
  if ([...p.eventos].some((e) => EVENTOS_PAGAMENTO.has(e))) return 'pagamento';
  if ([...p.eventos].some((e) => EVENTOS_PLANOS.has(e))) return 'planos';
  if ([...p.eventos].some((e) => EVENTOS_CADEADO.has(e))) return 'cadeado';
  if (p.eventos.has('tela')) return 'navegou';
  return 'cadastro';
}

export type ResumoOndeParou = {
  total: number;
  assinaram: number;
  conversaoPct: number | null;
  naoAssinaram: number;
  etapas: Array<{ key: EtapaParou; label: string; acao: string; qtd: number; pct: number | null }>;
  /** Onde quem parou no cadeado esbarrou nele (uma pessoa pode contar em mais de uma tela). */
  telasDoCadeado: Array<{ tela: string; qtd: number }>;
  lembretePix: { enviados: number; pagaramDepois: number };
};

/**
 * Cadastros de [desde, ate) do gênero pedido (padrão: homens, que são quem
 * paga). `genero` é comparado no começo do texto, sem diferenciar maiúsculas.
 */
export async function ondeParou(
  db: DbHandle,
  opcoes: { desde: string; ate?: string; genero?: string; agoraMs?: number },
): Promise<ResumoOndeParou> {
  const agoraMs = opcoes.agoraMs ?? Date.now();
  const ate = opcoes.ate ?? new Date(agoraMs + 60_000).toISOString();
  const genero = `${String(opcoes.genero ?? 'homem').toLowerCase()}%`;
  const coorte = `u.created_at >= ? AND u.created_at < ? AND LOWER(COALESCE(u.gender, '')) LIKE ?
    AND COALESCE(u.is_banned, 0) = 0 AND u.deleted_at IS NULL`;
  const params = [opcoes.desde, ate, genero];

  const [usuarios, eventos, cobrancas, telas] = await Promise.all([
    queryAll(db, `SELECT u.id, u.is_premium, u.hub_access_status, u.hub_license_end_at, u.trial_ends_at FROM users u WHERE ${coorte}`, params),
    queryAll(db, `SELECT f.user_id, f.evento FROM funil_assinatura f JOIN users u ON u.id = f.user_id WHERE ${coorte} GROUP BY f.user_id, f.evento`, params),
    queryAll(db, `SELECT DISTINCT cg.user_id FROM checkout_generations cg JOIN users u ON u.id = cg.user_id WHERE ${coorte}`, params),
    queryAll(db, `SELECT f.user_id, f.tela FROM funil_assinatura f JOIN users u ON u.id = f.user_id WHERE ${coorte} AND f.evento = 'bloqueio_viu' GROUP BY f.user_id, f.tela`, params),
  ]) as any[][];

  const eventosPorPessoa = new Map<string, Set<string>>();
  for (const e of eventos) {
    const id = String(e.user_id);
    if (!eventosPorPessoa.has(id)) eventosPorPessoa.set(id, new Set());
    eventosPorPessoa.get(id)!.add(String(e.evento));
  }
  const geraram = new Set(cobrancas.map((c) => String(c.user_id)));

  const contagem = new Map<EtapaParou, number>();
  const etapaDe = new Map<string, EtapaParou>();
  let lembretes = 0;
  let pagaramDepoisDoLembrete = 0;
  for (const u of usuarios) {
    const id = String(u.id);
    const ev = eventosPorPessoa.get(id) ?? new Set<string>();
    // Pagou alguma vez: licença no Hub (o campo fica mesmo depois de vencer).
    const pagou = String(u.hub_access_status || '') === 'licensed' || !!u.hub_license_end_at;
    const etapa = etapaDaPessoa({ pagou, gratisAte: u.trial_ends_at ? String(u.trial_ends_at) : null, eventos: ev, gerouCobranca: geraram.has(id) }, agoraMs);
    etapaDe.set(id, etapa);
    contagem.set(etapa, (contagem.get(etapa) ?? 0) + 1);
    if (ev.has('lembrete_pix')) {
      lembretes++;
      if (etapa === 'assinou') pagaramDepoisDoLembrete++;
    }
  }

  const porTela = new Map<string, number>();
  for (const t of telas) {
    if (etapaDe.get(String(t.user_id)) !== 'cadeado') continue;
    const tela = String(t.tela || '?');
    porTela.set(tela, (porTela.get(tela) ?? 0) + 1);
  }

  const total = usuarios.length;
  const assinaram = contagem.get('assinou') ?? 0;
  const naoAssinaram = total - assinaram;
  const pct = (n: number, d: number) => (d > 0 ? Math.round((1000 * n) / d) / 10 : null);
  return {
    total,
    assinaram,
    conversaoPct: pct(assinaram, total),
    naoAssinaram,
    etapas: ETAPAS_PAROU.map((e) => ({ ...e, qtd: contagem.get(e.key) ?? 0, pct: pct(contagem.get(e.key) ?? 0, naoAssinaram) })),
    telasDoCadeado: [...porTela.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tela, qtd]) => ({ tela, qtd })),
    lembretePix: { enviados: lembretes, pagaramDepois: pagaramDepoisDoLembrete },
  };
}

/** Linhas para o resumo diário do Telegram (HTML do Telegram). */
export function linhasDoResumo(r: ResumoOndeParou): string {
  const num = (n: number) => n.toLocaleString('pt-BR');
  if (!r.total) return '🧭 Homens novos: nenhum cadastro.';
  const q = (k: EtapaParou) => num(r.etapas.find((e) => e.key === k)?.qtd ?? 0);
  return `🧭 Homens novos: <b>${num(r.total)}</b> · assinaram <b>${num(r.assinaram)}</b> (${String(r.conversaoPct ?? 0).replace('.', ',')}%)\n` +
    `   Pararam: 🚪 cadastro ${q('cadastro')} · 👀 sem cadeado ${q('navegou')} · 🔒 cadeado ${q('cadeado')}\n` +
    `   📋 planos ${q('planos')} · 💳 pagamento ${q('pagamento')} · ⏳ Pix ${q('gerou')} · 🎁 grátis ${q('gratis')}`;
}
