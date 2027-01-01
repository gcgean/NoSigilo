/** Posição da primeira publicação de fora do raio (distância desconhecida conta como fora); -1 = todas dentro. */
export function primeiroForaDoRaio(posts: Array<{ distanceKm?: number | null }>, raioKm: number): number {
  return posts.findIndex((p) => typeof p.distanceKm !== 'number' || p.distanceKm > raioKm);
}
