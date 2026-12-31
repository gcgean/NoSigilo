import apiClient from '@/utils/apiClient';

// Funil da assinatura: registra onde quem ainda não assinou para (bloqueio,
// planos, forma de pagamento, cobrança, pagamento) e as telas da conta nova.
// Só mede: falha em silêncio e nunca segura a tela.
export type EventoFunil =
  | 'tela'
  | 'bloqueio_viu' | 'bloqueio_ver_planos' | 'bloqueio_convidar' | 'bloqueio_fechou'
  | 'planos_abriu' | 'planos_fechou' | 'plano_escolheu' | 'metodo_escolheu'
  | 'cobranca_pediu' | 'cobranca_gerou' | 'cobranca_erro' | 'cartao_abriu' | 'pix_copiou'
  | 'pagou' | 'volta_sem_pagamento' | 'anual_viu' | 'anual_tocou';

/** Caminho sem ids: /users/123 → /users/:id (agrupa as telas iguais). */
export function telaAtual(path = window.location.pathname): string {
  return path
    .split('/')
    .map((p) => (/^[0-9a-f-]{16,}$/i.test(p) || /^\d+$/.test(p) ? ':id' : p))
    .join('/')
    .slice(0, 80) || '/';
}

const ultimos = new Map<string, number>();

export function registrarFunil(evento: EventoFunil, detalhe?: string | null) {
  try {
    const tela = telaAtual();
    const chave = `${evento}|${tela}|${detalhe ?? ''}`;
    const agora = Date.now();
    // O mesmo evento repetido em sequência (re-render) conta uma vez.
    if (agora - (ultimos.get(chave) ?? 0) < 3000) return;
    ultimos.set(chave, agora);
    void apiClient.post('/analytics/funil', { evento, tela, detalhe: detalhe ? String(detalhe).slice(0, 80) : undefined }).catch(() => undefined);
  } catch {
    // medição nunca atrapalha
  }
}
