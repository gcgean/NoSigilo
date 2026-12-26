import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { registrarUsoCasa } from '@/utils/usoDaCasa';
import { cn } from '@/lib/utils';
import CenaDaSala, { type FotoDeFundo } from '@/components/CenaDaSala';

/**
 * Planta d'A Casa vista de cima: cada sala com as pessoas lá dentro (bolinhas
 * por tipo de perfil), o "calor" pela quantidade de gente e as cabines como
 * quartinhos (porta fechada = só o contorno; porta aberta = brilha e mostra
 * quantos estão dentro e espiando). Tocar numa sala entra; tocar numa cabine
 * aberta já vai espiar.
 */
type Cat = 'casal' | 'mulher' | 'homem' | 'outros';
/** nivel: 0 conversando, 1 preliminares, 2 pegando fogo (sem dizer quem está dentro). */
export type CabineDoMapa = { id: string; aberta: boolean; pessoas: number; espiando: number; tipos: Cat[]; nivel?: number; ultimaFala?: string; /** Quem espia vê a câmera dos dois. */ aoVivo?: boolean };
/** Quem está na sala, com foto (só para quem pode falar na Casa). destaque = o mais ativo agora. */
export type PessoaDoMapa = {
  id: string; nome: string; avatar: string | null; cat: Cat; destaque?: boolean;
  /** Marcou "quero brincar" e a pulseira da noite (visão por dentro). */
  querBrincar?: boolean; pulseira?: string | null;
  /** Última fala recente (vira balão na visão por dentro). */
  fala?: string | null;
};
export type CabineFechadaDoMapa = { id: string; tipos: string[]; pedi: boolean };
export type SalaDoMapa = {
  id: string; nome: string; emoji: string; total: number; espiando: number;
  /** Quantos estão se exibindo ao vivo na sala agora. */
  aoVivo?: number;
  pessoas?: Cat[]; cabines?: CabineDoMapa[]; presentes?: PessoaDoMapa[];
  bloqueadaParaMim?: boolean; lotadaParaMim?: boolean; trancada?: boolean; faltamParaAbrir?: number;
  /** Foto de fundo configurada no admin: aparece em miniatura no quarto do mapa. */
  fundo?: FotoDeFundo | null;
};

const EMOJI: Record<Cat, string> = { casal: '💑', mulher: '👩', homem: '👨', outros: '🧑' };
const ORDEM: Record<string, { area: string; fundo: string; brilho: string; borda: string }> = {
  salao: { area: '1 / 1 / 2 / 4', fundo: 'from-fuchsia-950 to-purple-950', brilho: 'rgba(217,70,239,', borda: 'border-fuchsia-500/50' },
  casais: { area: '2 / 1 / 3 / 2', fundo: 'from-rose-950 to-pink-950', brilho: 'rgba(244,63,94,', borda: 'border-rose-500/60' },
  quarto: { area: '2 / 2 / 3 / 3', fundo: 'from-red-950 to-black', brilho: 'rgba(220,38,38,', borda: 'border-red-600/70' },
  cuckold: { area: '3 / 1 / 4 / 4', fundo: 'from-amber-950 to-red-950', brilho: 'rgba(245,158,11,', borda: 'border-amber-500/70' },
  glory: { area: '2 / 3 / 3 / 4', fundo: 'from-black to-red-950', brilho: 'rgba(185,28,28,', borda: 'border-red-500/80' },
};

