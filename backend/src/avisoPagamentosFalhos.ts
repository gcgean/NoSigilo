// Texto do aviso "Pagamentos não aprovados" no Telegram: uma entrada por
// PESSOA. Quem gera o Pix duas vezes no mesmo minuto desistiu de uma compra
// só, e duas linhas pareciam duas vendas perdidas (29/12/2026).
export type FalhaDePagamento = {
  tipo: string;
  em: string;
  valorCents: number;
  /** Quem é a pessoa (id da conta, e-mail ou id do Hub). Vazio = desconhecida, nunca junta. */
  chave: string;
  /** Já pronto para HTML. */
  quem: string;
};

const ROTULO_FALHA: Record<string, string> = {
  cartao_recusado: '💳 Cartão recusado',
  cartao_desistiu: '🚪 Desistiu na página do cartão',
  pix_nao_pago: '⏳ Pix gerado e não pago (2 h)',
  renovacao_recusada: '🔁 Renovação recusada',
};
const MAX_PESSOAS = 25;

const hora = (em: string) =>
  new Date(em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const reais = (cents: number) =>
  (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function textoDosPagamentosFalhos(falhas: FalhaDePagamento[]): string | null {
  if (!falhas.length) return null;
  const pessoas = new Map<string, FalhaDePagamento[]>();
  falhas.forEach((f, i) => {
    const chave = f.chave || `sem-identificacao-${i}`;
    pessoas.set(chave, [...(pessoas.get(chave) ?? []), f]);
  });

  const entradas = [...pessoas.values()].map((doMesmo) => {
    const emOrdem = [...doMesmo].sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
    const vezes = new Map<string, number>();
    for (const f of emOrdem) vezes.set(f.tipo, (vezes.get(f.tipo) ?? 0) + 1);
    const oque = [...vezes].map(([tipo, n]) => `${ROTULO_FALHA[tipo] ?? tipo}${n > 1 ? ` · ${n} vezes` : ''}`).join(' + ');
    const [primeira, ultima] = [hora(emOrdem[0].em), hora(emOrdem[emOrdem.length - 1].em)];
    const quando = primeira === ultima ? primeira : `${primeira} a ${ultima}`;
    const valor = [...new Set(emOrdem.map((f) => reais(f.valorCents)))].join(' ou ');
    return `${oque} · ${quando} · ${valor}\n   ${emOrdem[0].quem}`;
  });

  const mostradas = entradas.slice(0, MAX_PESSOAS);
  const resto = entradas.length - mostradas.length;
  return `❌ <b>Pagamentos não aprovados (${entradas.length} ${entradas.length === 1 ? 'pessoa' : 'pessoas'})</b>\n\n${mostradas.join('\n')}` +
    (resto > 0 ? `\n\n… e mais ${resto}` : '');
}
