/**
 * "Combinam com vocês" (26/12/2026): em 25/12 metade dos casais saiu d'A Casa em
 * menos de 7,5 min e só 51 de 90 falaram. Ao entrar, o casal vê os casais e as
 * mulheres que estão na Casa agora, em qualquer sala, e chama para a cabine com um toque.
 */
export const MAX_PARA_CASAIS = 8;

export type CandidatoParaCasal = { combina: boolean; mesmaCidade: boolean; mesmoEstado: boolean; mulher: boolean; ultimaMsg: number };

const peso = (c: CandidatoParaCasal) => (c.combina ? 8 : 0) + (c.mesmaCidade ? 4 : 0) + (c.mesmoEstado ? 2 : 0) + (c.mulher ? 1 : 0);

/** Primeiro quem quer a mesma coisa, depois quem está perto; no empate, quem falou há pouco. */
export function ordenarParaCasais<T extends CandidatoParaCasal>(lista: T[]): T[] {
  return [...lista].sort((a, b) => peso(b) - peso(a) || b.ultimaMsg - a.ultimaMsg);
}
