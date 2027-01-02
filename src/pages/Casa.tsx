import { useDigitando } from '@/utils/useDigitando';
import { registrarUsoCasa } from '@/utils/usoDaCasa';
import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FundoAteABorda from '@/components/FundoAteABorda';
import { acertarTelaNoIos } from '@/utils/viewportDoIos';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Camera, Crown, Send, Users, X } from 'lucide-react';
import apiClient, { EVENTO_CASA_ASSINAR } from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useSocket } from '@/contexts/SocketContext';
import { useAuth } from '@/contexts/AuthContext';
import { aHora, horaEmLisboa, horarioDaCasaEmLisboa } from '@/utils/horarioDaCasa';
import { ehPortugal } from '@/components/BandeiraPortugal';
import { enablePushNotifications } from '@/utils/pushNotifications';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { consumirBoasVindasDaCasa } from '@/utils/destinoPosCadastro';
import { cn } from '@/lib/utils';
import BrandLogo from '@/components/BrandLogo';
import { ToastAction } from '@/components/ui/toast';
import RadioDaCasa from '@/components/RadioDaCasa';
import RankingDaCasa from '@/components/RankingDaCasa';
import DestaqueDaCasa from '@/components/DestaqueDaCasa';
import AvisoDeAoVivo from '@/components/AvisoDeAoVivo';
import ExibicaoDaSala, { type Exibicao } from '@/components/ExibicaoDaSala';
import { temCameraAoVivo } from '@/components/AoVivoDaCabine';
import CabineDaCasa from '@/components/CabineDaCasa';
import { avisoDeMencao, contaComoNovaNaCabine, enviarComNovaTentativa } from '@/utils/salaDaCasa';
import EfeitoDaCasa, { temEfeito, useFilaDeEfeitos } from '@/components/EfeitoDaCasa';
import { profileService } from '@/services/api';
import PerfilNaCasa from '@/components/PerfilNaCasa';
import CasaisNaCasa from '@/components/CasaisNaCasa';
import TempoEspiando from '@/components/TempoEspiando';
import ProtecaoDaCasa from '@/components/ProtecaoDaCasa';
import { tocarSomDaCasa } from '@/utils/somDaCasa';
import MapaDaCasa, { type CabineDoMapa } from '@/components/MapaDaCasa';
import TokenBadge from '@/components/TokenBadge';
import ComprarTokens from '@/components/ComprarTokens';
import FeedbackDaCasa from '@/components/FeedbackDaCasa';
import ConviteDeAmigosDaCasa, { CHAVE_CONVITE_NUNCA } from '@/components/ConviteDeAmigosDaCasa';
import { ArrastaParaResponder, BotoesDeNovas, Citacao, LinhaNaoLidas, SugestoesDeMencao, TextoComMencoes } from '@/components/ChatDaCasaUi';
import { useRolagemDoChat } from '@/hooks/useRolagemDoChat';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import CenaDaSala, { type FotoDeFundo } from '@/components/CenaDaSala';
import SaibaMais from '@/components/SaibaMais';
import TemaDaProxima from '@/components/TemaDaProxima';
import CabinesFechadas, { CabinesAbertas, type CabineFechada } from '@/components/CabinesFechadas';
import { BarraDasSalas, ResumoDasCabines, contarCabines } from '@/components/NavegacaoDaCasa';
import { useTeclado } from '@/hooks/useTeclado';
const SalaoPorDentro = lazy(() => import('@/components/SalaoPorDentro'));
const FundoDaSala3D = lazy(() => import('@/components/SalaoPorDentro').then((m) => ({ default: m.FundoDaSala3D })));
const CHAVE_FUNDO_3D = 'nosigilo:casa-fundo3d';
const CHAVE_OFERTA_AVISOS = 'nosigilo:casa-oferta-avisos';

/**
 * A Casa — boate virtual de sexta (22h–1h) e sábado (22h–2h) (backend: casa.ts).
 * Lobby com as salas; dentro da sala: chat ao vivo, quem está lá, brincadeiras
 * da Lola (anfitriã IA) e convite para a cabine (conversa a dois com aceite).
 */

type Categoria = 'homem' | 'mulher' | 'casal' | 'outros';
type SalaResumo = {
  id: string; nome: string; emoji: string; descricao: string; nivel: 'quente' | 'muito_quente';
  total: number; espiando: number; contagem: Record<Categoria, number>;
  bloqueadaParaMim: boolean; lotadaParaMim: boolean; posicaoNaFila: number | null;
  /** Quantos estão se exibindo ao vivo na sala agora. */
  aoVivo?: number;
  trancada?: boolean; faltamParaAbrir?: number;
  pessoas?: Categoria[]; cabines?: CabineDoMapa[];
  fundo?: FotoDeFundo | null;
};
type TemaDaNoite = { id: string; nome: string; descricao: string; dress: string | null };
type Info = {
  aberta: boolean; noitePortugal?: boolean; tema: TemaDaNoite | null; proximoTema?: TemaDaNoite | null; horario: string;
  souAdmin: boolean; podeFalar: boolean; teste?: boolean; abertaAte: string | null; salas: SalaResumo[];
  reservado: boolean; reservas: number; proximaAbertura: string | null;
  pessoasAgora?: number;
  proximoEncontro?: { inicio: string; tema: TemaDaNoite; reservas: number; reservado: boolean; lembrete: boolean } | null;
  cabinesFechadas?: CabineFechada[];
};
type DrinkRecebido = { de: { id: string; nome: string; avatar: string | null; cat: Categoria }; drink: string; tokens: number; mensagem?: string };
type Pessoa = { id: string; nome: string; avatar: string | null; cat: Categoria; querBrincar: boolean; rei?: boolean; pulseira?: Pulseira | null; cidade?: string | null; ausente?: boolean; pausada?: boolean; combina?: string };
type Msg = { id: string; tipo: 'pessoa' | 'lola' | 'sistema' | 'midia' | 'anfitriao' | 'promotor'; autor?: { id: string; nome: string; avatar: string | null; cat: Categoria; cidade?: string | null }; texto: string; criadoEm: string; midia?: { tipo: 'foto' | 'video'; preco?: number; livre?: boolean }; resposta?: { id: string; nome: string; trecho: string }; reacoes?: Record<string, string[]>; jogoId?: string; efeito?: string; efeitoDe?: string; efeitoPara?: string; efeitoTextoPara?: string; legenda?: string; opcoes?: string[]; sugerir?: { id: string; nome: string }; /** Recado da Lola que só eu (e quem ela citou) recebemos. */ reservada?: boolean };
const SEM_EXIBICOES: Exibicao[] = [];
const REACOES = ['🔥', '😈', '💦', '🍑', '🍆', '😍', '👀', '💋'];
type Jogo = {
  id: string; tipo: 'enquete' | 'eu_nunca' | 'quiz' | 'vd' | 'match' | 'foto' | 'duelo' | 'relampago' | 'palco'; fimEm: string;
  /** Esposa no Palco. */
  possoSubir?: boolean; escolher?: boolean;
  fase?: 'fotos' | 'votacao' | 'convite' | 'show'; semFoto?: boolean; jaEnviei?: boolean; vencedorNome?: string | null; cumpriram?: number; quem?: 'todos' | 'casal';
  texto?: string; opcoes?: string[]; meuVoto?: number | string | null; votos?: number[] | null; total?: number;
  alvoNome?: string; souAlvo?: boolean;
  aNome?: string; bNome?: string; souParte?: boolean; jaRespondi?: boolean;
};
type Estado = {
  sala: { id: string; nome: string; emoji: string; descricao: string; nivel: string; fundo?: FotoDeFundo | null };
  mensagens: Msg[]; presentes: Pessoa[]; espiando: number; jogo: Jogo | null;
  eu: { podeFalar: boolean; querBrincar: boolean; espiando: boolean; espiarRestaMs?: number | null; pulseira: Pulseira | null; idPublico: string | null; revelado: boolean; primeiraNoite?: boolean; podePausar?: boolean; pausaAte?: number | null; vontades?: string[]; opcoesVontades?: { id: string; emoji: string; rotulo: string }[] };
  sala_anonima?: boolean;
  /** Quem está se exibindo ao vivo na sala, e se eu posso me exibir. */
  exibicoes?: Exibicao[]; podeExibir?: boolean;
  midiasVistas: string[];
};
type Convite = { id: string; de: { id: string; nome: string; avatar: string | null; cat: Categoria }; sala: string };

type Pulseira = 'verde' | 'amarela' | 'roxa' | 'vermelha';
// Pulseiras da noite, como nas casas de swing de verdade.
const PULSEIRAS: { cor: Pulseira; emoji: string; titulo: string; descricao: string; classe: string }[] = [
  { cor: 'verde', emoji: '🟢', titulo: 'Aberto(a) a tudo', descricao: 'Troca, ménage, o que rolar com química', classe: 'bg-emerald-500' },
  { cor: 'amarela', emoji: '🟡', titulo: 'Só soft', descricao: 'Beijos, carícias e provocação', classe: 'bg-amber-400' },
  { cor: 'roxa', emoji: '🟣', titulo: 'Single é bem-vindo', descricao: 'Casal ou mulher aberta a um single', classe: 'bg-violet-500' },
  { cor: 'vermelha', emoji: '🔴', titulo: 'Só olhando hoje', descricao: 'Voyeur: curtir o clima sem participar', classe: 'bg-rose-600' },
];
const corDaPulseira = (c?: Pulseira | null) => PULSEIRAS.find((x) => x.cor === c);
const DRINKS = [
  { id: 'cerveja', emoji: '🍺', nome: 'Cerveja', tokens: 3 },
  { id: 'caipirinha', emoji: '🍹', nome: 'Caipirinha', tokens: 5 },
  { id: 'gin', emoji: '🍸', nome: 'Gin tônica', tokens: 8 },
  { id: 'champanhe', emoji: '🍾', nome: 'Champanhe', tokens: 15 },
];

// Cada sala fica mais quente que a anterior: do roxo do salão ao vermelho-sangue do glory hole.
const TEMA_DA_SALA: Record<string, { card: string; botao: string; foco1: string; foco2: string; fundo: string; chamas: string; selo: string }> = {
  salao: { card: 'bg-gradient-to-br from-fuchsia-950/70 to-purple-950/60 ring-fuchsia-500/30', botao: 'bg-gradient-to-r from-fuchsia-600 to-purple-600', foco1: 'bg-fuchsia-600/25', foco2: 'bg-purple-600/20', fundo: 'bg-zinc-950', chamas: '🔥', selo: 'AQUECENDO' },
  casais: { card: 'bg-gradient-to-br from-rose-950/80 to-pink-950/60 ring-rose-500/40', botao: 'bg-gradient-to-r from-rose-600 to-pink-600', foco1: 'bg-rose-600/30', foco2: 'bg-pink-600/25', fundo: 'bg-zinc-950', chamas: '🔥🔥', selo: 'QUENTE' },
  quarto: { card: 'bg-gradient-to-br from-red-950/90 to-rose-950/80 ring-red-600/50', botao: 'bg-gradient-to-r from-red-700 to-rose-700', foco1: 'bg-red-700/35', foco2: 'bg-rose-900/40', fundo: 'bg-black', chamas: '🔥🔥🔥', selo: 'MUITO QUENTE' },
  cuckold: { card: 'bg-gradient-to-br from-amber-950/80 to-red-950/90 ring-amber-500/50 shadow-[0_0_24px_rgba(245,158,11,0.25)]', botao: 'bg-gradient-to-r from-amber-600 to-red-700', foco1: 'bg-amber-600/30', foco2: 'bg-red-800/40', fundo: 'bg-black', chamas: '🔥🔥🔥', selo: 'HOMENS LIBERADOS' },
  glory: { card: 'bg-gradient-to-br from-black to-red-950 ring-red-500/70 shadow-[0_0_30px_rgba(220,38,38,0.35)]', botao: 'bg-gradient-to-r from-red-800 to-black ring-1 ring-red-500', foco1: 'bg-red-600/40', foco2: 'bg-red-900/50', fundo: 'bg-black', chamas: '🔥🔥🔥🔥', selo: 'PROIBIDÃO' },
};
/** Uma frase por sala na entrada; a descrição inteira (com a regra de quem entra) abre no "Saiba mais". */
const RESUMO_DA_SALA: Record<string, string> = {
  salao: 'Para conhecer e provocar.',
  casais: 'Só casais e mulheres.',
  quarto: 'Para brincar de verdade.',
  cuckold: 'Casais exibem a esposa. Solteiros entram sem fila.',
  glory: 'Todo mundo se pega. Lotou? Entra na fila e a gente te chama.',
};
const temaDaSala = (id: string) => TEMA_DA_SALA[id] ?? TEMA_DA_SALA.salao;


const TITULO_JOGO: Record<Jogo['tipo'], string> = {
  enquete: '📊 Enquete', eu_nunca: '🍷 Eu nunca', quiz: '🎓 Quiz liberal', vd: '🎲 Verdade ou desafio', match: '💘 Match às cegas',
  foto: '📸 Desafio da foto', duelo: '🔥 Duelo', relampago: '⚡ Desafio relâmpago', palco: '🎭 Esposa no Palco',
};
// Respostas de um toque para quem ainda não falou nada (a timidez trava a 1ª mensagem).
const QUEBRA_GELO = ['Boa noite 🔥', 'Primeira vez aqui 😳', 'Casal de onde? 👀', 'Quem tá on? 😈'];
// Segunda leva (27/11/2026): depois da 1ª mensagem muita gente travava (62 pessoas só
// mandaram 1 mensagem em 20–21/11). Até a 3ª fala, mais 4 frases de um toque.
const segundaLeva = (cidade: string | null) => [
  cidade ? `Sou de ${cidade}, alguém perto? 📍` : 'Alguém aqui perto de mim? 📍',
  'Quero brincar hoje 🔥',
  'Alguém topa uma cabine? 🚪',
  'Como funciona aqui? 😅',
];
// Primeira noite na Casa (22/11/2026): a Lola explica como começar e dá 3 frases prontas.
const CHAVE_DICA_PRIMEIRA = 'nosigilo:casa-dica-primeira-v1';
const FRASES_DA_PRIMEIRA: Record<Categoria, string[]> = {
  casal: ['Boa noite, gente! Casal novo por aqui 😊', 'Primeira vez da gente na Casa, sejam gentis 😅', 'Oi! Quem mais é casal por aqui? 👀'],
  mulher: ['Oi, gente! Primeira vez aqui 😊', 'Cheguei! Me contem como funciona 😅', 'Boa noite! Quem tá on? 🔥'],
  homem: ['Boa noite, pessoal! Primeira vez aqui 😊', 'Cheguei agora, como tá a noite? 🔥', 'Boa noite! Vim conhecer, com respeito 🤝'],
  outros: ['Oi, gente! Primeira vez aqui 😊', 'Cheguei! Me contem como funciona 😅', 'Boa noite! Quem tá on? 🔥'],
};
// Tour v2 (27/11/2026): os chats de 20 e 21/11 mostraram as dúvidas reais ("quem
// convida?", "o que é cabine?", "erramos a pulseira"). Cada passo responde uma delas.
const CHAVE_TOUR = 'nosigilo:casa-tour-v2';
const TOUR = [
  { emoji: '👆', titulo: 'Toque na foto de alguém', texto: 'Mande um olhar 👀, pague um drink 🍸 ou chame pra cabine 🚪.' },
  { emoji: '👀', titulo: 'Espie as cabines', texto: 'De porta aberta, você olha e pede para entrar. Na sua, você escolhe quem entra.' },
];

const ROTULO_CAT: Record<Categoria, string> = { casal: 'Casal', mulher: 'Mulher', homem: 'Homem', outros: 'Perfil' };
const COR_CAT: Record<Categoria, string> = {
  casal: 'ring-fuchsia-500', mulher: 'ring-rose-500', homem: 'ring-sky-500', outros: 'ring-amber-500',
};

const erroDe = (e: unknown, padrao: string) => (e as any)?.response?.data?.message || padrao;

function Avatar({ p, tamanho = 'h-10 w-10', comStory = false }: { p: { nome: string; avatar: string | null; cat: Categoria }; tamanho?: string; comStory?: boolean }) {
  // Mulher em destaque: moldura dourada brilhando e um 💋 no canto (é quem mais atrai a sala).
  const destaque = p.cat === 'mulher';
  return (
    <div className={cn('relative shrink-0', tamanho)}>
      {/* Story que eu ainda não vi: anel colorido em volta, como na barra de stories. */}
      {comStory && <span data-story-novo className="absolute -inset-1 rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-500" />}
      <div className={cn('relative h-full w-full overflow-hidden rounded-full',
        comStory ? 'ring-2 ring-zinc-950' : 'ring-2 ring-offset-2 ring-offset-background',
        !comStory && (destaque ? 'ring-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.75)]' : COR_CAT[p.cat]))}>
        {p.avatar
          ? <img src={resolveServerUrl(p.avatar)} alt={p.nome} className="h-full w-full object-cover" />
          : <div className="flex h-full w-full items-center justify-center bg-secondary text-xs font-bold">{p.nome.charAt(0)}</div>}
      </div>
      {destaque && <span className="absolute -right-1 -top-1 text-[0.7em] leading-none drop-shadow">💋</span>}
    </div>
  );
}

// Som do aviso (respeita o ✨🔇 da Casa) + vibração.
function tocarAviso(forte: boolean, som: string) {
  void tocarSomDaCasa(som);
  try { navigator.vibrate?.(forte ? [120, 60, 120, 60, 200] : 80); } catch { /* sem vibração */ }
}

const chavePulseira = () => `nosigilo:casa-pulseira:${new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10)}`;

function useSegundosAte(iso?: string) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, Math.round((Date.parse(iso) - agora) / 1000)) : 0;
}

function CartaoDoJogo({ jogo, podeFalar, onJogar: aoJogar, onCamera: aoAbrirCamera, onPrecisaAssinar, comFechar }: { jogo: Jogo; podeFalar: boolean; onJogar: (valor: unknown) => void; onCamera: () => void; onPrecisaAssinar: () => void; /** Deixa espaço no canto para o ✕ não cobrir o contador. */ comFechar?: boolean }) {
  const segundos = useSegundosAte(jogo.fimEm);
  const titulo = TITULO_JOGO[jogo.tipo];
  // Sem assinatura o botão não fica morto: tocar abre a oferta (26/12/2026).
  const onJogar = (valor: unknown) => (podeFalar ? aoJogar(valor) : onPrecisaAssinar());
  const onCamera = () => (podeFalar ? aoAbrirCamera() : onPrecisaAssinar());
  const camera = (rotulo: string) => (
    <Button size="sm" className="w-full bg-rose-600 hover:bg-rose-500" onClick={onCamera}>
      <Camera className="mr-1.5 h-4 w-4" />{rotulo}
    </Button>
  );
  return (
    <div className="mx-3 my-2 rounded-2xl border border-fuchsia-500/40 bg-gradient-to-br from-fuchsia-950/80 to-rose-950/80 p-3 text-white shadow-lg">
      <div className={cn('mb-1 flex items-center justify-between text-xs font-semibold text-fuchsia-200', comFechar && 'pr-8')}>
        <span>{titulo}</span>
        <span className="tabular-nums">{segundos}s</span>
      </div>
      {jogo.texto && <p className="mb-2 text-sm font-medium leading-snug">{jogo.texto}</p>}

      {(jogo.tipo === 'enquete' || jogo.tipo === 'eu_nunca' || jogo.tipo === 'quiz' || (jogo.tipo === 'palco' && !jogo.souAlvo)) && jogo.opcoes && (
        <div className="grid gap-1.5">
          {jogo.opcoes.map((o, i) => {
            const votos = jogo.votos?.[i] ?? 0;
            const pct = jogo.total ? Math.round((votos / jogo.total) * 100) : 0;
            // Enquete e "eu nunca": o resultado parcial aparece para todos, ao vivo.
            const mostrar = jogo.tipo !== 'quiz' && (jogo.total ?? 0) > 0;
            const escolhido = jogo.meuVoto === i;
            return (
              <button
                key={i}
                type="button"
                disabled={jogo.tipo === 'quiz' && jogo.meuVoto != null}
                onClick={() => onJogar(i)}
                className={cn(
                  'relative overflow-hidden rounded-xl border px-3 py-2 text-left text-sm transition active:scale-[0.98] disabled:opacity-70',
                  escolhido ? 'border-white bg-white/20' : 'border-white/20 bg-white/5 hover:bg-white/10',
                )}
              >
                {mostrar && <span className="absolute inset-y-0 left-0 bg-fuchsia-500/30" style={{ width: `${pct}%` }} />}
                <span className="relative flex justify-between gap-2">
                  <span>{o}</span>
                  {mostrar && <span className="tabular-nums text-white/80">{pct}%</span>}
                </span>
              </button>
            );
          })}
          {jogo.tipo === 'quiz' && jogo.meuVoto != null && <p className="text-xs text-white/70">Resposta enviada! Aguarde o resultado…</p>}
        </div>
      )}

      {jogo.tipo === 'palco' && jogo.fase === 'convite' && (jogo.possoSubir ? (
        <div className="space-y-2">
          {jogo.souAlvo && <p className="text-xs text-amber-200">Vocês são os primeiros da fila: o palco é de vocês se quiserem 👑</p>}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button size="sm" className="bg-rose-600 hover:bg-rose-500" onClick={() => onJogar('subir')}>Subir no palco 🔥</Button>
            {jogo.souAlvo && <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => onJogar('passo')}>Agora não</Button>}
          </div>
          <p className="text-[11px] text-white/60">A sala vota no que ela faz. Dá pra passar a qualquer momento.</p>
        </div>
      ) : (
        <p className="text-sm text-white/80">Esperando uma esposa subir… 👀</p>
      ))}
      {jogo.tipo === 'palco' && jogo.fase !== 'convite' && (jogo.souAlvo ? (
        <div className="space-y-2">
          {jogo.fase === 'votacao'
            ? <p className="text-sm text-white/80">A sala está escolhendo 👀 ({jogo.total ?? 0} {jogo.total === 1 ? 'voto' : 'votos'}): {jogo.opcoes?.join(' · ')}</p>
            : jogo.escolher
              ? <p className="text-sm text-white/80">Toquem na foto do solteiro que ela quer e em <b>Chamar pra cabine</b> 🚪</p>
              : camera('Abrir câmera e fazer o show')}
          <Button size="sm" variant="outline" className="w-full border-white/30 bg-transparent text-white" onClick={() => onJogar('passo')}>Passo</Button>
        </div>
      ) : jogo.fase === 'show' && (
        <p className="text-sm text-white/80">É a vez da esposa de <b>{jogo.alvoNome}</b>… a sala espera 🔥</p>
      ))}

      {jogo.tipo === 'vd' && (jogo.souAlvo ? (
        <div className="grid grid-cols-3 gap-2">
          <Button size="sm" className="bg-sky-600 hover:bg-sky-500" onClick={() => onJogar('verdade')}>Verdade</Button>
          <Button size="sm" className="bg-rose-600 hover:bg-rose-500" onClick={() => onJogar('desafio')}>Desafio</Button>
          <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => onJogar('passo')}>Passo</Button>
        </div>
      ) : (
        <p className="text-sm text-white/80">A vez é de <b>{jogo.alvoNome}</b>… verdade, desafio ou passa? 😈</p>
      ))}

      {jogo.tipo === 'foto' && (jogo.souAlvo ? (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          {camera('Abrir câmera e cumprir')}
          <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => onJogar('passo')}>Passo</Button>
        </div>
      ) : (
        <p className="text-sm text-white/80">Esperando <b>{jogo.alvoNome}</b> cumprir… a sala torce 🔥</p>
      ))}

      {jogo.tipo === 'duelo' && (jogo.fase === 'fotos' ? (
        jogo.souParte && !jogo.jaEnviei ? camera('Mandar minha foto do duelo') : (
          <p className="text-sm text-white/80"><b>{jogo.aNome}</b> x <b>{jogo.bNome}</b>: esperando as fotos chegarem…</p>
        )
      ) : jogo.souParte ? (
        <p className="text-sm text-white/80">A sala está votando em você 👀 ({jogo.total ?? 0} votos)</p>
      ) : (
        <div>
          <p className="mb-2 text-xs text-white/70">{jogo.semFoto ? 'Toque em quem você prefere (vale 2 pontos):' : 'Abra as duas fotos no chat (1 vez cada) e vote:'}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['a', 'b'] as const).map((lado) => (
              <Button
                key={lado}
                size="sm"
                onClick={() => onJogar(lado)}
                className={cn(jogo.meuVoto === lado ? 'bg-white text-rose-700 hover:bg-white' : 'bg-rose-600 hover:bg-rose-500')}
              >
                {lado === 'a' ? jogo.aNome : jogo.bNome}
              </Button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-white/60">{jogo.total ?? 0} voto(s)</p>
        </div>
      ))}

      {jogo.tipo === 'relampago' && (
        <div className="space-y-1.5">
          {jogo.vencedorNome && <p className="text-xs text-amber-200">⚡ {jogo.vencedorNome} levou os tokens · {jogo.cumpriram} cumpriram</p>}
          {jogo.jaEnviei ? <p className="text-sm text-white/80">Você cumpriu! 🔥</p> : camera(jogo.quem === 'casal' ? 'Cumprir agora (só casais)' : 'Cumprir agora')}
        </div>
      )}

      {jogo.tipo === 'match' && (jogo.souParte && !jogo.jaRespondi ? (
        <div>
          <p className="mb-2 text-sm">{jogo.aNome} e {jogo.bNome}: topam ir pra cabine?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" className="bg-rose-600 hover:bg-rose-500" onClick={() => onJogar('sim')}>Topo 🔥</Button>
            <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => onJogar('nao')}>Agora não</Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-white/80">{jogo.aNome} e {jogo.bNome} estão decidindo se vão pra cabine 👀</p>
      ))}
    </div>
  );
}

