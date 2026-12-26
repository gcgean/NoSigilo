import { Button } from '@/components/ui/button';
import type { SubscriptionAnalytics } from '@/services/api';

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtMonth = (m: string) => { const [y, mo] = m.split('-'); return `${mo}/${y.slice(2)}`; };

/** Assinaturas por mês ou por dia, com a porcentagem de assinantes sobre os cadastros. */
export default function AdminTabelaAssinaturas({ a, vista, onVista }: { a: SubscriptionAnalytics; vista: 'mes' | 'dia'; onVista: (v: 'mes' | 'dia') => void }) {
  const tkMes = (mes: string) => a.tokens?.porMes[mes] ?? 0;
  const tkDia = (dia: string) => a.tokens?.porDia[dia] ?? 0;
  const botoes = (
    <div className="mb-2 flex items-center gap-2">
      {([['mes', 'Por mês'], ['dia', 'Por dia (60 dias)']] as const).map(([v, rotulo]) => (
        <Button
          key={v}
          size="sm"
          variant={vista === v ? 'default' : 'outline'}
          onClick={() => onVista(v)}
        >
          {rotulo}
        </Button>
      ))}
    </div>
  );
  const porDia = vista === 'dia';
  const linhas = porDia
    ? [...(a.daily ?? [])].reverse().map((d) => {
        const [, mo, dd] = d.day.split('-');
        const semana = new Date(`${d.day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
        return { chave: d.day, rotulo: `${dd}/${mo} ${semana}`, ...d };
      })
    : a.monthly.map((m) => ({ chave: m.month, rotulo: fmtMonth(m.month), ...m }));
  const leva = (chave: string) => (porDia ? a.cadastros?.porDia : a.cadastros?.porMes)?.[chave] ?? { cadastros: 0, assinaram: 0 };
  const pctDe = (parte: number, todo: number) => (todo > 0 ? `${((parte / todo) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '—');
  if (porDia && linhas.length === 0) {
    return <>{botoes}<p className="py-4 text-sm text-muted-foreground">O Hub ainda não envia a série diária.</p></>;
  }
  return (
    <>
      {botoes}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3">{porDia ? 'Dia' : 'Mês'}</th>
              {/* 03/12/2026: antes "Assinaturas" já trazia o cartão dentro e a coluna Cartão
                  parecia somar à parte. Agora Pix + Cartão + Tokens = Total. */}
              <th className="px-3 py-2 text-right" title="Assinaturas pagas por Pix ou boleto">Pix</th>
              <th className="px-3 py-2 text-right" title="Assinaturas pagas no cartão">Cartão</th>
              {a.tokens && <th className="px-3 py-2 text-right">Tokens</th>}
              {a.tokens && <th className="px-3 py-2 text-right">Total</th>}
              {a.cadastros && <th className="px-3 py-2 text-right" title="Contas novas criadas nesse período">Cadastros</th>}
              <th className="px-3 py-2 text-right" title="Fizeram o 1º pagamento nesse período">Novos assinantes</th>
              {a.cadastros && <th className="px-3 py-2 text-right" title="Novos assinantes ÷ cadastros do mesmo período">% por cadastro</th>}
              {a.cadastros && <th className="px-3 py-2 text-right" title="De quem se cadastrou nesse período, quantos já assinaram, em qualquer data">Dessa leva, já assinaram</th>}
              <th className="px-3 py-2 text-right" title="Quem estava no teste grátis e fez o 1º pagamento nesse período">Triais convertidos</th>
              <th className="px-3 py-2 text-right">Renovações</th>
              <th className="px-3 py-2 text-right">Não renovaram</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((m) => (
              <tr key={m.chave} className="border-b border-border/30">
                <td className="py-1.5 pr-3 whitespace-nowrap">{m.rotulo}</td>
                <td className="px-3 py-1.5 text-right font-medium text-success">{brl(m.revenueCents - (m.cardRevenueCents ?? 0))}</td>
                <td className="px-3 py-1.5 text-right text-sky-600 dark:text-sky-400">{m.cardRevenueCents ? brl(m.cardRevenueCents) : '—'}</td>
                {a.tokens && <td className="px-3 py-1.5 text-right text-amber-500">{brl(porDia ? tkDia(m.chave) : tkMes(m.chave))}</td>}
                {a.tokens && <td className="px-3 py-1.5 text-right font-semibold">{brl(m.revenueCents + (porDia ? tkDia(m.chave) : tkMes(m.chave)))}</td>}
                {a.cadastros && <td className="px-3 py-1.5 text-right tabular-nums">{leva(m.chave).cadastros.toLocaleString('pt-BR')}</td>}
                <td className="px-3 py-1.5 text-right text-brand-pink">+{m.newCustomers}</td>
                {a.cadastros && <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{pctDe(m.newCustomers, leva(m.chave).cadastros)}</td>}
                {a.cadastros && <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{leva(m.chave).assinaram.toLocaleString('pt-BR')} <span className="text-muted-foreground">({pctDe(leva(m.chave).assinaram, leva(m.chave).cadastros)})</span></td>}
                <td className="px-3 py-1.5 text-right text-success">{a.triais ? ((porDia ? a.triais.porDia : a.triais.porMes)[m.chave] ?? 0) : '—'}</td>
                <td className="px-3 py-1.5 text-right">{m.renewals}</td>
                <td className="px-3 py-1.5 text-right text-destructive">{m.churned}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.cadastros && (
        <p className="mt-2 text-xs text-muted-foreground">
          % por cadastro = novos assinantes ÷ cadastros do mesmo período, mesmo que a pessoa tenha se cadastrado antes. "Dessa leva" segue só quem se cadastrou no período e sobe com o tempo, conforme mais gente assina.
        </p>
      )}
    </>
  );
}
