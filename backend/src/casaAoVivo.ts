/**
 * Cabine ao vivo (24/12/2026): os dois da cabine ligam a câmera um para o outro.
 *
 * O vídeo não passa pelo site nem é gravado: vai de um aparelho ao outro (WebRTC) e o
 * servidor só combina a ligação. Em produção ele passa sempre pelo retransmissor
 * da Cloudflare (TURN), porque na ligação direta cada um poderia descobrir o endereço de internet
 * (IP) do outro. Ela só repassa, cifrado, sem
 * conseguir ver. Sem retransmissor configurado, o ao vivo não abre em produção.
 */
/** Convite sem resposta vence (dá tempo de ler o aviso e conferir o enquadramento). */
export const VIVO_CONVITE_MS = 2 * 60_000;
/** Depois de uma recusa, a mesma pessoa espera antes de chamar de novo. */
export const VIVO_ESPERA_RECUSA_MS = 3 * 60_000;
/** Um ao vivo dura no máximo isto; depois é só chamar de novo. */
export const VIVO_MAX_MS = 2 * 3600_000;
/** Validade da senha temporária do retransmissor (um pouco mais que o máximo). */
const TURN_VALE_S = 2 * 3600 + 300;
/** Quantas senhas cada ao vivo pode pedir (os dois, com folga para tentar de novo). */
export const VIVO_MAX_SENHAS = 6;

/*
 * Trava de gasto (24/12/2026, pedido do dono: nada pago sem ele autorizar antes).
 * A Cloudflare dá 1.000 GB grátis por mês e cobra o que passar, sem parar sozinha.
 * Contamos cada hora como 2 GB (o real é no máximo ~0,95) e fechamos o ao vivo em 800,
 * somando sempre os últimos 31 dias, que cobre qualquer dia de virada da fatura.
 * NÃO aumentar o limite sem o dono autorizar.
 */
export const VIVO_GB_POR_HORA = 2;
export const VIVO_LIMITE_GB = 800;
export type UsoDoVivo = { dias: Record<string, number>; avisado: number };
const diaDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function lerUso(valor: unknown): UsoDoVivo {
  if (valor === undefined || valor === null || valor === '') return { dias: {}, avisado: 0 };
  // Registro estragado lança erro: quem chama fecha o ao vivo em vez de contar do zero.
  const v = JSON.parse(String(valor));
  if (!v || typeof v.dias !== 'object' || Object.values(v.dias).some((n) => typeof n !== 'number')) throw new Error('uso do ao vivo ilegível');
  return { dias: v.dias, avisado: Number(v.avisado) || 0 };
}
/** Soma os segundos de hoje e esquece o que tem mais de 31 dias. */
export function somarUso(uso: UsoDoVivo, segundos: number, agora = Date.now()): UsoDoVivo {
  const corte = diaDe(agora - 31 * 86_400_000);
  const dias = Object.fromEntries(Object.entries(uso.dias).filter(([d]) => d >= corte));
  dias[diaDe(agora)] = (dias[diaDe(agora)] ?? 0) + segundos;
  return { dias, avisado: uso.avisado };
}
export const gbDoUso = (uso: UsoDoVivo) => (Object.values(uso.dias).reduce((t, s) => t + s, 0) / 3600) * VIVO_GB_POR_HORA;
/** Marco (50, 80 ou 100% do limite) que o uso já alcançou. */
export const marcoDoUso = (gb: number) => [100, 80, 50].find((m) => gb >= (VIVO_LIMITE_GB * m) / 100) ?? 0;
const MAX_SINAL = 20_000;

export type Vivo = {
  id: string; fase: 'convite' | 'ligado'; de: string; para: string;
  /** Vencimento do convite. */
  ate: number; desde: number | null;
  /** Quem foi chamado aceitou só assistir, com a própria câmera desligada (25/12/2026). */
  soAssiste?: boolean;
  /** Os dois toparam: quem espia pela porta aberta vê as câmeras (casaPlateia.ts). */
  plateia?: boolean;
  /** Até quando o tempo já entrou na conta do gasto. */
  contadoEm?: number;
  /** Senhas temporárias entregues: canceladas quando o ao vivo acaba. */
  senhas?: string[]; pedidosDeSenha?: number;
};

