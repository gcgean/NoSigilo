import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/**
 * Admin › A Casa › "Está melhorando?" (30/11/2026, pedido do dono).
 * Junta as noites de verdade (sexta e sábado do Brasil; fora testes, noites
 * extras e Portugal) por fim de semana e compara o último com o anterior.
 * Tudo é "por noite" para um fim de semana pela metade não parecer queda.
 */
export type NoiteDaEvolucao = {
  dia: string; extra: boolean; portugal?: boolean;
  pessoas: number; mensagens: number; falaram: number; cabines: number;
  permanenciaMediana?: number; ficaram20?: number; voltaram?: number;
  mulheres?: number; casais?: number; avaliacoes?: number; notaMedia?: number | null;
  receita: { totalCents: number };
};

type Semana = {
  chave: string; rotulo: string; noites: number;
  pessoas: number; mensagens: number; falaramPct: number; permanencia: number; ficaram20: number;
  mulheresCasais: number; voltaramPct: number; reais: number; nota: number | null; cabines: number;
};

/** Sexta da semana da noite (sábado volta um dia). */
function sextaDe(dia: string) {
  const [a, m, d] = dia.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  const volta = (dt.getDay() + 2) % 7; // sexta=0, sábado=1, domingo=2…
  dt.setDate(dt.getDate() - volta);
  return dt;
}

function porSemana(noites: NoiteDaEvolucao[]): Semana[] {
  const grupos = new Map<string, NoiteDaEvolucao[]>();
  for (const n of noites) {
    if (n.extra || n.portugal) continue;
    const s = sextaDe(n.dia);
    const chave = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), n]);
  }
  return [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([chave, ns]) => {
    const q = ns.length;
    const soma = (f: (n: NoiteDaEvolucao) => number) => ns.reduce((s, n) => s + f(n), 0);
    const pessoas = soma((n) => n.pessoas);
    const avals = soma((n) => n.avaliacoes ?? 0);
    const notaPond = soma((n) => (n.notaMedia ?? 0) * (n.avaliacoes ?? 0));
    const [, m, d] = chave.split('-');
    return {
      chave, rotulo: `${d}/${m}`, noites: q,
      pessoas: Math.round(pessoas / q),
      mensagens: Math.round(soma((n) => n.mensagens) / q),
      falaramPct: pessoas ? Math.round((soma((n) => Math.min(n.falaram, n.pessoas)) / pessoas) * 100) : 0,
      permanencia: Math.round(soma((n) => n.permanenciaMediana ?? 0) / q),
      ficaram20: Math.round(soma((n) => n.ficaram20 ?? 0) / q),
      mulheresCasais: Math.round(soma((n) => (n.mulheres ?? 0) + (n.casais ?? 0)) / q),
      voltaramPct: pessoas ? Math.round((soma((n) => n.voltaram ?? 0) / pessoas) * 100) : 0,
      reais: Math.round(soma((n) => n.receita.totalCents) / q) / 100,
      nota: avals ? Math.round((notaPond / avals) * 10) / 10 : null,
      cabines: Math.round(soma((n) => n.cabines) / q),
    };
  });
}

type Indicador = { chave: keyof Semana; titulo: string; fmt: (v: number) => string; ajuda: string };
const INDICADORES: Indicador[] = [
  { chave: 'pessoas', titulo: 'Pessoas por noite', fmt: (v) => String(v), ajuda: 'entraram ou espiaram' },
  { chave: 'mensagens', titulo: 'Mensagens por noite', fmt: (v) => v.toLocaleString('pt-BR'), ajuda: 'salas e cabines' },
  { chave: 'falaramPct', titulo: 'Quem escreveu', fmt: (v) => `${v}%`, ajuda: 'das pessoas, mandou ao menos 1 mensagem' },
  { chave: 'permanencia', titulo: 'Tempo que ficam', fmt: (v) => `${v} min`, ajuda: 'mediana: metade fica menos que isso' },
  { chave: 'ficaram20', titulo: 'Ficaram 20+ min', fmt: (v) => String(v), ajuda: 'pessoas por noite' },
  { chave: 'mulheresCasais', titulo: 'Mulheres + casais', fmt: (v) => String(v), ajuda: 'por noite (o que atrai os homens)' },
  { chave: 'voltaramPct', titulo: 'Voltaram', fmt: (v) => `${v}%`, ajuda: 'já tinham vindo a outra noite' },
  { chave: 'cabines', titulo: 'Cabines por noite', fmt: (v) => String(v), ajuda: 'conversas a dois ou mais' },
  { chave: 'reais', titulo: 'Faturamento por noite', fmt: (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), ajuda: 'assinaturas e tokens na noite' },
  { chave: 'nota', titulo: 'Nota da noite', fmt: (v) => `${v.toFixed(1)} / 5`, ajuda: 'média das avaliações' },
];

