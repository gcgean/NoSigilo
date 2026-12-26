/**
 * Apelido pronto no cadastro (26/12/2026): em uma semana, 1.322 de 4.725 pessoas que abriram o
 * cadastro tocaram em continuar com o nome vazio, e 386 delas foram embora. A pessoa troca se quiser.
 */
const POR_PERFIL: Record<string, string[]> = {
  Homem: ['Curioso', 'Discreto', 'Ousado', 'Atrevido', 'Noturno', 'Secreto'],
  Mulher: ['Curiosa', 'Discreta', 'Ousada', 'Atrevida', 'Noturna', 'Secreta'],
  casal: ['CasalDiscreto', 'CasalCurioso', 'CasalOusado', 'CasalAtrevido', 'CasalNoturno', 'CasalSecreto'],
  // Sem gênero na palavra: quem é trans, travesti ou crossdresser escolhe o próprio nome.
  outros: ['LuaNova', 'Fantasia', 'Segredo', 'Madrugada', 'Misterio', 'Desejo'],
};

export function sugerirApelido(perfil: string, evitar = '', sorteio: () => number = Math.random): string {
  const lista = perfil.startsWith('Casal') ? POR_PERFIL.casal : POR_PERFIL[perfil] ?? POR_PERFIL.outros;
  const livres = lista.filter((p) => !evitar.startsWith(p));
  return `${livres[Math.floor(sorteio() * livres.length)]}${100 + Math.floor(sorteio() * 900)}`;
}