export type ServidorDeVideo = { urls: string[]; username?: string; credential?: string };
export type ConfigDeVideo = { iceServers: ServidorDeVideo[]; soRetransmissor: boolean };

type Ambiente = Record<string, string | undefined>;

const chaveDaCloudflare = (env: Ambiente) => {
  const id = String(env.TURN_KEY_ID || '').trim();
  const segredo = String(env.TURN_KEY_TOKEN || '').trim();
  return id && segredo ? { id, segredo } : null;
};

/** false = não dá para abrir com segurança (produção sem retransmissor). */
export const temVideo = (env: Ambiente) => chaveDaCloudflare(env) !== null || env.NODE_ENV !== 'production';

/**
 * Pede à Cloudflare (Realtime TURN) uma senha que vence sozinha. A chave fica só no
 * servidor, e nada que identifique a pessoa vai no pedido. null = indisponível agora.
 */
export async function configDeVideo(env: Ambiente, buscar: typeof fetch = fetch): Promise<ConfigDeVideo | null> {
  const chave = chaveDaCloudflare(env);
  if (!chave) return temVideo(env) ? { iceServers: [], soRetransmissor: false } : null;
  const limite = new AbortController();
  const relogio = setTimeout(() => limite.abort(), 6000);
  try {
    const r = await buscar(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(chave.id)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave.segredo}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TURN_VALE_S }),
      signal: limite.signal,
    });
    if (!r.ok) { console.warn('[ao-vivo] retransmissor respondeu', r.status); return null; }
    const lista = ((await r.json()) as { iceServers?: any[] })?.iceServers;
    const iceServers = (Array.isArray(lista) ? lista : [])
      .map((s) => ({ urls: [s?.urls].flat().filter((u: unknown): u is string => typeof u === 'string' && /^turns?:/.test(u)), username: s?.username, credential: s?.credential }))
      .filter((s) => s.urls.length > 0 && typeof s.username === 'string' && typeof s.credential === 'string');
    if (iceServers.length === 0) { console.warn('[ao-vivo] retransmissor sem endereço na resposta'); return null; }
    return { iceServers, soRetransmissor: true };
  } catch (e) {
    console.warn('[ao-vivo] retransmissor fora do ar', (e as Error)?.message);
    return null;
  } finally { clearTimeout(relogio); }
}

/** Cancela uma senha temporária. Se falhar, ela vence sozinha. */
export async function cancelarSenha(env: Ambiente, usuario: string, buscar: typeof fetch = fetch): Promise<void> {
  const chave = chaveDaCloudflare(env);
  if (!chave) return;
  await buscar(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(chave.id)}/credentials/${encodeURIComponent(usuario)}/revoke`, {
    method: 'POST', headers: { Authorization: `Bearer ${chave.segredo}` },
  }).catch(() => {});
}

/** Quem enxerga o botão: desligado (padrão), só teste (admin) ou todos. */
export const lerModoDoVivo = (valor: unknown): 'desligado' | 'teste' | 'todos' =>
  (valor === 'todos' || valor === 'teste' ? valor : 'desligado');

export type Sinal = { tipo: 'oferta' | 'resposta'; sdp: string } | { tipo: 'caminho'; candidato: Record<string, unknown> | null };

/** Só repassa o que é mesmo do WebRTC, com tamanho limitado. */
export function limparSinal(corpo: unknown): Sinal | null {
  const c = (corpo ?? {}) as Record<string, unknown>;
  if ((c.tipo === 'oferta' || c.tipo === 'resposta') && typeof c.sdp === 'string' && c.sdp.startsWith('v=0') && c.sdp.length <= MAX_SINAL) {
    return { tipo: c.tipo, sdp: c.sdp };
  }
  if (c.tipo === 'caminho') {
    if (c.candidato === null) return { tipo: 'caminho', candidato: null };
    const k = c.candidato as Record<string, unknown> | undefined;
    if (!k || typeof k.candidate !== 'string' || k.candidate.length > 1000) return null;
    return {
      tipo: 'caminho',
      candidato: {
        candidate: k.candidate,
        sdpMid: typeof k.sdpMid === 'string' ? k.sdpMid.slice(0, 40) : null,
        sdpMLineIndex: typeof k.sdpMLineIndex === 'number' ? k.sdpMLineIndex : null,
      },
    };
  }
  return null;
}