// Posição estável de cada bolinha (não pula a cada atualização).
const posicao = (salaId: string, i: number) => {
  let h = 0;
  for (const ch of `${salaId}:${i}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { x: 8 + (h % 84), y: 30 + ((h >>> 8) % 45), atraso: (h % 40) / 10 };
};

const MapaDaCasa3D = lazy(() => import('@/components/MapaDaCasa3D'));
// O Salão por dentro (WebGL) só baixa quando alguém escolhe essa visão.
const SalaoPorDentro = lazy(() => import('@/components/SalaoPorDentro'));
const CHAVE_MODO = 'nosigilo:casa-mapa';
const aceita3D = () => { try { return !!window.CSS?.supports?.('transform-style', 'preserve-3d'); } catch { return false; } };
const aceitaWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
};
const modoGuardado = () => { try { return localStorage.getItem(CHAVE_MODO); } catch { return null; } };
type Modo = '3d' | 'planta' | 'dentro';

type PropsDoMapa = {
  salas: SalaDoMapa[];
  onEntrar: (salaId: string) => void;
  onEspiar: (salaId: string, cabineId: string) => void;
  /** Cabines de porta fechada em que dá para pedir para entrar. */
  fechadas?: CabineFechadaDoMapa[];
  pedindo?: string | null;
  onPedir?: (cabineId: string) => void;
  /** Só a visão por dentro usa: abrir perfil e entrar já chamando alguém. */
  onVerPerfil?: (id: string) => void;
  onEntrarChamando?: (salaId: string, nome: string) => void;
  /** Entra na sala e já abre o cartão da pessoa (drink, cabine, desafio…). */
  onAgirCom?: (salaId: string, pessoaId: string) => void;
};

/**
 * Três jeitos de ver: 3D aéreo, planta e a Casa por dentro (primeira pessoa).
 * Abre sempre no 3D aéreo (15/11/2026, pedido do dono). Tocar numa sala no 3D ou
 * na planta pergunta: entrar no chat ou ver por dentro.
 */
export default function MapaDaCasa(props: PropsDoMapa) {
  const [pode3D] = useState(aceita3D);
  const [podeDentro] = useState(() => !!props.salas.some((s) => s.id === 'salao') && aceitaWebGL());
  const [modo, setModo] = useState<Modo>(() => (pode3D ? '3d' : 'planta'));
  const [salaDentro, setSalaDentro] = useState<string | undefined>(undefined);
  const [escolhendo, setEscolhendo] = useState<SalaDoMapa | null>(null);
  // Uso das visões (11/12/2026): como abriu, trocas, tempo por dentro.
  const dentroDesde = useRef<number | null>(null);
  useEffect(() => {
    registrarUsoCasa('mapa_abriu', `${pode3D ? '3d' : 'planta'}|${podeDentro ? 'dentro_ok' : 'sem_dentro'}`);
    return () => {
      if (dentroDesde.current) registrarUsoCasa('dentro_saiu', Math.round((Date.now() - dentroDesde.current) / 1000));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (modo === 'dentro') { dentroDesde.current = Date.now(); return; }
    if (dentroDesde.current) {
      registrarUsoCasa('dentro_saiu', Math.round((Date.now() - dentroDesde.current) / 1000));
      dentroDesde.current = null;
    }
  }, [modo]);
  const escolher = (m: Modo) => {
    if (m !== modo) registrarUsoCasa('mapa_modo', m);
    setModo(m);
    if (m !== 'dentro') { try { localStorage.setItem(CHAVE_MODO, m); } catch { /* modo restrito */ } }
  };
  void modoGuardado;
  const em3D = modo === '3d';
  // No 3D e na planta, tocar na sala abre a escolha (sem WebGL, entra direto).
  const tocarSala = (id: string) => {
    const s = props.salas.find((x) => x.id === id);
    if (!s || !podeDentro) { props.onEntrar(id); return; }
    setEscolhendo(s);
  };
  const propsDoMapa = { ...props, onEntrar: tocarSala };
  const planta = <PlantaDaCasa {...propsDoMapa} />;
  const opcoes: { m: Modo; rotulo: string }[] = [
    ...(pode3D ? [{ m: '3d' as const, rotulo: '🏠 3D' }] : []),
    { m: 'planta', rotulo: '🗺️ Planta' },
    ...(podeDentro ? [{ m: 'dentro' as const, rotulo: '🎮 Por dentro' }] : []),
  ];
  return (
    <div>
      {opcoes.length > 1 && (
        <div className="mb-2 flex justify-end gap-1" role="group" aria-label="Como ver A Casa">
          {opcoes.map((o) => (
            <button key={o.m} type="button" aria-pressed={modo === o.m} onClick={() => escolher(o.m)}
              className={cn('rounded-full border px-3 py-1 text-[11px]', modo === o.m ? 'border-fuchsia-400 bg-fuchsia-500/25 text-white' : 'border-white/20 text-white/70')}>
              {o.rotulo}
            </button>
          ))}
        </div>
      )}
      {modo === 'dentro' ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-950/80 p-3">
          <p className="mb-2 text-center text-xs font-semibold uppercase tracking-[0.2em] text-fuchsia-200">🎮 A Casa por dentro</p>
          <Suspense fallback={planta}><SalaoPorDentro key={salaDentro ?? ''} salaInicial={salaDentro} {...props} /></Suspense>
        </div>
      ) : em3D ? (
        <div className="rounded-3xl border border-white/10 bg-zinc-950/80 p-3">
          <p className="mb-2 text-center text-xs font-semibold uppercase tracking-[0.2em] text-fuchsia-200">🏠 A Casa · toque para entrar</p>
          <Suspense fallback={planta}><MapaDaCasa3D {...propsDoMapa} /></Suspense>
        </div>
      ) : planta}
      {escolhendo && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]" onClick={(e) => { if (e.target === e.currentTarget) setEscolhendo(null); }}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-[#26101a] p-4 text-white" role="dialog" aria-modal="true" aria-label={`${escolhendo.nome}: entrar ou ver por dentro`}>
            <p className="text-center font-bold">{escolhendo.emoji} {escolhendo.nome}</p>
            <p className="text-center text-xs text-white/60">{escolhendo.total} lá dentro{escolhendo.espiando > 0 ? ` · ${escolhendo.espiando} espiando` : ''}</p>
            {!!escolhendo.aoVivo && <p className="text-center text-sm font-bold text-red-300">🎥 {escolhendo.aoVivo === 1 ? '1 se exibindo ao vivo agora' : `${escolhendo.aoVivo} se exibindo ao vivo agora`}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { const id = escolhendo.id; registrarUsoCasa('sala_escolha', 'chat'); setEscolhendo(null); props.onEntrar(id); }} className="rounded-xl bg-gradient-to-r from-rose-600 to-fuchsia-600 py-3 text-sm font-bold">
                💬 {escolhendo.lotadaParaMim ? 'Entrar na fila' : 'Entrar no chat'}
              </button>
              <button type="button" onClick={() => { registrarUsoCasa('sala_escolha', 'dentro'); setSalaDentro(escolhendo.id); setEscolhendo(null); setModo('dentro'); }} className="rounded-xl border border-white/20 py-3 text-sm font-bold">
                🎮 Ver por dentro
              </button>
            </div>
            <button type="button" onClick={() => { registrarUsoCasa('sala_escolha', 'cancelou'); setEscolhendo(null); }} className="w-full py-1 text-sm text-white/60">Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlantaDaCasa({ salas, onEntrar, onEspiar }: PropsDoMapa) {
  const maior = Math.max(1, ...salas.map((s) => s.total + (s.cabines ?? []).reduce((n, c) => n + c.pessoas, 0)));
  return (
    <div className="rounded-3xl border border-white/10 bg-zinc-950/80 p-3">
      <style>{`
        @keyframes nsAndar { 0%,100% { transform: translate(0,0); } 25% { transform: translate(6px,-4px); } 50% { transform: translate(-4px,3px); } 75% { transform: translate(3px,5px); } }
        @keyframes nsPulso { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
      `}</style>
      <p className="mb-2 text-center text-xs font-semibold uppercase tracking-[0.2em] text-fuchsia-200">🗺️ A Casa · toque para entrar</p>
      <div className="grid aspect-[1/1] w-full gap-2 sm:aspect-[4/3]" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: '1.1fr 1fr 0.8fr' }}>
        {salas.map((s) => {
          const tema = ORDEM[s.id] ?? ORDEM.salao;
          const naCabine = (s.cabines ?? []).reduce((n, c) => n + c.pessoas, 0);
          const calor = (s.total + naCabine) / maior; // 0..1
          const travada = s.bloqueadaParaMim || s.trancada;
          const pessoas = (s.pessoas ?? []).slice(0, 18);
          return (
            <div
              key={s.id}
              role="button"
              tabIndex={0}
              onClick={() => { if (!travada) onEntrar(s.id); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !travada) onEntrar(s.id); }}
              className={cn('relative isolate cursor-pointer overflow-hidden rounded-2xl border-2 bg-gradient-to-br transition active:scale-[0.98]', tema.fundo, tema.borda, travada && 'cursor-not-allowed opacity-50')}
              style={{
                gridArea: tema.area,
                boxShadow: calor > 0 ? `0 0 ${10 + calor * 30}px ${tema.brilho}${0.25 + calor * 0.5})` : undefined,
                animation: calor > 0.6 ? 'nsPulso 2.4s ease-in-out infinite' : undefined,
              }}
            >
              {s.fundo && <CenaDaSala salaId={s.id} foto={s.fundo} />}
              <div className="absolute inset-x-2 top-1.5 z-10 text-[11px] font-bold leading-tight text-white drop-shadow">
                <span>{s.emoji} {s.nome}</span>
                <span className="ml-1 inline-block rounded-full bg-black/50 px-1.5 text-[10px] font-normal text-white/80">{s.total}{s.espiando > 0 ? ` · 👀${s.espiando}` : ''}</span>
                {!!s.aoVivo && <span className="ml-1 inline-block rounded-full bg-red-600 px-1.5 text-[10px] font-bold">🎥 {s.aoVivo}</span>}
              </div>
              {s.trancada && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/60 text-center text-[11px] font-bold text-white">
                  <span className="text-xl">🔒</span>
                  Abre com mais {s.faltamParaAbrir} na Casa
                </div>
              )}

              {/* Pessoas andando pela sala */}
              {pessoas.map((cat, i) => {
                const pos = posicao(s.id, i);
                return (
                  <span
                    key={i}
                    className="absolute text-sm leading-none"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%`, animation: `nsAndar ${6 + (i % 4)}s ease-in-out ${pos.atraso}s infinite` }}
                  >
                    {EMOJI[cat]}
                  </span>
                );
              })}
              {s.total === 0 && <p className="absolute inset-x-0 top-1/2 text-center text-[10px] text-white/40">vazia… seja o primeiro 😏</p>}

              {/* Cabines da sala */}
              {(s.cabines ?? []).length > 0 && (
                <div className="absolute inset-x-1.5 bottom-1.5 flex gap-1 overflow-x-auto [scrollbar-width:none]">
                  {(s.cabines ?? []).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!c.aberta}
                      onClick={(e) => { e.stopPropagation(); if (c.aberta) onEspiar(s.id, c.id); }}
                      className={cn('flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px]',
                        c.aberta ? 'border-amber-300 bg-amber-500/25 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.6)]' : 'border-white/25 bg-black/50 text-white/50')}
                      title={c.aberta ? 'Porta aberta: toque para espiar' : 'Porta fechada'}
                    >
                      {c.aoVivo ? '🎥' : c.aberta ? '🚪' : '🔒'}
                      {c.aberta ? c.tipos.map((t) => EMOJI[t]).join('') : `${c.pessoas}`}
                      {c.aberta && c.espiando > 0 && <span className="ml-0.5">👀{c.espiando}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[10px] text-white/50">Quanto mais brilha, mais gente. 🚪 = cabine de porta aberta (toque para espiar) · 🔒 = porta fechada</p>
    </div>
  );
}
