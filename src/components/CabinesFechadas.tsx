import { resolveServerUrl } from '@/utils/serverUrl';

/**
 * Cabines fechadas com conversa rolando, na entrada d'A Casa. Só os tipos de
 * perfil aparecem (nada de nome nem foto de quem está dentro): dá para saber que
 * tem gente conversando e pedir para entrar, sem expor ninguém.
 */
export type CabineFechada = { id: string; sala: string; salaNome: string; salaEmoji: string; tipos: string[]; desde: string; pedi: boolean; nivel?: number; ultimaFala?: string; msgs?: number };

/** Clima da cabine (0 conversando, 1 esquentando, 2 pegando fogo), igual ao do salão. */
const CLIMA = ['💬 conversando', '🔥 esquentando', '🔥🔥 pegando fogo'];
const clima = (nivel?: number) => CLIMA[Math.max(0, Math.min(2, nivel ?? 0))];
const COR_DO_CLIMA = ['bg-white/10 text-white/75', 'bg-orange-500/25 text-orange-200', 'bg-red-600/40 text-red-100'];
function SeloClima({ nivel }: { nivel?: number }) {
  const n = Math.max(0, Math.min(2, nivel ?? 0));
  return <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${COR_DO_CLIMA[n]}`}>{clima(n)}</span>;
}

/** "última msg agora" / "última msg há 4 min": diz se a cabine ainda está rolando. */
const ultimaMsg = (iso?: string) => {
  if (!iso) return '';
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min)) return '';
  return min < 1 ? 'última msg agora' : `última msg há ${haQuanto(iso)}`;
};
/** "34 msgs": o quanto já conversaram ali dentro (a Lola não conta). */
const quantasMsgs = (n: number) => (n === 0 ? 'sem msgs ainda' : `${n.toLocaleString('pt-BR')} ${n === 1 ? 'msg' : 'msgs'}`);
/** Sempre no topo a cabine onde alguém falou por último. */
const quemFalouPorUltimo = (a: { ultimaFala?: string }, b: { ultimaFala?: string }) => (b.ultimaFala ?? '').localeCompare(a.ultimaFala ?? '');

const EMOJI_DO_TIPO: Record<string, string> = { casal: '👫', mulher: '👩', homem: '👨' };
const NOME_DO_TIPO: Record<string, [string, string]> = { casal: ['casal', 'casais'], mulher: ['mulher', 'mulheres'], homem: ['homem', 'homens'] };

/** "casal + 2 mulheres" */
export function quemEstaDentro(tipos: string[]) {
  const n = new Map<string, number>();
  for (const t of tipos) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].map(([t, q]) => {
    const [um, varios] = NOME_DO_TIPO[t] ?? ['pessoa', 'pessoas'];
    return `${EMOJI_DO_TIPO[t] ?? '🧑'} ${q === 1 ? um : `${q} ${varios}`}`;
  }).join(' + ');
}

function haQuanto(iso: string) {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

type SalaComCabines = { id: string; nome: string; emoji: string; trancada?: boolean; bloqueadaParaMim?: boolean; cabines?: { id: string; aberta: boolean; pessoas: number; espiando: number; tipos: string[]; nivel?: number; ultimaFala?: string; msgs?: number; membros?: { nome: string; avatar: string | null }[] }[] };

/** As carinhas de quem está na cabine, uma por cima da outra. */
function Carinhas({ membros }: { membros: { nome: string; avatar: string | null }[] }) {
  const extras = membros.length - 3;
  return (
    <div className="flex shrink-0 -space-x-3">
      {membros.slice(0, 3).map((m, i) => (m.avatar
        ? <img key={i} src={resolveServerUrl(m.avatar)} alt={m.nome} draggable={false} className="h-10 w-10 rounded-full bg-zinc-800 object-cover ring-2 ring-zinc-900" />
        : <span key={i} title={m.nome} className="flex h-10 w-10 items-center justify-center rounded-full bg-fuchsia-900 text-sm font-bold ring-2 ring-zinc-900">{m.nome.trim().charAt(0).toUpperCase()}</span>))}
      {extras > 0 && <span className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold ring-2 ring-zinc-900">+{extras}</span>}
    </div>
  );
}

/** Cabines de porta aberta: qualquer um espia; entrar só com a aprovação de quem está dentro. */
export function CabinesAbertas({ salas, onEspiar }: { salas: SalaComCabines[]; onEspiar: (salaId: string, cabineId: string) => void }) {
  const abertas = salas.filter((s) => !s.trancada && !s.bloqueadaParaMim).flatMap((s) => (s.cabines ?? []).filter((c) => c.aberta).map((c) => ({ s, c })))
    .sort((x, y) => quemFalouPorUltimo(x.c, y.c));
  if (abertas.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold">👀 Cabines de porta aberta</p>
      <p className="-mt-1 text-xs text-white/55">Dá para espiar. Entrar e interagir só se quem está dentro deixar.</p>
      {abertas.map(({ s, c }) => (
        <div key={c.id} className="rounded-2xl bg-amber-500/10 p-3 ring-1 ring-amber-400/30">
          <div className="flex items-center gap-3">
            {!!c.membros?.length && <Carinhas membros={c.membros} />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {c.membros?.length ? c.membros.map((m) => m.nome).join(' & ') : c.tipos.length ? quemEstaDentro(c.tipos) : `${c.pessoas} pessoa${c.pessoas === 1 ? '' : 's'}`}
              </p>
              <p className="truncate text-xs text-white/55">{s.emoji} {s.nome}</p>
            </div>
            <button type="button" onClick={() => onEspiar(s.id, c.id)} className="min-h-11 shrink-0 rounded-full bg-amber-500 px-3 text-xs font-bold text-black">👀 Espiar</button>
          </div>
          {/* Linha própria, na largura toda: ao lado do botão os números saíam cortados no celular. */}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/60">
            <SeloClima nivel={c.nivel} />
            {c.msgs !== undefined && <span className="whitespace-nowrap font-semibold text-white/85">{quantasMsgs(c.msgs)}</span>}
            {c.ultimaFala && <span className="whitespace-nowrap">{ultimaMsg(c.ultimaFala).replace(/última msg /, '')}</span>}
            {c.espiando > 0 && <span className="whitespace-nowrap">{c.espiando} espiando</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CabinesFechadas({ cabines, pedindo, onPedir }: {
  cabines: CabineFechada[];
  pedindo: string | null;
  onPedir: (c: CabineFechada) => void;
}) {
  if (cabines.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold">🚪 Cabines fechadas rolando agora</p>
      <p className="-mt-1 text-xs text-white/55">Ninguém vê quem pediu além de quem está dentro. Se toparem, você entra na hora.</p>
      {[...cabines].sort(quemFalouPorUltimo).map((c) => (
        <div key={c.id} className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{quemEstaDentro(c.tipos)}</p>
              <p className="truncate text-xs text-white/55">{c.salaEmoji} {c.salaNome}</p>
            </div>
            <button type="button" disabled={c.pedi || pedindo === c.id} onClick={() => onPedir(c)}
              className="min-h-11 shrink-0 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-3 text-xs font-bold disabled:from-white/10 disabled:to-white/10 disabled:text-white/60">
              {c.pedi ? 'Pedido enviado' : pedindo === c.id ? 'Pedindo…' : '🙋 Pedir para entrar'}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/60">
            {c.nivel !== undefined && <SeloClima nivel={c.nivel} />}
            {c.msgs !== undefined && <span className="whitespace-nowrap font-semibold text-white/85">{quantasMsgs(c.msgs)}</span>}
            {c.ultimaFala && <span className="whitespace-nowrap">{ultimaMsg(c.ultimaFala)}</span>}
            <span className="whitespace-nowrap">aberta há {haQuanto(c.desde)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
