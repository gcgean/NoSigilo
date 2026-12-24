/**
 * "Esquentar" no chat (23/12/2026): Verdade ou Desafio a dois e vontades marcadas em
 * segredo (as mesmas d'A Casa). Só aparece quando os dois já conversam, um cartão por
 * vez, e quem recebe "Agora não" fica 7 dias sem poder chamar de novo.
 */
import { VONTADES, combinacoes } from './casaVontades.js';

export type Pergunta = { id: string; texto: string };
const lista = (prefixo: string, textos: string[]): Pergunta[] => textos.map((texto, i) => ({ id: `${prefixo}${i + 1}`, texto }));

export const VERDADES_A_DOIS = lista('v', [
  'O que te deixa com tesão em menos de 10 segundos?',
  'Qual fantasia você ainda não realizou?',
  'Onde foi o lugar mais ousado em que você já transou?',
  'Você prefere olhar ou ser olhado(a)?',
  'Qual parte do corpo você mais gosta que provoquem?',
  'O que passou pela sua cabeça quando viu meu perfil?',
  'Preliminar longa ou direto ao ponto?',
  'O que te faz perder o controle na cama?',
  'Onde você gosta de ser beijado(a) que ninguém imagina?',
  'Qual foi o elogio mais safado que você já recebeu?',
  'De 0 a 10, quanto você está com tesão agora?',
  'O que te excita mais: o proibido, o perigo ou o público?',
  'Mandar ou obedecer?',
  'O que você faria primeiro se a gente estivesse a sós agora?',
  'Qual roupa ou lingerie te deixa irresistível?',
]);

export const DESAFIOS_A_DOIS = lista('d', [
  'Descreva em uma frase o que você está vestindo agora 😏',
  'Me mande a sua cantada mais safada.',
  'Descreva o nosso primeiro beijo em 3 palavras.',
  'Conte um segredo picante que você nunca contou aqui.',
  'Escreva o roteiro do nosso encontro perfeito em 2 linhas.',
  'Mande só emojis que resumem o que você quer hoje 🔥',
  'Diga onde você quer a minha boca primeiro.',
  'Comece um conto safado sobre nós dois. Eu continuo.',
  'Conte a sua transa mais louca, sem dizer nomes.',
  'Escreva o que você faria se estivesse de olhos vendados comigo.',
  'Grave um áudio curtinho dizendo o que você quer comigo.',
  'Diga uma coisa que você toparia hoje e uma que só com muita confiança.',
]);

export const acharPergunta = (tipo: 'verdade' | 'desafio', id: unknown) =>
  (tipo === 'verdade' ? VERDADES_A_DOIS : DESAFIOS_A_DOIS).find((p) => p.id === String(id)) ?? null;

/** Mensagens de cada lado antes de a opção aparecer. */
export const MINIMO_DE_CADA_LADO = 2;
export const DIAS_SEM_INSISTIR = 7;

/**
 * Chave em system_settings 'chat_esquentar': 'todos', 'metade' (padrão, para comparar) ou
 * 'desligado'. Quarto caractere do fim: os outros testes usam o 1º, o 2º e o 3º.
 */
export function podeChamar(chave: unknown, userId: string): boolean {
  const modo = String(chave || 'metade');
  if (modo === 'todos') return true;
  if (modo !== 'metade') return false;
  return parseInt(userId.slice(-4, -3), 16) % 2 === 0;
}

export type Combinou = Record<string, { emoji: string; sobre: string; rotulo: string }>;

/** Só o que os dois querem, com o texto de cada um. O que não combinou não sai daqui. */
export function resultadoDasVontades(a: { id: string; vontades: string[] }, b: { id: string; vontades: string[] }): Combinou[] {
  const texto = (id: string) => {
    const v = VONTADES.find((x) => x.id === id)!;
    return { emoji: v.emoji, sobre: v.sobre, rotulo: v.rotulo };
  };
  return combinacoes(a.vontades, b.vontades).map(([x, y]) => ({ [a.id]: texto(x), [b.id]: texto(y) }));
}

/** O que vai para a tela. As vontades marcadas ficam só no servidor. */
export function esquentarParaTela(tipo: unknown, json: unknown): { tipo: string; combinou?: Combinou[] } | null {
  if (!tipo) return null;
  if (String(tipo) !== 'resultado') return { tipo: String(tipo) };
  let combinou: Combinou[] = [];
  try { combinou = JSON.parse(String(json || '[]')); } catch { combinou = []; }
  return { tipo: 'resultado', combinou };
}