/** Variação do último fim de semana contra o anterior; ±5% conta como "estável". */
function variacao(atual: number | null, antes: number | null) {
  if (atual == null || antes == null) return null;
  if (antes === 0) return atual > 0 ? { pct: 100, rumo: 'sobe' as const } : { pct: 0, rumo: 'igual' as const };
  const pct = Math.round(((atual - antes) / Math.abs(antes)) * 100);
  return { pct, rumo: pct > 5 ? 'sobe' as const : pct < -5 ? 'cai' as const : 'igual' as const };
}

function Mini({ dados, chave }: { dados: Semana[]; chave: keyof Semana }) {
  return (
    <div className="h-10">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={dados} margin={{ top: 4, right: 2, bottom: 0, left: 2 }}>
          <YAxis hide domain={['auto', 'auto']} />
          <XAxis dataKey="rotulo" hide />
          <Tooltip contentStyle={{ fontSize: 11, padding: '2px 6px' }} labelFormatter={(l) => `fim de semana ${l}`}
            formatter={(v: number) => [INDICADORES.find((i) => i.chave === chave)!.fmt(v), '']} />
          <Line type="monotone" dataKey={chave} stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function EvolucaoDaCasa({ noites }: { noites: NoiteDaEvolucao[] }) {
  const semanas = porSemana(noites);
  if (semanas.length < 2) {
    return <div className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">Precisa de pelo menos 2 fins de semana para comparar.</div>;
  }
  const ultima = semanas[semanas.length - 1];
  const anterior = semanas[semanas.length - 2];
  const linhas = INDICADORES.map((ind) => ({ ind, v: variacao(ultima[ind.chave] as number | null, anterior[ind.chave] as number | null) }));
  const melhorou = linhas.filter((l) => l.v?.rumo === 'sobe').length;
  const piorou = linhas.filter((l) => l.v?.rumo === 'cai').length;
  const veredito = melhorou > piorou + 1 ? { txt: 'Melhorando', cor: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', emoji: '📈' }
    : piorou > melhorou + 1 ? { txt: 'Piorando', cor: 'bg-red-500/15 text-red-700 dark:text-red-300', emoji: '📉' }
    : { txt: 'Estável', cor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', emoji: '➡️' };

  return (
    <div className="space-y-3" data-testid="evolucao-da-casa">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">📈 A Casa está melhorando?</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${veredito.cor}`}>{veredito.emoji} {veredito.txt}</span>
        <span className="text-xs text-muted-foreground">
          fim de semana de {ultima.rotulo}{ultima.noites < 2 ? ' (só 1 noite até agora)' : ''} contra o de {anterior.rotulo}: {melhorou} melhoraram, {piorou} pioraram
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {linhas.map(({ ind, v }) => {
          const atual = ultima[ind.chave] as number | null;
          return (
            <div key={ind.chave} className="rounded-xl bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">{ind.titulo}</p>
              <div className="flex items-baseline gap-2">
                <p className="text-lg font-bold">{atual == null ? '—' : ind.fmt(atual)}</p>
                {v && (
                  <span className={`text-xs font-semibold ${v.rumo === 'sobe' ? 'text-emerald-600' : v.rumo === 'cai' ? 'text-red-600' : 'text-muted-foreground'}`}>
                    {v.rumo === 'sobe' ? '▲' : v.rumo === 'cai' ? '▼' : '●'} {v.pct > 0 ? '+' : ''}{v.pct}%
                  </span>
                )}
              </div>
              <Mini dados={semanas} chave={ind.chave} />
              <p className="text-[10px] text-muted-foreground">{ind.ajuda}</p>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Cada ponto do gráfico é um fim de semana (sexta + sábado), em média por noite. Fora da conta: aberturas de teste, noites extras e Portugal.
        ▲/▼ comparam com o fim de semana anterior; até 5% para cima ou para baixo conta como estável.
      </p>
    </div>
  );
}
