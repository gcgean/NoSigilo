/** Quando a pergunta "Qual sua disponibilidade hoje?" aparece. No máximo uma vez por dia. */
export const CHAVE_PERGUNTA = 'nosigilo:avail-shown-date';
/** Janela de domingo "Como foi o seu fim de semana?": uma pergunta de cada vez. */
export const CHAVE_DOMINGO = 'nosigilo:weekend-modal-date';

/** De quinta a domingo, os planos estão abertos. */
export const diaDePlano = (agora: Date) => [0, 4, 5, 6].includes(agora.getDay());

/**
 * 'planos': quinta a domingo, onde os Planos já chegaram: pergunta só a quem ainda não marcou
 * (precisa olhar no servidor). 'sim': pergunta comum, para quem está sem resposta valendo.
 */
export function quandoPerguntar(x: {
  status: string | null | undefined; planosLiberados: boolean; caminho: string; agora: Date;
  perguntadoEm: string | null; domingoVistoEm: string | null;
}): 'nao' | 'sim' | 'planos' {
  const hoje = x.agora.toDateString();
  if (x.perguntadoEm === hoje || /^\/planos(\/|$)/.test(x.caminho)) return 'nao';
  const h = x.agora.getHours();
  if (x.agora.getDay() === 0 && h >= 7 && h < 23 && x.domingoVistoEm !== hoje) return 'nao';
  // O servidor já zera a resposta vencida: aqui ela ainda vale.
  if (x.status === 'online_only' || x.status === 'not_looking') return 'nao';
  if (x.planosLiberados && diaDePlano(x.agora)) return 'planos';
  return x.status ? 'nao' : 'sim';
}
