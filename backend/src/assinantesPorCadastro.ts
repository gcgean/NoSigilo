// Quantos de cada leva de cadastros viraram assinantes (26/12/2026), por dia e por mês, no
// horário de Brasília. O dia é o do CADASTRO: quem entrou dia 10 e pagou dia 20 conta no dia 10.

export type LevaDeCadastros = { cadastros: number; assinaram: number };

const diaBR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);

export function assinantesPorCadastro(
  contas: Array<{ criadoEm: string; hub: string; email: string }>,
  pagamentos: Array<{ customerId: string | null; email: string | null }>,
) {
  const clientes = new Set(pagamentos.map((p) => p.customerId).filter(Boolean));
  const emails = new Set(pagamentos.map((p) => String(p.email ?? '').toLowerCase().trim()).filter(Boolean));
  const porDia: Record<string, LevaDeCadastros> = {};
  const porMes: Record<string, LevaDeCadastros> = {};
  for (const c of contas) {
    if (!c.criadoEm || Number.isNaN(Date.parse(c.criadoEm))) continue;
    const dia = diaBR(c.criadoEm);
    const assinou = (!!c.hub && clientes.has(c.hub)) || (!!c.email && emails.has(c.email));
    for (const leva of [(porDia[dia] ??= { cadastros: 0, assinaram: 0 }), (porMes[dia.slice(0, 7)] ??= { cadastros: 0, assinaram: 0 })]) {
      leva.cadastros += 1;
      if (assinou) leva.assinaram += 1;
    }
  }
  return { porDia, porMes };
}