function ContagemRegressiva({ alvo }: { alvo: string | null }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!alvo) return <p className="text-sm text-white/70">Sexta e sábado às 22h.</p>;
  const seg = Math.max(0, Math.floor((Date.parse(alvo) - agora) / 1000));
  const partes: [string, number][] = [['dias', Math.floor(seg / 86400)], ['h', Math.floor((seg % 86400) / 3600)], ['min', Math.floor((seg % 3600) / 60)], ['seg', seg % 60]];
  return (
    <>
      <p className="text-sm text-white/70">A próxima noite começa em</p>
      <div className="mt-2 flex justify-center gap-3 font-black tabular-nums">
        {partes.map(([r, v]) => (
          <div key={r} className="w-16 rounded-xl bg-black/40 py-2">
            <p className="text-2xl">{String(v).padStart(2, '0')}</p>
            <p className="text-[10px] font-normal text-white/60">{r}</p>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Casa() {
  useDocumentTitle('A Casa');
  const navigate = useNavigate();
  const { toast, dismiss } = useToast();
  const { on, off } = useSocket();
  const [info, setInfo] = useState<Info | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [entrando, setEntrando] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [pessoaAberta, setPessoaAberta] = useState<Pessoa | null>(null);
  const [perfilAberto, setPerfilAberto] = useState<string | null>(null);
  const [respondendo, setRespondendo] = useState<Msg | null>(null);
  const [motivoCruzado, setMotivoCruzado] = useState<'olhar' | 'brinde'>('olhar');
  // Quem só espia: depois de 90 s vê o convite para assinar (uma vez por noite).
  const [convitePremium, setConvitePremium] = useState(false);
  // Efeito animado da sala (drink, brinde).
  // Fila de animações (27/11/2026): quem deu e quem recebeu veem grande; o resto da sala, pequeno.
  const filaDeEfeitos = useFilaDeEfeitos();
  const adicionarEfeito = filaDeEfeitos.adicionar;
  const [reagindoEm, setReagindoEm] = useState<string | null>(null);
  const [convite, setConvite] = useState<Convite | null>(null);
  const [enviandoMidia, setEnviandoMidia] = useState<number | null>(null);
  const [tipoEnviando, setTipoEnviando] = useState<'foto' | 'video'>('foto');
  const [escolhendoMidia, setEscolhendoMidia] = useState(false);
  // Envio da sala: visualização única (padrão) ou para todos verem.
  const [midiaUnica, setMidiaUnica] = useState(true);
  const midiaUnicaRef = useRef(true);
  midiaUnicaRef.current = midiaUnica;
  // Mídias "para todos": endereço carregado para mostrar a miniatura na conversa.
  const [urlsLivres, setUrlsLivres] = useState<Record<string, { url: string; mime: string | null }>>({});
  const galeriaRef = useRef<HTMLInputElement | null>(null);
  const [vendo, setVendo] = useState<{ url: string; mime: string | null; msg?: Msg } | null>(null);
  const [comentarioMidia, setComentarioMidia] = useState('');
  const [params, setParams] = useSearchParams();
  const [boasVindasCasa, setBoasVindasCasa] = useState(consumirBoasVindasDaCasa);
  const { user } = useAuth();
  // Perfil de Portugal (UF PT): tem a noite de Portugal, às 22h de Lisboa.
  const perfilDePortugal = ehPortugal(user?.state);
  const noiteDoBrasilAberta = !!info?.aberta && !info?.noitePortugal;
  const cameraRef = useRef<HTMLInputElement>(null);
  const [revelarAte, setRevelarAte] = useState<number>(0);
  const [escolhendoPulseira, setEscolhendoPulseira] = useState(false);
  const [pulseiraDispensada, setPulseiraDispensada] = useState(false);
  // "O que te dá tesão hoje?" (22/12/2026): null = fechado; lista = o que está marcado.
  const [marcandoVontades, setMarcandoVontades] = useState<string[] | null>(null);
  const [mostrandoBar, setMostrandoBar] = useState(false);
  const [recadoDrink, setRecadoDrink] = useState('');
  const [drinkRecebido, setDrinkRecebido] = useState<DrinkRecebido | null>(null);
  const [rankingAberto, setRankingAberto] = useState(false);
  // Central de avisos da Casa (olhadas, drinks, convites, desafios…): sino no topo da sala.
  type NotifCasa = { id: string; emoji: string; texto: string; em: number; acao?: () => void; rotuloAcao?: string; de?: { id: string; nome: string } };
  const [notifs, setNotifs] = useState<NotifCasa[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const [avisosAbertos, setAvisosAbertos] = useState(false);
  // Comprar tokens sem sair da Casa (abre sozinho quando o saldo não dá).
  const [comprarAberto, setComprarAberto] = useState(false);
  const [feedbackAberto, setFeedbackAberto] = useState(false);
  // Cartão "Chama a galera" (21/11/2026): automático depois de 5 min na Casa, 1x por
  // noite (a menos que a pessoa marque "não mostrar mais"), e pelo botão ➕ Convidar.
  const [conviteAmigos, setConviteAmigos] = useState<null | 'auto' | 'botao'>(null);
  const [dicaPrimeiraFechada, setDicaPrimeiraFechada] = useState(() => {
    try { return localStorage.getItem(CHAVE_DICA_PRIMEIRA) === '1'; } catch { return false; }
  });
  const fecharDicaPrimeira = () => {
    setDicaPrimeiraFechada(true);
    try { localStorage.setItem(CHAVE_DICA_PRIMEIRA, '1'); } catch { /* modo restrito */ }
  };
  const [mostraProximo, setMostraProximo] = useState(false);
  // Brincadeira que a pessoa dispensou: o cartão do topo some (ela pode votar na mensagem da Lola).
  const [jogosDispensados, setJogosDispensados] = useState<string[]>([]);
  // Card da brincadeira fica recolhido numa linha (abre ao tocar); quem é parte da vez já vê aberto.
  const [jogoExpandido, setJogoExpandido] = useState<string | null>(null);
  // Faixa de chegadas/pulseiras (sai do chat e some sozinha).
  const [faixa, setFaixa] = useState<{ id: string; tipo: 'chegada' | 'pulseira'; nome: string; texto?: string; em: number }[]>([]);
  useEffect(() => {
    if (faixa.length === 0) return;
    const t = setTimeout(() => setFaixa((l) => l.filter((x) => Date.now() - x.em < 8000)), 2000);
    return () => clearTimeout(t);
  }, [faixa]);
  // Tour de 3 telas na primeira visita.
  const [tourPasso, setTourPasso] = useState<number | null>(null);
  // Decisão pedida dentro da cabine: abrir a porta, convidar alguém ou aceitar quem pediu para entrar.
  type DecisaoCabine = { cabineId: string; tipo: 'porta' | 'convite' | 'pedido'; nome: string; alvoNome?: string; alvoPublico?: string; /** A porta abre com a câmera dos dois ligada. */ aoVivo?: boolean };
  const [querExibir, setQuerExibir] = useState(false);
  const [videoNaSala, setVideoNaSala] = useState(false);
  const [noAr, setNoAr] = useState(false);
  const noArRef = useRef(false);
  noArRef.current = noAr;
  /** Lugar do ao vivo dentro da sala: o componente fica fora dela para não desligar na troca. */
  const [lugarDoVivo, setLugarDoVivo] = useState<HTMLDivElement | null>(null);
  const fecharPedidoDeExibir = useCallback(() => setQuerExibir(false), []);
  const [decisao, setDecisao] = useState<DecisaoCabine | null>(null);
  const registrarAviso = (n: Omit<NotifCasa, 'id' | 'em'>) => {
    setNotifs((l) => [{ ...n, id: `${Date.now()}-${Math.random()}`, em: Date.now() }, ...l].slice(0, 40));
    setNaoLidas((x) => x + 1);
  };
  const estadoRef = useRef<typeof estado>(null);
  const irParaCitadaRef = useRef<(id: string) => void>(() => {});
  const abrirPorIdRef = useRef<(id: string, nome: string) => void>(() => {});
  useEffect(() => { estadoRef.current = estado; }, [estado]);
  // Primeira visita à Casa: tour de 3 telas antes da pulseira.
  useEffect(() => {
    if (!estado?.sala.id || !estado.eu.podeFalar) return;
    let visto = true;
    try { visto = localStorage.getItem(CHAVE_TOUR) === '1'; } catch { /* modo restrito: não mostra */ }
    if (!visto) setTourPasso((t) => t ?? 0);
  }, [estado?.sala.id, estado?.eu.podeFalar]);
  const [cabineAberta, setCabineAberta] = useState<{ id: string; modo: 'membro' | 'espiar' } | null>(null);
  // Dentro do chat: ver a sala (e as outras) em primeira pessoa, por cima do chat.
  const [porDentro, setPorDentro] = useState(false);
  const [cabinesDaCasaAberto, setCabinesDaCasaAberto] = useState(false);
  const [segundaLevaFechada, setSegundaLevaFechada] = useState(false);
  const [expulsao, setExpulsao] = useState<{ motivo: string } | null>(null);
  // A sala em 3D atrás das mensagens (liga/desliga; gasta mais bateria, então começa desligado).
  const [fundo3D, setFundo3D] = useState(() => { try { return localStorage.getItem(CHAVE_FUNDO_3D) === '1'; } catch { return false; } });
  const trocarFundo3D = () => setFundo3D((v) => {
    try { localStorage.setItem(CHAVE_FUNDO_3D, v ? '0' : '1'); } catch { /* modo restrito */ }
    registrarUsoCasa('fundo3d', v ? 'desligou' : 'ligou');
    return !v;
  });
  // Ação pedida na visão por dentro: entra na sala e abre o cartão da pessoa quando ela aparecer.
  const abrirPessoaDepois = useRef<string | null>(null);
  const cabineAbertaRef = useRef(cabineAberta);
  cabineAbertaRef.current = cabineAberta;
  const [minhasCabines, setMinhasCabines] = useState<string[]>([]);
  const [dadosCabines, setDadosCabines] = useState<Record<string, { id: string; eu: string | null; salaId: string | null; aberta: boolean; espectadores: number; membros: { id: string; nome: string; avatar: string | null; cat: Categoria }[] }>>({});
  const dadosCabinesRef = useRef(dadosCabines);
  dadosCabinesRef.current = dadosCabines;
  const [naoLidasCabine, setNaoLidasCabine] = useState<Record<string, number>>({});
  const [listaDeCabines, setListaDeCabines] = useState(false);
  const [cabinesAbertas, setCabinesAbertas] = useState<{ id: string; aberta?: boolean; espectadores: number; souMembro: boolean; membros: { id: string; nome: string; avatar: string | null; cat: Categoria }[] }[]>([]);
  const [conviteCabine, setConviteCabine] = useState<{ cabineId: string; membros: string[] } | null>(null);
  const [propondoPara, setPropondoPara] = useState<Pessoa | null>(null);
  const [sugestoes, setSugestoes] = useState<{ texto: string; nivel: string }[]>([]);
  const [textoDesafio, setTextoDesafio] = useState('');
  const [tokensDesafio, setTokensDesafio] = useState(10);
  const [privadoDesafio, setPrivadoDesafio] = useState(false);
  const [propostaRecebida, setPropostaRecebida] = useState<{ id: string; texto: string; tokens: number; privado: boolean; de: { id: string; nome: string; avatar: string | null; cat: Categoria } } | null>(null);
  const [meuDesafio, setMeuDesafio] = useState<{ id: string; texto: string; tokens: number; privado: boolean; deNome: string; prazo: string } | null>(null);
  const propostaDaCamera = useRef<string | null>(null);
  const segundosMeuDesafio = useSegundosAte(meuDesafio?.prazo);
  const [cruzados, setCruzados] = useState<{ id: string; nome: string; avatar: string | null; cat: Categoria } | null>(null);
  // Uma janela por vez: o que chegou de alguém (convite, decisão, desafio, drink, olhares) vem antes;
  // pulseira, "Quero brincar" e o convite de assinatura esperam a vez.
  const recebidoAgora: 'convite' | 'conviteCabine' | 'decisao' | 'proposta' | 'drink' | 'cruzados' | null =
    convite ? 'convite' : conviteCabine ? 'conviteCabine' : decisao ? 'decisao' : propostaRecebida ? 'proposta' : drinkRecebido ? 'drink' : cruzados ? 'cruzados' : null;
  // Gatilho do cartão de convite: 5 min depois de entrar numa sala, sem nada aberto
  // por cima (cabine, convite, tutorial, pulseira); uma vez por noite.
  const entrouNaCasaEm = useRef<number | null>(null);
  if (estado && entrouNaCasaEm.current === null) entrouNaCasaEm.current = Date.now();
  const livreParaConvite = !!estado && !cabineAberta && !recebidoAgora && tourPasso === null && !escolhendoPulseira && !marcandoVontades && !feedbackAberto && conviteAmigos === null;
  const livreParaConviteRef = useRef(livreParaConvite);
  livreParaConviteRef.current = livreParaConvite;
  useEffect(() => {
    const chaveNoite = `nosigilo:casa-convite-amigos:${new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10)}`;
    let espera = 5 * 60_000;
    try { espera = Number(localStorage.getItem('nosigilo:casa-convite-espera-ms')) || espera; } catch { /* sem storage */ }
    const t = setInterval(() => {
      if (!entrouNaCasaEm.current || Date.now() - entrouNaCasaEm.current < espera || !livreParaConviteRef.current) return;
      try {
        if (localStorage.getItem(CHAVE_CONVITE_NUNCA) === '1' || localStorage.getItem(chaveNoite) === '1') { clearInterval(t); return; }
        localStorage.setItem(chaveNoite, '1');
      } catch { /* sem storage: mostra mesmo assim, uma vez nesta visita */ }
      clearInterval(t);
      setConviteAmigos('auto');
    }, 5_000);
    return () => clearInterval(t);
  }, []);
  const modoRevelacao = useRef(false);
  const segundosRevelacao = useSegundosAte(revelarAte > Date.now() ? new Date(revelarAte).toISOString() : undefined);
  const fimDaLista = useRef<HTMLDivElement>(null);
  const salaAtual = estado?.sala.id ?? null;

  const carregar = useCallback(async () => {
    try { setInfo((await apiClient.get('/casa')).data); } catch { /* tenta de novo no próximo intervalo */ }
  }, []);
  useEffect(() => {
    void carregar();
    // No saguão e com a lista de cabines aberta, atualiza a cada 8 s; dentro de uma sala, a cada 30 s
    // (barra das salas com quantos há em cada e o aviso das cabines rolando).
    const t = setInterval(() => { void carregar(); }, salaAtual && !cabinesDaCasaAberto ? 30_000 : 8_000);
    return () => clearInterval(t);
  }, [carregar, salaAtual, cabinesDaCasaAberto]);

  const entrarNaFila = useCallback(async (salaId: string) => {
    try {
      const { data } = await apiClient.post(`/casa/${salaId}/fila`, { entrar: true });
      toast({ title: `Sala cheia: você é o ${data.posicaoNaFila}º da fila`, description: 'Quando abrir vaga, chega um aviso e você tem 3 minutos para entrar.' });
      void carregar();
    } catch (e) {
      if ((e as any)?.response?.data?.error !== 'premium_required') toast({ title: erroDe(e, 'Não foi possível entrar na fila.'), variant: 'destructive' });
    }
  }, [toast, carregar]);
  const entrar = useCallback(async (salaId: string, silencioso = false, voltando = false) => {
    setEntrando(salaId);
    try {
      const { data } = await apiClient.post(`/casa/${salaId}/entrar`, voltando ? { voltando: true } : {});
      // Os recados reservados não ficam no servidor: ao voltar para a mesma sala, continuam na tela.
      setEstado((antes) => {
        const recados = antes?.sala.id === data.sala.id ? antes!.mensagens.filter((m) => m.reservada) : [];
        return recados.length ? { ...data, mensagens: [...data.mensagens, ...recados].sort((x: Msg, y: Msg) => x.criadoEm.localeCompare(y.criadoEm)) } : data;
      });
    } catch (e) {
      const dados = (e as any)?.response?.data;
      if (dados?.error === 'em_outra_sala') {
        // Outra tela levou a pessoa para outra sala: esta sai da sala sem puxar de volta.
        toast({ title: '📱 A Casa está aberta em outra tela', description: 'Para não derrubar o que está rolando lá, esta tela saiu da sala.' });
        setEstado(null);
        void carregar();
        return;
      }
      if (dados?.error === 'lotada_homens') {
        // Encheu entre abrir o mapa e tocar: já entra na fila, sem outro toque.
        if (!silencioso) void entrarNaFila(salaId);
      } else if (dados?.error === 'premium_required') {
        // A tela de assinatura abre sozinha (EVENTO_CASA_ASSINAR).
      } else if (!silencioso) toast({ title: erroDe(e, 'Não foi possível entrar agora.'), variant: 'destructive' });
      // Sala cheia ou Suruba sem assinar: continua na sala em que estava.
      const fica = dados?.error === 'lotada_homens' || dados?.motivo === 'suruba';
      setEstado((atual) => (fica && atual && atual.sala.id !== salaId ? atual : null));
      void carregar();
    } finally {
      setEntrando(null);
    }
  }, [toast, carregar, entrarNaFila]);

  const reservar = useCallback(async (reservarLugar = true, avisar = false) => {
    const pedindo = reservarLugar && avisar && typeof Notification !== 'undefined' && Notification.permission === 'default'
      ? enablePushNotifications().catch(() => {}) : Promise.resolve();
    try {
      const { data } = await apiClient.post('/casa/reservar', { reservar: reservarLugar, lembrete: avisar, proxima: true });
      setInfo((i) => i?.proximoEncontro ? { ...i, proximoEncontro: { ...i.proximoEncontro, reservado: !!data.reservado, reservas: Number(data.reservas || 0), lembrete: avisar } } : i);
      if (reservarLugar) {
        await pedindo;
        toast({ title: avisar ? 'Combinado, a gente te avisa' : 'Presença confirmada', description: avisar ? "Pouco antes d'A Casa abrir." : undefined });
      }
    } catch { toast({ title: 'Não foi possível reservar agora.', variant: 'destructive' }); }
  }, [toast]);
  useEffect(() => {
    if (params.get('reservar') !== '1' || !info) return;
    params.delete('reservar');
    setParams(params, { replace: true });
    if (!info.aberta && !info.proximoEncontro?.reservado) void reservar(true);
  }, [params, setParams, info, reservar]);
  // Aviso "Fulano está ao vivo": /casa?sala=...&vivo=... entra na sala e abre o vídeo.
  const [vivoDoAviso, setVivoDoAviso] = useState<string | null>(null);
  const vivoAberto = useCallback(() => setVivoDoAviso(null), []);
  // Convite da Lola ("a sala está pegando fogo"): o link /casa?sala=... já entra na sala.
  useEffect(() => {
    const sala = params.get('sala');
    if (!sala || !info) return;
    if (params.get('vivo')) setVivoDoAviso(params.get('vivo'));
    params.delete('sala'); params.delete('vivo');
    setParams(params, { replace: true });
    if (info.aberta && info.salas.some((s) => s.id === sala)) void entrar(sala);
  }, [params, setParams, info, entrar]);

  // Sem assinatura, tocar numa cabine ou numa foto fechada abre a oferta direto
  // (antes só aparecia o aviso "Assine para espiar as cabines", 25/12/2026).
  const soOlhando = estado ? !estado.eu.podeFalar : info ? !info.podeFalar : false;
  // Já na oferta não empilha outra: o "voltar" do celular tem que cair n'A Casa.
  const abrirOferta = useCallback((motivo?: unknown) => {
    if (window.location.pathname !== '/subscriptions') navigate(`/subscriptions?origem=casa${typeof motivo === 'string' && motivo ? `&motivo=${motivo}` : ''}`);
  }, [navigate]);
  // O servidor respondeu "precisa assinar" em qualquer toque d'A Casa: abre a oferta e
  // some com o aviso de erro que apareceria por cima dela.
  useEffect(() => {
    const abrir = (e: Event) => { abrirOferta((e as CustomEvent).detail); setTimeout(() => dismiss(), 0); };
    window.addEventListener(EVENTO_CASA_ASSINAR, abrir);
    return () => window.removeEventListener(EVENTO_CASA_ASSINAR, abrir);
  }, [abrirOferta]); // eslint-disable-line react-hooks/exhaustive-deps
  const espiarCabine = async (cabineId: string, salaId?: string) => {
    if (soOlhando) { abrirOferta(); return; }
    if (salaId && salaId !== estado?.sala.id) await entrar(salaId);
    setCabineAberta({ id: cabineId, modo: 'espiar' });
  };

  // Pedir para entrar numa cabine fechada (lista da entrada). Quem ainda não está em
  // nenhuma sala entra antes na sala da cabine, sem alarde.
  const [pedindoCabine, setPedindoCabine] = useState<string | null>(null);
  const pedirCabineFechada = async (c: CabineFechada) => {
    if (soOlhando) { abrirOferta(); return; }
    setPedindoCabine(c.id);
    const pedir = () => apiClient.post(`/casa/cabine/${c.id}/pedir`);
    try {
      try { await pedir(); } catch (e) {
        if ((e as any)?.response?.data?.error !== 'entre_na_casa') throw e;
        await entrar(c.sala, true);
        await pedir();
      }
      toast({ title: '🙋 Pedido enviado', description: 'Quem está dentro decide. Se toparem, você entra na hora.' });
      setInfo((i) => i ? { ...i, cabinesFechadas: (i.cabinesFechadas ?? []).map((x) => (x.id === c.id ? { ...x, pedi: true } : x)) } : i);
    } catch (e) {
      toast({ title: erroDe(e, 'Não foi possível pedir agora.'), variant: 'destructive' });
    } finally {
      setPedindoCabine(null);
    }
  };

  const sair = useCallback(async () => {
    if (salaAtual) void apiClient.post(`/casa/${salaAtual}/sair`).catch(() => {});
    setEstado(null);
    setMostraProximo(true);
    void carregar();
  }, [salaAtual, carregar]);

  useEffect(() => {
    if (!estado || estado.eu.podeFalar) return;
    const noite = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
    try { if (localStorage.getItem('nosigilo:casa-convite-premium') === noite) return; } catch { /* segue */ }
    const t = setTimeout(() => {
      setConvitePremium(true);
      try { localStorage.setItem('nosigilo:casa-convite-premium', noite); } catch { /* ok */ }
    }, 90_000);
    return () => clearTimeout(t);
  }, [estado?.sala.id, estado?.eu.podeFalar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Só 18% de quem entrou em 14/11 tinha notificação do celular ligada. A hora de pedir é
  // quando alguém acabou de chamar (drink, cabine, desafio): uma vez por noite, só para
  // quem nunca respondeu ao navegador, e o pedido sai do toque em "Ativar".
  const oferecerAvisosNoCelular = () => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    const noite = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(CHAVE_OFERTA_AVISOS) === noite) return;
      localStorage.setItem(CHAVE_OFERTA_AVISOS, noite);
    } catch { return; }
    setTimeout(() => toast({
      title: '🔔 Quer saber na hora quando te chamarem?',
      description: 'Drinks, cabines e desafios chegam no seu celular mesmo quando você sai da tela d\'A Casa.',
      action: (
        <ToastAction altText="Ativar avisos no celular" onClick={() => {
          void enablePushNotifications()
            .then(() => toast({ title: '🔔 Avisos ligados!', description: 'Agora você fica sabendo na hora 😈' }))
            .catch((e: any) => toast({ title: 'Não deu para ligar os avisos', description: e?.message ?? 'Tente de novo nas configurações do perfil.' }));
        }}>Ativar</ToastAction>
      ),
    }), 2500);
  };

  const pingarRef = useRef<() => void>(() => {});
  // Presença: ping a cada 25s; se o servidor esqueceu (reinício), entra de novo.
  useEffect(() => {
    if (!salaAtual) return;
    const pingar = async () => {
      try {
        const { data } = await apiClient.post(`/casa/${salaAtual}/ping`);
        if (data?.espiadaAcabou) { setEstado(null); void carregar(); abrirOferta('espiada'); return; }
        if (typeof data?.espiarRestaMs === 'number') setEstado((e) => (e ? { ...e, eu: { ...e.eu, espiarRestaMs: data.espiarRestaMs } } : e));
        if (!data?.dentro) void entrar(salaAtual, true, true);
      } catch { /* sem rede: tenta no próximo */ }
    };
    pingarRef.current = () => void pingar();
    const t = setInterval(pingar, 25_000);
    // Celular bloqueado ou outro app por cima: avisa que saiu da tela (os avisos de drink,
    // resposta e cabine passam a chegar no sino e no celular na hora). Voltou: pinga já,
    // sem esperar os 25 s, e entra de novo sem alarde se o servidor já tirou da sala.
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') void apiClient.post(`/casa/${salaAtual}/sair`, { temporario: true }).catch(() => {});
      else void pingar();
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    // Fechou a aba sem sair: o servidor tira da sala sozinho em ~75s sem ping.
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', aoMudarVisibilidade); };
  }, [salaAtual, entrar, carregar, abrirOferta]);

  // Tempo real.
  useEffect(() => {
    const aoMsg = (d: { sala: string; msg: Msg }) => {
      // Entrou bem na hora da mensagem: ela já veio no estado da sala, não repete.
      setEstado((e) => e && e.sala.id === d.sala && !e.mensagens.some((m) => m.id === d.msg.id) ? { ...e, mensagens: [...e.mensagens.slice(-299), d.msg] } : e);
      digitandoRef.current.falou(d.msg.autor?.id);
      if (temEfeito(d.msg.efeito)) {
        const meu = estadoRef.current?.eu.idPublico ?? null;
        const paraMim = !!meu && d.msg.efeitoPara === meu;
        const deMim = !!meu && d.msg.efeitoDe === meu;
        adicionarEfeito({
          id: d.msg.id,
          efeito: d.msg.efeito!,
          texto: paraMim && d.msg.efeitoTextoPara ? d.msg.efeitoTextoPara : d.msg.texto,
          modo: paraMim || deMim ? 'cheio' : 'mini',
          vibrar: paraMim,
        });
      }
      // Me marcaram com @ ou responderam: som, aviso na tela (até dentro da cabine) e no sino.
      const agora = estadoRef.current;
      const eu = agora?.sala.id === d.sala ? agora.presentes.find((x) => x.id === agora.eu.idPublico) : null;
      const aviso = avisoDeMencao(d.msg, eu);
      if (aviso) {
        const quem = d.msg.autor?.nome ?? (d.msg.tipo === 'lola' ? 'A Lola' : 'Alguém');
        const texto = aviso === 'marcou' ? `${quem} marcou você` : `${quem} respondeu você`;
        const ir = () => { setCabineAberta(null); irParaCitadaRef.current(d.msg.id); };
        tocarAviso(false, 'chegou');
        registrarAviso({ emoji: '💬', texto: `${texto}: ${d.msg.texto.slice(0, 60)}`, acao: ir, rotuloAcao: 'Ver' });
        toast({ title: `💬 ${texto}`, description: d.msg.texto.slice(0, 80), action: <ToastAction altText="Ver a mensagem" onClick={ir}>Ver</ToastAction> });
      }
    };
    const aoReacao = (d: { sala: string; mensagemId: string; reacoes: Record<string, string[]> }) => setEstado((e) => e && e.sala.id === d.sala
      ? { ...e, mensagens: e.mensagens.map((m) => m.id === d.mensagemId ? { ...m, reacoes: d.reacoes } : m) } : e);
    const aoPresentes = (d: { sala: string; presentes: Pessoa[]; espiando: number }) => setEstado((e) => e && e.sala.id === d.sala ? { ...e, presentes: d.presentes, espiando: d.espiando } : e);
    const aoJogo = (d: { sala: string; jogo: Jogo | null }) => {
      // Jogo novo da Lola (não toca de novo quando o mesmo jogo só atualiza).
      if (d.jogo && (d.jogo as any).id !== (estadoRef.current?.jogo as any)?.id) void tocarSomDaCasa('jogo');
      setEstado((e) => e && e.sala.id === d.sala ? { ...e, jogo: d.jogo } : e);
    };
    const aoFechar = () => { void tocarSomDaCasa('fechou'); setEstado(null); toast({ title: 'A Casa fechou por hoje 🌙', description: 'Sexta e sábado às 22h tem mais.' }); void carregar(); };
    abrirPorIdRef.current = (id: string, nome: string) => abrirPorId(id, nome);
    const abrirPorId = (id: string, nome: string) => {
      const pessoa = estadoRef.current?.presentes.find((x) => x.id === id);
      if (pessoa) setPessoaAberta(pessoa);
      else toast({ title: `${nome} não está mais nesta sala` });
    };
    const aoConvite = (c: Convite) => {
      oferecerAvisosNoCelular();
      tocarAviso(true, 'bater');
      setConvite(c);
      registrarAviso({ emoji: '🚪', texto: `${c.de.nome} te chamou pra cabine`, acao: () => setConvite(c), rotuloAcao: 'Responder', de: c.de });
    };
    // Salão parado e outra sala animada: a Lola chama com o botão "Ir" (22/11/2026).
    const aoChamadaSala = (d: { sala: string; nome: string; pessoas: number }) => {
      tocarAviso(true, 'match');
      registrarAviso({ emoji: '🔥', texto: `A festa agora está no ${d.nome}`, acao: () => void entrar(d.sala), rotuloAcao: 'Ir' });
      toast({
        title: `🔥 A festa agora está no ${d.nome}!`,
        description: `${d.pessoas} pessoas conversando lá agora 😈`,
        action: <ToastAction altText="Ir para a sala" onClick={() => void entrar(d.sala)}>Ir</ToastAction>,
      });
    };
    const aoConviteSala = (d: { de: { id: string; nome: string; avatar: string | null; cat: Categoria }; sala: string; nome: string }) => {
      tocarAviso(true, 'match');
      registrarAviso({ emoji: '🎟️', texto: `${d.de.nome} te chamou para o ${d.nome} (sem fila)`, acao: () => void entrar(d.sala), rotuloAcao: 'Entrar', de: d.de });
      toast({
        title: `🎟️ ${d.de.nome} te chamou para o ${d.nome}!`,
        description: 'Você entra sem fila nos próximos 5 minutos 😈',
        action: <ToastAction altText="Entrar agora" onClick={() => void entrar(d.sala)}>Entrar</ToastAction>,
      });
    };
    // Fora da cabine (na sala): quem está lá dentro quer esquentar.
    const aoEsquentarCabine = (d: { cabineId: string; nome: string }) => {
      if (cabineAbertaRef.current?.id === d.cabineId) return;
      tocarAviso(true, 'fogo');
      registrarAviso({ emoji: '🔥', texto: `${d.nome} quer esquentar a cabine de vocês`, acao: () => setCabineAberta({ id: d.cabineId, modo: 'membro' }), rotuloAcao: 'Abrir' });
      toast({
        title: `🔥 ${d.nome} quer esquentar a cabine!`,
        description: 'Liberar preliminares e transa: topa?',
        action: <ToastAction altText="Abrir a cabine" onClick={() => setCabineAberta({ id: d.cabineId, modo: 'membro' })}>Abrir</ToastAction>,
      });
    };
    const aoVaga = (d: { sala: string; nome: string }) => {
      void tocarSomDaCasa('nivel');
      toast({ title: `🔥 Abriu vaga no ${d.nome}!`, description: 'Você tem 3 minutos: entrando agora…' });
      void entrar(d.sala);
    };
    // Revelação paga desligada (14/11/2026): o aviso é ignorado se ainda chegar.
    const aoRevelacao = () => {};
    const aoOlhar = (d: { de: { id: string; nome: string; pulseira?: Pulseira | null } }) => {
      tocarAviso(false, 'olhar');
      registrarAviso({ emoji: '👀', texto: `${d.de.nome} te deu uma olhada`, acao: () => abrirPorId(d.de.id, d.de.nome), rotuloAcao: 'Ver', de: d.de });
      toast({
        title: `👀 ${d.de.nome} está de olho em você`,
        description: d.de.pulseira ? `Pulseira ${corDaPulseira(d.de.pulseira)?.emoji} ${corDaPulseira(d.de.pulseira)?.titulo}` : 'Olha de volta?',
        action: <ToastAction altText="Olhar de volta" onClick={() => void olharRef.current(d.de)}>Olhar de volta</ToastAction>,
      });
    };
    const aoCruzados = (d: { com: { id: string; nome: string; avatar: string | null; cat: Categoria }; motivo?: 'brinde' }) => { void tocarSomDaCasa('match'); setMotivoCruzado(d.motivo ?? 'olhar'); setCruzados(d.com); };
    // Drink recebido: quem recebe vê o perfil, lê o recado e escolhe se brinda ou não.
    const aoDrink = (d: DrinkRecebido) => {
      oferecerAvisosNoCelular();
      tocarAviso(false, 'gin');
      registrarAviso({ emoji: '🍸', texto: `${d.de.nome} te pagou ${d.drink} (+${d.tokens} tokens)`, acao: () => setDrinkRecebido(d), rotuloAcao: 'Ver', de: d.de });
      setDrinkRecebido(d);
    };
    const aoBrinde = (d: { de: { id: string; nome: string } }) => {
      void tocarSomDaCasa('brinde');
      registrarAviso({ emoji: '🥂', texto: `${d.de.nome} brindou com você`, acao: () => abrirPorId(d.de.id, d.de.nome), rotuloAcao: 'Ver', de: d.de });
      toast({
        title: `🥂 ${d.de.nome} brindou com você`,
        description: 'O clima esquentou… chama pra cabine?',
        action: <ToastAction altText="Chamar pra cabine" onClick={() => void convidarRef.current(d.de)}>Cabine 🚪</ToastAction>,
      });
    };
    const aoProposta = (d: { id: string; texto: string; tokens: number; privado: boolean; de: { id: string; nome: string; avatar: string | null; cat: Categoria } }) => { oferecerAvisosNoCelular(); tocarAviso(true, 'desafio'); registrarAviso({ emoji: '😈', texto: `${d.de.nome} te propôs um desafio (${d.tokens} tokens)`, acao: () => setPropostaRecebida(d), rotuloAcao: 'Ver desafio', de: d.de }); return setPropostaRecebida(d); }
    const aoPropostaAceita = (d: { nome: string }) => { void tocarSomDaCasa('fogo'); toast({ title: `🔥 ${d.nome} aceitou seu desafio!`, description: 'Tem 5 minutos para cumprir.' }); };
    const aoPropostaFim = (d: { id: string; cumprida: boolean; motivo?: string; nome: string; tokens: number }) => {
      void tocarSomDaCasa(d.cumprida ? 'moedas' : 'nao');
      setMeuDesafio((m) => (m?.id === d.id ? null : m));
      setPropostaRecebida((pr) => (pr?.id === d.id ? null : pr));
      toast({ title: d.cumprida ? `✅ ${d.nome} cumpriu seu desafio!` : 'Desafio encerrado', description: d.cumprida ? `Os ${d.tokens} tokens foram para ${d.nome}.` : d.motivo });
    };
    const aoResposta = () => { void tocarSomDaCasa('nao'); toast({ title: 'Não rolou agora 😉', description: 'A pessoa não aceitou o convite pra cabine.' }); };
    const aoCabine = (d: { cabineId: string; com: string }) => {
      void tocarSomDaCasa('porta_abrir');
      toast({ title: `🚪 Você está na cabine com ${d.com}!` });
      setMinhasCabines((l) => (l.includes(d.cabineId) ? l : [...l, d.cabineId]));
      setCabineAberta({ id: d.cabineId, modo: 'membro' });
    };
    const aoConviteCabine = (d: { cabineId: string; membros: string[] }) => {
      tocarAviso(true, 'bater');
      setConviteCabine(d);
      registrarAviso({ emoji: '🚪', texto: `${d.membros.join(', ')} te chamaram pra cabine deles`, acao: () => setConviteCabine(d), rotuloAcao: 'Responder' });
    };
    const aoAvisoLola = (d: { texto: string }) => toast({ title: d.texto });
    // A Lola chama quem está mais animado na sala para se exibir (só casal e mulher).
    const aoConviteDeExibir = (d: { sala: string }) => {
      if (noArRef.current || estadoRef.current?.sala.id !== d.sala || !estadoRef.current.podeExibir || !temCameraAoVivo()) return;
      const exibir = () => { if (noArRef.current || !estadoRef.current) return; setCabineAberta(null); setQuerExibir(true); };
      registrarAviso({ emoji: '🎥', texto: 'A sala está de olho em você. Quer se exibir ao vivo?', acao: exibir, rotuloAcao: 'Me exibir' });
      toast({
        title: '💋 Lola: a sala está de olho em você 😈',
        description: 'Que tal se exibir ao vivo? Você vê a câmera antes e para quando quiser.',
        action: <ToastAction altText="Me exibir ao vivo" onClick={exibir}>Me exibir</ToastAction>,
      });
    };
    const aoRemovida = (d: { sala: string; id: string }) => setEstado((e) => e && e.sala.id === d.sala ? { ...e, mensagens: e.mensagens.filter((m) => m.id !== d.id) } : e);
    const aoExpulso = (d: { motivo: string }) => {
      void tocarSomDaCasa('expulso');
      setCabineAberta(null);
      setEstado(null);
      setExpulsao({ motivo: d.motivo });
    };
    // O pedido de entrada agora chega como decisão (casa.cabine.decidir), com som e janela própria.
    const aoPedidoCabine = (_d: { cabineId: string; nome: string }) => {};
    const aoExibicao = (d: { sala: string; exibicoes?: Exibicao[] }) => setEstado((e) => (e && e.sala.id === d.sala ? { ...e, exibicoes: d.exibicoes ?? [] } : e));
    const aoDecidir = (d: DecisaoCabine) => {
      // Pedido de entrada: só vibra de leve e aparece a foto junto da porta da cabine,
      // sem janela no meio da conversa de quem está dentro.
      if (d.tipo === 'pedido') {
        try { navigator.vibrate?.(30); } catch { /* sem vibração */ }
        registrarAviso({ emoji: '🙋', texto: `${d.nome} quer entrar na sua cabine`, acao: () => setDecisao(d), rotuloAcao: 'Decidir' });
        return;
      }
      tocarAviso(true, 'bater');
      setDecisao(d);
      const texto = d.tipo === 'porta' ? (d.aoVivo ? `${d.nome} quer deixar quem espia ver a câmera de vocês` : `${d.nome} quer abrir a porta da cabine`) : d.tipo === 'convite' ? `${d.nome} quer convidar ${d.alvoNome} pra cabine` : `${d.nome} quer entrar na sua cabine`;
      registrarAviso({ emoji: d.tipo === 'porta' ? '🚪' : '🙋', texto, acao: () => setDecisao(d), rotuloAcao: 'Decidir' });
    };
    const aoRecusadoCabine = () => { void tocarSomDaCasa('nao'); toast({ title: 'Não deu dessa vez 😉' }); };
    const aoBatida = (d: { de: { id: string; nome: string; avatar: string | null; cat: Categoria } }) => {
      tocarAviso(false, 'bater');
      registrarAviso({ emoji: '🕳️', texto: `${d.de.nome} bateu na parede`, acao: () => void convidarRef.current(d.de), rotuloAcao: 'Chamar pra cabine', de: d.de });
      toast({
        title: `🕳️ ${d.de.nome} bateu na parede…`,
        description: `É ${ROTULO_CAT[d.de.cat].toLowerCase()}. Quer chamar pra cabine?`,
        action: <ToastAction altText="Chamar pra cabine" onClick={() => void convidarRef.current(d.de)}>Cabine 🚪</ToastAction>,
      });
    };
    const aoFaixa = (d: { sala: string; tipo: 'chegada' | 'pulseira'; nome: string; texto?: string }) => {
      if (estadoRef.current?.sala.id !== d.sala) return;
      setFaixa((l) => [...l.slice(-15), { ...d, id: `${Date.now()}-${Math.random()}`, em: Date.now() }]);
    };
    on('casa.faixa', aoFaixa);
    const aoDigitando = (d: { sala: string; id: string; nome: string }) => { if (estadoRef.current?.sala.id === d.sala) digitandoRef.current.chegou(d.id, d.nome); };
    on('casa.digitando', aoDigitando);
    on('casa.exibir.convite', aoConviteDeExibir); on('casa.exibicao', aoExibicao); on('casa.cabine.decidir', aoDecidir); on('casa.mensagem', aoMsg); on('casa.reacao', aoReacao); on('casa.presentes', aoPresentes); on('casa.jogo', aoJogo); on('casa.fechou', aoFechar);
    on('casa.convite', aoConvite); on('casa.convite.resposta', aoResposta); on('casa.cabine', aoCabine); on('casa.aviso', aoAvisoLola); on('casa.mensagem.removida', aoRemovida); on('casa.expulso', aoExpulso); on('casa.cabine.convite', aoConviteCabine); on('casa.cabine.pedido', aoPedidoCabine); on('casa.cabine.recusado', aoRecusadoCabine); on('casa.batida', aoBatida); on('casa.vaga', aoVaga); on('casa.cabine.esquentar', aoEsquentarCabine); on('casa.convite.sala', aoConviteSala); on('casa.chamada.sala', aoChamadaSala); on('casa.revelacao', aoRevelacao); on('casa.olhar', aoOlhar); on('casa.olhares', aoCruzados); on('casa.drink', aoDrink); on('casa.brinde', aoBrinde); on('casa.proposta', aoProposta); on('casa.proposta.aceita', aoPropostaAceita); on('casa.proposta.fim', aoPropostaFim);
    return () => {
      off('casa.faixa', aoFaixa);
      off('casa.digitando', aoDigitando);
      off('casa.exibir.convite', aoConviteDeExibir); off('casa.exibicao', aoExibicao); off('casa.cabine.decidir', aoDecidir); off('casa.mensagem', aoMsg); off('casa.reacao', aoReacao); off('casa.presentes', aoPresentes); off('casa.jogo', aoJogo); off('casa.fechou', aoFechar);
      off('casa.convite', aoConvite); off('casa.convite.resposta', aoResposta); off('casa.cabine', aoCabine); off('casa.aviso', aoAvisoLola); off('casa.mensagem.removida', aoRemovida); off('casa.expulso', aoExpulso); off('casa.cabine.convite', aoConviteCabine); off('casa.cabine.pedido', aoPedidoCabine); off('casa.cabine.recusado', aoRecusadoCabine); off('casa.batida', aoBatida); off('casa.vaga', aoVaga); off('casa.cabine.esquentar', aoEsquentarCabine); off('casa.convite.sala', aoConviteSala); off('casa.chamada.sala', aoChamadaSala); off('casa.revelacao', aoRevelacao); off('casa.olhar', aoOlhar); off('casa.olhares', aoCruzados); off('casa.drink', aoDrink); off('casa.brinde', aoBrinde); off('casa.proposta', aoProposta); off('casa.proposta.aceita', aoPropostaAceita); off('casa.proposta.fim', aoPropostaFim);
    };
  }, [on, off, toast, navigate, carregar, entrar]);

  // Sai da sala ao deixar a página.
  const salaRef = useRef<string | null>(null);
  salaRef.current = salaAtual;
  // Esteve numa sala nesta visita: ao ir para outra página do NoSigilo, quem nunca
  // avaliou A Casa recebe a nota de 1 a 5 lá (ver AvaliacaoAoSairDaCasa no Layout).
  useEffect(() => {
    if (!salaAtual) return;
    try { sessionStorage.setItem('nosigilo:avaliar-casa-pendente', '1'); } catch { /* sem armazenamento */ }
  }, [salaAtual]);
  // Sair da página (ver um perfil, abrir o chat) não tira da sala: o servidor
  // mantém a pessoa até o ping expirar, e ela volta sem "chegar" de novo.
  useEffect(() => () => { if (salaRef.current) void apiClient.post(`/casa/${salaRef.current}/sair`, { temporario: true }).catch(() => {}); }, []);

  // Rolagem estilo WhatsApp: só desce sozinho se a pessoa já está no fim.
  // @menções: quem está na sala (e meu nome aqui, que pode ser apelido).
  const meuNomeNaSala = estado?.presentes.find((x) => x.id === estado.eu.idPublico)?.nome;
  const seExibindo = (info?.salas ?? []).reduce((n, s) => n + (s.bloqueadaParaMim ? 0 : s.aoVivo ?? 0), 0);
  const contagemCabines = contarCabines(info?.salas ?? [], info?.cabinesFechadas ?? [], minhasCabines);
  const temCabineDePortaAberta = contagemCabines.abertas > 0;
  const botoesDaVisao = (classe: string) => (
    <>
      {info?.salas?.length ? (
        <button type="button" onClick={() => { setPorDentro(true); void carregar(); }}
          className={cn('relative shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs',
            temCabineDePortaAberta ? 'border-amber-400/70 bg-amber-500/20 text-amber-100' : 'border-white/20', classe)}
          title={temCabineDePortaAberta ? "Mapa d'A Casa: tem cabine de porta aberta agora 👀" : "Mapa d'A Casa: salas, pessoas e cabines"} aria-label="Mapa d'A Casa">
          🗺️ Mapa
          {temCabineDePortaAberta && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400 ring-2 ring-black" />}
        </button>
      ) : null}
      <button type="button" onClick={trocarFundo3D} aria-pressed={fundo3D}
        className={cn('shrink-0 rounded-full border px-2.5 py-1.5 text-xs', fundo3D ? 'border-fuchsia-400 bg-fuchsia-500/25' : 'border-white/20', classe)}
        title={fundo3D ? 'Desligar a sala em 3D atrás do chat' : 'Ver a sala em 3D atrás do chat'} aria-label="Fundo 3D">🎬 3D</button>
    </>
  );
  const nomesNaSala = (estado?.presentes ?? []).map((x) => x.nome);
  // Promotores não ficam na lista de presentes: os nomes deles vêm das falas, para o @ destacar.
  const nomesDosPromotores = [...new Set((estado?.mensagens ?? []).filter((x) => x.autor?.id.startsWith('promotor:')).map((x) => x.autor!.nome))];
  const rolagem = useRolagemDoChat({ chave: estado?.sala.id ?? null, mensagens: estado?.mensagens, meuId: estado?.eu.idPublico ?? user?.id ?? '', meuNome: meuNomeNaSala });
  // A faixa "Respondendo" ocupa espaço embaixo: quem está no fim continua vendo a última.
  useEffect(() => { if (respondendo && rolagem.noFim) rolagem.irParaFim(); }, [respondendo]); // eslint-disable-line react-hooks/exhaustive-deps
  irParaCitadaRef.current = (id: string) => irParaCitada(id);
  const irParaCitada = (id: string) => {
    if (!rolagem.irPara(id)) toast({ title: 'Essa mensagem já saiu do histórico da sala.' });
  };
  // Recepção: quem entra escolhe a pulseira da noite (como na casa de verdade).
  // A pulseira vale a noite toda: trocando de sala, a mesma cor é recolocada sozinha.
  useEffect(() => {
    if (!estado?.eu.podeFalar || estado.eu.pulseira || pulseiraDispensada || !salaAtual) return;
    let guardada: string | null = null;
    try { guardada = localStorage.getItem(chavePulseira()); } catch { /* sem storage */ }
    if (guardada) {
      setEstado((e) => e ? { ...e, eu: { ...e.eu, pulseira: guardada as Pulseira } } : e);
      void apiClient.post(`/casa/${salaAtual}/pulseira`, { cor: guardada }).catch(() => {});
      return;
    }
    setEscolhendoPulseira(true);
  }, [estado?.sala.id, estado?.eu.podeFalar, estado?.eu.pulseira, pulseiraDispensada]);

  const [respondidas, setRespondidas] = useState<Set<string>>(() => new Set());
  // "Fulano está digitando…" (refs para os ouvintes do socket não se reinscreverem).
  const digitando = useDigitando(salaAtual ? `/casa/${salaAtual}/digitando` : null, estado?.eu.idPublico);
  const digitandoRef = useRef(digitando);
  digitandoRef.current = digitando;
  const enviandoRapida = useRef(false);
  const enviar = async (direto?: string) => {
    const t = (direto ?? texto).trim();
    if (!t || !salaAtual) return;
    if (direto === undefined) setTexto('');
    // Toque duplo numa mensagem rápida não publica duas vezes.
    if (direto !== undefined) {
      if (enviandoRapida.current) return;
      enviandoRapida.current = true;
    }
    const resp = respondendo;
    setRespondendo(null);
    const sala = salaAtual;
    try {
      await enviarComNovaTentativa(
        () => apiClient.post(`/casa/${sala}/mensagem`, { texto: t, ...(resp ? { respostaA: resp.id } : {}) }),
        async () => { const { data } = await apiClient.post(`/casa/${sala}/entrar`); if (data?.sala) setEstado(data); },
      );
    } catch (e) {
      if (direto === undefined) setTexto(t);
      setRespondendo(resp);
      toast({ title: erroDe(e, 'Mensagem não enviada. Confira sua internet e tente de novo.'), variant: 'destructive' });
    } finally {
      if (direto !== undefined) enviandoRapida.current = false;
    }
  };
  // Tocar no nome ou na foto de quem escreveu abre o mesmo menu da lista de presentes.
  const abrirAutor = (autor: Msg['autor']) => {
    // Promotor da Casa: só conversa com outros promotores (sem menu de ações).
    if (autor?.id.startsWith('promotor:')) { toast({ title: 'Não disponível para esse perfil.' }); return; }
    if (!autor || !estado) return;
    const pessoa = estado.presentes.find((x) => x.id === autor.id);
    if (pessoa) setPessoaAberta(pessoa);
    else toast({ title: `${autor.nome} não está mais nesta sala` });
  };
  const apagarMinha = async (m: Msg) => {
    if (!salaAtual || !window.confirm(m.tipo === 'midia' ? 'Apagar essa foto/vídeo para todos?' : 'Apagar essa mensagem para todos?')) return;
    try {
      await apiClient.post(`/casa/${salaAtual}/mensagem/${m.id}/apagar`);
      setEstado((e) => e ? { ...e, mensagens: e.mensagens.filter((x) => x.id !== m.id) } : e);
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível apagar.') }); }
  };
  const reagir = async (m: Msg, emoji: string) => {
    setReagindoEm(null);
    if (!salaAtual) return;
    try { await apiClient.post(`/casa/${salaAtual}/reagir`, { mensagemId: m.id, emoji }); }
    catch (e) { toast({ title: erroDe(e, 'Não deu para reagir.'), variant: 'destructive' }); }
  };
  // Foto/vídeo tirado na hora (abre a câmera no celular), sempre visualização única.
  const enviarMidia = async (arquivo: File | undefined) => {
    if (!arquivo || !salaAtual) return;
    if (arquivo.type.startsWith('video/') && arquivo.size > 200 * 1024 * 1024) {
      toast({ title: 'Vídeo grande demais', description: 'Grave um vídeo mais curto (até 1 minuto).', variant: 'destructive' });
      return;
    }
    // Tipo pelo arquivo escolhido (alguns celulares mandam o tipo vazio: aí vale a extensão).
    const ehVideo = arquivo.type ? arquivo.type.startsWith('video/') : /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i.test(arquivo.name);
    setTipoEnviando(ehVideo ? 'video' : 'foto');
    setEnviandoMidia(0);
    try {
      // Depois de 100% o servidor ainda comprime o vídeo: a barra mostra "processando".
      const up = await profileService.uploadMedia(arquivo, { source: 'chat' }, (pct) => setEnviandoMidia(Math.min(100, pct)));
      setEnviandoMidia(100);
      const revelacao = modoRevelacao.current;
      const propostaId = propostaDaCamera.current;
      const livre = !revelacao && !propostaId && !midiaUnicaRef.current;
      // O que estiver escrito na caixa vai junto como observação (como no WhatsApp).
      const legenda = propostaId ? '' : texto.trim();
      await apiClient.post(`/casa/${salaAtual}/midia`, { mediaId: up.id, revelacao, livre, ...(propostaId ? { propostaId } : {}), ...(legenda ? { legenda } : {}) });
      if (legenda) setTexto('');
      if (propostaId) setMeuDesafio(null);
      if (revelacao) setRevelarAte(0);
      toast({ title: revelacao ? 'Revelação enviada 👀' : 'Enviado para a sala 🔥', description: livre ? 'Fica aberto para todos da sala verem.' : 'Cada pessoa abre só 1 vez.' });
    } catch (e) {
      toast({ title: (e as Error)?.message || erroDe(e, 'Não foi possível enviar.'), variant: 'destructive' });
    } finally {
      setEnviandoMidia(null);
      modoRevelacao.current = false;
      propostaDaCamera.current = null;
      if (cameraRef.current) cameraRef.current.value = '';
      if (galeriaRef.current) galeriaRef.current.value = '';
    }
  };
  const abrirCamera = (revelacao = false) => {
    modoRevelacao.current = revelacao;
    propostaDaCamera.current = null;
    cameraRef.current?.click();
  };
  const abrirGaleria = () => {
    modoRevelacao.current = false;
    propostaDaCamera.current = null;
    galeriaRef.current?.click();
  };
  const carregarLivre = async (m: Msg) => {
    if (!salaAtual || urlsLivres[m.id]) return;
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/midia/${m.id}/ver`);
      setUrlsLivres((u) => ({ ...u, [m.id]: { url: data.url, mime: data.mime ?? null } }));
    } catch (e) { toast({ title: erroDe(e, 'Esta mídia não está mais disponível.') }); }
  };
  // Mídia "para todos": carrega a miniatura sozinha para quem pode ver.
  useEffect(() => {
    if (!estado?.eu.podeFalar) return;
    for (const m of estado.mensagens) if (m.tipo === 'midia' && m.midia?.livre && !urlsLivres[m.id]) void carregarLivre(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado?.mensagens.length, estado?.eu.podeFalar]);
  const verMidia = async (m: Msg) => {
    if (!salaAtual) return;
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/midia/${m.id}/ver`);
      setComentarioMidia('');
      setVendo({ url: data.url, mime: data.mime, msg: m });
    } catch (e) {
      toast({ title: erroDe(e, 'Esta mídia não está mais disponível.') });
      if ((e as any)?.response?.status === 402) { setComprarAberto(true); return; } // sem tokens: compra ali mesmo e tenta de novo
    }
    setEstado((e) => e ? { ...e, midiasVistas: [...e.midiasVistas, m.id] } : e);
  };

  const jogar = async (valor: unknown) => {
    if (!salaAtual || !estado?.jogo) return;
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/jogo`, { jogoId: estado.jogo.id, valor });
      if (data?.acertou === false) toast({ title: 'Errou! 😅', ...(data?.pontos ? { description: `Mas valeu tentar: +${data.pontos} pontos` } : {}) });
      else if (data?.pontos) toast({ title: `+${data.pontos} pontos no ranking da noite 🔥`, duration: 2_500 });
      if (estado.jogo.tipo === 'quiz') setEstado((e) => e && e.jogo ? { ...e, jogo: { ...e.jogo, meuVoto: Number(valor) } } : e);
    } catch (e) { toast({ title: erroDe(e, 'Essa rodada já acabou.') }); }
  };
  const alternarBrincar = async () => {
    if (!salaAtual || !estado) return;
    const quer = !estado.eu.querBrincar;
    setEstado({ ...estado, eu: { ...estado.eu, querBrincar: quer } });
    try { await apiClient.post(`/casa/${salaAtual}/brincar`, { quer }); } catch { /* volta no próximo estado */ }
  };
  // 19/12/2026: mulher pausa as abordagens de homens por 15 min (em 18/12 7 de 10 saíram em até 13 min).
  const alternarPausa = async () => {
    if (!salaAtual || !estado) return;
    const ligar = !(estado.eu.pausaAte && estado.eu.pausaAte > Date.now());
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/pausar-abordagens`, { ligar });
      setEstado((e) => e ? { ...e, eu: { ...e.eu, pausaAte: data?.pausaAte ?? null } } : e);
      toast(ligar
        ? { title: '🤫 Abordagens pausadas por 15 min', description: 'Os homens não conseguem te marcar, olhar, mandar drink nem chamar pra cabine. Casais e mulheres continuam podendo.' }
        : { title: 'Você voltou a receber abordagens 😈' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível agora.'), variant: 'destructive' }); }
  };
  const escolherPulseira = async (cor: Pulseira) => {
    setEscolhendoPulseira(false);
    try { localStorage.setItem(chavePulseira(), cor); } catch { /* sem storage */ }
    if (!salaAtual) return;
    // Quem nunca marcou o que gosta escolhe agora (quem está só olhando não é chamado).
    if (cor !== 'vermelha' && estado?.eu.opcoesVontades?.length && !estado.eu.vontades?.length) setMarcandoVontades([]);
    setEstado((e) => e ? { ...e, eu: { ...e.eu, pulseira: cor, querBrincar: cor === 'vermelha' ? false : e.eu.querBrincar } } : e);
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/pulseira`, { cor });
      // A pulseira também diz se a pessoa entra nas brincadeiras (25/12/2026: saiu a pergunta "olhar ou brincar").
      setEstado((e) => e ? { ...e, eu: { ...e.eu, querBrincar: data?.querBrincar ?? e.eu.querBrincar } } : e);
    } catch { /* volta no próximo estado */ }
  };
  const salvarVontades = async () => {
    const vontades = marcandoVontades ?? [];
    setMarcandoVontades(null);
    if (!salaAtual) return;
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/vontades`, { vontades });
      setEstado((e) => e && e.sala.id === salaAtual ? { ...e, presentes: data.presentes ?? e.presentes, eu: { ...e.eu, vontades: data.vontades } } : e);
      if (!data.vontades?.length) return;
      const n: string[] = data.combinam ?? [];
      toast(n.length > 0
        ? { title: `💞 ${n.length === 1 ? `${n[0]} combina` : `${n.length} aqui combinam`} com você!`, description: 'Estão no começo da fila de fotos, com 💞. Toque na foto pra ver o que querem.' }
        : { title: 'Anotado 😈', description: 'Quando chegar alguém que combina com você, aparece 💞 na foto.' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível salvar agora.'), variant: 'destructive' }); }
  };
  const olhar = async (p: { id: string; nome: string }) => {
    setPessoaAberta(null);
    try {
      const { data } = await apiClient.post(`/casa/${salaAtual}/olhar`, { para: p.id });
      if (!data?.cruzados) toast({ title: `👀 Você deu uma olhada em ${p.nome}`, description: 'Só a pessoa fica sabendo. Se ela olhar de volta, a Lola avisa os dois.' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível agora.') }); }
  };
  const pagarDrink = async (p: Pessoa, drink: string) => {
    setMostrandoBar(false);
    setPessoaAberta(null);
    try {
      await apiClient.post(`/casa/${salaAtual}/drink`, { para: p.id, drink, ...(recadoDrink.trim() ? { mensagem: recadoDrink.trim() } : {}) });
      setRecadoDrink('');
    } catch (e) {
      const semSaldo = (e as any)?.response?.status === 402;
      toast({
        title: erroDe(e, 'Não foi possível pagar o drink.'),
        variant: 'destructive',
        action: semSaldo ? <ToastAction altText="Comprar tokens" onClick={() => setComprarAberto(true)}>Comprar tokens</ToastAction> : undefined,
      });
      if (semSaldo) setComprarAberto(true);
    }
  };
  // Desafio que esbarrou na falta de tokens: reabre sozinho (com o texto) depois da compra.
  const desafioPendente = useRef<Pessoa | null>(null);
  const abrirProposta = async (p: Pessoa) => {
    setPessoaAberta(null);
    setPropondoPara(p);
    setTextoDesafio('');
    if (sugestoes.length === 0) {
      try { setSugestoes((await apiClient.get('/casa/sugestoes-de-desafio')).data.sugestoes ?? []); } catch { /* sem sugestões */ }
    }
  };
  const enviarProposta = async () => {
    const alvo = propondoPara;
    if (!alvo || !salaAtual) return;
    try {
      await apiClient.post(`/casa/${salaAtual}/propor`, { para: alvo.id, texto: textoDesafio, tokens: tokensDesafio, privado: privadoDesafio });
      setPropondoPara(null);
      toast({ title: `😈 Desafio enviado para ${alvo.nome}`, description: `${tokensDesafio} tokens guardados: só saem se cumprir; se não, voltam pra você.` });
    } catch (e) {
      const semSaldo = (e as any)?.response?.status === 402;
      // Sem tokens: fecha o desafio (o texto fica guardado) e abre a compra por cima.
      if (semSaldo) { desafioPendente.current = alvo; setPropondoPara(null); }
      toast({
        title: semSaldo ? `Faltam tokens: o desafio vale ${tokensDesafio} 🪙` : erroDe(e, 'Não foi possível enviar o desafio.'),
        description: semSaldo ? 'Compre aqui mesmo e mande o desafio de novo (o texto fica guardado).' : undefined,
        variant: 'destructive',
        action: semSaldo ? <ToastAction altText="Comprar tokens" onClick={() => setComprarAberto(true)}>Comprar tokens</ToastAction> : undefined,
      });
      if (semSaldo) setComprarAberto(true);
    }
  };
  const responderProposta = async (aceitar: boolean) => {
    const pr = propostaRecebida;
    setPropostaRecebida(null);
    if (!pr) return;
    try {
      const { data } = await apiClient.post(`/casa/proposta/${pr.id}/responder`, { aceitar });
      if (aceitar) setMeuDesafio({ id: pr.id, texto: data.texto, tokens: data.tokens, privado: data.privado, deNome: data.deNome, prazo: data.prazo });
    } catch (e) { toast({ title: erroDe(e, 'Esse desafio expirou.') }); }
  };
  const cumprirDesafio = () => {
    if (!meuDesafio) return;
    propostaDaCamera.current = meuDesafio.id;
    modoRevelacao.current = false;
    cameraRef.current?.click();
  };

  const brindar = async (de: { id: string }) => {
    try { await apiClient.post(`/casa/${salaAtual}/brindar`, { para: de.id }); } catch { /* ok */ }
  };

  const chamarPraSala = async (p: { id: string; nome: string }, destino: string) => {
    setPessoaAberta(null);
    try {
      await apiClient.post(`/casa/${salaAtual}/chamar-pra-sala`, { para: p.id, destino });
      toast({ title: `🎟️ Convite enviado para ${p.nome}`, description: 'Ele entra sem fila nos próximos 5 minutos.' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível chamar agora.') }); }
  };
  const convidar = async (p: { id: string; nome: string }) => {
    setPessoaAberta(null);
    try {
      await apiClient.post(`/casa/${salaAtual}/convidar`, { para: p.id });
      toast({ title: `Convite enviado para ${p.nome} 🚪`, description: 'Se aceitar, a cabine abre na hora.' });
      return true;
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível chamar agora.'), variant: 'destructive' }); return false; }
  };
  // Os avisos do socket usam as ações mais recentes sem refazer a inscrição.
  const olharRef = useRef(olhar); olharRef.current = olhar;
  const brindarRef = useRef(brindar); brindarRef.current = brindar;
  const convidarRef = useRef(convidar); convidarRef.current = convidar;
  const responderConvite = async (aceitar: boolean) => {
    const c = convite;
    setConvite(null);
    if (!c) return;
    try {
      const { data } = await apiClient.post(`/casa/convite/${c.id}/responder`, { aceitar });
      if (aceitar && data?.cabineId) {
        setMinhasCabines((l) => (l.includes(data.cabineId) ? l : [...l, data.cabineId]));
        setCabineAberta({ id: data.cabineId, modo: 'membro' });
      }
    } catch (e) { toast({ title: erroDe(e, 'Esse convite expirou.') }); }
  };
  useEffect(() => {
    if (!salaAtual) { setCabinesAbertas([]); return; }
    const buscar = () => apiClient.get(`/casa/${salaAtual}/cabines`).then((r) => setCabinesAbertas(r.data.cabines ?? [])).catch(() => {});
    void buscar();
    const t = setInterval(buscar, 15_000);
    return () => clearInterval(t);
  }, [salaAtual, cabineAberta]);
  // Quem da sala tem story que eu ainda não vi (a sala anônima não mostra quem é quem).
  const [comStoryNovo, setComStoryNovo] = useState<Set<string>>(new Set());
  const salaAnonima = !!estado?.sala_anonima;
  useEffect(() => {
    if (!salaAtual || salaAnonima) { setComStoryNovo(new Set()); return; }
    const buscar = () => apiClient.get('/stories').then((r) => {
      const stories = (r.data?.stories ?? []) as { viewed?: boolean; author?: { id?: string } }[];
      setComStoryNovo(new Set(stories.filter((s) => !s.viewed && s.author?.id).map((s) => String(s.author!.id))));
    }).catch(() => {});
    void buscar();
    const t = setInterval(buscar, 120_000);
    return () => clearInterval(t);
  }, [salaAtual, salaAnonima]);

  // Minhas cabines, de qualquer sala: seguem comigo pela Casa até eu fechar ou sair.
  const tirarCabine = useCallback((id: string) => {
    setMinhasCabines((l) => l.filter((x) => x !== id));
    setNaoLidasCabine((n) => { const { [id]: _, ...resto } = n; return resto; });
  }, []);
  // Espiando: dá para pular de cabine em cabine na mesma sala. A que fechou (ou não deixa ver)
  // sai da volta até a pessoa parar de espiar.
  const naoDaParaEspiar = useRef(new Set<string>());
  if (!cabineAberta) naoDaParaEspiar.current.clear();
  const espiaveis = cabinesAbertas.filter((c) => c.aberta !== false && !c.souMembro && !naoDaParaEspiar.current.has(c.id));
  const espiaveisRef = useRef(espiaveis);
  espiaveisRef.current = espiaveis;
  const temOutrasNaCasa = (info?.salas ?? []).some((s) => s.id !== estado?.sala.id && !s.trancada && !s.bloqueadaParaMim && (s.cabines ?? []).some((c) => c.aberta));
  const sairDaCabineAberta = useCallback(() => {
    const atual = cabineAbertaRef.current;
    if (!atual) return;
    if (atual.modo === 'espiar') {
      naoDaParaEspiar.current.add(atual.id);
      const lista = espiaveisRef.current;
      const proxima = lista[(lista.findIndex((c) => c.id === atual.id) + 1) % Math.max(1, lista.length)];
      setCabineAberta(proxima && proxima.id !== atual.id ? { id: proxima.id, modo: 'espiar' } : null);
      return;
    }
    tirarCabine(atual.id);
    setCabineAberta(null);
  }, [tirarCabine]);
  const guardarCabine = useCallback((c: any) => {
    setDadosCabines((d) => ({ ...d, [c.id]: { id: c.id, eu: c.eu ?? null, salaId: c.salaId ?? null, aberta: !!c.aberta, espectadores: c.espectadores ?? 0, membros: c.membros ?? [] } }));
  }, []);
  // Ao entrar ou trocar de sala: procura em todas (ex.: a página foi recarregada).
  const salasDaCasa = (info?.salas ?? []).map((s) => s.id).join(',');
  useEffect(() => {
    if (!salasDaCasa) return;
    let valendo = true;
    void Promise.all(salasDaCasa.split(',').map((id) => apiClient.get(`/casa/${id}/cabines`).then((r) => (r.data.cabines ?? []) as { id: string; souMembro: boolean }[]).catch(() => [])))
      .then((listas) => {
        if (!valendo) return;
        const minhas = listas.flat().filter((c) => c.souMembro).map((c) => c.id);
        if (minhas.length) setMinhasCabines((l) => [...new Set([...l, ...minhas])]);
      });
    return () => { valendo = false; };
  }, [salasDaCasa, salaAtual]);
  // Com a tela aberta a cabine conta como em uso: sem isso, o servidor fechava em 5 min
  // quem voltou para a sala. Quem sai da Casa para de avisar e ela fecha sozinha.
  const idsDasCabines = minhasCabines.join(',');
  useEffect(() => {
    if (!idsDasCabines) return;
    const atualizar = () => {
      for (const id of idsDasCabines.split(',')) {
        void apiClient.post(`/casa/cabine/${id}/estado`)
          .then(({ data }) => { if (data?.cabine?.souMembro) guardarCabine(data.cabine); else tirarCabine(id); })
          .catch((e) => { if ([403, 404, 410].includes((e as any)?.response?.status)) tirarCabine(id); });
      }
    };
    atualizar();
    const t = setInterval(atualizar, 45_000);
    return () => clearInterval(t);
  }, [idsDasCabines, guardarCabine, tirarCabine]);
  useEffect(() => {
    const aoEstado = (d: { cabine?: any }) => { if (d.cabine?.souMembro) { guardarCabine(d.cabine); setMinhasCabines((l) => (l.includes(d.cabine.id) ? l : [...l, d.cabine.id])); } };
    const aoMensagem = (d: { cabineId: string; msg: { tipo?: string; autor?: { id?: string } | null } }) => {
      if (cabineAbertaRef.current?.id === d.cabineId) return;
      const minha = dadosCabinesRef.current[d.cabineId];
      if (!minha || !contaComoNovaNaCabine(d.msg, minha.eu)) return;
      setNaoLidasCabine((n) => ({ ...n, [d.cabineId]: (n[d.cabineId] ?? 0) + 1 }));
    };
    // Reação nova de outra pessoa numa cabine que não está na tela também conta como novidade.
    const aoReacao = (d: { cabineId: string; de?: string; adicionou?: boolean }) => {
      if (!d.adicionou || cabineAbertaRef.current?.id === d.cabineId) return;
      const minha = dadosCabinesRef.current[d.cabineId];
      if (!minha || !d.de || d.de === minha.eu) return;
      setNaoLidasCabine((n) => ({ ...n, [d.cabineId]: (n[d.cabineId] ?? 0) + 1 }));
    };
    const aoFechou = (d: { cabineId: string }) => tirarCabine(d.cabineId);
    on('casa.cabine.estado', aoEstado); on('casa.cabine.mensagem', aoMensagem); on('casa.cabine.reacao', aoReacao); on('casa.cabine.fechou', aoFechou);
    return () => { off('casa.cabine.estado', aoEstado); off('casa.cabine.mensagem', aoMensagem); off('casa.cabine.reacao', aoReacao); off('casa.cabine.fechou', aoFechou); };
  }, [on, off, guardarCabine, tirarCabine]);
  useEffect(() => {
    const id = cabineAberta?.id;
    if (id) setNaoLidasCabine((n) => { if (!n[id]) return n; const { [id]: _, ...resto } = n; return resto; });
  }, [cabineAberta?.id]);
  // A barra de reações aparece embaixo da mensagem: na última da lista, ficaria fora da tela.
  useEffect(() => {
    if (reagindoEm) document.querySelector(`[data-msg-id="${reagindoEm}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [reagindoEm]);
  const responderConviteCabine = async (aceitar: boolean) => {
    const c = conviteCabine;
    setConviteCabine(null);
    if (!c) return;
    try {
      const { data } = await apiClient.post(`/casa/cabine/${c.cabineId}/convite/responder`, { aceitar });
      if (aceitar && data?.cabine) {
        setMinhasCabines((l) => (l.includes(c.cabineId) ? l : [...l, c.cabineId]));
        setCabineAberta({ id: c.cabineId, modo: 'membro' });
      }
    } catch (e) { toast({ title: erroDe(e, 'Esse convite expirou.') }); }
  };
  const revelar = async () => {
    if (!salaAtual || !window.confirm('Revelar seu nome e sua foto para a sala? Não dá para voltar a ser anônimo nesta noite.')) return;
    try {
      await apiClient.post(`/casa/${salaAtual}/revelar`);
      setEstado((e) => e ? { ...e, eu: { ...e.eu, revelado: true } } : e);
    } catch { /* ok */ }
  };
  const denunciar = async (p: { id: string; nome: string }) => {
    const motivo = window.prompt(`Denunciar ${p.nome}: o que aconteceu? (vai direto para a equipe)`);
    if (motivo === null) return;
    setPessoaAberta(null);
    try {
      await apiClient.post(`/casa/${salaAtual}/denunciar`, { para: p.id, motivo });
      toast({ title: '🚩 Denúncia enviada', description: 'A equipe recebeu agora mesmo. Obrigado por cuidar da Casa.' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível denunciar agora.') }); }
  };
  const tirarDaCasa = async (p: { id: string; nome: string }) => {
    if (!window.confirm(`Tirar ${p.nome} da Casa nesta noite?`)) return;
    setPessoaAberta(null);
    try { await apiClient.post(`/casa/${salaAtual}/expulsar`, { para: p.id }); toast({ title: `${p.nome} foi retirado(a) da Casa` }); }
    catch (e) { toast({ title: erroDe(e, 'Não foi possível.') }); }
  };
  const bater = async (p: { id: string; nome: string }) => {
    setPessoaAberta(null);
    try {
      await apiClient.post(`/casa/${salaAtual}/bater`, { para: p.id });
      toast({ title: `🕳️ Você bateu na parede de ${p.nome}`, description: 'A pessoa não sabe quem foi. Se quiser, ela te chama.' });
    } catch (e) { toast({ title: erroDe(e, 'Não foi possível agora.') }); }
  };

  // 04/12/2026: o botão daqui dizia "(teste)" mas abria para todo mundo. Agora é o
  // teste invisível (só admins veem, ninguém é avisado); abrir para todos fica no Gerenciar.
  const abrirAgora = async (minutos: number) => {
    try { await apiClient.post('/casa/abrir-agora', minutos > 0 ? { minutos, teste: true } : { minutos }); await carregar(); }
    catch (e) { toast({ title: erroDe(e, 'Falhou.'), variant: 'destructive' }); }
  };

  // "Fulano e Beltrano foram pra cabine": atalhos para espiar ou pedir para entrar.
  // Só funciona com a porta aberta (é o combinado da cabine); fechada, avisa.
  const AcoesDaCabineAnunciada = ({ texto }: { texto: string }) => {
    // Nome de casal pode ter " e " ("Danny e Gutty"): procura a cabine cujos membros aparecem todos no aviso.
    const acharCabine = () => cabinesAbertas.find((c) => !c.souMembro && c.membros.length > 0 && c.membros.every((mb) => texto.includes(mb.nome)));
    const fechada = () => toast({ title: 'A porta dessa cabine está fechada 🔒', description: 'Dá para bater na porta (pedir pra entrar). Espiar, só quando eles abrirem.' });
    return (
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button type="button" className="rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/50"
          onClick={() => { const c = acharCabine(); if (soOlhando) abrirOferta(); else if (c && c.aberta !== false) void espiarCabine(c.id); else if (c) fechada(); else toast({ title: 'Essa cabine já fechou 🌙' }); }}>👀 Espiar</button>
        <button type="button" className="rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/50"
          onClick={async () => {
            if (soOlhando) { abrirOferta(); return; }
            const c = acharCabine();
            if (!c) { toast({ title: 'Essa cabine já fechou 🌙' }); return; }
            try {
              const aberta = c.aberta !== false;
              if (aberta) await apiClient.post(`/casa/cabine/${c.id}/espiar`);
              await apiClient.post(`/casa/cabine/${c.id}/pedir`);
              toast({ title: aberta ? '🙋 Pedido enviado' : '🚪 Você bateu na porta', description: 'Você entra se todos lá dentro concordarem.' });
              if (aberta) setCabineAberta({ id: c.id, modo: 'espiar' });
            } catch (e) { toast({ title: erroDe(e, 'Não deu para pedir agora.'), variant: 'destructive' }); }
          }}>🙋 Pedir pra entrar</button>
      </div>
    );
  };

  // Reações safadas + responder, embaixo de cada mensagem.
  const meuId = estado?.eu.idPublico ?? user?.id ?? '';
  // "· Casal · Fortaleza": a cidade só vem de quem é do mesmo estado e ainda está na sala.
  const detalheDoAutor = (autor?: { id: string; cat: Categoria; cidade?: string | null }) => {
    if (!autor) return '';
    const cidade = estado?.presentes.find((x) => x.id === autor.id)?.cidade ?? autor.cidade;
    return `· ${ROTULO_CAT[autor.cat]}${cidade ? ` · ${cidade}` : ''}`;
  };
  const AcoesDaMsg = ({ m }: { m: Msg }) => {
    if (m.reservada) return null;
    const promotor = m.tipo === 'promotor' || !!m.autor?.id.startsWith('promotor:');
    const reacoes = Object.entries(m.reacoes ?? {}).filter(([, ids]) => ids.length > 0);
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {reacoes.map(([emoji, ids]) => (
          <button key={emoji} type="button" onClick={() => void reagir(m, emoji)}
            className={cn('rounded-full px-1.5 py-0.5 text-[11px]', ids.includes(meuId) ? 'bg-fuchsia-600/60 ring-1 ring-fuchsia-300' : 'bg-black/30')}>
            {emoji} {ids.length}
          </button>
        ))}
        {estado?.eu.podeFalar && (
          <>
            <button type="button" onClick={() => setReagindoEm(reagindoEm === m.id ? null : m.id)} className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-white" aria-label="Reagir">😈+</button>
            {!promotor && <button type="button" onClick={() => setRespondendo(m)} className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-white"
              aria-label={m.tipo === 'lola' ? 'Responder a Lola' : m.tipo === 'anfitriao' ? 'Responder ao casal' : 'Responder'}>
              ↩️
            </button>}
            {(m.tipo === 'pessoa' || m.tipo === 'midia') && m.autor?.id === meuId && (
              <button type="button" onClick={() => void apagarMinha(m)} aria-label="Apagar" className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-rose-300">🗑️</button>
            )}
          </>
        )}
        {reagindoEm === m.id && (
          <div className="flex w-full flex-wrap gap-1 pt-1">
            {REACOES.map((e) => (
              <button key={e} type="button" onClick={() => void reagir(m, e)} className="rounded-full bg-white/10 px-2 py-1 text-base hover:scale-110">{e}</button>
            ))}
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    const id = abrirPessoaDepois.current;
    if (!id || !estado) return;
    const p = estado.presentes.find((x) => x.id === id);
    if (p) { abrirPessoaDepois.current = null; setPessoaAberta(p); }
  }, [estado]);
  const agirCom = async (salaId: string, pessoaId: string) => {
    abrirPessoaDepois.current = pessoaId;
    if (estado?.sala.id === salaId) {
      const p = estado.presentes.find((x) => x.id === pessoaId);
      if (p) { abrirPessoaDepois.current = null; setPessoaAberta(p); }
      return;
    }
    const s = info?.salas?.find((x) => x.id === salaId);
    if (s?.lotadaParaMim) { abrirPessoaDepois.current = null; void entrarNaFila(salaId); return; }
    await entrar(salaId);
  };
  // Sala atual montada para o fundo 3D: gente e falas vêm do próprio chat (ao vivo).
  const salaDoFundo = (() => {
    if (!estado || !fundo3D) return null;
    const base = info?.salas?.find((x) => x.id === estado.sala.id);
    const agora = Date.now();
    const falas = new Map<string, string>();
    for (const m of estado.mensagens) {
      if (m.tipo === 'pessoa' && m.autor?.id && m.texto?.trim() && agora - Date.parse(m.criadoEm) < 90_000) {
        const t = m.texto.trim();
        falas.set(m.autor.id, t.length > 70 ? `${t.slice(0, 69)}…` : t);
      }
    }
    return {
      id: estado.sala.id, nome: estado.sala.nome, emoji: estado.sala.emoji, total: estado.presentes.length, espiando: estado.espiando,
      fundo: estado.sala.fundo ?? base?.fundo ?? null, cabines: base?.cabines ?? [],
      presentes: estado.presentes.slice(0, 12).map((x) => ({ id: x.id, nome: x.nome, avatar: x.avatar, cat: x.cat, querBrincar: x.querBrincar, pulseira: x.pulseira ?? null, fala: falas.get(x.id) ?? null })),
    };
  })();

  // Dentro de uma sala, a página d'A Casa atrás não rola nem aparece. No iPhone,
  // abrir/fechar o teclado rolava a página de trás e o ranking surgia embaixo do
  // chat (15/11/2026). Também para o mapa 3D de desenhar escondido.
  const dentroDaSala = !!estado;
  const teclado = useTeclado();
  useEffect(() => {
    if (!dentroDaSala) return;
    const html = document.documentElement, body = document.body;
    const antes = { html: html.style.overflow, body: body.style.overflow };
    html.style.overflow = 'hidden'; body.style.overflow = 'hidden';
    const t = setTimeout(acertarTelaNoIos, 350);
    return () => { clearTimeout(t); html.style.overflow = antes.html; body.style.overflow = antes.body; };
  }, [dentroDaSala]);

  // ─── Sala ────────────────────────────────────────────────────────────────
  const sala = estado && createPortal(
    <>
    <FundoAteABorda className={cn('z-[9989]', temaDaSala(estado.sala.id).fundo)}>
      <CenaDaSala salaId={estado.sala.id} foto={estado.sala.fundo} />
    </FundoAteABorda>
    <div
      className="fixed inset-0 z-[9990] flex flex-col overflow-hidden text-white"
      style={teclado.estilo ?? { paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Sala com foto configurada pelo admin: a foto é o fundo, o 3D não a cobre. */}
      {salaDoFundo && !estado.sala.fundo && (
        <div className="pointer-events-none absolute inset-0 opacity-45" style={{ zIndex: -5 }} aria-hidden="true">
          <Suspense fallback={null}><FundoDaSala3D sala={salaDoFundo} /></Suspense>
        </div>
      )}
      {porDentro && info?.salas?.length ? (
        <div className="fixed inset-0 z-[9994] overflow-y-auto bg-zinc-950 px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.75rem+env(safe-area-inset-top,0px))]" role="dialog" aria-modal="true" aria-label="A Casa por dentro">
          <div className="mx-auto max-w-lg space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-fuchsia-200">🎮 A Casa por dentro</p>
              <button type="button" onClick={() => setPorDentro(false)} className="rounded-full border border-white/20 px-3 py-1 text-xs">✕ Voltar ao chat</button>
            </div>
            <Suspense fallback={<p className="py-10 text-center text-sm text-white/60">Carregando…</p>}>
              <SalaoPorDentro
                salas={info.salas}
                salaInicial={estado.sala.id}
                salaAtual={estado.sala.id}
                fechadas={info.cabinesFechadas ?? []}
                pedindo={pedindoCabine}
                onPedir={(id) => { const c = (info.cabinesFechadas ?? []).find((x) => x.id === id); if (c) void pedirCabineFechada(c); }}
                onVerPerfil={(id) => { setPorDentro(false); setPerfilAberto(id); }}
                onAgirCom={(salaId, pessoaId) => { setPorDentro(false); void agirCom(salaId, pessoaId); }}
                onEntrarChamando={async (id, nome) => { setPorDentro(false); if (id !== estado.sala.id) await entrar(id); setTexto(`@${nome} `); }}
                onEntrar={(id) => { setPorDentro(false); if (id !== estado.sala.id) void entrar(id); }}
                onEspiar={async (salaId, cabineId) => { setPorDentro(false); await espiarCabine(cabineId, salaId); }}
              />
            </Suspense>
          </div>
        </div>
      ) : null}
      {/* Luz de boate: dois focos neon que passeiam devagar pelo fundo. */}
      <style>{`
        @keyframes nsFoco1 { 0%,100% { transform: translate(-30%, -10%); } 50% { transform: translate(40%, 30%); } }
        @keyframes nsFoco2 { 0%,100% { transform: translate(40%, 60%); } 50% { transform: translate(-20%, 10%); } }
      `}</style>
      <div className={cn('pointer-events-none absolute -left-20 top-0 h-80 w-80 rounded-full blur-3xl', temaDaSala(estado.sala.id).foco1)} style={{ animation: 'nsFoco1 14s ease-in-out infinite' }} />
      <div className={cn('pointer-events-none absolute -right-20 top-1/3 h-80 w-80 rounded-full blur-3xl', temaDaSala(estado.sala.id).foco2)} style={{ animation: 'nsFoco2 18s ease-in-out infinite' }} />

      <div className="relative flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-white/10 px-3 pb-2 pt-2">
        <button type="button" onClick={() => void sair()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sair da sala">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{estado.sala.emoji} {estado.sala.nome}</p>
          <p className="text-[11px] text-white/60">
            {estado.presentes.length} na sala{estado.espiando > 0 ? ` · ${estado.espiando} espiando 👀` : ''}
          </p>
        </div>
        <RadioDaCasa compacto />
        {/* 🎮 e 🎬: no celular descem para a linha de ícones (20/11/2026: na
            primeira linha espremiam o nome da sala até sumir em 375 px). */}
        {botoesDaVisao('hidden sm:block')}
        {/* Ícones: no celular descem para uma 2ª linha, para o nome da sala não sumir. */}
        {/* Uma linha só (13/11/2026): o convite por extenso jogava 🔔🏆⚪ para uma
            3ª linha e roubava espaço do chat. Se não couber, rola para o lado. */}
        <div className="order-last flex w-full min-w-0 flex-nowrap items-center justify-between gap-1.5 overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0 sm:order-none sm:w-auto sm:justify-end">
        {botoesDaVisao('sm:hidden')}
        {estado.sala_anonima && estado.eu.podeFalar && !estado.eu.revelado && (
          <button type="button" onClick={() => void revelar()} className="rounded-full border border-white/20 px-2 py-1.5 text-xs" title="Revelar quem sou">🎭</button>
        )}
        <button type="button" className="shrink-0 whitespace-nowrap rounded-full border border-white/20 px-3 py-1.5 text-xs" title="Convide amigos e ganhe tokens" onClick={() => setConviteAmigos('botao')} aria-label="Convidar">➕<span className="hidden sm:inline"> Convidar</span></button>
        {minhasCabines.length > 0 && (
          <button type="button" onClick={() => setListaDeCabines(true)} className="relative rounded-full border border-rose-400/60 bg-rose-600/30 px-2 py-1.5 text-xs" aria-label="Minhas cabines" title="Minhas cabines">
            🚪
            {Object.keys(naoLidasCabine).some((id) => minhasCabines.includes(id)) && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-black" aria-label="Mensagem nova na cabine" />
            )}
          </button>
        )}
        {estado.podeExibir && !noAr && !estado.exibicoes?.some((x) => x.minha) && temCameraAoVivo() && (
          <button type="button" onClick={() => setQuerExibir(true)} aria-label="Me exibir ao vivo" title="Me exibir ao vivo para a sala"
            className="shrink-0 whitespace-nowrap rounded-full bg-gradient-to-r from-red-600 to-fuchsia-600 px-2.5 py-1.5 text-xs font-bold active:scale-95">🎥 Me exibir</button>
        )}
        <TokenBadge semLink />
        <button type="button" onClick={() => setFeedbackAberto(true)} className="rounded-full border border-white/20 px-2 py-1.5 text-xs" aria-label="Sugestões para a equipe" title="Sugestões para a equipe (ninguém da sala vê)">💡</button>
        <button
          type="button"
          onClick={() => { setAvisosAbertos(true); setNaoLidas(0); }}
          className={cn('relative rounded-full border px-2 py-1.5 text-xs', naoLidas > 0 ? 'border-rose-400 bg-rose-500/20' : 'border-white/20')}
          aria-label="Avisos da Casa" title="Seus avisos na Casa"
        >
          🔔
          {naoLidas > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold">{naoLidas > 9 ? '9+' : naoLidas}</span>}
        </button>
        <button type="button" onClick={() => setRankingAberto(true)} className="rounded-full border border-white/20 px-2 py-1.5 text-xs" aria-label="Ranking" title="Ranking da Casa">🏆</button>
        {estado.eu.podeFalar && (
          <button
            type="button"
            onClick={() => setEscolhendoPulseira(true)}
            className="rounded-full border border-white/20 px-2 py-1.5 text-xs"
            aria-label="Trocar pulseira"
            title="Sua pulseira da noite"
          >
            {corDaPulseira(estado.eu.pulseira)?.emoji ?? '⚪'}
          </button>
        )}
        {estado.eu.podePausar && (() => {
          const pausada = !!estado.eu.pausaAte && estado.eu.pausaAte > Date.now();
          return (
            <button
              type="button"
              onClick={() => void alternarPausa()}
              className={cn('rounded-full border px-2 py-1.5 text-xs', pausada ? 'border-amber-300 bg-amber-500/25 text-amber-100' : 'border-white/20')}
              aria-label={pausada ? 'Voltar a receber abordagens' : 'Pausar abordagens de homens por 15 minutos'}
              title={pausada ? 'Abordagens pausadas: toque para voltar a receber' : 'Pausar abordagens de homens (15 min)'}
              data-testid="pausar-abordagens"
            >
              {pausada ? '🤫 Pausada' : '🤫 Pausar'}
            </button>
          );
        })()}
        </div>
        {estado.eu.podeFalar && estado.eu.pulseira !== 'vermelha' && (
          <button
            type="button"
            onClick={() => void alternarBrincar()}
            className={cn('rounded-full px-3 py-1.5 text-xs font-semibold transition',
              estado.eu.querBrincar ? 'bg-rose-600 text-white' : 'border border-white/30 text-white/80')}
          >
            {estado.eu.querBrincar ? '🔥 Brincando' : 'Quero brincar'}
          </button>
        )}
      </div>


      <BarraDasSalas salas={(info?.salas ?? []).map((s) => (s.id === estado.sala.id ? { ...s, aoVivo: estado.exibicoes?.length ?? 0 } : s))} atual={estado.sala.id} entrando={entrando} onEntrar={(id) => void entrar(id)} />
      {!videoNaSala && <ResumoDasCabines total={contagemCabines.total} abertas={contagemCabines.abertas} onAbrir={() => { setCabinesDaCasaAberto(true); void carregar(); }} />}

      {/* Quem está na sala: toque para ver o perfil ou chamar pra cabine. */}
      <div className={cn('flex shrink-0 gap-3 overflow-x-auto border-b border-white/10 px-3 py-2.5 [scrollbar-width:none]', videoNaSala && 'hidden')}>
        {estado.presentes.length === 0 && <p className="py-2 text-xs text-white/60">Ninguém falando ainda. Seja o primeiro 😉</p>}
        {[...estado.presentes].sort((a, b) => Number(!!a.ausente) - Number(!!b.ausente) || Number(!!b.combina) - Number(!!a.combina)).map((p) => (
          <button key={p.id} type="button" onClick={() => setPessoaAberta(p)} className={cn('flex w-14 shrink-0 flex-col items-center gap-1', p.ausente && 'opacity-45 grayscale')} title={p.ausente ? `${p.nome} saiu um pouquinho e volta já` : undefined}>
            <div className="relative">
              <Avatar p={p} tamanho="h-11 w-11" comStory={comStoryNovo.has(p.id)} />
              {p.ausente ? <span className="absolute -bottom-1 -right-1 text-xs">💤</span> : p.pausada ? <span className="absolute -bottom-1 -right-1 text-xs" title="Pausou as abordagens por uns minutos">🤫</span> : p.querBrincar && <span className="absolute -bottom-1 -right-1 text-xs">🔥</span>}
              {p.rei && <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-sm">👑</span>}
              {p.combina && !p.ausente && <span className="absolute -left-1.5 -top-1.5 text-sm drop-shadow" title="Combina com o que você quer hoje">💞</span>}
              {/* O servidor só manda a cidade de quem é do mesmo estado: 📍 = perto de você. */}
              {p.cidade && !p.ausente && p.id !== estado.eu.idPublico && <span className="absolute -right-1 -top-1 rounded-full bg-emerald-600 px-1 text-[9px] leading-4 ring-2 ring-zinc-950" title="Do mesmo estado que você">📍</span>}
              {p.pulseira && <span className={cn('absolute -bottom-0.5 -left-0.5 h-3 w-3 rounded-full ring-2 ring-zinc-950', corDaPulseira(p.pulseira)?.classe)} />}
            </div>
            <span className="w-full truncate text-center text-[10px] text-white/80">{p.nome}</span>
            <span className="-mt-1 w-full truncate text-center text-[9px] text-white/60">{p.ausente ? 'volta já' : ROTULO_CAT[p.cat]}</span>
            {/* O servidor só manda a cidade de quem é do mesmo estado que eu. */}
            {p.cidade && <span className="-mt-1 w-full truncate text-center text-[9px] font-semibold text-emerald-300">📍 {p.cidade}</span>}
          </button>
        ))}
      </div>

      {/* Sala vazia (28/11/2026): em 27/11 um perfil de Portugal escreveu "só vejo eu na sala"
          (a noite de Portugal teve 4 pessoas). Explica o que fazer em vez de parecer quebrado. */}
      {estado.presentes.filter((x) => x.id !== estado.eu.idPublico && !x.ausente).length === 0 && (
        <div className="border-b border-white/10 bg-white/5 px-3 py-2 text-xs text-white/85" data-testid="sala-vazia">
          {info?.noitePortugal ? (
            <>🥂 <b>Por enquanto só você por aqui.</b> A noite de Portugal está a começar: chame alguém pelo ➕ Convidar.
              {' '}{(() => {
                try {
                  // 22h de Brasília no relógio de Lisboa (01h no inverno, 02h no verão).
                  const hoje = new Date();
                  const ref = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate(), 25, 0, 0));
                  const hora = ref.toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });
                  return <>Às <b>{hora}</b> (Lisboa) abre a noite do Brasil, com muito mais gente, e você também pode entrar.</>;
                } catch { return null; }
              })()}</>
          ) : (
            <>😉 <b>Por enquanto só você nesta sala.</b> Veja quem está nas outras salas na barra acima ou chame alguém pelo ➕ Convidar.</>
          )}
        </div>
      )}

      {/* As minhas ficam no ícone 🚪 do topo; aqui só as de porta aberta para espiar. */}
      {!videoNaSala && cabinesAbertas.some((c) => c.aberta !== false && !c.souMembro) && (
        <div className="relative flex gap-2 overflow-x-auto border-b border-white/10 px-3 py-2 [scrollbar-width:none]">
          {cabinesAbertas.filter((c) => c.aberta !== false && !c.souMembro).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void espiarCabine(c.id)}
              className="flex shrink-0 items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs"
            >
              <span>👀 Espiar</span>
              <span className="max-w-[140px] truncate text-white/80">{c.membros.map((m) => m.nome).join(' & ')}</span>
              {c.espectadores > 0 && <span className="text-white/60">· {c.espectadores} 👀</span>}
            </button>
          ))}
        </div>
      )}

      <div ref={setLugarDoVivo} className="contents" />

      {/* Desafio do momento: fica fixo no topo enquanto a conversa corre embaixo. */}
      {estado.jogo && !jogosDispensados.includes(estado.jogo.id)
        && !((estado.jogo.tipo === 'enquete' || estado.jogo.tipo === 'eu_nunca' || estado.jogo.tipo === 'quiz') && estado.jogo.meuVoto != null) && (
        (estado.jogo.souAlvo || estado.jogo.souParte || jogoExpandido === estado.jogo.id) ? (
        <div className="relative">
          <CartaoDoJogo jogo={estado.jogo} podeFalar={estado.eu.podeFalar} onJogar={(v) => void jogar(v)} onCamera={() => abrirCamera(false)} onPrecisaAssinar={abrirOferta} comFechar />
          <div className="absolute right-5 top-4 flex gap-1">
            {!estado.jogo.souAlvo && !estado.jogo.souParte && (
              <button type="button" aria-label="Recolher" onClick={() => setJogoExpandido(null)}
                className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] text-white/80 hover:bg-black/60">Recolher ▴</button>
            )}
            <button type="button" aria-label="Dispensar"
              onClick={() => { const id = estado.jogo?.id; if (id) setJogosDispensados((l) => [...l, id]); }}
              className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] text-white/80 hover:bg-black/60">✕</button>
          </div>
        </div>
        ) : (
          <button type="button" onClick={() => setJogoExpandido(estado.jogo!.id)}
            className="mx-3 my-1.5 flex items-center gap-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-950/70 px-3 py-2 text-left text-xs shadow">
            <span className="shrink-0 font-semibold text-fuchsia-200">{TITULO_JOGO[estado.jogo.tipo]}</span>
            <span className="min-w-0 flex-1 truncate text-white/80">{estado.jogo.texto ?? ''}</span>
            <span className="shrink-0 rounded-full bg-fuchsia-600 px-2 py-0.5 font-bold">Abrir ▾</span>
          </button>
        )
      )}

      {meuDesafio && segundosMeuDesafio > 0 && (
        <div className="relative mx-3 mb-2 rounded-2xl border border-amber-400/50 bg-amber-500/15 p-3">
          <p className="text-xs font-semibold text-amber-200">😈 Desafio de {meuDesafio.deNome} · {meuDesafio.tokens} tokens{meuDesafio.privado ? ' · 🤫 só pra ele(a)' : ''}</p>
          <p className="my-1 text-sm">{meuDesafio.texto}</p>
          <div className="flex items-center gap-2">
            <Button size="sm" className="flex-1 bg-amber-500 text-black hover:bg-amber-400" onClick={cumprirDesafio}>
              <Camera className="mr-1.5 h-4 w-4" />Cumprir agora
            </Button>
            <span className="text-xs tabular-nums text-amber-100">{Math.floor(segundosMeuDesafio / 60)}:{String(segundosMeuDesafio % 60).padStart(2, '0')}</span>
          </div>
        </div>
      )}

      {/* Com a faixa "Respondendo" aberta, sobra espaço embaixo para ela não cobrir a última mensagem. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
      {(() => {
        const nomes = [...new Set(faixa.filter((x) => x.tipo === 'chegada').map((x) => x.nome))];
        const pulseira = faixa.filter((x) => x.tipo === 'pulseira').at(-1);
        if (nomes.length === 0 && !pulseira) return null;
        const chegada = nomes.length === 0 ? null
          : `👋 ${nomes.length <= 2 ? nomes.join(' e ') : `${nomes[0]}, ${nomes[1]} e mais ${nomes.length - 2}`} ${nomes.length === 1 ? 'chegou' : 'chegaram'}`;
        return (
          <div className="pointer-events-none absolute inset-x-0 top-1.5 z-20 flex flex-col items-center gap-1 px-3">
            {chegada && <span className="max-w-full truncate rounded-full bg-black/70 px-3 py-1 text-[11px] text-white/85 ring-1 ring-white/10 backdrop-blur">{chegada}</span>}
            {pulseira?.texto && <span className="max-w-full truncate rounded-full bg-black/70 px-3 py-1 text-[11px] text-white/75 ring-1 ring-white/10 backdrop-blur">{pulseira.texto}</span>}
          </div>
        );
      })()}
      <div ref={rolagem.listaRef} onScroll={rolagem.aoRolar} className={cn('relative min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3', respondendo && 'pb-16')}>
        {estado.mensagens.map((m) => (
          <Fragment key={m.id}>
          {rolagem.marcador === m.id && <LinhaNaoLidas />}
          <ArrastaParaResponder data-msg-id={m.id} ativo={!!estado.eu.podeFalar && m.tipo !== 'sistema' && m.tipo !== 'promotor' && !m.autor?.id.startsWith('promotor:')} destacada={rolagem.destacada === m.id} onResponder={() => setRespondendo(m)} onSegurar={() => setReagindoEm(m.id)}>
          {m.tipo === 'sistema' ? (
          <p key={m.id} className="text-center text-[11px] text-white/45">{m.texto}</p>
        ) : m.tipo === 'midia' ? (
          <div key={m.id} className="flex items-start gap-2">
            {m.autor && <button type="button" onClick={() => abrirAutor(m.autor)} aria-label={`Abrir ${m.autor.nome}`}><Avatar p={m.autor} tamanho="h-7 w-7" comStory={comStoryNovo.has(m.autor.id)} /></button>}
            <div className="min-w-0">
              <button type="button" onClick={() => abrirAutor(m.autor)} className="block text-left text-[11px] font-semibold text-white/70 hover:text-fuchsia-300 hover:underline">{m.autor?.nome} <span className="font-normal text-white/40">{detalheDoAutor(m.autor)}</span></button>
              {(() => {
                const minha = m.autor?.id === (estado.eu.idPublico ?? user?.id);
                const vista = estado.midiasVistas.includes(m.id);
                return (
                  <>
                  <p className="text-[11px] text-white/60">{m.texto}</p>
                  {m.legenda && <p className="break-words text-sm">{m.legenda}</p>}
                  {m.midia?.livre ? (
                    !estado.eu.podeFalar ? (
                      <button type="button" onClick={abrirOferta} className="mt-0.5 rounded-2xl bg-white/10 px-3 py-2 text-sm font-semibold">🔒 Assine para ver</button>
                    ) : urlsLivres[m.id] ? (
                      <button type="button" onClick={() => { setComentarioMidia(''); setVendo({ ...urlsLivres[m.id], msg: m }); }} className="relative mt-1 block overflow-hidden rounded-2xl">
                        {/* #t=0.1 faz o iPhone mostrar o primeiro quadro (sem isso o vídeo fica em branco);
                            fundo e ▶ garantem que apareça algo mesmo se o aparelho não gerar a prévia. */}
                        {urlsLivres[m.id].mime?.startsWith('video/') ? (
                          <>
                            <video src={`${resolveServerUrl(urlsLivres[m.id].url)}#t=0.1`} muted playsInline preload="metadata" className="block max-h-56 min-h-28 min-w-36 max-w-[220px] bg-black/50 object-cover" />
                            <span className="absolute inset-0 flex items-center justify-center">
                              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 pl-1 text-xl">▶</span>
                            </span>
                          </>
                        ) : <img src={resolveServerUrl(urlsLivres[m.id].url)} alt="" draggable={false} className="max-h-56 max-w-[220px] object-cover" />}
                      </button>
                    ) : (
                      <button type="button" onClick={() => void carregarLivre(m)} className="mt-0.5 rounded-2xl bg-white/10 px-3 py-2 text-sm">{m.midia.tipo === 'video' ? '🎥' : '📸'} Ver</button>
                    )
                  ) : (
                  <button
                    type="button"
                    disabled={minha || vista}
                    onClick={() => (estado.eu.podeFalar ? void verMidia(m) : abrirOferta())}
                    className={cn('mt-0.5 flex items-center gap-2 rounded-2xl px-3 py-2 text-sm',
                      minha || vista ? 'bg-white/5 text-white/50' : 'bg-gradient-to-r from-rose-600 to-fuchsia-600 font-semibold')}
                  >
                    {m.midia?.tipo === 'video' ? '🎥' : '📸'}
                    {minha ? 'Você enviou · visualização única' : vista ? 'Aberta' : !estado.eu.podeFalar ? 'Assine para ver' : 'Toque para ver (1 vez)'}
                  </button>
                  )}
                  <AcoesDaMsg m={m} />
                  </>
                );
              })()}
            </div>
          </div>
        ) : m.tipo === 'promotor' ? (
          // Promotores conversam entre eles e recebem reações dos participantes.
          <div key={m.id} className="flex items-start gap-2">
            {m.autor && <Avatar p={m.autor} tamanho="h-7 w-7" />}
            <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-3 py-1.5">
              <p className="text-[11px] font-semibold text-white/80">
                {m.autor?.nome} <span className="font-normal text-white/40">{detalheDoAutor(m.autor)}</span>
              </p>
              {m.resposta && <Citacao nome={m.resposta.nome} trecho={m.resposta.trecho} onIr={() => irParaCitada(m.resposta!.id)} className="border-amber-300/50 bg-black/20 text-white/70" />}
              <p className="whitespace-pre-line break-words text-sm leading-snug"><TextoComMencoes texto={m.texto} nomes={[...nomesNaSala, ...nomesDosPromotores]} meuNome={meuNomeNaSala} /></p>
              <AcoesDaMsg m={m} />
            </div>
          </div>
        ) : m.tipo === 'anfitriao' ? (
          <div key={m.id} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-gradient-to-br from-amber-600 to-orange-700 px-3 py-2 shadow">
            <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-100">💑 Léo & Bia · casal anfitrião (IA)</p>
            {m.resposta && (
              <Citacao nome={m.resposta.nome} trecho={m.resposta.trecho} onIr={() => irParaCitada(m.resposta!.id)} className="border-white/60 bg-black/20 text-white/80" />
            )}
            <p className="whitespace-pre-line text-sm leading-snug">{m.texto}</p>
            <AcoesDaMsg m={m} />
          </div>
        ) : m.tipo === 'lola' ? (
          <div key={m.id} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-gradient-to-br from-fuchsia-700 to-rose-700 px-3 py-2 shadow">
            <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-fuchsia-100">💋 Lola · {m.reservada ? 'recado reservado' : 'anfitriã IA'}</p>
            {m.resposta && (
              <Citacao nome={m.resposta.nome} trecho={m.resposta.trecho} onIr={() => irParaCitada(m.resposta!.id)} className="border-white/60 bg-black/20 text-white/80" />
            )}
            <p className="whitespace-pre-line text-sm leading-snug"><TextoComMencoes texto={m.texto} nomes={nomesNaSala} meuNome={meuNomeNaSala} /></p>
            {estado.eu.podeFalar && /foram pra cabine|com a porta aberta/.test(m.texto) && <AcoesDaCabineAnunciada texto={m.texto} />}
            {m.jogoId && estado.jogo?.id === m.jogoId && (
              <div className="-mx-3 mt-1">
                <CartaoDoJogo jogo={estado.jogo} podeFalar={estado.eu.podeFalar} onJogar={(v) => void jogar(v)} onCamera={() => abrirCamera(false)} onPrecisaAssinar={abrirOferta} />
              </div>
            )}
            {/* Quebra-gelo (só quem chegou calado vê): tocar manda a resposta na sala. */}
            {m.opcoes && m.opcoes.length > 0 && estado.eu.podeFalar && !respondidas.has(m.id) && (
              <div className="mt-2 flex flex-col gap-1.5">
                {m.opcoes.map((o) => (
                  <button key={o} type="button" onClick={() => { setRespondidas((r) => new Set(r).add(m.id)); void enviar(o); }}
                    className="rounded-xl bg-white/15 px-3 py-2 text-left text-sm font-medium text-white hover:bg-white/25 active:scale-[0.98]">
                    {o}
                  </button>
                ))}
                {(() => {
                  const alvo = m.sugerir ? estado.presentes.find((x) => x.id === m.sugerir!.id) : null;
                  return alvo ? (
                    <button type="button" onClick={() => { setRespondidas((r) => new Set(r).add(m.id)); setPessoaAberta(alvo); }}
                      className="rounded-xl bg-fuchsia-500/30 px-3 py-2 text-left text-sm font-semibold text-white ring-1 ring-fuchsia-300/40 hover:bg-fuchsia-500/40 active:scale-[0.98]">
                      🍸 Manda um drink pra {alvo.nome}
                    </button>
                  ) : null;
                })()}
              </div>
            )}
            <AcoesDaMsg m={m} />
          </div>
        ) : (
          <div key={m.id} className="flex items-start gap-2">
            {m.autor && <button type="button" onClick={() => abrirAutor(m.autor)} aria-label={`Abrir ${m.autor.nome}`}><Avatar p={m.autor} tamanho="h-7 w-7" comStory={comStoryNovo.has(m.autor.id)} /></button>}
            <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-3 py-1.5">
              <button type="button" onClick={() => abrirAutor(m.autor)} className="text-left text-[11px] font-semibold text-white/70 hover:text-fuchsia-300 hover:underline">{m.autor?.nome} <span className="font-normal text-white/40">{detalheDoAutor(m.autor)}</span></button>
              {m.resposta && (
                <Citacao nome={m.resposta.nome} trecho={m.resposta.trecho} onIr={() => irParaCitada(m.resposta!.id)} className="border-fuchsia-400 bg-black/30 text-white/60" nomeClassName="text-fuchsia-300" />
              )}
              <p className="break-words text-sm"><TextoComMencoes texto={m.texto} nomes={nomesNaSala} meuNome={meuNomeNaSala} /></p>
              <AcoesDaMsg m={m} />
            </div>
          </div>
        )}
          </ArrastaParaResponder>
          </Fragment>
        ))}
        <div ref={fimDaLista} />
      </div>
      <BotoesDeNovas
        noFim={rolagem.noFim} novas={rolagem.novas} mencao={rolagem.mencao}
        onFim={() => rolagem.irParaFim(true)}
        onMencao={() => { const id = rolagem.mencao; rolagem.setMencao(null); if (id) irParaCitada(id); }}
      />
      </div>


      {estado.eu.podeFalar && segundosRevelacao > 0 && (
        <button
          type="button"
          onClick={() => abrirCamera(true)}
          className="mx-3 mb-1 flex items-center justify-between rounded-xl bg-amber-500/20 px-3 py-2 text-left text-xs text-amber-100"
        >
          <span>👀 <b>Revelação liberada:</b> mande uma foto extra; quem abrir paga 5 tokens pra você</span>
          <span className="tabular-nums">{Math.floor(segundosRevelacao / 60)}:{String(segundosRevelacao % 60).padStart(2, '0')}</span>
        </button>
      )}
      {(() => {
        const jaFalei = estado.mensagens.some((m) => m.tipo === 'pessoa' && m.autor?.id === estado.eu.idPublico);
        if (!estado.eu.podeFalar || !estado.eu.primeiraNoite || dicaPrimeiraFechada || jaFalei || texto || respondendo || teclado.aberto) return null;
        if (tourPasso !== null || escolhendoPulseira || marcandoVontades) return null;
        const eu = estado.presentes.find((x) => x.id === estado.eu.idPublico);
        const cat: Categoria = eu?.cat ?? 'outros';
        const voces = cat === 'casal';
        return (
          <div className="mx-3 mb-1 rounded-2xl rounded-bl-sm bg-gradient-to-br from-fuchsia-700 to-rose-700 px-3 py-2 shadow" data-testid="dica-primeira-noite">
            <div className="flex items-start justify-between gap-2">
              <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-fuchsia-100">💋 Lola · só pra {voces ? 'vocês' : 'você'}</p>
              <button type="button" onClick={fecharDicaPrimeira} aria-label="Fechar dica" className="-mr-1 -mt-0.5 px-1 text-sm text-fuchsia-100/80">✕</button>
            </div>
            <p className="text-sm leading-snug">
              {eu?.nome ? `${eu.nome}, ` : ''}primeira vez aqui? Relaxa, todo mundo começou assim 😉 É só dar um oi. Toca numa frase e ela vai pra sala:
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {FRASES_DA_PRIMEIRA[cat].map((f) => (
                <button key={f} type="button" onClick={() => { fecharDicaPrimeira(); void enviar(f); }}
                  className="rounded-xl bg-white px-3 py-2 text-left text-sm font-semibold text-rose-700">{f}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-fuchsia-100/90">Quando eu puxar uma brincadeira, é só tocar num dos botões dela. E pra conversar com alguém, toque na foto da pessoa 😈</p>
          </div>
        );
      })()}
      {estado.eu.podeFalar && !estado.sala_anonima && minhasCabines.length === 0 && estado.presentes.find((x) => x.id === estado.eu.idPublico)?.cat === 'casal' && (
        <CasaisNaCasa sala={estado.sala.id} vontades={(estado.eu.vontades ?? []).join()} avatar={(p, mini) => <Avatar p={p} tamanho={mini ? 'h-7 w-7' : 'h-14 w-14'} />} onChamar={convidar} onVerPerfil={setPerfilAberto}
          escondido={!!texto || !!respondendo || teclado.aberto || videoNaSala || tourPasso !== null || (estado.eu.primeiraNoite && !dicaPrimeiraFechada && !estado.mensagens.some((m) => m.tipo === 'pessoa' && m.autor?.id === estado.eu.idPublico))} />
      )}
      {estado.eu.podeFalar && !texto && !respondendo && !(estado.eu.primeiraNoite && !dicaPrimeiraFechada) && !estado.mensagens.some((m) => m.tipo === 'pessoa' && m.autor?.id === estado.eu.idPublico) && (
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-1.5 [scrollbar-width:none]">
          {QUEBRA_GELO.map((t) => (
            <button key={t} type="button" onClick={() => void enviar(t)}
              className="shrink-0 rounded-full border border-fuchsia-400/50 bg-fuchsia-950/60 px-3 py-1.5 text-xs font-medium hover:bg-fuchsia-900/70">{t}</button>
          ))}
        </div>
      )}
      {(() => {
        if (!estado.eu.podeFalar || texto || respondendo || segundaLevaFechada) return null;
        const minhas = estado.mensagens.filter((m) => m.tipo === 'pessoa' && m.autor?.id === estado.eu.idPublico).length;
        if (minhas < 1 || minhas >= 3) return null;
        const cidade = estado.sala_anonima ? null : (user?.city ?? '').trim() || null;
        return (
          <div className="flex items-center gap-1.5 overflow-x-auto px-3 pb-1.5 [scrollbar-width:none]" data-testid="segunda-leva">
            {segundaLeva(cidade).map((t) => (
              <button key={t} type="button" onClick={() => void enviar(t)}
                className="shrink-0 rounded-full border border-fuchsia-400/50 bg-fuchsia-950/60 px-3 py-1.5 text-xs font-medium hover:bg-fuchsia-900/70">{t}</button>
            ))}
            <button type="button" onClick={() => setSegundaLevaFechada(true)} aria-label="Esconder sugestões" className="shrink-0 rounded-full px-2 py-1.5 text-xs text-white/50">✕</button>
          </div>
        );
      })()}
      {estado.eu.podeFalar ? (
        <form
          className="relative flex items-center gap-2 border-t border-white/10 px-3 py-2"
          onSubmit={(e) => { e.preventDefault(); void enviar(); }}
        >
          <input
            ref={cameraRef}
            type="file"
            accept="image/*,video/*"
            capture="user"
            className="hidden"
            onChange={(e) => void enviarMidia(e.target.files?.[0])}
          />
          <input
            ref={galeriaRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => void enviarMidia(e.target.files?.[0])}
          />
          {respondendo && enviandoMidia === null && !escolhendoMidia && (
            <div className="absolute bottom-full left-3 right-3 mb-2 flex items-center gap-2 rounded-xl bg-zinc-900/95 px-3 py-2 text-xs ring-1 ring-fuchsia-500/40">
              <span className="min-w-0 flex-1 truncate">↩️ Respondendo <b className="text-fuchsia-300">{respondendo.autor?.nome ?? 'Lola'}</b>: {respondendo.tipo === 'midia' ? 'mídia' : respondendo.texto}</span>
              <button type="button" onClick={() => setRespondendo(null)} aria-label="Cancelar resposta"><X className="h-4 w-4" /></button>
            </div>
          )}
          {escolhendoMidia && enviandoMidia === null && (
            <div className="absolute bottom-full left-3 mb-2 w-[min(20rem,calc(100vw-1.5rem))] space-y-2 rounded-2xl bg-zinc-900 p-2 shadow-xl ring-1 ring-white/10">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1 text-xs">
                <button type="button" onClick={() => setMidiaUnica(true)} className={cn('rounded-lg px-2 py-1.5', midiaUnica ? 'bg-rose-600 font-semibold' : 'text-white/70')}>👁️ Visualização única</button>
                <button type="button" onClick={() => setMidiaUnica(false)} className={cn('rounded-lg px-2 py-1.5', !midiaUnica ? 'bg-rose-600 font-semibold' : 'text-white/70')}>🌍 Para todos verem</button>
              </div>
              <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} placeholder="Observação (opcional)"
                className="w-full rounded-xl bg-black/40 px-3 py-2 text-sm outline-none placeholder:text-white/40" />
              <div className="flex gap-2">
                <button type="button" className="flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm" onClick={() => { setEscolhendoMidia(false); abrirCamera(false); }}>📷 Câmera</button>
                <button type="button" className="flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm" onClick={() => { setEscolhendoMidia(false); abrirGaleria(); }}>🖼️ Galeria</button>
              </div>
            </div>
          )}
          {enviandoMidia !== null && (
            <div className="absolute bottom-full left-3 right-3 mb-2 rounded-2xl bg-zinc-900/95 p-3 shadow-xl ring-1 ring-fuchsia-500/40">
              <p className="mb-1.5 flex items-center justify-between text-xs text-white/80">
                <span>
                  {enviandoMidia < 99
                    ? `Enviando ${tipoEnviando === 'video' ? 'vídeo' : 'foto'}…`
                    : tipoEnviando === 'video' ? 'Processando o vídeo… pode levar até 1 minuto' : 'Processando a foto…'}
                </span>
                <span className="tabular-nums">{enviandoMidia < 99 ? `${enviandoMidia}%` : '⏳'}</span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cn('h-full rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 transition-all', enviandoMidia >= 99 && 'animate-pulse')}
                  style={{ width: `${Math.max(4, enviandoMidia)}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-white/50">Não feche a tela até terminar.</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setEscolhendoMidia((v) => !v)}
            disabled={enviandoMidia !== null}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 disabled:opacity-50"
            aria-label="Enviar foto ou vídeo"
            title="Foto ou vídeo (visualização única)"
          >
            {enviandoMidia !== null ? <span className="text-[10px] tabular-nums">{enviandoMidia < 99 ? `${enviandoMidia}%` : "⏳"}</span> : <Camera className="h-4 w-4" />}
          </button>
          {digitando.texto && !respondendo && <p aria-live="polite" className="pointer-events-none absolute bottom-full left-3 mb-1 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] italic text-white/75">{digitando.texto}</p>}
          <SugestoesDeMencao texto={texto} onEscolher={setTexto} className={respondendo ? 'mb-9' : undefined}
            pessoas={estado.presentes.filter((x) => x.id !== estado.eu.idPublico)} />
          <input
            value={texto}
            onChange={(e) => { setTexto(e.target.value); if (e.target.value.trim()) digitando.digitei(); }}
            maxLength={280}
            placeholder="Fale com a sala… (@ para marcar alguém)"
            className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2.5 text-[16px] text-white placeholder:text-white/40 outline-none"
          />
          <button type="submit" disabled={!texto.trim()} className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 disabled:opacity-40" aria-label="Enviar">
            <Send className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <div className="border-t border-white/10 px-3 py-3">
          {estado.presentes.length >= 2 && <p className="mb-1.5 text-center text-xs font-semibold text-rose-200">🔥 {estado.presentes.length} pessoas conversando nesta sala agora</p>}
          <Button className="w-full bg-gradient-to-r from-rose-600 to-fuchsia-600" onClick={abrirOferta}>
            <Crown className="mr-2 h-4 w-4" /> Assine agora e entre na conversa
          </Button>
          <p className="mt-1 text-center text-[11px] text-white/50">{typeof estado.eu.espiarRestaMs === 'number' ? <TempoEspiando restaMs={estado.eu.espiarRestaMs} onAcabou={() => pingarRef.current()} /> : 'Você está espiando: ninguém vê que você está aqui.'}</p>
        </div>
      )}

      <Dialog open={convitePremium && !recebidoAgora && !escolhendoPulseira && !marcandoVontades} onOpenChange={setConvitePremium}>
        <DialogContent className="z-[9995] max-w-sm overflow-hidden border-rose-500/50 bg-gradient-to-br from-zinc-950 via-fuchsia-950 to-rose-900 text-white">
          <div className="space-y-3 text-center">
            <p className="text-4xl">👀🔥</p>
            <DialogTitle className="text-2xl font-black">Você está perdendo a festa</DialogTitle>
            <p className="text-sm text-white/85">
              {estado && estado.presentes.length >= 2 ? `${estado.presentes.length} pessoas estão conversando nesta sala agora. ` : ''}
              Assinando, você fala, brinca com a Lola, paga drinks, vê as fotos e vai pra cabine hoje mesmo.
            </p>
            <Button size="lg" className="w-full bg-gradient-to-r from-rose-600 to-fuchsia-600 font-bold" onClick={() => { setConvitePremium(false); abrirOferta(); }}>
              <Crown className="mr-2 h-4 w-4" /> Assinar e entrar na conversa
            </Button>
            <Button variant="ghost" className="w-full text-white/60 hover:bg-white/10 hover:text-white" onClick={() => setConvitePremium(false)}>Continuar espiando</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={escolhendoPulseira && tourPasso === null && !cabineAberta && !recebidoAgora} onOpenChange={(v) => { if (!v) { setEscolhendoPulseira(false); setPulseiraDispensada(true); } }}>
        <DialogContent className="z-[9995] max-w-sm">
          <DialogHeader><DialogTitle>Escolha sua pulseira da noite</DialogTitle></DialogHeader>
          <p className="-mt-2 text-xs text-muted-foreground">Todo mundo vê a sua cor. Menos na 🔴, a Lola pode te chamar pras brincadeiras.</p>
          <div className="grid gap-2">
            {PULSEIRAS.map((p) => (
              <button
                key={p.cor}
                type="button"
                onClick={() => void escolherPulseira(p.cor)}
                className={cn('flex items-center gap-3 rounded-xl border p-3 text-left transition hover:bg-muted', estado.eu.pulseira === p.cor && 'border-primary bg-primary/10')}
              >
                <span className={cn('h-4 w-10 shrink-0 rounded-full', p.classe)} />
                <span>
                  <span className="block text-sm font-semibold">{p.emoji} {p.titulo}</span>
                  <span className="block text-xs text-muted-foreground">{p.descricao}</span>
                </span>
              </button>
            ))}
          </div>
          {!!estado.eu.pulseira && !!estado.eu.opcoesVontades?.length && (
            <Button variant="outline" className="w-full" onClick={() => { setEscolhendoPulseira(false); setMarcandoVontades(estado.eu.vontades ?? []); }}>😈 O que me dá tesão{estado.eu.vontades?.length ? ` (${estado.eu.vontades.length})` : ''}</Button>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!marcandoVontades && tourPasso === null && !cabineAberta && !recebidoAgora} onOpenChange={(v) => { if (!v) setMarcandoVontades(null); }}>
        <DialogContent className="z-[9995] max-h-[88vh] max-w-sm overflow-y-auto">
          <DialogHeader><DialogTitle>O que te dá tesão hoje? 😈</DialogTitle></DialogHeader>
          <p className="-mt-2 text-xs text-muted-foreground">Marque até 3. Fica em segredo: só aparece para quem combina com você.</p>
          <div className="grid gap-1.5">
            {(estado.eu.opcoesVontades ?? []).map((v) => {
              const marcada = !!marcandoVontades?.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={marcada}
                  disabled={!marcada && (marcandoVontades?.length ?? 0) >= 3}
                  onClick={() => setMarcandoVontades((l) => (l ?? []).includes(v.id) ? (l ?? []).filter((x) => x !== v.id) : [...(l ?? []), v.id])}
                  className={cn('flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition disabled:opacity-40', marcada ? 'border-rose-500 bg-rose-500/20 font-semibold' : 'hover:bg-muted')}
                >
                  <span className="text-lg leading-none">{v.emoji}</span>{v.rotulo}
                </button>
              );
            })}
          </div>
          <Button className="w-full bg-rose-600 hover:bg-rose-500" disabled={!marcandoVontades?.length && !estado.eu.vontades?.length} onClick={() => void salvarVontades()}>Ver quem combina 🔥</Button>
          <Button variant="ghost" size="sm" className="w-full" onClick={() => setMarcandoVontades(null)}>Agora não</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!propondoPara} onOpenChange={(v) => !v && setPropondoPara(null)}>
        <DialogContent className="z-[9995] max-h-[85vh] max-w-sm overflow-y-auto">
          <DialogHeader><DialogTitle>😈 Desafio para {propondoPara?.nome}</DialogTitle></DialogHeader>
          <p className="-mt-2 text-xs text-muted-foreground">Se aceitar e cumprir em 5 minutos, recebe os tokens. Se recusar ou não cumprir, eles voltam pra você.</p>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {sugestoes.filter((x) => x.nivel === 'quente' || estado.sala.nivel === 'muito_quente').map((x) => (
              <button key={x.texto} type="button" onClick={() => setTextoDesafio(x.texto)}
                className={cn('rounded-full border px-2.5 py-1 text-left text-xs', textoDesafio === x.texto ? 'border-primary bg-primary/15' : 'hover:bg-muted')}>
                {x.texto}
              </button>
            ))}
          </div>
          <textarea
            value={textoDesafio}
            onChange={(e) => setTextoDesafio(e.target.value)}
            maxLength={160}
            rows={2}
            placeholder="Ou escreva o seu desafio…"
            className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
          />
          <div>
            <p className="mb-1 text-xs font-semibold">Quanto vale?</p>
            <div className="flex gap-1.5">
              {[5, 10, 20, 50].map((t) => (
                <Button key={t} size="sm" variant={tokensDesafio === t ? 'default' : 'outline'} className="h-8 flex-1 text-xs" onClick={() => setTokensDesafio(t)}>{t} tokens</Button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={privadoDesafio} onChange={(e) => setPrivadoDesafio(e.target.checked)} />
            🤫 Só pra mim (a foto não aparece para a sala)
          </label>
          <Button className="bg-gradient-to-r from-rose-600 to-fuchsia-600" disabled={textoDesafio.trim().length < 3} onClick={() => void enviarProposta()}>
            Enviar desafio ({tokensDesafio} tokens)
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={recebidoAgora === 'proposta'} onOpenChange={(v) => !v && void responderProposta(false)}>
        <DialogContent className="z-[9995] max-w-xs">
          {propostaRecebida && (
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar p={propostaRecebida.de} tamanho="h-16 w-16" />
              <p className="text-sm"><b>{propostaRecebida.de.nome}</b> te desafiou{propostaRecebida.privado ? ' (só ele(a) vai ver 🤫)' : ''}:</p>
              <p className="rounded-xl bg-muted px-3 py-2 text-sm font-semibold">"{propostaRecebida.texto}"</p>
              <p className="text-sm">Vale <b className="text-fuchsia-500">{propostaRecebida.tokens} tokens</b> se cumprir em 5 minutos.</p>
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => void responderProposta(false)}>Recusar</Button>
                <Button className="bg-rose-600 hover:bg-rose-500" onClick={() => void responderProposta(true)}>Aceito 😈</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={recebidoAgora === 'decisao'} onOpenChange={(v) => { if (!v) setDecisao(null); }}>
        <DialogContent className="z-[9996] max-w-xs text-center">
          <DialogHeader>
            <DialogTitle>
              {decisao?.tipo === 'porta' ? (decisao.aoVivo ? '👀 Deixar espiarem o ao vivo?' : '🚪 Abrir a porta da cabine?') : decisao?.tipo === 'convite' ? '🙋 Chamar mais alguém?' : '🙋 Alguém quer entrar'}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {decisao?.tipo === 'porta'
              ? decisao.aoVivo ? `${decisao.nome} quer deixar quem está na sala ver a câmera de vocês. Só vale se os dois toparem, e fechar a porta corta na hora.` : `${decisao.nome} quer abrir a porta: quem está na sala vai poder espiar e pedir para entrar. A porta só abre se todos concordarem.`
              : decisao?.tipo === 'convite'
                ? `${decisao.nome} quer convidar ${decisao.alvoNome} para a cabine. A pessoa só entra se todos aqui dentro concordarem.`
                : `${decisao?.nome} pediu para entrar na cabine. Só entra se todos aqui dentro concordarem.`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => {
              const d = decisao;
              setDecisao(null);
              if (!d) return;
              if (d.tipo === 'porta') void apiClient.post(`/casa/cabine/${d.cabineId}/porta`, { abrir: false }).catch(() => {});
              else if (d.alvoPublico) void apiClient.post(`/casa/cabine/${d.cabineId}/entrada/${encodeURIComponent(d.alvoPublico)}`, { aprovar: false }).catch(() => {});
            }}>Não</Button>
            <Button className="bg-gradient-to-r from-rose-600 to-fuchsia-600" onClick={() => {
              const d = decisao;
              setDecisao(null);
              if (!d) return;
              if (d.tipo === 'porta') void apiClient.post(`/casa/cabine/${d.cabineId}/porta`, { abrir: true, aoVivo: !!d.aoVivo }).catch(() => {});
              else if (d.alvoPublico) void apiClient.post(`/casa/cabine/${d.cabineId}/entrada/${encodeURIComponent(d.alvoPublico)}`, { aprovar: true }).catch(() => {});
            }}>Concordo 😈</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={comprarAberto} onOpenChange={setComprarAberto}>
        <DialogContent className="z-[9996] max-h-[90vh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>🪙 Seus tokens acabaram</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{user?.dePortugal
            ? 'Compre aqui mesmo, sem sair da Casa. No cartão, os tokens caem na hora e o saldo no topo da sala atualiza sozinho.'
            : 'Compre aqui mesmo, sem sair da Casa. Pelo Pix, os tokens caem em segundos e o saldo no topo da sala atualiza sozinho.'}</p>
          <ComprarTokens novaAba aoCreditar={() => {
            setComprarAberto(false);
            toast({ title: '🪙 Tokens na conta!', description: 'Pode voltar pra brincadeira 😈' });
            if (desafioPendente.current) { setPropondoPara(desafioPendente.current); desafioPendente.current = null; }
          }} />
        </DialogContent>
      </Dialog>
      <Dialog open={avisosAbertos} onOpenChange={setAvisosAbertos}>
        <DialogContent className="z-[9995] max-h-[80vh] max-w-sm overflow-y-auto">
          <DialogHeader><DialogTitle>🔔 Seus avisos na Casa</DialogTitle></DialogHeader>
          {notifs.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nada por aqui ainda. Dê uma olhada em alguém ou pague um drink pra esquentar 😏</p>
          ) : (
            <ul className="divide-y">
              {notifs.map((n) => (
                <li key={n.id} className="flex items-center gap-3 py-2">
                  <span className="text-xl">{n.emoji}</span>
                  <div className="min-w-0 flex-1">
                    {n.de ? (
                      <p className="text-sm">
                        <button type="button" className="font-semibold text-fuchsia-600 underline-offset-2 hover:underline dark:text-fuchsia-300"
                          onClick={() => { setAvisosAbertos(false); abrirPorIdRef.current(n.de!.id, n.de!.nome); }}>{n.de.nome}</button>
                        {n.texto.startsWith(n.de.nome) ? n.texto.slice(n.de.nome.length) : ` · ${n.texto}`}
                      </p>
                    ) : <p className="text-sm">{n.texto}</p>}
                    <p className="text-[11px] text-muted-foreground">{new Date(n.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                  {n.acao && (
                    <Button size="sm" variant="outline" onClick={() => { setAvisosAbertos(false); n.acao?.(); }}>{n.rotuloAcao ?? 'Abrir'}</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={rankingAberto} onOpenChange={setRankingAberto}>
        <DialogContent className="z-[9995] max-h-[85vh] max-w-sm overflow-y-auto">
          <DialogHeader><DialogTitle>👑 Destaque da Semana</DialogTitle></DialogHeader>
          <DestaqueDaCasa />
          <p className="mt-2 font-semibold">🏆 Ranking da noite</p>
          <RankingDaCasa />
        </DialogContent>
      </Dialog>

      <Dialog open={recebidoAgora === 'cruzados'} onOpenChange={(v) => !v && setCruzados(null)}>
        <DialogContent className="z-[9995] max-w-xs">
          {cruzados && (
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar p={cruzados} tamanho="h-20 w-20" />
              <p className="text-lg font-bold">{motivoCruzado === 'brinde' ? '🥂 Vocês brindaram!' : '💘 Olhares cruzados!'}</p>
              <p className="text-sm text-muted-foreground">
                {motivoCruzado === 'brinde' ? <>Drink pago e brinde de volta com <b>{cruzados.nome}</b>…</> : <>Você e <b>{cruzados.nome}</b> se olharam.</>} A Lola acha que isso merece uma cabine 😈
              </p>
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setCruzados(null)}>Depois</Button>
                <Button className="bg-rose-600 hover:bg-rose-500" onClick={() => { const c = cruzados; setCruzados(null); void convidar(c); }}>Chamar 🚪</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {cabineAberta && (
        <CabineDaCasa
          key={`${cabineAberta.id}-${cabineAberta.modo}`}
          cabineId={cabineAberta.id}
          modo={cabineAberta.modo}
          meuIdPublico={estado.eu.idPublico ?? user?.id ?? null}
          // O convite só alcança quem está na sala onde a cabine nasceu.
          convidaveis={dadosCabines[cabineAberta.id]?.salaId && dadosCabines[cabineAberta.id].salaId !== estado.sala.id ? [] : estado.presentes}
          outrasCabines={minhasCabines.filter((id) => id !== cabineAberta.id).map((id) => ({
            novas: naoLidasCabine[id] ?? 0,
            id, nomes: (dadosCabines[id]?.membros ?? []).filter((m) => m.id !== dadosCabines[id]?.eu).map((m) => m.nome).join(', ') || 'cabine',
          }))}
          onTrocar={(id) => setCabineAberta({ id, modo: 'membro' })}
          onVerPerfil={(id) => setPerfilAberto(id)}
          onChamarParaOutra={(p) => void convidar(p)}
          onVoltar={() => setCabineAberta(null)}
          onSaiu={sairDaCabineAberta}
          onPrecisaAssinar={abrirOferta}
          {...(cabineAberta.modo === 'espiar' ? {
            paraEspiar: espiaveis.map((c) => c.id),
            onPular: (id: string) => setCabineAberta({ id, modo: 'espiar' }),
            onVerOutras: temOutrasNaCasa ? () => { setCabineAberta(null); setCabinesDaCasaAberto(true); } : undefined,
          } : {})}
        />
      )}

      {/* Cabines rolando na Casa toda (aberto pela faixa "🚪 N cabines rolando agora"). */}
      <Dialog open={cabinesDaCasaAberto && !cabineAberta} onOpenChange={setCabinesDaCasaAberto}>
        <DialogContent className="z-[9995] max-h-[85dvh] max-w-sm overflow-y-auto border-white/10 bg-zinc-950 text-white" data-testid="lista-cabines-da-casa">
          <DialogHeader><DialogTitle className="text-white">🚪 Cabines rolando agora</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <CabinesAbertas salas={info?.salas ?? []} onEspiar={async (salaId, cabineId) => {
              setCabinesDaCasaAberto(false);
              await espiarCabine(cabineId, salaId);
            }} />
            <CabinesFechadas cabines={(info?.cabinesFechadas ?? []).filter((c) => !minhasCabines.includes(c.id))} pedindo={pedindoCabine} onPedir={(c) => void pedirCabineFechada(c)} />
            {contagemCabines.total === 0 && <p className="text-sm text-white/60">Nenhuma cabine rolando agora. Puxa alguém pra uma 😉</p>}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={listaDeCabines && !cabineAberta} onOpenChange={setListaDeCabines}>
        <DialogContent className="z-[9995] max-w-sm">
          <DialogHeader><DialogTitle>🚪 Suas cabines abertas</DialogTitle></DialogHeader>
          {minhasCabines.length === 0 && <p className="text-sm text-muted-foreground">Você não está em nenhuma cabine agora.</p>}
          <div className="space-y-2">
            {minhasCabines.map((id) => {
              const c = dadosCabines[id];
              const outros = (c?.membros ?? []).filter((m) => m.id !== c?.eu);
              const novas = naoLidasCabine[id] ?? 0;
              return (
                <button key={id} type="button" onClick={() => { setListaDeCabines(false); setCabineAberta({ id, modo: 'membro' }); }}
                  className="flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:bg-muted">
                  <span className="text-xl">🚪</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{outros.map((m) => m.nome).join(', ') || 'Cabine'}</span>
                    <span className="block text-xs text-muted-foreground">{c?.aberta ? `👀 Porta aberta · ${c.espectadores} espiando` : '🔒 Porta fechada'}</span>
                  </span>
                  {novas > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">{novas}</span>}
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={recebidoAgora === 'conviteCabine'} onOpenChange={(v) => !v && void responderConviteCabine(false)}>
        <DialogContent className="z-[9995] max-w-xs">
          <DialogHeader><DialogTitle>🚪 Convite para a cabine</DialogTitle></DialogHeader>
          <p className="text-sm"><b>{conviteCabine?.membros.join(', ')}</b> te chamaram para entrar na cabine deles 😈</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => void responderConviteCabine(false)}>Agora não</Button>
            <Button className="bg-rose-600 hover:bg-rose-500" onClick={() => void responderConviteCabine(true)}>Entrar 🔥</Button>
          </div>
        </DialogContent>
      </Dialog>

      {vendo && (
        <div className="fixed inset-0 z-[9996] flex flex-col bg-black" style={teclado.estilo} onContextMenu={(e) => e.preventDefault()}>
          <button type="button" onClick={() => setVendo(null)} className="absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-10 flex items-center gap-1 rounded-full bg-black/75 px-3 py-2 text-sm font-semibold text-white shadow-lg ring-1 ring-white/50" aria-label="Fechar">
            <X className="h-4 w-4" /> Fechar
          </button>
          {/* A mídia ocupa o espaço que sobra; a barra fica embaixo, sem cobrir a foto. */}
          <div className="flex min-h-0 flex-1 items-center justify-center">
            {vendo.mime?.startsWith('video/')
              ? <video src={resolveServerUrl(vendo.url)} autoPlay playsInline controls={false} className="max-h-full max-w-full select-none object-contain" />
              : <img src={resolveServerUrl(vendo.url)} alt="" draggable={false} className="max-h-full max-w-full select-none object-contain" />}
          </div>
          {/* Reagir e comentar enquanto vê: o comentário vai para a sala respondendo a mídia. */}
          <div className="shrink-0 space-y-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-2">
            {vendo.msg && estado?.eu.podeFalar && (
              <>
                <div className="flex flex-wrap justify-center gap-1">
                  {REACOES.map((e) => {
                    // Da conversa, não da cópia de quando a foto abriu: senão o emoji não acende ao tocar.
                    const reacoesAgora = estado.mensagens.find((x) => x.id === vendo.msg?.id)?.reacoes ?? vendo.msg?.reacoes;
                    const minha = (reacoesAgora?.[e] ?? []).includes(meuId);
                    return (
                      <button key={e} type="button"
                        onClick={() => { void reagir(vendo.msg!, e); }}
                        className={cn('rounded-full px-1.5 py-1 text-lg transition hover:scale-110 sm:px-2.5 sm:py-1.5 sm:text-xl', minha ? 'bg-fuchsia-600/70' : 'bg-white/15')}>{e}</button>
                    );
                  })}
                </div>
                <form className="flex gap-2" onSubmit={(ev) => {
                  ev.preventDefault();
                  const t = comentarioMidia.trim();
                  const m = vendo.msg;
                  if (!t || !m || !salaAtual) return;
                  setComentarioMidia('');
                  void apiClient.post(`/casa/${salaAtual}/mensagem`, { texto: t, respostaA: m.id })
                    .then(() => toast({ title: 'Comentário enviado na sala 🔥' }))
                    .catch((e) => toast({ title: erroDe(e, 'Comentário não enviado.'), variant: 'destructive' }));
                }}>
                  <input value={comentarioMidia} onChange={(e) => setComentarioMidia(e.target.value)} maxLength={280}
                    placeholder={`Comente pra ${vendo.msg.autor?.nome ?? 'a pessoa'}… 😏`}
                    className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2 text-base text-white placeholder:text-white/50 focus:outline-none" />
                  <button type="submit" className="rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 px-4 text-sm font-semibold" aria-label="Enviar comentário"><Send className="h-4 w-4" /></button>
                </form>
              </>
            )}
            <p className="text-center text-[11px] text-white/60">Visualização única: ao fechar, não abre de novo.</p>
          </div>
        </div>
      )}

      {filaDeEfeitos.atual && (
        <EfeitoDaCasa key={filaDeEfeitos.atual.id} efeito={filaDeEfeitos.atual.efeito} texto={filaDeEfeitos.atual.texto}
          modo={filaDeEfeitos.atual.modo} vibrar={filaDeEfeitos.atual.vibrar} onFim={filaDeEfeitos.terminar} />
      )}
      {!info?.teste && !(user as any)?.isAdmin && <ProtecaoDaCasa nome={String((user as any)?.name || '')} id={String(user?.id || '')} />}
      <Dialog open={recebidoAgora === 'drink'} onOpenChange={(v) => { if (!v) setDrinkRecebido(null); }}>
        <DialogContent className="z-[9995] max-w-xs">
          {drinkRecebido && (
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar p={{ ...drinkRecebido.de }} tamanho="h-20 w-20" />
              <p className="text-lg font-bold">{drinkRecebido.de.nome} te pagou {drinkRecebido.drink} 😏</p>
              <p className="text-xs text-muted-foreground">+{drinkRecebido.tokens} tokens pra você</p>
              {drinkRecebido.mensagem && (
                <p className="w-full rounded-2xl bg-rose-500/10 px-3 py-2 text-sm italic">“{drinkRecebido.mensagem}”</p>
              )}
              {!estado?.sala_anonima && (
                <Button variant="outline" className="w-full" onClick={() => setPerfilAberto(drinkRecebido.de.id)}>Ver perfil antes</Button>
              )}
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setDrinkRecebido(null)}>Agora não</Button>
                <Button className="bg-rose-600 hover:bg-rose-500" onClick={() => { const d = drinkRecebido; setDrinkRecebido(null); void brindarRef.current(d.de); }}>🥂 Brindar</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Brindar avisa {drinkRecebido.de.nome} e pode virar cabine. Recusar é discreto: ninguém fica sabendo.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <PerfilNaCasa userId={perfilAberto} onFechar={() => setPerfilAberto(null)} onPrecisaAssinar={soOlhando ? abrirOferta : undefined} />
      <Dialog open={tourPasso !== null && !recebidoAgora && !cabineAberta} onOpenChange={(v) => { if (!v) { setTourPasso(null); try { localStorage.setItem(CHAVE_TOUR, '1'); } catch { /* ok */ } } }}>
        <DialogContent className="z-[9995] max-w-xs text-center">
          {tourPasso !== null && (
            <>
              <p className="text-5xl">{TOUR[tourPasso].emoji}</p>
              <DialogHeader><DialogTitle className="text-center">{TOUR[tourPasso].titulo}</DialogTitle></DialogHeader>
              <p className="text-sm text-muted-foreground">{TOUR[tourPasso].texto}</p>
              <div className="flex justify-center gap-1.5">
                {TOUR.map((_, i) => <span key={i} className={cn('h-1.5 w-6 rounded-full', i === tourPasso ? 'bg-rose-500' : 'bg-muted')} />)}
              </div>
              <Button className="bg-gradient-to-r from-rose-600 to-fuchsia-600" onClick={() => {
                if (tourPasso < TOUR.length - 1) { setTourPasso(tourPasso + 1); return; }
                setTourPasso(null);
                try { localStorage.setItem(CHAVE_TOUR, '1'); } catch { /* ok */ }
              }}>{tourPasso < TOUR.length - 1 ? 'Próximo' : 'Entendi, bora 🔥'}</Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!pessoaAberta} onOpenChange={(v) => { if (!v) { setPessoaAberta(null); setMostrandoBar(false); } }}>
        <DialogContent className="z-[9995] max-w-xs">
          {pessoaAberta && (
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar p={pessoaAberta} tamanho="h-20 w-20" />
              <div>
                <p className="text-lg font-semibold">{pessoaAberta.nome}</p>
                <p className="text-xs text-muted-foreground">{ROTULO_CAT[pessoaAberta.cat]}{pessoaAberta.cidade ? ` · ${pessoaAberta.cidade}` : ''}{pessoaAberta.querBrincar ? ' · 🔥 brincando' : ''}</p>
                {pessoaAberta.pulseira && (
                  <p className="mt-1 text-xs">Pulseira {corDaPulseira(pessoaAberta.pulseira)?.emoji} <b>{corDaPulseira(pessoaAberta.pulseira)?.titulo}</b></p>
                )}
                {pessoaAberta.combina && (
                  <p className="mt-2 rounded-xl bg-rose-500/15 px-3 py-2 text-sm font-medium" data-testid="combina">💞 Combina com você: {pessoaAberta.combina}</p>
                )}
              </div>
              {mostrandoBar ? (
                <div className="grid w-full grid-cols-2 gap-2">
                  <input value={recadoDrink} onChange={(e) => setRecadoDrink(e.target.value)} maxLength={140}
                    placeholder="Mensagem junto com o drink (opcional)…"
                    className="col-span-2 rounded-xl border bg-background px-3 py-2 text-[16px]" />
                  {DRINKS.map((d) => (
                    <Button key={d.id} variant="outline" className="h-auto flex-col py-2" onClick={() => void pagarDrink(pessoaAberta, d.id)}>
                      <span className="text-2xl">{d.emoji}</span>
                      <span className="text-xs">{d.nome}</span>
                      <span className="text-[10px] text-muted-foreground">{d.tokens} tokens</span>
                    </Button>
                  ))}
                  <p className="col-span-2 text-[11px] text-muted-foreground">Os tokens vão para {pessoaAberta.nome}, e a sala vê que você pagou 😏</p>
                </div>
              ) : (
              <div className="grid w-full gap-2">
                {/* O próprio cartão (tocar na sua foto) só mostra o perfil: drink,
                    cabine, desafio e denúncia para si mesmo não fazem sentido. */}
                {pessoaAberta.id === estado.eu.idPublico && <p className="text-xs text-muted-foreground">Este é você 😉</p>}
                {estado.eu.podeFalar && pessoaAberta.id !== estado.eu.idPublico && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" onClick={() => void olhar(pessoaAberta)}>👀 Dar uma olhada</Button>
                      <Button variant="outline" onClick={() => setMostrandoBar(true)}>🍸 Pagar um drink</Button>
                    </div>
                    {pessoaAberta.pulseira !== 'vermelha' && (
                      <Button variant="outline" className="border-amber-400/60" onClick={() => void abrirProposta(pessoaAberta)}>😈 Propor um desafio (vale tokens)</Button>
                    )}
                    <Button className="bg-rose-600 hover:bg-rose-500" onClick={() => void convidar(pessoaAberta)}>🚪 Chamar pra cabine</Button>
                    {pessoaAberta.cat === 'homem' && !estado.sala_anonima && (() => {
                      const eu = estado.presentes.find((x) => x.id === estado.eu.idPublico);
                      if (eu?.cat !== 'casal' && eu?.cat !== 'mulher') return null;
                      const destinos = (info?.salas ?? []).filter((s) => s.id !== estado.sala.id && s.id !== 'casais' && !s.trancada);
                      if (destinos.length === 0) return null;
                      return (
                        <div className="rounded-xl border border-amber-400/40 p-2">
                          <p className="mb-1.5 text-xs font-semibold">🎟️ Chamar para outra sala (ele entra sem fila)</p>
                          <div className="flex flex-wrap gap-1.5">
                            {destinos.map((s) => (
                              <Button key={s.id} size="sm" variant="outline" className="h-8 text-xs" onClick={() => void chamarPraSala(pessoaAberta, s.id)}>{s.emoji} {s.nome}</Button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
                {pessoaAberta.id !== estado.eu.idPublico && <div className="flex gap-2">
                  <Button variant="ghost" size="sm" className="flex-1 text-xs text-muted-foreground" onClick={() => void denunciar(pessoaAberta)}>🚩 Denunciar</Button>
                  {info?.souAdmin && <Button variant="ghost" size="sm" className="flex-1 text-xs text-destructive" onClick={() => void tirarDaCasa(pessoaAberta)}>🚫 Tirar da Casa</Button>}
                </div>}
                {estado.sala_anonima ? (
                  estado.eu.podeFalar && pessoaAberta.id !== estado.eu.idPublico && <Button variant="outline" onClick={() => void bater(pessoaAberta)}>🕳️ Bater na parede (anônimo)</Button>
                ) : (
                  <Button variant="outline" onClick={() => { setPerfilAberto(pessoaAberta.id); setPessoaAberta(null); }}>{comStoryNovo.has(pessoaAberta.id) ? 'Ver perfil e stories' : 'Ver perfil'}</Button>
                )}
              </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
    </>,
    document.body,
  );

  // ─── Lobby (mesmo visual da página de apresentação /acasa) ───────────────
  const total = (info?.salas ?? []).reduce((s, x) => s + x.total + x.espiando, 0);
  return (
    <div className="dark -mx-3 -mt-3 -mb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] min-h-[calc(100vh-4rem)] bg-gradient-to-b from-zinc-950 via-fuchsia-950 to-zinc-950 px-4 pb-32 pt-8 text-white sm:-mx-4 sm:-mt-6 md:-mb-6 md:pb-16">
      <div className={cn('mx-auto max-w-lg space-y-6', dentroDaSala && 'hidden')}>
        {info?.aberta ? (
          <div className="relative text-center">
            <div className="absolute right-0 top-0"><RadioDaCasa compacto /></div>
            <h1 className="text-3xl font-black">A Casa 🔥</h1>
            <p className="mt-2 flex items-center justify-center gap-2 text-sm font-semibold text-emerald-300">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" /> ABERTA AGORA{info.tema ? ` · ${info.tema.nome}` : ''}
            </p>
            <p className="mt-1 text-xs text-white/70">{total > 0 ? `${total} ${total === 1 ? 'pessoa' : 'pessoas'} lá dentro agora` : 'a festa está começando'}</p>
            {seExibindo > 0 && <p className="mt-2"><span className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold">🎥 {seExibindo} se exibindo ao vivo agora</span></p>}
          </div>
        ) : (
        <div className="relative text-center">
          <div className="flex justify-center"><BrandLogo /></div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.25em] text-fuchsia-300">Boate virtual · só para maiores de 18</p>
          <h1 className="mt-2 text-5xl font-black">A Casa 🔥</h1>
          <p className="mt-3 text-base text-white/85">
            {/* Com a noite do Brasil aberta, todo mundo (inclusive perfil de
                Portugal) vê só o texto do Brasil (20/11/2026, pedido do dono). */}
            {perfilDePortugal && !noiteDoBrasilAberta ? (
              <>
                A casa de swing online. <b>Noite de Portugal: sexta e sábado, das 22h à 1h (hora de Lisboa)</b>. Depois, a noite do Brasil abre {aHora(horaEmLisboa(22))} de Lisboa.
              </>
            ) : (
              <>
                A casa de swing online. <b>Sexta, das 22h à 1h, e sábado, das 22h às 2h</b>
                {user?.dePortugal && !noiteDoBrasilAberta ? <> (horário de Brasília; <b>{horarioDaCasaEmLisboa()}</b>)</> : null}.
              </>
            )}
          </p>
        </div>
        )}

        {!info?.aberta && (
          <div className="rounded-3xl border border-white/15 bg-white/5 p-5 text-center">
            {/* Enquanto carrega, não mostra o horário (parecia "fechada" mesmo aberta). */}
            {info ? <ContagemRegressiva alvo={info.proximaAbertura ?? null} /> : <p className="text-sm text-white/70">Carregando…</p>}
          </div>
        )}

        {/* Acabou de se cadastrar com A Casa fechada: não fica olhando uma porta fechada. */}
        <Dialog open={boasVindasCasa && !!info && !info.aberta} onOpenChange={(aberto) => { if (!aberto) setBoasVindasCasa(false); }}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>{info?.reservado ? '🎟️ Seu lugar está reservado!' : '🔥 Bem-vindo(a) à Casa!'}</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              A Casa abre toda sexta e sábado, às 22h, e a gente avisa quando abrir. <b className="text-foreground">Enquanto ela não abre, aproveite a comunidade liberal à vontade:</b> veja quem está perto, as postagens e os stories.
            </p>
            <div className="grid gap-2">
              <Button className="w-full bg-gradient-to-r from-rose-600 to-fuchsia-600 font-bold" onClick={() => { setBoasVindasCasa(false); navigate('/feed'); }}>
                Explorar a comunidade
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => setBoasVindasCasa(false)}>Ficar aqui</Button>
            </div>
          </DialogContent>
        </Dialog>

        {info?.proximoEncontro && (!info.aberta || mostraProximo) && (
          <div className="space-y-3 rounded-2xl border border-fuchsia-400/30 p-4 text-center">
            <p className="font-semibold">🎥 A transmissão ao vivo acontece aqui dentro, com A Casa aberta.</p>
            {info.proximoEncontro.reservado && info.proximoEncontro.lembrete ? <div>
              <p className="font-semibold text-emerald-300">Combinado, a gente te avisa ✓</p>
              <button type="button" className="min-h-[44px] px-3 text-sm underline" onClick={() => void reservar(false)}>Não quero mais o aviso</button>
            </div> : (
              <Button className="h-12 w-full bg-gradient-to-r from-rose-600 to-fuchsia-600 text-base font-bold" onClick={() => void reservar(true, true)}>Me avise quando abrir</Button>
            )}
            {info.proximoEncontro.reservas > 0 && <p className="text-sm text-white/70">{info.proximoEncontro.reservas} {info.proximoEncontro.reservas === 1 ? 'pessoa já confirmou' : 'pessoas já confirmaram'}</p>}
            <TemaDaProxima tema={info.proximoEncontro.tema} />
            {mostraProximo && <Button variant="outline" onClick={() => setFeedbackAberto(true)}>O que faltou para sua noite ser melhor?</Button>}
          </div>
        )}
        {/* Fora da tela enquanto está numa sala (o saguão só fica escondido): ao sair, o mapa
            volta no 3D em vez de continuar "por dentro", e a cena 3D não roda escondida (15/11). */}
        {info?.aberta && info.salas?.length > 0 && !dentroDaSala && (
          <MapaDaCasa
            salas={info.salas}
            onEntrar={(id) => {
              const s = info.salas.find((x) => x.id === id);
              if (s?.lotadaParaMim) void entrarNaFila(id); else void entrar(id);
            }}
            onEspiar={(salaId, cabineId) => void espiarCabine(cabineId, salaId)}
            fechadas={info.cabinesFechadas ?? []}
            pedindo={pedindoCabine}
            onPedir={(id) => { const c = (info.cabinesFechadas ?? []).find((x) => x.id === id); if (c) void pedirCabineFechada(c); }}
            onVerPerfil={(id) => setPerfilAberto(id)}
            onAgirCom={(salaId, pessoaId) => void agirCom(salaId, pessoaId)}
            onEntrarChamando={async (id, nome) => {
              const s = info.salas.find((x) => x.id === id);
              if (s?.lotadaParaMim) { void entrarNaFila(id); return; }
              await entrar(id);
              setTexto(`@${nome} `);
            }}
          />
        )}
        {info?.aberta && <p className="text-center text-sm font-semibold text-fuchsia-200">Ou escolha pela lista 👇</p>}

        {info?.souAdmin && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 p-3 text-xs text-white/80">
            <span className="font-semibold">Admin:</span>
            {info.abertaAte
              ? <>{info.teste ? '🧪 teste invisível até' : 'aberta até'} {new Date(info.abertaAte).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => void abrirAgora(0)}>{info.teste ? 'Encerrar teste' : 'Fechar abertura extra'}</Button></>
              : <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => void abrirAgora(60)}>🧪 Testar sozinho por 1h (invisível)</Button>}
            <Button size="sm" variant="outline" className="border-white/30 bg-transparent text-white" onClick={() => navigate('/admin?aba=casa')}>⚙️ Gerenciar</Button>
          </div>
        )}

        <div className="grid gap-3">
          {(info?.salas ?? []).map((s) => {
            const travada = !info?.aberta || s.bloqueadaParaMim || !!s.trancada || (s.lotadaParaMim && s.posicaoNaFila != null);
            return (
              <div key={s.id} className={cn('rounded-2xl p-4 ring-1', temaDaSala(s.id).card)}>
                <div className="flex items-start gap-3">
                  <span className="text-3xl leading-none">{s.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                      {s.nome}
                      <span className="whitespace-nowrap rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-200">{temaDaSala(s.id).chamas} {temaDaSala(s.id).selo}</span>
                    </p>
                    {RESUMO_DA_SALA[s.id]
                      ? <SaibaMais className="text-white/70" resumo={RESUMO_DA_SALA[s.id]}><span className="text-sm text-white/80">{s.descricao}</span></SaibaMais>
                      : <p className="text-sm text-white/70">{s.descricao}</p>}
                    {info?.aberta && (
                      <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-white/70">
                        <span className="flex items-center gap-1"><Users className="h-3 w-3" />{s.total}</span>
                        <span>💑 {s.contagem.casal}</span><span>👩 {s.contagem.mulher}</span><span>👨 {s.contagem.homem}</span>
                        {s.espiando > 0 && <span>👀 {s.espiando}</span>}
                        {!!s.aoVivo && <span className="rounded-full bg-red-600 px-2 font-bold text-white">🎥 {s.aoVivo === 1 ? '1 se exibindo' : `${s.aoVivo} se exibindo`}</span>}
                      </p>
                    )}
                  </div>
                </div>
                {info?.aberta && (
                  <Button
                    className={cn('mt-3 w-full', temaDaSala(s.id).botao)}
                    disabled={travada || entrando !== null}
                    onClick={() => void (s.lotadaParaMim ? entrarNaFila(s.id) : entrar(s.id))}
                  >
                    {s.trancada ? `🔒 Abre com mais ${s.faltamParaAbrir ?? ''} pessoa(s) na Casa`
                      : s.bloqueadaParaMim ? 'Só casais e mulheres'
                      : s.lotadaParaMim ? (s.posicaoNaFila ? `Na fila: você é o ${s.posicaoNaFila}º` : 'Sala cheia para homens · Entrar na fila')
                      : entrando === s.id ? 'Entrando…'
                      : info.podeFalar ? 'Entrar' : s.id === 'glory' ? 'Assine para entrar' : 'Espiar'}
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {info?.aberta && <CabinesAbertas salas={info.salas ?? []} onEspiar={(salaId, cabineId) => void espiarCabine(cabineId, salaId)} />}
        {info?.aberta && <CabinesFechadas cabines={info.cabinesFechadas ?? []} pedindo={pedindoCabine} onPedir={(c) => void pedirCabineFechada(c)} />}

        <div className="rounded-3xl bg-gradient-to-br from-fuchsia-800/60 to-rose-800/60 p-5">
          <p className="font-semibold">💋 O que rola lá dentro</p>
          <ul className="mt-2 grid gap-1.5 text-sm text-white/85">
            <li>🟢 Pulseira que mostra o que você topa</li>
            <li>💋 Jogos e desafios com a Lola</li>
            <li>👀 Cabine a dois, de porta aberta ou fechada</li>
            <li>🎁 +5 tokens por noite só por entrar</li>
          </ul>
          <details className="group mt-2 text-sm text-white/85">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center font-semibold text-fuchsia-200 underline-offset-2 hover:underline group-open:hidden">Ver tudo</summary>
            <ul className="grid gap-1.5">
              <li>🎭 Esposa no Palco: a sala vota no que ela faz</li>
              <li>💞 Diga em segredo o que te dá tesão e veja quem combina</li>
              <li>👑 Destaque da Semana: a Casa vota e quem ganha leva coroa</li>
              <li>🍸 Bar: pague um drink pra quem te chamou atenção</li>
              <li>😈 Desafios valendo tokens entre casais</li>
              <li>🎆 Show da Meia-Noite</li>
            </ul>
          </details>
        </div>

        <div className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
          <DestaqueDaCasa soCampeoes />
          <p className="mb-3 font-semibold">🏆 Ranking dos casais</p>
          <RankingDaCasa />
        </div>

        <button type="button" onClick={() => setFeedbackAberto(true)}
          className="w-full rounded-2xl bg-white/5 px-4 py-3 text-sm font-semibold text-fuchsia-100 ring-1 ring-white/10 hover:bg-white/10">
          💡 Dar sugestão para a equipe d'A Casa
        </button>

        <p className="px-2 text-center text-[11px] text-white/50">
          Regra da Casa: consentimento sempre. "Passo" é respeitado, ninguém é exposto e quem desrespeitar é removido. Só maiores de 18.
        </p>

      {sala}
      <ExibicaoDaSala sala={estado?.sala.id ?? null} nomeDaSala={estado?.sala.nome} slot={lugarDoVivo} onNoAr={setNoAr}
        exibicoes={estado?.exibicoes ?? SEM_EXIBICOES} pedindo={querExibir} onFecharPedido={fecharPedidoDeExibir}
        soOlhando={soOlhando} onPrecisaAssinar={abrirOferta} meuNome={meuNomeNaSala} naCabine={!!cabineAberta} onChamar={(p) => void convidar(p)} onVideoAberto={setVideoNaSala} abrirVivo={vivoDoAviso} onVivoAberto={vivoAberto} />
      <AvisoDeAoVivo naCasa escondido={!!cabineAberta} />
      {/* Retirado(a) da noite (27/11/2026): explica o motivo, quanto tempo vale e como falar com a equipe. */}
      <Dialog open={!!expulsao} onOpenChange={(v) => { if (!v) setExpulsao(null); }}>
        <DialogContent className="z-[9996] max-w-sm" data-testid="dialogo-expulsao">
          <DialogHeader><DialogTitle>🚫 Você foi retirado(a) d'A Casa nesta noite</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            <p><b>Motivo:</b> {expulsao?.motivo}</p>
            <p className="text-muted-foreground">Vale <b>só para hoje</b>: na próxima noite d'A Casa você pode entrar normalmente.</p>
            <p className="text-muted-foreground">As regras da Casa: respeito e consentimento, foto é convite (não cobrança), sem links nem contato de fora na sala e sem print.</p>
            <p className="text-muted-foreground">Achou que foi engano? Conte para a equipe o que aconteceu que a gente olha.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setExpulsao(null)}>Entendi</Button>
            <Button onClick={() => { setExpulsao(null); setFeedbackAberto(true); }}>Contar para a equipe</Button>
          </div>
        </DialogContent>
      </Dialog>
      <FeedbackDaCasa aberto={feedbackAberto} onFechar={() => setFeedbackAberto(false)} />
      <ConviteDeAmigosDaCasa aberto={conviteAmigos !== null} automatico={conviteAmigos === 'auto'} onFechar={() => setConviteAmigos(null)} />

      {/* Ver o perfil antes de aceitar (26/12/2026): o convite some enquanto o perfil está aberto e volta ao fechar. */}
      <Dialog open={recebidoAgora === 'convite' && !perfilAberto} onOpenChange={(v) => !v && void responderConvite(false)}>
        <DialogContent className="z-[9999] max-w-xs">
          <DialogHeader><DialogTitle>🚪 Convite pra cabine</DialogTitle></DialogHeader>
          {convite && (
            <div className="flex flex-col items-center gap-3 text-center">
              {estado?.sala_anonima ? <Avatar p={convite.de} tamanho="h-16 w-16" /> : (
                <button type="button" onClick={() => setPerfilAberto(convite.de.id)} aria-label={`Ver perfil de ${convite.de.nome}`}>
                  <Avatar p={convite.de} tamanho="h-16 w-16" />
                </button>
              )}
              <p className="text-sm"><b>{convite.de.nome}</b> ({ROTULO_CAT[convite.de.cat]}) quer ir pra cabine com você.</p>
              {!estado?.sala_anonima && (
                <Button variant="outline" className="h-11 w-full" data-testid="convite-ver-perfil" onClick={() => setPerfilAberto(convite.de.id)}>👀 Ver perfil antes</Button>
              )}
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="outline" className="h-11" onClick={() => void responderConvite(false)}>Agora não</Button>
                <Button className="h-11 bg-rose-600 hover:bg-rose-500" onClick={() => void responderConvite(true)}>Topo 🔥</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
