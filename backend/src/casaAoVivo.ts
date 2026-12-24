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
/** Validade da senha temporária do retransmissor: cobre a noite inteira. */
const TURN_VALE_S = 5 * 3600;
const MAX_SINAL = 20_000;

export type Vivo = {
  id: string; fase: 'convite' | 'ligado'; de: string; para: string;
  /** Vencimento do convite. */
  ate: number; desde: number | null;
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
