/**
 * "O que te dá tesão hoje?" (22/12/2026): cada pessoa marca até 3 vontades e a Casa
 * mostra quem tem a vontade que completa a dela (quem gosta de exibir a esposa com quem
 * gosta de olhar, por exemplo). A escolha é particular: só aparece para quem combina.
 */
export const MAX_VONTADES = 3;

type Vontade = {
  id: string; emoji: string;
  /** Como a própria pessoa escolhe. */
  rotulo: string;
  /** Como aparece para quem combina com ela. */
  sobre: string;
  para: (genero: string) => boolean;
};

const g = (genero: string) => genero.trim().toLowerCase();
const casalComEla = (x: string) => g(x) === 'casal (ele/ela)';
const casal = (x: string) => g(x).startsWith('casal');
const mulher = (x: string) => g(x) === 'mulher' || g(x).startsWith('mulher ');
const homem = (x: string) => g(x) === 'homem' || g(x).startsWith('homem ');
const outros = (x: string) => !casal(x) && !mulher(x) && !homem(x);

export const VONTADES: Vontade[] = [
  { id: 'exibir_esposa', emoji: '🔥', rotulo: 'Exibir minha esposa pros outros', sobre: 'gosta de exibir a esposa', para: casalComEla },
  { id: 'ver_com_outro', emoji: '🦌', rotulo: 'Ver minha esposa com outro homem', sobre: 'gosta de ver a esposa com outro homem', para: casalComEla },
  { id: 'troca', emoji: '🔄', rotulo: 'Trocar de casal', sobre: 'quer troca de casal', para: casal },
  { id: 'mesmo_ambiente', emoji: '🛏️', rotulo: 'Sexo no mesmo ambiente, cada um com o seu', sobre: 'curte sexo no mesmo ambiente, cada um com o seu', para: casal },
  { id: 'ela_com_mulher', emoji: '💋', rotulo: 'Ela com outra mulher', sobre: 'ela curte outra mulher', para: casalComEla },
  { id: 'mulher_com_casal', emoji: '🦄', rotulo: 'Uma mulher com a gente', sobre: 'quer uma mulher junto com o casal', para: (x) => casalComEla(x) || g(x) === 'casal (ela/ela)' },
  { id: 'comer_esposa', emoji: '😈', rotulo: 'Comer a esposa na frente do marido', sobre: 'quer a esposa na frente do marido', para: homem },
  { id: 'quer_mulher', emoji: '👩', rotulo: 'Uma mulher só pra mim', sobre: 'quer uma mulher', para: (x) => homem(x) || outros(x) },
  { id: 'mulher_quer_mulher', emoji: '💋', rotulo: 'Interagir com outra mulher', sobre: 'curte outra mulher', para: mulher },
  { id: 'quer_casal', emoji: '💑', rotulo: 'Interagir com um casal', sobre: 'quer um casal', para: mulher },
  { id: 'quer_homem', emoji: '👨', rotulo: 'Um homem pra mim', sobre: 'quer um homem', para: (x) => mulher(x) || outros(x) },
  { id: 'se_exibir', emoji: '💃', rotulo: 'Me exibir pra quem gosta de olhar', sobre: 'gosta de se exibir', para: (x) => !casalComEla(x) },
  { id: 'observar', emoji: '👀', rotulo: 'Só olhar os outros', sobre: 'gosta de olhar', para: () => true },
];

const PARES: [string, string][] = [
  ['exibir_esposa', 'observar'],
  ['se_exibir', 'observar'],
  ['mesmo_ambiente', 'observar'],
  ['mesmo_ambiente', 'mesmo_ambiente'],
  ['ver_com_outro', 'comer_esposa'],
  ['troca', 'troca'],
  ['ela_com_mulher', 'ela_com_mulher'],
  ['ela_com_mulher', 'mulher_quer_mulher'],
  ['ela_com_mulher', 'quer_casal'],
  ['mulher_com_casal', 'quer_casal'],
  ['mulher_quer_mulher', 'mulher_quer_mulher'],
  ['quer_mulher', 'quer_homem'],
];
const COMBINA = new Set(PARES.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));

export const vontadesPara = (genero: string) =>
  VONTADES.filter((v) => v.para(genero)).map(({ id, emoji, rotulo }) => ({ id, emoji, rotulo }));

/** Só o que existe para aquele perfil, sem repetir e no máximo 3. */
export function limparVontades(valor: unknown, genero: string): string[] {
  const pode = new Set(vontadesPara(genero).map((v) => v.id));
  return Array.isArray(valor) ? [...new Set(valor.map(String))].filter((id) => pode.has(id)).slice(0, MAX_VONTADES) : [];
}

/** Todos os pares que se completam: [o que A marcou, o que B marcou]. */
export const combinacoes = (deA: string[], deB: string[]): [string, string][] =>
  deA.flatMap((a) => deB.filter((b) => COMBINA.has(`${a}|${b}`)).map((b) => [a, b] as [string, string]));

/** O que a outra pessoa quer e completa o que eu quero (texto para mostrar), ou null. */
export function oQueCombina(minhas: string[], delas: string[]): string | null {
  for (const a of minhas) {
    const b = delas.find((x) => COMBINA.has(`${a}|${x}`));
    if (b) { const v = VONTADES.find((x) => x.id === b)!; return `${v.emoji} ${v.sobre}`; }
  }
  return null;
}
