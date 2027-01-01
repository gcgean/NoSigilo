/**
 * O que a Lola escreve no chat de suporte para quem deu nota baixa e explicou.
 * Um assunto só por mensagem: o mais urgente entre os motivos marcados.
 * Regra da casa: nunca contar a homem ou casal que mulher entra de graça.
 */
const ORDEM = ['erro', 'dificil', 'preco', 'perfis_falsos', 'sem_resposta', 'poucos_perto', 'muitos_homens', 'outro'];

const TEXTOS: Record<string, string> = {
  erro: 'O que aconteceu? Se puder, mande um print por aqui que a equipe olha.',
  dificil: 'Em qual parte você travou? Conte por aqui que eu ajudo.',
  preco: 'Dá para ganhar dias grátis convidando amigos: são 10 dias por convite validado, nos 3 primeiros.',
  perfis_falsos: 'No chat, use "Pedir foto agora" para confirmar que a pessoa é real. Se desconfiar, toque em Denunciar no perfil, que a equipe analisa.',
  sem_resposta: 'O que mais ajuda é ter boas fotos, o selo de verificado e uma primeira mensagem que comente algo do perfil da pessoa.',
  poucos_perto: 'Ainda temos pouca gente em algumas regiões e estamos trabalhando para crescer. Enquanto isso, vale aumentar a distância no Feed e marcar seus dias livres em Encontros.',
  muitos_homens: 'Estamos trabalhando para trazer mais casais e mulheres. Na Busca, você pode filtrar pelo tipo de perfil que procura.',
  outro: 'O que aconteceu? Pode contar por aqui ou mandar um print.',
};
const PRECO_MULHER = 'Você não precisa pagar: para mulher com o perfil verificado, o NoSigilo é grátis para sempre. É só enviar uma foto em Perfil, sem precisar mostrar o rosto.';

export function textoParaNotaBaixa({ motivos, comentou, genero }: { motivos: string[]; comentou: boolean; genero: string | null }): string {
  const motivo = ORDEM.find((m) => motivos.includes(m));
  const corpo = motivo === 'preco' && genero === 'Mulher' ? PRECO_MULHER : motivo ? TEXTOS[motivo] : '';
  const perguntou = motivo === 'erro' || motivo === 'dificil' || motivo === 'outro';
  const fim = comentou
    ? 'A equipe vai ler o que você escreveu.'
    : perguntou ? '' : 'Se quiser contar mais, é só responder aqui.';
  // Quem já escreveu não precisa ouvir "o que aconteceu?" de novo.
  const meio = comentou && perguntou ? 'Se tiver um print, pode mandar por aqui.' : corpo;
  return ['Oi! Aqui é a Lola, do NoSigilo. Obrigada por avaliar.', meio, fim].filter(Boolean).join(' ');
}
