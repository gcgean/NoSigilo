/**
 * Destaque da Semana d'A Casa (22/12/2026, ideia do dono): vota-se no homem, na mulher
 * e no casal da noite; sexta e sábado somam. Ganha quem tiver mais votos (mínimo 3),
 * com empate todos levam. Prêmio: coroa no perfil por 7 dias e tokens.
 */
export type CategoriaDestaque = 'casal' | 'mulher' | 'homem';
export const CATEGORIAS_DESTAQUE: CategoriaDestaque[] = ['casal', 'mulher', 'homem'];
export const DESTAQUE_MIN_VOTOS = 3;
export const DESTAQUE_TOKENS = 50;
export const DESTAQUE_DIAS = 7;
/** Para votar precisa ter ficado um pouco na Casa (corta conta criada só para votar). */
export const DESTAQUE_MIN_MINUTOS = 10;

const dia = (data: string, mais: number) => new Date(Date.parse(`${data}T12:00:00Z`) + mais * 86_400_000).toISOString().slice(0, 10);

/** A semana é o sábado do fim de semana: a sexta conta para o sábado seguinte. */
export const semanaDaNoite = (chave: string, tema: 'sexta' | 'sabado') => (tema === 'sexta' ? dia(chave, 1) : chave);

/** A votação da semana fecha quando a noite de sábado acaba (domingo 2h em Brasília). */
export const semanaFechouEm = (semana: string) => Date.parse(`${dia(semana, 1)}T02:00:00-03:00`);

/** Quem ganhou em cada categoria (mais votos; empate leva todos; menos de 3 votos não leva). */
export function apurar(votos: { categoria: string; candidato_id: string; n: number | string }[]) {
  const vencedores: { categoria: CategoriaDestaque; userId: string; votos: number }[] = [];
  for (const categoria of CATEGORIAS_DESTAQUE) {
    const daCategoria = votos.filter((v) => v.categoria === categoria);
    const maior = Math.max(0, ...daCategoria.map((v) => Number(v.n)));
    if (maior < DESTAQUE_MIN_VOTOS) continue;
    for (const v of daCategoria) if (Number(v.n) === maior) vencedores.push({ categoria, userId: String(v.candidato_id), votos: maior });
  }
  return vencedores;
}

export const NOME_DO_DESTAQUE: Record<CategoriaDestaque, string> = { casal: 'Casal da Semana', mulher: 'Mulher da Semana', homem: 'Homem da Semana' };
