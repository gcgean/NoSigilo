import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarHeart, Check, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LUGARES, O_QUE, diaMes, juntar, lugarDe, nomeDoDia, somarDias, sugestaoDeEncontro, type Encontro, type EncontroDaMensagem, type Lugar } from '@/utils/planos';

const HORAS = ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00'];
const semana = (data: string) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${data}T12:00:00Z`).getUTCDay()];

/** Painel "Marcar encontro". Sem Radix pelo mesmo motivo do Esquentar: a conversa é uma camada fixa no celular. */
export function PainelEncontro({ nome, hoje, preferidas, sugerindo, enviando, onFechar, onEnviar }: {
  nome: string; hoje: string;
  /** Dias que os dois marcaram no plano: ganham a marca e o primeiro já vem escolhido. */
  preferidas: string[]; sugerindo: boolean; enviando: boolean;
  onFechar: () => void; onEnviar: (c: { dia: string; hora: string; lugar: Lugar }) => void;
}) {
  const doPlano = preferidas.filter((d) => d >= hoje);
  const dias = [...new Set([...doPlano, ...Array.from({ length: 10 }, (_, i) => somarDias(hoje, i))])].sort();
  const [dia, setDia] = useState(doPlano[0] ?? '');
  const [hora, setHora] = useState('');
  const [lugar, setLugar] = useState<Lugar | null>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);
  const opcao = (ativa: boolean) => cn('min-h-11 rounded-xl border px-3 text-sm transition-colors', ativa ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:border-primary/50');

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-labelledby="encontro-titulo">
      <button type="button" className="absolute inset-0 bg-black/60" aria-label="Fechar" tabIndex={-1} onClick={onFechar} />
      <div className="relative flex max-h-[88svh] w-full max-w-md flex-col rounded-t-3xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-8 duration-200 md:rounded-3xl">
        <div className="mb-2 flex shrink-0 items-center gap-2">
          <h2 id="encontro-titulo" className="min-w-0 flex-1 truncate text-lg font-bold">{sugerindo ? 'Sugerir outro dia' : `Encontro com ${nome}`}</h2>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Fechar painel" onClick={onFechar}><X /></Button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Que dia?</legend>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {dias.map((d) => (
                <button key={d} type="button" aria-pressed={dia === d} onClick={() => setDia(d)} className={cn(opcao(dia === d), 'flex h-16 w-[4.25rem] shrink-0 flex-col items-center justify-center px-1')}>
                  <span className="text-xs text-muted-foreground">{d === hoje ? 'hoje' : semana(d)}</span>
                  <span className="font-semibold">{diaMes(d)}</span>
                  {doPlano.includes(d) && <span className="text-[10px] leading-none text-primary">os dois</span>}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Que horas?</legend>
            <div className="grid grid-cols-3 gap-2">
              {HORAS.map((h) => <button key={h} type="button" aria-pressed={hora === h} onClick={() => setHora(h)} className={opcao(hora === h)}>{h.replace(':00', 'h')}</button>)}
            </div>
            <label className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm text-muted-foreground">
              Outro horário
              {/* 16px: abaixo disso o iPhone aproxima a tela ao tocar. */}
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value.slice(0, 5))} className="h-11 rounded-xl border border-border bg-background px-3 text-base text-foreground" />
            </label>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Onde?</legend>
            <div className="grid grid-cols-2 gap-2">
              {LUGARES.map((l) => (
                <button key={l.id} type="button" aria-pressed={lugar === l.id} onClick={() => setLugar(l.id)} className={cn(opcao(lugar === l.id), 'flex items-center gap-2 text-left', l.id === 'combinar' && 'col-span-2')}>
                  <span aria-hidden="true">{l.emoji}</span><span className="min-w-0">{l.nome}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <p className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            No primeiro encontro, prefiram um lugar público e avisem alguém de confiança. Nunca mande dinheiro adiantado.
          </p>
        </div>
        <Button type="button" className="mt-3 h-12 w-full shrink-0 bg-gradient-primary" disabled={!dia || !hora || !lugar || enviando} onClick={() => lugar && onEnviar({ dia, hora, lugar })}>
          {enviando ? 'Enviando…' : sugerindo ? 'Mandar sugestão' : 'Mandar convite'}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

const botao = 'min-h-10 rounded-full px-4 text-[14px] disabled:opacity-50';
/** No balão de quem enviou (rosa) o botão rosa sumia: ali ele fica branco. */
const principal = (minha: boolean) => cn(botao, 'font-semibold', minha ? 'bg-white text-rose-700' : 'bg-gradient-primary text-white');
const discreto = cn(botao, 'px-3 opacity-85 hover:bg-foreground/5');

/** Cartão "os dois toparam". */
export function CartaoCombinou({ dados, texto, podeMarcar, minha, hoje, ocupado = false, onMarcar, onSugerido }: {
  dados: Extract<EncontroDaMensagem, { tipo: 'combinou' }>; texto: string; podeMarcar: boolean; minha: boolean;
  /** Data de hoje no relógio de lá; sem ela não há sugestão pronta. */
  hoje?: string; ocupado?: boolean; onMarcar: () => void; onSugerido?: (c: { dia: string; hora: string; lugar: Lugar }) => void;
}) {
  const agora = new Date();
  const pronto = podeMarcar && hoje && onSugerido ? sugestaoDeEncontro(dados, { hoje, horaAgora: agora.getHours() + agora.getMinutes() / 60 }) : null;
  if (!dados.dias.length) return <p className="text-[15px]">{texto}</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[16px] font-bold">Vocês toparam!</p>
      <p className="text-[14px] leading-5">
        {juntar(dados.dias.map((d, i) => `${i ? nomeDoDia(d).toLowerCase() : nomeDoDia(d)} ${diaMes(dados.datas[d])}`.trim()))}<br />
        {juntar(dados.oQue.map((o) => O_QUE.find((x) => x.id === o)!).map((x, i) => `${x.emoji} ${i ? x.curto.toLowerCase() : x.curto}`))}
        {dados.cidade && <><br />{dados.cidade}</>}
      </p>
      {pronto ? (
        <div className="rounded-xl bg-foreground/10 p-3">
          <p className="text-[13px] opacity-85">Que tal?</p>
          <p className="text-[16px] font-bold leading-6">{pronto.texto}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button type="button" disabled={ocupado} onClick={() => onSugerido!({ dia: pronto.dia, hora: pronto.hora, lugar: pronto.lugar })} className={principal(minha)}>{ocupado ? 'Enviando…' : 'Convidar'}</button>
            <button type="button" disabled={ocupado} onClick={onMarcar} className={discreto}>Mudar</button>
          </div>
        </div>
      ) : podeMarcar && <button type="button" onClick={onMarcar} className={cn(principal(minha), 'self-start')}>Marcar dia e hora</button>}
    </div>
  );
}

type Acao = 'aceitar' | 'recusar' | 'cancelar' | 'confirmar' | 'aconteceu';
/** Cartão do convite: o que aparece depende da situação e de quem olha. */
export function CartaoEncontro({ encontro: e, texto, minha, nome, ocupado, onAgir, onSugerir, onDepor }: {
  encontro: Encontro | null; texto: string; minha: boolean; nome: string; ocupado: boolean;
  onAgir: (acao: Acao, sim?: boolean) => void; onSugerir: () => void; onDepor: () => void;
}) {
  const [confirmandoSaida, setConfirmandoSaida] = useState(false);
  if (!e) return <p className="whitespace-pre-wrap break-words text-[15px]">{texto}</p>;
  const lugar = lugarDe(e.lugar);
  const morto = ['recusado', 'trocado', 'cancelado', 'vencido'].includes(e.status);
  const situacao = e.status === 'recusado' ? 'Nesse dia não deu' : e.status === 'trocado' ? 'Trocado por outra sugestão' : e.status === 'cancelado' ? 'Cancelado' : e.status === 'vencido' ? 'O convite venceu' : null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="flex items-center gap-1 text-[12px] font-bold uppercase tracking-wide opacity-85">
        <CalendarHeart className="h-3.5 w-3.5" /> {e.status === 'aceito' ? 'Encontro marcado' : 'Convite para um encontro'}
      </p>
      <div className={cn('rounded-xl bg-foreground/10 px-3 py-2', morto && 'opacity-60')}>
        <p className={cn('text-[16px] font-bold leading-6 first-letter:uppercase', morto && 'line-through')}>{e.quando}</p>
        <p className="text-[14px]">{lugar.emoji} {lugar.nome}</p>
      </div>
      {situacao && <p className="text-[13px] opacity-80">{situacao}</p>}

      {e.status === 'proposto' && (minha ? (
        <div className="flex flex-wrap items-center gap-1">
          <p className="text-[13px] opacity-85">Esperando {nome} responder</p>
          <button type="button" disabled={ocupado} onClick={() => onAgir('cancelar')} className={cn(discreto, 'text-[13px] underline')}>Desfazer</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled={ocupado} onClick={() => onAgir('aceitar')} className={principal(minha)}>Topar</button>
          <button type="button" disabled={ocupado} onClick={onSugerir} className={cn(botao, 'border border-foreground/25')}>Outro dia</button>
          <button type="button" disabled={ocupado} onClick={() => onAgir('recusar')} className={discreto}>Não dá</button>
        </div>
      ))}

      {e.status === 'aceito' && !e.passou && (
        <>
          {e.ehHoje && (e.euConfirmei || e.outroConfirmou) && (
            <p className="flex items-center gap-1 text-[13px]"><Check className="h-4 w-4 shrink-0" />{e.euConfirmei && e.outroConfirmou ? 'Os dois confirmaram. Bom encontro!' : e.euConfirmei ? `Você confirmou. Falta ${nome}.` : `${nome} confirmou.`}</p>
          )}
          {confirmandoSaida ? (
            <div className="flex flex-wrap items-center gap-1">
              <p className="w-full text-[13px]">Avisar que não vai dar para ir?</p>
              <button type="button" disabled={ocupado} onClick={() => onAgir('cancelar')} className={cn(botao, 'border border-foreground/25')}>Sim, avisar</button>
              <button type="button" onClick={() => setConfirmandoSaida(false)} className={discreto}>Voltar</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {e.ehHoje && !e.euConfirmei && <button type="button" disabled={ocupado} onClick={() => onAgir('confirmar')} className={principal(minha)}>Está de pé</button>}
              {!e.ehHoje && <p className="text-[13px] opacity-85">No dia, vocês confirmam por aqui.</p>}
              <button type="button" onClick={() => setConfirmandoSaida(true)} className={cn(discreto, 'text-[13px] underline')}>Não vai dar</button>
            </div>
          )}
        </>
      )}
      {e.perguntar && <PerguntaAconteceu ocupado={ocupado} minha={minha} onResponder={(sim) => onAgir('aconteceu', sim)} />}
      {e.real && <p className="text-[13px] font-semibold">🥂 Encontro real confirmado pelos dois</p>}
      {e.podeDepor && <button type="button" onClick={onDepor} className={cn(principal(minha), 'self-start')}>Escrever depoimento</button>}
    </div>
  );
}

export function PerguntaAconteceu({ ocupado, minha = false, onResponder }: { ocupado: boolean; minha?: boolean; onResponder: (sim: boolean) => void }) {
  return (
    <div>
      <p className="text-[14px] font-semibold">O encontro aconteceu?</p>
      <p className="mb-2 text-[12px] opacity-80">A sua resposta é secreta. Se os dois disserem que sim, ganham o selo 🥂 Encontro real.</p>
      <div className="flex gap-1">
        <button type="button" disabled={ocupado} onClick={() => onResponder(true)} className={principal(minha)}>Aconteceu</button>
        <button type="button" disabled={ocupado} onClick={() => onResponder(false)} className={cn(botao, 'border border-foreground/25')}>Não rolou</button>
      </div>
    </div>
  );
}
