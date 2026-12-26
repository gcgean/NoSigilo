/**
 * Ao vivo com plateia (25/12/2026): uma câmera, várias pessoas assistindo.
 *
 *  - na sala: "Me exibir ao vivo", até 6 ao mesmo tempo; cada um assiste a UM por vez (o
 *    consumo não cresce) e escolhe pelas miniaturas;
 *  - na cabine: quem espia vê a câmera dos dois, só se os dois toparem.
 *
 * Quem se exibe manda UMA cópia para a Cloudflare (Realtime SFU) e ela entrega a cada um
 * que assiste. Ninguém fala direto com o aparelho de ninguém: o endereço de internet (IP) de um
 * não chega ao outro. Nada é gravado. A chave fica só no servidor, que autoriza cada
 * pessoa e corta quem não pode mais ver (porta fechou, saiu da sala, bloqueio, denúncia).
 *
 * Gasto: a parte grátis (1.000 GB por mês) é a MESMA da câmera a dois, por isso o tempo de cada
 * pessoa assistindo entra na mesma trava (casaAoVivo.ts). NÃO aumentar sem o dono autorizar.
 */
import { VIVO_GB_POR_HORA } from './casaAoVivo.js';

/** Uma exibição na sala dura no máximo isto: dá vez aos outros e segura o consumo. */
export const EXIBIR_MAX_MS = 15 * 60_000;
/** Sem sinal do aparelho por este tempo, a exibição (ou quem assiste) sai sozinha. */
export const PULSO_EXPIRA_MS = 45_000;
export const MAX_ASSISTINDO_SALA = 60;
/** Exibições ao mesmo tempo em cada sala. */
export const MAX_EXIBINDO_SALA = 6;
/** Miniatura: uma foto pequena que o próprio aparelho manda a cada poucos segundos (não gasta Cloudflare). */
const MAX_MINIATURA = 40_000;
export const miniaturaValida = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_MINIATURA && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(v);
export const MAX_ASSISTINDO_CABINE = 10;
/**
 * Consumo contado por pessoa assistindo cada câmera. O vídeo é limitado a ~0,6 Mb/s
 * (~0,3 GB por hora com o som); contamos o dobro, para a trava fechar antes da conta.
 */
export const PLATEIA_GB_POR_HORA = 0.6;
/** Segundos de plateia convertidos para a unidade da trava (segundos de câmera a dois). */
export const segundosNaTrava = (segundos: number) => segundos * (PLATEIA_GB_POR_HORA / VIVO_GB_POR_HORA);

const MAX_SDP = 40_000;
const BASE = 'https://rtc.live.cloudflare.com/v1';

type Ambiente = Record<string, string | undefined>;
export type Faixa = { mid: string; tipo: 'video' | 'audio' };
export type QuemAssiste = { sessao: string | null; mids: string[]; ultimoPulso: number; contadoEm: number };
export type Transmissao = {
  id: string;
  salaId: string;
  /** null = na sala; senão, a câmera de um dos dois da cabine. */
  cabineId: string | null;
  donoId: string;
  sessao: string;
  faixas: Faixa[];
  /** Só aparece para os outros depois que a imagem conectou. */
  pronta: boolean;
  /** Só na memória, trocada a cada envio e apagada quando o ao vivo termina. */
  miniatura?: string;
  desde: number;
  ultimoPulso: number;
  plateia: Map<string, QuemAssiste>;
  /** Quem bloqueou ou foi bloqueado por quem se exibe: não vê nem fica sabendo. */
  bloqueados: Set<string>;
  denuncias: Set<string>;
  tentativas: Map<string, number>;
};

const chaveDaPlateia = (env: Ambiente) => {
  const id = String(env.SFU_APP_ID || '').trim();
  const segredo = String(env.SFU_APP_SECRET || '').trim();
  if (!id || !segredo) return null;
  // Endereço trocado só fora de produção (Cloudflare de mentira para testar no computador).
  const base = env.NODE_ENV !== 'production' && env.SFU_URL ? String(env.SFU_URL) : BASE;
  return { segredo, url: `${base}/apps/${encodeURIComponent(id)}` };
};
export const temPlateia = (env: Ambiente) => chaveDaPlateia(env) !== null;

