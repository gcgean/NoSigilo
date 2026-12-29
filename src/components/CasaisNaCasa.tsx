import { useEffect, useRef, useState, type ReactNode } from 'react';
import apiClient from '@/utils/apiClient';
import { registrarUsoCasa } from '@/utils/usoDaCasa';

export type PessoaParaCasal = {
  id: string; nome: string; avatar: string | null; cat: 'casal' | 'mulher';
  cidade: string | null; combina: string | null;
  /** Vazio quando está na mesma sala que eu. */
  sala: string | null;
  /** Já tem convite meu esperando resposta. */
  chamado?: boolean;
};

const CHAVE = 'casa:casais-fechado';
const ATUALIZA_MS = 60_000;
/** O servidor aceita um convite de cabine a cada 45 s. */
const ESPERA_MS = 45_000;

/** Fechou: some por 12 h (a noite toda), sem voltar quando troca de sala. */
const fechadoHoje = () => {
  try { return Date.now() - Number(localStorage.getItem(CHAVE) || 0) < 12 * 3600_000; } catch { return false; }
};

/**
 * "Combinam com vocês" (26/12/2026): só para casais. Casais e mulheres que estão
 * n'A Casa agora e procuram um perfil como o deles, com um botão que chama para a cabine.
 * Desde 27/12/2026 nasce como uma linha fina e só abre no toque: em 26/12, 67 pessoas
 * fecharam o cartão grande e umas 19 chamaram alguém.
 */
export default function CasaisNaCasa({ sala, vontades = '', escondido = false, avatar, onChamar, onVerPerfil }: {
  sala: string;
  /** O que o casal marcou que quer hoje: mudou, a lista é refeita na hora. */
  vontades?: string;
  /** Some sem perder os convites já feitos (escrevendo, vendo ao vivo…). */
  escondido?: boolean;
  avatar: (p: PessoaParaCasal, mini?: boolean) => ReactNode;
  /** true = o convite saiu. */
  onChamar: (p: PessoaParaCasal) => Promise<boolean>;
  onVerPerfil: (id: string) => void;
}) {
  const [pessoas, setPessoas] = useState<PessoaParaCasal[]>([]);
  const [chamados, setChamados] = useState<string[]>([]);
  const [fechado, setFechado] = useState(fechadoHoje);
  const [aberto, setAberto] = useState(false);
  const [esperando, setEsperando] = useState(false);
  const espera = useRef<number>();
  const medido = useRef(false);

  useEffect(() => {
    if (fechado) return undefined;
    let vivo = true;
    let primeira = true;
    const buscar = async () => {
      try {
        const { data } = await apiClient.get(`/casa/${sala}/para-casais`);
        const novas: PessoaParaCasal[] = data?.pessoas ?? [];
        if (!vivo) return;
        if (primeira) { primeira = false; setPessoas(novas); return; }
        // Quem já está na tela fica no lugar: a lista não muda de ordem debaixo do dedo.
        setPessoas((antes) => {
          const porId = new Map(novas.map((p) => [p.id, p]));
          const ficam = antes.filter((p) => porId.has(p.id)).map((p) => porId.get(p.id)!);
          return [...ficam, ...novas.filter((p) => !antes.some((x) => x.id === p.id))];
        });
      } catch { /* sem a lista a sala segue normal */ }
    };
    void buscar();
    const t = window.setInterval(() => { if (!document.hidden) void buscar(); }, ATUALIZA_MS);
    return () => { vivo = false; window.clearInterval(t); };
  }, [sala, vontades, fechado]);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  const visivel = !fechado && !escondido && pessoas.length > 0;
  useEffect(() => {
    if (visivel && !medido.current) { medido.current = true; registrarUsoCasa('casais_viu', pessoas.length); }
  }, [visivel, pessoas.length]);
  if (!visivel) return null;

  const chamar = async (p: PessoaParaCasal) => {
    setEsperando(true);
    const foi = await onChamar(p);
    if (!foi) { setEsperando(false); return; }
    registrarUsoCasa('casais_chamou', p.sala ? 'outra_sala' : 'mesma_sala');
    setChamados((l) => [...l, p.id]);
    espera.current = window.setTimeout(() => setEsperando(false), ESPERA_MS);
  };
  const fechar = () => {
    try { localStorage.setItem(CHAVE, String(Date.now())); } catch { /* modo restrito */ }
    registrarUsoCasa('casais_fechou');
    setFechado(true);
  };

  return (
    <section className={`shrink-0 border-t border-white/10 bg-zinc-900 ${aberto ? 'pb-2.5' : ''}`} aria-label="Combinam com vocês" data-testid="casais-na-casa">
      <div className="flex items-center">
        <button type="button" aria-expanded={aberto} onClick={() => { if (!aberto) registrarUsoCasa('casais_abriu', pessoas.length); setAberto(!aberto); }}
          className="flex h-11 min-w-0 flex-1 items-center gap-2.5 pl-3 text-left text-sm">
          {!aberto && <span className="flex shrink-0 -space-x-2" aria-hidden="true">{pessoas.slice(0, 3).map((p) => <span key={p.id}>{avatar(p, true)}</span>)}</span>}
          <span className="min-w-0 flex-1 truncate font-semibold">{aberto ? 'Combinam com vocês' : pessoas.length === 1 ? '1 perfil combina com vocês' : `${pessoas.length} perfis combinam com vocês`}</span>
          <span className="shrink-0 text-xs font-semibold text-rose-300">{aberto ? 'Recolher' : 'Ver'}</span>
        </button>
        <button type="button" onClick={fechar} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center text-white/60">✕</button>
      </div>
      {aberto && <ul className="flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
        {pessoas.map((p) => {
          const chamado = p.chamado || chamados.includes(p.id);
          return (
            <li key={p.id} className="flex w-[14.5rem] shrink-0 items-center gap-3 rounded-xl bg-white/5 p-2.5">
              <button type="button" onClick={() => onVerPerfil(p.id)} aria-label={`Ver perfil de ${p.nome}`} className="shrink-0">{avatar(p)}</button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight">{p.nome}</p>
                <p className="truncate text-xs text-white/65">{p.combina ? 'Vontades combinam' : p.cidade ?? (p.sala ? `No ${p.sala}` : 'Nesta sala')}</p>
                <button type="button" disabled={chamado || esperando} onClick={() => void chamar(p)}
                  className={chamado
                    ? 'mt-1.5 h-10 w-full rounded-lg border border-white/20 text-xs font-semibold text-white/70'
                    : 'mt-1.5 h-10 w-full rounded-lg bg-rose-600 text-xs font-semibold text-white active:bg-rose-700 disabled:opacity-40'}>
                  {chamado ? 'Convite enviado' : 'Chamar pra cabine'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
