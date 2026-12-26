import { planosPodemEstarAbertos } from '@/utils/planos';

/** Quando a pergunta "Qual sua disponibilidade hoje?" aparece. No máximo uma vez por dia. */
export const CHAVE_PERGUNTA = 'nosigilo:avail-shown-date';
/** Janela de domingo "Como foi o seu fim de semana?": uma pergunta de cada vez. */
export const CHAVE_DOMINGO = 'nosigilo:weekend-modal-date';

/** Fim de semana em que a pessoa já viu a pergunta que leva aos Encontros. */
export const CHAVE_ENCONTROS = 'nosigilo:encontros-vistos-fds';
const sabadoDe = (d: Date) => { const s = new Date(d); s.setDate(s.getDate() + (d.getDay() === 0 ? -1 : 6 - d.getDay())); return s.toDateString(); };

/**
 * De sexta a domingo, cada pessoa vê os Encontros pelo menos uma vez: enquanto não viu, essa
 * pergunta passa na frente do convite d'A Casa e das outras janelas (pedido do dono, 25/12/2026).
 */
export function encontrosPendentes(status: string | null | undefined, agora = new Date()): boolean {
  if (![5, 6, 0].includes(agora.getDay()) || status === 'online_only' || status === 'not_looking' || !planosPodemEstarAbertos()) return false;
  try { return localStorage.getItem(CHAVE_ENCONTROS) !== sabadoDe(agora) || respostasPendentes(agora) === 'sim'; } catch { return false; }
}

/** Quem marcou e ainda não respondeu a quem combina: "fim de semana|quantos", pelo que o servidor disse por último. */
const CHAVE_RESPONDER = 'nosigilo:encontros-responder';
export function guardarRespostasPendentes(quantos: number, agora = new Date()) {
  try { localStorage.setItem(CHAVE_RESPONDER, `${sabadoDe(agora)}|${quantos}`); } catch { /* sem armazenamento */ }
}
/** 'nao_sei': este aparelho ainda não perguntou ao servidor neste fim de semana. Uma vez por dia. */
export function respostasPendentes(agora = new Date()): 'sim' | 'nao' | 'nao_sei' {
  try {
    if (![5, 6, 0].includes(agora.getDay()) || !planosPodemEstarAbertos() || localStorage.getItem(CHAVE_PERGUNTA) === agora.toDateString()) return 'nao';
    const [fds, n] = (localStorage.getItem(CHAVE_RESPONDER) ?? '').split('|');
    return fds !== sabadoDe(agora) ? 'nao_sei' : Number(n) > 0 ? 'sim' : 'nao';
  } catch { return 'nao'; }
}
export function marcarEncontrosVistos(agora = new Date()) {
  if (![5, 6, 0].includes(agora.getDay())) return; // na quinta ainda não conta
  try { localStorage.setItem(CHAVE_ENCONTROS, sabadoDe(agora)); } catch { /* sem armazenamento */ }
}

/** De quinta a domingo, os planos estão abertos. */
export const diaDePlano = (agora: Date) => [0, 4, 5, 6].includes(agora.getDay());

/**
 * 'planos': quinta a domingo, onde os Planos já chegaram: pergunta só a quem ainda não marcou
 * (precisa olhar no servidor). 'sim': pergunta comum, para quem está sem resposta valendo.
 */
export function quandoPerguntar(x: {
  status: string | null | undefined; planosLiberados: boolean; caminho: string; agora: Date;
  perguntadoEm: string | null; domingoVistoEm: string | null; encontrosPendentes?: boolean;
}): 'nao' | 'sim' | 'planos' {
  const hoje = x.agora.toDateString();
  if (x.perguntadoEm === hoje || /^\/planos(\/|$)/.test(x.caminho)) return 'nao';
  const h = x.agora.getHours();
  if (!x.encontrosPendentes && x.agora.getDay() === 0 && h >= 7 && h < 23 && x.domingoVistoEm !== hoje) return 'nao';
  // O servidor já zera a resposta vencida: aqui ela ainda vale.
  if (x.status === 'online_only' || x.status === 'not_looking') return 'nao';
  if (x.planosLiberados && diaDePlano(x.agora)) return 'planos';
  return x.status ? 'nao' : 'sim';
}
