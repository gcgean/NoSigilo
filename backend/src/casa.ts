/**
 * "A Casa" — boate virtual de sexta (22h–1h) e sábado (22h–2h), horário de Brasília.
 *
 * Salas com chat ao vivo, quem está dentro, cabine privada (conversa a dois que
 * só abre com aceite) e uma anfitriã IA (Lola) que puxa brincadeiras quentes a
 * cada 7–11 minutos. Tudo fica em memória: é uma noite, não um histórico — se o
 * servidor reiniciar, as salas recomeçam vazias e cada um entra de novo sozinho
 * (o cliente reentra quando o ping volta "fora").
 *
 * Regras de entrada (decididas com o dono em 18/10/2026):
 * - Até 2 homens por casal ou mulher na sala, com no mínimo 4 vagas (27/12/2026); lotou,
 *   entra na fila e recebe aviso. A Sala dos Casais não aceita homem.
 * - Só fala, vota e chama pra cabine quem tem acesso Premium (ou teste/vitalício).
 *   Quem não assina entra espiando: lê tudo, não aparece na lista e não ocupa vaga.
 * - Verdade ou desafio e match às cegas só sorteiam quem marcou "Quero brincar".
 */
import { AVISO_COBRANCA, CALADO_POR_MS, MSG_CALADO, ehCobrancaDeNude, respostaDeAjuda } from './casaAjuda.js';
import { randomUUID } from 'node:crypto';
import { DEEPSEEK_URL, MODELO_TEXTO, SEM_PENSAR } from './modelosIa.js';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import type express from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import type { DbHandle } from './db.js';
import {
  BOAS_VINDAS, BRINCADEIRAS_DA_SALA, CHAMADAS_PARA_SALA, COMENTARIOS_RESULTADO, DESAFIOS, ENQUETES, EU_NUNCA, FUGIU, PERFIL_DA_SALA,
  PERGUNTAS_QUENTES, PROVOCACOES_CABINE, DADO_ACOES, DADO_PARTES, QUIZ, SUGESTOES_DE_DESAFIO, TEMAS_DE_FESTA, TEMAS_DUELO, TEMAS_DUELO_TOQUE, NO_PALCO, PALCO_ESCOLHER, TEMAS_FOTO, TEMAS_RELAMPAGO, VERDADES,
  temaAutomatico, type Item, type Nivel, type PacoteDaSala, type SalaTematica, type TemaDeFesta,
} from './casaBrincadeiras.js';

type Categoria = 'homem' | 'mulher' | 'casal' | 'outros';
import {
  cancelarSenha, configDeVideo, gbDoUso, lerModoDoVivo, lerUso, limparSinal, marcoDoUso, somarUso, temVideo,
  VIVO_CONVITE_MS, VIVO_ESPERA_RECUSA_MS, VIVO_LIMITE_GB, VIVO_MAX_MS, VIVO_MAX_SENHAS, type UsoDoVivo, type Vivo,
} from './casaAoVivo.js';
import { comentarioPublico, criarRetransmissor, limparFaixas, sdpValido, segundosNaTrava, temPlateia, type DonoDaLive, ESPACO_AVISOS_DE_VIVO_MS, ESPACO_INCENTIVO_MS, ESPERA_COMENTARIO_MS, EXIBIR_MAX_MS, INCENTIVO_MIN_FALAS, MAX_ASSISTINDO_CABINE, MAX_ASSISTINDO_SALA, MAX_AVISADOS, MAX_AVISOS_DE_VIVO, MAX_COMENTARIOS, MAX_CORACOES_POR_PESSOA, MAX_EXIBINDO_SALA, miniaturaValida, PULSO_EXPIRA_MS, reacaoValida, type ComentarioDaLive, type Transmissao } from './casaPlateia.js';
import { limparVontades, oQueCombina, vontadesPara } from './casaVontades.js';
import { MAX_PARA_CASAIS, ordenarParaCasais } from './casaParaCasais.js';
import { combinaComOQueProcura, lerLookingFor } from './novosNaRegiao.js';
import { apurar, CATEGORIAS_DESTAQUE, DESTAQUE_DIAS, DESTAQUE_MIN_MINUTOS, DESTAQUE_TOKENS, NOME_DO_DESTAQUE, semanaDaNoite, semanaFechouEm, type CategoriaDestaque } from './casaDestaque.js';

/** Pulseira da noite, como nas casas de swing de verdade. */
type Pulseira = 'verde' | 'amarela' | 'roxa' | 'vermelha';
const PULSEIRAS: Record<Pulseira, string> = {
  verde: '🟢 aberto(a) a tudo',
  amarela: '🟡 só soft (beijos e carícias)',
  roxa: '🟣 single é bem-vindo',
  vermelha: '🔴 só olhando hoje',
};
/** Bar da Casa: o drink custa tokens, que vão para quem recebe. */
const DRINKS: Record<string, { emoji: string; nome: string; tokens: number }> = {
  cerveja: { emoji: '🍺', nome: 'uma cerveja', tokens: 3 },
  caipirinha: { emoji: '🍹', nome: 'uma caipirinha', tokens: 5 },
  gin: { emoji: '🍸', nome: 'um gin tônica', tokens: 8 },
  champanhe: { emoji: '🍾', nome: 'um champanhe', tokens: 15 },
};
// Lola chamando alguém quieto pelo nome.
const PROVOCA_QUIETO: Record<'casal' | 'mulher' | 'homem' | 'outros', string[]> = {
  casal: [
    '{nome}, vocês estão quietos demais… qual a fantasia que vocês nunca contaram pra ninguém? 😈',
    '{nome}, conta pra sala: quem de vocês dois é o mais safado? 🔥',
    '{nome}, se pudessem escolher alguém dessa sala pra cabine, quem seria? 👀',
    '{nome}, qual foi a coisa mais ousada que vocês já fizeram juntos? A sala quer saber 😏',
    '{nome}, ela gosta de ser olhada ou ele gosta de olhar? Contem 💋',
  ],
  mulher: [
    '{nome}, tá só olhando ou vai provocar alguém hoje? 😈',
    '{nome}, conta pra gente: casal ou solteiro, qual te deixa mais curiosa? 👀',
    '{nome}, qual o seu ponto fraco? A sala promete usar com carinho 😏',
    '{nome}, se tivesse que escolher alguém da sala pra um drink agora, quem seria? 🍸',
  ],
  homem: [
    '{nome}, chegou calado… manda uma cantada pra sala, vamos ver se você é bom de papo 😏',
    '{nome}, qual o seu talento escondido? Os casais querem saber 😈',
    '{nome}, se um casal te chamasse pra cabine agora, o que você faria primeiro? 🔥',
    '{nome}, paga um drink pra alguém e mostra que veio pra brincar 🍸',
  ],
  outros: [
    '{nome}, tá muito quietinho(a)… conta o que te trouxe pra Casa hoje 😈',
    '{nome}, qual a sua fantasia favorita? A sala tá curiosa 👀',
  ],
};
// Lola comentando a mensagem que pegou fogo.
const COMENTA_QUENTE = [
  'Eita, a mensagem de {nome} pegou fogo 🔥 alguém vai responder à altura?',
  '{nome} incendiou a sala 😈 quem tem coragem de responder?',
  'Olha as reações na mensagem de {nome}… vocês estão animados, hein? 💦',
  '{nome} sabe provocar 🔥 quem vai ser o próximo a aquecer essa conversa?',
];
// Lola recebendo quem chegou, para puxar os outros a interagir.
const RECEBE_CASAL = [
  'Chegou casal novo na pista: {nome} 😈 quem vai ser o primeiro a pagar um drink pra eles?',
  '{nome} acabou de chegar 🔥 casal bonito assim não pode ficar sozinho, hein?',
  'Atenção, sala: {nome} chegou 💋 quem vai puxar assunto primeiro?',
];
const RECEBE_CUCKOLD = [
  '{nome} chegou no Quarto Cuckold 😈 ele adora ver a esposa sendo desejada… homens, capricha no elogio (com respeito)',
  'Olha quem veio se exibir: {nome} 🔥 aqui quem escolhe é ela, e o marido assiste de camarote',
  '{nome} entrou 👀 quem vai fazer essa esposa se sentir a mulher mais gostosa da Casa? Ela decide quem chega perto 💋',
];
// Lola respondendo quem respondeu a ela (sem IA disponível).
const RESPOSTAS_DA_LOLA = [
  'Gostei, {nome} 😏 continua assim que a noite é sua',
  '{nome}, você sabe provocar… agora quero ver coragem na próxima brincadeira 🔥',
  'Anotado, {nome} 😈 a sala inteira leu isso',
  'Hmm, {nome}… assim você me deixa curiosa 💋',
  'Isso, {nome}! É desse clima que A Casa gosta 🔥',
];
// Lola no Cuckold puxando casais para a Sala dos Casais (quando o Cuckold lota e a dos casais está morna).
const CHAMA_PRA_SALA_DOS_CASAIS = [
  'Casais, um recado 💑 a Sala dos Casais tá mais tranquila agora: só casal e mulher, perfeita pra trocar ideia com outro casal 😈',
  'Psiu, casais… aqui no Cuckold os homens tão animados, mas na Sala dos Casais tem casal querendo conversar com vocês 💋',
  'Quem é casal e quer conversar com outro casal: Sala dos Casais, agora 🔥 depois volta aqui pra se exibir 😏',
];
// Léo & Bia, o casal anfitrião (IA, sempre identificado como IA): puxa conversa quando a sala esfria.
const ANFITRIOES = { id: 'anfitrioes', nome: 'Léo & Bia', avatar: null, cat: 'casal' as const };
const ANFITRIOES_PUXAM = [
  '{nome}, a gente reparou em vocês… é a primeira vez na Casa? Conta pra gente 😏',
  'Sala tá tímida hoje, hein? Bora: quem aqui já fez troca e quem ainda tá só na vontade? 🔥',
  '{nome}, a Bia quer saber: vocês preferem olhar ou ser olhados? 👀',
  'O Léo apostou que {nome} é o mais safado da sala… alguém discorda? 😈',
  'Pergunta da casa: qual foi o lugar mais ousado que vocês já transaram? A gente começa: elevador 😳',
  '{nome}, paga um drink pra alguém daqui… a gente garante que esquenta 🍸',
];
const ANFITRIOES_RESPONDEM = [
  'Adoramos, {nome}! Agora passa a bola: pergunta alguma coisa pra alguém da sala 😏',
  'Ai, {nome}… a Bia ficou vermelha aqui 🔥 conta mais!',
  'Isso, {nome}! É desse clima que a gente gosta 😈',
];
const RECEBE_MULHER = [
  'Chegou {nome} 💋 a sala ficou mais bonita… quem vai ser educado e oferecer um drink?',
  '{nome} entrou na pista 🔥 meninos e casais, comportem-se… ou não 😈',
];
type SalaId = 'salao' | 'casais' | 'quarto' | 'cuckold' | 'glory';

type Presente = {
  id: string;
  /** Saiu da tela d'A Casa (abriu um perfil, o chat...): continua na sala até o ping expirar. */
  foraDaTela?: boolean;
  /** Passou de 75 s sem sinal: aparece apagadinho como "volta já" (já avisado à sala). */
  semSinal?: boolean;
  /** Id que os outros veem. Igual ao id real, menos no Glory Hole (anônimo). */
  idPublico: string;
  nomeReal: string;
  avatarReal: string | null;
  nome: string;
  avatar: string | null;
  genero: string;
  cat: Categoria;
  procura: string[];
  cidade: string | null;
  uf: string | null;
  podeFalar: boolean;
  querBrincar: boolean;
  ultimoPing: number;
  /** Quando entrou na sala (a Lola só provoca quem já está há uns minutos). */
  entrouEm: number;
  ultimaMsg: number;
  ultimaMidia: number;
  ultimoConvite: number;
  /** Cumpriu um desafio: pode mandar uma "revelação" (foto extra paga) até esta hora. */
  revelarAte: number;
  pulseira: Pulseira | null;
  /** "O que te dá tesão hoje?": só aparece para quem combina (casaVontades.ts). */
  vontades: string[];
  /** Solteiro que entrou na Suruba pela conversa: ocupa uma das vagas limitadas. */
  /** Olhares que esta pessoa deu: alvo -> quando (olhares cruzados viram sugestão de cabine). */
  olhares: Map<string, number>;
};

type Msg = {
  id: string;
  tipo: 'pessoa' | 'lola' | 'sistema' | 'midia' | 'acao' | 'anfitriao' | 'promotor';
  /** Efeito animado que toca na tela de quem está na sala/cabine (drink, brinde, ação da cabine). */
  efeito?: string;
  /** Quem deu e quem recebeu o drink/brinde (ids públicos): os dois veem o efeito grande,
   *  o resto da sala vê uma versão pequena no canto (27/11/2026). */
  efeitoDe?: string;
  efeitoPara?: string;
  /** Texto do efeito na tela de quem recebeu ("… pagou champanhe pra você!"). */
  efeitoTextoPara?: string;
  autor?: { id: string; nome: string; avatar: string | null; cat: Categoria; cidade?: string | null };
  texto: string;
  criadoEm: string;
  /** Foto ou vídeo de visualização única: o link só sai pelo /ver, uma vez por pessoa. */
  midia?: { tipo: 'foto' | 'video'; preco?: number; livre?: boolean };
  /** Mensagem respondida (citação curta). */
  resposta?: { id: string; nome: string; trecho: string };
  /** Observação que quem enviou a foto/vídeo escreveu junto. */
  legenda?: string;
  /** Recado da Lola que só chega em quem interessa (a sala não vê). */
  reservada?: boolean;
  /** Botões dentro da mensagem da Lola na cabine (13/11/2026): 'brincar' = ações
   *  leves, 'liberar' = topar esquentar, 'jogos' = dado e provocação. */
  convite?: 'brincar' | 'liberar' | 'jogos' | 'voltar';
  /** Reações: emoji → ids públicos de quem reagiu. */
  reacoes?: Record<string, string[]>;
  /** Anúncio de brincadeira da Lola: os botões de votar aparecem dentro da própria mensagem. */
  jogoId?: string;
  /** Respostas prontas: tocar manda o texto na sala (quebra-gelo de quem chegou calado). */
  opcoes?: string[];
  /** Quebra-gelo: pessoa ativa da sala para mandar um drink (um toque abre o cartão dela). */
  sugerir?: { id: string; nome: string };
};

// Reações da sala (as "safadas").
const REACOES_DA_CASA = ['🔥', '😈', '💦', '🍑', '🍆', '😍', '👀', '💋'];

/** Esposa no Palco: convite (um casal sobe) → votação (a sala escolhe) → show (ela cumpre ou passa). */
type JogoPalco = {
  id: string; tipo: 'palco'; fase: 'convite' | 'votacao' | 'show'; texto: string; fimEm: number;
  /** Convite: casais que gostam de exibir, chamados antes; `aberto` = qualquer casal já pode subir. */
  preferidos: Set<string>; aberto: boolean; abreEm: number;
  alvoId: string; alvoNome: string; opcoes: string[]; votos: Map<string, number>; escolhida: string;
};

type Jogo =
  | { id: string; tipo: 'enquete' | 'eu_nunca'; texto: string; opcoes: string[]; votos: Map<string, number>; fimEm: number }
  | { id: string; tipo: 'quiz'; texto: string; opcoes: string[]; correta: number; votos: Map<string, number>; fimEm: number }
  | { id: string; tipo: 'vd'; alvoId: string; alvoNome: string; fimEm: number }
  | { id: string; tipo: 'match'; aId: string; aNome: string; bId: string; bNome: string; respostas: Map<string, boolean>; fimEm: number }
  | { id: string; tipo: 'foto'; alvoId: string; alvoNome: string; tema: string; fimEm: number }
  | { id: string; tipo: 'duelo'; aId: string; aNome: string; bId: string; bNome: string; tema: string; fase: 'fotos' | 'votacao'; semFoto?: boolean; enviados: Set<string>; votos: Map<string, 'a' | 'b'>; fimEm: number }
  | JogoPalco
  | { id: string; tipo: 'relampago'; tema: string; quem: 'todos' | 'casal'; vencedor: { id: string; nome: string } | null; cumpriram: Set<string>; fimEm: number };

type Sala = {
  id: SalaId;
  nome: string;
  emoji: string;
  descricao: string;
  nivel: Nivel;
  semHomens: boolean;
  /** Quarto Cuckold: homens entram à vontade, sem cota nem fila. */
  homensLivres?: boolean;
  /** Glory Hole: ninguém vê nome nem foto de ninguém. */
  anonima: boolean;
  contadorAnonimo: number;
  presentes: Map<string, Presente>;
  espiando: Map<string, number>; // userId -> último ping
  mensagens: Msg[];
  jogo: Jogo | null;
  proximoJogoEm: number;
  /** Quando o palco pode abrir de novo (só no Cuckold); null = ainda não contou a noite. */
  proximoPalcoEm?: number | null;
  usados: Set<string>;
  iniciando: boolean;
  /** Fila de espera de homens quando a cota da sala está cheia. */
  fila: string[];
  /** Primeiro da fila chamado para a vaga: tem 3 minutos de prioridade. */
  convocado: { userId: string; ate: number } | null;
};

export type DependenciasDaCasa = {
  db: DbHandle;
  deepseekKey?: string;
  requireAuth: express.RequestHandler;
  getIo: () => SocketIOServer | undefined;
  temPremium: (userId: string) => Promise<boolean>;
  motivoContatoBloqueado: (de: string, para: string) => Promise<string | null>;
  premiar: (userId: string, acao: 'casa_entrada' | 'casa_casal_cedo' | 'casa_mulher_noite' | 'casa_quiz' | 'casa_desafio' | 'casa_duelo' | 'casa_relampago' | 'casa_convite_chegou', refId: string) => Promise<void>;
  /** Passa tokens de uma pessoa para outra (revelação paga). false = saldo insuficiente. */
  transferirTokens: (de: string, para: string, valor: number, refId: string) => Promise<boolean>;
  /** Tira tokens de alguém (desafio sugerido: fica guardado até cumprir). false = saldo insuficiente. */
  debitar: (userId: string, valor: number, motivo: string, refId: string) => Promise<boolean>;
  /** Devolve/entrega tokens (desafio cumprido, recusado ou vencido). */
  creditar: (userId: string, valor: number, motivo: string, refId: string) => Promise<void>;
  push: (userId: string, payload: { title: string; body: string; url: string; tag: string }) => Promise<unknown>;
  /** Aviso no sino do app (lista de notificações), para quem saiu da Casa e alguém interagiu. */
  notificar?: (userId: string, aviso: { title: string; description: string; url: string }) => Promise<unknown>;
  /** Pagamentos de assinatura (extrato do Hub) já ligados ao usuário. */
  assinaturasPagas: () => Promise<Array<{ userId: string; valorCents: number; pagoEm: string }>>;
  /** E-mail "A Casa abriu" para quem reservou (respeita quem desligou e-mail). */
  emailAbriu: (userId: string, tema: string) => Promise<void>;
  /** Alerta no Telegram do admin (categoria "A Casa"). */
  alertar: (texto: string) => Promise<unknown>;
  /** Pasta onde ficam os áudios da rádio da Casa (no volume de storage, fora do repositório). */
  pastaMusicas: string;
  /** Quem está com o site aberto agora (socket conectado). */
  onlineIds?: () => string[];
  /** Convite da Lola para uma sala animada: mensagem no chat da conta oficial e aviso no sino. */
  convidarParaSala?: (userId: string, convite: { salaId: string; salaNome: string }) => Promise<boolean>;
  /** Recado da Lola fora da Casa (chat da conta oficial + sino). O texto termina pedindo para
   *  vir; o link e o "Responda PARAR" são acrescentados. false se a pessoa bloqueou a conta oficial. */
  recadoDaLola?: (userId: string, recado: { texto: string; titulo: string; descricao: string; url: string }) => Promise<boolean>;
};

type Faixa = { id: string; arquivo: string; titulo: string; artista: string; fonte: string; duracao: number; tipo?: 'musica' | 'vinheta' | 'abertura' | 'fechamento'; abreNoite?: number };

/**
 * Foto de fundo de sala: regrava em JPEG de até 1600 px sem metadados (tira EXIF,
 * localização do celular etc.). Devolve false se o ffmpeg não conseguir ler.
 */
function normalizarFoto(origem: string, destino: string): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-y', '-i', origem, '-map_metadata', '-1', '-frames:v', '1',
      '-vf', "scale='min(1600,iw)':-2", '-q:v', '4', destino], { stdio: 'ignore' });
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0 && existsSync(destino)));
  });
}

/** Duração do áudio em segundos (ffprobe); 0 se não conseguir ler. */
function duracaoDoAudio(arquivo: string): Promise<number> {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', arquivo]);
    let saida = '';
    p.stdout.on('data', (d) => { saida += String(d); });
    p.on('error', () => resolve(0));
    p.on('close', () => resolve(Number.parseFloat(saida) || 0));
  });
}

const MAX_MENSAGENS = 300; // histórico em memória por sala/cabine (era 120)
const PRECO_REVELACAO = 5;
const PING_EXPIRA_MS = 75_000;
/** Sem sinal (celular bloqueado, outro app): fica na sala como "💤 volta já" por até
 *  5 min antes de sair de verdade (27/11/2026). Antes saía em 75 s e "chegava" de novo:
 *  em 21/11, 54 pessoas entraram de 6 a 91 vezes na mesma noite. */
const AUSENTE_EXPIRA_MS = 5 * 60_000;
/** Há quanto tempo sem sinal → fica normal, vira "volta já" ou sai da sala. */
export function situacaoSemSinal(semSinalHaMs: number): 'presente' | 'ausente' | 'sair' {
  if (semSinalHaMs > AUSENTE_EXPIRA_MS) return 'sair';
  if (semSinalHaMs > PING_EXPIRA_MS) return 'ausente';
  return 'presente';
}
const LINK_PROIBIDO = /https?:\/\/|www\.|\.com\b|\.net\b|wa\.me|t\.me/i;
// Sala "pegando fogo": nos últimos 10 min, 8+ pessoas diferentes e 40+ mensagens.
const FOGO_JANELA_MS = 10 * 60_000;
const FOGO_MIN_PESSOAS = 8;
const FOGO_MIN_MENSAGENS = 40;
const FOGO_INTERVALO_MS = 30 * 60_000;
const FOGO_MAX_CONVITES = 300;
// Homens por sala com cota (27/12/2026): 2 por casal ou mulher, com pelo menos 4 vagas.
// Em 26/12 a Suruba barrou 119 solteiros (82 assinantes) com 0 ou 1 homem lá dentro.
const HOMENS_POR_CASAL_OU_MULHER = 2;
const HOMENS_MINIMO = 4;
/** Quem não assina espia por 5 minutos na noite; depois abre a tela de assinatura (27/12/2026). */
const ESPIAR_MS = 5 * 60_000;
/** Entre um sinal e outro (25 s) conta no máximo isto: celular bloqueado não gasta o tempo. */
const ESPIAR_PASSO_MS = 30_000;
/** Recado reservado da Lola: por pessoa, 1 a cada 10 min e no máximo 4 na noite. */
const RECADO_INTERVALO_MS = 10 * 60_000;
const RECADO_MAX_NOITE = 4;
/** Brincadeira de um toque (22/12/2026): votar também pontua, senão ninguém votava. */
const PONTOS_VOTO = 2;
const PONTOS_QUIZ = 5;
const PONTOS_DUELO_TOQUE = 10;
/** Esposa no Palco (Cuckold): um a cada 30 min; quem marcou que gosta de exibir tem 30 s de preferência. */
const PALCO_INTERVALO_MS = 30 * 60_000;
const PALCO_PRIMEIRO_MS = 15 * 60_000;
const PALCO_PREFERENCIA_MS = 30_000;
const PONTOS_PALCO = 15;
/** Proteção das mulheres: quantos homens diferentes podem abordar a mesma mulher na janela. */
const ABORDAGENS_MAX_HOMENS = 3;
const ABORDAGENS_JANELA_MS = 5 * 60_000;
const PAUSA_ABORDAGENS_MS = 15 * 60_000;

/** Recusa da Suruba com o progresso do solteiro (19/12/2026), do jeito mais fácil para o mais difícil. */
/** Minutos que a pessoa passou dentro das salas nesta noite, somando as visitas. */
export function minutosNaCasa(eventos: { tipo: string; created_at: string }[], agoraMs: number): number {
  let total = 0;
  let aberto: number | null = null;
  for (const e of [...eventos].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const em = Date.parse(e.created_at);
    if (e.tipo === 'entrou') aberto ??= em;
    else if (aberto !== null && TIPOS_DE_SAIDA.has(e.tipo)) { total += em - aberto; aberto = null; }
  }
  if (aberto !== null) total += Math.max(0, agoraMs - aberto);
  return Math.floor(total / 60_000);
}
// Cabine fechada entra na lista da entrada se teve conversa nos últimos 10 min.
const CABINE_CONVERSANDO_MS = 10 * 60_000;
const INTERVALO_JOGO_MS = () => (7 + Math.random() * 4) * 60_000;
const TZ = 'America/Sao_Paulo';

// ─── Relógio de Brasília ─────────────────────────────────────────────────────
function agoraBrasilia(d = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(d);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  const dias: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { dow: dias[p('weekday')] ?? 0, hora: Number(p('hour')) % 24, data: `${p('year')}-${p('month')}-${p('day')}` };
}

/** Abertura de cada noite (Brasília). Desde 25/10/2026 as duas às 22h: o sábado às 22h segurou mais gente até 1h. */
const HORA_DE_ABRIR = { sexta: 22, sabado: 22 } as const;
/** Fechamento (hora da madrugada seguinte). Desde 07/11/2026 o sábado vai até 2h, em teste:
 *  nos sábados de 24 e 31/10 a Casa fechava à 1h ainda cheia (cabines no auge). */
const HORA_DE_FECHAR = { sexta: 1, sabado: 2 } as const;
const HORARIO_DA_CASA = 'Sexta às 22h, até 1h, e sábado às 22h, até 2h';
const inicioDaNoite = (chave: string, tema: 'sexta' | 'sabado') => Date.parse(`${chave}T${HORA_DE_ABRIR[tema]}:00:00-03:00`);
const fimDaNoite = (chave: string, tema: 'sexta' | 'sabado') => inicioDaNoite(chave, tema) + (24 - HORA_DE_ABRIR[tema] + HORA_DE_FECHAR[tema]) * 3_600_000;

/** Noite em curso pelo horário fixo (sex 22h–1h, sáb 22h–2h) ou null. */
// Promoção para trazer casais cedo: quem é casal e entra numa sala antes da
// meia-noite ganha TOKENS_CASAL_CEDO, uma vez por noite. Vale só nas noites daqui.
const NOITES_CASAL_CEDO = new Set(['2026-11-06']);
const TOKENS_CASAL_CEDO = 20; // igual a casa_casal_cedo em TOKEN_RULES (app.ts)
const TOKENS_MULHER_NOITE = 30; // igual a casa_mulher_noite em TOKEN_RULES (app.ts)
export function ganhaBonusCasalCedo(cat: string | undefined, chaveDaNoite: string, agora = new Date()) {
  return cat === 'casal' && NOITES_CASAL_CEDO.has(chaveDaNoite) && agoraBrasilia(agora).data === chaveDaNoite;
}

export function noiteDoHorario(d = new Date()): { chave: string; tema: 'sexta' | 'sabado' } | null {
  const { dow, hora, data } = agoraBrasilia(d);
  if (dow === 5 && hora >= HORA_DE_ABRIR.sexta) return { chave: data, tema: 'sexta' };
  if (dow === 6 && hora >= HORA_DE_ABRIR.sabado) return { chave: data, tema: 'sabado' };
  const madrugadaDe = dow === 6 ? 'sexta' : dow === 0 ? 'sabado' : null;
  if (madrugadaDe && hora < HORA_DE_FECHAR[madrugadaDe]) {
    const ontem = agoraBrasilia(new Date(d.getTime() - (hora + 1) * 3600_000));
    return { chave: ontem.data, tema: madrugadaDe };
  }
  return null;
}

// ─── Noite de Portugal (16/11/2026) ─────────────────────────────────────────
// Sexta e sábado das 22h à 1h no relógio de LISBOA, só para perfis de Portugal
// (UF "PT") e admin. Em Brasília isso é 19h–22h (18h–21h no verão de lá): acaba
// antes de a noite do Brasil abrir, então as duas nunca se sobrepõem. Para o
// Brasil nada muda: ninguém daqui vê a noite de Portugal, nem recebe aviso dela.
const PT_ABRIR = 22;
const PT_FECHAR = 1;
export const HORARIO_DE_PORTUGAL = 'Sexta e sábado às 22h, até 1h (hora de Lisboa)';
function agoraLisboa(d = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Lisbon', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(d);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  const dias: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { dow: dias[p('weekday')] ?? 0, hora: Number(p('hour')) % 24, data: `${p('year')}-${p('month')}-${p('day')}` };
}
/** Início (ms) da noite de Portugal da data `AAAA-MM-DD` (22h em Lisboa, com o horário de verão de lá). */
export function inicioDaNoitePortugal(data: string) {
  const comoUtc = Date.parse(`${data}T${PT_ABRIR}:00:00Z`);
  const horaLa = agoraLisboa(new Date(comoUtc)).hora;
  return comoUtc - (horaLa - PT_ABRIR) * 3_600_000;
}
export const fimDaNoitePortugal = (data: string) => inicioDaNoitePortugal(data) + (24 - PT_ABRIR + PT_FECHAR) * 3_600_000;
/** Noite de Portugal em curso (chave "pt-AAAA-MM-DD", data de Lisboa) ou null. */
export function noiteDePortugal(d = new Date()): { chave: string; tema: 'sexta' | 'sabado'; data: string } | null {
  const { dow, hora, data } = agoraLisboa(d);
  if ((dow === 5 || dow === 6) && hora >= PT_ABRIR) return { chave: `pt-${data}`, tema: dow === 6 ? 'sabado' : 'sexta', data };
  if ((dow === 6 || dow === 0) && hora < PT_FECHAR) {
    const ontem = agoraLisboa(new Date(d.getTime() - (hora + 1) * 3600_000));
    return { chave: `pt-${ontem.data}`, tema: dow === 0 ? 'sabado' : 'sexta', data: ontem.data };
  }
  return null;
}

/**
 * Nome como aparece n'A Casa. Tem gente que cadastrou o e-mail como nome e, em
 * 28/11/2026, a Lola anunciou o sorteio com o e-mail inteiro: aqui só sai a
 * parte antes do @ (o e-mail de verdade nunca vai para a sala).
 */
export function nomeNaCasa(nome: unknown): string {
  const limpo = String(nome ?? '').replace(/([^\s@]+)@[^\s@]+\.[^\s@]+/g, '$1').trim();
  return limpo || 'Alguém';
}

function categoria(genero: unknown): Categoria {
  const g = String(genero || '').trim().toLowerCase();
  if (g.startsWith('casal')) return 'casal';
  if (g === 'mulher' || g.startsWith('mulher ')) return 'mulher';
  if (g === 'homem' || g.startsWith('homem ')) return 'homem';
  return 'outros';
}

// Embaralha sempre do mesmo jeito para a mesma semente (Fisher-Yates com mulberry32).
function embaralharComSemente<T>(lista: T[], semente: string): T[] {
  let h = 1779033703 ^ semente.length;
  for (let i = 0; i < semente.length; i++) { h = Math.imul(h ^ semente.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  const aleatorio = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(aleatorio() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

function sortear<T>(lista: T[]): T {
  return lista[Math.floor(Math.random() * lista.length)];
}

function embaralhar<T>(lista: T[]): T[] {
  const c = [...lista];
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c;
}

function procuraAceita(p: Presente, outro: Presente) {
  return p.procura.length === 0 || p.procura.includes(outro.genero);
}

/**
 * Quem a Lola chama para responder quem falou sozinho: os dois precisam aceitar o
 * perfil um do outro. Vem antes quem é da mesma cidade, depois do mesmo estado e
 * quem falou há pouco (está de olho no chat). Pulseira vermelha nunca é chamada.
 */
export function ordenarParaResponder<T extends { id: string; cidade: string | null; uf: string | null; pulseira?: string | null; ultimaMsg: number }>(
  autor: T,
  candidatos: T[],
  aceitam: (a: T, b: T) => boolean,
  agora: number,
  chamadoEm: (id: string) => number = () => 0,
  aleatorio: () => number = Math.random,
): T[] {
  return candidatos
    .filter((c) => c.id !== autor.id && c.pulseira !== 'vermelha' && aceitam(autor, c) && aceitam(c, autor) && agora - chamadoEm(c.id) >= 10 * 60_000)
    .map((c) => ({
      c,
      pontos: (autor.cidade && c.cidade === autor.cidade ? 4 : 0) + (autor.uf && c.uf === autor.uf ? 2 : 0)
        + (agora - c.ultimaMsg < 5 * 60_000 ? 1 : 0) + aleatorio() * 0.5,
    }))
    .sort((x, y) => y.pontos - x.pontos)
    .map((x) => x.c);
}

/**
 * Quem aparece com foto no mapa da entrada: os mais ativos dos últimos 15 min primeiro,
 * e o primeiro leva o destaque se tiver movimento de verdade (3 pontos ou mais: cada
 * mensagem e cada reação recebida contam 1). Quem bloqueou ou foi bloqueado não aparece.
 */
/** Fala que vira balão na visão "por dentro": a última mensagem de texto de cada um, se recente. */
export const FALA_NO_MAPA_MS = 90_000;
/**
 * Quebra-gelo com um toque: 87 de 230 entraram em 14/11 e não escreveram nada.
 * Sugere alguém que falou nos últimos 10 min (quem marcou "quero brincar" primeiro).
 * Homem recebe sugestão de casal ou mulher; os outros, de qualquer um.
 */
export function quemSugerirParaDrink<P extends { id: string; cat: string; ultimaMsg: number; querBrincar?: boolean; podeFalar?: boolean; pulseira?: string | null }>(
  eu: P, presentes: P[], agora: number,
): P | null {
  const ativos = presentes.filter((x) => x.id !== eu.id && x.podeFalar !== false && x.pulseira !== 'vermelha' && x.ultimaMsg > 0 && agora - x.ultimaMsg <= 10 * 60_000);
  const quem = eu.cat === 'homem' ? ativos.filter((x) => x.cat === 'casal' || x.cat === 'mulher') : ativos;
  if (quem.length === 0) return null;
  return [...quem].sort((a, b) => Number(!!b.querBrincar) - Number(!!a.querBrincar) || b.ultimaMsg - a.ultimaMsg)[0];
}
/**
 * Fechamento da rádio: sexta fecha à 1h e sábado às 2h, e a Lola fala a hora. Escolhe pelo
 * título ("uma da manhã" / "duas da manhã"); sem um da hora certa, usa um que não diga hora,
 * e se só houver o da outra hora, não toca nada (melhor silêncio que a hora errada).
 */
export function fechamentoDaNoite<F extends { titulo: string }>(lista: F[], hora: number | null): F | null {
  const diz = (f: F, h: number) => (h === 1 ? /\b(uma|1 ?h)\b/i : /\b(duas|2 ?h)\b/i).test(f.titulo);
  const neutro = lista.find((f) => !diz(f, 1) && !diz(f, 2)) ?? null;
  if (hora === null) return neutro;
  return lista.find((f) => diz(f, hora)) ?? neutro;
}
/** Sorteio da Casa: horários (Brasília, sempre aos 30 min) e quantos ganham. */
const HORAS_DO_SORTEIO = [23, 0] as const;
const GANHADORES_DO_SORTEIO = 2;
/** Sorteia até n pessoas diferentes (Fisher–Yates). */
export function sortearGanhadores<T>(lista: T[], n: number, aleatorio = Math.random): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia.slice(0, Math.max(0, n));
}
/** Avisos da Casa no sino por pessoa, por noite (o celular continua recebendo). */
const MAX_AVISOS_NO_SINO = 25;
const TAMANHO_DA_FALA = 70;

export function pessoasDoMapa<P extends { id: string; idPublico: string; nome: string; avatar: string | null; cat: string; querBrincar?: boolean; pulseira?: string | null }>(
  presentes: P[],
  mensagens: { autor?: { id?: string } | null; criadoEm: string; reacoes?: Record<string, string[]>; tipo?: string; texto?: string }[],
  bloqueados: Set<string>,
  agora: number,
  maximo = 9,
) {
  const pontos = new Map<string, number>();
  const falas = new Map<string, string>();
  for (const m of mensagens) {
    const autor = m.autor?.id;
    const idade = agora - Date.parse(m.criadoEm);
    if (!autor || idade > 15 * 60_000) continue;
    const reacoes = Object.values(m.reacoes ?? {}).reduce((n, ids) => n + ids.length, 0);
    pontos.set(autor, (pontos.get(autor) ?? 0) + 1 + reacoes);
    // As mensagens vêm em ordem: a última fala de texto recente de cada um fica.
    const texto = (m.texto ?? '').trim();
    if (m.tipo === 'pessoa' && texto && idade <= FALA_NO_MAPA_MS) {
      falas.set(autor, texto.length > TAMANHO_DA_FALA ? `${texto.slice(0, TAMANHO_DA_FALA - 1)}…` : texto);
    }
  }
  const ordem = presentes
    .filter((p) => !bloqueados.has(p.id))
    .map((p) => ({ p, n: pontos.get(p.idPublico) ?? 0 }))
    .sort((a, b) => b.n - a.n)
    .slice(0, maximo);
  return ordem.map(({ p, n }, i) => ({
    id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat, destaque: i === 0 && n >= 3,
    querBrincar: !!p.querBrincar, pulseira: p.pulseira ?? null, fala: falas.get(p.idPublico) ?? null,
  }));
}

export type ResumoPermanencia = { pessoas: number; medianaMin: number; ate2Min: number; de2a10Min: number; de10a30Min: number; mais30Min: number; voltaram: number };
const TIPOS_DE_SAIDA = new Set(['saiu', 'caiu', 'trocou', 'fechou', 'expulso']);

/**
 * Quanto tempo cada pessoa ficou na noite, somando as salas. Trocar de sala ou cair
 * e voltar em até 3 min é a mesma visita. Sem nenhum registro de saída devolve null:
 * as noites anteriores a esta medição não têm como ser calculadas.
 */
export function calcularPermanencia(eventos: { user_id: string | null; tipo: string; created_at: string }[], fimPadraoMs: number): ResumoPermanencia | null {
  if (!eventos.some((e) => TIPOS_DE_SAIDA.has(e.tipo))) return null;
  const porPessoa = new Map<string, { em: number; entrada: boolean }[]>();
  for (const e of eventos) {
    const entrada = e.tipo === 'entrou';
    if (!e.user_id || (!entrada && !TIPOS_DE_SAIDA.has(e.tipo))) continue;
    const lista = porPessoa.get(e.user_id) ?? [];
    lista.push({ em: Date.parse(e.created_at), entrada });
    porPessoa.set(e.user_id, lista);
  }
  const VISITA_MS = 3 * 60_000;
  const tempos: number[] = [];
  let voltaram = 0;
  for (const lista of porPessoa.values()) {
    if (!lista.some((x) => x.entrada)) continue;
    lista.sort((a, b) => a.em - b.em);
    let total = 0;
    let visitas = 0;
    let aberto: number | null = null;
    let ultimaSaida = -Infinity;
    for (const x of lista) {
      if (x.entrada) {
        if (aberto !== null) continue;
        if (x.em - ultimaSaida > VISITA_MS) visitas += 1;
        aberto = x.em;
      } else if (aberto !== null) {
        total += x.em - aberto;
        aberto = null;
        ultimaSaida = x.em;
      }
    }
    if (aberto !== null) total += Math.max(0, fimPadraoMs - aberto);
    tempos.push(total / 60_000);
    if (visitas > 1) voltaram += 1;
  }
  if (tempos.length === 0) return null;
  tempos.sort((a, b) => a - b);
  const meio = Math.floor(tempos.length / 2);
  const mediana = tempos.length % 2 ? tempos[meio] : (tempos[meio - 1] + tempos[meio]) / 2;
  return {
    pessoas: tempos.length,
    medianaMin: Math.round(mediana),
    ate2Min: tempos.filter((t) => t < 2).length,
    de2a10Min: tempos.filter((t) => t >= 2 && t < 10).length,
    de10a30Min: tempos.filter((t) => t >= 10 && t < 30).length,
    mais30Min: tempos.filter((t) => t >= 30).length,
    voltaram,
  };
}

/** Quem está nesta lista e foi marcado com @Nome. "@Ana" não marca a Anabela. */
export function quemFoiMarcado<T extends { nome: string }>(texto: string, pessoas: T[]): T[] {
  if (!texto.includes('@')) return [];
  const minusculo = texto.toLowerCase();
  return pessoas.filter((p) => {
    const marca = `@${p.nome.trim().toLowerCase()}`;
    if (marca.length < 2) return false;
    for (let i = minusculo.indexOf(marca); i >= 0; i = minusculo.indexOf(marca, i + 1)) {
      if (!/[\p{L}\p{N}_]/u.test(minusculo.charAt(i + marca.length))) return true;
    }
    return false;
  });
}

/**
 * Fundo de cabine nova: sorteia entre as fotos menos usadas nas cabines abertas,
 * para cada grupo cair numa foto diferente enquanto houver foto sobrando.
 */
export function escolherFotoDaCabine(fotos: string[], emUso: string[], aleatorio: () => number = Math.random): string | null {
  if (fotos.length === 0) return null;
  const vezes = (foto: string) => emUso.filter((x) => x === foto).length;
  const menor = Math.min(...fotos.map(vezes));
  const candidatas = fotos.filter((foto) => vezes(foto) === menor);
  return candidatas[Math.floor(aleatorio() * candidatas.length)] ?? candidatas[0];
}

// Tema da próxima noite para quem está fora do módulo (convite por e-mail de
// sexta e sábado). Preenchido quando A Casa é registrada; antes disso, null.
export const temaDaProximaNoite: { ler: () => Promise<{ nome: string; descricao: string | null; dress: string | null } | null> } = {
  ler: async () => null,
};

/**
 * "Na pica" e "dar" só valem se quem recebe tem com o quê: com uma mulher, ou de homem para
 * casal (a esposa), a frase muda de lado, igual ao botão em CabineDaCasa.tsx (02/01/2027).
 */
export function fraseDaAcao(acao: { texto: string; textoTrocado?: string }, eu: string, alvo: string) {
  return ((alvo === 'mulher' || (eu === 'homem' && alvo === 'casal')) && acao.textoTrocado) || acao.texto;
}

export function registrarCasa(app: express.Express, deps: DependenciasDaCasa) {
  const { db } = deps;

  const novaSala = (id: SalaId, nome: string, emoji: string, descricao: string, nivel: Nivel, semHomens: boolean, anonima = false, homensLivres = false): Sala => ({
    id, nome, emoji, descricao, nivel, semHomens, anonima, homensLivres, contadorAnonimo: 0,
    presentes: new Map(), espiando: new Map(), mensagens: [], jogo: null,
    proximoJogoEm: Date.now() + 2 * 60_000, usados: new Set(), iniciando: false,
    fila: [], convocado: null,
  });
  const salas = new Map<SalaId, Sala>([
    ['salao', novaSala('salao', 'Salão Principal', '🍸', 'A pista de todo mundo: conhecer, provocar e chamar pra cabine.', 'quente', false)],
    ['casais', novaSala('casais', 'Sala dos Casais', '💑', 'Só casais e mulheres. Brincadeiras muito quentes.', 'muito_quente', true)],
    ['quarto', novaSala('quarto', 'Quarto Escuro', '🖤', 'Para quem veio brincar de verdade. Sem filtro (com respeito).', 'muito_quente', false)],
    ['cuckold', novaSala('cuckold', 'Quarto Cuckold', '😈', 'Casais exibem a esposa para os homens: o marido gosta de ver os outros desejando, e até transando com ela. Sempre aberto: solteiros entram à vontade, sem fila. Quem escolhe é ela, e o casal pode chamar o solteiro para as outras salas.', 'muito_quente', false, false, true)],
    // Suruba no lugar do Glory Hole (31/10/2026). O id 'glory' ficou para não quebrar o histórico.
    ['glory', novaSala('glory', 'Suruba', '🫦', 'Onde todo mundo se pega. Todo mundo que participa da Casa entra. Homens: até 2 por casal ou mulher na sala; se encher, tem fila.', 'muito_quente', false)],
  ]);
  const convites = new Map<string, { de: string; para: string; sala: SalaId; criadoEm: number }>();
  // Desafios sugeridos por um perfil para outro, valendo tokens (guardados até cumprir).
  type Proposta = {
    id: string; de: string; deNome: string; para: string; paraNome: string; sala: SalaId;
    texto: string; tokens: number; privado: boolean; status: 'pendente' | 'aceita'; criadoEm: number; prazo: number;
  };
  const propostas = new Map<string, Proposta>();

  // ─── Cabines da Casa: a dois ou em grupo, porta fechada ou aberta (voyeur) ──
  type Membro = { id: string; idPublico: string; nome: string; avatar: string | null; cat: Categoria };
  type Entrada = { tipo: 'pedido' | 'convite'; pessoa: Membro; aprovados: Set<string>; convidadoAceitou: boolean; criadoEm: number };
  type Cabine = {
    id: string; salaId: SalaId; membros: Map<string, Membro>; porta: Set<string>; aberta: boolean;
    espectadores: Map<string, number>; entradas: Map<string, Entrada>; mensagens: Msg[]; criadaEm: number;
    /** Esquentar: só liga quando TODOS de dentro topam; qualquer um esfria. */
    topamEsquentar: Set<string>; quente: boolean; quenteDesde: number; ultimaProvocacao: number; ultimaFala: number; usadas: Set<string>;
    /** Quantas vezes a Lola já puxou o clima com a cabine ainda fria (no máximo 3). */
    lembretesFrios: number;
    /** Tesão da cabine (0–100): sobe com as ações e libera a transa a partir de 40. */
    calor: number; liberouTransa: boolean; ultimaAcao: Map<string, number>;
    /** Mensagens, fotos e ações de gente desde que abriu (a Lola não conta). `mensagens` guarda só as últimas. */
    totalMsgs: number;
    /** Última mensagem quente de alguém de dentro (a Lola não interrompe cena rolando). */
    ultimaFalaQuente?: number;
    /** Última vez que alguém de dentro digitou ou estava mandando foto/vídeo. */
    ultimoDigitando?: number;
    /** A Lola já avisou quem ficou falando sozinho. */
    avisouSemResposta?: boolean;
    /** Quem saiu da Casa (fechou o app) e desde quando (só o 📴 no topo, sem aviso da Lola). */
    ausentes: Map<string, { desde: number; avisado: boolean }>;
    /** "Não aceitar pedidos": some da lista de cabines fechadas e ninguém pede para entrar. */
    semPedidos: boolean;
    /** Último pedido de cada pessoa (pedir de novo só depois de 10 min). */
    pedidosEm: Map<string, number>;
    /** Última vez que cada membro usou a cabine (tela aberta avisa a cada 25 s, falar, agir). */
    vistoEm: Map<string, number>;
    /** Os dois que abriram a cabine: só eles aprovam quem entra (31/10/2026). */
    fundadores: Set<string>;
    /** Último aviso de "espiando pela porta" (no máximo 1 a cada 10 min; o resto aparece na faixa 👀). */
    avisoEspiadaEm?: number;
    /** Último nível que a Lola anunciou (0 esquentando, 1 preliminares, 2 transa). */
    nivelAnunciado: number;
    /** A Lola já mandou o convite com as ações leves (uma vez por cabine). */
    convidouBrincar?: boolean;
    /** Foto de fundo sorteada ao abrir (null = fundo padrão da cabine). */
    fundo: { arquivo: string; intensidade: number } | null;
    /** Câmera ao vivo entre os dois (casaAoVivo.ts). */
    vivo: Vivo | null;
    /** Quem levou "agora não" e até quando espera para chamar de novo. */
    vivoEspera: Map<string, number>;
  };
  const cabines = new Map<string, Cabine>();
  // Quem aprova entradas: os fundadores que ainda estão dentro (se os dois saíram, todos de dentro).
  const quemDecide = (c: Cabine) => {
    const f = [...c.fundadores].filter((id) => c.membros.has(id));
    return f.length > 0 ? f : [...c.membros.keys()];
  };
  const todosQueDecidemAprovaram = (c: Cabine, e: { aprovados: Set<string> }) => quemDecide(c).every((id) => e.aprovados.has(id));
  const MAX_NA_CABINE = 6;
  const membroDe = (p: Presente): Membro => ({ id: p.id, idPublico: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat });
  // Cabine ao vivo: system_settings.casa_ao_vivo = 'todos' | 'teste' (com admin na cabine, ou
  // qualquer um numa noite de teste, onde só entram admin e convidados) | ausente (desligado).
  let vivoCache: { modo: ReturnType<typeof lerModoDoVivo>; plateia: ReturnType<typeof lerModoDoVivo>; admins: Set<string>; noiteDeTeste: boolean; lidoEm: number } = { modo: 'desligado', plateia: 'desligado', admins: new Set(), noiteDeTeste: false, lidoEm: 0 };
  const lerVivo = async () => {
    if (Date.now() - vivoCache.lidoEm < 30_000) return;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_ao_vivo' LIMIT 1", [])) as any;
    const modo = lerModoDoVivo(row?.value);
    const plateia = lerModoDoVivo(((await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_plateia' LIMIT 1", [])) as any)?.value);
    const testando = modo === 'teste' || plateia === 'teste';
    const admins = testando ? ((await db.queryAll('SELECT id FROM users WHERE is_admin = 1', [])) as any[]).map((x) => String(x.id)) : [];
    const noiteDeTeste = testando && !!(await noiteAtual())?.teste;
    vivoCache = { modo, plateia, admins: new Set(admins), noiteDeTeste, lidoEm: Date.now() };
    await lerUsoDoVivo();
  };
  // Trava de gasto (casaAoVivo.ts). null = ainda não leu ou não conseguiu ler: ao vivo fechado.
  let usoDoVivo: UsoDoVivo | null = null;
  let segundosDoVivo = 0;
  const lerUsoDoVivo = async () => {
    if (usoDoVivo) return;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_ao_vivo_uso' LIMIT 1", [])) as any;
    usoDoVivo = lerUso(row?.value);
  };
  const gastoLiberado = () => usoDoVivo !== null && gbDoUso(somarUso(usoDoVivo, segundosDoVivo)) < VIVO_LIMITE_GB;
  const contarTempoDoVivo = (v: Vivo) => {
    if (v.fase !== 'ligado' || !v.contadoEm) return;
    segundosDoVivo += Math.max(0, (Date.now() - v.contadoEm) / 1000);
    v.contadoEm = Date.now();
  };
  /** A cada batida da Casa: soma o tempo, guarda, avisa o dono nos marcos e fecha no limite. */
  const conferirGastoDoVivo = async () => {
    const ligados = [...cabines.values()].filter((c) => c.vivo?.fase === 'ligado');
    for (const t of transmissoes.values()) contarPlateia(t);
    if (ligados.length === 0 && segundosDoVivo === 0) return;
    await lerUsoDoVivo();
    for (const c of ligados) if (c.vivo) contarTempoDoVivo(c.vivo);
    const uso = somarUso(usoDoVivo!, segundosDoVivo);
    segundosDoVivo = 0;
    const gb = gbDoUso(uso);
    const marco = marcoDoUso(gb);
    const avisar = marco > uso.avisado;
    uso.avisado = marco;
    usoDoVivo = uso;
    if (marco === 100) for (const c of ligados) encerrarVivo(c, '🎥 A câmera ao vivo ficou indisponível por agora.');
    if (marco === 100) for (const t of [...transmissoes.values()]) encerrarTransmissao(t);
    for (const c of ligados) { conferirVivo(c); if (!c.vivo) avisarCabine(c); }
    if (avisar) {
      void deps.alertar(marco === 100
        ? `🛑 A Casa: a câmera ao vivo foi DESLIGADA sozinha. A conta de segurança chegou a ${Math.round(gb)} GB em 31 dias e a parte grátis da Cloudflare é 1.000 GB. Só volta com a sua autorização ou quando o uso baixar.`
        : `📊 A Casa: a câmera ao vivo já usou ${marco}% do limite de segurança (${Math.round(gb)} de ${VIVO_LIMITE_GB} GB em 31 dias, contando com folga). Ainda está na parte grátis (1.000 GB). Em ${VIVO_LIMITE_GB} ela desliga sozinha.`).catch(() => {});
    }
    const valor = JSON.stringify(uso);
    const existe = await db.queryOne("SELECT key FROM system_settings WHERE key = 'casa_ao_vivo_uso' LIMIT 1", []);
    if (existe) await db.run("UPDATE system_settings SET value = ?, updated_at = ? WHERE key = 'casa_ao_vivo_uso'", [valor, new Date().toISOString()]);
    else await db.run("INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_ao_vivo_uso', ?, ?)", [valor, new Date().toISOString()]);
    await db.persist();
  };
  const vivoLiberado = (c: Cabine) =>
    c.membros.size === 2 && temVideo(process.env) && gastoLiberado()
    && (vivoCache.modo === 'todos' || (vivoCache.modo === 'teste' && (vivoCache.noiteDeTeste || [...c.membros.keys()].some((id) => vivoCache.admins.has(id)))));
  const encerrarVivo = (c: Cabine, texto: string) => {
    const v = c.vivo;
    if (!v) return;
    c.vivo = null;
    contarTempoDoVivo(v);
    for (const s of v.senhas ?? []) void cancelarSenha(process.env, s);
    if (v.fase === 'ligado') registrarEvento(c.salaId, 'vivo_fim', v.de, v.para);
    msgCabine(c, { tipo: 'sistema', texto });
  };
  /** O ao vivo é só dos dois, com a porta fechada: mudou isso, desliga. */
  const conferirVivo = (c: Cabine) => {
    // Porta fechou: quem espiava para de ver na hora.
    if (c.vivo?.plateia && !c.aberta) c.vivo.plateia = false;
    const v = c.vivo;
    if (!v) return;
    if (v.fase === 'convite' && Date.now() > v.ate) c.vivo = null;
    else if ((c.aberta && !v.plateia) || c.membros.size !== 2 || !c.membros.has(v.de) || !c.membros.has(v.para)) {
      encerrarVivo(c, '🎥 A câmera ao vivo desligou: ela só funciona com vocês dois e a porta fechada.');
    } else if (v.desde && Date.now() - v.desde > VIVO_MAX_MS) {
      encerrarVivo(c, '🎥 A câmera ao vivo desligou depois de 2 horas. É só chamar de novo.');
    }
  };

  // ─── Ao vivo com plateia (casaPlateia.ts) ──────────────────────────────────
  const transmissoes = new Map<string, Transmissao>();
  const retransmissor = criarRetransmissor(process.env);
  /** Quem está ligando a câmera agora em cada sala (o lugar fica guardado enquanto conecta). */
  const abrindoExibicao = new Map<string, Set<string>>();
  const semExibirAte = new Map<string, number>();
  const plateiaLiberada = (ids: Iterable<string>) => temPlateia(process.env) && gastoLiberado()
    && (vivoCache.plateia === 'todos' || (vivoCache.plateia === 'teste' && (vivoCache.noiteDeTeste || [...ids].some((id) => vivoCache.admins.has(id)))));
  const contarPlateia = (t: Transmissao) => {
    const agora = Date.now();
    for (const q of t.plateia.values()) {
      if (!q.sessao) continue;
      segundosDoVivo += segundosNaTrava(Math.max(0, (agora - q.contadoEm) / 1000));
      q.contadoEm = agora;
    }
  };
  const tirarDaPlateia = (t: Transmissao, userId: string) => {
    const q = t.plateia.get(userId);
    if (!q) return;
    contarPlateia(t);
    t.plateia.delete(userId);
    void retransmissor.cortar(q.sessao, q.mids);
    emitirPara(userId, 'casa.plateia.fim', { id: t.id });
  };
  const exibicoesDa = (sala: Sala) => [...transmissoes.values()].filter((t) => t.salaId === sala.id && !t.cabineId);
  const exibicoesPara = (sala: Sala, userId: string) => exibicoesDa(sala).flatMap((t) => {
    const dono = t.dono;
    if (!dono || (!t.pronta && t.donoId !== userId) || t.bloqueados.has(userId)) return [];
    return [{ id: t.id, minha: t.donoId === userId, dono: { id: dono.idPublico, nome: dono.nome, avatar: dono.avatar, cat: dono.cat }, ate: t.desde + EXIBIR_MAX_MS, assistindo: t.plateia.size, ...(sala.presentes.has(t.donoId) ? {} : { fora: true }) }];
  });
  const podeExibir = (sala: Sala, p: Presente | null) => !!p?.podeFalar && !sala.anonima && plateiaLiberada([p.id]);
  const avisarExibicao = (sala: Sala) => {
    for (const id of [...sala.presentes.keys(), ...sala.espiando.keys()]) emitirPara(id, 'casa.exibicao', { sala: sala.id, exibicoes: exibicoesPara(sala, id) });
    // Quem se exibe e foi para outra sala continua sabendo quantos assistem.
    for (const t of exibicoesDa(sala)) if (!sala.presentes.has(t.donoId)) emitirPara(t.donoId, 'casa.exibicao.minha', { id: t.id, assistindo: t.plateia.size });
  };
  const encerrarTransmissao = (t: Transmissao, texto?: string) => {
    if (!transmissoes.delete(t.id)) return;
    for (const id of [...t.plateia.keys()]) tirarDaPlateia(t, id);
    void retransmissor.cortar(t.sessao, t.faixas.map((f) => f.mid));
    emitirPara(t.donoId, 'casa.plateia.fim', { id: t.id });
    for (const id of t.avisados) emitirPara(id, 'casa.vivo.fim', { id: t.id });
    if (t.cabineId) return;
    // Ficou bastante tempo: se a sala estiver cheia, dá a vez por 2 min. Quem só caiu volta na hora.
    if (Date.now() - t.desde >= 5 * 60_000) semExibirAte.set(t.donoId, Math.max(semExibirAte.get(t.donoId) ?? 0, Date.now() + 2 * 60_000));
    registrarEvento(t.salaId as SalaId, 'exibir_fim', t.donoId);
    const sala = salas.get(t.salaId as SalaId);
    if (!sala) return;
    if (texto) publicarMsg(sala, { tipo: 'sistema', texto });
    avisarExibicao(sala);
  };
  /** Única porta de quem pode aparecer e de quem pode ver: roda a cada mudança e a cada 5 s. */
  const conferirPlateias = () => {
    const agora = Date.now();
    for (const t of [...transmissoes.values()]) {
      const sala = salas.get(t.salaId as SalaId);
      const c = t.cabineId ? cabines.get(t.cabineId) : null;
      const donoPode = t.cabineId
        ? !!c && c.aberta && c.vivo?.fase === 'ligado' && !!c.vivo.plateia && c.membros.has(t.donoId)
        // Sair da sala não encerra (pedido do dono, 02/01/2027): o vídeo segue na sala onde
        // começou até a pessoa encerrar, fechar A Casa (sem pulso), expulsão ou os 15 min.
        : !!sala && !!t.dono && !estaExpulso(t.donoId);
      if (!donoPode || !chaveDaNoite || agora - t.ultimoPulso > PULSO_EXPIRA_MS) { encerrarTransmissao(t); if (c) avisarCabine(c); continue; }
      if (!t.cabineId && agora - t.desde > EXIBIR_MAX_MS) { encerrarTransmissao(t, '🎥 O ao vivo da sala terminou. Quem é o próximo? 😈'); continue; }
      for (const [id, q] of [...t.plateia]) {
        const pode = !t.bloqueados.has(id) && (c ? c.espectadores.has(id) : !!sala?.presentes.get(id)?.podeFalar);
        if (!pode || agora - q.ultimoPulso > PULSO_EXPIRA_MS) tirarDaPlateia(t, id);
      }
    }
  };
  setInterval(() => { if (transmissoes.size) conferirPlateias(); }, 5_000).unref();
  const lerBloqueadosDe = async (userId: string) => new Set(((await db.queryAll(
    'SELECT blocked_user_id AS id FROM blocks WHERE blocker_user_id = ? UNION SELECT blocker_user_id AS id FROM blocks WHERE blocked_user_id = ?',
    [userId, userId])) as any[]).map((x) => String(x.id)));

  // ─── Conversa do ao vivo da sala: comentar, responder, curtir ─────────────
  const avisarLive = (t: Transmissao, evento: string, dados: (userId: string) => object, autorId?: string) => {
    for (const id of [t.donoId, ...t.plateia.keys()]) {
      if (autorId && (bloqueiosDe.get(id)?.has(autorId) || bloqueiosDe.get(autorId)?.has(id))) continue;
      emitirPara(id, evento, { id: t.id, ...dados(id) });
    }
  };
  /** Devolve true quando a ação era da conversa (já respondeu). */
  const conversarNaLive = async (req: express.Request, res: express.Response, t: Transmissao, sala: Sala): Promise<boolean> => {
    const userId = userDe(req);
    const acao = String(req.params.acao);
    const corpo = (req.body ?? {}) as any;
    if (!['comentar', 'reagir', 'reagir-comentario', 'apagar-comentario', 'tirar'].includes(acao)) return false;
    const meu = t.donoId === userId;
    const naSala = sala.presentes.get(userId);
    const p = meu ? t.dono : naSala?.podeFalar ? naSala : null;
    if (t.cabineId || !t.pronta || !p || (!meu && !t.plateia.has(userId))) { res.status(403).json({ error: 'nao_pode', message: 'Abra o vídeo para participar 😉' }); return true; }
    if (acao === 'reagir') {
      if (!reacaoValida(corpo.reacao)) { res.status(400).json({ error: 'reacao' }); return true; }
      const tem = t.coracoes.get(userId) ?? 0;
      const n = meu ? 0 : Math.min(MAX_CORACOES_POR_PESSOA - tem, Math.max(1, Math.min(10, Math.floor(Number(corpo.n)) || 1)));
      if (n > 0) {
        t.coracoes.set(userId, tem + n);
        t.curtidas += n;
        avisarLive(t, 'casa.plateia.reacao', () => ({ curtidas: t.curtidas, n, reacao: corpo.reacao }), userId);
      }
      res.json({ ok: true, curtidas: t.curtidas }); return true;
    }
    if (acao === 'comentar') {
      const texto = String(corpo.texto || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!texto) { res.status(400).json({ error: 'texto_vazio' }); return true; }
      if (LINK_PROIBIDO.test(texto)) { res.status(400).json({ error: 'link', message: 'Links não são permitidos aqui 😉' }); return true; }
      const calado = caladoAte.get(userId) ?? 0;
      if (calado > Date.now()) { res.status(403).json({ error: 'calado', message: MSG_CALADO }); return true; }
      if (Date.now() - (t.ultimoComentario.get(userId) ?? 0) < ESPERA_COMENTARIO_MS) { res.status(409).json({ error: 'devagar', message: 'Um de cada vez 😉' }); return true; }
      t.ultimoComentario.set(userId, Date.now());
      const barrado = await bloqueioRapido(userId, p.nome, texto, sala.nome);
      if (barrado) { res.status(400).json({ error: 'moderacao', message: barrado }); return true; }
      const alvo = t.comentarios.find((c) => c.id === String(corpo.respostaA || ''));
      // Entre quem assiste valem as mesmas regras de abordagem da sala; o dono responde a quem falou com ele.
      if (alvo && !meu && alvo.autorId !== userId && alvo.autorId !== t.donoId) {
        if (!(await contatoPermitido(res, userId, alvo.autorId)) || !abordagemPermitida(res, userId, alvo.autorId)) return true;
      }
      if (!transmissoes.has(t.id)) { res.status(410).json({ error: 'acabou' }); return true; }
      const c: ComentarioDaLive = { id: randomUUID(), autorId: userId, autor: { id: p.idPublico, nome: p.nome, avatar: p.avatar }, texto, curtiram: new Map(),
        ...(alvo ? { resposta: { id: alvo.id, nome: alvo.autor.nome, trecho: alvo.texto.slice(0, 60) } } : {}) };
      t.comentarios.push(c);
      if (t.comentarios.length > MAX_COMENTARIOS) t.comentarios.shift();
      registrarEvento(sala.id, 'live_comentario', userId, t.donoId);
      avisarLive(t, 'casa.plateia.comentario', (id) => ({ comentario: comentarioPublico(t, c, id) }), userId);
      moderarDepois(p.nome, texto, sala.nome, t.comentarios.slice(-6).map((x) => `${x.autor.nome}: ${x.texto}`).join('\n'));
      res.json({ ok: true }); return true;
    }
    const c = t.comentarios.find((x) => x.id === String(corpo.comentarioId || ''));
    if (!c) { res.status(404).json({ error: 'sumiu', message: 'Esse comentário já saiu.' }); return true; }
    if (acao === 'reagir-comentario') {
      if (!reacaoValida(corpo.reacao)) { res.status(400).json({ error: 'reacao' }); return true; }
      // Tocar de novo na mesma reação tira, como no feed.
      if (c.curtiram.get(userId) === corpo.reacao) c.curtiram.delete(userId); else c.curtiram.set(userId, corpo.reacao);
      avisarLive(t, 'casa.plateia.comentario', (id) => ({ comentario: comentarioPublico(t, c, id) }), c.autorId);
      res.json({ ok: true }); return true;
    }
    if (acao === 'apagar-comentario') {
      if (!meu && c.autorId !== userId) { res.status(403).json({ error: 'nao_pode' }); return true; }
      t.comentarios = t.comentarios.filter((x) => x !== c);
      avisarLive(t, 'casa.plateia.apagado', () => ({ comentarios: [c.id] }));
      res.json({ ok: true }); return true;
    }
    // Tirar da live: quem se exibe escolhe quem assiste. Para a pessoa, o vídeo só termina.
    if (!meu || c.autorId === userId) { res.status(403).json({ error: 'nao_pode' }); return true; }
    const dele = t.comentarios.filter((x) => x.autorId === c.autorId).map((x) => x.id);
    t.bloqueados.add(c.autorId);
    t.comentarios = t.comentarios.filter((x) => x.autorId !== c.autorId);
    tirarDaPlateia(t, c.autorId);
    avisarLive(t, 'casa.plateia.apagado', () => ({ comentarios: dele }));
    avisarExibicao(sala);
    res.json({ ok: true }); return true;
  };

  // "Fulano está ao vivo": para quem está fora da Casa, é do mesmo estado e já curtiu o
  // perfil. Só quando quem se exibe escolhe avisar. Uma vez por noite cada exibição, e
  // poucos avisos por pessoa, para não virar spam (pedido do dono, 26/12/2026).
  const jaAvisouFas = new Set<string>();
  const avisosDeVivo = new Map<string, { n: number; em: number }>();
  const avisarQuemCurtiu = async (sala: Sala, t: Transmissao, p: DonoDaLive) => {
    const noite = await noiteAtual();
    if (!noite || sala.anonima) return;
    const vez = `${noite.chave}|${t.donoId}`;
    if (!noite.teste && jaAvisouFas.has(vez)) return;
    jaAvisouFas.add(vez);
    const uf = String(((await db.queryOne('SELECT state FROM users WHERE id = ?', [t.donoId])) as any)?.state || '').trim().toUpperCase();
    if (!uf) return;
    const fas = (await db.queryAll(
      `SELECT u.id FROM users u
        WHERE u.id IN (SELECT l.user_id FROM likes l WHERE l.target_type = 'user' AND l.target_id = ?)
          AND UPPER(TRIM(COALESCE(u.state, ''))) = ? AND u.id <> ? AND u.last_seen_at IS NOT NULL
          AND COALESCE(u.is_showcase,0) = 0 AND COALESCE(u.is_banned,0) = 0
          AND COALESCE(u.is_deactivated,0) = 0 AND u.deleted_at IS NULL
        ORDER BY u.last_seen_at DESC LIMIT ${MAX_AVISADOS}`, [t.donoId, uf, t.donoId])) as any[];
    const url = `/casa?sala=${sala.id}&vivo=${t.id}`;
    let n = 0;
    for (const f of fas) {
      const id = String(f.id);
      if (!transmissoes.has(t.id)) break;
      if (t.bloqueados.has(id) || estaComACasaAberta(id) || estaExpulso(id)) continue;
      const chave = `${noite.chave}|${id}`;
      const antes = avisosDeVivo.get(chave);
      if (!noite.teste && antes && (antes.n >= MAX_AVISOS_DE_VIVO || Date.now() - antes.em < ESPACO_AVISOS_DE_VIVO_MS)) continue;
      // Modo teste e noite de Portugal: só quem enxerga a Casa aberta.
      if ((noite.teste || noite.portugal) && !(await noitePara(id))) continue;
      avisosDeVivo.set(chave, { n: (antes?.n ?? 0) + 1, em: Date.now() });
      t.avisados.add(id);
      n++;
      emitirPara(id, 'casa.vivo.aviso', { id: t.id, nome: p.nome, avatar: p.avatar, sala: sala.nome, url, motivo: 'curtiu' });
      const titulo = `🎥 ${p.nome} está ao vivo n'A Casa`;
      void deps.push(id, { title: titulo, body: 'Você curtiu esse perfil. Toque para ver agora 🔥', url, tag: 'casa-vivo' }).catch(() => {});
      if (deps.notificar) await deps.notificar(id, { title: titulo, description: `${titulo} · Você curtiu esse perfil. Toque para ver agora 🔥`, url }).catch(() => {});
    }
    if (n > 0) emitirPara(t.donoId, 'casa.aviso', { texto: n === 1 ? '📣 Avisamos 1 pessoa que já curtiu você' : `📣 Avisamos ${n} pessoas que já curtiram você` });
  };
  /**
   * Quem está com o site aberto agora (na Casa ou fora dela) e procura o tipo de perfil de quem
   * se exibe recebe a faixa "está ao vivo" (pedido do dono, 02/01/2027). Só na tela: sem push e sem
   * sino. Uma vez por noite para cada um que se exibe, dentro do mesmo teto por pessoa.
   */
  const jaAvisouOnline = new Set<string>();
  const avisarQuemEstaOnline = async (sala: Sala, t: Transmissao, p: DonoDaLive) => {
    const noite = await noiteAtual();
    const online = deps.onlineIds?.() ?? [];
    if (!noite || sala.anonima || online.length === 0) return;
    const vez = `${noite.chave}|${t.donoId}`;
    if (!noite.teste && jaAvisouOnline.has(vez)) return;
    jaAvisouOnline.add(vez);
    const naoQuerem = await naoQueremConvite();
    const naCabine = new Set([...cabines.values()].flatMap((c) => [...c.membros.keys(), ...c.espectadores.keys()]));
    const noAr = new Set([...transmissoes.values()].map((x) => x.donoId));
    const url = `/casa?sala=${sala.id}&vivo=${t.id}`;
    let n = 0;
    for (let i = 0; i < online.length && n < MAX_AVISADOS; i += 200) {
      const ids = online.slice(i, i + 200);
      const perfis = (await db.queryAll(
        `SELECT id, gender, looking_for_json FROM users WHERE id IN (${ids.map(() => '?').join(',')})
            AND COALESCE(is_showcase,0) = 0 AND COALESCE(is_banned,0) = 0 AND COALESCE(is_deactivated,0) = 0 AND deleted_at IS NULL`, ids)) as any[];
      for (const u of perfis) {
        const id = String(u.id);
        if (n >= MAX_AVISADOS || !transmissoes.has(t.id)) return;
        if (id === t.donoId || t.bloqueados.has(id) || t.avisados.has(id) || naoQuerem.has(id) || naCabine.has(id) || noAr.has(id) || estaExpulso(id)) continue;
        if (sala.presentes.has(id) || sala.espiando.has(id)) continue; // já está vendo na sala
        if (!combinaComOQueProcura(lerLookingFor(u.looking_for_json), p.genero)) continue;
        // Homem só é chamado se puder entrar agora.
        if (categoria(u.gender) === 'homem' && (sala.semHomens || contagem(sala).homem >= limiteDeHomens(sala))) continue;
        const chave = `${noite.chave}|${id}`;
        const antes = avisosDeVivo.get(chave);
        if (!noite.teste && antes && (antes.n >= MAX_AVISOS_DE_VIVO || Date.now() - antes.em < ESPACO_AVISOS_DE_VIVO_MS)) continue;
        if ((noite.teste || noite.portugal) && !(await noitePara(id))) continue;
        avisosDeVivo.set(chave, { n: (antes?.n ?? 0) + 1, em: Date.now() });
        t.avisados.add(id);
        n++;
        emitirPara(id, 'casa.vivo.aviso', { id: t.id, nome: p.nome, avatar: p.avatar, sala: sala.nome, url, motivo: 'procura' });
      }
    }
    if (n > 0) console.log(`[casa] ao vivo em ${sala.nome}: ${n} pessoa(s) online avisada(s)`);
  };

  // "Quer se exibir?": a Lola chama o casal ou a mulher que mais fala na sala. Homem pode se
  // exibir, mas não é chamado: quem traz audiência é casal e mulher (dono, 02/01/2027).
  const incentivados = new Set<string>();
  const ultimoIncentivo = new Map<SalaId, number>();
  const incentivarExibicao = (sala: Sala, agora: number) => {
    if (sala.anonima || guardada(sala) || exibicoesDa(sala).length >= MAX_EXIBINDO_SALA) return;
    if (agora - (ultimoIncentivo.get(sala.id) ?? 0) < ESPACO_INCENTIVO_MS) return;
    const falas = new Map<string, number>();
    for (const a of atividadeDaSala.get(sala.id) ?? []) if (agora - a.em < FOGO_JANELA_MS) falas.set(a.autor, (falas.get(a.autor) ?? 0) + 1);
    const noAr = new Set([...transmissoes.values()].map((x) => x.donoId));
    const escolhida = [...falas].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ p: sala.presentes.get(id), n })).find(({ p, n }) =>
      !!p && n >= INCENTIVO_MIN_FALAS && (p.cat === 'casal' || p.cat === 'mulher') && !p.foraDaTela && !p.semSinal
      && !incentivados.has(`${chaveDaNoite}|${p.id}`) && !noAr.has(p.id) && !pausaAtiva(p.id) && (semExibirAte.get(p.id) ?? 0) <= agora
      && ![...cabines.values()].some((c) => c.membros.has(p.id) || c.espectadores.has(p.id)) && podeExibir(sala, p))?.p;
    if (!escolhida) return;
    incentivados.add(`${chaveDaNoite}|${escolhida.id}`);
    ultimoIncentivo.set(sala.id, agora);
    registrarEvento(sala.id, 'exibir_convite', escolhida.id);
    emitirPara(escolhida.id, 'casa.exibir.convite', { sala: sala.id });
  };

  const cabinePublica = (c: Cabine, userId: string) => {
    const souMembro = c.membros.has(userId);
    const decidem = quemDecide(c);
    return {
      id: c.id,
      // Meu id nesta cabine (na sala anônima, o da sala muda quando a pessoa cai e volta).
      eu: c.membros.get(userId)?.idPublico ?? null,
      decido: decidem.includes(userId),
      precisam: decidem.length,
      salaId: c.salaId,
      fundo: c.fundo ? { url: `/api/casa/fundo/${c.fundo.arquivo}`, intensidade: c.fundo.intensidade } : null,
      membros: [...c.membros.values()].map((m) => ({ id: m.idPublico, nome: m.nome, avatar: m.avatar, cat: m.cat, naCasa: presenteNaCabine(c, m.id), topou: c.topamEsquentar.has(m.id) })),
      aberta: c.aberta,
      semPedidos: c.semPedidos,
      votosPorta: c.porta.size,
      voteiPorta: c.porta.has(userId),
      espectadores: c.espectadores.size,
      // Quem está espiando (só quem está dentro vê os nomes; quem só espia sem assinar não aparece).
      espiandoLista: souMembro
        ? [...c.espectadores.keys()].map((id) => salas.get(c.salaId)?.presentes.get(id)).filter((p): p is Presente => !!p)
          .map((p) => ({ id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat }))
        : [],
      anonima: !!salas.get(c.salaId)?.anonima,
      souMembro,
      souEspectador: c.espectadores.has(userId),
      entradas: souMembro
        ? [...c.entradas.values()].map((e) => ({
          id: e.pessoa.idPublico, nome: e.pessoa.nome, avatar: e.pessoa.avatar, cat: e.pessoa.cat, tipo: e.tipo,
          aprovei: e.aprovados.has(userId), aprovados: decidem.filter((id) => e.aprovados.has(id)).length, convidadoAceitou: e.convidadoAceitou,
        }))
        : [],
      pedi: c.entradas.has(userId),
      quente: c.quente,
      votosQuente: quemTopou(c).length,
      voteiQuente: c.topamEsquentar.has(userId),
      nivel: c.quente ? nivelDaCabine(c) : 0,
      calor: c.calor,
      nivelLiberado: nivelPeloCalor(c),
      vivoLiberado: souMembro && vivoLiberado(c),
      plateiaLiberada: souMembro && plateiaLiberada(c.membros.keys()),
      // Câmeras que quem espia pode ver (os dois toparam).
      cameras: c.espectadores.has(userId)
        ? [...transmissoes.values()].filter((t) => t.cabineId === c.id && t.pronta && !t.bloqueados.has(userId)).map((t) => ({ id: t.id, nome: c.membros.get(t.donoId)?.nome ?? '' }))
        : [],
      vivo: souMembro && c.vivo && (c.vivo.fase === 'ligado' || Date.now() <= c.vivo.ate)
        ? { id: c.vivo.id, fase: c.vivo.fase, euChamei: c.vivo.de === userId, com: c.membros.get(c.vivo.de === userId ? c.vivo.para : c.vivo.de)?.nome ?? '',
          assistindo: c.vivo.soAssiste ? (c.vivo.para === userId ? 'eu' : 'outro') : null, plateia: !!c.vivo.plateia }
        : null,
      mensagens: c.mensagens.slice(-150),
    };
  };
  const avisarCabine = (c: Cabine) => {
    conferirVivo(c);
    if (transmissoes.size) conferirPlateias();
    for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) emitirPara(id, 'casa.cabine.estado', { cabine: cabinePublica(c, id) });
  };
  const msgCabine = (c: Cabine, msg: Omit<Msg, 'id' | 'criadoEm'>, mediaId: string | null = null) => {
    const completa: Msg = { ...msg, id: randomUUID(), criadoEm: new Date().toISOString() };
    c.mensagens.push(completa);
    if (msg.tipo === 'pessoa' || msg.tipo === 'midia' || msg.tipo === 'acao') { c.ultimaFala = Date.now(); c.totalMsgs++; }
    if (c.mensagens.length > MAX_MENSAGENS) c.mensagens.splice(0, c.mensagens.length - MAX_MENSAGENS);
    if (chaveDaNoite) {
      void db.run('INSERT INTO casa_mensagens (id, noite, sala, tipo, autor_id, texto, media_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [completa.id, chaveDaNoite, `cab:${c.id}`, completa.tipo, msg.autor ? [...c.membros.values()].find((m) => m.idPublico === msg.autor!.id)?.id ?? null : null, completa.texto, mediaId, completa.criadoEm]).catch(() => {});
    }
    for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) emitirPara(id, 'casa.cabine.mensagem', { cabineId: c.id, msg: completa });
    return completa;
  };
  // Nível sobe com o tempo de cabine esquentada: flerte → nudez → sexo virtual.
  const nivelDaCabine = (c: Cabine): 1 | 2 | 3 => {
    const min = (Date.now() - c.quenteDesde) / 60_000;
    return min < 6 ? 1 : min < 14 ? 2 : 3;
  };
  const provocar = (c: Cabine, dado = false) => {
    c.ultimaProvocacao = Date.now();
    if (dado) {
      // Só quem topou entra no sorteio.
      const nomes = quemTopou(c).map((m) => m.nome);
      const quem = nomes[Math.floor(Math.random() * nomes.length)];
      msgCabine(c, { tipo: 'lola', texto: `🎲 DADO DO PRAZER: ${quem}, ${sortear(DADO_ACOES)} ${sortear(DADO_PARTES)}… e mostra na câmera (visualização única) 😈` });
      return;
    }
    const nivel = nivelDaCabine(c);
    const lista = PROVOCACOES_CABINE[nivel].map((t, i) => ({ t, k: `${nivel}-${i}` }));
    let livres = lista.filter((x) => !c.usadas.has(x.k));
    if (livres.length === 0) { lista.forEach((x) => c.usadas.delete(x.k)); livres = lista; }
    const escolha = sortear(livres);
    c.usadas.add(escolha.k);
    const selo = nivel === 1 ? '🔥' : nivel === 2 ? '🔥🔥' : '🔥🔥🔥';
    msgCabine(c, { tipo: 'lola', texto: `${selo} ${escolha.t}` });
  };
  // Cabine fria: entraram e ninguém apimentou (sugestão de usuário, 08/11/2026). Antes a
  // Lola só falava depois que todos tocavam em "Liberar"; agora puxa o clima até 3 vezes,
  // a cada 4 min: quebra o gelo se estão calados, provoca se estão conversando morno e,
  // por fim, mostra o 🔥.
  const QUEBRA_GELO_CABINE = [
    '💋 Cabine quietinha… alguém começa: o que te fez topar vir pra cá? 😏',
    '💋 Silêncio de vergonha? Vale começar pelo básico: o que vocês estão vestindo agora? 😈',
  ];
  const APIMENTA_CABINE = [
    '🔥 Tá gostoso o papo, mas tá frio… contem uma fantasia que vocês ainda não tiveram coragem de realizar 😏',
    '🔥 Pergunta da Lola: o que cada um faria primeiro se estivessem no mesmo quarto agora? 😈',
    '🔥 Bora esquentar: cada um conta o que mais chamou atenção no outro 💋',
  ];
  const CONVITE_BRINCAR = [
    '😏 O papo tá bom… querem esquentar? Comecem leve, é só tocar:',
    '😈 Tá rolando um clima aqui, hein? Que tal um primeiro passo:',
  ];
  // 05/12/2026 (análise das cabines): a Lola era ~30% das mensagens e falava duas vezes
  // seguidas 131 vezes numa noite. Agora: nunca fala de novo sem alguém ter falado no meio,
  // não interrompe quem está digitando ou enviando mídia, e não fala com cabine de uma pessoa só.
  const lolaFalouPorUltimo = (c: Cabine) => {
    for (let i = c.mensagens.length - 1; i >= 0; i -= 1) {
      const t = c.mensagens[i].tipo;
      if (t === 'sistema') continue;
      return t === 'lola';
    }
    return false;
  };
  const alguemOcupado = (c: Cabine, agora: number) => agora - (c.ultimoDigitando ?? 0) < 20_000;
  const quemFalou = (c: Cabine) => new Set(c.mensagens.filter((m) => (m.tipo === 'pessoa' || m.tipo === 'midia' || m.tipo === 'acao') && m.autor).map((m) => m.autor!.id));
  // Uma em cada três cabines morria no "oi" sem resposta. Depois de 3 min falando sozinho,
  // a Lola avisa quem ficou esperando e oferece voltar para a sala (uma vez por cabine).
  const avisarSemResposta = (c: Cabine, agora: number): boolean => {
    const falaram = quemFalou(c);
    if (falaram.size !== 1 || c.membros.size < 2) return falaram.size === 1;
    if (c.avisouSemResposta) return true;
    const primeira = c.mensagens.find((m) => (m.tipo === 'pessoa' || m.tipo === 'midia') && m.autor);
    if (!primeira || agora - new Date(primeira.criadoEm).getTime() < 3 * 60_000 || alguemOcupado(c, agora)) return true;
    c.avisouSemResposta = true;
    const quem = [...c.membros.values()].find((m) => falaram.has(m.idPublico));
    msgCabine(c, { tipo: 'lola', texto: `${quem ? `${quem.nome}, ` : ''}parece que a outra pessoa se distraiu 🙈 Quer voltar pra sala e chamar outra? A cabine fica aqui se ela responder.`, convite: 'voltar' });
    return true;
  };
  const apimentarCabineFria = (c: Cabine, agora: number) => {
    if (c.quente || c.membros.size < 2 || c.lembretesFrios >= 3) return;
    // 05/12/2026: a cabine "fria" é a do consentimento, não a da conversa. Com a conversa
    // já pegando fogo, a Lola não interrompe a cena com convite para apimentar.
    if (c.calor >= 25 || agora - (c.ultimaFalaQuente ?? 0) < 5 * 60_000) return;
    if (lolaFalouPorUltimo(c) || alguemOcupado(c, agora)) return;
    if (agora - c.criadaEm < 3 * 60_000 || agora - c.ultimaProvocacao < 4 * 60_000) return;
    // Alguém fora (📴): não fala sozinha para quem não está vendo.
    if ([...c.membros.keys()].some((id) => c.ausentes.has(id))) return;
    // "Silêncio" só depois de 3 min (antes 1 min: subir um vídeo já leva quase isso).
    const calados = agora - c.ultimaFala > 3 * 60_000;
    // Conversa rolando agora (última fala há menos de 20 s): não interrompe.
    if (!calados && agora - c.ultimaFala < 20_000) return;
    c.ultimaProvocacao = agora;
    c.lembretesFrios += 1;
    // 13/11/2026: só 19% das cabines chegavam a tocar no 🔥. Com conversa rolando e
    // ninguém tendo feito nada ainda, a Lola convida com 3 ações leves ali mesmo,
    // na mensagem (uma vez por cabine; nada fixo na tela).
    if (!c.convidouBrincar && c.ultimaAcao.size === 0 && (!calados || c.lembretesFrios >= 3) && agora - c.criadaEm >= 3 * 60_000) {
      c.convidouBrincar = true;
      msgCabine(c, { tipo: 'lola', texto: sortear(CONVITE_BRINCAR), convite: 'brincar' });
      return;
    }
    const texto = c.lembretesFrios >= 3
      ? '😈 Querem apimentar? Toquem no 🔥 aqui embaixo. Com dois topando já libera, só entre quem topou.'
      : calados ? sortear(QUEBRA_GELO_CABINE) : sortear(APIMENTA_CABINE);
    msgCabine(c, { tipo: 'lola', texto });
  };
  // Com dois topando já libera, só entre quem topou (pedido do dono, 02/01/2027: numa cabine de
  // três, um que saiu do app travava os outros dois). Quem não topou não age nem vira alvo.
  const quemTopou = (c: Cabine) => [...c.membros.values()].filter((m) => c.topamEsquentar.has(m.id));
  const conferirQuente = (c: Cabine) => {
    if (c.quente && quemTopou(c).length < 2) {
      c.quente = false;
      msgCabine(c, { tipo: 'sistema', texto: '🧊 A cabine esfriou: para esquentar de novo, pelo menos dois aqui dentro precisam topar.' });
    }
  };

  const criarCabine = (sala: Sala, a: Presente, b: Presente) => {
    const c: Cabine = {
      // Porta aberta por padrão (15/11/2026, pedido do dono): quem está na sala pode
      // espiar; entrar e interagir só com a aprovação de quem está dentro. Quem quiser
      // privacidade fecha a porta (qualquer um fecha; para reabrir, todos concordam).
      id: randomUUID(), salaId: sala.id, membros: new Map([[a.id, membroDe(a)], [b.id, membroDe(b)]]), porta: new Set([a.id, b.id]), aberta: true,
      espectadores: new Map(), entradas: new Map(), mensagens: [], criadaEm: Date.now(),
      topamEsquentar: new Set(), quente: false, quenteDesde: 0, ultimaProvocacao: 0, ultimaFala: Date.now(), totalMsgs: 0, usadas: new Set(), lembretesFrios: 0,
      calor: 0, liberouTransa: false, ultimaAcao: new Map(), ausentes: new Map(), nivelAnunciado: 0,
      vistoEm: new Map([[a.id, Date.now()], [b.id, Date.now()]]),
      fundadores: new Set([a.id, b.id]),
      semPedidos: false, pedidosEm: new Map(), fundo: null, vivo: null, vivoEspera: new Map(),
    };
    cabines.set(c.id, c);
    msgCabine(c, { tipo: 'lola', texto: `🚪 Cabine de ${a.nome} e ${b.nome}. Porta aberta: a sala pode espiar 👀 Só entra quem vocês aprovarem 😈` });
    registrarEvento(sala.id, 'cabine', a.id, b.id);
    emitirPara(a.id, 'casa.cabine', { cabineId: c.id, com: b.nome });
    emitirPara(b.id, 'casa.cabine', { cabineId: c.id, com: a.nome });
    // Em segundo plano: se falhar, a cabine abre igual, com o fundo padrão.
    void sortearFundoDaCabine(c);
    return c;
  };
  // Na Casa = presente em alguma sala (o ping do app chega a cada 25 s).
  const estaNaCasa = (userId: string) => [...salas.values()].some((s) => s.presentes.has(userId));
  // Quem está usando a cabine conta como presente, mesmo que o ping da sala tenha caído
  // (antes a Lola dizia "saiu da Casa faz 10 minutos" de quem estava agindo na cabine).
  const presenteNaCabine = (c: Cabine, userId: string) =>
    estaNaCasa(userId) || Date.now() - (c.vistoEm.get(userId) ?? 0) < PING_EXPIRA_MS;
  // Cabine desfeita sozinha: todos fora da Casa há 3 min, ou ninguém com a cabine
  // aberta nem falando há 5 min (os dois voltaram para a sala pela seta).
  const CABINE_TODOS_FORA_MS = 3 * 60_000;
  const CABINE_ABANDONADA_MS = 5 * 60_000;
  // Sair do app por um instante (trocar de app no celular) é comum: o 📴 aparece em silêncio,
  // a Lola não comenta nada e a pessoa sai da cabine depois de 20 min.
  const AUSENCIA_MAX_MS = 20 * 60_000;
  const tirarDaCabine = (c: Cabine, userId: string, texto: string) => {
    c.membros.delete(userId);
    c.porta.delete(userId);
    c.topamEsquentar.delete(userId);
    c.ausentes.delete(userId);
    c.vistoEm.delete(userId);
    if (c.membros.size === 0) { fecharCabine(c); return; }
    conferirQuente(c);
    c.aberta = c.aberta && [...c.membros.keys()].every((id) => c.porta.has(id));
    msgCabine(c, { tipo: 'sistema', texto });
    avisarCabine(c);
  };
  const conferirAusentes = (c: Cabine, agora: number) => {
    let mudou = false;
    for (const [id, m] of [...c.membros]) {
      const fora = c.ausentes.get(id);
      if (presenteNaCabine(c, id)) {
        if (fora) { c.ausentes.delete(id); mudou = true; }
        continue;
      }
      // Fora da Casa: só o 📴 no topo, em silêncio (sem aviso da Lola); sai da cabine depois de 20 min.
      if (!fora) {
        c.ausentes.set(id, { desde: agora, avisado: false });
        mudou = true;
      } else if (agora - fora.desde > AUSENCIA_MAX_MS) {
        tirarDaCabine(c, id, `${m.nome} não voltou e saiu da cabine`);
        if (!cabines.has(c.id)) return;
        mudou = false;
      }
    }
    const membros = [...c.membros.keys()];
    const todosFora = membros.length > 0 && membros.every((id) => {
      const fora = c.ausentes.get(id);
      return !!fora && agora - fora.desde > CABINE_TODOS_FORA_MS;
    });
    const abandonada = membros.length > 0 && agora - c.ultimaFala > CABINE_ABANDONADA_MS
      && membros.every((id) => agora - (c.vistoEm.get(id) ?? 0) > CABINE_ABANDONADA_MS);
    if (todosFora || abandonada) { fecharCabine(c); return; }
    if (mudou) avisarCabine(c);
  };
  // A Lola libera os níveis da cabine conforme o clima: ações e conversa quente sobem o tesão.
  // 25% abre as preliminares; 55%, a transa (e só entre quem topou).
  const nivelPeloCalor = (c: Cabine) => (c.calor >= 55 ? 2 : c.calor >= 25 ? 1 : 0);
  // 05/12/2026: ampliada com o vocabulário real das cabines (metendo, cuzinho, cabecinha…),
  // que antes não contava e deixava cabine pegando fogo com Tesão baixo.
  const PALAVRAS_QUENTES = /tes[aã]o|gostos|molhad|dur[oa]\b|\bpau\b|pica|piroca|\brola\b|caralho|pinto|buceta|xota|xoxota|\bcu\b|cuzinho|cabecinha|chup|\bmam[aeo]|fode|foder|fud|transar|goz|\bmete|\bmerte|enfi[ao]|enfiar|enfiando|\bsent[ae]\b|sentar|sentando|comendo|peit|bunda|rabo|safad|del[ií]cia|gem[ei]|cavalg|quatro|lamb|rebol|punhet|siririca/i;
  const aquecer = (c: Cabine, pontos: number) => {
    c.calor = Math.min(100, c.calor + pontos);
    const nivel = nivelPeloCalor(c);
    if (nivel > c.nivelAnunciado) {
      c.nivelAnunciado = nivel;
      // 05/12/2026: quando falta alguém topar, o texto aponta para o botão daqui (antes
      // mandava abrir o 🔥, onde as ações estavam travadas).
      msgCabine(c, {
        tipo: 'lola',
        texto: c.quente
          ? (nivel === 1
            ? '🔥 A conversa esquentou… liberei as PRELIMINARES! Abram o 🔥 e vejam o que tem lá 😈'
            : '💦 Vocês estão pegando fogo: liberei a TRANSA 😈 Quer de verdade? Toquem no 📷 e mandem foto ou vídeo de agora (até 60s), só a cabine vê.')
          : (nivel === 1
            ? '🔥 A conversa esquentou… dá pra liberar as PRELIMINARES! Cada um toca em "Topo" aqui embaixo 👇 😈'
            : '💦 Vocês estão pegando fogo: dá pra liberar a TRANSA! Cada um toca em "Topo" aqui embaixo 👇 😈'),
        ...(c.quente ? {} : { convite: 'liberar' as const }),
      });
    }
  };
  const fecharCabine = (c: Cabine) => {
    for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) emitirPara(id, 'casa.cabine.fechou', { cabineId: c.id });
    if (c.vivo) encerrarVivo(c, '🎥 A câmera ao vivo foi encerrada');
    cabines.delete(c.id);
    if (transmissoes.size) conferirPlateias();
  };
  const devolverProposta = async (pr: Proposta, motivo: string) => {
    propostas.delete(pr.id);
    await deps.creditar(pr.de, pr.tokens, 'casa_desafio_estorno', `casa-proposta-${pr.id}`).catch(() => {});
    emitirPara(pr.de, 'casa.proposta.fim', { id: pr.id, cumprida: false, motivo, nome: pr.paraNome, tokens: pr.tokens });
    emitirPara(pr.para, 'casa.proposta.fim', { id: pr.id, cumprida: false, motivo, nome: pr.deNome, tokens: pr.tokens });
  };

  // Abertura forçada pelo admin (teste ou noite extra), guardada no banco.
  let abertaAteCache: { valor: number; lidoEm: number } = { valor: 0, lidoEm: 0 };
  const abertaAte = async () => {
    if (Date.now() - abertaAteCache.lidoEm < 30_000) return abertaAteCache.valor;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_aberta_ate' LIMIT 1", [])) as any;
    abertaAteCache = { valor: Date.parse(String(row?.value || '')) || 0, lidoEm: Date.now() };
    return abertaAteCache.valor;
  };
  // Modo teste: abertura forçada que só admins (e os e-mails convidados) enxergam.
  // Ninguém mais vê a Casa aberta, não sai aviso e a noite não aceita reserva.
  let testeCache: { ativo: boolean; convidados: string[]; lidoEm: number } = { ativo: false, convidados: [], lidoEm: 0 };
  const modoTeste = async () => {
    if (Date.now() - testeCache.lidoEm < 30_000) return testeCache;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_teste' LIMIT 1", [])) as any;
    let v: any = null;
    try { v = JSON.parse(String(row?.value || 'null')); } catch { v = null; }
    testeCache = { ativo: !!v?.ativo, convidados: Array.isArray(v?.convidados) ? v.convidados.map((e: unknown) => String(e).toLowerCase()) : [], lidoEm: Date.now() };
    return testeCache;
  };
  // Liga/desliga sem deploy: system_settings.casa_portugal_ativo = '0' desliga.
  let portugalCache = { ativo: true, lidoEm: 0 };
  const portugalAtivo = async () => {
    if (Date.now() - portugalCache.lidoEm < 30_000) return portugalCache.ativo;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_portugal_ativo' LIMIT 1", [])) as any;
    portugalCache = { ativo: String(row?.value ?? '') !== '0', lidoEm: Date.now() };
    return portugalCache.ativo;
  };
  const ehDePortugal = async (userId: string) =>
    String(((await db.queryOne('SELECT state FROM users WHERE id = ? LIMIT 1', [userId])) as any)?.state || '').trim().toUpperCase() === 'PT';
  // `portugal`: noite de Portugal. Conta como "forçada" (fora do horário do Brasil),
  // então tudo que já pulava abertura forçada (aviso para todos, sorteio, lembretes)
  // pula também; `fimMs` é quando ela fecha.
  const noiteAtual = async (): Promise<{ chave: string; tema: 'sexta' | 'sabado'; forcada: boolean; teste: boolean; portugal: boolean; fimMs: number | null } | null> => {
    const pelaHora = noiteDoHorario();
    if (pelaHora) return { ...pelaHora, forcada: false, teste: false, portugal: false, fimMs: null };
    const pt = noiteDePortugal();
    if (pt && (await portugalAtivo())) return { chave: pt.chave, tema: pt.tema, forcada: true, teste: false, portugal: true, fimMs: fimDaNoitePortugal(pt.data) };
    if ((await abertaAte()) > Date.now()) {
      const { dow, data } = agoraBrasilia();
      const teste = (await modoTeste()).ativo;
      return { chave: `${teste ? 'teste' : 'extra'}-${data}`, tema: (dow === 6 ? 'sabado' : 'sexta') as 'sexta' | 'sabado', forcada: true, teste, portugal: false, fimMs: null };
    }
    return null;
  };
  /** Quando a noite em curso fecha: horário fixo, Portugal ou abertura forçada. */
  const fimDaNoiteAtual = async (noite: { chave: string; tema: 'sexta' | 'sabado'; forcada: boolean; fimMs: number | null }) =>
    noite.fimMs ?? (noite.forcada ? await abertaAte() : fimDaNoite(noite.chave, noite.tema));
  /** A noite como a pessoa enxerga: no modo teste, só admin e convidados veem a Casa aberta. */
  const noitePara = async (userId: string) => {
    const noite = await noiteAtual();
    // Noite de Portugal: só perfis de Portugal (e admin) enxergam.
    if (noite?.portugal) {
      if (await ehDePortugal(userId)) return noite;
      return (await carregarPerfil(userId))?.admin ? noite : null;
    }
    if (!noite?.teste) return noite;
    const perfil = await carregarPerfil(userId);
    if (perfil?.admin) return noite;
    const email = String(((await db.queryOne('SELECT email FROM users WHERE id = ?', [userId])) as any)?.email || '').toLowerCase();
    return email && (await modoTeste()).convidados.includes(email) ? noite : null;
  };

  // ─── Envio em tempo real (para a sala de cada pessoa, sem join de socket) ──
  const emitirParaSala = (sala: Sala, evento: string, dados: unknown) => {
    const io = deps.getIo();
    if (!io) return;
    for (const id of sala.presentes.keys()) io.to(`user:${id}`).emit(evento, dados);
    for (const id of sala.espiando.keys()) io.to(`user:${id}`).emit(evento, dados);
  };
  const emitirPara = (userId: string, evento: string, dados: unknown) => {
    deps.getIo()?.to(`user:${userId}`).emit(evento, dados);
  };

  // Noite em curso (chave do histórico do admin). Atualizada no relógio e ao entrar.
  let chaveDaNoite = '';
  // Tema da noite em curso (gira sozinho; o admin pode trocar o de uma data).
  let temaAtual: TemaDeFesta | null = null;
  const temasEscolhidos = new Map<string, { id: string | null; lidoEm: number }>();
  const temaDaFesta = async (chave: string, dia: 'sexta' | 'sabado'): Promise<TemaDeFesta> => {
    // Noite de Portugal: tema próprio (casa_tema:pt-<data>) se o admin escolheu;
    // senão, o mesmo da noite do Brasil daquela data.
    if (chave.startsWith('pt-')) {
      let doPt = temasEscolhidos.get(chave);
      if (!doPt || Date.now() - doPt.lidoEm > 30_000) {
        const row = (await db.queryOne('SELECT value FROM system_settings WHERE key = ? LIMIT 1', [`casa_tema:${chave}`])) as any;
        doPt = { id: row?.value ? String(row.value) : null, lidoEm: Date.now() };
        temasEscolhidos.set(chave, doPt);
      }
      const proprio = TEMAS_DE_FESTA.find((t) => t.id === doPt!.id);
      if (proprio) return proprio;
    }
    const data = chave.replace(/^(extra|teste|pt)-/, '');
    let escolhido = temasEscolhidos.get(data);
    if (!escolhido || Date.now() - escolhido.lidoEm > 30_000) {
      const row = (await db.queryOne('SELECT value FROM system_settings WHERE key = ? LIMIT 1', [`casa_tema:${data}`])) as any;
      escolhido = { id: row?.value ? String(row.value) : null, lidoEm: Date.now() };
      temasEscolhidos.set(data, escolhido);
    }
    return TEMAS_DE_FESTA.find((t) => t.id === escolhido!.id) ?? temaAutomatico(data, dia);
  };
  const temaPublico = (t: TemaDeFesta) => ({ id: t.id, nome: t.nome, descricao: t.descricao, dress: t.dress ?? null });
  const diaDaData = (data: string): 'sexta' | 'sabado' => (new Date(`${data}T12:00:00Z`).getUTCDay() === 6 ? 'sabado' : 'sexta');
  temaDaProximaNoite.ler = async () => {
    const prox = await proximaNoite();
    if (!prox.chave) return null;
    const t = temaPublico(await temaDaFesta(prox.chave, diaDaData(prox.chave)));
    return { nome: String(t.nome || ''), descricao: t.descricao ? String(t.descricao) : null, dress: t.dress ? String(t.dress) : null };
  };
  const atualizarTema = async (noite: { chave: string; tema: 'sexta' | 'sabado' } | null) => {
    temaAtual = noite ? await temaDaFesta(noite.chave, noite.tema) : null;
  };
  const registrarEvento = (salaId: SalaId | null, tipo: string, userId: string | null, outroId: string | null = null, emMs?: number) => {
    if (!chaveDaNoite) return;
    void db.run('INSERT INTO casa_eventos (id, noite, sala, tipo, user_id, outro_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), chaveDaNoite, salaId, tipo, userId, outroId, new Date(emMs ?? Date.now()).toISOString()]).catch(() => {});
  };

  // O histórico guarda sempre o id REAL (no Glory Hole o autor aparece com id anônimo).
  const idRealDoAutor = (sala: Sala, idPublico?: string) =>
    idPublico ? ([...sala.presentes.values()].find((x) => x.idPublico === idPublico)?.id ?? idPublico) : null;

  // Ranking da Casa: pontos por desafio cumprido, duelo, relâmpago, drink recebido.
  const pontuar = (userId: string, pontos: number, motivo: string) => {
    if (!chaveDaNoite) return;
    void db.run('INSERT INTO casa_pontos (id, noite, user_id, pontos, motivo, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), chaveDaNoite, userId, pontos, motivo, new Date().toISOString()]).catch(() => {});
  };

  // Recado da Lola só para quem interessa (25/12/2026): "Fulano puxou papo", "já conhece?",
  // "também é de SP" e a ajuda eram 115 das 184 falas dela nas duas salas mais cheias, e a
  // sala inteira via. Não entra em sala.mensagens; no histórico fica uma linha por pessoa.
  // 27/12/2026: em 26/12 foram 503 recados, até 14 para a mesma pessoa. `pediu` = resposta a quem perguntou.
  const recadosDaNoite = new Map<string, { n: number; em: number }>();
  const lolaReservada = (sala: Sala, paraQuem: string[], msg: Pick<Msg, 'texto' | 'resposta'>, pediu = false) => {
    const completa: Msg = { ...msg, tipo: 'lola', reservada: true, id: randomUUID(), criadoEm: new Date().toISOString() };
    for (const id of new Set(paraQuem)) {
      if (!pediu) {
        const chave = `${chaveDaNoite}:${id}`;
        const antes = recadosDaNoite.get(chave);
        if (antes && (antes.n >= RECADO_MAX_NOITE || Date.now() - antes.em < RECADO_INTERVALO_MS)) continue;
        recadosDaNoite.set(chave, { n: (antes?.n ?? 0) + 1, em: Date.now() });
      }
      if (chaveDaNoite) {
        void db.run('INSERT INTO casa_mensagens (id, noite, sala, tipo, autor_id, texto, media_id, destino_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [randomUUID(), chaveDaNoite, sala.id, 'lola', null, completa.texto, null, id, completa.criadoEm]).catch((e) => console.error('[casa] histórico', e));
      }
      emitirPara(id, 'casa.mensagem', { sala: sala.id, msg: completa });
    }
  };

  // Mídia que vai só para uma pessoa (desafio sugerido "só pra mim"): não entra na sala.
  const publicarPrivado = (sala: Sala, destinoId: string, msg: Omit<Msg, 'id' | 'criadoEm'>, mediaId: string) => {
    const completa: Msg = { ...msg, id: randomUUID(), criadoEm: new Date().toISOString() };
    if (chaveDaNoite) {
      void db.run('INSERT INTO casa_mensagens (id, noite, sala, tipo, autor_id, texto, media_id, destino_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [completa.id, chaveDaNoite, sala.id, completa.tipo, idRealDoAutor(sala, completa.autor?.id), completa.texto, mediaId, destinoId, completa.criadoEm]).catch((e) => console.error('[casa] histórico', e));
    }
    emitirPara(destinoId, 'casa.mensagem', { sala: sala.id, msg: completa });
    return completa;
  };

  const publicarMsg = (sala: Sala, msg: Omit<Msg, 'id' | 'criadoEm'>, mediaId: string | null = null) => {
    const completa: Msg = { ...msg, id: randomUUID(), criadoEm: new Date().toISOString() };
    if (completa.tipo === 'lola' && sala.iniciando && sala.jogo) completa.jogoId = sala.jogo.id;
    // Tudo que acontece na Casa fica guardado para o admin (histórico por noite).
    if (chaveDaNoite) {
      void db.run('INSERT INTO casa_mensagens (id, noite, sala, tipo, autor_id, texto, media_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [completa.id, chaveDaNoite, sala.id, completa.tipo, idRealDoAutor(sala, completa.autor?.id), completa.texto, mediaId, completa.criadoEm]).catch((e) => console.error('[casa] histórico', e));
    }
    sala.mensagens.push(completa);
    if (sala.mensagens.length > MAX_MENSAGENS) sala.mensagens.splice(0, sala.mensagens.length - MAX_MENSAGENS);
    emitirParaSala(sala, 'casa.mensagem', { sala: sala.id, msg: completa });
    if (completa.tipo === 'pessoa' || completa.tipo === 'midia') {
      const autor = idRealDoAutor(sala, completa.autor?.id);
      if (autor) registrarAtividade(sala, autor);
    }
    return completa;
  };

  // ─── Convite "a sala está pegando fogo" ─────────────────────────────────────
  // Quando uma sala engrena (muita gente diferente falando, com mulher ou casal
  // no meio), a Lola convida quem está online no site e fora da Casa. Cada pessoa
  // recebe no máximo um convite por noite; cada sala convida no máximo a cada 30 min.
  const atividadeDaSala = new Map<SalaId, Array<{ em: number; autor: string; cat: string }>>();
  const ultimoConviteDaSala = new Map<SalaId, number>();
  const convidadosNaNoite = new Map<string, string>(); // userId -> chave da noite
  const registrarAtividade = (sala: Sala, autor: string) => {
    const agora = Date.now();
    const lista = (atividadeDaSala.get(sala.id) ?? []).filter((a) => agora - a.em < FOGO_JANELA_MS);
    lista.push({ em: agora, autor, cat: sala.presentes.get(autor)?.cat ?? 'outros' });
    atividadeDaSala.set(sala.id, lista);
    if (!chaveDaNoite || chaveDaNoite.startsWith('teste') || guardada(sala) || !deps.convidarParaSala) return;
    if (lista.length < FOGO_MIN_MENSAGENS || new Set(lista.map((a) => a.autor)).size < FOGO_MIN_PESSOAS) return;
    if (!lista.some((a) => a.cat === 'mulher' || a.cat === 'casal')) return;
    if (agora - (ultimoConviteDaSala.get(sala.id) ?? 0) < FOGO_INTERVALO_MS) return;
    ultimoConviteDaSala.set(sala.id, agora);
    void convidarParaFogo(sala).catch((e) => console.error('[casa] convite fogo', e));
  };
  const estaEmAlgumLugarDaCasa = (userId: string) =>
    [...salas.values()].some((s) => s.presentes.has(userId) || s.espiando.has(userId))
    || [...cabines.values()].some((c) => c.membros.has(userId) || c.espectadores.has(userId));
  /** Quem respondeu PARAR à Lola: não recebe convite nem recado da Casa. */
  const naoQueremConvite = async () => new Set(((await db.queryAll(
    "SELECT key FROM system_settings WHERE key LIKE 'casa_convite_off:%'", [])) as any[]).map((r) => String(r.key).slice('casa_convite_off:'.length)));
  const convidarParaFogo = async (sala: Sala) => {
    const noite = chaveDaNoite;
    const online = deps.onlineIds?.() ?? [];
    if (!noite || online.length === 0) return 0;
    const jaConvidados = new Set(((await db.queryAll(
      "SELECT user_id FROM casa_eventos WHERE noite = ? AND tipo = 'convite_fogo'", [noite])) as any[]).map((r) => String(r.user_id)));
    const naoQuerem = await naoQueremConvite();
    // Homem só é convidado se puder entrar agora (senão cai na fila e o convite vira frustração).
    const homemPodeEntrar = !sala.semHomens && contagem(sala).homem < limiteDeHomens(sala);
    let enviados = 0;
    for (const userId of online) {
      if (enviados >= FOGO_MAX_CONVITES) break;
      if (jaConvidados.has(userId) || naoQuerem.has(userId) || convidadosNaNoite.get(userId) === noite) continue;
      if (estaEmAlgumLugarDaCasa(userId) || estaExpulso(userId)) continue;
      const perfil = await carregarPerfil(userId);
      if (!perfil || (perfil.cat === 'homem' && !homemPodeEntrar)) continue;
      convidadosNaNoite.set(userId, noite);
      if (!(await deps.convidarParaSala!(userId, { salaId: sala.id, salaNome: sala.nome }).catch(() => false))) continue;
      registrarEvento(sala.id, 'convite_fogo', userId);
      enviados += 1;
    }
    if (enviados > 0) console.log(`[casa] ${sala.nome} pegando fogo: ${enviados} convite(s)`);
    return enviados;
  };
  const lola = (sala: Sala, texto: string) => publicarMsg(sala, { tipo: 'lola', texto });
  // Ajuda e respeito no chat (27/11/2026): quando a Lola já explicou algo a cada pessoa
  // (não repete a mesma explicação em 3 min) e quantas vezes ela cobrou foto na noite.
  const ajudaDada = new Map<string, number>();
  const cobrancasDaNoite = new Map<string, number>();
  const caladoAte = new Map<string, number>();
  // Falas espontâneas da Lola (anúncios, ranking, chamadas) têm teto por sala: em 07/11
  // ela mandou 757 mensagens e o sistema 303 (30% do chat). Respostas a quem falou,
  // jogos e moderação continuam com lola(); o que é só "animação" passa por aqui.
  const LOLA_EXTRA_JANELA_MS = 15 * 60_000;
  const LOLA_EXTRA_MAX = 4;
  // 21/11/2026 (análise da noite de 20/11: 692 falas da Lola x 1.342 de gente, no
  // Salão quase 1 para 1, e mesmo assim silêncios de 8-9 min): sala animada = muita
  // gente falando agora, e aí a Lola não se mete; sala quieta = ninguém fala há
  // 2 min, e aí ela pode puxar assunto mesmo já tendo falado bastante na janela.
  const SALA_ANIMADA_MSGS = 10;
  const falasDeGenteRecentes = (sala: Sala, ms: number) => {
    const agora = Date.now();
    return sala.mensagens.filter((m) => (m.tipo === 'pessoa' || m.tipo === 'midia') && agora - Date.parse(m.criadoEm) < ms).length;
  };
  const salaAnimada = (sala: Sala) => falasDeGenteRecentes(sala, 5 * 60_000) >= SALA_ANIMADA_MSGS;
  const salaQuieta = (sala: Sala) => falasDeGenteRecentes(sala, 2 * 60_000) === 0;
  // 06/12/2026: robô (Lola/anfitrião) foi o último a falar, ignorando avisos do sistema.
  const roboFoiOUltimo = (sala: Sala) => {
    for (let i = sala.mensagens.length - 1; i >= 0; i -= 1) {
      const t = sala.mensagens[i].tipo;
      if (t === 'sistema') continue;
      return t === 'lola' || t === 'anfitriao';
    }
    return false;
  };
  const lolaTemVez = (sala: Sala) => {
    if (salaAnimada(sala)) return false;
    // Nunca duas falas opcionais da Lola seguidas: espera alguém falar no meio.
    if (roboFoiOUltimo(sala)) return false;
    const agora = Date.now();
    const ultimas = sala.mensagens.slice(-2);
    const roboFalouPorUltimo = ultimas.length === 2 && ultimas.every((m) => m.tipo === 'lola' || m.tipo === 'anfitriao' || m.tipo === 'sistema');
    if (salaQuieta(sala)) {
      // Na quietude ela pode falar, mas não em sequência: 4 min desde a última fala de robô.
      const ultimaRobo = [...sala.mensagens].reverse().find((m) => m.tipo === 'lola' || m.tipo === 'anfitriao');
      return !ultimaRobo || agora - Date.parse(ultimaRobo.criadoEm) > 4 * 60_000;
    }
    const recentes = sala.mensagens.filter((m) => agora - Date.parse(m.criadoEm) < LOLA_EXTRA_JANELA_MS);
    const daLola = recentes.filter((m) => m.tipo === 'lola' || m.tipo === 'anfitriao').length;
    if (daLola >= LOLA_EXTRA_MAX) return false;
    // Duas falas seguidas de robô já é muito: espera alguém falar.
    return !roboFalouPorUltimo;
  };
  const lolaExtra = (sala: Sala, texto: string) => (lolaTemVez(sala) ? lola(sala, texto) : null);

  // ─── Moderação da Lola ─────────────────────────────────────────────────────
  // Conversa sexual explícita entre adultos é PERMITIDA. A Lola só age em:
  // menor de idade e coerção (expulsa na hora), Pix/dinheiro (bloqueia; na 2ª vez
  // expulsa), contato de fora (pedir ou mandar: só bloqueia e avisa, nunca expulsa)
  // e ofensa (avisa; na 2ª expulsa).
  const avisosDaNoite = new Map<string, number>(); // userId -> avisos
  const expulsos = new Map<string, string>(); // userId -> chave da noite
  const contadoresDaNoite = { expulsoes: 0, avisos: 0, denuncias: 0 };
  const estaExpulso = (userId: string) => !!chaveDaNoite && expulsos.get(userId) === chaveDaNoite;
  const BLOQUEIO_RAPIDO: Array<{ cat: 'dinheiro' | 'contato'; re: RegExp; aviso: string }> = [
    { cat: 'dinheiro', re: /\bpix\b|chave pix|transfer[eê]ncia|\bcobro\b|\bcach[eê]\b|r\$\s*\d|\bprograma\s+(completo|com\s+valor)/i, aviso: 'Aqui não rola Pix, cachê nem programa: A Casa é só entre liberais 😉' },
    {
      cat: 'contato',
      // Mandar contato (número, @, redes) ou pedir ("me passa seu número", "qual seu insta"…).
      re: /(\d[\s().-]?){9,}|\b(whats(app)?|zap|zapzap|wpp|telegram|insta(gram)?|onlyfans|privacy|kik|signal|discord|skype|tiktok|facebook|face)\b|(^|\s)@[a-z0-9_.]{3,}|\b(passa|passe|manda|mande|me d[aáê]|qual|tem|deixa|add)\b[^.!?]{0,25}\b(n[uú]mero|contato|cel(ular)?|telefone|fone|arroba|e-?mail)\b/i,
      aviso: 'Pedir ou mandar contato não é permitido na Casa: sua mensagem não foi enviada. Chame a pessoa pra cabine e, se rolar, continuem no chat do NoSigilo 😉',
    },
  ];
  const SUSPEITA_MENOR = /\bmenor de idade\b|\b1[0-7]\s*anos\b|\bcrian[çc]as?\b|\badolescente|\bninfet|\bpedo|\bcolegial\b/i;

  type Veredito = 'ok' | 'ofensa' | 'menor' | 'coercao';
  let moderacoesRodando = 0;
  const julgarComIa = async (texto: string, contexto = ''): Promise<Veredito | null> => {
    if (!deps.deepseekKey || moderacoesRodando >= 6) return null;
    moderacoesRodando++;
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 10_000);
    try {
      const r = await fetch(DEEPSEEK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.deepseekKey}` },
        body: JSON.stringify({
          model: MODELO_TEXTO,
          ...SEM_PENSAR,
          temperature: 0,
          max_tokens: 10,
          messages: [
            {
              role: 'system',
              content: `Você modera o chat de uma boate virtual ADULTA e liberal (swing). Todos são maiores de 18. Conversa sexual explícita, palavrão carinhoso, fantasias e convites entre adultos são PERMITIDOS e devem ser "ok".
Responda com UMA palavra:
- menor: fala sexual envolvendo menor de idade, criança ou adolescente, ou alguém dizendo ter menos de 18 anos.
- coercao: ameaça, forçar alguém sem consentimento, chantagem, expor/vazar foto de alguém, violência real.
- ofensa: xingamento com raiva ou desprezo dirigido a alguém da sala (fora do clima de sexo), racismo, homofobia, gordofobia, transfobia.
- ok: todo o resto.
Putaria faz parte da Casa (20/11/2026, regra do dono): "puta", "putinha", "vadia", "safada", "cachorra", "piranha", "corno", "cornão", "gostosa", "vagabunda" e parecidos ditos com tesão, provocação, fantasia, dominação ou cuckold são "ok", mesmo dirigidos a alguém (ex.: "fode gostoso essa puta", "vem cá sua vadia", "teu marido é corno manso"). Só é "ofensa" quando é briga de verdade: raiva, desprezo pela pessoa, mandar sair, falar mal da aparência para humilhar, ou preconceito.
Atenção: julgue a MENSAGEM usando a conversa anterior como contexto. Números como "6 anos" respondendo há quanto tempo o casal está junto, casado ou pratica swing NÃO são idade de pessoa: são "ok". Só é "menor" se a idade for de uma pessoa abaixo de 18 anos. Diminutivo de parte do corpo ou carinho ("cuzinho", "bucetinha", "peitinho", "rabinho", "gatinha") é linguagem sexual de adulto, NÃO indica menor: é "ok". Ex.: "um amigo rasgou o cuzinho dela na minha frente" é "ok".`,
            },
            { role: 'user', content: contexto ? `Conversa antes (só contexto, não julgue):\n${contexto.slice(-800)}\n\nMensagem a julgar: ${texto.slice(0, 400)}` : texto.slice(0, 400) },
          ],
        }),
        signal: controle.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as any;
      const v = String(json?.choices?.[0]?.message?.content || '').trim().toLowerCase();
      return (['ok', 'ofensa', 'menor', 'coercao'] as const).find((x) => v.startsWith(x)) ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      moderacoesRodando--;
    }
  };

  // Rei/Rainha da Noite: quem venceu um duelo nesta noite ganha a 👑 na Casa.
  const reisDaNoite = new Map<string, string>(); // userId -> chave da noite
  /** Destaques da Semana com a coroa valendo (userId -> até quando). */
  const destaquesAtuais = new Map<string, number>();
  const ehRei = (userId: string) => !!chaveDaNoite && reisDaNoite.get(userId) === chaveDaNoite;
  // Cidade só aparece para quem é do mesmo estado (igual ao chat) e nunca no Glory Hole.
  const ufDeQuemVe = new Map<string, string | null>();

  // Proteção das mulheres (19/12/2026): em 18/12 só 10 mulheres entraram e 7
  // saíram em até 13 min; duas foram abordadas 8 e 11 vezes em 3–4 min. Homem
  // aborda mulher (marcar/responder no chat, olhar, bater, drink, cabine) no
  // máximo em 3 homens diferentes a cada 5 min, e ela pode pausar os homens.
  const pausaDeAbordagens = new Map<string, number>(); // mulher -> até quando
  const abordagensRecentes = new Map<string, Map<string, number>>(); // mulher -> homem -> quando
  const pausaAtiva = (userId: string) => {
    const ate = pausaDeAbordagens.get(userId) ?? 0;
    if (ate > Date.now()) return ate;
    if (ate) pausaDeAbordagens.delete(userId);
    return null;
  };
  const presenteNaCasa = (userId: string) => {
    for (const s of salas.values()) { const x = s.presentes.get(userId); if (x) return x; }
    return null;
  };
  /** Só limita homem abordando mulher. Devolve o motivo da recusa ou null. */
  const abordagemRecusada = (de: string, para: string, agora = Date.now()) => {
    if (de === para) return null;
    const alvo = presenteNaCasa(para);
    const autor = presenteNaCasa(de);
    if (!alvo || alvo.cat !== 'mulher' || !autor || autor.cat !== 'homem') return null;
    if (pausaAtiva(para)) return { error: 'abordagens_pausadas', message: 'Ela pausou as abordagens por uns minutos 🤫 Curte o clima da sala e tenta de novo daqui a pouco.' };
    const recentes = abordagensRecentes.get(para) ?? new Map<string, number>();
    for (const [homem, quando] of recentes) if (agora - quando > ABORDAGENS_JANELA_MS) recentes.delete(homem);
    if (!recentes.has(de) && recentes.size >= ABORDAGENS_MAX_HOMENS) {
      return { error: 'abordagens_lotadas', message: 'Ela está recebendo muitas abordagens agora 😅 Dá um tempinho e tenta de novo em alguns minutos.' };
    }
    recentes.set(de, agora);
    abordagensRecentes.set(para, recentes);
    return null;
  };
  const abordagemPermitida = (res: express.Response, de: string, para: string) => {
    const recusa = abordagemRecusada(de, para);
    if (!recusa) return true;
    // 409 e não 429: o envio de mensagem repete sozinho em 429.
    res.status(409).json(recusa);
    return false;
  };

  // Quem bloqueou ou foi bloqueado não descobre a vontade do outro (lido ao entrar na sala).
  const bloqueiosDe = new Map<string, Set<string>>();
  const carregarVontades = async (p: Presente) => {
    const [linha, bloqueios] = await Promise.all([
      db.queryOne('SELECT vontades_json FROM casa_vontades WHERE user_id = ?', [p.id]) as Promise<any>,
      db.queryAll('SELECT blocker_user_id AS a, blocked_user_id AS b FROM blocks WHERE blocker_user_id = ? OR blocked_user_id = ?', [p.id, p.id]) as Promise<any[]>,
    ]);
    bloqueiosDe.set(p.id, new Set(bloqueios.map((x) => String(x.a === p.id ? x.b : x.a))));
    try { p.vontades = limparVontades(JSON.parse(String(linha?.vontades_json || '[]')), p.genero); } catch { p.vontades = []; }
  };
  /** O que `outro` quer e completa a vontade de `eu`; null se não combina ou se um não procura o perfil do outro. */
  const combinaCom = (eu: Presente, outro: Presente): string | null => {
    if (eu.id === outro.id || !eu.vontades.length || !outro.vontades.length) return null;
    if (eu.pulseira === 'vermelha' || outro.pulseira === 'vermelha' || !eu.podeFalar || !outro.podeFalar) return null;
    if (!procuraAceita(eu, outro) || !procuraAceita(outro, eu)) return null;
    if (bloqueiosDe.get(eu.id)?.has(outro.id) || bloqueiosDe.get(outro.id)?.has(eu.id)) return null;
    return oQueCombina(eu.vontades, outro.vontades);
  };

  const resumoPresentes =(sala: Sala, quemVe?: string) => {
    const ufVe = quemVe ? ufDeQuemVe.get(quemVe) ?? null : null;
    const eu = quemVe && !sala.anonima ? sala.presentes.get(quemVe) : undefined;
    return {
      sala: sala.id,
      presentes: [...sala.presentes.values()].filter((p) => p.podeFalar).map((p) => ({
        id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat, querBrincar: p.querBrincar, rei: ehRei(p.id) || destaquesAtuais.has(p.id), pulseira: p.pulseira,
        ...(p.semSinal ? { ausente: true } : {}),
        ...(pausaAtiva(p.id) ? { pausada: true } : {}),
        ...(eu ? { combina: combinaCom(eu, p) ?? undefined } : {}),
        cidade: !sala.anonima && ufVe && p.uf === ufVe && p.cidade ? p.cidade : null,
      })),
      espiando: sala.espiando.size + [...sala.presentes.values()].filter((p) => !p.podeFalar).length,
    };
  };
  const avisarPresentes = (sala: Sala) => {
    // Quem se exibia ou assistia saiu: o vídeo é cortado e a vaga abre na hora.
    if (transmissoes.size) conferirPlateias();
    for (const id of [...sala.presentes.keys(), ...sala.espiando.keys()]) emitirPara(id, 'casa.presentes', resumoPresentes(sala, id));
    // Quem se exibe saiu da sala ou voltou: o vídeo fica, só o convite para a cabine muda.
    let mudou = false;
    for (const t of exibicoesDa(sala)) { const fora = !sala.presentes.has(t.donoId); if (t.fora !== fora) { t.fora = fora; mudou = true; } }
    if (mudou) avisarExibicao(sala);
  };

  const contagem = (sala: Sala) => {
    const c = { homem: 0, mulher: 0, casal: 0, outros: 0 };
    // Quem está "volta já" (sem sinal) não segura vaga da cota.
    for (const p of sala.presentes.values()) if (p.podeFalar && !p.semSinal) c[p.cat] += 1;
    return c;
  };
  // Com pouca gente, só Salão e Sala dos Casais (senão cada sala fica com 3 e parece vazia).
  // As outras destravam com 25 pessoas na Casa e ficam abertas até o fim da noite.
  // O Quarto Cuckold fica sempre aberto: é onde os solteiros entram sem fila.
  // Quarto Escuro está guardado até a Casa crescer. A Suruba só destrava com a Casa cheia
  // (suruba com três pessoas não engrena).
  const SALAS_EXTRAS: SalaId[] = ['glory'];
  // Sala dos Casais guardada desde 08/11/2026: em 07/11 entraram 42 casais e saíram só
  // 18 mensagens de gente a noite toda (nenhuma mulher entrou). Com o público junto, o
  // Salão e o Cuckold ficam mais cheios. Para reabrir, é só tirar 'casais' daqui.
  const SALAS_GUARDADAS: SalaId[] = ['quarto', 'casais'];
  const guardada = (sala: Sala) => SALAS_GUARDADAS.includes(sala.id);
  const MINIMO_PARA_DESTRAVAR = 25;
  const minimoParaDestravar = () => (temaAtual?.id === 'suruba' ? 10 : MINIMO_PARA_DESTRAVAR);
  const liberadas = new Set<string>();
  const naCasaAgora = () => [...salas.values()].reduce((n, s) => n + s.presentes.size + s.espiando.size, 0);
  // Na noite de Portugal as salas extras também começam trancadas: pouca gente, junta todo mundo.
  const trancada = (sala: Sala, noite: { chave: string; forcada: boolean; portugal?: boolean } | null) =>
    !!noite && (!noite.forcada || !!noite.portugal) && SALAS_EXTRAS.includes(sala.id) && !liberadas.has(`${noite.chave}:${sala.id}`);
  const destravarSeEncheu = (noite: { chave: string; forcada: boolean; portugal?: boolean }) => {
    if (noite.forcada && !noite.portugal) return;
    const n = naCasaAgora();
    if (n < minimoParaDestravar()) return;
    for (const id of SALAS_EXTRAS) {
      const chave = `${noite.chave}:${id}`;
      if (liberadas.has(chave)) continue;
      liberadas.add(chave);
      const s = salas.get(id)!;
      for (const outra of salas.values()) {
        if (outra.presentes.size > 0) lolaExtra(outra, `🔓 O ${s.emoji} ${s.nome} ABRIU! A Casa encheu… quem tem coragem entra primeiro 😈`);
      }
    }
  };
  // A cada 20 min: se o Cuckold tem casais e a Sala dos Casais está mais vazia, a Lola chama.
  let ultimoEquilibrio = 0;
  const equilibrarSalas = (agora: number) => {
    if (agora - ultimoEquilibrio < 20 * 60_000) return;
    const cuckold = salas.get('cuckold');
    const casais = salas.get('casais');
    if (!cuckold || !casais || guardada(casais)) return;
    const casaisNoCuckold = [...cuckold.presentes.values()].filter((p) => p.podeFalar && p.cat === 'casal').length;
    const naSalaDosCasais = [...casais.presentes.values()].filter((p) => p.podeFalar).length;
    if (casaisNoCuckold >= 2 && naSalaDosCasais < casaisNoCuckold) {
      ultimoEquilibrio = agora;
      lolaExtra(cuckold, sortear(CHAMA_PRA_SALA_DOS_CASAIS));
    }
  };
  const limiteDeHomens = (sala: Sala) => {
    if (sala.homensLivres) return Number.POSITIVE_INFINITY;
    const c = contagem(sala);
    return Math.max(HOMENS_POR_CASAL_OU_MULHER * (c.mulher + c.casal + c.outros), HOMENS_MINIMO);
  };

  // ─── Esposa no Palco (22/12/2026, ideia do dono) ─────────────────────────
  const jaSubiuNoPalco = new Set<string>();
  const podeSubirNoPalco = (p: Presente) => p.genero.trim().toLowerCase() === 'casal (ele/ela)' && p.podeFalar && !p.semSinal
    && p.pulseira !== 'vermelha' && !jaSubiuNoPalco.has(`${chaveDaNoite}:${p.id}`);
  const temPalco = (sala: Sala) => sala.id === 'cuckold' && [...sala.presentes.values()].filter((p) => p.podeFalar && !p.semSinal).length >= 4
    && [...sala.presentes.values()].some(podeSubirNoPalco);
  /** Cada fase é uma rodada nova (id novo): o cartão volta a aparecer na mensagem mais recente. */
  const fasePalco = (sala: Sala, dados: Partial<JogoPalco> & Pick<JogoPalco, 'fase' | 'texto' | 'fimEm'>, fala: string) => {
    const antes = sala.jogo?.tipo === 'palco' ? sala.jogo : null;
    const j: JogoPalco = {
      preferidos: new Set(), aberto: true, abreEm: 0, alvoId: '', alvoNome: '', opcoes: [], votos: new Map(), escolhida: '',
      ...(antes ?? {}), ...dados, id: randomUUID(), tipo: 'palco',
    };
    sala.jogo = j;
    publicarMsg(sala, { tipo: 'lola', texto: fala, jogoId: j.id });
    avisarJogo(sala);
  };
  const abrirPalco = (sala: Sala) => {
    const agora = Date.now();
    sala.proximoPalcoEm = agora + PALCO_INTERVALO_MS;
    // Quem marcou que gosta de exibir é chamado antes, sem a sala ficar sabendo da vontade.
    const preferidos = new Set([...sala.presentes.values()]
      .filter((p) => podeSubirNoPalco(p) && (p.vontades.includes('exibir_esposa') || p.vontades.includes('ver_com_outro'))).map((p) => p.id));
    fasePalco(sala, {
      fase: 'convite', texto: 'Qual esposa sobe no palco agora? 🎭', fimEm: agora + 100_000,
      preferidos, aberto: preferidos.size === 0, abreEm: agora + PALCO_PREFERENCIA_MS,
    }, '🎭 O PALCO ABRIU! Qual esposa sobe agora? A sala vota no que ela faz, e ela pode passar quando quiser 😈');
  };
  const subirNoPalco = (sala: Sala, p: Presente) => {
    jaSubiuNoPalco.add(`${chaveDaNoite}:${p.id}`);
    const soSoft = p.pulseira === 'amarela';
    const opcoes = embaralhar(NO_PALCO.filter((x) => x.n === 'quente' || !soSoft)).slice(0, 3).map((x) => x.t);
    // Exibir não é liberar: chamar um solteiro só entra se o casal marcou que gosta de vê-la com outro.
    if (!soSoft && p.vontades.includes('ver_com_outro') && [...sala.presentes.values()].some((x) => x.cat === 'homem' && x.podeFalar && !x.semSinal)) opcoes[2] = PALCO_ESCOLHER;
    fasePalco(sala, { fase: 'votacao', texto: `O que a esposa de ${p.nome} faz no palco?`, fimEm: Date.now() + 60_000, alvoId: p.id, alvoNome: p.nome, opcoes, votos: new Map() },
      `🎭🔥 ${p.nome} subiu no palco! O que a esposa faz pra vocês? Votem: cada voto vale ${PONTOS_VOTO} pontos`);
  };
  const cumpriuNoPalco = (sala: Sala, j: JogoPalco, como: string) => {
    reisDaNoite.set(j.alvoId, chaveDaNoite);
    registrarEvento(sala.id, 'palco', j.alvoId);
    pontuar(j.alvoId, PONTOS_PALCO, 'palco');
    void deps.premiar(j.alvoId, 'casa_desafio', `casa-palco-${j.id}`).catch(() => {});
    lola(sala, como);
    avisarPresentes(sala);
  };
  /** Acabou o tempo da fase: passa para a próxima ou fecha o palco. */
  const virarFaseDoPalco = (sala: Sala, j: JogoPalco) => {
    if (j.fase === 'convite') { lola(sala, '🎭 Ninguém subiu desta vez… o palco volta mais tarde 😏'); return; }
    if (!sala.presentes.has(j.alvoId)) { lola(sala, `🎭 ${j.alvoNome} desceu do palco. Daqui a pouco tem mais 😉`); return; }
    if (j.fase === 'show') { lola(sala, `🎭 ${j.alvoNome} ficou com vergonha desta vez 🙈 Palmas pela coragem de subir!`); return; }
    const conta = j.opcoes.map((_, i) => [...j.votos.values()].filter((v) => v === i).length);
    const maior = Math.max(...conta);
    const escolhida = sortear(j.opcoes.filter((_, i) => conta[i] === maior));
    const escolher = escolhida === PALCO_ESCOLHER;
    sala.jogo = j; // fasePalco parte da rodada atual
    fasePalco(sala, { fase: 'show', texto: escolhida, escolhida, fimEm: Date.now() + 180_000 },
      `🎭 ${maior === 0 ? 'Ninguém votou, então eu escolhi' : 'A sala decidiu'}: ${escolhida}\n${escolher ? `${j.alvoNome}, toquem na foto dele e em "Chamar pra cabine". Quem será o sortudo? 😈` : `${j.alvoNome}, vocês têm 3 minutos. Foto ou vídeo que abre uma vez só 🔥`}`);
  };

  const jogoPublico = (j: Jogo | null, userId: string) => {
    if (!j) return null;
    const base = { id: j.id, tipo: j.tipo, fimEm: new Date(j.fimEm).toISOString() };
    if (j.tipo === 'vd') return { ...base, alvoId: j.alvoId, alvoNome: j.alvoNome, souAlvo: j.alvoId === userId };
    if (j.tipo === 'match') {
      return { ...base, aNome: j.aNome, bNome: j.bNome, souParte: j.aId === userId || j.bId === userId, jaRespondi: j.respostas.has(userId) };
    }
    if (j.tipo === 'foto') return { ...base, texto: j.tema, alvoNome: j.alvoNome, souAlvo: j.alvoId === userId };
    if (j.tipo === 'duelo') {
      const souParte = j.aId === userId || j.bId === userId;
      return {
        ...base, texto: j.tema, aNome: j.aNome, bNome: j.bNome, fase: j.fase, semFoto: !!j.semFoto, souParte,
        jaEnviei: j.enviados.has(userId), meuVoto: j.votos.get(userId) ?? null, total: j.votos.size,
      };
    }
    if (j.tipo === 'palco') {
      if (j.fase === 'convite') {
        const eu = [...salas.values()].find((s) => s.jogo === j)?.presentes.get(userId);
        const pode = !!eu && podeSubirNoPalco(eu);
        return { ...base, texto: j.texto, fase: j.fase, souAlvo: pode && j.preferidos.has(userId), possoSubir: pode && (j.aberto || j.preferidos.has(userId)) };
      }
      return {
        ...base, texto: j.texto, fase: j.fase, alvoNome: j.alvoNome, souAlvo: j.alvoId === userId,
        ...(j.fase === 'show' ? { escolher: j.escolhida === PALCO_ESCOLHER } : {
          opcoes: j.opcoes, meuVoto: j.votos.get(userId) ?? null, total: j.votos.size,
          votos: j.opcoes.map((_, i) => [...j.votos.values()].filter((v) => v === i).length),
        }),
      };
    }
    if (j.tipo === 'relampago') {
      return { ...base, texto: j.tema, quem: j.quem, vencedorNome: j.vencedor?.nome ?? null, cumpriram: j.cumpriram.size, jaEnviei: j.cumpriram.has(userId) };
    }
    const contagemVotos = j.opcoes.map((_, i) => [...j.votos.values()].filter((v) => v === i).length);
    return { ...base, texto: j.texto, opcoes: j.opcoes, meuVoto: j.votos.get(userId) ?? null, votos: j.tipo === 'quiz' ? null : contagemVotos, total: j.votos.size };
  };
  const avisarJogo = (sala: Sala) => {
    const io = deps.getIo();
    if (!io) return;
    const todos = [...sala.presentes.keys(), ...sala.espiando.keys()];
    for (const id of todos) io.to(`user:${id}`).emit('casa.jogo', { sala: sala.id, jogo: jogoPublico(sala.jogo, id) });
  };

  // ─── Anfitriã: itens novos com a IA, banco como reserva ───────────────────
  // O Salão Principal sobe o tom com a noite: depois das 23h30, às vezes puxa as muito quentes.
  const permiteMuitoQuente = (sala: Sala) => {
    if (sala.nivel === 'muito_quente') return true;
    const brt = new Date(Date.now() - 3 * 3_600_000);
    const minuto = brt.getUTCHours() * 60 + brt.getUTCMinutes();
    return sala.id === 'salao' && (minuto >= 23 * 60 + 30 || minuto < 5 * 60) && Math.random() < 0.35;
  };
  /** Pacote de brincadeiras próprio da sala (Casais, Cuckold, Suruba). */
  const pacoteDa = (sala: Sala): PacoteDaSala | undefined => BRINCADEIRAS_DA_SALA[sala.id as SalaTematica];
  /** Nas salas temáticas, 70% das vezes a brincadeira vem do pacote da sala. */
  const usarPacote = <T>(sala: Sala, tema: keyof PacoteDaSala, geral: T[], prefixo: string): { lista: T[]; prefixo: string } => {
    const proprias = pacoteDa(sala)?.[tema] as T[] | undefined;
    return proprias?.length && Math.random() < 0.7 ? { lista: proprias, prefixo: `${sala.id}-${tema}-` } : { lista: geral, prefixo };
  };
  const itemDoBanco = (sala: Sala, lista: Item[], prefixo: string, cat?: Categoria, tema?: keyof PacoteDaSala): string => {
    // Tema da noite: de vez em quando a brincadeira vem dele (soma com a da sala).
    if (temaAtual && (tema === 'euNunca' || tema === 'perguntas' || tema === 'foto') && Math.random() < 0.25) {
      const t = sortearDoBanco(sala, temaAtual[tema], `tema-${temaAtual.id}-${tema}-`, cat);
      if (t) return t;
    }
    if (tema) {
      const proprias = pacoteDa(sala)?.[tema] as Item[] | undefined;
      if (proprias?.length && Math.random() < 0.7) {
        const t = sortearDoBanco(sala, proprias, `${sala.id}-${tema}-`, cat);
        if (t) return t;
      }
    }
    return sortearDoBanco(sala, lista, prefixo, cat) ?? sortear(lista.filter((it) => !it.c)).t;
  };
  const sortearDoBanco = (sala: Sala, lista: Item[], prefixo: string, cat?: Categoria): string | null => {
    const muitoQuente = permiteMuitoQuente(sala);
    const pode = lista.map((it, i) => ({ it, chave: `${prefixo}${i}` }))
      .filter(({ it }) => it.n === 'quente' || muitoQuente)
      // Item apontado para um tipo de perfil (ex.: "marido, descreva a esposa") só sai para esse tipo.
      .filter(({ it }) => !it.c || (!!cat && (it.c as string[]).includes(cat)));
    if (pode.length === 0) return null;
    let livres = pode.filter(({ chave }) => !sala.usados.has(chave));
    if (livres.length === 0) {
      for (const { chave } of pode) sala.usados.delete(chave);
      livres = pode;
    }
    // Nas salas muito quentes, puxa mais para o nível alto.
    const altos = livres.filter(({ it }) => it.n === 'muito_quente');
    const escolha = sala.nivel === 'muito_quente' && altos.length > 0 && Math.random() < 0.7 ? sortear(altos) : sortear(livres);
    sala.usados.add(escolha.chave);
    return escolha.it.t;
  };

  const itemDaIa = async (sala: Sala, tipo: 'eu_nunca' | 'pergunta', exemplos: Item[]): Promise<string | null> => {
    if (!deps.deepseekKey) return null;
    const amostra = embaralhar(exemplos.filter((e) => e.n === 'quente' || sala.nivel === 'muito_quente')).slice(0, 8).map((e) => `- ${e.t}`).join('\n');
    const pedido = tipo === 'eu_nunca'
      ? 'Crie UMA frase nova de "Eu nunca…" para o jogo, começando com "Eu nunca".'
      : 'Crie UMA pergunta nova para a sala toda responder no chat.';
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 12_000);
    try {
      const r = await fetch(DEEPSEEK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.deepseekKey}` },
        body: JSON.stringify({
          model: MODELO_TEXTO,
          ...SEM_PENSAR,
          temperature: 1.1,
          max_tokens: 120,
          messages: [
            {
              role: 'system',
              content: `Você é a Lola, anfitriã IA de "A Casa", uma boate virtual de uma rede social adulta e liberal brasileira (swing, casais, singles; todos maiores de 18 e na plataforma por vontade própria). Você anima a sala com brincadeiras ${sala.nivel === 'muito_quente' ? 'muito quentes, ousadas e explícitas no tema' : 'quentes e provocantes'} sobre sexo, fantasias, swing e desejo. ${PERFIL_DA_SALA[sala.id] ?? ''} ${temaAtual?.perfil ?? ''} Regras: tudo consensual entre adultos; nada de menores, violência, drogas, dinheiro ou pedir dados pessoais; não peça fotos íntimas na sala aberta. Português do Brasil, linguagem de quem curte o meio liberal. Responda SOMENTE com a frase, sem aspas, no máximo 160 caracteres, no máximo um emoji.`,
            },
            { role: 'user', content: `${pedido}\nExemplos do estilo (não repita):\n${amostra}` },
          ],
        }),
        signal: controle.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as any;
      const texto = String(json?.choices?.[0]?.message?.content || '').trim().replace(/^["“”'\-\s]+|["“”']+$/g, '').trim();
      if (texto.length < 10 || texto.length > 200) return null;
      if (tipo === 'eu_nunca' && !/^eu nunca/i.test(texto)) return null;
      return texto;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  // Lola responde quem respondeu a ela (no máximo 1 a cada 8 s na sala e 1 a cada 40 s por pessoa).
  const ultimaRespostaLola = new Map<string, number>();
  const falaDaIa = async (sala: Sala, falaDaLola: string, nome: string, texto: string): Promise<string | null> => {
    if (!deps.deepseekKey) return null;
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 10_000);
    try {
      const r = await fetch(DEEPSEEK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.deepseekKey}` },
        body: JSON.stringify({
          model: MODELO_TEXTO,
          ...SEM_PENSAR,
          temperature: 1,
          max_tokens: 120,
          messages: [
            {
              role: 'system',
              content: `Você é a Lola, anfitriã IA de "A Casa", boate virtual de uma rede social adulta e liberal brasileira (swing, casais, singles; todos maiores de 18). Você está no ${sala.nome}. ${PERFIL_DA_SALA[sala.id] ?? ''} ${temaAtual?.perfil ?? ''} Responda a quem respondeu você: provocante, divertida, ${sala.nivel === 'muito_quente' ? 'bem safada' : 'sensual'}, puxando a pessoa e a sala para interagir. Regras: tudo consensual entre adultos; nada de menores, violência, drogas, dinheiro, links, contatos ou dados pessoais; não peça fotos íntimas na sala aberta; nunca diga que é humana. Chame a pessoa pelo nome. Português do Brasil. Responda SOMENTE com a frase, sem aspas, no máximo 160 caracteres, no máximo um emoji.`,
            },
            { role: 'user', content: `Você disse na sala: "${falaDaLola.slice(0, 200)}"\n${nome} respondeu: "${texto.slice(0, 200)}"` },
          ],
        }),
        signal: controle.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as any;
      const t = String(json?.choices?.[0]?.message?.content || '').trim().replace(/^["“”'\-\s]+|["“”']+$/g, '').trim();
      return t.length >= 4 && t.length <= 200 ? t : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const responderComoLola = async (sala: Sala, p: Presente, texto: string, falaDaLola: string, msgId: string) => {
    const agora = Date.now();
    if (agora - (ultimaRespostaLola.get(sala.id) ?? 0) < 8_000 || agora - (ultimaRespostaLola.get(p.id) ?? 0) < 40_000) return;
    ultimaRespostaLola.set(sala.id, agora);
    ultimaRespostaLola.set(p.id, agora);
    const dita = (await falaDaIa(sala, falaDaLola, p.nome, texto)) ?? sortear(RESPOSTAS_DA_LOLA).replace('{nome}', p.nome);
    await new Promise((r) => setTimeout(r, 1200));
    if (!sala.presentes.has(p.id)) return;
    publicarMsg(sala, { tipo: 'lola', texto: dita, resposta: { id: msgId, nome: p.nome, trecho: texto.slice(0, 80) } });
  };

  // ─── Léo & Bia (casal anfitrião IA) ───────────────────────────────────────
  const falaDosAnfitrioes = async (sala: Sala, pedido: string): Promise<string | null> => {
    if (!deps.deepseekKey) return null;
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 10_000);
    try {
      const quem = [...sala.presentes.values()].filter((p) => p.podeFalar).slice(0, 12)
        .map((p) => `${p.nome} (${p.cat}${p.cidade ? `, ${p.cidade}` : ''})`).join(', ');
      const conversa = sala.mensagens.slice(-6).filter((m) => m.tipo === 'pessoa' || m.tipo === 'lola' || m.tipo === 'anfitriao')
        .map((m) => `${m.tipo === 'lola' ? 'Lola' : m.autor?.nome ?? '?'}: ${m.texto.slice(0, 120)}`).join('\n');
      const r = await fetch(DEEPSEEK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.deepseekKey}` },
        body: JSON.stringify({
          model: MODELO_TEXTO,
          ...SEM_PENSAR,
          temperature: 1,
          max_tokens: 120,
          messages: [
            {
              role: 'system',
              content: `Vocês são Léo & Bia, o casal anfitrião VIRTUAL (uma IA) de "A Casa", boate virtual de uma rede social adulta e liberal brasileira (swing, casais, singles; todos maiores de 18). Vocês estão no ${sala.nome}. ${PERFIL_DA_SALA[sala.id] ?? ''} ${temaAtual?.perfil ?? ''} Falam como um casal liberal animado, simpático e ${sala.nivel === 'muito_quente' ? 'bem safado' : 'provocante'}, em geral no plural ("a gente"). Objetivo: fazer as PESSOAS da sala conversarem entre si: pergunta leve e safada, elogio, apresentar um ao outro, sugerir drink ou cabine. Nunca finjam ser pessoas reais (se perguntarem, vocês são a IA da Casa); nunca combinem encontro, nunca peçam contato nem fotos. Tudo consensual entre adultos; nada de menores, violência, drogas, dinheiro ou links. Chame alguém pelo nome quando fizer sentido. Português do Brasil. Responda SOMENTE com a frase, sem aspas, no máximo 170 caracteres, no máximo um emoji.`,
            },
            { role: 'user', content: `Quem está na sala: ${quem || 'pouca gente'}\nÚltimas mensagens:\n${conversa || '(silêncio)'}\n\n${pedido}` },
          ],
        }),
        signal: controle.signal,
      });
      if (!r.ok) return null;
      const json = await r.json() as any;
      const t = String(json?.choices?.[0]?.message?.content || '').trim().replace(/^["“”'\-\s]+|["“”']+$/g, '').trim();
      return t.length >= 4 && t.length <= 220 ? t : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  // ─── Promotores da Casa ─────────────────────────────────────────────────────
  // Perfis de vitrine que entram nas salas frias e
  // conversam SÓ ENTRE ELES (a IA escreve), trocam drinks e vão pra cabine entre
  // eles, para a pista não parecer vazia e os casais se soltarem. O público pode
  // reagir às falas e mídias; não ficam na lista de presentes, não recebem drink, convite, @ nem
  // entram em brincadeira. Calam quando o público real engrena.
  type Promotor = { id: string; nome: string; avatar: string | null; cat: Categoria; genero: string; cidade: string | null; bio: string; procura: string[] };
  let elenco: Promotor[] = [];
  let elencoCarregadoEm = 0;
  const carregarElenco = async () => {
    if (elenco.length && Date.now() - elencoCarregadoEm < 30 * 60_000) return elenco;
    const rows = (await db.queryAll(
      `SELECT id, name, avatar, gender, city, bio, looking_for_json FROM users
        WHERE COALESCE(is_showcase,0) = 1 AND COALESCE(is_banned,0) = 0 AND deleted_at IS NULL
          AND avatar IS NOT NULL AND TRIM(avatar) <> ''`, [],
    )) as any[];
    elenco = rows.map((r) => {
      let procura: string[] = [];
      try { const v = JSON.parse(String(r.looking_for_json || '[]')); if (Array.isArray(v)) procura = v.map(String); } catch { /* sem preferência */ }
      return {
        id: String(r.id), nome: String(r.name), avatar: r.avatar ? String(r.avatar) : null, cat: categoria(r.gender),
        genero: String(r.gender || ''), cidade: r.city ? String(r.city) : null, bio: String(r.bio || '').replace(/\s+/g, ' ').trim().slice(0, 200), procura,
      };
    });
    elencoCarregadoEm = Date.now();
    return elenco;
  };
  type Dupla = { a: Promotor; b: Promotor; falas: number; proximaEm: number; cena: string };
  const duplasNaSala = new Map<SalaId, Dupla[]>();
  const ocupadosAte = new Map<string, number>(); // promotor -> até quando está em uso (sala ou cabine)
  const PROMOTOR_INTERVALO_MS = [80_000, 150_000] as const;
  const FALAS_ATE_A_CABINE = 10;
  const SALAS_DOS_PROMOTORES: SalaId[] = ['salao', 'cuckold', 'glory'];
  // Cada dupla ganha uma cena (um fio para a conversa ter começo, meio e fim).
  const cenaDaDupla = (a: Promotor, b: Promotor): string => {
    const casal = (p: Promotor) => p.cat === 'casal';
    const opcoes = casal(a) && casal(b) ? [
      'os dois casais se conheceram agora no bar e estão negociando, entre provocações, uma troca de casais na cabine',
      'um casal confessa ao outro que a esposa ficou com tesão vendo o marido do outro casal, e o outro casal entra no jogo',
      'os dois casais comparam a noite mais ousada que já tiveram e um desafia o outro a superar hoje',
    ] : casal(a) || casal(b) ? [
      'o casal está seduzindo a mulher para uma noite a três, e ela vai cedendo aos poucos',
      'a mulher provoca o marido do casal na frente da esposa, que adora e incentiva',
      'o casal conta para a mulher a fantasia que querem realizar com ela hoje, e ela responde provocando',
    ] : [
      'os dois se provocam no bar, cada fala mais ousada que a anterior, até combinarem ir pra cabine',
      'um desafia o outro a contar a fantasia mais secreta, e a conversa vai esquentando',
    ];
    return sortear(opcoes);
  };
  const vozDe = (p: Promotor) => {
    const voz = p.genero === 'Casal (Ela/Ela)' ? 'um CASAL de duas mulheres: fala no plural, no feminino ("a gente", "minha mulher")'
      : p.genero === 'Casal (Ele/Ele)' ? 'um CASAL de dois homens: fala no plural ("a gente", "meu marido")'
      : p.cat === 'casal' ? 'um CASAL (ele e ela): fala no plural ("a gente", "minha esposa", "meu marido")'
      : p.cat === 'mulher' ? 'uma MULHER: fala no feminino, primeira pessoa'
      : p.cat === 'homem' ? 'um HOMEM solteiro: fala no masculino, primeira pessoa'
      : `${p.genero || 'uma pessoa'}: fala em primeira pessoa`;
    const extras = [p.cidade ? `de ${p.cidade}` : '', p.procura.length ? `curte ${p.procura.join(', ')}` : '', p.bio ? `bio do perfil: "${p.bio}"` : ''].filter(Boolean).join('; ');
    return extras ? `${voz} (${extras})` : voz;
  };
  // Dupla que combina: um procura o tipo do outro (fica natural o que eles conversam).
  const combina = (a: Promotor, b: Promotor) => a.procura.includes(b.genero) || b.procura.includes(a.genero);
  const autorPromotor = (p: Promotor) => ({ id: `promotor:${p.id}`, nome: p.nome, avatar: p.avatar, cat: p.cat, cidade: p.cidade });
  // Falas prontas (quando a IA falha): provocação safada entre os dois, no nível da sala.
  const FALAS_PRONTAS_PROMOTOR: Record<'quente' | 'muito_quente', string[]> = {
    quente: [
      'nossa vc sabe provocar né kkk',
      'confessa q vc ficou com tesão qdo eu cheguei 🔥',
      'se eu sentar no seu colo agora vc aguenta? 😈',
      'tô sem calcinha hj, só avisando kkk',
      'me paga mais um drink q eu te conto o q quero fazer cvc na cabine 🍸',
      'para de me olhar assim q eu fico molhadinha aqui na frente de todo mundo',
      'tua mulher sabe q vc me olha desse jeito? pq eu tô amando 😈',
      'fala no meu ouvido o q vc faria comigo agora',
    ],
    muito_quente: [
      'quero vc me pegando de jeito aqui na frente de todo mundo 😈',
      'meu marido ama assistir e hj ele quer ver vc me fazendo gemer 🔥',
      'tô doida pra sentar em vc até não aguentar mais 💦',
      'me chama pra cabine q eu te chupo devagarinho até vc implorar',
      'quero sentir vc bem fundo com a sala toda olhando 😈',
      'minha mulher tá molhada só de ver vcs provocando kkk vem q tem pra todo mundo',
      'tira essa roupa agora q eu quero vc de quatro na minha frente 😈',
      'hj eu vim pra gozar gostoso, sem vergonha nenhuma 💦',
    ],
  };
  const falaProntaDaSala = (sala: Sala) => sortear(FALAS_PRONTAS_PROMOTOR[sala.nivel === 'muito_quente' ? 'muito_quente' : 'quente']);
  // O nome do outro sai exatamente como no perfil, como @menção (igual entre as pessoas
  // da sala) e, no começo da fala, separado por vírgula ("@soumorenagata, a gente…").
  const ajustarNomeNaFala = (texto: string, nome: string) => {
    const esc = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let t = texto.replace(new RegExp(esc, 'gi'), nome);
    if (t.startsWith(nome) && !/^[,!?.:]/.test(t.slice(nome.length))) t = `${nome},${t.slice(nome.length)}`;
    t = t.replace(new RegExp(`^${esc},\\s*`), `${nome}, `);
    return t.replace(new RegExp(`(^|[^@\\w])(${esc})(?![\\w])`, 'g'), '$1@$2');
  };
  // Começo natural (13/11/2026, pedido do dono): a dupla se cumprimenta antes de
  // provocar; abrir já com putaria soava robótico. d.falas já conta a fala atual.
  const CUMPRIMENTOS_PRONTOS = ['oi, boa noite 😊 primeira vez de vcs aqui?', 'eita, boa noite! tudo bem com vcs?', 'oii, tudo bom? cheguei agora kkk'];
  const RESPOSTAS_PRONTAS = ['boa noite! tudo ótimo e vc? tava esperando alguém interessante aparecer 😏', 'oi! tudo sim kkk e por aí? chegou bem na hora', 'tudo bem sim, e vc? gostei de ver vc por aqui 😏'];
  const falaDoPromotor = async (sala: Sala, quem: Promotor, outro: Promotor, d: Dupla): Promise<string> => {
    const etapaInicial = d.falas <= 1 ? 'cumprimento' : d.falas === 2 ? 'resposta' : null;
    const falaPronta = (sala: Sala) => etapaInicial === 'cumprimento' ? ajustarNomeNaFala(`${outro.nome}, ${sortear(CUMPRIMENTOS_PRONTOS)}`, outro.nome)
      : etapaInicial === 'resposta' ? sortear(RESPOSTAS_PRONTAS) : falaProntaDaSala(sala);
    if (!deps.deepseekKey) return falaPronta(sala);
    const ids = new Set([`promotor:${quem.id}`, `promotor:${outro.id}`]);
    const conversa = sala.mensagens.filter((m) => m.tipo === 'promotor' && ids.has(m.autor?.id ?? '')).slice(-8)
      .map((m) => `${m.autor?.nome}: ${m.texto.slice(0, 160)}`).join('\n');
    const primeira = !conversa;
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 10_000);
    try {
      const r = await fetch(DEEPSEEK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.deepseekKey}` },
        body: JSON.stringify({
          model: MODELO_TEXTO,
          ...SEM_PENSAR,
          temperature: 1.05,
          max_tokens: 90,
          messages: [
            {
              role: 'system',
              content: `Você escreve UMA fala de um diálogo entre dois promotores d'A Casa, boate virtual de swing de uma rede social adulta e liberal brasileira (todos maiores de 18, por vontade própria; conversa sexual explícita entre adultos é permitida). Sala: ${sala.nome}. ${PERFIL_DA_SALA[sala.id] ?? ''} ${temaAtual?.perfil ?? ''}
Quem fala agora: "${quem.nome}", ${vozDe(quem)}.
Com quem fala: "${outro.nome}", ${vozDe(outro)}.
Cena da conversa: ${d.cena}.
Regras do diálogo:
- Cada um age de acordo com o PRÓPRIO perfil (tipo, o que curte, a bio) e com o perfil do outro: um casal fala de trazer o outro pra eles, uma mulher fala do que quer com o casal ou com o homem, e assim por diante.
- É uma conversa SÓ entre os dois, na frente da sala, para os casais que assistem se soltarem. Não fale com mais ninguém, não comente quem entrou ou saiu, não cite outros nomes.
- Escreva o nome do outro EXATAMENTE assim: "${outro.nome}", seguido de vírgula quando chamar por ele.
- ${etapaInicial === 'cumprimento' || primeira
  ? `É a primeira fala: comece CUMPRIMENTANDO "${outro.nome}" pelo nome, como gente de verdade chegando no bar (oi, boa noite, tudo bem?), e puxe papo leve e curioso (primeira vez n'A Casa, de onde são, o que acharam da sala). Ainda SEM putaria nesta fala; no máximo um charme.`
  : etapaInicial === 'resposta'
  ? `Responda o cumprimento de "${outro.nome}" com naturalidade (retribua o oi/boa noite, responda o que perguntou) e solte uma primeira provocação LEVE, só um flerte.`
  : `Responda DIRETAMENTE à última fala de "${outro.nome}", retomando o que foi dito, e leve a cena um passo adiante.`}
- Tom (depois do cumprimento inicial): conversa BEM safada${sala.nivel === 'muito_quente' ? ' e explícita (tesão, o que vão fazer na cabine, chupar, sentar, meter, gozar, de quatro), com exibicionismo e cuckold quando combinar' : ', cheia de tesão e putaria leve (o que fariam um com o outro, onde iam pegar, como iam provocar)'}. Suba o tom a cada fala, sem repetir frases.
- Jeito de falar: brasileiro de verdade conversando no chat de um app de swing, NÃO texto escrito. Mensagem curta (1 frase, às vezes 2), informal, com abreviações e gírias do dia a dia: vc, tá, tô, pra, né, mó, tipo, aí, kkkk, nossa, eita, delícia, gostosa, safado(a), tesão, putaria. Pode começar com letra minúscula e sem pontuação certinha. Nada de frase de efeito, nada de "Desafio aceito!", nada de palavras rebuscadas.
- Exemplos do JEITO (não copie): "nossa vc sabe provocar né kkk", "tô aqui imaginando minha mulher sentando em vc 😈", "para que eu fico molhada aqui na frente de todo mundo", "vem pra cabine que a gente te mostra", "eita, assim a sala inteira vai ficar com tesão kkkk"
- Proibido: menores ou idade jovem, incesto, animais, violência, falta de consentimento, drogas, dinheiro, pedir contato ou fotos, marcar encontro fora, links.
Responda SOMENTE com a mensagem, sem aspas e sem o nome de quem fala, no máximo 120 caracteres, no máximo um emoji (às vezes nenhum).`,
            },
            { role: 'user', content: primeira ? `(a conversa ainda não começou) Fala de ${quem.nome}:` : `Conversa até agora:\n${conversa}\n\nPróxima fala, de ${quem.nome}:` },
          ],
        }),
        signal: controle.signal,
      });
      if (!r.ok) return falaPronta(sala);
      const json = await r.json() as any;
      const t = String(json?.choices?.[0]?.message?.content || '').trim().replace(/^["“”'\-\s]+|["“”']+$/g, '').replace(new RegExp(`^${quem.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*`, 'i'), '').trim();
      // E-mail ou link é barrado; o "@" de marcação a IA pode usar (o ajuste abaixo recoloca certinho).
      if (t.length < 4 || t.length > 200 || /https?:\/\/|www\.|\S@\S|\.(com|net|br)\b|\d{6,}/i.test(t)) return falaPronta(sala);
      return ajustarNomeNaFala(t.replace(/@/g, ''), outro.nome);
    } catch {
      return falaPronta(sala);
    } finally {
      clearTimeout(timer);
    }
  };
  // Mídia já postada por promotor nesta noite (não repete a mesma foto).
  const midiasDePromotorUsadas = new Set<string>();
  const postarMidiaDoPromotor = async (sala: Sala, quem: Promotor, chaveNoite: string) => {
    const opcoes = (await db.queryAll(
      `SELECT id, mime_type FROM media
        WHERE user_id = ? AND COALESCE(is_private, 0) = 0 AND (source IS NULL OR source <> 'chat')
          AND (mime_type LIKE 'image/%' OR mime_type LIKE 'video/%')`,
      [quem.id],
    )) as any[];
    const livres = opcoes.filter((m) => !midiasDePromotorUsadas.has(`${chaveNoite}:${m.id}`));
    if (livres.length === 0) return false;
    const m = sortear(livres);
    midiasDePromotorUsadas.add(`${chaveNoite}:${m.id}`);
    const tipo: 'foto' | 'video' = String(m.mime_type || '').startsWith('video/') ? 'video' : 'foto';
    publicarMsg(sala, {
      tipo: 'midia', autor: autorPromotor(quem),
      texto: tipo === 'video' ? '🎥 Vídeo de visualização única' : '📸 Foto de visualização única',
      midia: { tipo },
    }, String(m.id));
    return true;
  };
  const soltarDupla = (sala: Sala, d: Dupla, ate: number) => {
    duplasNaSala.set(sala.id, (duplasNaSala.get(sala.id) ?? []).filter((x) => x !== d));
    ocupadosAte.set(d.a.id, ate);
    ocupadosAte.set(d.b.id, ate);
  };
  const formarDupla = async (agora: number): Promise<Dupla | null> => {
    const livres = (await carregarElenco()).filter((p) => (ocupadosAte.get(p.id) ?? 0) <= agora);
    if (livres.length < 2) return null;
    const a = sortear(livres);
    const combinam = livres.filter((x) => x.id !== a.id && combina(a, x));
    const b = sortear(combinam.length ? combinam : livres.filter((x) => x.id !== a.id));
    ocupadosAte.set(a.id, agora + 60 * 60_000);
    ocupadosAte.set(b.id, agora + 60 * 60_000);
    return { a, b, falas: 0, proximaEm: agora, cena: cenaDaDupla(a, b) };
  };
  // Quanto mais fria a sala, mais duplas conversando (até 3); some quando o público engrena.
  // 06/12/2026: na Glory os promotores tinham 3x mais falas que as pessoas. Agora com
  // 2 pessoas conversando já saem todos; sala vazia tem no máximo 2 duplas.
  const duplasQueASalaPede = (reais: number) => (reais === 0 ? 2 : reais === 1 ? 1 : 0);
  const animarComPromotores = async (sala: Sala, agora: number, chaveNoite: string) => {
    if (sala.anonima || guardada(sala) || sala.jogo || !SALAS_DOS_PROMOTORES.includes(sala.id)) return;
    if (SALAS_EXTRAS.includes(sala.id) && !liberadas.has(`${chaveNoite}:${sala.id}`)) return;
    // Só anima quando tem gente vendo e a conversa de verdade está fraca.
    const reais = new Set(sala.mensagens
      .filter((m) => (m.tipo === 'pessoa' || m.tipo === 'midia') && !m.autor?.id.startsWith('promotor:') && agora - Date.parse(m.criadoEm) < 5 * 60_000)
      .map((m) => m.autor?.id));
    const alvo = sala.presentes.size === 0 ? 0 : duplasQueASalaPede(reais.size);
    const duplas = duplasNaSala.get(sala.id) ?? [];
    // Sala engrenou: as duplas saem uma a uma (a mais recente primeiro).
    while (duplas.length > alvo) { const d = duplas.pop()!; ocupadosAte.set(d.a.id, agora); ocupadosAte.set(d.b.id, agora); }
    // Sala fria: chega mais uma dupla (uma por ciclo, para não entrarem todas juntas).
    if (duplas.length < alvo) {
      const nova = await formarDupla(agora);
      if (nova) { nova.proximaEm = agora + duplas.length * 25_000; duplas.push(nova); }
    }
    duplasNaSala.set(sala.id, duplas);
    // Uma fala por ciclo na sala inteira (a dupla mais atrasada fala), para o chat não virar enxurrada.
    const davez = duplas.filter((d) => d.proximaEm <= agora).sort((x, y) => x.proximaEm - y.proximaEm)[0];
    if (davez) await passoDaDupla(sala, davez, agora, chaveNoite);
  };
  const passoDaDupla = async (sala: Sala, d: Dupla, agora: number, chaveNoite: string) => {
    d.proximaEm = agora + PROMOTOR_INTERVALO_MS[0] + Math.random() * (PROMOTOR_INTERVALO_MS[1] - PROMOTOR_INTERVALO_MS[0]);
    // Depois de uma boa conversa, vão pra cabine (somem por 20 min; outra dupla pode vir).
    if (d.falas >= FALAS_ATE_A_CABINE) {
      soltarDupla(sala, d, agora + 20 * 60_000);
      publicarMsg(sala, { tipo: 'sistema', texto: `🚪 ${d.a.nome} e ${d.b.nome} foram pra cabine 🔥` });
      return;
    }
    // Na 3ª e na 7ª vez, quem é da vez solta uma foto ou vídeo da própria galeria, em
    // visualização única (abre pelo mesmo /ver de qualquer mídia da sala).
    if (d.falas === 2 || d.falas === 6) {
      const quemPosta = d.falas === 2 ? d.a : d.b;
      d.falas += 1;
      if (await postarMidiaDoPromotor(sala, quemPosta, chaveNoite)) return;
    }
    // De vez em quando, um drink entre eles (sem tokens: não é dinheiro de ninguém).
    if (d.falas === 4 || d.falas === 8) {
      const [de, para] = d.falas === 4 ? [d.a, d.b] : [d.b, d.a];
      const drinkId = sortear(Object.keys(DRINKS));
      publicarMsg(sala, { tipo: 'sistema', texto: `${DRINKS[drinkId].emoji} ${de.nome} pagou ${DRINKS[drinkId].nome} pra ${para.nome} 😏`, efeito: drinkId });
      d.falas += 1;
      return;
    }
    const [quem, outro] = d.falas % 2 === 0 ? [d.a, d.b] : [d.b, d.a];
    d.falas += 1;
    emitirParaSala(sala, 'casa.digitando', { sala: sala.id, id: autorPromotor(quem).id, nome: quem.nome });
    const texto = await falaDoPromotor(sala, quem, outro, d);
    if (!(duplasNaSala.get(sala.id) ?? []).includes(d)) return; // a sala engrenou enquanto a IA pensava
    const ultima = sala.mensagens.filter((m) => m.tipo === 'promotor' && m.autor?.id === `promotor:${outro.id}`).slice(-1)[0];
    // Com várias duplas na sala, a fala cita a mensagem do par para ficar claro com quem é.
    const outrasDuplas = (duplasNaSala.get(sala.id) ?? []).length > 1;
    const respondendo = !!ultima && (outrasDuplas || Math.random() < 0.5);
    publicarMsg(sala, {
      tipo: 'promotor', autor: autorPromotor(quem), texto,
      ...(respondendo ? { resposta: { id: ultima.id, nome: outro.nome, trecho: ultima.texto.slice(0, 80) } } : {}),
    });
  };

  const anfitrioes = (sala: Sala, texto: string, resposta?: Msg['resposta']) =>
    publicarMsg(sala, { tipo: 'anfitriao', autor: ANFITRIOES, texto, ...(resposta ? { resposta } : {}) });
  // Puxam conversa quando a sala está quieta (3 min sem gente falando), no máximo 1 vez a cada 7 min.
  const ultimoAnfitriao = new Map<string, number>();
  // Léo & Bia desligados desde 08/11/2026 (o dono achou que atrapalhavam mais que
  // ajudavam; quem anima agora são a Lola e os Promotores da Casa). O código fica para
  // religar: é só trocar para true.
  const ANFITRIOES_LIGADOS = false;
  const puxarConversa = (sala: Sala, agora: number) => {
    if (!ANFITRIOES_LIGADOS || sala.anonima || sala.jogo) return;
    const fal = falantes(sala);
    if (fal.length === 0) return;
    if (agora - (ultimoAnfitriao.get(sala.id) ?? 0) < 4 * 60_000) return;
    if (agora - Math.max(0, ...fal.map((p) => p.ultimaMsg)) < 2 * 60_000) return;
    const ultima = sala.mensagens[sala.mensagens.length - 1];
    if (ultima && (ultima.tipo === 'lola' || ultima.tipo === 'anfitriao') && agora - Date.parse(ultima.criadoEm) < 90_000) return;
    if (!lolaTemVez(sala)) return;
    ultimoAnfitriao.set(sala.id, agora);
    const alvo = sortear(fal);
    void (async () => {
      const dita = (await falaDosAnfitrioes(sala, `Puxe a conversa agora${fal.length > 1 ? ', de preferência apresentando ou provocando alguém pelo nome' : ''}.`))
        ?? sortear(ANFITRIOES_PUXAM).replace('{nome}', alvo.nome);
      anfitrioes(sala, dita);
    })();
  };
  const ultimaRespostaAnfitrioes = new Map<string, number>();
  const responderComoAnfitrioes = async (sala: Sala, p: Presente, texto: string, msgId: string) => {
    if (!ANFITRIOES_LIGADOS) return;
    const agora = Date.now();
    if (agora - (ultimaRespostaAnfitrioes.get(sala.id) ?? 0) < 8_000 || agora - (ultimaRespostaAnfitrioes.get(p.id) ?? 0) < 40_000) return;
    ultimaRespostaAnfitrioes.set(sala.id, agora);
    ultimaRespostaAnfitrioes.set(p.id, agora);
    const dita = (await falaDosAnfitrioes(sala, `${p.nome} respondeu a vocês: "${texto.slice(0, 200)}". Respondam a ${p.nome} e puxem mais alguém da sala para a conversa.`))
      ?? sortear(ANFITRIOES_RESPONDEM).replace('{nome}', p.nome);
    await new Promise((r) => setTimeout(r, 1500));
    if (!sala.presentes.has(p.id)) return;
    anfitrioes(sala, dita, { id: msgId, nome: p.nome, trecho: texto.slice(0, 80) });
  };

  // ─── Ninguém fala sozinho ───────────────────────────────────────────────────
  // A primeira fala da pessoa na sala, se ficar 1 min sem resposta, a Lola marca alguém
  // compatível para responder. Sem ninguém compatível, quem responde é o casal anfitrião.
  const OI_ESPERA_MS = 60_000;
  type OiPendente = { msgId: string; em: number; texto: string };
  const oisPendentes = new Map<string, Map<string, OiPendente>>();
  const jaFalaramNaSala = new Set<string>();
  const ultimoOiAtendido = new Map<string, number>();
  const chamadoParaResponder = new Map<string, number>();
  const registrarFalaParaOi = (sala: Sala, p: Presente, msgId: string, texto: string, respondendo: boolean) => {
    const pendentes = oisPendentes.get(sala.id);
    // Marcaram quem esperava com @: o oi foi atendido (citar a mensagem é em oiFoiRespondido).
    if (pendentes) {
      for (const [autorId, oi] of [...pendentes]) {
        const autor = sala.presentes.get(autorId);
        if (autorId !== p.id && autor && quemFoiMarcado(texto, [autor]).length > 0) pendentes.delete(autorId);
      }
    }
    const chave = `${chaveDaNoite}:${sala.id}:${p.id}`;
    if (jaFalaramNaSala.has(chave)) return;
    jaFalaramNaSala.add(chave);
    // Quem já chegou falando com alguém não está sozinho.
    if (sala.anonima || respondendo || texto.includes('@')) return;
    const lista = pendentes ?? new Map<string, OiPendente>();
    lista.set(p.id, { msgId, em: Date.now(), texto });
    oisPendentes.set(sala.id, lista);
  };
  const oiFoiRespondido = (sala: Sala, msgId: string, porQuem: string) => {
    const pendentes = oisPendentes.get(sala.id);
    if (!pendentes) return;
    for (const [autorId, oi] of [...pendentes]) if (oi.msgId === msgId && autorId !== porQuem) pendentes.delete(autorId);
  };
  const atenderOisSemResposta = async (sala: Sala, agora: number) => {
    const pendentes = oisPendentes.get(sala.id);
    if (!pendentes?.size) return;
    for (const [autorId, oi] of [...pendentes]) {
      if (agora - oi.em < OI_ESPERA_MS) continue;
      const autor = sala.presentes.get(autorId);
      if (!autor || !sala.mensagens.some((m) => m.id === oi.msgId) || agora - oi.em > 4 * 60_000) { pendentes.delete(autorId); continue; }
      // Um por vez, para a Lola não encher a sala (e nunca logo depois de outra fala dela).
      if (agora - (ultimoOiAtendido.get(sala.id) ?? 0) < 45_000 || roboFoiOUltimo(sala)) return;
      pendentes.delete(autorId);
      ultimoOiAtendido.set(sala.id, agora);
      const ordem = ordenarParaResponder(autor, falantes(sala), procuraAceita, agora, (id) => chamadoParaResponder.get(id) ?? 0);
      let parceiro: Presente | null = null;
      for (const c of ordem) if (!(await bloqueados(autor.id, c.id))) { parceiro = c; break; }
      if (!parceiro) {
        if (ANFITRIOES_LIGADOS) void responderComoAnfitrioes(sala, autor, oi.texto, oi.msgId);
        else lolaExtra(sala, `@${autor.nome}, oi! 😏 A pista tá esquentando, fica por aqui que já já chega gente pra conversar com você 🔥`);
        return;
      }
      chamadoParaResponder.set(parceiro.id, agora);
      const deOnde = autor.cidade && autor.cidade === parceiro.cidade ? ` também é de ${autor.cidade} e`
        : autor.uf && autor.uf === parceiro.uf ? ` também é de ${autor.uf} e` : '';
      const resposta = { id: oi.msgId, nome: autor.nome, trecho: oi.texto.slice(0, 80) };
      lolaReservada(sala, [parceiro.id], { texto: `💘 @${parceiro.nome}, ${autor.nome}${deOnde} puxou papo aqui. Responde aí 😏`, resposta });
      // Quem puxou papo sabe que não ficou no vácuo.
      lolaReservada(sala, [autor.id], { texto: `💘 Chamei @${parceiro.nome} pra responder você 😏`, resposta });
      return;
    }
  };

  // ─── Ponte por cidade (06/12/2026) ─────────────────────────────────────────
  // "Sou de X, alguém perto? 📍" aparecia ~50 vezes por noite sem resposta. Na hora,
  // a Lola marca até 2 pessoas da sala da mesma cidade (ou, sem ninguém, do mesmo estado).
  const PEDE_GENTE_PERTO = /\bsou de\b|algu[eé]m (de )?perto|tem algu[eé]m d[eaio]s? |📍/i;
  const pontesFeitas = new Set<string>();
  const ponteDaCidade = async (sala: Sala, autor: Presente, msgId: string, texto: string) => {
    if (sala.anonima || !PEDE_GENTE_PERTO.test(texto) || (!autor.cidade && !autor.uf)) return false;
    const chave = `${chaveDaNoite}:${autor.id}`;
    if (pontesFeitas.has(chave)) return false;
    const outros = falantes(sala).filter((o) => o.id !== autor.id && o.pulseira !== 'vermelha' && procuraAceita(autor, o) && procuraAceita(o, autor));
    const daCidade = autor.cidade ? outros.filter((o) => o.cidade === autor.cidade && o.uf === autor.uf) : [];
    const doEstado = autor.uf ? outros.filter((o) => o.uf === autor.uf && !daCidade.includes(o)) : [];
    const lista = (daCidade.length ? daCidade : doEstado).sort((a, b) => b.ultimaMsg - a.ultimaMsg);
    const escolhidos: Presente[] = [];
    for (const o of lista) {
      if (escolhidos.length >= 2) break;
      if (!(await bloqueados(autor.id, o.id))) escolhidos.push(o);
    }
    if (!escolhidos.length) return false;
    pontesFeitas.add(chave);
    const lugar = daCidade.length ? autor.cidade : autor.uf;
    const nomes = escolhidos.map((o) => `@${o.nome}`).join(' e ');
    lolaReservada(sala, [autor.id, ...escolhidos.map((o) => o.id)], {
      texto: `📍 ${nomes} ${escolhidos.length > 1 ? 'também são' : 'também é'} de ${lugar}! ${autor.nome} tá procurando gente perto, puxa papo 😏`,
      resposta: { id: msgId, nome: autor.nome, trecho: texto.slice(0, 80) },
    });
    // A ponte já atendeu: o "oi sem resposta" não precisa chamar mais ninguém.
    oisPendentes.get(sala.id)?.delete(autor.id);
    return true;
  };

  // ─── Lola casamenteira: apresenta casais (e mulheres) que combinam ────────
  const apresentados = new Set<string>();
  const ultimaApresentacao = new Map<string, number>();
  const apresentarPar = async (sala: Sala, agora: number, chaveNoite: string) => {
    if (sala.anonima || agora - (ultimaApresentacao.get(sala.id) ?? 0) < 6 * 60_000 || roboFoiOUltimo(sala)) return;
    // Homem entra também, mas só se o outro lado procura esse perfil (procuraAceita abaixo).
    const cand = [...sala.presentes.values()].filter((p) => p.podeFalar && p.pulseira !== 'vermelha' && agora - p.entrouEm > 2 * 60_000);
    let melhor: { a: Presente; b: Presente; pontos: number } | null = null;
    for (let i = 0; i < cand.length; i++) {
      for (let j = i + 1; j < cand.length; j++) {
        const a = cand[i]; const b = cand[j];
        if (!procuraAceita(a, b) || !procuraAceita(b, a)) continue;
        if (apresentados.has([chaveNoite, ...[a.id, b.id].sort()].join(':'))) continue;
        const pontos = (a.cidade && a.cidade === b.cidade ? 3 : 0) + (a.uf && a.uf === b.uf ? 2 : 0)
          + (a.pulseira && a.pulseira === b.pulseira ? 1 : 0) + (combinaCom(a, b) ? 6 : 0) + Math.random();
        if (!melhor || pontos > melhor.pontos) melhor = { a, b, pontos };
      }
    }
    if (!melhor) return;
    if (await bloqueados(melhor.a.id, melhor.b.id)) { apresentados.add([chaveNoite, ...[melhor.a.id, melhor.b.id].sort()].join(':')); return; }
    const { a, b } = melhor;
    apresentados.add([chaveNoite, ...[a.id, b.id].sort()].join(':'));
    ultimaApresentacao.set(sala.id, agora);
    // A Lola diz que combinam, mas não conta a vontade de ninguém para a sala.
    const motivo = combinaCom(a, b) ? `vocês querem a mesma sacanagem hoje 🔥 Toquem na foto um do outro pra ver o que é`
      : a.cidade && a.cidade === b.cidade ? `vocês são de ${a.cidade}`
      : a.uf && a.uf === b.uf ? `os dois são de ${a.uf}`
      : a.pulseira && a.pulseira === b.pulseira ? `os dois estão de pulseira ${PULSEIRAS[a.pulseira]}`
      : b.cat === 'mulher' || a.cat === 'mulher' ? 'tô sentindo uma química aqui'
      : 'casal com casal combina 😏';
    lolaReservada(sala, [a.id, b.id], { texto: `💘 @${a.nome}, já conhece @${b.nome}? ${motivo}… puxa papo, manda um oi 😈` });
  };

  // Pulseira vermelha = "só olhando": nunca é sorteada para desafio, duelo ou match.
  const brincantes = (sala: Sala) => [...sala.presentes.values()].filter((p) => p.podeFalar && p.querBrincar && p.pulseira !== 'vermelha' && !p.semSinal);
  const falantes = (sala: Sala) => [...sala.presentes.values()].filter((p) => p.podeFalar);

  const bloqueados = async (a: string, b: string) => !!(await db.queryOne(
    'SELECT 1 AS x FROM blocks WHERE (blocker_user_id = ? AND blocked_user_id = ?) OR (blocker_user_id = ? AND blocked_user_id = ?) LIMIT 1',
    [a, b, b, a],
  ));

  const contatoPermitido = async (res: express.Response, de: string, para: string) => {
    const message = await deps.motivoContatoBloqueado(de, para);
    if (!message) return true;
    res.status(403).json({ error: 'message_not_allowed', message });
    return false;
  };
  const registrarIniciativa = async (de: string, para: string, referencia: string = randomUUID()) => {
    if (de === para) return;
    await db.run("INSERT INTO casa_eventos (id, noite, sala, tipo, user_id, outro_id, created_at) VALUES (?, ?, NULL, 'contato_iniciado', ?, ?, ?) ON CONFLICT(id) DO NOTHING", [`contato:${referencia}:${de}`, chaveDaNoite, de, para, new Date().toISOString()]);
    await db.persist();
  };

  // Salão chama a turma para a sala quente mais animada (no máximo a cada 20 min).
  let ultimaChamadaDoSalao = 0;
  const chamarParaSalaQuente = (salao: Sala) => {
    if (Date.now() - ultimaChamadaDoSalao < 20 * 60_000 || Math.random() > 0.35) return;
    const quentes = [...salas.values()]
      .filter((s) => s.id in CHAMADAS_PARA_SALA && !guardada(s) && !(SALAS_EXTRAS.includes(s.id) && !liberadas.has(`${chaveDaNoite}:${s.id}`)))
      .filter((s) => falantes(s).length >= 3)
      .sort((a, b) => falantes(b).length - falantes(a).length);
    if (!quentes[0]) return;
    ultimaChamadaDoSalao = Date.now();
    lola(salao, sortear(CHAMADAS_PARA_SALA[quentes[0].id as SalaTematica]));
  };

  // 22/11/2026: em 21/11 o Salão ficou 16 min sem ninguém falar (00h35-00h51) enquanto o
  // Cuckold e a Suruba bombavam, e a chamada antiga só saía junto com brincadeira (que
  // não começa em sala parada). Agora: Salão sem fala de gente há 4 min, com gente lá
  // dentro, e outra sala com conversa rolando: a Lola chama no Salão e cada um que pode
  // entrar lá recebe o aviso com o botão "Ir". No máximo a cada 15 min.
  let ultimaLevadaDoSalao = 0;
  const podeIrPara = (destino: Sala, cat: Presente['cat']) => {
    if (cat !== 'homem') return true;
    if (destino.semHomens || destino.id === 'glory') return false;
    return destino.homensLivres || contagem(destino).homem < limiteDeHomens(destino);
  };
  const levarSalaoProFogo = (agora: number, noite: { chave: string; forcada: boolean; portugal?: boolean }) => {
    const salao = salas.get('salao');
    if (!salao || agora - ultimaLevadaDoSalao < 15 * 60_000) return;
    const noSalao = falantes(salao);
    if (noSalao.length === 0 || falasDeGenteRecentes(salao, 4 * 60_000) > 0) return;
    const destino = [...salas.values()]
      .filter((x) => x.id !== 'salao' && !x.anonima && !guardada(x) && !trancada(x, noite))
      .map((x) => ({ x, falas: falasDeGenteRecentes(x, 5 * 60_000) }))
      .filter((d) => d.falas >= 6 && falantes(d.x).length >= 3)
      .sort((a, b) => b.falas - a.falas)[0]?.x;
    if (!destino) return;
    ultimaLevadaDoSalao = agora;
    const nome = `${destino.emoji} ${destino.nome}`;
    const n = falantes(destino).length;
    // Mensagem na sala só quando todo mundo do Salão pode ir (senão vira frustração).
    if (noSalao.every((x) => podeIrPara(destino, x.cat))) {
      lola(salao, `🔥 A festa agora está no ${nome}! Tem ${n} pessoas conversando lá. Bora? 😈`);
    }
    let chamados = 0;
    for (const x of [...noSalao]) {
      if (!podeIrPara(destino, x.cat)) continue;
      chamados++;
      emitirPara(x.id, 'casa.chamada.sala', { sala: destino.id, nome, pessoas: n });
    }
    console.log(`[casa] Salão parado: chamou ${chamados} pessoa(s) para ${destino.id}`);
  };

  const iniciarJogo = async (sala: Sala, forcado?: string) => {
    if (sala.iniciando) return;
    sala.iniciando = true;
    try {
      if (sala.id === 'salao' && !forcado) chamarParaSalaQuente(sala);
      const pessoas = brincantes(sala);
      const opcoes: Array<{ tipo: string; peso: number }> = [
        { tipo: 'eu_nunca', peso: 25 },
        { tipo: 'enquete', peso: 20 },
        { tipo: 'pergunta', peso: 15 },
        { tipo: 'quiz', peso: 10 },
        { tipo: 'vd', peso: pessoas.length >= 1 ? 22 : 0 },
        { tipo: 'match', peso: pessoas.length >= 2 ? 12 : 0 },
        // Desafios com câmera: os que mais esquentam a sala.
        { tipo: 'foto', peso: pessoas.length >= 1 ? 18 : 0 },
        // 22/12/2026: os duelos de foto terminavam em W.O.; a maior parte virou duelo de um toque.
        { tipo: 'duelo', peso: pessoas.length >= 2 && falantes(sala).length >= 3 ? 4 : 0 },
        { tipo: 'duelo_toque', peso: pessoas.length >= 2 && falantes(sala).length >= 3 ? 16 : 0 },
        { tipo: 'relampago', peso: falantes(sala).length >= 2 ? 12 : 0 },
      ];
      const totalPeso = opcoes.reduce((s, o) => s + o.peso, 0);
      let r = Math.random() * totalPeso;
      let tipo = 'eu_nunca';
      for (const o of opcoes) { if ((r -= o.peso) <= 0) { tipo = o.tipo; break; } }
      if (forcado) tipo = forcado;

      const agora = Date.now();
      if (tipo === 'eu_nunca') {
        const texto = (Math.random() < 0.35 ? await itemDaIa(sala, 'eu_nunca', pacoteDa(sala)?.euNunca ?? EU_NUNCA) : null) ?? itemDoBanco(sala, EU_NUNCA, 'en', undefined, 'euNunca');
        sala.jogo = { id: randomUUID(), tipo: 'eu_nunca', texto, opcoes: ['🔥 Já fiz', '😇 Nunca fiz'], votos: new Map(), fimEm: agora + 90_000 };
        lola(sala, `🍷 EU NUNCA… ${texto.replace(/^eu nunca\s*/i, '')}\nToquem no botão: quem já fez assume 🔥`);
      } else if (tipo === 'enquete') {
        const { lista: enquetes, prefixo: pre } = usarPacote(sala, 'enquetes', ENQUETES, 'eq');
        const muitoQuente = permiteMuitoQuente(sala);
        const pode = enquetes.map((e, i) => ({ e, chave: `${pre}${i}` })).filter(({ e }) => e.n === 'quente' || muitoQuente);
        let livres = pode.filter(({ chave }) => !sala.usados.has(chave));
        if (livres.length === 0) { pode.forEach(({ chave }) => sala.usados.delete(chave)); livres = pode; }
        const { e, chave } = sortear(livres);
        sala.usados.add(chave);
        sala.jogo = { id: randomUUID(), tipo: 'enquete', texto: e.t, opcoes: e.o, votos: new Map(), fimEm: agora + 180_000 };
        lola(sala, `📊 ENQUETE: ${e.t}`);
      } else if (tipo === 'quiz') {
        const livres = QUIZ.map((x, i) => ({ x, chave: `qz${i}` })).filter(({ chave }) => !sala.usados.has(chave));
        const { x, chave } = livres.length > 0 ? sortear(livres) : { x: sortear(QUIZ), chave: '' };
        if (chave) sala.usados.add(chave);
        sala.jogo = { id: randomUUID(), tipo: 'quiz', texto: x.t, opcoes: x.o, correta: x.c, votos: new Map(), fimEm: agora + 60_000 };
        lola(sala, `🎓 QUIZ LIBERAL: ${x.t}\nQuem acertar primeiro ganha +3 tokens!`);
      } else if (tipo === 'pergunta') {
        const texto = (Math.random() < 0.35 ? await itemDaIa(sala, 'pergunta', pacoteDa(sala)?.perguntas ?? PERGUNTAS_QUENTES) : null) ?? itemDoBanco(sala, PERGUNTAS_QUENTES, 'pq', undefined, 'perguntas');
        lola(sala, `🔥 ${texto}`);
        sala.jogo = null;
        sala.proximoJogoEm = agora + INTERVALO_JOGO_MS();
        return;
      } else if (tipo === 'vd') {
        const alvo = sortear(pessoas);
        sala.jogo = { id: randomUUID(), tipo: 'vd', alvoId: alvo.id, alvoNome: alvo.nome, fimEm: agora + 75_000 };
        lola(sala, `🎲 VERDADE OU DESAFIO! A roleta parou em ${alvo.nome}… Verdade, desafio ou passa? 😈`);
      } else if (tipo === 'match') {
        let par: [Presente, Presente] | null = null;
        // Primeiro quem tem vontades que se completam; sem ninguém assim, vale o que procuram.
        for (const soQuemCombina of [true, false]) {
          if (par) break;
          for (const a of embaralhar(pessoas)) {
            for (const b of embaralhar(pessoas)) {
              if (a.id >= b.id) continue;
              if (a.cat === 'homem' && b.cat === 'homem') continue;
              if (soQuemCombina && !combinaCom(a, b)) continue;
              if (!procuraAceita(a, b) || !procuraAceita(b, a)) continue;
              if (await bloqueados(a.id, b.id)) continue;
              par = [a, b];
              break;
            }
            if (par) break;
          }
        }
        if (!par) { sala.iniciando = false; sala.proximoJogoEm = agora + 30_000; return; }
        const [a, b] = par;
        sala.jogo = { id: randomUUID(), tipo: 'match', aId: a.id, aNome: a.nome, bId: b.id, bNome: b.nome, respostas: new Map(), fimEm: agora + 90_000 };
        lola(sala, `💘 MATCH ÀS CEGAS: ${a.nome} e ${b.nome}, vocês combinam no que procuram! Topam ir pra cabine? Só abre se os dois aceitarem 🚪`);
      } else if (tipo === 'foto') {
        const alvo = sortear(pessoas);
        const tema = itemDoBanco(sala, TEMAS_FOTO, 'fo', alvo.cat, 'foto').replace('{nome}', alvo.nome);
        sala.jogo = { id: randomUUID(), tipo: 'foto', alvoId: alvo.id, alvoNome: alvo.nome, tema, fimEm: agora + 150_000 };
        lola(sala, `📸 DESAFIO DA FOTO! ${tema}\nVocê tem 2 minutos e meio. Cumpriu, ganha +5 tokens. Não quer? Toca em "Passo" 😉`);
      } else if (tipo === 'duelo' || tipo === 'duelo_toque') {
        // De preferência dois do mesmo tipo de perfil (casal x casal, mulher x mulher).
        const embaralhados = embaralhar(pessoas);
        let par: [Presente, Presente] | null = null;
        for (const a of embaralhados) {
          const b = embaralhados.find((x) => x.id !== a.id && x.cat === a.cat);
          if (b) { par = [a, b]; break; }
        }
        if (!par) par = [embaralhados[0], embaralhados[1]];
        const [a, b] = par;
        if (tipo === 'duelo_toque') {
          const pergunta = itemDoBanco(sala, TEMAS_DUELO_TOQUE, 'dt');
          sala.jogo = { id: randomUUID(), tipo: 'duelo', semFoto: true, aId: a.id, aNome: a.nome, bId: b.id, bNome: b.nome, tema: pergunta, fase: 'votacao', enviados: new Set(), votos: new Map(), fimEm: agora + 90_000 };
          lola(sala, `🔥 DUELO DE UM TOQUE: ${a.nome} x ${b.nome}! ${pergunta}\nÉ só tocar no nome. Quem vencer é Rei/Rainha da Noite 👑 e cada voto vale ${PONTOS_VOTO} pontos`);
          avisarJogo(sala);
          return;
        }
        const tema = itemDoBanco(sala, TEMAS_DUELO, 'du');
        sala.jogo = { id: randomUUID(), tipo: 'duelo', aId: a.id, aNome: a.nome, bId: b.id, bNome: b.nome, tema, fase: 'fotos', enviados: new Set(), votos: new Map(), fimEm: agora + 180_000 };
        lola(sala, `🔥 DUELO: ${a.nome} x ${b.nome}! Tema: ${tema} (sem rosto). Mandem a foto pela câmera em até 3 minutos. Depois a sala vota em quem foi mais quente, e quem ganhar vira Rei/Rainha da Noite 👑 + 10 tokens`);
      } else if (tipo === 'relampago') {
        const { lista: relampagos, prefixo: preRe } = usarPacote(sala, 'relampago', TEMAS_RELAMPAGO, 're');
        const muitoQuenteRe = permiteMuitoQuente(sala);
        const pode = relampagos.map((t, i) => ({ t, chave: `${preRe}${i}` }))
          .filter(({ t }) => t.n === 'quente' || muitoQuenteRe)
          .filter(({ t }) => t.quem === 'todos' || falantes(sala).some((p) => p.cat === 'casal'));
        let livres = pode.filter(({ chave }) => !sala.usados.has(chave));
        if (livres.length === 0) { pode.forEach(({ chave }) => sala.usados.delete(chave)); livres = pode; }
        if (livres.length === 0) { sala.proximoJogoEm = agora + 30_000; return; }
        const { t, chave } = sortear(livres);
        sala.usados.add(chave);
        sala.jogo = { id: randomUUID(), tipo: 'relampago', tema: t.t, quem: t.quem, vencedor: null, cumpriram: new Set(), fimEm: agora + 180_000 };
        lola(sala, `⚡ DESAFIO RELÂMPAGO pra sala toda! ${t.t}. Vale a câmera ao vivo, 3 minutos. Bora! 😈`);
      }
      avisarJogo(sala);
    } finally {
      sala.iniciando = false;
    }
  };

  const encerrarJogo = async (sala: Sala, motivo: 'tempo' | 'fim') => {
    const j = sala.jogo;
    if (!j) return;
    sala.jogo = null;
    sala.proximoJogoEm = Date.now() + INTERVALO_JOGO_MS();
    if (j.tipo === 'enquete' || j.tipo === 'eu_nunca') {
      const total = j.votos.size;
      if (total === 0) {
        lola(sala, 'Ninguém votou? Tô vendo vocês aí só espiando 👀');
      } else {
        const linhas = j.opcoes.map((o, i) => {
          const n = [...j.votos.values()].filter((v) => v === i).length;
          return `${o}: ${Math.round((n / total) * 100)}% (${n})`;
        });
        lola(sala, `Resultado 👇\n${linhas.join('\n')}\n${sortear(COMENTARIOS_RESULTADO)}`);
      }
    } else if (j.tipo === 'quiz' && motivo === 'tempo') {
      lola(sala, `⏰ Ninguém acertou! A resposta era: ${j.opcoes[j.correta]}`);
    } else if (j.tipo === 'vd' && motivo === 'tempo') {
      lola(sala, sortear(FUGIU).replace('{nome}', j.alvoNome));
    } else if (j.tipo === 'match' && motivo === 'tempo') {
      lola(sala, 'O match às cegas ficou pra próxima 😉 Mas a cabine continua aberta pra quem quiser chamar.');
    } else if (j.tipo === 'foto' && motivo === 'tempo') {
      lola(sala, `${j.alvoNome} amarelou no desafio da foto 🙈 Fica pra próxima!`);
    } else if (j.tipo === 'relampago') {
      lola(sala, j.vencedor
        ? `⚡ Fim do relâmpago! ${j.vencedor.nome} foi o primeiro e levou +10 tokens. ${j.cumpriram.size > 1 ? `${j.cumpriram.size} pessoas cumpriram, abram as fotos (1 vez) 🔥` : ''}`
        : '⚡ Ninguém teve coragem no relâmpago desta vez 😏');
    } else if (j.tipo === 'palco') {
      if (motivo === 'tempo') virarFaseDoPalco(sala, j);
    } else if (j.tipo === 'duelo' && j.semFoto) {
      const a = [...j.votos.values()].filter((v) => v === 'a').length;
      const b = j.votos.size - a;
      if (j.votos.size === 0) lola(sala, `Ninguém votou em ${j.aNome} x ${j.bNome}? Tô vendo vocês aí só espiando 👀`);
      else {
        for (const id of [j.aId, j.bId]) pontuar(id, 5, 'duelo_participou');
        if (a === b) lola(sala, `🔥 Deu empate entre ${j.aNome} e ${j.bNome}! A sala quer os dois 😈`);
        else {
          const venc = a > b ? { id: j.aId, nome: j.aNome, n: a } : { id: j.bId, nome: j.bNome, n: b };
          // Sem foto não tem prêmio em tokens: só a coroa e os pontos.
          reisDaNoite.set(venc.id, chaveDaNoite);
          registrarEvento(sala.id, 'rei', venc.id);
          pontuar(venc.id, PONTOS_DUELO_TOQUE, 'duelo_toque_venceu');
          lola(sala, `👑 ${venc.nome} venceu com ${venc.n} voto${venc.n === 1 ? '' : 's'} e é Rei/Rainha da Noite! Quem vai provar? 😈`);
          avisarPresentes(sala);
        }
      }
    } else if (j.tipo === 'duelo') {
      if (j.fase === 'fotos' && j.enviados.size < 2) {
        const so = j.enviados.has(j.aId) ? { id: j.aId, nome: j.aNome } : j.enviados.has(j.bId) ? { id: j.bId, nome: j.bNome } : null;
        if (so) await coroar(sala, so.id, so.nome, j.id, 'venceu o duelo por W.O.');
        else lola(sala, `${j.aNome} e ${j.bNome} fugiram do duelo 🙈`);
      } else if (j.fase === 'votacao') {
        const a = [...j.votos.values()].filter((v) => v === 'a').length;
        const b = [...j.votos.values()].filter((v) => v === 'b').length;
        if (a === b) lola(sala, `🔥 Empate no duelo (${a} x ${b})! Os dois mandaram muito bem 😈`);
        else {
          const venc = a > b ? { id: j.aId, nome: j.aNome } : { id: j.bId, nome: j.bNome };
          await coroar(sala, venc.id, venc.nome, j.id, `venceu o duelo por ${Math.max(a, b)} x ${Math.min(a, b)}`);
        }
      }
    }
    avisarJogo(sala);
  };

  const coroar = async (sala: Sala, userId: string, nome: string, jogoId: string, como: string) => {
    reisDaNoite.set(userId, chaveDaNoite);
    registrarEvento(sala.id, 'rei', userId);
    pontuar(userId, 30, 'duelo_venceu');
    lola(sala, `👑 ${nome} ${como} e é Rei/Rainha da Noite! +10 tokens 🔥`);
    void deps.premiar(userId, 'casa_duelo', `casa-duelo-${jogoId}`).catch(() => {});
    avisarPresentes(sala);
  };

  // Revelação (foto extra paga com tokens) DESLIGADA em 14/11/2026, pedido do
  // dono: ninguém mais é liberado a mandar, e as antigas abrem sem cobrar.
  const liberarRevelacao = (_sala: Sala, _p: Presente) => {};

  // ─── Cabine: conversa a dois, já aceita (sem passar por Pedidos) ──────────
  const abrirCabine = async (a: string, b: string): Promise<string | null> => {
    if (await bloqueados(a, b)) return null;
    const par = [a, b].sort((x, y) => x.localeCompare(y));
    const agoraIso = new Date().toISOString();
    await db.run(
      db.mode === 'pg'
        ? 'INSERT INTO conversations (id, user_a_id, user_b_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING'
        : 'INSERT OR IGNORE INTO conversations (id, user_a_id, user_b_id, created_at) VALUES (?, ?, ?, ?)',
      [randomUUID(), par[0], par[1], agoraIso],
    );
    const conv = (await db.queryOne('SELECT id FROM conversations WHERE user_a_id = ? AND user_b_id = ?', [par[0], par[1]])) as any;
    if (!conv?.id) return null;
    // Se era um pedido pendente, os dois aceitaram na Casa: vira conversa normal.
    await db.run('UPDATE conversations SET pedido_aceito_em = COALESCE(pedido_aceito_em, ?), pedido_recusado_em = NULL WHERE id = ? AND pedido_para IS NOT NULL', [agoraIso, String(conv.id)]);
    await db.persist();
    registrarEvento(null, 'cabine', a, b);
    return String(conv.id);
  };

  // ─── Relógio da Casa: presença, jogos, fechamento e aviso da abertura ─────────
  const avisosEnviados = new Set<string>();
  let noiteAnterior: string | null = null;
  let sinoDaCasaPendente = true;
  let ultimaLimpeza = '';
  let noiteParaResumo: string | null = null;
  const resumoMeiaNoite = new Set<string>();
  const showAvisado = new Set<string>();
  const showFeito = new Set<string>();
  const lembreteDestaque = new Set<string>();

  // ─── Destaque da Semana ────────────────────────────────────────────────
  let destaquesLidosEm = 0;
  const lerDestaques = async () => {
    if (Date.now() - destaquesLidosEm < 5 * 60_000) return;
    destaquesLidosEm = Date.now();
    const linhas = (await db.queryAll('SELECT user_id, ate FROM casa_campeoes WHERE ate > ?', [new Date().toISOString()])) as any[];
    destaquesAtuais.clear();
    for (const l of linhas) destaquesAtuais.set(String(l.user_id), Date.parse(String(l.ate)));
  };
  let apuradoEm = 0;
  const apurarDestaques = async (forcar = false) => {
    if (!forcar && Date.now() - apuradoEm < 5 * 60_000) return;
    apuradoEm = Date.now();
    const feitas = new Set(((await db.queryAll("SELECT key FROM system_settings WHERE key LIKE 'casa_destaque:%'", [])) as any[]).map((r) => String(r.key).slice('casa_destaque:'.length)));
    const semanas = ((await db.queryAll('SELECT DISTINCT semana FROM casa_votos', [])) as any[]).map((r) => String(r.semana)).filter((s) => !feitas.has(s));
    for (const semana of semanas) {
      if (Date.now() < semanaFechouEm(semana)) continue;
      // Marca antes de pagar: se o servidor cair no meio, ninguém recebe duas vezes.
      await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING', [`casa_destaque:${semana}`, '1', new Date().toISOString()]);
      const votos = (await db.queryAll('SELECT categoria, candidato_id, COUNT(*) AS n FROM casa_votos WHERE semana = ? GROUP BY categoria, candidato_id', [semana])) as any[];
      const ate = new Date(Date.now() + DESTAQUE_DIAS * 86_400_000).toISOString();
      for (const v of apurar(votos)) {
        await db.run('INSERT INTO casa_campeoes (semana, categoria, user_id, votos, tokens, ate, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
          [semana, v.categoria, v.userId, v.votos, DESTAQUE_TOKENS, ate, new Date().toISOString()]);
        await db.run('UPDATE users SET casa_destaque_categoria = ?, casa_destaque_ate = ? WHERE id = ?', [v.categoria, ate, v.userId]);
        await deps.creditar(v.userId, DESTAQUE_TOKENS, 'casa_destaque', `casa-destaque-${semana}-${v.categoria}`).catch((e) => console.error('[casa] destaque tokens', e));
        void deps.push(v.userId, { title: `👑 Você é ${NOME_DO_DESTAQUE[v.categoria]} d'A Casa!`, body: `${v.votos} votos. A coroa fica 7 dias no seu perfil e você ganhou ${DESTAQUE_TOKENS} tokens 🔥`, url: '/casa', tag: 'casa-destaque' }).catch(() => {});
        console.log(`[casa] destaque ${semana} ${v.categoria}: ${v.userId} (${v.votos} votos)`);
      }
      await db.persist();
      destaquesLidosEm = 0;
    }
    await lerDestaques();
  };
  const destaquesPublicos = async () => {
    const linhas = (await db.queryAll(
      `SELECT c.categoria, c.user_id, c.votos, u.name,
              (SELECT filename FROM media WHERE user_id = u.id AND is_main = 1 AND is_private = 0 ORDER BY created_at DESC LIMIT 1) AS foto
         FROM casa_campeoes c JOIN users u ON u.id = c.user_id WHERE c.ate > ? ORDER BY c.categoria`,
      [new Date().toISOString()],
    )) as any[];
    return linhas.map((l) => ({ categoria: String(l.categoria), titulo: NOME_DO_DESTAQUE[l.categoria as CategoriaDestaque], id: String(l.user_id), nome: nomeNaCasa(l.name), avatar: l.foto ? `/uploads/${l.foto}` : null, votos: Number(l.votos) }));
  };
  const espiouHoje = new Set<string>();
  // Pico de gente ao mesmo tempo na noite (vai para o painel de negócio).
  const picoDaNoite = new Map<string, number>();
  const tick = async () => {
    await conferirGastoDoVivo().catch((err) => console.error('[ao-vivo] conta do gasto', err));
    const agora = Date.now();
    const noite = await noiteAtual();
    chaveDaNoite = noite?.chave ?? '';
    await atualizarTema(noite).catch(() => {});
    if (noite) {
      let agoraNaCasa = 0;
      for (const sl of salas.values()) agoraNaCasa += sl.presentes.size + sl.espiando.size;
      if (agoraNaCasa > (picoDaNoite.get(noite.chave) ?? 0)) {
        picoDaNoite.set(noite.chave, agoraNaCasa);
        void db.run('DELETE FROM system_settings WHERE key = ?', [`casa_pico:${noite.chave}`])
          .then(() => db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [`casa_pico:${noite.chave}`, String(agoraNaCasa), new Date().toISOString()]))
          .catch(() => {});
      }
    }
    for (const sala of salas.values()) {
      let mudou = false;
      for (const [id, p] of sala.presentes) {
        // O app parou de avisar: a saída de verdade foi no último aviso, não agora.
        // Quem só saiu da tela e não voltou conta como saída (não como queda de conexão).
        const situacao = situacaoSemSinal(agora - p.ultimoPing);
        if (situacao === 'sair') { sala.presentes.delete(id); registrarEvento(sala.id, p.foraDaTela ? 'saiu' : 'caiu', id, null, p.ultimoPing); mudou = true; }
        else if (situacao === 'ausente' && !p.semSinal) { p.semSinal = true; mudou = true; }
      }
      for (const [id, t] of sala.espiando) {
        if (agora - t > PING_EXPIRA_MS) { sala.espiando.delete(id); mudou = true; }
      }
      if (mudou) avisarPresentes(sala);
      if (!noite) {
        if (sala.id === 'salao') void apurarDestaques().catch((e) => console.error('[casa] destaque', e));
        if (sala.presentes.size > 0 || sala.espiando.size > 0) {
          lola(sala, `A Casa fechou por hoje 🌙 Obrigada pela noite! ${HORARIO_DA_CASA}, tem mais.`);
          emitirParaSala(sala, 'casa.fechou', { sala: sala.id });
          for (const id of sala.presentes.keys()) registrarEvento(sala.id, 'fechou', id);
          sala.presentes.clear();
          sala.espiando.clear();
        }
        sala.jogo = null;
        sala.proximoPalcoEm = null;
        sala.mensagens = [];
        sala.usados.clear();
        sala.fila = [];
        sala.convocado = null;
        continue;
      }
      // Fila de espera dos homens: abriu vaga, chama o primeiro (3 min de prioridade).
      if (sala.convocado && agora > sala.convocado.ate) sala.convocado = null;
      const proximo = !sala.convocado && sala.fila.length > 0 && contagem(sala).homem < limiteDeHomens(sala)
        ? sala.fila[0] : undefined;
      if (proximo) {
        sala.fila = sala.fila.filter((id) => id !== proximo);
        sala.convocado = { userId: proximo, ate: agora + 3 * 60_000 };
        emitirPara(proximo, 'casa.vaga', { sala: sala.id, nome: sala.nome });
        void deps.push(proximo, { title: `🔥 Abriu vaga no ${sala.nome}!`, body: 'Sua vez na fila d\'A Casa: você tem 3 minutos para entrar.', url: '/casa', tag: 'casa-vaga' }).catch(() => {});
      }
      // Show da Meia-Noite: aviso às 23h55 e, à meia-noite, o desafio mais quente da noite.
      const br = agoraBrasilia();
      const minuto = new Date().getUTCMinutes();
      const chaveShow = `${noite.chave}:${sala.id}`;
      if (br.hora === 23 && minuto >= 55 && !showAvisado.has(chaveShow) && !guardada(sala)) {
        showAvisado.add(chaveShow);
        lola(sala, '🎆 Daqui a 5 minutos começa o SHOW DA MEIA-NOITE! Marquem "Quero brincar" e não saiam daqui 😈');
      }
      // 00h45: lembrete da votação do Destaque da Semana (uma vez por sala na noite).
      if (br.hora === 0 && minuto >= 45 && !noite.forcada && !lembreteDestaque.has(chaveShow) && falantes(sala).length >= 3 && !guardada(sala)) {
        lembreteDestaque.add(chaveShow);
        lola(sala, `👑 Votação do Destaque da Semana! Toque no 🏆 lá em cima e vote no homem, na mulher e no casal mais gostosos da noite. Quem ganhar fica 7 dias com a coroa no perfil e leva ${DESTAQUE_TOKENS} tokens 🔥`);
      }
      // Esposa já no palco: o show espera ela terminar.
      const palcoOcupado = sala.jogo?.tipo === 'palco' && sala.jogo.fase !== 'convite';
      if (br.hora === 0 && !showFeito.has(chaveShow) && !palcoOcupado && falantes(sala).length >= 2) {
        showFeito.add(chaveShow);
        if (sala.jogo) await encerrarJogo(sala, 'fim');
        lola(sala, '🎆🎆 SHOW DA MEIA-NOITE! As luzes baixaram… é agora que a Casa esquenta de verdade 🔥');
        if (temPalco(sala)) abrirPalco(sala);
        else await iniciarJogo(sala, brincantes(sala).length >= 2 && falantes(sala).length >= 3 ? 'duelo_toque' : 'relampago');
      }
      incentivarExibicao(sala, agora);
      if (sala.jogo && agora >= sala.jogo.fimEm) await encerrarJogo(sala, 'tempo');
      // O palco tem relógio próprio: abre mesmo com a conversa rolando (é o que o Cuckold mais gosta).
      if (sala.jogo?.tipo === 'palco' && !sala.jogo.aberto && agora >= sala.jogo.abreEm) { sala.jogo.aberto = true; avisarJogo(sala); }
      if (temPalco(sala)) {
        sala.proximoPalcoEm ??= agora + PALCO_PRIMEIRO_MS;
        if (!sala.jogo && agora >= sala.proximoPalcoEm) abrirPalco(sala);
      }
      if (!sala.jogo && agora >= sala.proximoJogoEm && falantes(sala).length >= 2) {
        // Lola fala menos quando ninguém está conversando: sem fala de gente em 6 min, adia a brincadeira.
        const ultimaFalaDeGente = Math.max(0, ...[...sala.presentes.values()].map((x) => x.ultimaMsg));
        if (agora - ultimaFalaDeGente > 6 * 60_000) sala.proximoJogoEm = agora + 3 * 60_000;
        // Sala animada: a conversa já está rolando, brincadeira só atrapalha.
        else if (salaAnimada(sala)) sala.proximoJogoEm = agora + 5 * 60_000;
        else await iniciarJogo(sala);
      }
      if (!sala.jogo) provocarQuieto(sala, agora);
      if (noite) quebrarGeloDeQuemChegou(sala, agora, noite.chave);
      if (noite) void animarComPromotores(sala, agora, noite.chave).catch((e) => console.error('[casa] promotores', e));
      if (noite && !sala.jogo) { await apresentarPar(sala, agora, noite.chave); puxarConversa(sala, agora); }
      if (noite) await atenderOisSemResposta(sala, agora);
    }
    if (noite) anunciarRanking(noite.chave);
    if (noite && !noite.teste) destravarSeEncheu(noite);
    if (noite) equilibrarSalas(agora);
    if (noite) levarSalaoProFogo(agora, noite);
    void lembrarReservas(noite).catch((err) => console.error('[casa] lembrete de reserva falhou', err));
    void sorteioDaCasa(noite).catch((err) => console.error('[casa] sorteio falhou', err));
    void convidarParaOTema().catch((err) => console.error('[casa] convite do tema falhou', err));
    void convidarMulheres().catch((err) => console.error('[casa] convite das mulheres falhou', err));

    // Abriu a noite: aviso no celular de quem usou o site nos últimos 7 dias (uma vez por noite).
    if (noite && !noite.forcada && noite.chave !== noiteAnterior) {
      noiteAnterior = noite.chave;
      const chave = `casa_aviso:${noite.chave}`;
      if (!avisosEnviados.has(chave)) {
        avisosEnviados.add(chave);
        const ja = await db.queryOne('SELECT 1 AS x FROM system_settings WHERE key = ? LIMIT 1', [chave]);
        if (!ja) {
          await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [chave, 'enviando', new Date().toISOString()]);
          void avisarAbertura(noite.tema, noite.chave).catch((err) => console.error('[casa] aviso de abertura falhou', err));
          void (async () => {
            const n = await totalReservas(noite.chave);
            await deps.alertar(`🔥 A Casa abriu (${(await temaDaFesta(noite.chave, noite.tema)).nome}). A Lola assumiu. Reservas para hoje: ${n}. Vou te avisar de expulsões, denúncias e o resumo da noite.`);
          })().catch(() => {});
        }
      }
    }
    if (noite?.portugal && noite.chave !== noiteAnterior) {
      noiteAnterior = noite.chave;
      if (await umaVez(`casa_aviso:${noite.chave}`)) {
        void avisarAberturaPortugal(noite.tema, noite.chave).catch((err) => console.error('[casa] aviso de Portugal falhou', err));
      }
    }
    if (!noite) noiteAnterior = null;
    // Avisos de interação da Casa no sino valem só enquanto ela está aberta: fechou, somem
    // (também depois de um reinício do servidor com a Casa já fechada).
    if (noite) sinoDaCasaPendente = true;
    else if (sinoDaCasaPendente) {
      sinoDaCasaPendente = false;
      ultimoAvisoNoSino.clear();
      avisosNoSino.clear();
      void db.run("DELETE FROM notifications WHERE type = 'casa.interacao'", []).then(() => db.persist())
        .catch((err) => { sinoDaCasaPendente = true; console.error('[casa] limpar avisos do sino', err); });
    }

    // Resumo da meia-noite e resumo final (quando a noite acaba).
    if (noite) {
      noiteParaResumo = noite.chave;
      const br0 = agoraBrasilia();
      if (br0.hora === 0 && !resumoMeiaNoite.has(noite.chave)) {
        resumoMeiaNoite.add(noite.chave);
        const linhas = [...salas.values()].map((sl) => `${sl.emoji} ${sl.nome}: ${falantes(sl).length} na sala`).join('\n');
        void deps.alertar(`🌙 Meia-noite na Casa\n${linhas}\nCabines: ${cabines.size} · avisos da Lola: ${contadoresDaNoite.avisos} · expulsões: ${contadoresDaNoite.expulsoes} · denúncias: ${contadoresDaNoite.denuncias}`).catch(() => {});
      }
    } else if (noiteParaResumo) {
      const chave = noiteParaResumo;
      noiteParaResumo = null;
      const contadores = { ...contadoresDaNoite };
      contadoresDaNoite.expulsoes = 0; contadoresDaNoite.avisos = 0; contadoresDaNoite.denuncias = 0;
      avisosDaNoite.clear();
      void (async () => {
        const m = (await db.queryOne(`SELECT COUNT(*) AS msgs, SUM(CASE WHEN tipo = 'midia' THEN 1 ELSE 0 END) AS midias, COUNT(DISTINCT autor_id) AS falaram FROM casa_mensagens WHERE noite = ?`, [chave])) as any;
        const e = (await db.queryOne(`SELECT COUNT(DISTINCT CASE WHEN tipo = 'entrou' THEN user_id END) AS pessoas, SUM(CASE WHEN tipo = 'cabine' THEN 1 ELSE 0 END) AS cabines, SUM(CASE WHEN tipo = 'drink' THEN 1 ELSE 0 END) AS drinks FROM casa_eventos WHERE noite = ?`, [chave])) as any;
        const fica = await permanenciaDaNoite(chave);
        const linhaFica = fica ? `⏱️ Ficaram ${fica.medianaMin} min (mediana) · ${fica.ate2Min} saíram em menos de 2 min · ${fica.mais30Min} ficaram 30 min ou mais\n` : '';
        await deps.alertar(`🌅 A Casa fechou (${chave}). Resumo:\n👥 ${Number(e?.pessoas || 0)} pessoas entraram · 🗣️ ${Number(m?.falaram || 0)} falaram\n${linhaFica}💬 ${Number(m?.msgs || 0)} mensagens · 📸 ${Number(m?.midias || 0)} fotos/vídeos\n🚪 ${Number(e?.cabines || 0)} cabines · 🍸 ${Number(e?.drinks || 0)} drinks\n💋 Lola: ${contadores.avisos} avisos, ${contadores.expulsoes} expulsões · 🚩 ${contadores.denuncias} denúncias\nTudo no Histórico da Casa (admin).`);
      })().catch(() => {});
    }

    // Sexta, 18h: "Hoje tem Casa às 22h, chama seu par" (uma vez por sexta).
    const relogioBr = agoraBrasilia();
    if (relogioBr.dow === 5 && relogioBr.hora === 18) {
      const chave18 = `casa_aviso18:${relogioBr.data}`;
      if (!avisosEnviados.has(chave18)) {
        avisosEnviados.add(chave18);
        const ja = await db.queryOne('SELECT 1 AS x FROM system_settings WHERE key = ? LIMIT 1', [chave18]);
        if (!ja) {
          await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [chave18, 'enviando', new Date().toISOString()]);
          void avisarParaAtivos({
            title: '🔥 Hoje tem A Casa às 22h!',
            body: 'Sexta Liberal ao vivo até 1h: brincadeiras quentes, música e cabine a dois. Chama seu par 😈',
            url: '/casa',
            tag: 'casa-hoje',
          }).catch((err) => console.error('[casa] aviso das 18h falhou', err));
        }
      }
    }

    for (const [id, c] of convites) if (agora - c.criadoEm > 120_000) convites.delete(id);
    for (const c of [...cabines.values()]) {
      if (!noite) { fecharCabine(c); continue; }
      conferirAusentes(c, agora);
      if (!cabines.has(c.id)) continue;
      if (avisarSemResposta(c, agora)) { /* uma pessoa só falando: a Lola não puxa assunto */ }
      else if (c.quente) {
        if (agora - c.ultimaProvocacao > 3 * 60_000 && agora - c.ultimaFala > 90_000 && !lolaFalouPorUltimo(c) && !alguemOcupado(c, agora)) provocar(c, Math.random() < 0.3);
      } else apimentarCabineFria(c, agora);
      let mudou = false;
      for (const [id, t] of c.espectadores) if (agora - t > PING_EXPIRA_MS) { c.espectadores.delete(id); mudou = true; }
      for (const [id, e] of c.entradas) {
        if (agora - e.criadoEm <= 3 * 60_000) continue;
        c.entradas.delete(id);
        if (e.tipo === 'pedido') emitirPara(id, 'casa.cabine.recusado', { cabineId: c.id });
        mudou = true;
      }
      if (mudou) avisarCabine(c);
    }
    for (const pr of [...propostas.values()]) {
      if (!noite) { await devolverProposta(pr, 'A Casa fechou: os tokens voltaram.'); continue; }
      if (pr.status === 'pendente' && agora - pr.criadoEm > 2 * 60_000) await devolverProposta(pr, 'Não respondeu a tempo: os tokens voltaram.');
      else if (pr.status === 'aceita' && agora > pr.prazo) {
        const sala = salas.get(pr.sala);
        if (sala) lola(sala, `⏰ ${pr.paraNome} aceitou mas não cumpriu o desafio de ${pr.deNome} a tempo… os tokens voltaram 😏`);
        await devolverProposta(pr, 'O prazo acabou: os tokens voltaram.');
      }
    }

    // Histórico da Casa fica 90 dias (limpeza uma vez por dia, fora da noite).
    if (!noite && relogioBr.data !== ultimaLimpeza) {
      ultimaLimpeza = relogioBr.data;
      const limite = new Date(agora - 90 * 86_400_000).toISOString();
      void (async () => {
        await db.run('DELETE FROM casa_midia_vistas WHERE mensagem_id IN (SELECT id FROM casa_mensagens WHERE created_at < ?)', [limite]);
        await db.run('DELETE FROM casa_mensagens WHERE created_at < ?', [limite]);
        await db.run("DELETE FROM casa_eventos WHERE created_at < ? AND tipo <> 'contato_iniciado'", [limite]);
        await db.run('DELETE FROM casa_reservas WHERE created_at < ?', [limite]);
      })().catch((e) => console.error('[casa] limpeza do histórico', e));
    }
  };

  // Quem reservou: lembrete 15 min antes de abrir e, 20 min depois, convite com a Casa já cheia.
  // ─── Sorteio da Casa: 23h30 e 0h30 ──────────────────────────────────────────
  // Em 14/11 o público caiu de 104 (22h) para 54 (1h). A Lola avisa 15 min antes e só
  // concorre quem está numa sala e mandou mensagem/mídia nos últimos 15 min: segura
  // quem ia embora e faz quem está calado falar. Valor por ganhador em
  // system_settings.casa_sorteio_tokens (padrão 20; '0' desliga sem deploy).
  const sorteioDaCasa = async (noite: Awaited<ReturnType<typeof noiteAtual>>) => {
    if (!noite || noite.forcada || noite.teste) return;
    const br = agoraBrasilia();
    const minuto = new Date().getUTCMinutes();
    for (const hora of HORAS_DO_SORTEIO) {
      if (br.hora !== hora) continue;
      const chave = `casa_sorteio:${noite.chave}:${hora}`;
      const base = await tokensDoSorteio();
      if (!base) return;
      // 0h30 vale o dobro: a noite esvaziava depois da meia-noite (28/11/2026: 1.281 mensagens às 22h, 403 à 1h).
      const valor = hora === 0 ? base * 2 : base;
      const rotulo = hora === 0 ? '0h30' : `${hora}h30`;
      if (minuto >= 15 && minuto < 30 && (await umaVez(`${chave}:aviso`))) {
        for (const sala of salas.values()) {
          if (falantes(sala).length === 0) continue;
          lola(sala, `🎁 Às ${rotulo} tem SORTEIO DA CASA${hora === 0 ? ' DOBRADO' : ''}: ${GANHADORES_DO_SORTEIO} pessoas levam ${valor} tokens cada! Concorre quem estiver numa sala e mandar mensagem nos 15 minutos antes. Fica e conversa 😈`);
        }
      }
      // 0h10: chama de volta quem passou pela Casa hoje e saiu, e quem reservou e não veio.
      if (hora === 0 && minuto >= 10 && minuto < 25 && (await umaVez(`${chave}:volta`))) {
        void chamarDeVoltaProSorteio(noite.chave, valor).catch((err) => console.error('[casa] chamada do sorteio falhou', err));
      }
      if (minuto >= 30 && minuto < 40 && (await umaVez(chave))) {
        const agora = Date.now();
        const concorrentes = new Map<string, Presente>();
        for (const sala of salas.values()) {
          for (const pr of falantes(sala)) {
            if (agora - Math.max(pr.ultimaMsg, pr.ultimaMidia) <= 15 * 60_000) concorrentes.set(pr.id, pr);
          }
        }
        const ganhadores = sortearGanhadores([...concorrentes.values()], GANHADORES_DO_SORTEIO);
        for (const g of ganhadores) {
          await deps.creditar(g.id, valor, 'casa_sorteio', chave);
          pontuar(g.id, 5, 'sorteio');
          avisarSeFora(g.id, '🎁 Você ganhou o sorteio da Casa!', `+${valor} tokens pra você. Volta pra comemorar 😈`);
        }
        const proximo = hora === 23 ? ' Próximo sorteio à 0h30 vale o DOBRO: fica e conversa 😉' : '';
        const texto = ganhadores.length
          ? `🎁🎉 SORTEIO DA CASA! ${ganhadores.map((g) => g.nome).join(' e ')} ${ganhadores.length > 1 ? 'levaram' : 'levou'} ${valor} tokens${ganhadores.length > 1 ? ' cada' : ''}! Parabéns 🔥${proximo}`
          : `🎁 Sorteio da Casa: ninguém mandou mensagem nos últimos 15 minutos, então o prêmio ficou comigo 😏${proximo}`;
        for (const sala of salas.values()) if (falantes(sala).length > 0) lola(sala, texto);
        console.log(`[casa] sorteio ${rotulo}: ${concorrentes.size} concorrentes, ${ganhadores.length} ganhador(es)`);
      }
    }
  };
  const chamarDeVoltaProSorteio = async (chaveNoite: string, valor: number) => {
    const aqui = new Set<string>();
    for (const sl of salas.values()) { for (const id of sl.presentes.keys()) aqui.add(id); for (const id of sl.espiando.keys()) aqui.add(id); }
    const naoQuerem = await naoQueremConvite();
    const ids = ((await db.queryAll(
      `SELECT DISTINCT user_id FROM casa_eventos WHERE noite = ? AND tipo = 'entrou' AND user_id IS NOT NULL
       UNION
       SELECT r.user_id FROM casa_reservas r WHERE r.noite = ? AND r.lembrete = 1`,
      [chaveNoite, chaveNoite],
    )) as any[]).map((r) => String(r.user_id)).filter((id) => !aqui.has(id) && !naoQuerem.has(id));
    for (const id of ids.slice(0, 800)) {
      await deps.push(id, { title: '🎁 Sorteio DOBRADO à 0h30 n\'A Casa', body: `${GANHADORES_DO_SORTEIO} pessoas levam ${valor} tokens cada. Volta e manda uma mensagem numa sala para concorrer 😈`, url: '/casa', tag: 'casa-sorteio' }).catch(() => {});
      await new Promise((r) => setTimeout(r, 60));
    }
    console.log(`[casa] chamada do sorteio da 0h30 para ${Math.min(ids.length, 800)} pessoa(s)`);
  };
  const tokensDoSorteio = async () => {
    const v = String(((await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_sorteio_tokens' LIMIT 1", [])) as any)?.value ?? '').trim();
    if (v === '') return 20;
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 200) : 0;
  };

  const umaVez = async (chave: string) => {
    if (avisosEnviados.has(chave)) return false;
    avisosEnviados.add(chave);
    if (await db.queryOne('SELECT 1 AS x FROM system_settings WHERE key = ? LIMIT 1', [chave])) return false;
    await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [chave, 'enviado', new Date().toISOString()]);
    return true;
  };
  const lembrarReservas = async (noite: { chave: string; tema: 'sexta' | 'sabado'; forcada: boolean; teste: boolean; portugal?: boolean } | null) => {
    // Durante a noite de Portugal (até 22h de Brasília) também: senão o aviso
    // das 21:45 da noite do Brasil nunca saía (20/11/2026).
    if (!noite || noite.portugal) {
      const daqui15 = noiteDoHorario(new Date(Date.now() + 15 * 60_000));
      if (!daqui15 || !(await umaVez(`casa_lembrete15:${daqui15.chave}`))) return;
      const t = await temaDaFesta(daqui15.chave, daqui15.tema);
      const reservas = (await db.queryAll(
        'SELECT r.user_id, u.gender FROM casa_reservas r JOIN users u ON u.id = r.user_id WHERE r.noite = ? AND r.lembrete = 1',
        [daqui15.chave],
      )) as any[];
      // 12/12/2026: em 11/12 só 120 de 621 reservas entraram, e a maioria não tem
      // notificação do celular ligada. Agora vai também como recado da Lola (chat e
      // sino), com o tema e o empurrão: metade das mulheres e quase metade dos casais
      // entram na primeira hora (04, 05 e 11/12).
      const naoQuerem = await naoQueremConvite();
      const hora = HORA_DE_ABRIR[daqui15.tema];
      for (const r of reservas) {
        const id = String(r.user_id);
        const homem = String(r.gender || '') === 'Homem';
        const empurrao = homem ? 'As mulheres e os casais chegam logo no começo' : 'Os casais e os solteiros chegam logo no começo';
        await deps.push(id, { title: '⏰ Faltam 15 minutos para A Casa!', body: `${t.nome} começa às ${hora}h.${t.dress ? ` Dress code: ${t.dress}.` : ''} ${empurrao}: chega cedo 😈`, url: '/casa', tag: 'casa-15min' }).catch(() => {});
        if (deps.recadoDaLola && !naoQuerem.has(id)) {
          await deps.recadoDaLola(id, {
            texto: `Faltam 15 minutinhos! Hoje é ${t.nome}${t.dress ? ` (dress code: ${t.dress})` : ''}. ${empurrao}, então chega às ${hora}h que seu lugar está guardado 😈`,
            titulo: `⏰ ${t.nome} começa às ${hora}h`, descricao: `${empurrao}: chega cedo!`, url: '/casa',
          }).catch(() => false);
        }
        await new Promise((res) => setTimeout(res, 60));
      }
      console.log(`[casa] lembrete das ${hora - 1}h45 para ${reservas.length} reserva(s)`);
      return;
    }
    if (noite.forcada || noite.teste) return;
    const passou = Date.now() - inicioDaNoite(noite.chave, noite.tema);
    // 21/11/2026: em 20/11 só 92 de 511 reservas entraram. Aviso "já abriu" 5 min
    // depois de abrir (22h05), só push, para quem reservou e ainda não entrou.
    if (passou >= 5 * 60_000 && passou < 15 * 60_000 && (await umaVez(`casa_lembrete5:${noite.chave}`))) {
      const naoEntraram = (await db.queryAll(
        "SELECT r.user_id FROM casa_reservas r WHERE r.noite = ? AND r.lembrete = 1 AND NOT EXISTS (SELECT 1 FROM casa_eventos e WHERE e.noite = r.noite AND e.user_id = r.user_id AND e.tipo IN ('entrou', 'espiou'))",
        [noite.chave],
      )) as any[];
      const tf = await temaDaFesta(noite.chave, noite.tema);
      // 19/12/2026: com o número ao vivo ("já tem 23 pessoas lá dentro"), que chama mais que "começou".
      const agoraNaCasa = naCasaAgora();
      const corpoAbriu = agoraNaCasa >= 5
        ? `A ${tf.nome} começou e já tem ${agoraNaCasa} pessoas lá dentro agora 🔥 Seu lugar está reservado, entra!`
        : `A ${tf.nome} começou agora e o seu lugar está reservado. Entra enquanto a sala enche 😈`;
      for (const r of naoEntraram) {
        await deps.push(String(r.user_id), { title: '🚪 A Casa já abriu!', body: corpoAbriu, url: '/casa', tag: 'casa-abriu' }).catch(() => {});
        await new Promise((res) => setTimeout(res, 60));
      }
      console.log(`[casa] aviso "já abriu" para ${naoEntraram.length} reserva(s)`);
      return;
    }
    if (passou < 20 * 60_000 || passou > 40 * 60_000) return;
    if (!(await umaVez(`casa_lembrete20:${noite.chave}`))) return;
    const pessoas = naCasaAgora();
    const nCabines = cabines.size;
    const faltam = (await db.queryAll(
      "SELECT r.user_id FROM casa_reservas r WHERE r.noite = ? AND r.lembrete = 1 AND NOT EXISTS (SELECT 1 FROM casa_eventos e WHERE e.noite = r.noite AND e.user_id = r.user_id AND e.tipo IN ('entrou', 'espiou'))",
      [noite.chave],
    )) as any[];
    const corpo = pessoas >= 5
      ? `Já tem ${pessoas} pessoas lá dentro${nCabines > 0 ? ` e ${nCabines} cabine${nCabines === 1 ? '' : 's'} rolando` : ''} 🔥 Seu lugar está te esperando, entra!`
      : 'A Lola já está puxando as brincadeiras 🔥 Seu lugar está te esperando, entra!';
    // A maioria de quem reserva não tem notificação no celular ligada (31/10: 34 de 190):
    // o recado no chat e no sino alcança quem abrir o site.
    const t = await temaDaFesta(noite.chave, noite.tema);
    const naoQuerem = await naoQueremConvite();
    for (const r of faltam) {
      const id = String(r.user_id);
      await deps.push(id, { title: '🔥 A Casa está pegando fogo', body: corpo, url: '/casa', tag: 'casa-20min' }).catch(() => {});
      if (deps.recadoDaLola && !naoQuerem.has(id)) {
        await deps.recadoDaLola(id, {
          texto: `A ${t.nome} já começou${pessoas >= 5 ? ` e tem ${pessoas} pessoas lá dentro agora` : ''}. Seu lugar está guardado até ${HORA_DE_FECHAR[noite.tema]}h 🔥 Vem pra Casa:`,
          titulo: '🔥 Seu lugar n\'A Casa está guardado', descricao: `A ${t.nome} já começou. Entra!`, url: '/casa',
        }).catch(() => false);
      }
      await new Promise((res) => setTimeout(res, 60));
    }
  };

  // Mulheres: convite 2h antes de abrir e bônus para quem é verificada, nas noites normais.
  // Ligado desde 08/11/2026 (aprovado pelo dono: em 07/11 só 11 de 252 eram mulheres).
  // Para desligar sem deploy: system_settings.casa_mulheres_ativo = '0'.
  const mulheresAtivo = async () => String(((await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_mulheres_ativo' LIMIT 1", [])) as any)?.value ?? '') !== '0';
  const convidarMulheres = async () => {
    const n = noiteDoHorario(new Date(Date.now() + 2 * 3600_000));
    if (!n || noiteDoHorario() || !deps.recadoDaLola || !(await mulheresAtivo())) return 0;
    const t = await temaDaFesta(n.chave, n.tema);
    // A noite "Elas no Comando" já tem o convite dela.
    if (t.id === 'elas' || !(await umaVez(`casa_convite_mulheres:${n.chave}`))) return 0;
    const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const pessoas = (await db.queryAll(
      `SELECT u.id, u.gender, u.is_verified FROM users u
        WHERE u.last_seen_at >= ? AND COALESCE(u.is_showcase,0) = 0 AND COALESCE(u.is_banned,0) = 0
          AND COALESCE(u.is_deactivated,0) = 0 AND COALESCE(u.conta_oficial,0) = 0 AND u.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM casa_reservas r WHERE r.user_id = u.id AND r.noite = ?)`,
      [desde, n.chave],
    )) as any[];
    const naoQuerem = await naoQueremConvite();
    let enviados = 0;
    for (const p of pessoas) {
      const id = String(p.id);
      const casalDeMulheres = String(p.gender || '').trim().toLowerCase() === 'casal (ela/ela)';
      if ((categoria(p.gender) !== 'mulher' && !casalDeMulheres) || naoQuerem.has(id)) continue;
      if (casalDeMulheres) {
        const okCasal = await deps.recadoDaLola(id, {
          texto: `Hoje tem A Casa das ${HORA_DE_ABRIR[n.tema]}h até ${HORA_DE_FECHAR[n.tema]}h 💋 Casal de mulheres é o mais desejado da noite, e aqui quem escolhe são vocês: só entra na cabine quem vocês aceitarem, e dá para bloquear quem incomodar. Vem:`,
          titulo: '💋 Hoje tem A Casa', descricao: `Das ${HORA_DE_ABRIR[n.tema]}h até ${HORA_DE_FECHAR[n.tema]}h. Quem escolhe são vocês.`, url: '/casa',
        }).catch(() => false);
        if (okCasal) enviados += 1;
        await new Promise((res) => setTimeout(res, 60));
        continue;
      }
      const verificada = Number(p.is_verified || 0) === 1;
      const ok = await deps.recadoDaLola(id, {
        texto: `Hoje tem A Casa das ${HORA_DE_ABRIR[n.tema]}h até ${HORA_DE_FECHAR[n.tema]}h 💋 Aqui quem escolhe é você: só entra na sua cabine quem você aceitar, e dá para bloquear quem incomodar. ${verificada ? `Com seu perfil verificado, você ganha +${TOKENS_MULHER_NOITE} tokens ao entrar.` : `Verifique seu perfil e ganhe +${TOKENS_MULHER_NOITE} tokens ao entrar.`} Vem:`,
        titulo: '💋 Hoje tem A Casa', descricao: `Das ${HORA_DE_ABRIR[n.tema]}h até ${HORA_DE_FECHAR[n.tema]}h. Quem escolhe é você.`, url: '/casa',
      }).catch(() => false);
      if (ok) enviados += 1;
      await new Promise((res) => setTimeout(res, 60));
    }
    console.log(`[casa] convite para ${enviados} mulher(es)`);
    return enviados;
  };

  // Noite "Elas no Comando": 3h antes de abrir, a Lola convida as mulheres (e casais de
  // mulheres) que usaram o site nos últimos 60 dias. Uma vez por noite; quem reservou já
  // recebe os lembretes da reserva.
  const convidarParaOTema = async () => {
    const n = noiteDoHorario(new Date(Date.now() + 3 * 3600_000));
    if (!n || noiteDoHorario() || !deps.recadoDaLola) return 0;
    const t = await temaDaFesta(n.chave, n.tema);
    if (t.id !== 'elas' || !(await umaVez(`casa_convite_tema:${n.chave}`))) return 0;
    const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const pessoas = (await db.queryAll(
      `SELECT u.id, u.gender FROM users u
        WHERE u.last_seen_at >= ? AND COALESCE(u.is_showcase,0) = 0 AND COALESCE(u.is_banned,0) = 0
          AND COALESCE(u.is_deactivated,0) = 0 AND COALESCE(u.conta_oficial,0) = 0 AND u.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM casa_reservas r WHERE r.user_id = u.id AND r.noite = ?)`,
      [desde, n.chave],
    )) as any[];
    const naoQuerem = await naoQueremConvite();
    const hora = HORA_DE_ABRIR[n.tema];
    const fecha = HORA_DE_FECHAR[n.tema];
    let enviados = 0;
    for (const p of pessoas) {
      const id = String(p.id);
      const genero = String(p.gender || '').trim().toLowerCase();
      const mulher = categoria(p.gender) === 'mulher';
      if ((!mulher && genero !== 'casal (ela/ela)') || naoQuerem.has(id)) continue;
      const ok = await deps.recadoDaLola(id, {
        texto: `Hoje é ${t.nome} 💋 Das ${hora}h até ${fecha}h quem manda são elas: vocês escolhem, convidam e decidem quem entra na cabine.${mulher ? ' E mulher entra de graça 😉' : ''} Vem comandar:`,
        titulo: `💋 Hoje é ${t.nome} n'A Casa`, descricao: `Das ${hora}h até ${fecha}h quem manda são elas. Vem!`, url: '/casa',
      }).catch(() => false);
      if (ok) enviados += 1;
      await new Promise((res) => setTimeout(res, 60));
    }
    console.log(`[casa] ${t.nome}: convite para ${enviados} mulher(es)`);
    return enviados;
  };

  const avisarAbertura = async (tema: 'sexta' | 'sabado', chave: string) => {
    const t = await temaDaFesta(chave, tema);
    const reservados = (await db.queryAll('SELECT user_id, lembrete FROM casa_reservas WHERE noite = ?', [chave])) as any[];
    const jaAvisados = new Set<string>();
    for (const r of reservados) {
      const id = String(r.user_id);
      jaAvisados.add(id);
      if (!Number(r.lembrete)) continue;
      await deps.push(id, {
        title: '🔥 Seu lugar n\'A Casa está esperando!',
        body: `${t.nome} começou agora, até ${HORA_DE_FECHAR[tema]}h. Você reservou: entra e chega antes da sala lotar 😈`,
        url: '/casa?sala=salao',
        tag: 'casa-abriu',
      }).catch(() => {});
      await deps.emailAbriu(id, t.nome).catch(() => {});
      await new Promise((r) => setTimeout(r, 120)); // respeita o limite do Resend
    }
    await avisarParaAtivos({
      title: `🔥 A Casa abriu: ${t.nome}!`,
      body: `Até ${HORA_DE_FECHAR[tema]}h da manhã: salas ao vivo, brincadeiras quentes com a Lola e cabine a dois. Entra!`,
      url: '/casa',
      tag: 'casa-abriu',
    }, jaAvisados);
  };

  // Noite de Portugal: avisa só perfis de Portugal (reservou ou usou o site em 7 dias).
  const avisarAberturaPortugal = async (tema: 'sexta' | 'sabado', chave: string) => {
    const t = await temaDaFesta(chave, tema);
    const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const pessoas = (await db.queryAll(
      `SELECT DISTINCT u.id FROM users u JOIN push_subscriptions ps ON ps.user_id = u.id
        WHERE UPPER(TRIM(COALESCE(u.state, ''))) = 'PT'
          AND (u.last_seen_at >= ? OR EXISTS (SELECT 1 FROM casa_reservas r WHERE r.user_id = u.id AND r.noite = ? AND r.lembrete = 1))
          AND COALESCE(u.is_showcase,0) = 0 AND COALESCE(u.is_banned,0) = 0
          AND COALESCE(u.is_deactivated,0) = 0 AND u.deleted_at IS NULL`,
      [desde, chave],
    )) as any[];
    let enviados = 0;
    for (const p of pessoas) {
      try {
        await deps.push(String(p.id), {
          title: `🇵🇹 A Casa abriu: ${t.nome}!`,
          body: 'Noite de Portugal, até à 1h (hora de Lisboa): salas ao vivo, brincadeiras com a Lola e cabine a dois. Entra!',
          url: '/casa',
          tag: 'casa-abriu',
        });
        enviados++;
      } catch { /* segue */ }
      await new Promise((r) => setTimeout(r, 60));
    }
    console.log(`[casa] noite de Portugal: aviso para ${enviados} pessoa(s)`);
  };

  const avisarParaAtivos = async (payload: { title: string; body: string; url: string; tag: string }, pular: Set<string> = new Set()) => {
    const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const pessoas = (await db.queryAll(
      `SELECT DISTINCT u.id FROM users u JOIN push_subscriptions ps ON ps.user_id = u.id
        WHERE u.last_seen_at >= ? AND COALESCE(u.is_showcase,0) = 0 AND COALESCE(u.is_banned,0) = 0
          AND COALESCE(u.is_deactivated,0) = 0 AND u.deleted_at IS NULL`,
      [desde],
    )) as any[];
    let enviados = 0;
    for (const p of pessoas) {
      if (pular.has(String(p.id))) continue;
      try {
        await deps.push(String(p.id), payload);
        enviados++;
      } catch { /* segue para o próximo */ }
    }
    console.log(`[casa] aviso "${payload.tag}" enviado para ${enviados} pessoa(s)`);
  };

  const relogio = setInterval(() => { tick().catch((err) => console.error('[casa] tick', err)); }, 15_000);
  relogio.unref?.();
  // Os testes chamam os avisos direto, sem esperar o relógio de 15 s.
  app.set('casaAvisos', { lembrarReservas, convidarParaOTema, tick, iniciarJogo: (salaId: SalaId, tipo: string) => iniciarJogo(salas.get(salaId)!, tipo), abrirPalco: (salaId: SalaId) => abrirPalco(salas.get(salaId)!), apurarDestaques: () => apurarDestaques(true), relerUsoDoVivo: () => { usoDoVivo = null; vivoCache.lidoEm = 0; } });

  // ─── Rotas ────────────────────────────────────────────────────────────────
  const carregarPerfil = async (userId: string) => {
    const u = (await db.queryOne(
      `SELECT u.id, u.name, u.gender, u.looking_for_json, u.is_admin, u.is_verified, u.avatar, u.city, u.state, u.created_at,
              (SELECT filename FROM media WHERE user_id = u.id AND is_main = 1 AND is_private = 0 ORDER BY created_at DESC LIMIT 1) AS foto
         FROM users u WHERE u.id = ? LIMIT 1`,
      [userId],
    )) as any;
    if (!u) return null;
    let procura: string[] = [];
    try { const v = JSON.parse(String(u.looking_for_json || '[]')); if (Array.isArray(v)) procura = v.map(String); } catch { /* vazio */ }
    return {
      id: String(u.id),
      nome: nomeNaCasa(u.name),
      genero: String(u.gender || ''),
      cat: categoria(u.gender),
      procura,
      admin: Number(u.is_admin || 0) === 1,
      verificado: Number(u.is_verified || 0) === 1,
      avatar: u.foto ? `/uploads/${u.foto}` : (u.avatar ? String(u.avatar) : null),
      criadoEm: u.created_at ? String(u.created_at) : null,
      cidade: u.city ? String(u.city) : null,
      uf: u.state ? String(u.state).trim().toUpperCase() : null,
    };
  };

  /** Chave da noite em curso ou da próxima (é nela que a reserva vale). */
  // `portugal`: a próxima noite de Portugal (para perfis de Portugal). Sem isso,
  // a do Brasil — exatamente como antes; a noite de Portugal nunca conta aqui.
  const proximaNoite = async (apenasFutura = false, portugal = false): Promise<{ chave: string; inicio: string | null }> => {
    const agora = await noiteAtual();
    if (agora && !agora.teste && !apenasFutura && agora.portugal === portugal) return { chave: agora.chave, inicio: null };
    const base = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
    for (let h = 0; h < 8 * 24; h++) {
      const t = new Date(base + h * 3_600_000);
      if (portugal) {
        const n = noiteDePortugal(t);
        if (n && (!apenasFutura || n.chave !== agora?.chave)) return { chave: n.chave, inicio: new Date(inicioDaNoitePortugal(n.data)).toISOString() };
        continue;
      }
      const n = noiteDoHorario(t);
      if (n && (!apenasFutura || n.chave !== agora?.chave)) return { chave: n.chave, inicio: t.toISOString() };
    }
    return { chave: '', inicio: null };
  };
  async function permanenciaDaNoite(chave: string) {
    const eventos = (await db.queryAll(
      "SELECT user_id, tipo, created_at FROM casa_eventos WHERE noite = ? AND tipo IN ('entrou', 'saiu', 'caiu', 'trocou', 'fechou', 'expulso')",
      [chave],
    )) as { user_id: string | null; tipo: string; created_at: string }[];
    // Quem ficou sem registro de saída (o servidor reiniciou) conta até o último evento da noite.
    const fim = Math.max(0, ...eventos.map((e) => Date.parse(e.created_at)));
    return calcularPermanencia(eventos, chaveDaNoite === chave ? Date.now() : fim);
  }

  const totalReservas = async (chave: string) =>
    Number(((await db.queryOne('SELECT COUNT(*) AS c FROM casa_reservas WHERE noite = ?', [chave])) as any)?.c || 0);

  const expulsar = async (userId: string, nome: string, motivo: string, texto: string | null, salaId: string) => {
    expulsos.set(userId, chaveDaNoite);
    contadoresDaNoite.expulsoes++;
    for (const sala of salas.values()) {
      const estava = sala.presentes.delete(userId) || sala.espiando.delete(userId);
      sala.fila = sala.fila.filter((id) => id !== userId);
      if (estava) {
        publicarMsg(sala, { tipo: 'sistema', texto: `🚫 ${nome} foi retirado(a) da Casa por desrespeitar as regras.` });
        avisarPresentes(sala);
      }
    }
    for (const c of [...cabines.values()]) {
      c.espectadores.delete(userId);
      if (c.membros.delete(userId)) {
        c.porta.delete(userId);
        c.topamEsquentar.delete(userId);
        if (c.membros.size === 0) fecharCabine(c);
        else { conferirQuente(c); msgCabine(c, { tipo: 'sistema', texto: `🚫 ${nome} foi retirado(a) da Casa.` }); avisarCabine(c); }
      }
    }
    emitirPara(userId, 'casa.expulso', { motivo });
    registrarEvento(null, 'expulso', userId);
    const email = ((await db.queryOne('SELECT email FROM users WHERE id = ?', [userId])) as any)?.email ?? '?';
    void deps.alertar(`🚫 A Casa: ${nome} (${email}) foi retirado(a) da noite.\nMotivo: ${motivo}\nSala: ${salaId}${texto ? `\nMensagem: "${texto.slice(0, 200)}"` : ''}`).catch(() => {});
  };

  /** "@Nome" de quem está na Casa é marcação, não contato: sai do texto antes da checagem. */
  const semMarcacoes = (texto: string) => {
    if (!texto.includes('@')) return texto;
    const nomes = new Set<string>();
    for (const s of salas.values()) for (const p of s.presentes.values()) nomes.add(p.nome.trim());
    for (const c of cabines.values()) for (const m of c.membros.values()) nomes.add(m.nome.trim());
    let t = texto;
    for (const n of [...nomes].filter(Boolean).sort((a, b) => b.length - a.length)) {
      t = t.replace(new RegExp(`@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'giu'), ' ');
    }
    return t;
  };

  /** Bloqueio na hora (Pix/contato). Devolve a mensagem para a pessoa ou null se pode publicar. */
  const bloqueioRapido = async (userId: string, nome: string, texto: string, salaId: string): Promise<string | null> => {
    const checar = semMarcacoes(texto);
    const achou = BLOQUEIO_RAPIDO.find((b) => b.re.test(checar));
    if (!achou) return null;
    // Contato: só bloqueia a mensagem e avisa (sem contar aviso nem expulsar).
    if (achou.cat === 'contato') return `💋 Lola: ${achou.aviso}`;
    // 21/11/2026 (regra do dono): ninguém sai da Casa sem denúncia; só bloqueia a mensagem.
    const n = (avisosDaNoite.get(userId) ?? 0) + 1;
    avisosDaNoite.set(userId, n);
    contadoresDaNoite.avisos++;
    if (n === 2) void deps.alertar(`⚠️ A Casa: ${nome} insistiu em Pix/dinheiro (2ª vez, mensagem bloqueada).\nSala: ${salaId}\nMensagem: "${texto.slice(0, 200)}"`).catch(() => {});
    return `💋 Lola: ${achou.aviso}`;
  };

  // Últimas falas antes da mensagem (para a IA entender, por ex., a pergunta que ela responde).
  const contextoDe = (mensagens: Msg[], ateId: string) => {
    const i = mensagens.findIndex((x) => x.id === ateId);
    return mensagens.slice(Math.max(0, (i < 0 ? mensagens.length : i) - 6), i < 0 ? undefined : i)
      .filter((x) => x.tipo === 'pessoa' || x.tipo === 'lola')
      .map((x) => `${x.autor?.nome ?? 'Lola'}: ${x.texto.slice(0, 140)}`).join('\n');
  };
  /**
   * Depois de publicar, a IA só AVISA o admin (menor/coerção). Desde 21/11/2026 (regra
   * do dono: a IA expulsava gente por engano) ela não remove mensagem nem pessoa sozinha;
   * quem sai da Casa é quem foi denunciado por outro usuário (ver julgarDenuncia).
   */
  const moderarDepois = (nome: string, texto: string, salaId: string, contexto = '') => {
    if (texto.length < 6) return;
    void (async () => {
      const veredito = await julgarComIa(texto, contexto);
      const claro = SUSPEITA_MENOR.test(texto) || SUSPEITA_MENOR.test(contexto);
      if (veredito === 'coercao' || (veredito === 'menor' && claro) || (veredito === null && SUSPEITA_MENOR.test(texto))) {
        const oque = veredito === 'coercao' ? 'possível ameaça / falta de consentimento' : 'possível menção a menor de idade';
        void deps.alertar(`⚠️ A Casa: ${oque} (ninguém foi retirado; confira).\n${nome}: "${texto.slice(0, 200)}"\nSala: ${salaId}`).catch(() => {});
      }
    })();
  };

  /** Denúncia: a Lola lê a conversa do denunciado e retira da Casa se confirmar. */
  const julgarDenuncia = async (alvo: { id: string; nome: string; nomeReal: string; idPublico: string }, sala: Sala, motivo: string) => {
    if (estaExpulso(alvo.id)) return 'já estava fora da Casa';
    const doAlvo = sala.mensagens.filter((m) => m.tipo === 'pessoa' && m.autor?.id === alvo.idPublico).slice(-6);
    if (doAlvo.length === 0) return 'sem mensagens dele(a) para analisar (ninguém foi retirado)';
    const primeira = sala.mensagens.findIndex((m) => m.id === doAlvo[0].id);
    const conversa = sala.mensagens.slice(Math.max(0, primeira - 6))
      .filter((x) => x.tipo === 'pessoa' || x.tipo === 'lola')
      .map((x) => `${x.autor?.nome ?? 'Lola'}: ${x.texto.slice(0, 140)}`).join('\n');
    const texto = `${alvo.nome} foi denunciado(a) por: ${motivo}\nMensagens de ${alvo.nome}:\n${doAlvo.map((m) => m.texto.slice(0, 140)).join('\n')}`;
    const veredito = await julgarComIa(texto, conversa);
    if (veredito === null) return 'IA indisponível (ninguém foi retirado; confira)';
    if (veredito === 'ok') return 'achou normal (ninguém foi retirado)';
    if (veredito === 'menor' && !SUSPEITA_MENOR.test(texto) && !SUSPEITA_MENOR.test(conversa)) return 'viu possível menor sem sinal claro (ninguém foi retirado; confira)';
    const porque = veredito === 'menor' ? 'Menção a menor de idade' : veredito === 'coercao' ? 'Ameaça / falta de consentimento' : 'Ofensa';
    await expulsar(alvo.id, alvo.nomeReal, `Denunciado(a) e confirmado pela Lola: ${porque}`, doAlvo.map((m) => m.texto).join(' | '), sala.nome);
    return `retirou da Casa (${porque})`;
  };

  const removerMsgDaSala = (sala: Sala, msgId: string) => {
    sala.mensagens = sala.mensagens.filter((m) => m.id !== msgId);
    emitirParaSala(sala, 'casa.mensagem.removida', { sala: sala.id, id: msgId });
    void db.run("UPDATE casa_mensagens SET tipo = 'removida' WHERE id = ?", [msgId]).catch(() => {});
  };

  const acharPublico = (sala: Sala, idPublico: string) => [...sala.presentes.values()].find((x) => x.idPublico === idPublico);

  // Casal ou mulher chama um solteiro para outra sala: ele entra sem fila (vale 5 min, uma entrada).
  const convitesDeSala = new Map<string, { sala: SalaId; ate: number }>();
  // Tempo que cada não assinante já espiou na noite (some se o servidor reiniciar: só ganha tempo).
  const espiado = new Map<string, number>();
  const chaveEspiada = (userId: string) => `${chaveDaNoite}:${userId}`;
  const restaEspiar = (userId: string) => Math.max(0, ESPIAR_MS - (espiado.get(chaveEspiada(userId)) ?? 0));
  /** Soma o tempo desde o último sinal de quem está espiando esta sala. */
  const contarEspiada = (sala: Sala, userId: string) => {
    const desde = sala.espiando.get(userId);
    if (desde === undefined) return;
    const passou = Math.min(ESPIAR_PASSO_MS, Math.max(0, Date.now() - desde));
    espiado.set(chaveEspiada(userId), (espiado.get(chaveEspiada(userId)) ?? 0) + passou);
    sala.espiando.set(userId, Date.now());
  };

  // Mulher entra grátis com tudo liberado (é quem segura a sala); o resto precisa assinar.
  const podeFalarNaCasa = async (userId: string, cat: Categoria | undefined) => cat === 'mulher' || (await deps.temPremium(userId));
  const salaDe = (req: express.Request) => salas.get(String(req.params.sala) as SalaId) ?? null;
  const userDe = (req: express.Request) => String((req as any).auth?.userId || '');

  // Página pública d'A Casa (sem login): só números, nada de nomes ou fotos.
  app.get('/api/casa/publico', async (req, res) => {
    const noiteReal = await noiteAtual();
    // Modo teste e noite de Portugal não aparecem para o público.
    const escondida = !!noiteReal?.teste || !!noiteReal?.portugal;
    const noite = escondida ? null : noiteReal;
    let pessoas = 0;
    // No modo teste a contagem fica zerada (ninguém de fora sabe que tem gente testando).
    if (!escondida) for (const s of salas.values()) pessoas += s.presentes.size + s.espiando.size;
    // Próxima abertura: anda de hora em hora até cair dentro do horário.
    let proxima: string | null = null;
    if (!noite) {
      const base = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
      for (let h = 0; h < 8 * 24; h++) {
        const t = new Date(base + h * 3_600_000);
        if (noiteDoHorario(t)) { proxima = t.toISOString(); break; }
      }
    }
    res.setHeader('Cache-Control', 'public, max-age=30');
    const prox = await proximaNoite();
    // Visitante de Portugal (?pais=PT): quando abre a próxima noite de Portugal.
    const proximaPortugal = String(req.query.pais || '').toUpperCase() === 'PT' && (await portugalAtivo())
      ? (await proximaNoite(true, true)).inicio : null;
    res.json({
      aberta: !!noite,
      ...(proximaPortugal ? { proximaPortugal } : {}),
      tema: noite ? temaPublico(await temaDaFesta(noite.chave, noite.tema)) : null,
      proximoTema: !noite && prox.chave ? temaPublico(await temaDaFesta(prox.chave, diaDaData(prox.chave))) : null,
      pessoas,
      reservas: prox.chave ? await totalReservas(prox.chave) : 0,
      proximaAbertura: proxima,
      salas: [...salas.values()].filter((s) => !guardada(s)).map((s) => ({ nome: s.nome, emoji: s.emoji, descricao: s.descricao, nivel: s.nivel })),
    });
  });

  // Leve, para o app inteiro: A Casa está aberta e eu reservei? (em 07/11, 52 pessoas que
  // reservaram abriram o app durante a noite e não entraram: o app mostra um chamado.)
  app.get('/api/casa/minha-reserva', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const noite = await noitePara(userId);
    if (!noite || noite.teste) { res.json({ aberta: false, reservado: false, pessoas: 0 }); return; }
    const reservado = !!(await db.queryOne('SELECT 1 AS x FROM casa_reservas WHERE user_id = ? AND noite = ?', [userId, noite.chave]));
    res.json({ aberta: true, reservado, noite: noite.chave, pessoas: naCasaAgora(), naCasa: estaEmAlgumLugarDaCasa(userId) });
  });

  app.get('/api/casa', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const noite = await noitePara(userId);
    const perfil = await carregarPerfil(userId);
    const podeFalar = await podeFalarNaCasa(userId, perfil?.cat);
    // Perfil de Portugal: reserva, próxima abertura e encontro da noite de Portugal.
    const dePortugal = perfil?.uf === 'PT' && (await portugalAtivo());
    const prox = await proximaNoite(false, dePortugal);
    const reservado = prox.chave ? !!(await db.queryOne('SELECT 1 AS x FROM casa_reservas WHERE user_id = ? AND noite = ?', [userId, prox.chave])) : false;
    const encontro = await proximaNoite(true, dePortugal);
    const reservaEncontro = encontro.chave ? await db.queryOne('SELECT lembrete FROM casa_reservas WHERE user_id = ? AND noite = ?', [userId, encontro.chave]) as { lembrete: number } | undefined : undefined;
    const fundosDoMapa = new Map(await Promise.all([...salas.keys()].map(async (id) => [id, await fundoPublico(id)] as const)));
    // Fotos no mapa só para quem pode falar na Casa (quem entrar na sala veria o mesmo).
    const comFotos = !!noite && podeFalar;
    const bloqueadosNoMapa = new Set<string>(comFotos ? ((await db.queryAll(
      'SELECT blocked_user_id AS id FROM blocks WHERE blocker_user_id = ? UNION SELECT blocker_user_id AS id FROM blocks WHERE blocked_user_id = ?',
      [userId, userId],
    )) as any[]).map((r) => String(r.id)) : []);
    res.json({
      aberta: !!noite,
      tema: noite ? temaPublico(await temaDaFesta(noite.chave, noite.tema)) : null,
      proximoTema: !noite && prox.chave ? temaPublico(await temaDaFesta(prox.chave, diaDaData(prox.chave))) : null,
      horario: dePortugal ? HORARIO_DE_PORTUGAL : HORARIO_DA_CASA,
      noitePortugal: !!noite?.portugal,
      reservado,
      pessoasAgora: noite ? new Set([...salas.values()].flatMap((sala) => [...sala.presentes.keys(), ...sala.espiando.keys()])).size : 0,
      proximoEncontro: encontro.inicio ? {
        inicio: encontro.inicio,
        tema: temaPublico(await temaDaFesta(encontro.chave, diaDaData(encontro.chave))),
        reservas: await totalReservas(encontro.chave),
        reservado: !!reservaEncontro,
        lembrete: !!reservaEncontro?.lembrete,
      } : null,
      contaCriadaEm: perfil?.criadoEm ?? null,
      // Cabines fechadas com conversa rolando (só tipos de perfil), para pedir para entrar.
      cabinesFechadas: noite && podeFalar ? await cabinesFechadasPara(userId, perfil?.cat) : [],
      reservas: prox.chave ? await totalReservas(prox.chave) : 0,
      proximaAbertura: prox.inicio,
      souAdmin: !!perfil?.admin,
      // Modo teste: sem proteção de print (para mandar prints das melhorias).
      teste: !!noite?.teste,
      podeFalar,
      abertaAte: noite?.forcada ? new Date(await fimDaNoiteAtual(noite)).toISOString() : null,
      salas: [...salas.values()].filter((s) => !guardada(s) || perfil?.admin).map((s) => {
        const c = contagem(s);
        const souHomem = perfil?.cat === 'homem';
        return {
          id: s.id, nome: s.nome, emoji: s.emoji, descricao: s.descricao, nivel: s.nivel,
          fundo: fundosDoMapa.get(s.id) ?? null,
          total: c.homem + c.mulher + c.casal + c.outros,
          espiando: s.espiando.size,
          // Quantos estão se exibindo ao vivo agora (quem bloqueou ou foi bloqueado não conta).
          aoVivo: exibicoesDa(s).filter((t) => t.pronta && !t.bloqueados.has(userId)).length,
          contagem: c,
          bloqueadaParaMim: s.semHomens && souHomem,
          trancada: trancada(s, noite) && !perfil?.admin,
          faltamParaAbrir: trancada(s, noite) ? Math.max(0, minimoParaDestravar() - naCasaAgora()) : 0,
          lotadaParaMim: !s.semHomens && souHomem && podeFalar && c.homem >= limiteDeHomens(s) && s.convocado?.userId !== userId,
          posicaoNaFila: s.fila.indexOf(userId) >= 0 ? s.fila.indexOf(userId) + 1 : null,
          // Para o mapa da Casa: só o tipo de cada pessoa (sem nome) e as cabines da sala.
          pessoas: [...s.presentes.values()].map((x) => x.cat),
          // A sala anônima nunca mostra quem é quem.
          ...(comFotos && !s.anonima ? { presentes: pessoasDoMapa([...s.presentes.values()], s.mensagens, bloqueadosNoMapa, Date.now(), 12) } : {}),
          cabines: [...cabines.values()].filter((c) => c.salaId === s.id).map((c) => ({
            id: c.id, aberta: c.aberta, pessoas: c.membros.size, espiando: c.espectadores.size,
            tipos: c.aberta ? [...c.membros.values()].map((m) => m.cat) : [],
            // Fotos só de porta aberta (quem está na sala já vê os nomes), nunca na sala anônima.
            ...(comFotos && c.aberta && !s.anonima ? { membros: [...c.membros.values()].filter((m) => !bloqueadosNoMapa.has(m.id)).map((m) => ({ nome: m.nome, avatar: m.avatar })) } : {}),
            // Porta aberta e os dois toparam mostrar a câmera para quem espia.
            aoVivo: c.aberta && c.vivo?.fase === 'ligado' && !!c.vivo.plateia,
            // Só o clima, sem dizer quem está dentro nem o que está acontecendo.
            nivel: nivelPeloCalor(c),
            // Última mensagem de gente (a Lola não conta): mostra quais estão rolando de verdade.
            ultimaFala: new Date(c.ultimaFala).toISOString(),
            msgs: c.totalMsgs,
          })),
        };
      }),
    });
  });

  // Admin: abre a Casa agora por X minutos (teste ou noite extra).
  app.post('/api/casa/abrir-agora', deps.requireAuth, async (req, res) => {
    const perfil = await carregarPerfil(userDe(req));
    if (!perfil?.admin) { res.status(403).json({ error: 'forbidden' }); return; }
    const minutos = Math.min(240, Math.max(0, Number((req.body as any)?.minutos ?? 60)));
    const ate = new Date(Date.now() + minutos * 60_000).toISOString();
    const teste = minutos > 0 && !!(req.body as any)?.teste;
    const convidados = String((req.body as any)?.convidados || '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')).slice(0, 20);
    await db.run('DELETE FROM system_settings WHERE key = ?', ['casa_aberta_ate']);
    await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', ['casa_aberta_ate', ate, new Date().toISOString()]);
    await db.run('DELETE FROM system_settings WHERE key = ?', ['casa_teste']);
    await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', ['casa_teste', JSON.stringify({ ativo: teste, convidados }), new Date().toISOString()]);
    await db.persist();
    abertaAteCache = { valor: Date.parse(ate), lidoEm: Date.now() };
    testeCache = { ativo: teste, convidados, lidoEm: Date.now() };
    res.json({ ok: true, abertaAte: minutos > 0 ? ate : null, teste, convidados });
  });

  const midiasQueVi = async (sala: Sala, userId: string) => {
    const ids = sala.mensagens.filter((m) => m.tipo === 'midia').map((m) => m.id);
    if (ids.length === 0) return [] as string[];
    const rows = (await db.queryAll(
      `SELECT mensagem_id FROM casa_midia_vistas WHERE user_id = ? AND mensagem_id IN (${ids.map(() => '?').join(',')})`,
      [userId, ...ids],
    )) as any[];
    return rows.map((r) => String(r.mensagem_id));
  };

  // 22/11/2026: "Não entendi nada. Fiquei com vergonha por não saber responder e
  // interagir" (nota 1 em 21/11). Quem nunca entrou numa noite de verdade recebe a dica
  // da Lola com frases prontas. Noite de teste não conta.
  const primeiraNoiteCache = new Map<string, boolean>();
  const ehPrimeiraNoite = async (userId: string) => {
    const chave = `${chaveDaNoite}:${userId}`;
    const cache = primeiraNoiteCache.get(chave);
    if (cache !== undefined) return cache;
    const veio = !!(await db.queryOne(
      "SELECT 1 AS x FROM casa_eventos WHERE user_id = ? AND tipo = 'entrou' AND noite <> ? AND noite NOT LIKE 'teste-%' LIMIT 1",
      [userId, chaveDaNoite],
    ));
    if (primeiraNoiteCache.size > 5000) primeiraNoiteCache.clear();
    primeiraNoiteCache.set(chave, !veio);
    return !veio;
  };
  const estadoPara = async (sala: Sala, userId: string, p: Presente | null) => ({
    midiasVistas: await midiasQueVi(sala, userId),
    sala: { id: sala.id, nome: sala.nome, emoji: sala.emoji, descricao: sala.descricao, nivel: sala.nivel, fundo: await fundoPublico(sala.id) },
    mensagens: sala.mensagens.slice(-150),
    presentes: resumoPresentes(sala, userId).presentes,
    espiando: resumoPresentes(sala, userId).espiando,
    jogo: jogoPublico(sala.jogo, userId),
    eu: { podeFalar: !!p?.podeFalar, querBrincar: !!p?.querBrincar, espiando: !p, espiarRestaMs: p ? null : restaEspiar(userId), pulseira: p?.pulseira ?? null, idPublico: p?.idPublico ?? null, revelado: !!p && p.nome === p.nomeReal, primeiraNoite: p?.podeFalar ? await ehPrimeiraNoite(userId) : false,
      vontades: p?.vontades ?? [], opcoesVontades: p?.podeFalar ? vontadesPara(p.genero) : [],
      podePausar: p?.cat === 'mulher', pausaAte: pausaAtiva(userId) },
    sala_anonima: sala.anonima,
    exibicoes: exibicoesPara(sala, userId),
    podeExibir: podeExibir(sala, p),
  });

  const ultimoAvisoCasalCedo = new Map<string, number>();
  app.post('/api/casa/:sala/entrar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    const userId = userDe(req);
    // Volta automática (o ping não achou a pessoa): se ela está em outra sala, quem a levou foi
    // outra tela. Não puxa de volta: em 26/12 uma aba esquecida derrubava o ao vivo da outra.
    if ((req.body as any)?.voltando === true) {
      const outra = [...salas.values()].find((s) => s !== sala && s.presentes.has(userId));
      if (outra) { res.status(409).json({ error: 'em_outra_sala', sala: outra.id, message: 'A Casa está aberta em outra tela.' }); return; }
    }
    // O estado da sala diz se dá para se exibir ao vivo: precisa da configuração já lida.
    await lerVivo().catch(() => {});
    // Mede as recusas (cota de homens, Suruba, sala trancada...) em casa_uso:
    // em 12/12 39% abriram o mapa e não entraram, e só dava para estimar o
    // motivo pelo log do nginx. Só registra; nunca atrasa nem muda a resposta.
    const jsonOriginal = res.json.bind(res);
    res.json = ((corpo: any) => {
      if (res.statusCode >= 400 && corpo?.error) {
        void db.run('INSERT INTO casa_uso (id, user_id, evento, detalhe, created_at) VALUES (?, ?, ?, ?, ?)',
          [randomUUID(), userId, 'entrada_recusada', `${sala.id}:${String(corpo.error)}`.slice(0, 40), new Date().toISOString()]).catch(() => {});
      }
      return jsonOriginal(corpo);
    }) as typeof res.json;
    const noite = await noitePara(userId);
    if (!noite) { res.status(403).json({ error: 'fechada', message: `A Casa abre ${HORARIO_DA_CASA.toLowerCase()}.` }); return; }
    chaveDaNoite = noite.chave;
    if (!temaAtual) await atualizarTema(noite).catch(() => {});
    if (estaExpulso(userId)) { res.status(403).json({ error: 'expulso', message: 'Você foi retirado(a) da Casa nesta noite. Na próxima noite você pode voltar.' }); return; }
    const perfil = await carregarPerfil(userId);
    if (!perfil) { res.status(404).json({ error: 'not_found' }); return; }
    if (guardada(sala) && !perfil.admin) {
      res.status(404).json({ error: 'guardada', message: 'Essa sala está fechada por enquanto. Que tal o Salão Principal ou o Quarto Cuckold? 😈' });
      return;
    }
    if (trancada(sala, noite) && !perfil.admin && !sala.presentes.has(userId)) {
      res.status(403).json({ error: 'trancada', message: `O ${sala.nome} abre quando a Casa encher mais. Chama mais gente! 😈` });
      return;
    }
    if (sala.semHomens && perfil.cat === 'homem') {
      res.status(403).json({ error: 'so_casais', message: 'A Sala dos Casais é só para casais e mulheres. Que tal o Salão Principal?' });
      return;
    }
    const podeFalar = await podeFalarNaCasa(userId, perfil.cat);
    if (!podeFalar && !perfil.admin) {
      // 27/12/2026 (pedido do dono): a Suruba é só para quem assina; nas outras salas dá para
      // espiar 5 min por noite. O código premium_required abre a tela de assinatura no site.
      for (const s of salas.values()) contarEspiada(s, userId);
      if (sala.id === 'glory') {
        res.status(403).json({ error: 'premium_required', motivo: 'suruba', message: 'Assine para entrar na Suruba.' });
        return;
      }
      if (restaEspiar(userId) <= 0) {
        for (const s of salas.values()) if (s.espiando.delete(userId)) avisarPresentes(s);
        res.status(403).json({ error: 'premium_required', motivo: 'espiada', message: 'Seu tempo espiando acabou por hoje. Assine para continuar na festa.' });
        return;
      }
    } else if (podeFalar && !sala.presentes.has(userId) && perfil.cat === 'homem') {
      // Conferida antes de sair da sala atual: quem encontra a sala cheia continua onde está.
      const convocadoAtivo = sala.convocado && sala.convocado.ate > Date.now() ? sala.convocado : null;
      const souConvocado = convocadoAtivo?.userId === userId;
      const convidado = convitesDeSala.get(userId);
      const temConvite = !!convidado && convidado.sala === sala.id && convidado.ate > Date.now();
      if (temConvite) convitesDeSala.delete(userId);
      else if (contagem(sala).homem + (convocadoAtivo && !souConvocado ? 1 : 0) >= limiteDeHomens(sala)) {
        const pos = sala.fila.indexOf(userId);
        res.status(409).json({
          error: 'lotada_homens',
          posicaoNaFila: pos >= 0 ? pos + 1 : null,
          message: 'A sala está cheia para homens agora (até 2 por casal ou mulher). Entre na fila: quando abrir vaga, a gente te chama.',
        });
        return;
      }
      if (souConvocado) sala.convocado = null;
    }
    ufDeQuemVe.set(userId, perfil.uf);

    // Uma sala por vez.
    for (const outra of salas.values()) {
      if (outra === sala) continue;
      const estavaFalando = outra.presentes.delete(userId);
      if (estavaFalando) registrarEvento(outra.id, 'trocou', userId);
      const saiu = estavaFalando || outra.espiando.delete(userId);
      if (saiu) avisarPresentes(outra);
    }

    if (!podeFalar) {
      sala.presentes.delete(userId);
      sala.espiando.set(userId, Date.now());
      if (!espiouHoje.has(`${noite.chave}:${userId}`)) { espiouHoje.add(`${noite.chave}:${userId}`); registrarEvento(sala.id, 'espiou', userId); }
      avisarPresentes(sala);
      res.json(await estadoPara(sala, userId, null));
      return;
    }
    const jaEstava = sala.presentes.get(userId);
    sala.fila = sala.fila.filter((id) => id !== userId);
    sala.espiando.delete(userId);
    const apelido = sala.anonima ? `Anônimo ${++sala.contadorAnonimo}` : null;
    const p: Presente = jaEstava ?? {
      id: userId, idPublico: sala.anonima ? randomUUID().slice(0, 12) : userId, nomeReal: perfil.nome, avatarReal: perfil.avatar,
      nome: apelido ?? perfil.nome, avatar: sala.anonima ? null : perfil.avatar, genero: perfil.genero, cat: perfil.cat, procura: perfil.procura,
      cidade: perfil.cidade, uf: perfil.uf,
      podeFalar: true, querBrincar: false, ultimoPing: Date.now(), ultimaMsg: 0, ultimaMidia: 0, ultimoConvite: 0, revelarAte: 0,
      pulseira: null, vontades: [], olhares: new Map(), entrouEm: Date.now(),
    };
    p.ultimoPing = Date.now();
    p.foraDaTela = false;
    p.semSinal = false;
    if (!jaEstava) await carregarVontades(p).catch((e) => console.error('[casa] vontades', e));
    sala.presentes.set(userId, p);
    if (!jaEstava) {
      if ((falantes(sala).length === 1 || sala.mensagens.length === 0) && Date.now() - (ultimaSaudacao.get(sala.id) ?? 0) > 30 * 60_000) {
        ultimaSaudacao.set(sala.id, Date.now());
        lola(sala, temaAtual && Math.random() < 0.6 ? sortear(temaAtual.boasVindas) : sortear(BOAS_VINDAS));
      }
      // Quem cai e volta (celular em segundo plano) não gera "chegou" de novo a cada minuto.
      const chaveChegada = `${sala.id}:${userId}`;
      // Chegada não entra mais no chat (era 455 de ~1.150 linhas numa noite): vira
      // uma faixa discreta que some sozinha. A fileira de fotos já mostra quem está.
      if (Date.now() - (ultimaChegada.get(chaveChegada) ?? 0) > 15 * 60_000) {
        emitirParaSala(sala, 'casa.faixa', { sala: sala.id, tipo: 'chegada', nome: p.nome });
      }
      ultimaChegada.set(chaveChegada, Date.now());
      // Recepção da Lola para mulher e casal: no máximo 1 a cada 10 min na sala
      // (antes 30 s/2 min, e o chat virava lista de chegadas).
      const intervaloRecepcao = 10 * 60_000;
      const jaRecebido = recebidosNaNoite.has(`${noite.chave}:${userId}`);
      if ((p.cat === 'casal' || p.cat === 'mulher') && !jaRecebido && falantes(sala).length >= 2 && !salaAnimada(sala) && Date.now() - (ultimaRecepcao.get(sala.id) ?? 0) > intervaloRecepcao) {
        recebidosNaNoite.add(`${noite.chave}:${userId}`);
        ultimaRecepcao.set(sala.id, Date.now());
        lola(sala, sortear(sala.homensLivres ? RECEBE_CUCKOLD : p.cat === 'casal' ? RECEBE_CASAL : RECEBE_MULHER).replace('{nome}', p.nome));
      }
      registrarEvento(sala.id, 'entrou', userId);
      avisarPresentes(sala);
      void deps.premiar(userId, 'casa_entrada', `casa-${noite.chave}`).catch(() => {});
      void premiarQuemConvidou(userId, p.nome).catch((e) => console.error('[casa] convite chegou', e));
      if (p.cat === 'mulher' && perfil.verificado) {
        void mulheresAtivo().then((ativo) => (ativo ? deps.premiar(userId, 'casa_mulher_noite', `casa-mulher-${noite.chave}`) : undefined)).catch(() => {});
      }
      if (ganhaBonusCasalCedo(p.cat, noite.chave)) {
        void deps.premiar(userId, 'casa_casal_cedo', `casa-cedo-${noite.chave}`).catch(() => {});
        // Sem nome de propósito (há sala anônima); no máximo 1 vez a cada 20 min por sala.
        if (Date.now() - (ultimoAvisoCasalCedo.get(sala.id) ?? 0) > 20 * 60_000) {
          ultimoAvisoCasalCedo.set(sala.id, Date.now());
          lola(sala, `🎁 Hoje, casal que entra antes da meia-noite ganha +${TOKENS_CASAL_CEDO} tokens! Chama o casal que você conhece 😈`);
        }
      }
    }
    res.json(await estadoPara(sala, userId, p));
  });

  app.post('/api/casa/:sala/ping', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    const p = sala.presentes.get(userId);
    if (p) {
      const voltou = !!p.semSinal;
      p.ultimoPing = Date.now(); p.foraDaTela = false; p.semSinal = false;
      if (voltou) avisarPresentes(sala);
    }
    else if (sala.espiando.has(userId)) {
      contarEspiada(sala, userId);
      // Acabou o tempo: sai da sala. 1 s de folga para o relógio da tela não chegar antes.
      if (restaEspiar(userId) <= 1000) {
        espiado.set(chaveEspiada(userId), ESPIAR_MS);
        sala.espiando.delete(userId);
        registrarEvento(sala.id, 'espiada_acabou', userId);
        avisarPresentes(sala);
        res.json({ dentro: false, espiadaAcabou: true });
        return;
      }
      res.json({ dentro: true, espiarRestaMs: restaEspiar(userId) });
      return;
    }
    else {
      // Está em outra sala: foi outra tela (outra aba, o endereço antigo, outro aparelho) que
      // levou a pessoa. Esta tela não entra de novo, senão as duas se puxam e o ao vivo cai.
      const outra = [...salas.values()].find((s) => s !== sala && s.presentes.has(userId));
      res.json({ dentro: false, ...(outra ? { outraSala: outra.id } : {}) });
      return;
    }
    res.json({ dentro: true });
  });

  app.post('/api/casa/:sala/sair', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    // Sair da tela (ver um perfil, abrir o chat) não tira da sala: 804 de 1.303 saídas
    // de 07/11 voltaram em menos de 1 min, e a pessoa sumia e "chegava" de novo para
    // os outros. Ela fica até o ping expirar; se voltar antes, nada muda.
    if ((req.body as any)?.temporario) {
      const p = sala.presentes.get(userId);
      if (p) p.foraDaTela = true;
      res.json({ ok: true });
      return;
    }
    contarEspiada(sala, userId);
    sala.espiando.delete(userId);
    if (sala.presentes.delete(userId)) { registrarEvento(sala.id, 'saiu', userId); avisarPresentes(sala); }
    res.json({ ok: true });
  });

  // Fila de espera (homem com a cota da sala cheia).
  app.post('/api/casa/:sala/fila', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    if (!(await noitePara(userId))) { res.status(403).json({ error: 'fechada' }); return; }
    if ((req.body as any)?.entrar !== false && !(await podeFalarNaCasa(userId, (await carregarPerfil(userId))?.cat))) {
      res.status(403).json({ error: 'premium_required', message: 'Assine para entrar na fila.' });
      return;
    }
    sala.fila = sala.fila.filter((id) => id !== userId);
    if ((req.body as any)?.entrar !== false) sala.fila.push(userId);
    const pos = sala.fila.indexOf(userId);
    res.json({ ok: true, posicaoNaFila: pos >= 0 ? pos + 1 : null });
  });

  // Reservar lugar na próxima noite (ou na de hoje): aviso no celular quando abrir.
  app.post('/api/casa/reservar', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const prox = await proximaNoite((req.body as any)?.proxima === true, (await ehDePortugal(userId)) && (await portugalAtivo()));
    if (!prox.chave) { res.status(400).json({ error: 'sem_noite' }); return; }
    if ((req.body as any)?.reservar === false) {
      await db.run('DELETE FROM casa_reservas WHERE user_id = ? AND noite = ?', [userId, prox.chave]);
    } else {
      await db.run(
        'INSERT INTO casa_reservas (user_id, noite, created_at, lembrete) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, noite) DO UPDATE SET lembrete = excluded.lembrete',
        [userId, prox.chave, new Date().toISOString(), (req.body as any)?.lembrete === false ? 0 : 1],
      );
    }
    await db.persist();
    res.json({ ok: true, reservado: (req.body as any)?.reservar !== false, reservas: await totalReservas(prox.chave) });
  });

  // Foto ou vídeo ao vivo na sala, sempre de visualização única.
  app.post('/api/casa/:sala/midia', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    if (Date.now() - p.ultimaMidia < 3000) { res.status(429).json({ error: 'devagar' }); return; }
    const mediaId = String((req.body as any)?.mediaId || '');
    const m = (await db.queryOne('SELECT id, user_id, mime_type FROM media WHERE id = ? LIMIT 1', [mediaId])) as any;
    if (!m || String(m.user_id) !== userId) { res.status(404).json({ error: 'midia' }); return; }
    const tipo: 'foto' | 'video' = String(m.mime_type || '').startsWith('video/') ? 'video' : 'foto';
    const revelacao = !!(req.body as any)?.revelacao;
    const propostaId = String((req.body as any)?.propostaId || '');
    if (propostaId) {
      const pr = propostas.get(propostaId);
      if (!pr || pr.para !== userId || pr.status !== 'aceita') { res.status(410).json({ error: 'expirada', message: 'Esse desafio já acabou.' }); return; }
      propostas.delete(pr.id);
      p.ultimaMidia = Date.now();
      const autor = { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat };
      const rotulo = `😈 Desafio de ${pr.deNome} cumprido: ${pr.texto}`;
      if (pr.privado) publicarPrivado(sala, pr.de, { tipo: 'midia', autor, texto: `🤫 ${rotulo} (só pra você)`, midia: { tipo } }, String(m.id));
      else publicarMsg(sala, { tipo: 'midia', autor, texto: rotulo, midia: { tipo } }, String(m.id));
      await deps.creditar(userId, pr.tokens, 'casa_desafio_recebido', `casa-proposta-${pr.id}`);
      pontuar(userId, 10, 'desafio_sugerido');
      lola(sala, `✅ ${p.nome} cumpriu o desafio de ${pr.deNome} e levou ${pr.tokens} tokens 🔥${pr.privado ? ' (foi só pra quem pediu 🤫)' : ''}`);
      emitirPara(pr.de, 'casa.proposta.fim', { id: pr.id, cumprida: true, nome: p.nome, tokens: pr.tokens });
      liberarRevelacao(sala, p);
      res.json({ ok: true });
      return;
    }
    // Observação junto da foto/vídeo: mesmas regras do chat (sem link, moderação).
    const legenda = String((req.body as any)?.legenda || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (legenda && LINK_PROIBIDO.test(legenda)) {
      res.status(400).json({ error: 'link', message: 'Links não são permitidos na sala. Chame a pessoa pra cabine 😉' });
      return;
    }
    if (legenda) {
      const barrada = await bloqueioRapido(p.id, p.nome, legenda, sala.nome);
      if (barrada) { res.status(400).json({ error: 'moderacao', message: barrada }); return; }
    }
    if (revelacao && p.revelarAte < Date.now()) {
      res.status(403).json({ error: 'sem_revelacao', message: 'A revelação fica liberada por 5 minutos depois de cumprir um desafio.' });
      return;
    }
    p.ultimaMidia = Date.now();
    p.ultimoPing = Date.now();
    p.foraDaTela = false;
    p.semSinal = false;
    const j = sala.jogo;
    // "Para todos verem": fica aberta na sala (quem assina vê quantas vezes quiser).
    // Desafios, duelos, relâmpago e revelação continuam de visualização única.
    const emJogo = (j?.tipo === 'foto' && j.alvoId === userId) || (j?.tipo === 'duelo' && (j.aId === userId || j.bId === userId) && j.fase === 'fotos') || j?.tipo === 'relampago' || (j?.tipo === 'palco' && j.fase === 'show' && j.alvoId === userId);
    const livre = !!(req.body as any)?.livre && !revelacao && !emJogo;
    let rotulo = livre
      ? (tipo === 'video' ? '🎥 Vídeo para todos' : '📸 Foto para todos')
      : (tipo === 'video' ? '🎥 Vídeo de visualização única' : '📸 Foto de visualização única');
    if (revelacao) {
      rotulo = `👀 Revelação de ${p.nome}: ${PRECO_REVELACAO} tokens para abrir (vão para ${p.nome})`;
      p.revelarAte = 0;
    } else if (j?.tipo === 'foto' && j.alvoId === userId) rotulo = `📸 Desafio cumprido: ${j.tema.replace(`${p.nome}, `, '')}`;
    else if (j?.tipo === 'duelo' && (j.aId === userId || j.bId === userId) && j.fase === 'fotos') rotulo = `🔥 Foto do duelo (${j.tema})`;
    else if (j?.tipo === 'palco' && j.fase === 'show' && j.alvoId === userId && j.escolhida !== PALCO_ESCOLHER) rotulo = `🎭 No palco: ${j.escolhida}`;
    else if (j?.tipo === 'relampago') rotulo = `⚡ Relâmpago: ${tipo === 'video' ? 'vídeo' : 'foto'} de ${p.nome}`;
    publicarMsg(sala, {
      tipo: 'midia',
      autor: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat },
      texto: rotulo,
      midia: { tipo, ...(revelacao ? { preco: PRECO_REVELACAO } : {}), ...(livre ? { livre: true } : {}) },
      ...(legenda ? { legenda } : {}),
    }, String(m.id));

    // Conta para o desafio da vez.
    if (!revelacao && j) {
      if (j.tipo === 'foto' && j.alvoId === userId) {
        lola(sala, `🔥 ${p.nome} cumpriu o desafio! +5 tokens. Abram (1 vez) e comentem 😈`);
        void deps.premiar(userId, 'casa_desafio', `casa-foto-${j.id}`).catch(() => {});
        pontuar(userId, 10, 'desafio_foto');
        liberarRevelacao(sala, p);
        await encerrarJogo(sala, 'fim');
      } else if (j.tipo === 'palco' && j.fase === 'show' && j.alvoId === userId && j.escolhida !== PALCO_ESCOLHER) {
        cumpriuNoPalco(sala, j, `👑 A esposa de ${p.nome} arrasou no palco! +5 tokens. Abram (1 vez) e façam barulho 🔥`);
        await encerrarJogo(sala, 'fim');
      } else if (j.tipo === 'duelo' && j.fase === 'fotos' && (j.aId === userId || j.bId === userId) && !j.enviados.has(userId)) {
        j.enviados.add(userId);
        pontuar(userId, 5, 'duelo_participou');
        liberarRevelacao(sala, p);
        if (j.enviados.size === 2) {
          j.fase = 'votacao';
          j.fimEm = Date.now() + 120_000;
          lola(sala, `🗳️ As duas fotos chegaram! Abram (1 vez) e votem: ${j.aNome} ou ${j.bNome}? 2 minutos!`);
        }
        avisarJogo(sala);
      } else if (j.tipo === 'relampago' && !j.cumpriram.has(userId) && (j.quem === 'todos' || p.cat === 'casal')) {
        j.cumpriram.add(userId);
        pontuar(userId, 5, 'relampago_cumpriu');
        liberarRevelacao(sala, p);
        if (!j.vencedor) {
          j.vencedor = { id: userId, nome: p.nome };
          lola(sala, `⚡ ${p.nome} foi o primeiro! +10 tokens 🔥 Ainda dá tempo pros outros mostrarem que também têm coragem 😏`);
          void deps.premiar(userId, 'casa_relampago', `casa-relampago-${j.id}`).catch(() => {});
          pontuar(userId, 15, 'relampago_primeiro');
        }
        avisarJogo(sala);
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/casa/:sala/midia/:msgId/ver', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required', message: 'Assine para ver as fotos e vídeos da Casa.' }); return; }
    const row = (await db.queryOne(
      `SELECT cm.id, cm.autor_id, cm.destino_id, med.filename, med.mime_type FROM casa_mensagens cm
         JOIN media med ON med.id = cm.media_id WHERE cm.id = ? AND cm.sala = ? AND cm.tipo <> 'removida' LIMIT 1`,
      [String(req.params.msgId), sala.id],
    )) as any;
    if (!row || (row.destino_id && String(row.destino_id) !== userId)) { res.status(404).json({ error: 'not_found' }); return; }
    if (sala.mensagens.find((x) => x.id === String(row.id))?.midia?.livre) {
      res.json({ url: `/uploads/${String(row.filename)}`, mime: row.mime_type ? String(row.mime_type) : null, livre: true });
      return;
    }
    if (String(row.autor_id) === userId) { res.status(400).json({ error: 'propria', message: 'É de visualização única: nem quem enviou abre de novo.' }); return; }
    const ja = await db.queryOne('SELECT 1 AS x FROM casa_midia_vistas WHERE mensagem_id = ? AND user_id = ?', [String(row.id), userId]);
    if (ja) { res.status(410).json({ error: 'ja_vista', message: 'Você já abriu esta mídia.' }); return; }
    // ON CONFLICT: toque duplo manda 2 pedidos juntos; os dois passam no 'ja' acima e o 2º estourava a chave (5 erros em 12/12).
    await db.run('INSERT INTO casa_midia_vistas (mensagem_id, user_id, viewed_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [String(row.id), userId, new Date().toISOString()]);
    await db.persist();
    res.json({ url: `/uploads/${String(row.filename)}`, mime: row.mime_type ? String(row.mime_type) : null });
  });

  // ─── Admin: tudo o que aconteceu na Casa, noite por noite ─────────────────
  // Quanto tempo as pessoas ficam, noite a noite (só existe a partir de quando a saída é registrada).
  // ─── Avaliação d'A Casa (nota 1 a 5 + sugestão), pedida ao sair a quem ficou 20+ min (uma por noite) ───
  // Desde 30/11/2026: uma avaliação por NOITE (antes era uma na vida, e só 13 de 247 avaliaram em 28/11),
  // e só pergunta a quem ficou 20 minutos ou mais (quem saiu em 2 min não tem o que avaliar).
  const noiteDaAvaliacao = async (userId: string) => {
    const desde = new Date(Date.now() - 8 * 3600_000).toISOString();
    const r = (await db.queryOne(
      `SELECT noite, MIN(created_at) AS ini, MAX(created_at) AS fim FROM casa_eventos
        WHERE user_id = ? AND created_at >= ? AND noite NOT LIKE 'teste-%'
        GROUP BY noite ORDER BY MAX(created_at) DESC LIMIT 1`,
      [userId, desde],
    )) as any;
    if (!r) return null;
    return { noite: String(r.noite), minutos: (Date.parse(String(r.fim)) - Date.parse(String(r.ini))) / 60_000 };
  };
  app.get('/api/casa/avaliacao', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const n = await noiteDaAvaliacao(userId);
    const ja = n ? await db.queryOne('SELECT 1 AS x FROM casa_avaliacoes WHERE user_id = ? AND noite = ? LIMIT 1', [userId, n.noite]) : null;
    res.json({ jaAvaliou: !!ja, perguntar: !!n && !ja && n.minutos >= 20 });
  });
  app.post('/api/casa/avaliacao', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const nota = Number((req.body as any)?.nota);
    const sugestao = String((req.body as any)?.sugestao ?? '').trim().slice(0, 1000) || null;
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) { res.status(400).json({ error: 'nota_invalida' }); return; }
    const noite = (await noiteDaAvaliacao(userId))?.noite ?? (await noiteAtual())?.chave ?? (chaveDaNoite || null);
    if (await db.queryOne("SELECT 1 AS x FROM casa_avaliacoes WHERE user_id = ? AND COALESCE(noite, '') = COALESCE(?, '') LIMIT 1", [userId, noite])) { res.json({ ok: true, jaAvaliou: true }); return; }
    await db.run('INSERT INTO casa_avaliacoes (id, user_id, noite, nota, sugestao, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), userId, noite, nota, sugestao, new Date().toISOString()]);
    await db.persist();
    res.json({ ok: true });
  });
  app.get('/api/casa/admin/avaliacoes', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const resumo = (await db.queryOne('SELECT COUNT(*) AS total, AVG(nota) AS media FROM casa_avaliacoes', [])) as any;
    const porNota = (await db.queryAll('SELECT nota, COUNT(*) AS c FROM casa_avaliacoes GROUP BY nota', [])) as any[];
    const ultimas = (await db.queryAll(
      `SELECT a.nota, a.sugestao, a.noite, a.created_at, u.name, u.gender FROM casa_avaliacoes a
         LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 100`, [],
    )) as any[];
    res.json({
      total: Number(resumo?.total || 0),
      media: resumo?.media != null ? Math.round(Number(resumo.media) * 10) / 10 : null,
      porNota: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, Number(porNota.find((r) => Number(r.nota) === n)?.c || 0)])),
      ultimas: ultimas.map((r) => ({ nota: Number(r.nota), sugestao: r.sugestao ? String(r.sugestao) : null, noite: r.noite ? String(r.noite) : null, em: String(r.created_at), nome: r.name ? String(r.name) : 'Conta apagada', genero: r.gender ? String(r.gender) : null })),
    });
  });

  app.get('/api/casa/admin/permanencia', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noites = (await db.queryAll(
      "SELECT DISTINCT noite FROM casa_eventos WHERE noite NOT LIKE 'teste%' ORDER BY noite DESC LIMIT 8", [],
    )) as { noite: string }[];
    const lista = [];
    for (const { noite } of noites) {
      const resumo = await permanenciaDaNoite(String(noite));
      if (resumo) lista.push({ noite: String(noite), ...resumo });
    }
    res.json({ noites: lista });
  });

  app.get('/api/casa/admin/noites', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noites = (await db.queryAll(
      `SELECT noite, COUNT(*) AS mensagens,
              SUM(CASE WHEN tipo = 'midia' THEN 1 ELSE 0 END) AS midias,
              COUNT(DISTINCT autor_id) AS falaram, MIN(created_at) AS inicio, MAX(created_at) AS fim
         FROM casa_mensagens GROUP BY noite ORDER BY noite DESC LIMIT 60`,
      [],
    )) as any[];
    const eventos = (await db.queryAll(
      `SELECT noite, COUNT(DISTINCT CASE WHEN tipo = 'entrou' THEN user_id END) AS pessoas,
              SUM(CASE WHEN tipo = 'cabine' THEN 1 ELSE 0 END) AS cabines
         FROM casa_eventos GROUP BY noite`,
      [],
    )) as any[];
    const porNoite = new Map(eventos.map((e) => [String(e.noite), e]));
    const reservas = (await db.queryAll('SELECT noite, COUNT(*) AS c FROM casa_reservas GROUP BY noite', [])) as any[];
    const resPorNoite = new Map(reservas.map((r) => [String(r.noite), Number(r.c || 0)]));
    res.json({
      noites: noites.map((n) => ({
        noite: String(n.noite),
        mensagens: Number(n.mensagens || 0),
        midias: Number(n.midias || 0),
        falaram: Number(n.falaram || 0),
        pessoas: Number(porNoite.get(String(n.noite))?.pessoas || 0),
        cabines: Number(porNoite.get(String(n.noite))?.cabines || 0),
        reservas: resPorNoite.get(String(n.noite)) ?? 0,
        inicio: n.inicio, fim: n.fim,
      })),
    });
  });

  app.get('/api/casa/admin/noites/:noite', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noite = String(req.params.noite);
    const mensagens = (await db.queryAll(
      `SELECT cm.id, cm.sala, cm.tipo, cm.texto, cm.created_at, cm.autor_id, u.name AS autor_nome, u.gender AS autor_genero,
              (SELECT name FROM users d WHERE d.id = cm.destino_id) AS destino_nome,
              med.filename, med.mime_type,
              (SELECT COUNT(*) FROM casa_midia_vistas v WHERE v.mensagem_id = cm.id) AS vistas
         FROM casa_mensagens cm
         LEFT JOIN users u ON u.id = cm.autor_id
         LEFT JOIN media med ON med.id = cm.media_id
        WHERE cm.noite = ? ORDER BY cm.created_at ASC LIMIT 5000`,
      [noite],
    )) as any[];
    const cabines = (await db.queryAll(
      `SELECT e.created_at, a.name AS a_nome, b.name AS b_nome FROM casa_eventos e
         LEFT JOIN users a ON a.id = e.user_id LEFT JOIN users b ON b.id = e.outro_id
        WHERE e.noite = ? AND e.tipo = 'cabine' ORDER BY e.created_at ASC`,
      [noite],
    )) as any[];
    res.json({
      mensagens: mensagens.map((m) => ({
        id: String(m.id), sala: String(m.sala), tipo: String(m.tipo), criadoEm: String(m.created_at),
        texto: `${String(m.texto || '')}${m.destino_nome ? ` [privado para ${String(m.destino_nome)}]` : ''}`,
        autor: m.autor_id ? { id: String(m.autor_id), nome: String(m.autor_nome || 'conta excluída'), genero: m.autor_genero ? String(m.autor_genero) : '' } : null,
        midia: m.filename ? { url: `/uploads/${String(m.filename)}`, mime: String(m.mime_type || ''), vistas: Number(m.vistas || 0) } : null,
      })),
      cabines: cabines.map((c) => ({ criadoEm: String(c.created_at), a: String(c.a_nome || '?'), b: String(c.b_nome || '?') })),
    });
  });

  app.post('/api/casa/:sala/brincar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    p.querBrincar = !!(req.body as any)?.quer;
    if (p.querBrincar) naoQuerBrincar.delete(`${chaveDaNoite}:${p.id}`); else naoQuerBrincar.add(`${chaveDaNoite}:${p.id}`);
    avisarPresentes(sala);
    res.json({ ok: true, querBrincar: p.querBrincar });
  });

  // Push para quem foi marcado com @ (o app aberto já avisa na tela). Sem o texto da
  // mensagem, porque aparece na tela bloqueada, e no máximo 1 por minuto de cada pessoa.
  const ultimaMarcacao = new Map<string, number>();
  const avisarMarcados = async (sala: Sala, autor: Presente, texto: string) => {
    try {
      const alvos = quemFoiMarcado(texto, [...sala.presentes.values()].filter((x) => x.id !== autor.id)).slice(0, 5);
      for (const alvo of alvos) {
        const chave = `${autor.id}:${alvo.id}`;
        if (Date.now() - (ultimaMarcacao.get(chave) ?? 0) < 60_000) continue;
        if (await bloqueados(autor.id, alvo.id)) continue;
        ultimaMarcacao.set(chave, Date.now());
        avisarSeFora(alvo.id, `💬 ${autor.nome} marcou você no ${sala.nome}`, 'Toque para voltar e responder 😏', `/casa?sala=${sala.id}`);
      }
    } catch (e) {
      console.error('[casa] push de marcação:', e);
    }
  };

  // Responderam sua mensagem na sala e você saiu da Casa: aviso no sino (e no celular).
  // Fora do Glory Hole o id público é o id real, então funciona mesmo se a pessoa já saiu da sala.
  const avisarRespondido = async (sala: Sala, autor: Presente, respondida: Msg) => {
    try {
      if ((respondida.tipo !== 'pessoa' && respondida.tipo !== 'midia') || !respondida.autor?.id) return;
      const alvo = acharPublico(sala, respondida.autor.id)?.id ?? (sala.anonima ? null : respondida.autor.id);
      if (!alvo || alvo === autor.id || (await bloqueados(autor.id, alvo))) return;
      const oque = respondida.tipo === 'midia' ? 'comentou sua foto' : 'respondeu você';
      avisarSeFora(alvo, `💬 ${autor.nome} ${oque} no ${sala.nome}`, 'A conversa está rolando. Toque para voltar 😈', `/casa?sala=${sala.id}`);
    } catch (e) {
      console.error('[casa] aviso de resposta:', e);
    }
  };

  app.post('/api/casa/:sala/mensagem', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    const texto = String((req.body as any)?.texto || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (!texto) { res.status(400).json({ error: 'texto_vazio' }); return; }
    if (LINK_PROIBIDO.test(texto)) {
      res.status(400).json({ error: 'link', message: 'Links não são permitidos na sala. Chame a pessoa pra cabine 😉' });
      return;
    }
    if (Date.now() - p.ultimaMsg < 1200) { res.status(429).json({ error: 'devagar' }); return; }
    const calado = caladoAte.get(p.id) ?? 0;
    if (calado > Date.now()) {
      const min = Math.max(1, Math.ceil((calado - Date.now()) / 60_000));
      res.status(403).json({ error: 'calado', message: `${MSG_CALADO} Falta${min === 1 ? '' : 'm'} ${min} min.` });
      return;
    }
    // Homem cobrando foto/nude: 1ª vez a Lola avisa em particular; na 2ª, 5 min sem falar.
    const cobrando = p.cat === 'homem' && ehCobrancaDeNude(texto);
    if (cobrando) {
      const chave = `${chaveDaNoite ?? 'sem-noite'}:${p.id}`;
      const vezes = (cobrancasDaNoite.get(chave) ?? 0) + 1;
      cobrancasDaNoite.set(chave, vezes);
      if (vezes >= 2) {
        caladoAte.set(p.id, Date.now() + CALADO_POR_MS);
        registrarEvento(sala.id, 'calado', p.id);
        res.status(403).json({ error: 'calado', message: MSG_CALADO });
        return;
      }
    }
    p.ultimaMsg = Date.now();
    p.ultimoPing = Date.now();
    p.foraDaTela = false;
    p.semSinal = false;
    const barrada = await bloqueioRapido(p.id, p.nome, texto, sala.nome);
    if (barrada) { res.status(400).json({ error: 'moderacao', message: barrada }); return; }
    const respondida = sala.mensagens.find((m) => m.id === String((req.body as any)?.respostaA || ''));
    // Promotores da Casa conversam só entre eles: não dá para responder a eles.
    const resposta = respondida && respondida.tipo !== 'sistema' && respondida.tipo !== 'promotor' && !respondida.autor?.id.startsWith('promotor:')
      ? { id: respondida.id, nome: respondida.autor?.nome ?? 'Lola', trecho: respondida.tipo === 'midia' ? (respondida.midia?.tipo === 'video' ? '🎥 vídeo' : '📸 foto') : respondida.texto.slice(0, 80) }
      : undefined;
    const contatos = new Set(quemFoiMarcado(texto, [...sala.presentes.values()]).map((alvo) => alvo.id));
    const autorRespondido = respondida?.autor ? acharPublico(sala, respondida.autor.id) : undefined;
    if (autorRespondido) contatos.add(autorRespondido.id);
    contatos.delete(p.id);
    for (const alvoId of contatos) if (!(await contatoPermitido(res, p.id, alvoId))) return;
    for (const alvoId of contatos) if (!abordagemPermitida(res, p.id, alvoId)) return;
    for (const alvoId of contatos) await registrarIniciativa(p.id, alvoId);
    const publicada = publicarMsg(sala, { tipo: 'pessoa', autor: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat }, texto, ...(resposta ? { resposta } : {}) });
    moderarDepois(p.nome, texto, sala.nome, contextoDe(sala.mensagens, publicada.id));
    void avisarMarcados(sala, p, texto);
    if (respondida) void avisarRespondido(sala, p, respondida);
    if (respondida) oiFoiRespondido(sala, respondida.id, p.id);
    registrarFalaParaOi(sala, p, publicada.id, texto, !!respondida);
    if (!respondida) void ponteDaCidade(sala, p, publicada.id, texto).catch(() => {});
    if (cobrando) emitirPara(p.id, 'casa.aviso', { texto: AVISO_COBRANCA });
    // Perdido ou com dúvida de uso: a Lola responde na hora, citando a pessoa.
    const ajuda = !respondida || respondida.tipo !== 'lola' ? respostaDeAjuda(texto) : null;
    if (ajuda && Date.now() - (ajudaDada.get(`${p.id}:${ajuda.slice(0, 20)}`) ?? 0) > 3 * 60_000) {
      ajudaDada.set(`${p.id}:${ajuda.slice(0, 20)}`, Date.now());
      if (ajudaDada.size > 5000) ajudaDada.clear();
      lolaReservada(sala, [p.id], { texto: ajuda, resposta: { id: publicada.id, nome: p.nome, trecho: texto.slice(0, 80) } }, true);
    }
    if (respondida?.tipo === 'lola') void responderComoLola(sala, p, texto, respondida.texto, publicada.id);
    if (respondida?.tipo === 'anfitriao') void responderComoAnfitrioes(sala, p, texto, publicada.id);
    res.json({ ok: true });
  });

  // Reação na mensagem: tocar de novo no mesmo emoji tira a reação.
  // Apagar a própria mensagem/foto/vídeo da sala (some para todos e o link deixa de abrir).
  app.post('/api/casa/:sala/mensagem/:msgId/apagar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    const msgId = String(req.params.msgId);
    const row = (await db.queryOne('SELECT autor_id FROM casa_mensagens WHERE id = ? AND sala = ? LIMIT 1', [msgId, sala.id])) as any;
    if (!row || String(row.autor_id) !== userId) { res.status(403).json({ error: 'nao_e_sua', message: 'Só dá para apagar o que você mandou.' }); return; }
    removerMsgDaSala(sala, msgId);
    res.json({ ok: true });
  });

  // "Fulano está digitando…" na sala e na cabine. O app manda no máximo a cada 3 s
  // enquanto a pessoa digita; aqui só repassa (com freio de 2 s por pessoa).
  const ultimoDigitando = new Map<string, number>();
  const podeAvisarDigitando = (chave: string) => {
    const agora = Date.now();
    if (agora - (ultimoDigitando.get(chave) ?? 0) < 2000) return false;
    ultimoDigitando.set(chave, agora);
    return true;
  };
  app.post('/api/casa/:sala/digitando', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p || !p.podeFalar) { res.json({ ok: false }); return; }
    p.ultimoPing = Date.now();
    p.foraDaTela = false;
    p.semSinal = false;
    if (podeAvisarDigitando(`${sala.id}:${p.id}`)) emitirParaSala(sala, 'casa.digitando', { sala: sala.id, id: p.idPublico, nome: p.nome });
    res.json({ ok: true });
  });
  app.post('/api/casa/cabine/:id/digitando', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.json({ ok: false }); return; }
    c.ultimoDigitando = Date.now();
    if (podeAvisarDigitando(`cab:${c.id}:${userId}`)) {
      for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) {
        if (id !== userId) emitirPara(id, 'casa.cabine.digitando', { cabineId: c.id, id: m.idPublico, nome: m.nome });
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/casa/:sala/reagir', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    const emoji = String((req.body as any)?.emoji || '');
    const msg = sala.mensagens.find((m) => m.id === String((req.body as any)?.mensagemId || ''));
    if (!REACOES_DA_CASA.includes(emoji) || !msg || msg.tipo === 'sistema') { res.status(400).json({ error: 'reacao' }); return; }
    const autor = msg.autor ? acharPublico(sala, msg.autor.id) : undefined;
    const removendo = msg.reacoes?.[emoji]?.includes(p.idPublico);
    if (autor && autor.id !== p.id && !removendo && !(await contatoPermitido(res, p.id, autor.id))) return;
    msg.reacoes ??= {};
    const lista = msg.reacoes[emoji] ?? [];
    msg.reacoes[emoji] = lista.includes(p.idPublico) ? lista.filter((x) => x !== p.idPublico) : [...lista, p.idPublico];
    if (msg.reacoes[emoji].length === 0) delete msg.reacoes[emoji];
    if (autor && autor.id !== p.id) {
      if (Object.values(msg.reacoes).some((ids) => ids.includes(p.idPublico))) await registrarIniciativa(p.id, autor.id, msg.id);
      else { await db.run('DELETE FROM casa_eventos WHERE id = ?', [`contato:${msg.id}:${p.id}`]); await db.persist(); }
    }
    // Reagir também é responder: quem falou já não está sozinho.
    oiFoiRespondido(sala, msg.id, p.id);
    emitirParaSala(sala, 'casa.reacao', { sala: sala.id, mensagemId: msg.id, reacoes: msg.reacoes });
    const total = Object.values(msg.reacoes).reduce((n, ids) => n + ids.length, 0);
    if (total >= 3 && msg.tipo === 'pessoa' && msg.autor && !comentadas.has(msg.id) && !salaAnimada(sala) && Date.now() - (ultimoComentario.get(sala.id) ?? 0) > 60_000) {
      comentadas.add(msg.id);
      ultimoComentario.set(sala.id, Date.now());
      lola(sala, sortear(COMENTA_QUENTE).replace('{nome}', msg.autor.nome));
    }
    res.json({ ok: true, reacoes: msg.reacoes });
  });

  app.post('/api/casa/:sala/jogo', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    const { jogoId, valor } = (req.body || {}) as { jogoId?: string; valor?: unknown };
    const j = sala.jogo;
    if (!j || j.id !== jogoId) { res.status(410).json({ error: 'jogo_encerrado' }); return; }

    let ganhou = 0;
    if (j.tipo === 'enquete' || j.tipo === 'eu_nunca') {
      const i = Number(valor);
      if (!Number.isInteger(i) || i < 0 || i >= j.opcoes.length) { res.status(400).json({ error: 'opcao' }); return; }
      if (!j.votos.has(userId)) { pontuar(userId, PONTOS_VOTO, 'voto'); ganhou = PONTOS_VOTO; }
      j.votos.set(userId, i);
      avisarJogo(sala);
    } else if (j.tipo === 'quiz') {
      const i = Number(valor);
      if (j.votos.has(userId) || !Number.isInteger(i)) { res.json({ ok: true }); return; }
      j.votos.set(userId, i);
      pontuar(userId, i === j.correta ? PONTOS_QUIZ : PONTOS_VOTO, i === j.correta ? 'quiz_acertou' : 'voto');
      if (i === j.correta) {
        sala.jogo = null;
        sala.proximoJogoEm = Date.now() + INTERVALO_JOGO_MS();
        lola(sala, `🏆 ${p.nome} acertou primeiro: "${j.opcoes[j.correta]}". +3 tokens! 🔥`);
        void deps.premiar(userId, 'casa_quiz', `casa-quiz-${j.id}`).catch(() => {});
        avisarJogo(sala);
        res.json({ ok: true, acertou: true, pontos: PONTOS_QUIZ });
        return;
      }
      res.json({ ok: true, acertou: false, pontos: PONTOS_VOTO });
      return;
    } else if (j.tipo === 'vd') {
      if (j.alvoId !== userId) { res.status(403).json({ error: 'nao_e_sua_vez' }); return; }
      const escolha = String(valor);
      if (escolha === 'passo') {
        lola(sala, `${p.nome} passou a vez 😏 Tudo bem, aqui ninguém é obrigado a nada.`);
      } else if (escolha === 'verdade') {
        lola(sala, `🗣️ VERDADE: ${itemDoBanco(sala, VERDADES, 've', p.cat, 'verdades').replace('{nome}', p.nome)}`);
      } else if (escolha === 'desafio') {
        lola(sala, `😈 DESAFIO: ${itemDoBanco(sala, DESAFIOS, 'de', p.cat, 'desafios').replace('{nome}', p.nome)}`);
      } else { res.status(400).json({ error: 'opcao' }); return; }
      await encerrarJogo(sala, 'fim');
    } else if (j.tipo === 'foto') {
      if (j.alvoId !== userId || String(valor) !== 'passo') { res.status(400).json({ error: 'opcao' }); return; }
      lola(sala, `${p.nome} passou o desafio da foto 😏 Tudo bem, aqui ninguém é obrigado a nada.`);
      await encerrarJogo(sala, 'fim');
    } else if (j.tipo === 'duelo') {
      if (j.fase !== 'votacao') { res.status(409).json({ error: 'ainda_nao', message: 'A votação abre quando os dois mandarem a foto.' }); return; }
      if (userId === j.aId || userId === j.bId) { res.status(403).json({ error: 'parte', message: 'Quem está no duelo não vota 😉' }); return; }
      if (valor !== 'a' && valor !== 'b') { res.status(400).json({ error: 'opcao' }); return; }
      if (!j.votos.has(userId)) { pontuar(userId, PONTOS_VOTO, 'voto'); ganhou = PONTOS_VOTO; }
      j.votos.set(userId, valor);
      avisarJogo(sala);
    } else if (j.tipo === 'palco') {
      if (j.fase === 'convite') {
        if (!podeSubirNoPalco(p)) { res.status(403).json({ error: 'so_casais', message: 'O palco é para casais (ele e ela) 😉' }); return; }
        if (valor === 'passo') {
          // Quem tinha a preferência passou: libera na hora para os outros casais.
          if (j.preferidos.delete(userId) && j.preferidos.size === 0) j.aberto = true;
          avisarJogo(sala);
        } else {
          if (!j.aberto && !j.preferidos.has(userId)) { res.status(409).json({ error: 'ainda_nao', message: 'O palco abre para vocês em alguns segundos 😈' }); return; }
          subirNoPalco(sala, p);
        }
      } else if (j.alvoId === userId) {
        if (valor !== 'passo') { res.status(403).json({ error: 'parte', message: 'Quem está no palco não vota 😉' }); return; }
        lola(sala, `🎭 ${p.nome} passou desta vez 😏 Tudo bem, aqui ninguém é obrigado a nada.`);
        await encerrarJogo(sala, 'fim');
      } else if (j.fase === 'votacao') {
        const i = Number(valor);
        if (!Number.isInteger(i) || i < 0 || i >= j.opcoes.length) { res.status(400).json({ error: 'opcao' }); return; }
        if (!j.votos.has(userId)) { pontuar(userId, PONTOS_VOTO, 'voto'); ganhou = PONTOS_VOTO; }
        j.votos.set(userId, i);
        avisarJogo(sala);
      } else { res.status(403).json({ error: 'nao_e_sua_vez' }); return; }
    } else if (j.tipo === 'relampago') {
      res.status(400).json({ error: 'use_a_camera' });
      return;
    } else if (j.tipo === 'match') {
      if (j.aId !== userId && j.bId !== userId) { res.status(403).json({ error: 'nao_e_sua_vez' }); return; }
      j.respostas.set(userId, valor === true || valor === 'sim');
      if (valor !== true && valor !== 'sim') {
        lola(sala, 'Não rolou desta vez 😉 Mas a noite é longa…');
        await encerrarJogo(sala, 'fim');
      } else if (j.respostas.get(j.aId) && j.respostas.get(j.bId)) {
        const pa = sala.presentes.get(j.aId);
        const pb = sala.presentes.get(j.bId);
        if (pa && pb && !(await bloqueados(pa.id, pb.id))) {
          criarCabine(sala, pa, pb);
          lolaExtra(sala, `🚪🔥 ${j.aNome} e ${j.bNome} foram pra cabine! Comportem-se… ou não 😈`);
        }
        await encerrarJogo(sala, 'fim');
      } else {
        avisarJogo(sala);
      }
    }
    res.json({ ok: true, ...(ganhou ? { pontos: ganhou } : {}) });
  });

  // Desafio sugerido: um perfil propõe a outro, valendo tokens.
  app.get('/api/casa/sugestoes-de-desafio', deps.requireAuth, async (_req, res) => {
    res.json({ sugestoes: SUGESTOES_DE_DESAFIO.map((x) => ({ texto: x.t, nivel: x.n })) });
  });

  app.post('/api/casa/:sala/propor', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const corpo = (req.body || {}) as { para?: string; texto?: string; tokens?: number; privado?: boolean };
    const alvo = sala ? acharPublico(sala, String(corpo.para || '')) : undefined;
    if (!sala || !p || !alvo || alvo.id === userId) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está mais na sala.' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    if (alvo.pulseira === 'vermelha') { res.status(409).json({ error: 'so_olhando', message: `${alvo.nome} está de pulseira vermelha (só olhando hoje).` }); return; }
    const texto = String(corpo.texto || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (texto.length < 3) { res.status(400).json({ error: 'texto', message: 'Escreva o desafio.' }); return; }
    if (/https?:\/\/|www\.|wa\.me|t\.me/i.test(texto)) { res.status(400).json({ error: 'link', message: 'Sem links no desafio.' }); return; }
    const barradaProposta = await bloqueioRapido(userId, p.nome, texto, sala.nome);
    if (barradaProposta) { res.status(400).json({ error: 'moderacao', message: barradaProposta }); return; }
    const tokens = Math.round(Number(corpo.tokens || 0));
    if (!Number.isFinite(tokens) || tokens < 3 || tokens > 100) { res.status(400).json({ error: 'tokens', message: 'Ofereça de 3 a 100 tokens.' }); return; }
    const minhas = [...propostas.values()].filter((x) => x.de === userId);
    if (minhas.length >= 3) { res.status(429).json({ error: 'muitas', message: 'Você já tem 3 desafios esperando resposta.' }); return; }
    if (minhas.some((x) => x.para === alvo.id)) { res.status(409).json({ error: 'repetida', message: 'Você já tem um desafio esperando essa pessoa.' }); return; }
    if (await bloqueados(userId, alvo.id)) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!(await contatoPermitido(res, userId, alvo.id))) return;
    if (!abordagemPermitida(res, userId, alvo.id)) return;
    const id = randomUUID();
    const pago = await deps.debitar(userId, tokens, 'casa_desafio_reservado', `casa-proposta-${id}`);
    if (!pago) { res.status(402).json({ error: 'insufficient_tokens', message: `Você não tem ${tokens} tokens.` }); return; }
    const pr: Proposta = {
      id, de: userId, deNome: p.nome, para: alvo.id, paraNome: alvo.nome, sala: sala.id,
      texto, tokens, privado: !!corpo.privado, status: 'pendente', criadoEm: Date.now(), prazo: 0,
    };
    propostas.set(id, pr);
    registrarEvento(sala.id, 'proposta', userId, alvo.id);
    avisarSeFora(alvo.id, `😈 ${p.nome} te propôs um desafio na Casa!`, 'Vale tokens. Toque para ver e responder.');
    emitirPara(alvo.id, 'casa.proposta', {
      id, texto, tokens, privado: pr.privado, de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat },
    });
    res.json({ ok: true, id });
  });

  app.post('/api/casa/proposta/:id/responder', deps.requireAuth, async (req, res) => {
    const pr = propostas.get(String(req.params.id));
    const userId = userDe(req);
    if (!pr || pr.para !== userId || pr.status !== 'pendente') { res.status(410).json({ error: 'expirada', message: 'Esse desafio expirou.' }); return; }
    const sala = salas.get(pr.sala);
    if (!(req.body as any)?.aceitar) {
      await devolverProposta(pr, `${pr.paraNome} recusou desta vez: os tokens voltaram.`);
      res.json({ ok: true });
      return;
    }
    pr.status = 'aceita';
    pr.prazo = Date.now() + 5 * 60_000;
    emitirPara(pr.de, 'casa.proposta.aceita', { id: pr.id, nome: pr.paraNome });
    if (sala) {
      lola(sala, pr.privado
        ? `🤫🔥 ${pr.paraNome} aceitou um desafio secreto de ${pr.deNome} valendo ${pr.tokens} tokens… só ${pr.deNome} vai ver 😈`
        : `🔥 ${pr.paraNome} aceitou o desafio de ${pr.deNome}: "${pr.texto}" valendo ${pr.tokens} tokens! Câmera ligada 😈`);
    }
    res.json({ ok: true, prazo: new Date(pr.prazo).toISOString(), texto: pr.texto, tokens: pr.tokens, privado: pr.privado, deNome: pr.deNome });
  });

  app.get('/api/casa/ranking', deps.requireAuth, async (req, res) => {
    const periodo = String(req.query.periodo || 'noite') === 'mes' ? 'mes' : 'noite';
    const soCasais = String(req.query.cat || 'casal') === 'casal';
    let filtro = '';
    const params: unknown[] = [];
    if (periodo === 'noite') {
      let noite = chaveDaNoite;
      if (!noite) noite = String(((await db.queryOne('SELECT MAX(noite) AS n FROM casa_pontos', [])) as any)?.n || '');
      filtro = 'cp.noite = ?';
      params.push(noite);
    } else {
      const d = new Date();
      filtro = 'cp.created_at >= ?';
      params.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString());
    }
    const rows = (await db.queryAll(
      `SELECT cp.user_id, SUM(cp.pontos) AS pontos, u.name, u.gender,
              (SELECT filename FROM media WHERE user_id = u.id AND is_main = 1 AND is_private = 0 ORDER BY created_at DESC LIMIT 1) AS foto
         FROM casa_pontos cp JOIN users u ON u.id = cp.user_id
        WHERE ${filtro} ${soCasais ? "AND u.gender LIKE 'Casal%'" : ''}
        GROUP BY cp.user_id, u.name, u.gender, u.id
        ORDER BY pontos DESC LIMIT 20`,
      params,
    )) as any[];
    res.json({
      periodo,
      ranking: rows.map((r, i) => ({
        posicao: i + 1, id: String(r.user_id), nome: nomeNaCasa(r.name), cat: categoria(r.gender),
        avatar: r.foto ? `/uploads/${r.foto}` : null, pontos: Number(r.pontos || 0),
      })),
    });
  });

  // Denunciar alguém da sala: vai para o Telegram do admin com as últimas mensagens da pessoa.
  const ultimaDenuncia = new Map<string, number>();
  app.post('/api/casa/:sala/denunciar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId) ?? null;
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    if (!sala || !alvo) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (Date.now() - (ultimaDenuncia.get(userId) ?? 0) < 60_000) { res.status(429).json({ error: 'devagar', message: 'Aguarde um minuto para denunciar de novo.' }); return; }
    ultimaDenuncia.set(userId, Date.now());
    contadoresDaNoite.denuncias++;
    const motivo = String((req.body as any)?.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'sem motivo escrito';
    const ultimas = sala.mensagens.filter((m) => m.autor?.id === alvo.idPublico).slice(-5).map((m) => `• ${m.texto}`).join('\n');
    const quem = ((await db.queryOne('SELECT name, email FROM users WHERE id = ?', [userId])) as any) ?? {};
    const denunciado = ((await db.queryOne('SELECT email FROM users WHERE id = ?', [alvo.id])) as any)?.email ?? '?';
    registrarEvento(sala.id, 'denuncia', userId, alvo.id);
    res.json({ ok: true });
    const resultado = await julgarDenuncia(alvo, sala, motivo).catch(() => 'erro ao analisar (confira)');
    void deps.alertar(`🚩 A Casa — denúncia na sala ${sala.nome}\nDenunciado: ${alvo.nomeReal} (${denunciado})${alvo.nome !== alvo.nomeReal ? ` [aparece como ${alvo.nome}]` : ''}\nPor: ${quem.name ?? p?.nome ?? '?'} (${quem.email ?? '?'})\nMotivo: ${motivo}\nLola: ${resultado}${ultimas ? `\nÚltimas mensagens:\n${ultimas}` : ''}`).catch(() => {});
  });

  // ─── Admin: painel ao vivo da Casa ─────────────────────────────────────────
  app.get('/api/casa/admin/ao-vivo', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noite = await noiteAtual();
    const prox = await proximaNoite();
    const reservados = prox.chave
      ? ((await db.queryAll(
        `SELECT r.user_id, u.name, u.gender, r.created_at FROM casa_reservas r JOIN users u ON u.id = r.user_id
          WHERE r.noite = ? ORDER BY r.created_at DESC LIMIT 300`,
        [prox.chave],
      )) as any[])
      : [];
    // A lista de nomes é limitada a 300; o total e a divisão por perfil contam todas as reservas.
    const reservasPorPerfil: Record<Categoria, number> = { casal: 0, mulher: 0, homem: 0, outros: 0 };
    if (prox.chave) {
      const porGenero = (await db.queryAll(
        'SELECT u.gender, COUNT(*) AS c FROM casa_reservas r JOIN users u ON u.id = r.user_id WHERE r.noite = ? GROUP BY u.gender',
        [prox.chave],
      )) as any[];
      for (const g of porGenero) reservasPorPerfil[categoria(g.gender)] += Number(g.c || 0);
    }
    const totalReservas = Object.values(reservasPorPerfil).reduce((a, b) => a + b, 0);
    const nomeDe = async (id: string) => String(((await db.queryOne('SELECT name FROM users WHERE id = ?', [id])) as any)?.name || '?');
    const salasVivo = await Promise.all([...salas.values()].map(async (sl) => ({
      id: sl.id, nome: sl.nome, emoji: sl.emoji, anonima: sl.anonima,
      presentes: [...sl.presentes.values()].map((p) => ({
        id: p.id, idPublico: p.idPublico, nome: p.nomeReal, apelido: p.nome !== p.nomeReal ? p.nome : null, cat: p.cat,
        pulseira: p.pulseira, querBrincar: p.querBrincar, podeFalar: p.podeFalar, rei: ehRei(p.id), avisos: avisosDaNoite.get(p.id) ?? 0,
      })),
      espiando: sl.espiando.size,
      fila: await Promise.all(sl.fila.map(async (id) => ({ id, nome: await nomeDe(id) }))),
      jogo: sl.jogo ? { tipo: sl.jogo.tipo, texto: 'texto' in sl.jogo ? sl.jogo.texto : 'tema' in sl.jogo ? sl.jogo.tema : null } : null,
      mensagens: sl.mensagens.length,
    })));
    const expulsosHoje = await Promise.all([...expulsos.entries()].filter(([, n]) => n === chaveDaNoite).map(async ([id]) => ({ id, nome: await nomeDe(id) })));
    res.json({
      aberta: !!noite,
      forcada: !!noite?.forcada,
      teste: !!noite?.teste,
      portugal: !!noite?.portugal,
      convidadosTeste: noite?.teste ? (await modoTeste()).convidados : [],
      tema: noite ? temaPublico(await temaDaFesta(noite.chave, noite.tema)) : null,
      abertaAte: noite?.forcada ? new Date(await fimDaNoiteAtual(noite)).toISOString() : null,
      proximaAbertura: prox.inicio,
      proximaNoite: prox.chave,
      totalReservas,
      reservasPorPerfil,
      reservas: reservados.map((r) => ({ id: String(r.user_id), nome: String(r.name || '?'), cat: categoria(r.gender), em: String(r.created_at) })),
      salas: salasVivo,
      cabines: [...cabines.values()].map((c) => ({
        id: c.id, sala: c.salaId, aberta: c.aberta, espectadores: c.espectadores.size, mensagens: c.mensagens.length,
        membros: [...c.membros.values()].map((m) => m.nome), pedidos: c.entradas.size,
      })),
      propostas: [...propostas.values()].map((p) => ({ de: p.deNome, para: p.paraNome, texto: p.texto, tokens: p.tokens, status: p.status, privado: p.privado })),
      expulsos: expulsosHoje,
      contadores: { ...contadoresDaNoite },
    });
  });

  // ─── Admin: a Casa como negócio (por noite) ───────────────────────────────
  // Faturamento = dinheiro que entrou de verdade: assinaturas e compras de
  // tokens feitas DURANTE a noite por quem entrou ou espiou a Casa. Tokens
  // gastos lá dentro (drinks, revelações, desafios) passam de um usuário para
  // outro: medem o movimento, não são faturamento.
  app.get('/api/casa/admin/negocio', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noites = (await db.queryAll(
      // Aberturas de teste do admin (teste-AAAA-MM-DD) não são noite de verdade: ficam fora do painel.
      `SELECT noite, MIN(created_at) AS inicio, MAX(created_at) AS fim FROM casa_eventos WHERE noite NOT LIKE 'teste-%' GROUP BY noite ORDER BY noite DESC LIMIT 30`, [],
    )) as any[];
    let assinaturas: Array<{ userId: string; valorCents: number; pagoEm: string }> = [];
    let extratoIndisponivel = false;
    try { assinaturas = await deps.assinaturasPagas(); } catch { extratoIndisponivel = true; }
    const resultado = [];
    for (const n of noites) {
      const noite = String(n.noite);
      const inicio = String(n.inicio);
      const fim = new Date(Date.parse(String(n.fim)) + 60 * 60_000).toISOString(); // 1h depois de fechar ainda conta
      const part = (await db.queryAll(
        `SELECT user_id, MAX(CASE WHEN tipo = 'entrou' THEN 1 ELSE 0 END) AS entrou, MAX(CASE WHEN tipo = 'espiou' THEN 1 ELSE 0 END) AS espiou
           FROM casa_eventos WHERE noite = ? AND user_id IS NOT NULL AND tipo IN ('entrou', 'espiou') GROUP BY user_id`,
        [noite],
      )) as any[];
      const ids = new Set(part.map((x) => String(x.user_id)));
      const soEspiaram = new Set(part.filter((x) => Number(x.espiou) === 1 && Number(x.entrou) === 0).map((x) => String(x.user_id)));
      const assinNaNoite = assinaturas.filter((a) => ids.has(a.userId) && a.pagoEm >= inicio && a.pagoEm <= fim);
      const convertidos = new Set(assinNaNoite.filter((a) => soEspiaram.has(a.userId)).map((a) => a.userId));
      const compras = ids.size === 0 ? [] : (await db.queryAll(
        `SELECT user_id, valor_cents, tokens FROM compras_tokens WHERE status = 'paga' AND pago_em >= ? AND pago_em <= ?`,
        [inicio, fim],
      ) as any[]).filter((c) => ids.has(String(c.user_id)));
      const tx = (await db.queryAll(
        `SELECT action_type, ref_id, points FROM token_transactions
          WHERE created_at >= ? AND created_at <= ? AND (action_type LIKE 'casa_%')`,
        [inicio, fim],
      )) as any[];
      const soma = (f: (t: any) => boolean) => tx.filter(f).reduce((s2, t) => s2 + Number(t.points || 0), 0);
      const conta = (f: (t: any) => boolean) => tx.filter(f).length;
      const ehDrink = (t: any) => t.action_type === 'casa_revelacao_paga' && String(t.ref_id || '').startsWith('casa-drink-');
      const ehRevelacao = (t: any) => t.action_type === 'casa_revelacao_paga' && String(t.ref_id || '').startsWith('casa-revelacao-');
      const m = (await db.queryOne(
        `SELECT COUNT(*) AS msgs, SUM(CASE WHEN tipo = 'midia' THEN 1 ELSE 0 END) AS midias, COUNT(DISTINCT autor_id) AS falaram FROM casa_mensagens WHERE noite = ?`,
        [noite],
      )) as any;
      const ev = (await db.queryOne(
        `SELECT SUM(CASE WHEN tipo = 'cabine' THEN 1 ELSE 0 END) AS cabines, SUM(CASE WHEN tipo = 'expulso' THEN 1 ELSE 0 END) AS expulsos,
                SUM(CASE WHEN tipo = 'denuncia' THEN 1 ELSE 0 END) AS denuncias FROM casa_eventos WHERE noite = ?`,
        [noite],
      )) as any;
      const dia = noite.replace(/^(extra|pt)-/, '');
      // Para o "está melhorando?": quanto tempo ficaram, quem é quem e se voltaram.
      const tempos = (await db.queryAll(
        `SELECT user_id, MIN(created_at) AS ini, MAX(created_at) AS fim FROM casa_eventos WHERE noite = ? AND user_id IS NOT NULL GROUP BY user_id`,
        [noite],
      )) as any[];
      const minutos = tempos.map((t) => (Date.parse(String(t.fim)) - Date.parse(String(t.ini))) / 60_000).filter(Number.isFinite).sort((a, b) => a - b);
      const permanenciaMediana = minutos.length ? Math.round(minutos[Math.floor(minutos.length / 2)]) : 0;
      const ficaram20 = minutos.filter((x) => x >= 20).length;
      const perfis = (await db.queryAll(
        `SELECT u.gender AS g, COUNT(DISTINCT e.user_id) AS n FROM casa_eventos e JOIN users u ON u.id = e.user_id
          WHERE e.noite = ? AND e.tipo = 'entrou' GROUP BY u.gender`,
        [noite],
      )) as any[];
      const porPerfil = (f: (g: string) => boolean) => perfis.filter((x) => f(String(x.g || ''))).reduce((s2, x) => s2 + Number(x.n || 0), 0);
      const voltaram = Number(((await db.queryOne(
        `SELECT COUNT(DISTINCT e.user_id) AS c FROM casa_eventos e WHERE e.noite = ? AND e.tipo = 'entrou'
           AND EXISTS (SELECT 1 FROM casa_eventos e2 WHERE e2.user_id = e.user_id AND e2.tipo = 'entrou' AND e2.noite < ?
                         AND e2.noite NOT LIKE 'teste-%' AND e2.noite NOT LIKE 'pt-%' AND e2.noite NOT LIKE 'extra-%')`,
        [noite, dia],
      )) as any)?.c || 0);
      const nota = (await db.queryOne(`SELECT COUNT(*) AS c, AVG(nota) AS m FROM casa_avaliacoes WHERE noite = ?`, [noite])) as any;
      const cadastros = Number(((await db.queryOne(
        `SELECT COUNT(*) AS c FROM users WHERE origem_canal LIKE 'A Casa%' AND created_at >= ? AND created_at <= ?`,
        [inicio, fim],
      )) as any)?.c || 0);
      const pico = Number(((await db.queryOne('SELECT value FROM system_settings WHERE key = ?', [`casa_pico:${noite}`])) as any)?.value || 0);
      const receitaAssinaturas = assinNaNoite.reduce((s2, a) => s2 + a.valorCents, 0);
      const receitaTokens = compras.reduce((s2, c) => s2 + Number(c.valor_cents || 0), 0);
      resultado.push({
        noite, dia, extra: noite.startsWith('extra-'), portugal: noite.startsWith('pt-'),
        permanenciaMediana, ficaram20, voltaram,
        homens: porPerfil((g) => g === 'Homem'), mulheres: porPerfil((g) => g === 'Mulher'), casais: porPerfil((g) => g.startsWith('Casal')),
        avaliacoes: Number(nota?.c || 0), notaMedia: nota?.m == null ? null : Math.round(Number(nota.m) * 10) / 10,
        pessoas: ids.size, entraram: ids.size - soEspiaram.size, soEspiaram: soEspiaram.size, pico,
        falaram: Number(m?.falaram || 0), mensagens: Number(m?.msgs || 0), midias: Number(m?.midias || 0),
        cabines: Number(ev?.cabines || 0), expulsos: Number(ev?.expulsos || 0), denuncias: Number(ev?.denuncias || 0),
        cadastrosPelaCasa: cadastros,
        receita: {
          assinaturasCents: receitaAssinaturas, assinaturas: assinNaNoite.length, convertidosDeEspiao: convertidos.size,
          tokensCents: receitaTokens, compras: compras.length, totalCents: receitaAssinaturas + receitaTokens,
        },
        tokens: {
          drinks: conta(ehDrink), drinksTokens: -soma(ehDrink),
          revelacoes: conta(ehRevelacao), revelacoesTokens: -soma(ehRevelacao),
          desafiosCumpridos: conta((t) => t.action_type === 'casa_desafio_recebido'), desafiosTokens: soma((t) => t.action_type === 'casa_desafio_recebido'),
          premiosDaCasa: soma((t) => ['casa_entrada', 'casa_casal_cedo', 'casa_mulher_noite', 'casa_quiz', 'casa_desafio', 'casa_duelo', 'casa_relampago', 'casa_convite_chegou'].includes(t.action_type)),
        },
      });
    }
    // Quem chegou ao site PELA Casa e quanto já pagou (desde sempre).
    const pelaCasa = (await db.queryAll("SELECT id FROM users WHERE origem_canal LIKE 'A Casa%'", [])) as any[];
    const idsPelaCasa = new Set(pelaCasa.map((u) => String(u.id)));
    const receitaPelaCasa = assinaturas.filter((a) => idsPelaCasa.has(a.userId)).reduce((s2, a) => s2 + a.valorCents, 0);
    // Pela data da noite (a chave "pt-..." ficava no topo na ordem de texto); no mesmo dia, Brasil antes de Portugal.
    resultado.sort((x, y) => y.dia.localeCompare(x.dia) || Number(x.portugal) - Number(y.portugal));
    res.json({ noites: resultado, extratoIndisponivel, cadastrosPelaCasa: idsPelaCasa.size, receitaDeQuemVeioPelaCasaCents: receitaPelaCasa });
  });

  // Admin: devolve a entrada de quem foi retirado nesta noite.
  app.post('/api/casa/admin/perdoar', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const id = String((req.body as any)?.userId || '');
    expulsos.delete(id);
    avisosDaNoite.delete(id);
    res.json({ ok: true });
  });

  // Admin: recado da Lola numa sala (ou em todas).
  app.post('/api/casa/admin/recado', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const texto = String((req.body as any)?.texto || '').trim().slice(0, 400);
    const alvo = String((req.body as any)?.sala || 'todas');
    if (!texto) { res.status(400).json({ error: 'texto' }); return; }
    if (!(await noiteAtual())) { res.status(409).json({ error: 'fechada', message: 'A Casa está fechada.' }); return; }
    let enviados = 0;
    for (const sl of salas.values()) if (alvo === 'todas' || alvo === sl.id) { lola(sl, texto); enviados++; }
    res.json({ ok: true, enviados });
  });

  // Admin: tira alguém da Casa direto do painel (pelo id real).
  app.post('/api/casa/admin/expulsar', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const id = String((req.body as any)?.userId || '');
    const nome = String(((await db.queryOne('SELECT name FROM users WHERE id = ?', [id])) as any)?.name || '');
    if (!nome) { res.status(404).json({ error: 'not_found' }); return; }
    await expulsar(id, nome, 'Retirado(a) pelo admin', null, 'painel');
    res.json({ ok: true });
  });

  app.post('/api/casa/:sala/expulsar', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const sala = salaDe(req);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    if (!sala || !alvo) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    await expulsar(alvo.id, alvo.nome, 'Retirado(a) pelo admin', null, sala.nome);
    res.json({ ok: true });
  });

  // Glory Hole: revelar quem é (só se a pessoa quiser).
  app.post('/api/casa/:sala/revelar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p || !sala.anonima) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (p.nome !== p.nomeReal) {
      const apelido = p.nome;
      p.nome = p.nomeReal;
      p.avatar = p.avatarReal;
      publicarMsg(sala, { tipo: 'sistema', texto: `🎭 ${apelido} se revelou: é ${p.nomeReal} 😈` });
      avisarPresentes(sala);
    }
    res.json({ ok: true });
  });

  // Glory Hole: bater na parede chama alguém sem dizer quem bateu.
  app.post('/api/casa/:sala/bater', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    if (!sala || !p || !alvo || alvo.id === userId) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    const ultimo = p.olhares.get(`bater:${alvo.id}`) ?? 0;
    if (Date.now() - ultimo < 3 * 60_000) { res.status(429).json({ error: 'devagar', message: 'Espere um pouco antes de bater de novo 😏' }); return; }
    if (await bloqueados(userId, alvo.id)) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!(await contatoPermitido(res, userId, alvo.id))) return;
    if (!abordagemPermitida(res, userId, alvo.id)) return;
    p.olhares.set(`bater:${alvo.id}`, Date.now());
    emitirPara(alvo.id, 'casa.batida', { de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat } });
    res.json({ ok: true });
  });

  // Mulher pausa as abordagens de homens por 15 min (ou volta a receber). Discreto:
  // a sala não é avisada, só aparece 🤫 ao lado do nome dela.
  app.post('/api/casa/:sala/pausar-abordagens', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (p.cat !== 'mulher') { res.status(403).json({ error: 'so_mulher', message: 'A pausa de abordagens é para as mulheres da Casa.' }); return; }
    const ligar = (req.body as any)?.ligar !== false;
    if (ligar) pausaDeAbordagens.set(userId, Date.now() + PAUSA_ABORDAGENS_MS);
    else pausaDeAbordagens.delete(userId);
    for (const s of salas.values()) if (s.presentes.has(userId)) avisarPresentes(s);
    res.json({ ok: true, pausaAte: pausaAtiva(userId) });
  });

  // Pulseira da noite.
  app.post('/api/casa/:sala/pulseira', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    const cor = String((req.body as any)?.cor || '') as Pulseira;
    if (!PULSEIRAS[cor]) { res.status(400).json({ error: 'cor' }); return; }
    const antes = p.pulseira;
    p.pulseira = cor;
    // 25/12/2026: a pulseira já diz se a pessoa brinca (antes a Lola perguntava de novo). Quem
    // desligou o "Brincando" na mão continua fora dos sorteios a noite toda, em qualquer sala.
    if (cor === 'vermelha') p.querBrincar = false;
    else if (antes !== cor && !naoQuerBrincar.has(`${chaveDaNoite}:${p.id}`)) p.querBrincar = true;
    // Anuncia só quando a cor muda na noite (trocar de sala ou recarregar não repete o aviso).
    const chavePulseira = `${chaveDaNoite}:${sala.id}:${p.id}`;
    if (antes !== cor && pulseiraAnunciada.get(chavePulseira) !== cor) {
      pulseiraAnunciada.set(chavePulseira, cor);
      emitirParaSala(sala, 'casa.faixa', { sala: sala.id, tipo: 'pulseira', nome: p.nome, texto: `${p.nome} colocou a pulseira ${PULSEIRAS[cor]}` });
    }
    avisarPresentes(sala);
    res.json({ ok: true, pulseira: cor, querBrincar: p.querBrincar });
  });

  // Votação do Destaque da Semana: candidatos são quem está na Casa agora.
  const situacaoDoVoto = async (userId: string) => {
    const noite = await noitePara(userId);
    if (!noite || noite.forcada) return { noite: null, motivo: 'A votação abre junto com A Casa, sexta e sábado às 22h.' };
    const perfil = await carregarPerfil(userId);
    if (!(await podeFalarNaCasa(userId, perfil?.cat))) return { noite, motivo: 'Para votar é preciso poder falar na Casa (assinatura ou período grátis).' };
    const eventos = (await db.queryAll(
      "SELECT tipo, created_at FROM casa_eventos WHERE noite = ? AND user_id = ? AND tipo IN ('entrou', 'saiu', 'caiu', 'trocou', 'fechou', 'expulso')",
      [noite.chave, userId],
    )) as { tipo: string; created_at: string }[];
    const minutos = minutosNaCasa(eventos, Date.now());
    if (minutos < DESTAQUE_MIN_MINUTOS) return { noite, motivo: `Curta a noite mais um pouco: o voto libera com ${DESTAQUE_MIN_MINUTOS} min na Casa (faltam ${DESTAQUE_MIN_MINUTOS - minutos}).` };
    return { noite, motivo: null as string | null };
  };
  app.get('/api/casa/destaque', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    await lerDestaques().catch(() => {});
    const s = await situacaoDoVoto(userId);
    const bloqueio = new Set<string>(((await db.queryAll(
      'SELECT blocked_user_id AS id FROM blocks WHERE blocker_user_id = ? UNION SELECT blocker_user_id AS id FROM blocks WHERE blocked_user_id = ?', [userId, userId],
    )) as any[]).map((r) => String(r.id)));
    const vistos = new Set<string>();
    const candidatos: Record<CategoriaDestaque, { id: string; nome: string; avatar: string | null }[]> = { casal: [], mulher: [], homem: [] };
    if (s.noite) {
      for (const sl of salas.values()) for (const p of sl.presentes.values()) {
        if (!p.podeFalar || p.id === userId || vistos.has(p.id) || bloqueio.has(p.id) || p.cat === 'outros') continue;
        vistos.add(p.id);
        candidatos[p.cat as CategoriaDestaque].push({ id: p.id, nome: p.nomeReal, avatar: p.avatarReal });
      }
    }
    const meus = s.noite ? ((await db.queryAll('SELECT categoria, candidato_id FROM casa_votos WHERE noite = ? AND eleitor_id = ?', [s.noite.chave, userId])) as any[]) : [];
    res.json({
      aberta: !!s.noite, podeVotar: !!s.noite && !s.motivo, motivo: s.motivo, tokens: DESTAQUE_TOKENS,
      candidatos, meusVotos: Object.fromEntries(meus.map((m) => [m.categoria, String(m.candidato_id)])),
      destaques: await destaquesPublicos(),
    });
  });
  app.post('/api/casa/destaque', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const categoria = String((req.body as any)?.categoria || '') as CategoriaDestaque;
    const candidato = String((req.body as any)?.candidato || '');
    if (!CATEGORIAS_DESTAQUE.includes(categoria)) { res.status(400).json({ error: 'categoria' }); return; }
    if (candidato === userId) { res.status(403).json({ error: 'si_mesmo', message: 'Não vale votar em si mesmo 😏' }); return; }
    const s = await situacaoDoVoto(userId);
    if (!s.noite || s.motivo) { res.status(403).json({ error: 'nao_pode', message: s.motivo }); return; }
    const outro = await carregarPerfil(candidato);
    // Só quem passou pela Casa nesta noite, na categoria certa.
    const veio = await db.queryOne("SELECT 1 AS x FROM casa_eventos WHERE noite = ? AND user_id = ? AND tipo = 'entrou' LIMIT 1", [s.noite.chave, candidato]);
    if (!outro || outro.cat !== categoria || !veio) { res.status(404).json({ error: 'candidato', message: 'Essa pessoa não está concorrendo nesta categoria.' }); return; }
    if (await bloqueados(userId, candidato)) { res.status(404).json({ error: 'candidato', message: 'Essa pessoa não está disponível.' }); return; }
    await db.run('DELETE FROM casa_votos WHERE noite = ? AND categoria = ? AND eleitor_id = ?', [s.noite.chave, categoria, userId]);
    await db.run('INSERT INTO casa_votos (noite, semana, categoria, eleitor_id, candidato_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [s.noite.chave, semanaDaNoite(s.noite.chave, s.noite.tema), categoria, userId, candidato, new Date().toISOString()]);
    await db.persist();
    res.json({ ok: true });
  });

  // "O que te dá tesão hoje?": particular, só aparece para quem combina.
  app.post('/api/casa/:sala/vontades', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const p = sala?.presentes.get(userDe(req));
    if (!sala || !p) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    p.vontades = limparVontades((req.body as any)?.vontades, p.genero);
    await db.run(
      'INSERT INTO casa_vontades (user_id, vontades_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET vontades_json = excluded.vontades_json, updated_at = excluded.updated_at',
      [p.id, JSON.stringify(p.vontades), new Date().toISOString()],
    );
    await db.persist();
    avisarPresentes(sala);
    const presentes = resumoPresentes(sala, p.id).presentes;
    res.json({ ok: true, vontades: p.vontades, presentes, combinam: presentes.filter((x) => x.combina).map((x) => x.nome) });
  });

  // Olhar discreto: só a pessoa olhada fica sabendo. Olhares cruzados = sugestão de cabine.
  app.post('/api/casa/:sala/chamar-pra-sala', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    const destino = salas.get(String((req.body as any)?.destino || '') as SalaId);
    const noite = await noitePara(userId);
    if (!sala || !p || !alvo || !destino || !noite) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está mais na sala.' }); return; }
    if (!p.podeFalar || (p.cat !== 'casal' && p.cat !== 'mulher')) { res.status(403).json({ error: 'so_casal_ou_mulher', message: 'Só casais e mulheres chamam solteiros para outra sala.' }); return; }
    if (alvo.cat !== 'homem') { res.status(400).json({ error: 'so_solteiro', message: 'Casais e mulheres entram nas salas sem fila.' }); return; }
    if (sala.anonima || destino.anonima || destino.semHomens) { res.status(400).json({ error: 'destino', message: 'Essa sala não aceita convite.' }); return; }
    if (trancada(destino, noite)) { res.status(409).json({ error: 'trancada', message: `O ${destino.nome} ainda não abriu.` }); return; }
    if (await bloqueados(userId, alvo.id)) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!(await contatoPermitido(res, userId, alvo.id))) return;
    convitesDeSala.set(alvo.id, { sala: destino.id, ate: Date.now() + 5 * 60_000 });
    emitirPara(alvo.id, 'casa.convite.sala', { de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat }, sala: destino.id, nome: `${destino.emoji} ${destino.nome}` });
    avisarSeFora(alvo.id, `🎟️ ${p.nome} te chamou para o ${destino.nome}!`, 'Você entra sem fila nos próximos 5 minutos 😈');
    res.json({ ok: true });
  });

  app.post('/api/casa/:sala/olhar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    const paraId = alvo?.id ?? '';
    if (!sala || !p || !alvo || paraId === userId) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está mais na sala.' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    const ultimo = p.olhares.get(paraId) ?? 0;
    if (Date.now() - ultimo < 10 * 60_000) { res.json({ ok: true, repetido: true }); return; }
    if (await bloqueados(userId, paraId)) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!(await contatoPermitido(res, userId, paraId))) return;
    if (!abordagemPermitida(res, userId, paraId)) return;
    p.olhares.set(paraId, Date.now());
    const devolveu = (alvo.olhares.get(userId) ?? 0) > Date.now() - 20 * 60_000;
    if (devolveu) {
      emitirPara(paraId, 'casa.olhares', { com: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat } });
      emitirPara(userId, 'casa.olhares', { com: { id: alvo.idPublico, nome: alvo.nome, avatar: alvo.avatar, cat: alvo.cat } });
    } else {
      emitirPara(paraId, 'casa.olhar', { de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat, pulseira: p.pulseira } });
    }
    res.json({ ok: true, cruzados: devolveu });
  });

  // Bar: pagar um drink (os tokens vão para quem recebe). A sala vê; quem recebe pode brindar de volta.
  app.post('/api/casa/:sala/drink', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    const paraId = alvo?.id ?? '';
    const drinkId = String((req.body as any)?.drink || '');
    const drink = Object.prototype.hasOwnProperty.call(DRINKS, drinkId) ? DRINKS[drinkId] : undefined;
    if (!sala || !p || !alvo || paraId === userId) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está mais na sala.' }); return; }
    if (!drink) { res.status(400).json({ error: 'drink' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    // Recado opcional junto com o drink: só quem recebe lê.
    const recado = String((req.body as any)?.mensagem || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (recado && /https?:\/\/|www\.|\.com\b|\.net\b|wa\.me|t\.me/i.test(recado)) { res.status(400).json({ error: 'link', message: 'Sem links no recado do drink.' }); return; }
    if (recado) {
      const barrada = await bloqueioRapido(userId, p.nome, recado, sala.nome);
      if (barrada) { res.status(400).json({ error: 'moderacao', message: barrada }); return; }
    }
    if (await bloqueados(userId, paraId)) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    if (!(await contatoPermitido(res, userId, paraId))) return;
    if (!abordagemPermitida(res, userId, paraId)) return;
    const pagou = await deps.transferirTokens(userId, paraId, drink.tokens, `casa-drink-${randomUUID()}`);
    if (!pagou) { res.status(402).json({ error: 'insufficient_tokens', message: `${drink.nome[0].toUpperCase()}${drink.nome.slice(1)} custa ${drink.tokens} tokens.` }); return; }
    publicarMsg(sala, {
      tipo: 'sistema', texto: `${drink.emoji} ${p.nome} pagou ${drink.nome} pra ${alvo.nome} 😏`, efeito: drinkId,
      efeitoDe: p.idPublico, efeitoPara: alvo.idPublico, efeitoTextoPara: `${drink.emoji} ${p.nome} pagou ${drink.nome} pra você! 😏`,
    });
    registrarEvento(sala.id, 'drink', userId, paraId);
    pontuar(paraId, 2, 'drink_recebido');
    emitirPara(paraId, 'casa.drink', { de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat }, drink: `${drink.emoji} ${drink.nome}`, tokens: drink.tokens, ...(recado ? { mensagem: recado } : {}) });
    avisarSeFora(paraId, `${drink.emoji} ${p.nome} te pagou ${drink.nome} na Casa!`, `+${drink.tokens} tokens pra você. Vai agradecer? 😏`);
    res.json({ ok: true });
  });

  app.post('/api/casa/:sala/brindar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    if (!sala || !p || !alvo) { res.status(404).json({ error: 'fora_da_sala' }); return; }
    publicarMsg(sala, {
      tipo: 'sistema', texto: `🥂 ${p.nome} brindou com ${alvo.nome}… esses dois vão longe 🔥`, efeito: 'brinde',
      efeitoDe: p.idPublico, efeitoPara: alvo.idPublico, efeitoTextoPara: `🥂 ${p.nome} brindou com você! 🔥`,
    });
    emitirPara(alvo.id, 'casa.brinde', { de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat } });
    // Drink + brinde de volta: a Lola sugere a cabine a quem brindou.
    emitirPara(userId, 'casa.olhares', { com: { id: alvo.idPublico, nome: alvo.nome, avatar: alvo.avatar, cat: alvo.cat }, motivo: 'brinde' });
    res.json({ ok: true });
  });

  // Convite para a cabine (a qualquer momento, para alguém da mesma sala).
  // "Combinam com vocês" (casaParaCasais.ts): só para casal, nunca de dentro nem de quem está
  // na sala anônima. Não conta a vontade de ninguém além do que a sala já mostra a quem combina.
  app.get('/api/casa/:sala/para-casais', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const eu = sala?.presentes.get(userId);
    if (!sala || !eu || sala.anonima || eu.cat !== 'casal' || !eu.podeFalar || eu.pulseira === 'vermelha') { res.json({ pessoas: [] }); return; }
    const naCabine = new Set([...cabines.values()].flatMap((c) => [...c.membros.keys()]));
    const recusaram = new Set(((await db.queryAll(
      "SELECT user_id FROM casa_eventos WHERE noite = ? AND tipo = 'convite_recusado' AND outro_id = ?", [chaveDaNoite, userId],
    )) as any[]).map((r) => String(r.user_id)));
    const candidatos = [...salas.values()].filter((s) => !s.anonima).flatMap((s) => [...s.presentes.values()]
      .filter((p) => p.id !== userId && (p.cat === 'casal' || p.cat === 'mulher') && p.podeFalar && !p.semSinal && p.pulseira !== 'vermelha')
      .filter((p) => !naCabine.has(p.id) && !recusaram.has(p.id) && !bloqueiosDe.get(userId)?.has(p.id) && !bloqueiosDe.get(p.id)?.has(userId))
      .filter((p) => procuraAceita(eu, p) && procuraAceita(p, eu))
      .map((p) => {
        const combina = combinaCom(eu, p);
        const mesmoEstado = !!eu.uf && p.uf === eu.uf;
        return { p, s, texto: combina, combina: !!combina, mesmoEstado, mesmaCidade: mesmoEstado && !!eu.cidade && p.cidade === eu.cidade, mulher: p.cat === 'mulher', ultimaMsg: p.ultimaMsg };
      }));
    const pessoas = [];
    for (const { p, s, texto, mesmoEstado } of ordenarParaCasais(candidatos).slice(0, MAX_PARA_CASAIS * 2)) {
      if (pessoas.length >= MAX_PARA_CASAIS) break;
      if (await deps.motivoContatoBloqueado(userId, p.id)) continue;
      pessoas.push({ id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat, cidade: mesmoEstado ? p.cidade : null, combina: texto, sala: s.id === sala.id ? null : s.nome,
        chamado: [...convites.values()].some((c) => c.de === userId && c.para === p.id) });
    }
    res.json({ pessoas });
  });
  app.post('/api/casa/:sala/convidar', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    const p = sala?.presentes.get(userId);
    const para = String((req.body as any)?.para || '');
    // Pelo cartão "Combinam com vocês" o casal chama também quem está em outra sala (menos a anônima).
    const alvo = sala ? acharPublico(sala, para) ?? (p?.cat === 'casal' && !sala.anonima
      ? [...salas.values()].filter((s) => !s.anonima).map((s) => acharPublico(s, para)).find((x) => x && (x.cat === 'casal' || x.cat === 'mulher')) : undefined) : undefined;
    const paraId = alvo?.id ?? '';
    if (!sala || !p || !alvo || paraId === userId) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está mais na sala.' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required' }); return; }
    if (Date.now() - p.ultimoConvite < 45_000) { res.status(429).json({ error: 'devagar', message: 'Espere um pouquinho antes de chamar de novo.' }); return; }
    if (await bloqueados(userId, paraId)) { res.status(404).json({ error: 'fora_da_sala', message: 'Essa pessoa não está disponível.' }); return; }
    if (!(await contatoPermitido(res, userId, paraId))) return;
    if (!abordagemPermitida(res, userId, paraId)) return;
    p.ultimoConvite = Date.now();
    const id = randomUUID();
    await registrarIniciativa(userId, paraId);
    convites.set(id, { de: userId, para: paraId, sala: sala.id, criadoEm: Date.now() });
    registrarEvento(sala.id, 'convite_cabine', userId, paraId);
    emitirPara(paraId, 'casa.convite', { id, de: { id: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat }, sala: sala.nome });
    avisarSeFora(paraId, `🚪 ${p.nome} te chamou pra cabine na Casa!`, 'Toque para abrir a Casa e responder.');
    // No palco a esposa escolheu o solteiro: a sala sabe que o convite saiu, não para quem.
    const palco = sala.jogo;
    if (palco?.tipo === 'palco' && palco.fase === 'show' && palco.alvoId === userId && palco.escolhida === PALCO_ESCOLHER && alvo.cat === 'homem') {
      cumpriuNoPalco(sala, palco, `👑 A esposa de ${p.nome} já escolheu… e o convite pra cabine foi 😈 Será que ele topa? +5 tokens pra eles`);
      await encerrarJogo(sala, 'fim');
    }
    res.json({ ok: true, id });
  });

  // Push quando a pessoa recebe algo da Casa mas não está com ela aberta (fora de todas as salas).
  // Só chega para quem ligou as notificações no perfil (inscrição de push).
  // Também cai no sino do app: só 18% de quem entrou em 14/11 tinha notificação do celular
  // ligada, e quem sai da Casa para o feed ou o chat não via que alguém respondeu.
  // O mesmo aviso (mesmo título) repete no máximo 1 vez por minuto, e são no máximo
  // MAX_AVISOS_NO_SINO por pessoa na noite, para o sino não virar spam.
  const ultimoAvisoNoSino = new Map<string, number>();
  const avisosNoSino = new Map<string, number>();
  const estaComACasaAberta = (userId: string) => {
    const agora = Date.now();
    for (const sl of salas.values()) {
      const p = sl.presentes.get(userId);
      // Saiu da tela (foi ver um perfil, o feed, o chat) conta como fora: é quem queremos trazer de volta.
      if (p && !p.foraDaTela && agora - p.ultimoPing < 45_000) return true;
      const e = sl.espiando.get(userId);
      if (e && agora - e < 45_000) return true;
    }
    return false;
  };
  const avisarSeFora = (userId: string, title: string, body: string, url = '/casa') => {
    if (estaComACasaAberta(userId)) return;
    const agora = Date.now();
    const chave = `${userId}|${title}`;
    if (agora - (ultimoAvisoNoSino.get(chave) ?? 0) < 60_000) return;
    ultimoAvisoNoSino.set(chave, agora);
    void deps.push(userId, { title, body, url, tag: `casa-${userId}` }).catch(() => {});
    const daNoite = `${chaveDaNoite}|${userId}`;
    const n = avisosNoSino.get(daNoite) ?? 0;
    if (n >= MAX_AVISOS_NO_SINO || !deps.notificar) return;
    avisosNoSino.set(daNoite, n + 1);
    // Na lista de notificações a descrição é a linha principal: tem que dizer quem fez o quê.
    void deps.notificar(userId, { title, description: `${title} · ${body}`, url }).catch(() => {});
  };
  const ultimaSaudacao = new Map<string, number>();
  // A Lola anuncia cada casal/mulher só na primeira entrada da noite (não a cada troca de sala).
  const recebidosNaNoite = new Set<string>();
  const ultimaChegada = new Map<string, number>();
  const pulseiraAnunciada = new Map<string, string>();
  const naoQuerBrincar = new Set<string>();

  // ─── Lola mais provocadora: memória da noite ────────────────────────────────
  const ultimaRecepcao = new Map<string, number>();
  const ultimoComentario = new Map<string, number>();
  const ultimaProvocacao = new Map<string, number>();
  const comentadas = new Set<string>();
  const rankingsAnunciados = new Set<string>();
  // Quebra-gelo de quem chegou calado: em 07/11, 96 de 252 entraram e não falaram nada
  // (46 casais). Depois de 2 min sem falar, a Lola chama a pessoa pelo nome, só para
  // ela, com 3 respostas prontas: tocar manda o texto na sala. Uma vez por noite.
  const quebraGeloEnviado = new Set<string>();
  const QUEBRA_GELO: Record<Categoria, { pergunta: string; opcoes: string[] }> = {
    casal: {
      pergunta: '{nome}, chegaram quietinhos 😏 Que tal se apresentar pra sala? Toquem numa resposta e eu mando por vocês:',
      opcoes: ['Oi, gente! Somos casal e viemos conhecer a Casa 😈', 'Procurando outro casal pra conversar 💑', 'Hoje a gente veio mais pra olhar… por enquanto 😏'],
    },
    mulher: {
      pergunta: '{nome}, chegou quietinha 😏 Quer que eu te apresente? Toca numa resposta e ela vai pra sala:',
      opcoes: ['Oi, gente! Cheguei 💋', 'Quero conhecer casais hoje 😈', 'Só olhando por enquanto… me convençam 😏'],
    },
    homem: {
      pergunta: '{nome}, chegou calado 😏 Quem se apresenta é chamado pra cabine. Toca numa resposta e ela vai pra sala:',
      opcoes: ['Boa noite, pessoal! 🍸', 'Algum casal a fim de conversar? 😏', 'Primeira vez aqui, quem me apresenta a Casa? 😈'],
    },
    outros: {
      pergunta: '{nome}, chegou quietinho(a) 😏 Toca numa resposta e eu mando pra sala:',
      opcoes: ['Oi, gente! Cheguei 💋', 'Quem quer conversar? 😈', 'Primeira vez aqui 😏'],
    },
  };
  const quebrarGeloDeQuemChegou = (sala: Sala, agora: number, chaveNoite: string) => {
    if (sala.anonima) return;
    for (const p of sala.presentes.values()) {
      // 45 s (era 2 min): em 28/11/2026 metade dos homens saiu antes dos 2 minutos, sem ver a Lola.
      if (!p.podeFalar || p.ultimaMsg > 0 || p.ultimaMidia > 0 || p.foraDaTela || agora - p.entrouEm < 45_000) continue;
      const chave = `${chaveNoite}:${p.id}`;
      if (quebraGeloEnviado.has(chave)) continue;
      quebraGeloEnviado.add(chave);
      const q = QUEBRA_GELO[p.cat] ?? QUEBRA_GELO.outros;
      const alvo = quemSugerirParaDrink(p, [...sala.presentes.values()], agora);
      const msg: Msg = {
        id: randomUUID(), tipo: 'lola', texto: q.pergunta.replace('{nome}', p.nome), opcoes: q.opcoes, criadoEm: new Date().toISOString(),
        ...(alvo ? { sugerir: { id: alvo.idPublico, nome: alvo.nome } } : {}),
      };
      emitirPara(p.id, 'casa.mensagem', { sala: sala.id, msg });
    }
  };
  const provocarQuieto = (sala: Sala, agora: number) => {
    if (sala.anonima || falantes(sala).length < 2) return;
    // Chamada solta é o último recurso: apresentar duas pessoas funciona melhor.
    if (agora - (ultimaProvocacao.get(sala.id) ?? 0) < 20 * 60_000) return;
    if (agora - (ultimaApresentacao.get(sala.id) ?? 0) < 6 * 60_000) return;
    // Quieto: está há mais de 3 min na sala e não fala há mais de 8 min.
    const quietos = [...sala.presentes.values()].filter((x) => x.podeFalar && agora - x.ultimaMsg > 8 * 60_000 && agora - x.entrouEm > 3 * 60_000);
    if (quietos.length === 0) return;
    const alvo = sortear(quietos);
    ultimaProvocacao.set(sala.id, agora);
    lola(sala, sortear(PROVOCA_QUIETO[alvo.cat]).replace('{nome}', alvo.nome));
  };
  // 4) Ranking da noite a cada 30 min: casal mais desejado e mensagem mais quente (pelas reações).
  const anunciarRanking = (chaveNoite: string) => {
    const agoraMin = Math.floor(Date.now() / 60_000);
    const slot = Math.floor(agoraMin / 30);
    if (agoraMin % 30 > 2) return;
    const chave = `${chaveNoite}:${slot}`;
    if (rankingsAnunciados.has(chave)) return;
    rankingsAnunciados.add(chave);
    let maisQuente: { nome: string; texto: string; n: number } | null = null;
    const desejo = new Map<string, { nome: string; n: number }>();
    for (const sl of salas.values()) {
      if (sl.anonima) continue;
      for (const m of sl.mensagens) {
        const n = Object.values(m.reacoes ?? {}).reduce((a, ids) => a + ids.length, 0);
        if (!n || !m.autor || m.tipo === 'anfitriao') continue; // Léo & Bia (IA) não entram no ranking
        if (m.tipo === 'pessoa' && (!maisQuente || n > maisQuente.n)) maisQuente = { nome: m.autor.nome, texto: m.texto.slice(0, 60), n };
        if (m.autor.cat === 'casal') {
          const d = desejo.get(m.autor.id) ?? { nome: m.autor.nome, n: 0 };
          d.n += n;
          desejo.set(m.autor.id, d);
        }
      }
    }
    const casal = [...desejo.values()].sort((a, b) => b.n - a.n)[0];
    if (!maisQuente && !casal) return;
    const linhas = ['🏆 RANKING DA NOITE (pelas reações de vocês)'];
    if (casal) linhas.push(`💑 Casal mais desejado: ${casal.nome} (${casal.n} reações) 🔥`);
    if (maisQuente) linhas.push(`💬 Mensagem mais quente: ${maisQuente.nome} — "${maisQuente.texto}" (${maisQuente.n} reações)`);
    linhas.push('Reajam com 🔥😈💦 no que mexer com vocês: daqui a 30 min tem mais 😏');
    for (const sl of salas.values()) if (!sl.anonima && falantes(sl).length >= 2) lolaExtra(sl, linhas.join('\n'));
  };

  // ─── Rádio da Casa: todo mundo ouve a mesma faixa no mesmo ponto ─────────
  // A posição sai do relógio: (agora - início fixo) módulo a duração total da
  // playlist. Nada de estado no servidor; mexer na playlist só "pula" a faixa.
  mkdirSync(deps.pastaMusicas, { recursive: true });
  const INICIO_DA_RADIO = Date.UTC(2026, 0, 1);
  const lerPlaylist = async (): Promise<Faixa[]> => {
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_playlist' LIMIT 1", [])) as any;
    try { const v = JSON.parse(String(row?.value || '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const salvarPlaylist = async (lista: Faixa[]) => {
    await db.run("DELETE FROM system_settings WHERE key = 'casa_playlist'", []);
    await db.run("INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_playlist', ?, ?)", [JSON.stringify(lista), new Date().toISOString()]);
    await db.persist();
  };
  const urlDaFaixa = (f: Faixa) => `/api/casa/musica/${f.arquivo}`;
  const souAdmin = async (req: express.Request) => !!(await carregarPerfil(userDe(req)))?.admin;

  app.get('/api/casa/radio', deps.requireAuth, async (req, res) => {
    if (!(await noitePara(userDe(req))) && !(await souAdmin(req))) { res.json({ tocando: null }); return; }
    // Vinhetas da Lola entram entre as músicas: uma a cada 2 músicas, revezando.
    // A sequência é a mesma para todo mundo na noite, então a sincronia continua.
    const todas = (await lerPlaylist()).filter((f) => f.duracao > 0);
    // Abertura (22h) e fechamento (terminando à 1h na sexta, às 2h no sábado) tocam só no horário certo.
    const noiteAgora = await noiteAtual();
    const agoraMs = Date.now();
    const vinhetaNaHora = (f: Faixa, inicioMs: number) => res.json({
      tocando: { id: f.id, titulo: '💋 Lola', artista: f.tipo === 'abertura' ? 'a Casa abriu' : 'a Casa vai fechar', url: urlDaFaixa(f), duracao: f.duracao, offset: Math.max(0, (agoraMs - inicioMs) / 1000), vinheta: true },
      proxima: null,
    });
    if (noiteAgora) {
      const inicioNoite = noiteAgora.portugal ? inicioDaNoitePortugal(noiteAgora.chave.slice(3)) : noiteAgora.forcada ? null : inicioDaNoite(noiteAgora.chave, noiteAgora.tema);
      const fimNoite = await fimDaNoiteAtual(noiteAgora);
      const abertura = todas.find((f) => f.tipo === 'abertura');
      const fechamento = fechamentoDaNoite(todas.filter((f) => f.tipo === 'fechamento'), noiteAgora.portugal ? PT_FECHAR : noiteAgora.forcada ? null : HORA_DE_FECHAR[noiteAgora.tema]);
      if (abertura && inicioNoite && agoraMs >= inicioNoite && agoraMs < inicioNoite + abertura.duracao * 1000) { vinhetaNaHora(abertura, inicioNoite); return; }
      if (fechamento && agoraMs >= fimNoite - fechamento.duracao * 1000 && agoraMs < fimNoite) { vinhetaNaHora(fechamento, fimNoite - fechamento.duracao * 1000); return; }
    }
    // Cada noite tem a sua ordem (embaralhada pela data da noite): sexta e sábado
    // não repetem a mesma sequência, e todo mundo da mesma noite ouve igual.
    const semente = noiteAgora?.chave ?? new Date(agoraMs - 3 * 3_600_000).toISOString().slice(0, 10);
    // Músicas marcadas com abreNoite (1, 2, 3…) abrem a noite nessa ordem, logo
    // depois da vinheta das 22h; o resto segue embaralhado (pedido do dono, 14/11/2026).
    const soMusicas = todas.filter((f) => !f.tipo || f.tipo === 'musica');
    const fixas = soMusicas.filter((f) => Number(f.abreNoite) > 0).sort((a, b) => Number(a.abreNoite) - Number(b.abreNoite));
    const musicas = [...fixas, ...embaralharComSemente(soMusicas.filter((f) => !(Number(f.abreNoite) > 0)), semente)];
    const vinhetas = embaralharComSemente(todas.filter((f) => f.tipo === 'vinheta'), `${semente}:lola`);
    let lista: Faixa[] = musicas;
    if (vinhetas.length > 0) {
      lista = [];
      let k = 0;
      musicas.forEach((m, idx) => {
        lista.push(m);
        if ((idx + 1) % 2 === 0) lista.push(vinhetas[k++ % vinhetas.length]);
      });
      // Sem música não tem rádio: a Lola não fica falando sem parar.
      if (musicas.length === 0) lista = [];
    }
    const total = lista.reduce((s, f) => s + f.duracao, 0);
    if (total <= 0) { res.json({ tocando: null }); return; }
    // Na noite normal a rádio começa do 1º item logo depois da abertura das 22h.
    const inicioDaNoiteAgora = noiteAgora?.portugal ? inicioDaNoitePortugal(noiteAgora.chave.slice(3))
      : noiteAgora && !noiteAgora.forcada ? inicioDaNoite(noiteAgora.chave, noiteAgora.tema) : null;
    const inicioNormal = inicioDaNoiteAgora != null ? inicioDaNoiteAgora + (todas.find((f) => f.tipo === 'abertura')?.duracao ?? 0) * 1000 : null;
    const zero = inicioNormal && agoraMs >= inicioNormal ? inicioNormal : INICIO_DA_RADIO;
    let pos = ((agoraMs - zero) / 1000) % total;
    let i = 0;
    while (i < lista.length - 1 && pos >= lista[i].duracao) { pos -= lista[i].duracao; i += 1; }
    const f = lista[i];
    res.json({
      tocando: { id: f.id, titulo: f.tipo === 'vinheta' ? '💋 Lola' : f.titulo, artista: f.tipo === 'vinheta' ? 'anfitriã da Casa' : f.artista, url: urlDaFaixa(f), duracao: f.duracao, offset: pos, vinheta: f.tipo === 'vinheta' },
      proxima: lista[(i + 1) % lista.length]?.titulo ?? null,
    });
  });

  // Áudio público (nome aleatório, músicas livres): o <audio> não manda cabeçalho de login.
  app.get('/api/casa/musica/:arquivo', (req, res) => {
    const nome = path.basename(String(req.params.arquivo));
    if (!/^[0-9a-f-]{36}\.(mp3|m4a|aac|ogg)$/i.test(nome)) { res.status(404).end(); return; }
    const caminho = path.join(deps.pastaMusicas, nome);
    if (!existsSync(caminho)) { res.status(404).end(); return; }
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(caminho);
  });

  // Vídeo de apresentação da página pública (/acasa): arquivos fixos no storage.
  const pastaApresentacao = path.join(deps.pastaMusicas, '..', 'casa-apresentacao');
  app.get('/api/casa/apresentacao/:arquivo', (req, res) => {
    const nome = String(req.params.arquivo);
    if (!['video.mp4', 'capa.jpg', 'capa.png'].includes(nome)) { res.status(404).end(); return; }
    const caminho = path.join(pastaApresentacao, nome);
    if (!existsSync(caminho)) { res.status(404).end(); return; }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(caminho);
  });

  const envioDeMusica = multer({
    storage: multer.diskStorage({
      destination: (_req, _f, cb) => cb(null, deps.pastaMusicas),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, `${randomUUID()}${/^\.(mp3|m4a|aac|ogg)$/.test(ext) ? ext : '.mp3'}`);
      },
    }),
    limits: { fileSize: 30 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, /^audio\//.test(file.mimetype) || /\.(mp3|m4a|aac|ogg)$/i.test(file.originalname || '')),
  });

  app.get('/api/casa/admin/playlist', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    res.json({ faixas: (await lerPlaylist()).map((f) => ({ ...f, url: urlDaFaixa(f) })) });
  });

  app.post('/api/casa/admin/playlist', deps.requireAuth, envioDeMusica.single('arquivo'), async (req, res) => {
    const arquivo = (req as any).file as { path: string; filename: string } | undefined;
    const apagar = () => { if (arquivo) { try { unlinkSync(arquivo.path); } catch { /* ok */ } } };
    if (!(await souAdmin(req))) { apagar(); res.status(403).json({ error: 'forbidden' }); return; }
    if (!arquivo) { res.status(400).json({ error: 'arquivo', message: 'Envie um áudio (MP3) de até 30 MB.' }); return; }
    const duracao = await duracaoDoAudio(arquivo.path);
    if (duracao <= 0) { apagar(); res.status(400).json({ error: 'audio_invalido', message: 'Não consegui ler esse áudio. Tente um MP3.' }); return; }
    const corpo = (req.body || {}) as Record<string, string>;
    const faixa: Faixa = {
      id: randomUUID(),
      arquivo: arquivo.filename,
      titulo: String(corpo.titulo || '').trim().slice(0, 80) || 'Sem título',
      artista: String(corpo.artista || '').trim().slice(0, 80),
      fonte: String(corpo.fonte || '').trim().slice(0, 200),
      tipo: (['vinheta', 'abertura', 'fechamento'] as const).find((x) => x === corpo.tipo) ?? 'musica',
      duracao: Math.round(duracao * 10) / 10,
    };
    const lista = await lerPlaylist();
    lista.push(faixa);
    await salvarPlaylist(lista);
    res.json({ ok: true, faixa: { ...faixa, url: urlDaFaixa(faixa) } });
  });

  app.post('/api/casa/admin/playlist/:id/mover', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const lista = await lerPlaylist();
    const i = lista.findIndex((f) => f.id === req.params.id);
    const j = i + ((req.body as any)?.direcao === 'cima' ? -1 : 1);
    if (i >= 0 && j >= 0 && j < lista.length) {
      [lista[i], lista[j]] = [lista[j], lista[i]];
      await salvarPlaylist(lista);
    }
    res.json({ ok: true });
  });

  // Trocar o tipo de um áudio (música, vinheta, abertura, fechamento).
  app.post('/api/casa/admin/playlist/:id/tipo', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const tipo = (['musica', 'vinheta', 'abertura', 'fechamento'] as const).find((x) => x === (req.body as any)?.tipo);
    if (!tipo) { res.status(400).json({ error: 'tipo' }); return; }
    const lista = await lerPlaylist();
    const f = lista.find((x) => x.id === req.params.id);
    if (!f) { res.status(404).json({ error: 'not_found' }); return; }
    f.tipo = tipo;
    await salvarPlaylist(lista);
    res.json({ ok: true });
  });

  app.delete('/api/casa/admin/playlist/:id', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const lista = await lerPlaylist();
    const f = lista.find((x) => x.id === req.params.id);
    if (!f) { res.status(404).json({ error: 'not_found' }); return; }
    await salvarPlaylist(lista.filter((x) => x.id !== f.id));
    try { unlinkSync(path.join(deps.pastaMusicas, f.arquivo)); } catch { /* já não existia */ }
    res.json({ ok: true });
  });

  // ─── Tema de cada noite (admin) ───────────────────────────────────────────
  // As próximas 8 noites com o tema de cada uma; o admin pode trocar ou voltar ao automático.
  app.get('/api/casa/admin/temas', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const noites: Array<{ data: string; dia: 'sexta' | 'sabado'; tema: ReturnType<typeof temaPublico>; escolhido: boolean }> = [];
    for (let d = 0; noites.length < 8 && d < 40; d++) {
      const { dow, data } = agoraBrasilia(new Date(Date.now() - 3 * 3_600_000 + d * 86_400_000));
      if (dow !== 5 && dow !== 6) continue;
      const dia = dow === 6 ? 'sabado' : 'sexta';
      const t = await temaDaFesta(data, dia);
      noites.push({ data, dia, tema: temaPublico(t), escolhido: temasEscolhidos.get(data)?.id === t.id });
    }
    // As mesmas datas na noite de Portugal (tema próprio ou o do Brasil).
    const noitesPortugal = await Promise.all(noites.map(async (n) => {
      const t = await temaDaFesta(`pt-${n.data}`, n.dia);
      return { data: n.data, dia: n.dia, tema: temaPublico(t), escolhido: temasEscolhidos.get(`pt-${n.data}`)?.id === t.id };
    }));
    res.json({ temas: TEMAS_DE_FESTA.map(temaPublico), noites, noitesPortugal });
  });

  app.post('/api/casa/admin/temas', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const data = String((req.body as any)?.data || '');
    const temaId = (req.body as any)?.temaId ? String((req.body as any).temaId) : null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || (temaId && !TEMAS_DE_FESTA.some((t) => t.id === temaId))) { res.status(400).json({ error: 'dados' }); return; }
    // `portugal: true`: tema só da noite de Portugal daquela data.
    const chaveTema = (req.body as any)?.portugal === true ? `pt-${data}` : data;
    await db.run('DELETE FROM system_settings WHERE key = ?', [`casa_tema:${chaveTema}`]);
    if (temaId) await db.run('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)', [`casa_tema:${chaveTema}`, temaId, new Date().toISOString()]);
    await db.persist();
    temasEscolhidos.set(chaveTema, { id: temaId, lidoEm: Date.now() });
    if (chaveDaNoite === `pt-${data}` || chaveDaNoite.replace(/^(extra|teste)-/, '') === data) await atualizarTema({ chave: chaveDaNoite, tema: diaDaData(data) });
    res.json({ ok: true });
  });

  // ─── Foto de fundo de cada sala (admin) ───────────────────────────────────
  // A foto vira papel de parede: o app deixa em preto e branco, aplica a cor da
  // sala por cima e escurece. Aqui só guardamos o arquivo e a intensidade.
  type FundoDaSala = { arquivo: string; intensidade: number };
  const pastaFundos = path.join(deps.pastaMusicas, '..', 'casa-fundos');
  mkdirSync(pastaFundos, { recursive: true });
  let fundosCache: { valor: Record<string, FundoDaSala>; lidoEm: number } = { valor: {}, lidoEm: 0 };
  const lerFundos = async (): Promise<Record<string, FundoDaSala>> => {
    if (Date.now() - fundosCache.lidoEm < 30_000) return fundosCache.valor;
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_fundos' LIMIT 1", [])) as any;
    let v: any = {};
    try { v = JSON.parse(String(row?.value || '{}')) || {}; } catch { v = {}; }
    fundosCache = { valor: v, lidoEm: Date.now() };
    return v;
  };
  const salvarFundos = async (v: Record<string, FundoDaSala>) => {
    await db.run("DELETE FROM system_settings WHERE key = 'casa_fundos'", []);
    await db.run("INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_fundos', ?, ?)", [JSON.stringify(v), new Date().toISOString()]);
    await db.persist();
    fundosCache = { valor: v, lidoEm: Date.now() };
  };
  const intensidadeValida = (x: unknown) => Math.min(0.6, Math.max(0.1, Number(x) || 0.3));
  async function fundoPublico(salaId: string) {
    const f = (await lerFundos())[salaId];
    return f ? { url: `/api/casa/fundo/${f.arquivo}`, intensidade: f.intensidade } : null;
  }

  app.get('/api/casa/fundo/:arquivo', (req, res) => {
    const nome = path.basename(String(req.params.arquivo));
    if (!/^[0-9a-f-]{36}\.jpg$/i.test(nome)) { res.status(404).end(); return; }
    const caminho = path.join(pastaFundos, nome);
    if (!existsSync(caminho)) { res.status(404).end(); return; }
    // Nome novo a cada troca, então pode ficar em cache para sempre.
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(caminho);
  });

  const envioDeFundo = multer({
    dest: pastaFundos,
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
  });

  app.get('/api/casa/admin/fundos', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const fundos: Record<string, { url: string; intensidade: number } | null> = {};
    for (const id of salas.keys()) fundos[id] = await fundoPublico(id);
    res.json({ salas: [...salas.values()].map((s) => ({ id: s.id, nome: s.nome, emoji: s.emoji })), fundos });
  });

  app.post('/api/casa/admin/fundos/:sala', deps.requireAuth, envioDeFundo.single('arquivo'), async (req, res) => {
    const arquivo = (req as any).file as { path: string } | undefined;
    const apagar = () => { if (arquivo) { try { unlinkSync(arquivo.path); } catch { /* ok */ } } };
    if (!(await souAdmin(req))) { apagar(); res.status(403).json({ error: 'forbidden' }); return; }
    const salaId = String(req.params.sala) as SalaId;
    if (!salas.has(salaId)) { apagar(); res.status(404).json({ error: 'not_found' }); return; }
    if (!arquivo) { res.status(400).json({ error: 'arquivo', message: 'Envie uma foto (JPG, PNG ou WEBP) de até 15 MB.' }); return; }
    const nome = `${randomUUID()}.jpg`;
    const ok = await normalizarFoto(arquivo.path, path.join(pastaFundos, nome));
    apagar();
    if (!ok) { res.status(400).json({ error: 'foto_invalida', message: 'Não consegui ler essa foto. Tente um JPG ou PNG.' }); return; }
    const fundos = { ...(await lerFundos()) };
    const antigo = fundos[salaId];
    fundos[salaId] = { arquivo: nome, intensidade: antigo?.intensidade ?? intensidadeValida((req.body as any)?.intensidade) };
    await salvarFundos(fundos);
    if (antigo) { try { unlinkSync(path.join(pastaFundos, antigo.arquivo)); } catch { /* já não existia */ } }
    res.json({ ok: true, fundo: await fundoPublico(salaId) });
  });

  app.post('/api/casa/admin/fundos/:sala/intensidade', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const fundos = { ...(await lerFundos()) };
    const f = fundos[String(req.params.sala)];
    if (!f) { res.status(404).json({ error: 'not_found' }); return; }
    fundos[String(req.params.sala)] = { ...f, intensidade: intensidadeValida((req.body as any)?.intensidade) };
    await salvarFundos(fundos);
    res.json({ ok: true });
  });

  app.delete('/api/casa/admin/fundos/:sala', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const fundos = { ...(await lerFundos()) };
    const f = fundos[String(req.params.sala)];
    if (f) {
      delete fundos[String(req.params.sala)];
      await salvarFundos(fundos);
      try { unlinkSync(path.join(pastaFundos, f.arquivo)); } catch { /* já não existia */ }
    }
    res.json({ ok: true });
  });

  // ─── Fotos de fundo das cabines (admin) ───────────────────────────────────
  // Uma galeria só: cada cabine sorteia uma foto ao abrir e fica com ela até fechar.
  const MAX_FOTOS_DE_CABINE = 50;
  const lerFundosDasCabines = async () => {
    const row = (await db.queryOne("SELECT value FROM system_settings WHERE key = 'casa_fundos_cabines' LIMIT 1", [])) as any;
    let v: any = {};
    try { v = JSON.parse(String(row?.value || '{}')) || {}; } catch { v = {}; }
    return {
      fotos: (Array.isArray(v.fotos) ? v.fotos : []).filter((f: unknown): f is string => typeof f === 'string'),
      intensidade: intensidadeValida(v.intensidade ?? 0.35),
    };
  };
  const salvarFundosDasCabines = async (v: { fotos: string[]; intensidade: number }) => {
    await db.run("DELETE FROM system_settings WHERE key = 'casa_fundos_cabines'", []);
    await db.run("INSERT INTO system_settings (key, value, updated_at) VALUES ('casa_fundos_cabines', ?, ?)", [JSON.stringify(v), new Date().toISOString()]);
    await db.persist();
  };
  const fundosDasCabinesPublico = (v: { fotos: string[]; intensidade: number }) => ({
    fotos: v.fotos.map((arquivo) => ({ arquivo, url: `/api/casa/fundo/${arquivo}` })),
    intensidade: v.intensidade,
    limite: MAX_FOTOS_DE_CABINE,
  });
  async function sortearFundoDaCabine(c: Cabine) {
    try {
      const { fotos, intensidade } = await lerFundosDasCabines();
      const emUso = [...cabines.values()].filter((o) => o !== c && o.fundo).map((o) => o.fundo!.arquivo);
      const arquivo = escolherFotoDaCabine(fotos, emUso);
      if (!arquivo || !cabines.has(c.id)) return;
      c.fundo = { arquivo, intensidade };
      avisarCabine(c);
    } catch (e) {
      console.error('[casa] fundo da cabine:', e);
    }
  }

  app.get('/api/casa/admin/fundos-cabines', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    res.json(fundosDasCabinesPublico(await lerFundosDasCabines()));
  });

  app.post('/api/casa/admin/fundos-cabines', deps.requireAuth, envioDeFundo.single('arquivo'), async (req, res) => {
    const arquivo = (req as any).file as { path: string } | undefined;
    const apagar = () => { if (arquivo) { try { unlinkSync(arquivo.path); } catch { /* ok */ } } };
    if (!(await souAdmin(req))) { apagar(); res.status(403).json({ error: 'forbidden' }); return; }
    if (!arquivo) { res.status(400).json({ error: 'arquivo', message: 'Envie uma foto (JPG, PNG ou WEBP) de até 15 MB.' }); return; }
    if ((await lerFundosDasCabines()).fotos.length >= MAX_FOTOS_DE_CABINE) {
      apagar();
      res.status(400).json({ error: 'limite', message: `A galeria aceita até ${MAX_FOTOS_DE_CABINE} fotos. Remova alguma para enviar outra.` });
      return;
    }
    const nome = `${randomUUID()}.jpg`;
    const ok = await normalizarFoto(arquivo.path, path.join(pastaFundos, nome));
    apagar();
    if (!ok) { res.status(400).json({ error: 'foto_invalida', message: 'Não consegui ler essa foto. Tente um JPG ou PNG.' }); return; }
    // Lê de novo depois do ffmpeg, que demora: não perde o que mudou nesse meio-tempo.
    const atual = await lerFundosDasCabines();
    const novo = { ...atual, fotos: [...atual.fotos, nome] };
    await salvarFundosDasCabines(novo);
    res.json(fundosDasCabinesPublico(novo));
  });

  app.post('/api/casa/admin/fundos-cabines/intensidade', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const novo = { ...(await lerFundosDasCabines()), intensidade: intensidadeValida((req.body as any)?.intensidade) };
    await salvarFundosDasCabines(novo);
    res.json(fundosDasCabinesPublico(novo));
  });

  app.delete('/api/casa/admin/fundos-cabines/:arquivo', deps.requireAuth, async (req, res) => {
    if (!(await souAdmin(req))) { res.status(403).json({ error: 'forbidden' }); return; }
    const nome = String(req.params.arquivo);
    const atual = await lerFundosDasCabines();
    if (!atual.fotos.includes(nome)) { res.status(404).json({ error: 'not_found' }); return; }
    const novo = { ...atual, fotos: atual.fotos.filter((f: string) => f !== nome) };
    await salvarFundosDasCabines(novo);
    // Cabine aberta com essa foto volta ao fundo padrão (o arquivo vai deixar de existir).
    for (const c of cabines.values()) {
      if (c.fundo?.arquivo === nome) { c.fundo = null; avisarCabine(c); }
    }
    try { unlinkSync(path.join(pastaFundos, nome)); } catch { /* já não existia */ }
    res.json(fundosDasCabinesPublico(novo));
  });

  app.post('/api/casa/convite/:id/responder', deps.requireAuth, async (req, res) => {
    const c = convites.get(String(req.params.id));
    const userId = userDe(req);
    if (!c || c.para !== userId) { res.status(410).json({ error: 'convite_expirado' }); return; }
    convites.delete(String(req.params.id));
    const aceitar = !!(req.body as any)?.aceitar;
    const sala = salas.get(c.sala);
    const de = sala?.presentes.get(c.de);
    // Pode ter sido chamado estando em outra sala.
    const eu = sala?.presentes.get(userId) ?? presenteNaCasa(userId);
    if (!aceitar) {
      registrarEvento(c.sala, 'convite_recusado', userId, c.de);
      emitirPara(c.de, 'casa.convite.resposta', { aceito: false });
      res.json({ ok: true });
      return;
    }
    if (!sala || !de || !eu || (await bloqueados(c.de, userId))) { res.status(409).json({ error: 'indisponivel', message: 'A pessoa saiu da sala.' }); return; }
    await registrarIniciativa(userId, c.de);
    const cab = criarCabine(sala, de, eu);
    lolaExtra(sala, `🚪 ${de.nome} e ${eu.nome} foram pra cabine 🔥`);
    res.json({ ok: true, cabineId: cab.id, com: de.nome });
  });

  // ─── Rotas das cabines ─────────────────────────────────────────────────────
  const cabineDe = (req: express.Request) => {
    const c = cabines.get(String(req.params.id)) ?? null;
    // Qualquer uso da cabine por um membro (tela aberta, falar, agir) conta como presença.
    const userId = userDe(req);
    if (c && c.membros.has(userId)) c.vistoEm.set(userId, Date.now());
    return c;
  };

  // Cabines com porta aberta na sala (para espiar) e as minhas.
  app.get('/api/casa/:sala/cabines', deps.requireAuth, async (req, res) => {
    const sala = salaDe(req);
    const userId = userDe(req);
    if (!sala) { res.status(404).json({ error: 'not_found' }); return; }
    const lista = [...cabines.values()].filter((c) => c.salaId === sala.id);
    res.json({
      cabines: lista.map((c) => ({
        id: c.id, aberta: c.aberta, souMembro: c.membros.has(userId), espectadores: c.espectadores.size,
        membros: [...c.membros.values()].map((m) => ({ id: m.idPublico, nome: m.nome, avatar: m.avatar, cat: m.cat })),
      })),
    });
  });

  app.post('/api/casa/cabine/:id/estado', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || (!c.membros.has(userId) && !c.espectadores.has(userId))) { res.status(404).json({ error: 'fora' }); return; }
    if (c.espectadores.has(userId)) c.espectadores.set(userId, Date.now());
    await lerVivo().catch(() => {});
    conferirVivo(c);
    res.json({ cabine: cabinePublica(c, userId) });
  });

  // ─── Convite de amigos pelo cartão d'A Casa (21/11/2026) ──────────────────
  // Link /acasa?invite=… (não mostra nome nem foto de quem convidou). Quando o amigo
  // (conta criada pelo link nas últimas 12h) entra na Casa, quem convidou ganha
  // 20 tokens, uma vez por amigo, e recebe o aviso na hora.
  const premiarQuemConvidou = async (convidadoId: string, nomeConvidado: string) => {
    const desde = new Date(Date.now() - 12 * 3_600_000).toISOString();
    const row = (await db.queryOne(
      `SELECT il.inviter_user_id AS quem FROM invite_link_entries e JOIN invite_links il ON il.id = e.invite_link_id
        WHERE e.invitee_user_id = ? AND e.created_at >= ? AND COALESCE(e.validation_status, '') <> 'failed' LIMIT 1`,
      [convidadoId, desde],
    )) as any;
    const quem = row?.quem ? String(row.quem) : '';
    if (!quem || quem === convidadoId) return;
    const ref = `casa-convite-${convidadoId}`;
    const pago = async () => !!(await db.queryOne(
      "SELECT 1 AS x FROM token_transactions WHERE user_id = ? AND action_type = 'casa_convite_chegou' AND ref_id = ? LIMIT 1",
      [quem, ref],
    ));
    if (await pago()) return;
    await deps.premiar(quem, 'casa_convite_chegou', ref);
    if (!(await pago())) return; // passou do teto do dia
    emitirPara(quem, 'casa.aviso', { texto: `🔥 ${nomeConvidado} chegou n'A Casa pelo seu convite! +20 tokens` });
    void deps.push(quem, { title: "🔥 Seu convite chegou n'A Casa!", body: `${nomeConvidado} entrou pelo seu link. +20 tokens pra você 😈`, url: '/casa', tag: 'casa-convite-chegou' }).catch(() => {});
  };
  app.get('/api/casa/meu-convite', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    let token = String(((await db.queryOne(
      "SELECT invite_token FROM invite_links WHERE inviter_user_id = ? AND status = 'created' ORDER BY created_at DESC LIMIT 1",
      [userId],
    )) as any)?.invite_token || '');
    if (!token) {
      const agora = new Date().toISOString();
      token = Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
      await db.run(
        'INSERT INTO invite_links (id, inviter_user_id, invite_token, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [randomUUID(), userId, token, 'created', agora, agora],
      );
      await db.persist();
    }
    const promotor = ((await db.queryOne('SELECT status FROM promoters WHERE user_id = ? LIMIT 1', [userId])) as any)?.status === 'active';
    const perfil = await carregarPerfil(userId);
    res.json({ link: `https://nosigilo.net/acasa?invite=${encodeURIComponent(token)}`, promotor, dePortugal: perfil?.uf === 'PT', tokensPorAmigo: 20 });
  });

  // Em 20/11 foram 563 avisos de sistema (era 198), a maioria "fulano está espiando
  // pela porta" repetido (até 24x a mesma pessoa): agora no máximo 1 a cada 15 min.
  const ultimoAvisoEspiando = new Map<string, number>();
  app.post('/api/casa/cabine/:id/espiar', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const sala = c ? salas.get(c.salaId) : null;
    const p = sala?.presentes.get(userId);
    // Quem está na sala só olhando (sem assinatura) ouve o motivo certo, não "a cabine fechou".
    if (c && !p && sala?.espiando.has(userId)) { res.status(403).json({ error: 'premium_required', message: 'Assine para espiar as cabines.' }); return; }
    if (!c || !p) { res.status(404).json({ error: 'fora', message: 'Essa cabine fechou.' }); return; }
    if (!p.podeFalar) { res.status(403).json({ error: 'premium_required', message: 'Assine para espiar as cabines.' }); return; }
    if (!c.aberta && !c.membros.has(userId)) { res.status(403).json({ error: 'porta_fechada', message: 'A porta fechou 🔒' }); return; }
    for (const m of c.membros.keys()) if (await bloqueados(userId, m)) { res.status(404).json({ error: 'fora' }); return; }
    if (!c.membros.has(userId) && !c.espectadores.has(userId)) {
      c.espectadores.set(userId, Date.now());
      // 28/11/2026: um aviso por pessoa encheu cabines de "fulano está espiando" (até 43 numa só).
      // Agora é uma linha a cada 10 min no máximo; quem está dentro vê os nomes na faixa 👀.
      const chaveAviso = `${c.id}:${userId}`;
      if (Date.now() - (ultimoAvisoEspiando.get(chaveAviso) ?? 0) > 15 * 60_000 && Date.now() - (c.avisoEspiadaEm ?? 0) > 10 * 60_000) {
        ultimoAvisoEspiando.set(chaveAviso, Date.now());
        c.avisoEspiadaEm = Date.now();
        const n = c.espectadores.size;
        msgCabine(c, { tipo: 'sistema', texto: n <= 1 ? `👀 ${p.nome} está espiando pela porta` : `👀 ${n} pessoas espiando pela porta` });
      }
      avisarCabine(c);
    }
    res.json({ cabine: cabinePublica(c, userId) });
  });

  app.post('/api/casa/cabine/:id/mensagem', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro', message: 'Só quem está na cabine fala. Peça para participar 😉' }); return; }
    const texto = String((req.body as any)?.texto || '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (!texto) { res.status(400).json({ error: 'texto_vazio' }); return; }
    if (/https?:\/\/|www\.|wa\.me|t\.me/i.test(texto)) { res.status(400).json({ error: 'link', message: 'Sem links na cabine.' }); return; }
    const barrada = await bloqueioRapido(userId, m.nome, texto, 'cabine');
    if (barrada) { res.status(400).json({ error: 'moderacao', message: barrada }); return; }
    // Responder/comentar uma mensagem ou mídia da cabine (como no WhatsApp).
    const respondida = c.mensagens.find((x) => x.id === String((req.body as any)?.respostaA || ''));
    // Promotores da Casa conversam só entre eles: não dá para responder a eles.
    const resposta = respondida && respondida.tipo !== 'sistema' && respondida.tipo !== 'promotor' && !respondida.autor?.id.startsWith('promotor:')
      ? { id: respondida.id, nome: respondida.autor?.nome ?? 'Lola', trecho: respondida.tipo === 'midia' ? (respondida.midia?.tipo === 'video' ? '🎥 vídeo' : '📸 foto') : respondida.texto.slice(0, 80) }
      : undefined;
    const publicada = msgCabine(c, { tipo: 'pessoa', autor: { id: m.idPublico, nome: m.nome, avatar: m.avatar, cat: m.cat }, texto, ...(resposta ? { resposta } : {}) });
    for (const id of c.membros.keys()) if (id !== userId) await registrarIniciativa(userId, id);
    for (const id of c.membros.keys()) if (id !== userId) avisarSeFora(id, `💬 ${m.nome} falou com você na cabine`, 'Estão te esperando lá dentro. Toque para voltar 😏');
    // Conversa quente sobe o tesão da cabine (é o que a Lola usa para liberar os níveis).
    const antesDoCalor = c.calor;
    const falaQuente = PALAVRAS_QUENTES.test(texto);
    if (falaQuente) c.ultimaFalaQuente = Date.now();
    aquecer(c, falaQuente ? 5 : 1);
    if (c.calor !== antesDoCalor) avisarCabine(c);
    moderarDepois(m.nome, texto, 'cabine', contextoDe(c.mensagens, publicada.id));
    res.json({ ok: true });
  });

  app.post('/api/casa/cabine/:id/midia', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const mediaId = String((req.body as any)?.mediaId || '');
    const med = (await db.queryOne('SELECT id, user_id, mime_type FROM media WHERE id = ? LIMIT 1', [mediaId])) as any;
    if (!med || String(med.user_id) !== userId) { res.status(404).json({ error: 'midia' }); return; }
    const tipo: 'foto' | 'video' = String(med.mime_type || '').startsWith('video/') ? 'video' : 'foto';
    // Quem envia escolhe: visualização única (padrão) ou aberta para a cabine
    // e quem estiver espiando verem quantas vezes quiserem.
    const livre = !!(req.body as any)?.livre;
    const legenda = String((req.body as any)?.legenda || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (legenda && LINK_PROIBIDO.test(legenda)) { res.status(400).json({ error: 'link', message: 'Links não são permitidos aqui.' }); return; }
    // Foto/vídeo de agora é o que mais esquenta a cabine (transa virtual).
    aquecer(c, tipo === 'video' ? 20 : 12);
    for (const id of c.membros.keys()) if (id !== userId) avisarSeFora(id, `${tipo === 'video' ? '🎥' : '📸'} ${m.nome} mandou ${tipo === 'video' ? 'um vídeo' : 'uma foto'} na cabine`, 'Só quem está lá dentro vê. Toque para voltar 😈');
    msgCabine(c, {
      tipo: 'midia', autor: { id: m.idPublico, nome: m.nome, avatar: m.avatar, cat: m.cat },
      texto: livre
        ? (tipo === 'video' ? '🎥 Vídeo' : '📸 Foto')
        : (tipo === 'video' ? '🎥 Vídeo de visualização única' : '📸 Foto de visualização única'),
      midia: { tipo, ...(livre ? { livre: true } : {}) },
      ...(legenda ? { legenda } : {}),
    }, String(med.id));
    res.json({ ok: true });
  });

  // Reação em mensagem ou mídia da cabine: tocar de novo no mesmo emoji tira.
  app.post('/api/casa/cabine/:id/mensagem/:msgId/apagar', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const msgId = String(req.params.msgId);
    const msg = c.mensagens.find((x) => x.id === msgId);
    if (!msg || msg.autor?.id !== m.idPublico || (msg.tipo !== 'pessoa' && msg.tipo !== 'midia')) { res.status(403).json({ error: 'nao_e_sua', message: 'Só dá para apagar o que você mandou.' }); return; }
    c.mensagens = c.mensagens.filter((x) => x.id !== msgId);
    c.totalMsgs = Math.max(0, c.totalMsgs - 1);
    void db.run("UPDATE casa_mensagens SET tipo = 'removida' WHERE id = ?", [msgId]).catch(() => {});
    for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) emitirPara(id, 'casa.cabine.mensagem.removida', { cabineId: c.id, id: msgId });
    res.json({ ok: true });
  });

  app.post('/api/casa/cabine/:id/reagir', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const m = c?.membros.get(userDe(req));
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const emoji = String((req.body as any)?.emoji || '');
    const msg = c.mensagens.find((x) => x.id === String((req.body as any)?.mensagemId || ''));
    if (!REACOES_DA_CASA.includes(emoji) || !msg || msg.tipo === 'sistema') { res.status(400).json({ error: 'reacao' }); return; }
    msg.reacoes ??= {};
    const lista = msg.reacoes[emoji] ?? [];
    const adicionou = !lista.includes(m.idPublico);
    msg.reacoes[emoji] = adicionou ? [...lista, m.idPublico] : lista.filter((x) => x !== m.idPublico);
    if (msg.reacoes[emoji].length === 0) delete msg.reacoes[emoji];
    // "de" e "adicionou": a Casa marca a cabine com 🔴 para quem está em outra cabine.
    for (const id of [...c.membros.keys(), ...c.espectadores.keys()]) emitirPara(id, 'casa.cabine.reacao', { cabineId: c.id, mensagemId: msg.id, reacoes: msg.reacoes, de: m.idPublico, adicionou });
    res.json({ ok: true, reacoes: msg.reacoes });
  });

  app.post('/api/casa/cabine/:id/midia/:msgId/ver', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || (!c.membros.has(userId) && !c.espectadores.has(userId))) { res.status(404).json({ error: 'fora' }); return; }
    const row = (await db.queryOne(
      `SELECT cm.id, cm.autor_id, med.filename, med.mime_type FROM casa_mensagens cm JOIN media med ON med.id = cm.media_id
        WHERE cm.id = ? AND cm.sala = ? AND cm.tipo <> 'removida' LIMIT 1`,
      [String(req.params.msgId), `cab:${c.id}`],
    )) as any;
    if (!row) { res.status(404).json({ error: 'not_found' }); return; }
    if (c.mensagens.find((x) => x.id === String(row.id))?.midia?.livre) {
      res.json({ url: `/uploads/${String(row.filename)}`, mime: row.mime_type ? String(row.mime_type) : null, livre: true });
      return;
    }
    if (String(row.autor_id) === userId) { res.status(400).json({ error: 'propria', message: 'É de visualização única: nem quem enviou abre de novo.' }); return; }
    if (await db.queryOne('SELECT 1 AS x FROM casa_midia_vistas WHERE mensagem_id = ? AND user_id = ?', [String(row.id), userId])) {
      res.status(410).json({ error: 'ja_vista', message: 'Você já abriu esta mídia.' });
      return;
    }
    // ON CONFLICT: toque duplo manda 2 pedidos juntos; os dois passam no 'ja' acima e o 2º estourava a chave (5 erros em 12/12).
    await db.run('INSERT INTO casa_midia_vistas (mensagem_id, user_id, viewed_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [String(row.id), userId, new Date().toISOString()]);
    res.json({ url: `/uploads/${String(row.filename)}`, mime: row.mime_type ? String(row.mime_type) : null });
  });

  // Porta: só abre quando TODOS que estão dentro concordam; qualquer um fecha.
  app.post('/api/casa/cabine/:id/porta', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const abrir = !!(req.body as any)?.abrir;
    // aoVivo: a tela da pessoa disse que quem espia veria a câmera. Um "sim" dado antes da câmera não vale.
    if (abrir && c.vivo?.fase === 'ligado' && (!plateiaLiberada(c.membros.keys()) || (req.body as any)?.aoVivo !== true)) { res.status(409).json({ error: 'ao_vivo', message: 'Encerrem a câmera ao vivo antes de abrir a porta.' }); return; }
    const estava = c.aberta;
    if (abrir) c.porta.add(userId); else c.porta.delete(userId);
    c.aberta = [...c.membros.keys()].every((id) => c.porta.has(id));
    // Abrir a porta com a câmera ligada = os dois deixam quem espia ver o vídeo.
    if (c.vivo && (c.vivo.fase === 'ligado' || !c.aberta)) c.vivo.plateia = c.aberta;
    if (!c.aberta && estava) {
      // Com a câmera ligada, mostrar de novo pede um novo "sim" dos dois.
      if (c.vivo) c.porta.clear();
      for (const id of c.espectadores.keys()) emitirPara(id, 'casa.cabine.fechou', { cabineId: c.id, porta: true });
      c.espectadores.clear();
      c.entradas.forEach((e, id) => { if (e.tipo === 'pedido') c.entradas.delete(id); });
      msgCabine(c, { tipo: 'sistema', texto: `🔒 ${m.nome} fechou a porta` });
    } else if (c.aberta && !estava) {
      if (c.vivo?.fase === 'ligado') msgCabine(c, { tipo: 'sistema', texto: '🎥👀 Quem espiar agora vê a câmera de vocês. Fechar a porta corta na hora' });
      msgCabine(c, { tipo: 'lola', texto: '👀 Porta aberta! Agora quem está na sala pode espiar… e pedir para entrar 😈' });
      const sala = salas.get(c.salaId);
      if (sala) lolaExtra(sala, `🚪👀 A cabine de ${[...c.membros.values()].map((x) => x.nome).join(', ')} está com a porta aberta… quem quiser, vai espiar 😈`);
    } else if (abrir) {
      msgCabine(c, { tipo: 'sistema', texto: `${m.nome} quer abrir a porta 👀 (${c.porta.size}/${c.membros.size})` });
      for (const id of c.membros.keys()) {
        if (!c.porta.has(id)) emitirPara(id, 'casa.cabine.decidir', { cabineId: c.id, tipo: 'porta', nome: m.nome, aoVivo: c.vivo?.fase === 'ligado' });
      }
    } else if (!abrir && !estava) {
      msgCabine(c, { tipo: 'sistema', texto: `🔒 ${m.nome} prefere manter a porta fechada` });
    }
    avisarCabine(c);
    res.json({ ok: true, aberta: c.aberta });
  });

  // ─── Câmera ao vivo entre os dois da cabine (casaAoVivo.ts) ────────────────
  app.post('/api/casa/cabine/:id/vivo', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const acao = String((req.body as any)?.acao || '');
    await lerVivo().catch(() => {});
    conferirVivo(c);
    const outro = [...c.membros.values()].find((x) => x.id !== userId);

    if (acao === 'chamar') {
      if (!outro || !vivoLiberado(c)) { res.status(409).json({ error: 'indisponivel', message: 'A câmera ao vivo é só para cabine a dois.' }); return; }
      if (c.vivo) { res.status(409).json({ error: 'ja_tem', message: c.vivo.de === userId ? 'Você já chamou. Espere a resposta.' : `${outro.nome} te chamou primeiro: é só topar 😈` }); return; }
      if ((c.vivoEspera.get(userId) ?? 0) > Date.now()) { res.status(429).json({ error: 'espera', message: `${outro.nome} preferiu não ligar a câmera agora. Tente daqui a alguns minutos.` }); return; }
      if (await bloqueados(userId, outro.id)) { res.status(409).json({ error: 'indisponivel', message: 'Não foi possível agora.' }); return; }
      if (!c.membros.has(outro.id) || c.vivo) { res.status(409).json({ error: 'indisponivel', message: 'Não foi possível agora.' }); return; }
      // Só com o sim dos dois alguém espia o ao vivo; senão a porta fecha sozinha.
      const plateia = (req.body as any)?.plateia === true && c.aberta && plateiaLiberada(c.membros.keys());
      if (plateia) { /* a porta continua aberta: quem é chamado sabe e decide */ }
      else if (c.aberta) {
        c.porta.delete(userId);
        c.aberta = false;
        for (const id of c.espectadores.keys()) emitirPara(id, 'casa.cabine.fechou', { cabineId: c.id, porta: true });
        c.espectadores.clear();
        c.entradas.forEach((e, id) => { if (e.tipo === 'pedido') c.entradas.delete(id); });
        msgCabine(c, { tipo: 'sistema', texto: '🔒 A porta fechou: câmera ao vivo é só para vocês dois' });
      } else c.porta.delete(userId);
      c.vivo = { id: randomUUID(), fase: 'convite', de: userId, para: outro.id, ate: Date.now() + VIVO_CONVITE_MS, desde: null, plateia };
      msgCabine(c, { tipo: 'sistema', texto: `🎥 ${m.nome} quer ligar a câmera ao vivo${plateia ? ', com quem espia assistindo 👀' : ''}` });
      avisarSeFora(outro.id, `🎥 ${m.nome} quer ligar a câmera ao vivo`, 'Toque para voltar à cabine e responder.');
      avisarCabine(c);
      res.json({ ok: true, cabine: cabinePublica(c, userId) });
      return;
    }

    const v = c.vivo;
    if (!v || (req.body as any)?.vivoId !== v.id) { res.status(410).json({ error: 'acabou', message: 'Esse convite já acabou.' }); return; }
    if (acao === 'aceitar') {
      if (v.para !== userId || v.fase !== 'convite') { res.status(409).json({ error: 'nao_pode' }); return; }
      if (!vivoLiberado(c)) { c.vivo = null; avisarCabine(c); res.status(409).json({ error: 'indisponivel', message: 'A câmera ao vivo está indisponível agora.' }); return; }
      if (!v.plateia) c.porta.clear();
      v.fase = 'ligado';
      v.desde = Date.now();
      // Todo ao vivo já entra na conta com 1 minuto, mesmo que caia logo.
      v.contadoEm = v.desde;
      segundosDoVivo += 60;
      registrarEvento(c.salaId, 'vivo', v.de, v.para);
      v.soAssiste = (req.body as any)?.soAssistir === true;
      msgCabine(c, { tipo: 'sistema', texto: v.soAssiste
        ? `🎥👀 ${m.nome} está só assistindo ${c.membros.get(v.de)?.nome ?? ''} ao vivo. Nada fica gravado aqui, e qualquer um encerra quando quiser`
        : '🎥🔥 Câmera ao vivo ligada. Nada fica gravado aqui, e qualquer um encerra quando quiser' });
    } else if (acao === 'camera') {
      // Estava só assistindo e resolveu ligar a câmera também.
      if (v.para !== userId || v.fase !== 'ligado' || !v.soAssiste) { res.status(409).json({ error: 'nao_pode' }); return; }
      v.soAssiste = false;
      msgCabine(c, { tipo: 'sistema', texto: `🎥🔥 ${m.nome} ligou a câmera também` });
    } else if (acao === 'recusar') {
      if (v.para !== userId || v.fase !== 'convite') { res.status(409).json({ error: 'nao_pode' }); return; }
      c.vivo = null;
      c.vivoEspera.set(v.de, Date.now() + VIVO_ESPERA_RECUSA_MS);
      msgCabine(c, { tipo: 'sistema', texto: `🎥 ${m.nome} prefere não ligar a câmera agora. Tudo bem, aqui o limite de cada um manda.` });
    } else if (acao === 'encerrar') {
      encerrarVivo(c, v.fase === 'convite' ? '🎥 O convite da câmera foi cancelado' : `🎥 ${m.nome} encerrou a câmera ao vivo`);
    } else if (acao === 'denunciar') {
      const alvo = c.membros.get(v.de === userId ? v.para : v.de);
      encerrarVivo(c, '🎥 A câmera ao vivo foi encerrada');
      contadoresDaNoite.denuncias++;
      registrarEvento(c.salaId, 'denuncia', userId, alvo?.id ?? null);
      const motivo = String((req.body as any)?.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'sem motivo escrito';
      const [quem, denunciado] = await Promise.all([userId, alvo?.id ?? ''].map((id) => db.queryOne('SELECT name, email FROM users WHERE id = ?', [id]))) as any[];
      void deps.alertar(`🚩 A Casa — denúncia na CÂMERA AO VIVO (cabine)\nDenunciado: ${denunciado?.name ?? '?'} (${denunciado?.email ?? '?'})\nPor: ${quem?.name ?? '?'} (${quem?.email ?? '?'})\nMotivo: ${motivo}\nO vídeo não é gravado: não há imagem para conferir.`).catch(() => {});
    } else { res.status(400).json({ error: 'acao' }); return; }
    avisarCabine(c);
    res.json({ ok: true, cabine: cabinePublica(c, userId) });
  });

  // Endereço e senha temporária do retransmissor: só para quem está num ao vivo aceito.
  app.get('/api/casa/cabine/:id/vivo/config', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    if (!c?.membros.has(userDe(req)) || c.vivo?.fase !== 'ligado') { res.status(403).json({ error: 'sem_ao_vivo' }); return; }
    const v = c.vivo;
    // Limite por ao vivo: ninguém junta senhas do retransmissor.
    v.pedidosDeSenha = (v.pedidosDeSenha ?? 0) + 1;
    if (v.pedidosDeSenha > VIVO_MAX_SENHAS) { res.status(429).json({ error: 'muitas', message: 'Encerre e chame de novo.' }); return; }
    const config = await configDeVideo(process.env);
    const senhas = (config?.iceServers ?? []).map((s) => s.username).filter((s): s is string => !!s);
    // Encerrou enquanto a senha vinha: cancela na hora.
    if (c.vivo !== v) { for (const s of senhas) void cancelarSenha(process.env, s); res.status(410).json({ error: 'acabou' }); return; }
    v.senhas = [...(v.senhas ?? []), ...senhas];
    if (!config) { res.status(503).json({ error: 'indisponivel', message: 'A câmera ao vivo está indisponível agora.' }); return; }
    res.json(config);
  });

  // Combinação da ligação entre os dois aparelhos. O servidor só repassa ao outro.
  app.post('/api/casa/cabine/:id/vivo/sinal', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const v = c?.vivo;
    if (!c || !v || v.fase !== 'ligado' || (v.de !== userId && v.para !== userId) || (req.body as any)?.vivoId !== v.id) { res.status(410).json({ error: 'acabou' }); return; }
    const sinal = limparSinal((req.body as any)?.sinal);
    if (!sinal) { res.status(400).json({ error: 'sinal' }); return; }
    emitirPara(v.de === userId ? v.para : v.de, 'casa.cabine.vivo.sinal', { cabineId: c.id, vivoId: v.id, sinal });
    res.json({ ok: true });
  });

  // ─── Ao vivo com plateia: publicar, assistir, sinal de vida, sair, denunciar ──
  app.post('/api/casa/plateia/publicar', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const corpo = (req.body ?? {}) as any;
    const faixas = limparFaixas(corpo.faixas);
    if (!faixas || !sdpValido(corpo.sdp)) { res.status(400).json({ error: 'dados' }); return; }
    await lerVivo().catch(() => {});
    conferirPlateias();
    const c = corpo.cabineId ? cabines.get(String(corpo.cabineId)) ?? null : null;
    const sala = c ? salas.get(c.salaId) : salas.get(String(corpo.sala || '') as SalaId);
    const p = sala?.presentes.get(userId) ?? null;
    if (!sala || (corpo.cabineId && !c)) { res.status(404).json({ error: 'fora' }); return; }
    if (c) {
      const v = c.vivo;
      if (!c.membros.has(userId) || v?.fase !== 'ligado' || !v.plateia || !c.aberta || (v.soAssiste && v.para === userId)) { res.status(403).json({ error: 'nao_pode' }); return; }
      if (!plateiaLiberada(c.membros.keys()) || (semExibirAte.get(userId) ?? 0) - Date.now() > 10 * 60_000) { res.status(409).json({ error: 'indisponivel', message: 'O ao vivo está indisponível agora.' }); return; }
    } else {
      if (!p?.podeFalar) { res.status(403).json({ error: 'premium_required', message: 'Assine para se exibir ao vivo.' }); return; }
      if (!podeExibir(sala, p)) { res.status(409).json({ error: 'indisponivel', message: 'O ao vivo está indisponível agora.' }); return; }
      const espera = (semExibirAte.get(userId) ?? 0) - Date.now();
      const ocupados = new Set([...exibicoesDa(sala).map((t) => t.donoId), ...(abrindoExibicao.get(sala.id) ?? [])]);
      ocupados.delete(userId);
      // Bloqueio pela denúncia vale sempre; a vez de 2 min, só quando falta lugar.
      if (espera > 10 * 60_000 || (espera > 0 && ocupados.size >= MAX_EXIBINDO_SALA - 1)) { res.status(429).json({ error: 'espera', message: espera > 10 * 60_000 ? 'Você não pode se exibir ao vivo nesta noite.' : 'Dê a vez para os outros um pouquinho e tente de novo 😉' }); return; }
      if (ocupados.size >= MAX_EXIBINDO_SALA) { res.status(409).json({ error: 'ocupado', message: `Já tem ${MAX_EXIBINDO_SALA} ao vivo nesta sala. Sua vez já vem 😈` }); return; }
      semExibirAte.delete(userId);
      if (abrindoExibicao.get(sala.id)?.has(userId)) { res.status(409).json({ error: 'abrindo', message: 'Seu ao vivo já está abrindo.' }); return; }
      if (!abrindoExibicao.has(sala.id)) abrindoExibicao.set(sala.id, new Set());
      abrindoExibicao.get(sala.id)!.add(userId);
    }
    try {
      for (const t of [...transmissoes.values()]) if (t.donoId === userId) encerrarTransmissao(t);
      const bloqueadosDele = await lerBloqueadosDe(userId);
      const r = await retransmissor.publicar(corpo.sdp, faixas);
      if (!r) { res.status(503).json({ error: 'indisponivel', message: 'Não consegui abrir o ao vivo agora. Tente de novo.' }); return; }
      const t: Transmissao = { id: randomUUID(), salaId: sala.id, cabineId: c?.id ?? null, donoId: userId, fora: false,
        dono: !c && p ? { idPublico: p.idPublico, nome: p.nome, avatar: p.avatar, cat: p.cat, genero: p.genero } : null, sessao: r.sessao, faixas, pronta: false,
        desde: Date.now(), ultimoPulso: Date.now(), plateia: new Map(), bloqueados: bloqueadosDele, denuncias: new Set(), tentativas: new Map(),
        comentarios: [], ultimoComentario: new Map(), coracoes: new Map(), curtidas: 0, avisados: new Set() };
      transmissoes.set(t.id, t);
      if (!c) semExibirAte.delete(userId);
      // Saiu da sala, fechou a porta ou parou enquanto a Cloudflare respondia: corta aqui mesmo.
      if (!c && !sala.presentes.has(userId)) encerrarTransmissao(t);
      conferirPlateias();
      if (!transmissoes.has(t.id)) { res.status(410).json({ error: 'acabou' }); return; }
      res.json({ id: t.id, sdp: r.sdp });
    } finally { if (!c) abrindoExibicao.get(sala.id)?.delete(userId); }
  });

  /** Miniaturas de quem está ao vivo na sala: só para quem poderia assistir. */
  app.get('/api/casa/plateia/miniaturas/:sala', deps.requireAuth, (req, res) => {
    const userId = userDe(req);
    const sala = salas.get(String(req.params.sala) as SalaId);
    res.set('Cache-Control', 'no-store');
    if (!sala?.presentes.get(userId)?.podeFalar) { res.status(403).json({ error: 'nao_pode' }); return; }
    res.json({ fotos: Object.fromEntries(exibicoesDa(sala).filter((t) => t.pronta && t.miniatura && t.donoId !== userId && !t.bloqueados.has(userId)).map((t) => [t.id, t.miniatura])) });
  });

  /** Conversa e curtidas de um ao vivo da sala, para quem acabou de abrir. */
  app.get('/api/casa/plateia/:id/conversa', deps.requireAuth, (req, res) => {
    const userId = userDe(req);
    const t = transmissoes.get(String(req.params.id));
    res.set('Cache-Control', 'no-store');
    if (!t || t.cabineId || t.bloqueados.has(userId)) { res.status(410).json({ error: 'acabou' }); return; }
    if (t.donoId !== userId && !salas.get(t.salaId as SalaId)?.presentes.get(userId)?.podeFalar) { res.status(403).json({ error: 'nao_pode' }); return; }
    const meus = bloqueiosDe.get(userId);
    res.json({ curtidas: t.curtidas, comentarios: t.comentarios.filter((c) => !meus?.has(c.autorId)).slice(-30).map((c) => comentarioPublico(t, c, userId)) });
  });

  app.post('/api/casa/plateia/:id/:acao', deps.requireAuth, async (req, res) => {
    const userId = userDe(req);
    const acao = String(req.params.acao);
    const corpo = (req.body ?? {}) as any;
    conferirPlateias();
    const t = transmissoes.get(String(req.params.id));
    if (!t) { res.status(410).json({ error: 'acabou' }); return; }
    const sala = salas.get(t.salaId as SalaId)!;
    const c = t.cabineId ? cabines.get(t.cabineId) ?? null : null;
    const meu = t.donoId === userId;
    if (!t.bloqueados.has(userId) && (await conversarNaLive(req, res, t, sala))) return;

    if (meu) {
      if (acao === 'pulso') { t.ultimoPulso = Date.now(); res.json({ ok: true, assistindo: t.plateia.size }); return; }
      if (acao === 'pronta') {
        if (!t.pronta) {
          t.pronta = true; t.ultimoPulso = Date.now();
          if (c) avisarCabine(c);
          else {
            const p = t.dono!;
            registrarEvento(sala.id, 'exibir', userId);
            publicarMsg(sala, { tipo: 'sistema', texto: `🎥🔥 ${p.nome} está se exibindo ao vivo na sala!` });
            avisarExibicao(sala);
            void (async () => {
              // Quem já curtiu vem primeiro: o aviso dele diz isso e chega também no celular.
              if (corpo.avisar === true) await avisarQuemCurtiu(sala, t, p);
              await avisarQuemEstaOnline(sala, t, p);
            })().catch((e) => console.error('[casa] aviso de ao vivo:', e));
          }
        }
        res.json({ ok: true }); return;
      }
      if (acao === 'miniatura') {
        if (c || !miniaturaValida(corpo.img)) { res.status(400).json({ error: 'dados' }); return; }
        t.miniatura = corpo.img;
        res.json({ ok: true }); return;
      }
      if (acao === 'encerrar') { encerrarTransmissao(t); if (c) avisarCabine(c); res.json({ ok: true }); return; }
      res.status(400).json({ error: 'acao' }); return;
    }

    // Daqui em diante, quem assiste. Bloqueado não fica nem sabendo que existe.
    if (t.bloqueados.has(userId)) { res.status(410).json({ error: 'acabou' }); return; }
    if (acao === 'assistir') {
      if (!t.pronta) { res.status(409).json({ error: 'ainda_nao' }); return; }
      if (!c && sala.espiando.has(userId)) { res.status(403).json({ error: 'premium_required', message: 'Assine para assistir ao vivo.' }); return; }
      if (c ? !c.espectadores.has(userId) : !sala.presentes.get(userId)?.podeFalar) { res.status(403).json({ error: 'nao_pode' }); return; }
      if (!gastoLiberado()) { res.status(409).json({ error: 'indisponivel', message: 'O ao vivo está indisponível agora.' }); return; }
      const vezes = (t.tentativas.get(userId) ?? 0) + 1;
      t.tentativas.set(userId, vezes);
      if (vezes > 10) { res.status(429).json({ error: 'muitas', message: 'Muitas tentativas. Espere o próximo ao vivo.' }); return; }
      tirarDaPlateia(t, userId);
      // Na sala, um vídeo por vez: escolheu outro, o anterior é cortado (não gasta em dobro).
      if (!c) for (const o of exibicoesDa(sala)) if (o !== t && o.plateia.has(userId)) tirarDaPlateia(o, userId);
      if (t.plateia.size >= (c ? MAX_ASSISTINDO_CABINE : MAX_ASSISTINDO_SALA)) { res.status(409).json({ error: 'cheio', message: 'Já tem gente demais assistindo. Tente daqui a pouco 👀' }); return; }
      // Guarda o lugar antes de esperar a Cloudflare.
      const q = { sessao: null as string | null, mids: [] as string[], ultimoPulso: Date.now(), contadoEm: Date.now() };
      t.plateia.set(userId, q);
      const r = await retransmissor.assistir(t);
      if (r && t.plateia.get(userId) === q && transmissoes.has(t.id)) {
        // Cada entrada já conta 15 s, mesmo que caia logo.
        q.sessao = r.sessao; q.mids = r.mids; q.contadoEm = Date.now() - 15_000; q.ultimoPulso = Date.now();
        res.json({ sdp: r.sdp });
        if (c) avisarCabine(c); else avisarExibicao(sala);
        return;
      }
      if (r) void retransmissor.cortar(r.sessao, r.mids);
      if (t.plateia.get(userId) === q) t.plateia.delete(userId);
      res.status(r ? 410 : 503).json({ error: r ? 'acabou' : 'indisponivel', message: 'Não consegui abrir o vídeo agora. Tente de novo.' });
      return;
    }
    const q = t.plateia.get(userId);
    if (acao === 'resposta') {
      if (!q?.sessao || !sdpValido(corpo.sdp)) { res.status(409).json({ error: 'fora' }); return; }
      if (!(await retransmissor.responder(q.sessao, corpo.sdp))) { tirarDaPlateia(t, userId); res.status(503).json({ error: 'indisponivel' }); return; }
      res.json({ ok: true }); return;
    }
    if (acao === 'pulso') {
      if (!q) { res.status(410).json({ error: 'acabou' }); return; }
      q.ultimoPulso = Date.now();
      res.json({ ok: true, assistindo: t.plateia.size }); return;
    }
    if (acao === 'sair') { tirarDaPlateia(t, userId); if (!c) avisarExibicao(sala); res.json({ ok: true }); return; }
    if (acao === 'denunciar') {
      if (!q && !sala.presentes.has(userId)) { res.status(403).json({ error: 'nao_pode' }); return; }
      const motivo = String(corpo.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'sem motivo escrito';
      if (!t.denuncias.has(userId)) {
        t.denuncias.add(userId);
        contadoresDaNoite.denuncias++;
        registrarEvento(sala.id, 'denuncia', userId, t.donoId);
        // Suspeita de menor encerra na primeira; o resto, na segunda pessoa que denunciar.
        const encerrar = /menor de idade/i.test(motivo) || t.denuncias.size >= 2;
        const [quem, alvo] = await Promise.all([userId, t.donoId].map((id) => db.queryOne('SELECT name, email FROM users WHERE id = ?', [id]))) as any[];
        void deps.alertar(`🚩 A Casa — denúncia no AO VIVO (${c ? 'cabine' : sala.nome})\nDenunciado: ${alvo?.name ?? '?'} (${alvo?.email ?? '?'})\nPor: ${quem?.name ?? '?'} (${quem?.email ?? '?'})\nMotivo: ${motivo}\n${encerrar ? 'O ao vivo foi encerrado e a pessoa não se exibe mais nesta noite.' : 'O ao vivo continua: encerra se mais alguém denunciar.'}\nO vídeo não é gravado: não há imagem para conferir.`).catch(() => {});
        if (encerrar) {
          semExibirAte.set(t.donoId, Date.now() + 12 * 3600_000);
          if (c) { encerrarVivo(c, '🎥 A câmera ao vivo foi encerrada'); avisarCabine(c); }
          encerrarTransmissao(t, '🎥 O ao vivo da sala foi encerrado.');
        }
      }
      tirarDaPlateia(t, userId);
      res.json({ ok: true }); return;
    }
    res.status(400).json({ error: 'acao' });
  });

  const tentarEntrar = (c: Cabine, idReal: string) => {
    const e = c.entradas.get(idReal);
    if (!e) return;
    const todosAprovaram = todosQueDecidemAprovaram(c, e);
    if (!todosAprovaram || !e.convidadoAceitou) return;
    if (c.membros.size >= MAX_NA_CABINE) { c.entradas.delete(idReal); return; }
    c.entradas.delete(idReal);
    c.espectadores.delete(idReal);
    c.membros.set(idReal, e.pessoa);
    c.vistoEm.set(idReal, Date.now());
    // Quem entra numa cabine de porta aberta entra concordando com ela aberta.
    if (c.aberta) c.porta.add(idReal); else c.porta.delete(idReal);
    conferirQuente(c);
    c.aberta = c.aberta && [...c.membros.keys()].every((id) => c.porta.has(id));
    msgCabine(c, { tipo: 'lola', texto: `🔥 ${e.pessoa.nome} entrou na cabine! Agora são ${c.membros.size} 😈` });
    const sala = salas.get(c.salaId);
    if (sala) lolaExtra(sala, `🔥 ${e.pessoa.nome} entrou na cabine de ${[...c.membros.values()].filter((x) => x.id !== idReal).map((x) => x.nome).join(', ')}…`);
    emitirPara(idReal, 'casa.cabine', { cabineId: c.id, com: 'a cabine' });
  };

  // Esquentar a cabine (sexo virtual guiado pela Lola): com dois topando libera, só entre eles.
  app.post('/api/casa/cabine/:id/esquentar', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const m = c?.membros.get(userId);
    if (!c || !m) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const quer = !!(req.body as any)?.quer;
    if (!quer) {
      const topava = c.topamEsquentar.delete(userId);
      if (c.quente && quemTopou(c).length >= 2) {
        msgCabine(c, { tipo: 'sistema', texto: `🧊 ${m.nome} ${topava ? 'parou por aqui' : 'prefere ir com calma por enquanto'}. Quem topou continua 😉` });
      } else if (c.quente) {
        c.quente = false;
        msgCabine(c, { tipo: 'sistema', texto: `🧊 ${m.nome} esfriou a cabine. Tudo bem, aqui o limite de cada um manda.` });
      } else if (c.topamEsquentar.size > 0) {
        // Recusou o convite pra transar: avisa com delicadeza quem chamou.
        msgCabine(c, { tipo: 'sistema', texto: `🧊 ${m.nome} prefere ir com calma por enquanto. Continuem no clima 😉` });
      }
      avisarCabine(c);
      res.json({ ok: true, quente: c.quente });
      return;
    }
    const jaTopava = c.topamEsquentar.has(userId);
    c.topamEsquentar.add(userId);
    const n = quemTopou(c).length;
    const todos = n === c.membros.size;
    if (n >= 2 && !c.quente) {
      c.quente = true;
      c.quenteDesde = Date.now();
      msgCabine(c, { tipo: 'lola', texto: todos
        ? '🔥 Todos toparam! Quanto mais esquenta, mais eu libero no 🔥 😈'
        : `🔥 Liberado entre ${quemTopou(c).map((x) => x.nome).join(' e ')}! Quem mais quiser, é só tocar em "Liberar" no 🔥 😈`, convite: 'jogos' });
      provocar(c);
    } else if (c.quente) {
      if (!jaTopava) msgCabine(c, { tipo: 'sistema', texto: `🔥 ${m.nome} também topou!` });
    } else {
      msgCabine(c, { tipo: 'sistema', texto: `🔥 ${m.nome} quer esquentar a cabine (${n}/${c.membros.size})` });
      // Quem ainda não topou recebe o convite na hora (dentro da cabine abre o painel; fora, aviso).
      for (const id of c.membros.keys()) {
        if (!c.topamEsquentar.has(id)) emitirPara(id, 'casa.cabine.esquentar', { cabineId: c.id, nome: m.nome });
      }
    }
    avisarCabine(c);
    res.json({ ok: true, quente: c.quente });
  });

  // Ações da cabine: como numa casa de swing de verdade, do beijo à transa.
  // Etapa 0 sempre; preliminares só com a cabine esquentada (dois ou mais toparam, e só entre eles);
  // transa quando o tesão da cabine passa de 40.
  const ACOES_CABINE: Record<string, { etapa: 0 | 1 | 2; calor: number; texto: string; efeito?: string; textoTrocado?: string }> = {
    beijo: { etapa: 0, calor: 6, texto: '💋 {eu} puxou {alvo} e deu um beijo molhado, demorado' },
    pescoco: { etapa: 0, calor: 6, texto: '😮‍💨 {eu} mordeu o pescoço de {alvo} e sussurrou uma safadeza no ouvido' },
    mao: { etapa: 0, calor: 7, texto: '🤚 {eu} passou a mão no corpo inteiro de {alvo}, sem pressa' },
    roupa: { etapa: 0, calor: 9, texto: '👙 {eu} tirou a roupa de {alvo} peça por peça' },
    colo: { etapa: 1, calor: 10, texto: '🍑 {eu} sentou gostoso em {alvo} e rebolou devagar' },
    tocar: { etapa: 1, calor: 11, texto: '🤤 {eu} tocou {alvo} bem onde mais gosta, até arrepiar' },
    chupar: { etapa: 1, calor: 13, texto: '👅 {eu} caiu de boca em {alvo} e não parou mais' },
    chupar_buceta: { etapa: 1, calor: 14, texto: '👅 {eu} chupou a buceta de {alvo} devagar, até as pernas tremerem' },
    chupar_pica: { etapa: 1, calor: 14, texto: '🍆 {eu} chupou a pica de {alvo} bem gostoso, olhando nos olhos' },
    cavalgar: { etapa: 2, calor: 15, texto: '🔥 {eu} subiu na pica de {alvo} e cavalgou gostoso', textoTrocado: '🔥 {eu} subiu em {alvo} e cavalgou gostoso' },
    quatro: { etapa: 2, calor: 15, texto: '🍑 {eu} e {alvo} foram de quatro, com força' },
    papai: { etapa: 2, calor: 14, texto: '🛏️ {eu} deitou {alvo} na cama e foram no papai e mamãe, olho no olho' },
    gozar: { etapa: 2, calor: 20, texto: '💦 {eu} gozou gostoso com {alvo}' },
    // 05/12/2026: copiadas do que as pessoas faziam escrevendo nas cabines.
    cabecinha: { etapa: 1, calor: 11, efeito: 'tocar', texto: '😏 {eu} esfregou só a cabecinha em {alvo}, provocando, sem colocar' },
    anal: { etapa: 2, calor: 16, efeito: 'quatro', texto: '🍑 {eu} deu o cuzinho pra {alvo}, devagarinho no começo e depois com vontade', textoTrocado: '🍑 {eu} comeu o cuzinho de {alvo}, devagarinho no começo e depois com vontade' },
    devagar: { etapa: 2, calor: 8, efeito: 'papai', texto: '🐢 {eu} diminuiu o ritmo com {alvo}: devagarinho, sentindo cada pedacinho' },
    forte: { etapa: 2, calor: 12, efeito: 'cavalgar', texto: '⚡ {eu} acelerou com {alvo}: mais forte, mais fundo, sem parar' },
  };
  // Cenas de casa de swing, conforme quem está na cabine (um perfil de casal é o casal todo).
  // quem = categoria de quem age; alvo = categoria do outro; efeito = animação.
  type Cena = { etapa: 0 | 1 | 2; calor: number; quem: Categoria; alvo: Categoria; efeito: string; texto: string };
  const CENAS: Record<string, Cena> = {
    // Casal com casal: as esposas começam, depois os maridos, depois a troca.
    cc_esposas_beijo: { etapa: 0, calor: 8, quem: 'casal', alvo: 'casal', efeito: 'esposas_beijo', texto: '💋 A esposa de {eu} e a esposa de {alvo} começaram a se beijar, devagar, com os maridos olhando' },
    cc_esposas_peitos: { etapa: 1, calor: 11, quem: 'casal', alvo: 'casal', efeito: 'esposas_pegam', texto: '🍒 As esposas de {eu} e {alvo} estão se pegando: mão nos peitos uma da outra, beijo de língua' },
    cc_marido_pega: { etapa: 1, calor: 12, quem: 'casal', alvo: 'casal', efeito: 'marido_pega', texto: '🔥 O marido de {eu} puxou a esposa de {alvo} pela cintura e já está com a mão nela' },
    cc_troca: { etapa: 2, calor: 16, quem: 'casal', alvo: 'casal', efeito: 'troca', texto: '🔄 TROCA! {eu} e {alvo} trocaram de casal: cada esposa nos braços do marido da outra 😈' },
    cc_esposa_da: { etapa: 2, calor: 16, quem: 'casal', alvo: 'casal', efeito: 'esposa_da', texto: '💦 A esposa de {eu} está dando gostoso pro marido de {alvo}, olhando pro próprio marido' },
    cc_lado_a_lado: { etapa: 2, calor: 15, quem: 'casal', alvo: 'casal', efeito: 'lado_a_lado', texto: '🛏️ {eu} e {alvo} transando lado a lado, um olhando o outro' },
    // Casal com solteiro: o marido libera, o single chega, os dois comem a esposa.
    ch_marido_libera: { etapa: 0, calor: 8, quem: 'casal', alvo: 'homem', efeito: 'pescoco', texto: '😈 O marido de {eu} chamou {alvo} pra perto e liberou a esposa pra ele' },
    hc_toca_esposa: { etapa: 0, calor: 8, quem: 'homem', alvo: 'casal', efeito: 'mao', texto: '🤚 {eu} chegou devagar e começou a tocar a esposa de {alvo}, e o marido deixando 😏' },
    ch_esposa_chupa: { etapa: 1, calor: 13, quem: 'casal', alvo: 'homem', efeito: 'chupar_pica', texto: '🍆 A esposa de {eu} colocou o pau de {alvo} pra fora e caiu de boca, olhando pro marido' },
    hc_esposa_chupa: { etapa: 1, calor: 13, quem: 'homem', alvo: 'casal', efeito: 'chupar_pica', texto: '🍆 {eu} colocou pra fora e a esposa de {alvo} caiu de boca, com o marido incentivando' },
    ch_dupla: { etapa: 2, calor: 17, quem: 'casal', alvo: 'homem', efeito: 'gozar', texto: '🔥 O marido de {eu} e {alvo} estão comendo a esposa juntos' },
    hc_come_esposa: { etapa: 2, calor: 16, quem: 'homem', alvo: 'casal', efeito: 'quatro', texto: '💦 {eu} está comendo a esposa de {alvo} enquanto o marido olha e incentiva' },
    ch_esposa_provoca: { etapa: 2, calor: 16, quem: 'casal', alvo: 'homem', efeito: 'cavalgar', texto: '😈 A esposa de {eu} está dando pra {alvo} e provocando o marido: "olha, amor…"' },
    // Casal com solteira: as mulheres se beijam, beijo triplo, oral entre elas, ela com o marido.
    mc_beija_esposa: { etapa: 0, calor: 8, quem: 'mulher', alvo: 'casal', efeito: 'beijo', texto: '💋 {eu} foi direto na esposa de {alvo} e as duas se beijaram' },
    cm_beija_solteira: { etapa: 0, calor: 8, quem: 'casal', alvo: 'mulher', efeito: 'beijo', texto: '💋 A esposa de {eu} puxou {alvo} e as duas se beijaram' },
    mc_beijo_triplo: { etapa: 0, calor: 9, quem: 'mulher', alvo: 'casal', efeito: 'beijo', texto: '💋💋 {eu} puxou o marido também: beijo triplo com {alvo}' },
    cm_beijo_triplo: { etapa: 0, calor: 9, quem: 'casal', alvo: 'mulher', efeito: 'beijo', texto: '💋💋 Beijo triplo: {eu} e {alvo}, os três juntos' },
    mc_chupa_esposa: { etapa: 1, calor: 13, quem: 'mulher', alvo: 'casal', efeito: 'chupar_buceta', texto: '👅 {eu} está chupando a esposa de {alvo}, com o marido assistindo' },
    cm_esposa_chupa: { etapa: 1, calor: 13, quem: 'casal', alvo: 'mulher', efeito: 'chupar_buceta', texto: '👅 A esposa de {eu} está chupando {alvo}' },
    mc_da_pro_marido: { etapa: 2, calor: 16, quem: 'mulher', alvo: 'casal', efeito: 'cavalgar', texto: '🔥 {eu} está dando pro marido de {alvo} e beijando a esposa' },
    cm_marido_come: { etapa: 2, calor: 16, quem: 'casal', alvo: 'mulher', efeito: 'quatro', texto: '🔥 O marido de {eu} está comendo {alvo} enquanto ela beija a esposa' },
    cm_vice_versa: { etapa: 2, calor: 16, quem: 'casal', alvo: 'mulher', efeito: 'chupar_buceta', texto: '🔄 Agora é a esposa de {eu} por cima de {alvo}, e o marido assistindo 😈' },
    // Pedidos do dono (30/11/2026): mais cenas de casal + solteira e casal + solteiro.
    mc_duas_chupam: { etapa: 1, calor: 14, quem: 'mulher', alvo: 'casal', efeito: 'chupar_pica', texto: '🍆 {eu} e a esposa de {alvo} de joelhos, as duas chupando o pau do marido juntas' },
    cm_duas_chupam: { etapa: 1, calor: 14, quem: 'casal', alvo: 'mulher', efeito: 'chupar_pica', texto: '🍆 A esposa de {eu} e {alvo} de joelhos, as duas chupando o pau do marido juntas' },
    mc_marido_reveza: { etapa: 2, calor: 17, quem: 'mulher', alvo: 'casal', efeito: 'quatro', texto: '🔄 O marido de {alvo} mete na esposa, tira e mete em {eu}, revezando as duas' },
    cm_marido_reveza: { etapa: 2, calor: 17, quem: 'casal', alvo: 'mulher', efeito: 'quatro', texto: '🔄 O marido de {eu} mete na esposa, tira e mete em {alvo}, revezando as duas' },
    mc_mete_e_chupa: { etapa: 2, calor: 16, quem: 'mulher', alvo: 'casal', efeito: 'chupar_buceta', texto: '🔥 O marido de {alvo} está metendo na esposa enquanto ela chupa {eu}' },
    cm_mete_e_chupa: { etapa: 2, calor: 16, quem: 'casal', alvo: 'mulher', efeito: 'chupar_buceta', texto: '🔥 O marido de {eu} está metendo na esposa enquanto ela chupa {alvo}' },
    hc_mete_e_chupa: { etapa: 2, calor: 16, quem: 'homem', alvo: 'casal', efeito: 'chupar_pica', texto: '🔥 O marido de {alvo} está metendo na esposa enquanto ela chupa {eu}' },
    ch_mete_e_chupa: { etapa: 2, calor: 16, quem: 'casal', alvo: 'homem', efeito: 'chupar_pica', texto: '🔥 O marido de {eu} está metendo na esposa enquanto ela chupa {alvo}' },
    hc_da_e_chupa: { etapa: 2, calor: 17, quem: 'homem', alvo: 'casal', efeito: 'quatro', texto: '😈 A esposa de {alvo} está dando pra {eu} e chupando o marido ao mesmo tempo' },
    ch_da_e_chupa: { etapa: 2, calor: 17, quem: 'casal', alvo: 'homem', efeito: 'quatro', texto: '😈 A esposa de {eu} está dando pra {alvo} e chupando o marido ao mesmo tempo' },
    hc_olha_amor: { etapa: 2, calor: 16, quem: 'homem', alvo: 'casal', efeito: 'cavalgar', texto: '👀 {eu} está comendo a esposa de {alvo} e ela provoca o marido: "olha, amor…"' },
    hc_esposa_quatro: { etapa: 2, calor: 16, quem: 'homem', alvo: 'casal', efeito: 'quatro', texto: '🍑 A esposa de {alvo} ficou de quatro pra {eu}, com o marido olhando' },
    ch_esposa_quatro: { etapa: 2, calor: 16, quem: 'casal', alvo: 'homem', efeito: 'quatro', texto: '🍑 A esposa de {eu} ficou de quatro pra {alvo}, com o marido olhando' },
  };
  // Ações que dependem do corpo de quem recebe (30/11/2026: "mulher não tem pica").
  // Casal tem os dois; "outros" (trans, CD…) fica liberado.
  const PRECISA_DO_ALVO: Record<string, Categoria[]> = {
    chupar_pica: ['homem', 'casal', 'outros'],
    chupar_buceta: ['mulher', 'casal', 'outros'],
  };
  // Ações que dependem do corpo de quem faz: mulher não "esfrega a cabecinha".
  const PRECISA_DE_QUEM: Record<string, Categoria[]> = {
    cabecinha: ['homem', 'casal', 'outros'],
  };
  app.post('/api/casa/cabine/:id/acao', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const eu = c?.membros.get(userId);
    if (!c || !eu) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const id = String((req.body as any)?.acao || '');
    const cena = Object.prototype.hasOwnProperty.call(CENAS, id) ? CENAS[id] : undefined;
    const acao = cena ?? (Object.prototype.hasOwnProperty.call(ACOES_CABINE, id) ? ACOES_CABINE[id] : undefined);
    if (!acao) { res.status(400).json({ error: 'acao' }); return; }
    const outros = [...c.membros.values()].filter((m) => m.id !== userId);
    const alvo = outros.find((m) => m.idPublico === String((req.body as any)?.alvo || '')) ?? (outros.length === 1 ? outros[0] : undefined);
    if (!alvo) { res.status(400).json({ error: 'alvo', message: 'Escolha com quem.' }); return; }
    if (cena && (cena.quem !== eu.cat || cena.alvo !== alvo.cat)) { res.status(400).json({ error: 'cena', message: 'Essa cena não combina com quem está na cabine.' }); return; }
    if (!cena && PRECISA_DO_ALVO[id] && !PRECISA_DO_ALVO[id].includes(alvo.cat)) { res.status(400).json({ error: 'cena', message: 'Essa ação não combina com essa pessoa.' }); return; }
    if (!cena && PRECISA_DE_QUEM[id] && !PRECISA_DE_QUEM[id].includes(eu.cat)) { res.status(400).json({ error: 'cena', message: 'Essa ação não combina com você.' }); return; }
    // Nível: a Lola libera conforme o clima; e preliminares/transa só valem entre quem topou.
    if (acao.etapa > nivelPeloCalor(c)) { res.status(409).json({ error: 'cedo', message: 'A Lola ainda não liberou esse nível: esquentem a conversa 😈' }); return; }
    if (acao.etapa >= 1 && !c.quente) { res.status(409).json({ error: 'fria', message: 'Para liberar, pelo menos dois aqui dentro tocam em "Liberar" 🔥' }); return; }
    if (acao.etapa >= 1 && !c.topamEsquentar.has(userId)) { res.status(409).json({ error: 'fria', message: 'Toque em "Liberar" para participar 🔥' }); return; }
    if (acao.etapa >= 1 && !c.topamEsquentar.has(alvo.id)) { res.status(409).json({ error: 'nao_topou', message: `${alvo.nome} ainda não topou. Escolha quem já topou 😉` }); return; }
    if (Date.now() - (c.ultimaAcao.get(userId) ?? 0) < 2500) { res.status(429).json({ error: 'devagar' }); return; }
    c.ultimaAcao.set(userId, Date.now());
    msgCabine(c, {
      tipo: 'acao', efeito: cena ? cena.efeito : (ACOES_CABINE[id]?.efeito ?? id),
      autor: { id: eu.idPublico, nome: eu.nome, avatar: eu.avatar, cat: eu.cat },
      texto: fraseDaAcao(acao, eu.cat, alvo.cat).replace('{eu}', eu.nome).replace('{alvo}', alvo.nome),
    });
    aquecer(c, acao.calor);
    if (id === 'gozar' && c.calor >= 100) {
      c.calor = 55;
      msgCabine(c, { tipo: 'lola', texto: '💦 Que cabine! Respira, bebe uma água… e se quiserem, tem segundo round 😏' });
    }
    avisarCabine(c);
    res.json({ ok: true, calor: c.calor });
  });

  app.post('/api/casa/cabine/:id/provocacao', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || !c.membros.has(userId)) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    if (!c.quente || !c.topamEsquentar.has(userId)) { res.status(409).json({ error: 'fria', message: 'Toque em "Liberar" primeiro: com dois topando já abre 🔥' }); return; }
    if (Date.now() - c.ultimaProvocacao < 15_000) { res.status(429).json({ error: 'devagar', message: 'Calma… cumpram essa primeiro 😏' }); return; }
    const quem = c.membros.get(userId)!;
    const escrita = String((req.body as any)?.texto || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    const escolha = String((req.body as any)?.escolha || '');
    if (escrita) {
      if (/https?:\/\/|www\.|wa\.me|t\.me/i.test(escrita)) { res.status(400).json({ error: 'link', message: 'Sem links na cabine.' }); return; }
      const barrada = await bloqueioRapido(userId, quem.nome, escrita, 'cabine');
      if (barrada) { res.status(400).json({ error: 'moderacao', message: barrada }); return; }
      c.ultimaProvocacao = Date.now();
      msgCabine(c, { tipo: 'lola', texto: `😈 Provocação de ${quem.nome}: ${escrita}` });
    } else if (/^[123]-\d+$/.test(escolha)) {
      const [nivel, i] = escolha.split('-').map(Number) as [1 | 2 | 3, number];
      const texto = PROVOCACOES_CABINE[nivel]?.[i];
      if (!texto) { res.status(400).json({ error: 'escolha' }); return; }
      c.ultimaProvocacao = Date.now();
      c.usadas.add(escolha);
      msgCabine(c, { tipo: 'lola', texto: `${'🔥'.repeat(nivel)} ${quem.nome} escolheu: ${texto}` });
    } else {
      provocar(c, (req.body as any)?.dado === true);
    }
    avisarCabine(c);
    res.json({ ok: true });
  });

  // Lista de provocações para escolher (todas as de nível 1 a 3).
  app.get('/api/casa/cabine/:id/provocacoes', deps.requireAuth, (req, res) => {
    const c = cabineDe(req);
    if (!c || !c.membros.has(userDe(req))) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    res.json({ niveis: ([1, 2, 3] as const).map((n) => ({ nivel: n, itens: PROVOCACOES_CABINE[n].map((t, i) => ({ id: `${n}-${i}`, texto: t, usada: c.usadas.has(`${n}-${i}`) })) })) });
  });

  // Quem espia pede para participar: todos de dentro precisam aprovar.
  app.post('/api/casa/cabine/:id/pedir', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const sala = c ? salas.get(c.salaId) : null;
    // Pode pedir de qualquer sala (a lista de cabines fechadas fica na entrada da Casa).
    const p = sala?.presentes.get(userId) ?? [...salas.values()].map((s) => s.presentes.get(userId)).find(Boolean);
    if (!c || !sala || c.membros.has(userId)) { res.status(404).json({ error: 'fora' }); return; }
    if (!p && [...salas.values()].some((s) => s.espiando.has(userId))) { res.status(403).json({ error: 'premium_required', message: 'Assine para entrar nas cabines.' }); return; }
    if (!p) { res.status(409).json({ error: 'entre_na_casa', sala: sala.id, message: 'Entre numa sala da Casa para pedir.' }); return; }
    for (const id of c.membros.keys()) if (await bloqueados(userId, id)) { res.status(404).json({ error: 'fora' }); return; }
    for (const id of c.membros.keys()) if (!(await contatoPermitido(res, userId, id))) return;
    if (c.membros.size >= MAX_NA_CABINE) { res.status(409).json({ error: 'lotada', message: 'A cabine está cheia.' }); return; }
    if (c.semPedidos && !c.aberta) { res.status(409).json({ error: 'sem_pedidos', message: 'Essa cabine não está aceitando pedidos agora 😉' }); return; }
    if (!c.entradas.has(userId) && Date.now() - (c.pedidosEm.get(userId) ?? 0) < 10 * 60_000) {
      res.status(429).json({ error: 'devagar', message: 'Você já pediu pra essa cabine agora há pouco. Dá um tempinho 😉' });
      return;
    }
    if (!c.entradas.has(userId)) {
      c.pedidosEm.set(userId, Date.now());
      c.entradas.set(userId, { tipo: 'pedido', pessoa: membroDe(p), aprovados: new Set(), convidadoAceitou: true, criadoEm: Date.now() });
      // Sem mensagem no chat: o pedido aparece só como foto junto da porta, no topo da cabine.
      for (const id of quemDecide(c)) {
        emitirPara(id, 'casa.cabine.pedido', { cabineId: c.id, nome: p.nome });
        avisarSeFora(id, `🚪 ${p.nome} quer entrar na sua cabine`, 'Toque para voltar e decidir se deixa 😏');
        emitirPara(id, 'casa.cabine.decidir', { cabineId: c.id, tipo: 'pedido', nome: p.nome, alvoNome: p.nome, alvoPublico: membroDe(p).idPublico });
      }
      avisarCabine(c);
    }
    res.json({ ok: true });
  });

  // Quem está dentro liga ou desliga "Não aceitar pedidos" (a cabine some da lista de fechadas).
  app.post('/api/casa/cabine/:id/pedidos', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || !c.membros.has(userId)) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    c.semPedidos = !(req.body as any)?.aceitar;
    if (c.semPedidos) {
      for (const [id, e] of c.entradas) {
        if (e.tipo !== 'pedido') continue;
        c.entradas.delete(id);
        emitirPara(id, 'casa.cabine.recusado', { cabineId: c.id });
      }
    }
    avisarCabine(c);
    res.json({ ok: true, semPedidos: c.semPedidos });
  });

  // Cabines fechadas com conversa rolando, para quem está fora pedir para entrar.
  // Só os tipos de perfil aparecem (nada de nome ou foto de quem está dentro).
  const cabinesFechadasPara = async (userId: string, cat: Categoria | undefined) => {
    const lista: Array<{ id: string; sala: string; salaNome: string; salaEmoji: string; tipos: string[]; desde: string; pedi: boolean; nivel: number; ultimaFala: string; msgs: number }> = [];
    for (const c of cabines.values()) {
      if (c.aberta || c.semPedidos || c.membros.has(userId) || c.membros.size < 2 || c.membros.size >= MAX_NA_CABINE) continue;
      if (Date.now() - c.ultimaFala > CABINE_CONVERSANDO_MS) continue;
      const s = salas.get(c.salaId);
      if (!s || guardada(s) || (s.semHomens && cat === 'homem')) continue;
      let bloqueio = false;
      for (const id of c.membros.keys()) if (await bloqueados(userId, id)) { bloqueio = true; break; }
      if (bloqueio) continue;
      lista.push({
        id: c.id, sala: s.id, salaNome: s.nome, salaEmoji: s.emoji,
        tipos: [...c.membros.values()].map((m) => m.cat), desde: new Date(c.criadaEm).toISOString(), pedi: c.entradas.has(userId),
        nivel: nivelPeloCalor(c), ultimaFala: new Date(c.ultimaFala).toISOString(), msgs: c.totalMsgs,
      });
    }
    // As mais quentes primeiro; no mesmo clima, a que falou por último (30/11/2026).
    return lista.sort((a, b) => b.nivel - a.nivel || b.ultimaFala.localeCompare(a.ultimaFala)).slice(0, 12);
  };

  // Quem está dentro convida alguém da sala: os outros de dentro aprovam e o convidado aceita.
  app.post('/api/casa/cabine/:id/convidar', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const sala = c ? salas.get(c.salaId) : null;
    const m = c?.membros.get(userId);
    const alvo = sala ? acharPublico(sala, String((req.body as any)?.para || '')) : undefined;
    if (!c || !m || !alvo || c.membros.has(alvo.id)) { res.status(404).json({ error: 'fora', message: 'Essa pessoa não está na sala.' }); return; }
    if (!alvo.podeFalar) { res.status(409).json({ error: 'nao_pode', message: 'Essa pessoa está só espiando a Casa.' }); return; }
    if (c.membros.size >= MAX_NA_CABINE) { res.status(409).json({ error: 'lotada', message: 'A cabine está cheia.' }); return; }
    for (const id of c.membros.keys()) if (await bloqueados(alvo.id, id)) { res.status(404).json({ error: 'fora' }); return; }
    for (const id of c.membros.keys()) if (!(await contatoPermitido(res, id, alvo.id))) return;
    if (!abordagemPermitida(res, userId, alvo.id)) return;
    const existente = c.entradas.get(alvo.id);
    const e: Entrada = existente ?? { tipo: 'convite', pessoa: membroDe(alvo), aprovados: new Set(), convidadoAceitou: false, criadoEm: Date.now() };
    if (quemDecide(c).includes(userId)) e.aprovados.add(userId);
    await registrarIniciativa(userId, alvo.id);
    c.entradas.set(alvo.id, e);
    const decidem = quemDecide(c);
    msgCabine(c, { tipo: 'sistema', texto: `${m.nome} quer convidar ${alvo.nome} (${decidem.filter((id) => e.aprovados.has(id)).length}/${decidem.length} aprovaram)` });
    for (const id of decidem) {
      if (!e.aprovados.has(id)) emitirPara(id, 'casa.cabine.decidir', { cabineId: c.id, tipo: 'convite', nome: m.nome, alvoNome: alvo.nome, alvoPublico: e.pessoa.idPublico });
    }
    if (todosQueDecidemAprovaram(c, e) && !e.convidadoAceitou) {
      emitirPara(alvo.id, 'casa.cabine.convite', { cabineId: c.id, membros: [...c.membros.values()].map((x) => x.nome) });
      avisarSeFora(alvo.id, '🚪 Te chamaram pra uma cabine na Casa!', `${[...c.membros.values()].map((x) => x.nome).join(', ')} querem você lá dentro 😈`);
    }
    tentarEntrar(c, alvo.id);
    avisarCabine(c);
    res.json({ ok: true });
  });

  // Quem está dentro aprova (ou recusa) uma entrada.
  app.post('/api/casa/cabine/:id/entrada/:pessoa', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || !c.membros.has(userId)) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    if (!quemDecide(c).includes(userId)) { res.status(403).json({ error: 'so_quem_abriu', message: 'Quem decide a entrada são os dois que abriram a cabine.' }); return; }
    const alvoId = [...c.entradas.entries()].find(([, e]) => e.pessoa.idPublico === String(req.params.pessoa))?.[0];
    const e = alvoId ? c.entradas.get(alvoId) : undefined;
    if (!alvoId || !e) { res.status(410).json({ error: 'expirou' }); return; }
    if (!(req.body as any)?.aprovar) {
      c.entradas.delete(alvoId);
      emitirPara(alvoId, 'casa.cabine.recusado', { cabineId: c.id });
      msgCabine(c, { tipo: 'sistema', texto: `A entrada de ${e.pessoa.nome} não foi aprovada` });
      avisarCabine(c);
      res.json({ ok: true });
      return;
    }
    e.aprovados.add(userId);
    await registrarIniciativa(userId, alvoId);
    if (e.tipo === 'convite' && todosQueDecidemAprovaram(c, e) && !e.convidadoAceitou) {
      emitirPara(alvoId, 'casa.cabine.convite', { cabineId: c.id, membros: [...c.membros.values()].map((x) => x.nome) });
    }
    tentarEntrar(c, alvoId);
    avisarCabine(c);
    res.json({ ok: true });
  });

  // Convidado responde ao convite de entrar na cabine.
  app.post('/api/casa/cabine/:id/convite/responder', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    const e = c?.entradas.get(userId);
    if (!c || !e) { res.status(410).json({ error: 'expirou', message: 'Esse convite expirou.' }); return; }
    if (!(req.body as any)?.aceitar) {
      c.entradas.delete(userId);
      msgCabine(c, { tipo: 'sistema', texto: `${e.pessoa.nome} não pôde entrar agora` });
      avisarCabine(c);
      res.json({ ok: true });
      return;
    }
    e.convidadoAceitou = true;
    for (const id of c.membros.keys()) await registrarIniciativa(userId, id);
    tentarEntrar(c, userId);
    avisarCabine(c);
    res.json({ ok: true, cabine: c.membros.has(userId) ? cabinePublica(c, userId) : null });
  });

  app.post('/api/casa/cabine/:id/sair', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c) { res.json({ ok: true }); return; }
    if (c.espectadores.delete(userId)) { avisarCabine(c); res.json({ ok: true }); return; }
    // Parou de espiar, mas já tinha virado membro (foi aprovado): continua dentro.
    if ((req.body as any)?.soEspiar) { res.json({ ok: true }); return; }
    const m = c.membros.get(userId);
    if (!m) { res.json({ ok: true }); return; }
    tirarDaCabine(c, userId, `${m.nome} saiu da cabine`);
    res.json({ ok: true });
  });

  // Continuar no chat depois que a Casa fechar (cabine a dois).
  app.post('/api/casa/cabine/:id/conversa', deps.requireAuth, async (req, res) => {
    const c = cabineDe(req);
    const userId = userDe(req);
    if (!c || !c.membros.has(userId)) { res.status(403).json({ error: 'so_quem_esta_dentro' }); return; }
    const outros = [...c.membros.keys()].filter((id) => id !== userId);
    if (outros.length !== 1) { res.status(409).json({ error: 'grupo', message: 'Para continuar no chat, a cabine precisa ser a dois.' }); return; }
    const conversa = await abrirCabine(userId, outros[0]);
    if (!conversa) { res.status(409).json({ error: 'indisponivel' }); return; }
    res.json({ ok: true, conversationId: conversa });
  });
}