export const sdpValido = (sdp: unknown): sdp is string => typeof sdp === 'string' && sdp.startsWith('v=0') && sdp.length <= MAX_SDP;

/** Uma câmera e, no máximo, um microfone. */
export function limparFaixas(v: unknown): Faixa[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) return null;
  const faixas = v.map((x) => ({ mid: String(x?.mid ?? ''), tipo: x?.tipo as Faixa['tipo'] }));
  if (faixas.some((f) => !/^[\w-]{1,16}$/.test(f.mid) || (f.tipo !== 'video' && f.tipo !== 'audio'))) return null;
  if (faixas.filter((f) => f.tipo === 'video').length !== 1 || new Set(faixas.map((f) => f.mid)).size !== faixas.length) return null;
  return faixas;
}

export function criarRetransmissor(env: Ambiente, buscar: typeof fetch = fetch) {
  const pedir = async (metodo: 'POST' | 'PUT', caminho: string, corpo?: unknown): Promise<any | null> => {
    const chave = chaveDaPlateia(env);
    if (!chave) return null;
    const limite = new AbortController();
    const relogio = setTimeout(() => limite.abort(), 8000);
    try {
      const r = await buscar(`${chave.url}${caminho}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${chave.segredo}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
        signal: limite.signal,
      });
      const dados = (await r.json().catch(() => null)) as any;
      // Resposta 200 ainda pode trazer erro no geral ou em uma das faixas.
      const erro = !r.ok ? r.status : dados?.errorCode ?? (dados?.tracks ?? []).find((t: any) => t?.errorCode)?.errorCode;
      if (erro) { console.warn('[plateia] Cloudflare respondeu', caminho.split('/').pop(), erro); return null; }
      return dados ?? {};
    } catch (e) {
      console.warn('[plateia] Cloudflare fora do ar', (e as Error)?.message);
      return null;
    } finally { clearTimeout(relogio); }
  };
  const novaSessao = async () => {
    const id = (await pedir('POST', '/sessions/new'))?.sessionId;
    return typeof id === 'string' && id ? id : null;
  };
  const da = (sessao: string) => `/sessions/${encodeURIComponent(sessao)}`;

  return {
    /** Câmera de quem se exibe entra na Cloudflare. Devolve a resposta para o aparelho. */
    async publicar(sdp: string, faixas: Faixa[]): Promise<{ sessao: string; sdp: string } | null> {
      const sessao = await novaSessao();
      if (!sessao) return null;
      const r = await pedir('POST', `${da(sessao)}/tracks/new`, {
        sessionDescription: { type: 'offer', sdp },
        tracks: faixas.map((f) => ({ location: 'local', mid: f.mid, trackName: f.tipo })),
      });
      const resposta = r?.sessionDescription;
      return resposta?.type === 'answer' && sdpValido(resposta.sdp) ? { sessao, sdp: resposta.sdp } : null;
    },
    /** Quem assiste recebe uma oferta da Cloudflare, já com as faixas de quem se exibe. */
    async assistir(t: Pick<Transmissao, 'sessao' | 'faixas'>): Promise<{ sessao: string; sdp: string; mids: string[] } | null> {
      const sessao = await novaSessao();
      if (!sessao) return null;
      const r = await pedir('POST', `${da(sessao)}/tracks/new`, {
        tracks: t.faixas.map((f) => ({ location: 'remote', sessionId: t.sessao, trackName: f.tipo })),
      });
      const oferta = r?.sessionDescription;
      if (oferta?.type !== 'offer' || !sdpValido(oferta.sdp)) return null;
      return { sessao, sdp: oferta.sdp, mids: (r.tracks ?? []).map((x: any) => String(x?.mid ?? '')).filter(Boolean) };
    },
    async responder(sessao: string, sdp: string): Promise<boolean> {
      return (await pedir('PUT', `${da(sessao)}/renegotiate`, { sessionDescription: { type: 'answer', sdp } })) !== null;
    },
    /** Para o vídeo na Cloudflare, sem depender do aparelho da pessoa obedecer. */
    async cortar(sessao: string | null, mids: string[]): Promise<void> {
      if (!sessao || mids.length === 0) return;
      await pedir('PUT', `${da(sessao)}/tracks/close`, { tracks: mids.map((mid) => ({ mid })), force: true });
    },
  };
}
