import { fusoDe, instante, relogio } from './planosFds.js';

// O dia dos pontos vira à meia-noite de Brasília (Lisboa para perfil de
// Portugal). Antes virava à meia-noite UTC, 21h daqui: às 21h a tela dizia que
// faltava a primeira interação do dia, e quem interagia só depois das 21h
// perdia os 5 pontos do dia seguinte (29/12/2026).
// Só as ações que a tela de Tokens lista. As d'A Casa ficam no UTC de propósito:
// a noite vai das 22h às 2h, e virar à meia-noite daria o limite em dobro.
const NO_DIA_LOCAL = new Set(['checkin', 'like', 'comment', 'photo', 'story', 'post']);

/** O dia de hoje (AAAA-MM-DD) no fuso do perfil e o instante em que começou. */
export function diaDosPontos(uf: unknown, agora = Date.now()): { dia: string; desde: string } {
  const fuso = fusoDe(uf);
  const dia = relogio(new Date(agora), fuso).data;
  return { dia, desde: new Date(instante(dia, '00:00', fuso)).toISOString() };
}

/** De quando em diante conta o limite diário desta ação. */
export const inicioDoLimite = (acao: string, uf: unknown, agora = Date.now()) =>
  NO_DIA_LOCAL.has(acao) ? diaDosPontos(uf, agora).desde : new Date(agora).toISOString().slice(0, 10);
