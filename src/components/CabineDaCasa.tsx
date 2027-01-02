import FundoAteABorda from '@/components/FundoAteABorda';
import { useDigitando } from '@/utils/useDigitando';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, ChevronLeft, ChevronRight, ImagePlus, LogOut, Send, X } from 'lucide-react';
import apiClient from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { profileService } from '@/services/api';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import EfeitoDaCasa, { temEfeito, useFilaDeEfeitos } from '@/components/EfeitoDaCasa';
import BotaoEfeitosDaCasa from '@/components/BotaoEfeitosDaCasa';
import CameraAoVivo, { MAX_VIDEO_SEG } from '@/components/CameraAoVivo';
import VerAoVivo from '@/components/VerAoVivo';
import AoVivoDaCabine, { temCameraAoVivo, type VivoDaCabine } from '@/components/AoVivoDaCabine';
import BotaoSomDaCasa from '@/components/BotaoSomDaCasa';
import CenaDaSala, { type FotoDeFundo } from '@/components/CenaDaSala';
import { tocarSomDaCasa } from '@/utils/somDaCasa';
import { ArrastaParaResponder, BotoesDeNovas, Citacao, LinhaNaoLidas, SugestoesDeMencao, TextoComMencoes } from '@/components/ChatDaCasaUi';
import { useRolagemDoChat } from '@/hooks/useRolagemDoChat';
import { useTeclado } from '@/hooks/useTeclado';

/**
 * Cabine d'A Casa (backend: rotas /api/casa/cabine/*).
 * A dois ou em grupo. A porta só abre quando TODOS de dentro querem; com a porta
 * aberta, quem está na sala espia (lê e vê as mídias, sem falar) e pode pedir
 * para entrar — todos de dentro precisam aprovar. Mídia de visualização única ou aberta, quem envia escolhe.
 */
/** 24/12/2026: no lugar do tutorial de 3 telas, o 🔥 só pisca até a pessoa tocar nele uma vez. */
const CHAVE_FOGO = 'nosigilo:tutorial-cabine-v1';
const jaTocouNoFogo = () => { try { return localStorage.getItem(CHAVE_FOGO) === '1'; } catch { return true; } };

type Pessoa = { id: string; nome: string; avatar: string | null; cat: string; naCasa?: boolean; topou?: boolean };
type Msg = { id: string; tipo: 'pessoa' | 'lola' | 'sistema' | 'midia' | 'acao'; autor?: Pessoa; texto: string; criadoEm: string; midia?: { tipo: 'foto' | 'video'; livre?: boolean }; efeito?: string;
  resposta?: { id: string; nome: string; trecho: string }; reacoes?: Record<string, string[]>; legenda?: string;
  /** Botões na mensagem da Lola: ações leves, topar esquentar, dado/provocação. */
  convite?: 'brincar' | 'liberar' | 'jogos' | 'voltar' };
// Ações leves que a Lola oferece direto na conversa (sem abrir o painel).
const ACOES_LEVES = ['beijo', 'pescoco', 'mao'];
const REACOES = ['🔥', '😈', '💦', '🍑', '🍆', '😍', '👀', '💋'];

// Ações da cabine (o backend confere etapa e tesão). Etapa 1 pede a cabine esquentada; etapa 2, tesão ≥ 40.
const ACOES: { id: string; emoji: string; rotulo: string; etapa: 0 | 1 | 2 }[] = [
  { id: 'beijo', emoji: '💋', rotulo: 'Beijar', etapa: 0 },
  { id: 'pescoco', emoji: '😮‍💨', rotulo: 'Pescoço', etapa: 0 },
  { id: 'mao', emoji: '🤚', rotulo: 'Passar a mão', etapa: 0 },
  { id: 'roupa', emoji: '👙', rotulo: 'Tirar a roupa', etapa: 0 },
  { id: 'colo', emoji: '🍑', rotulo: 'Sentar gostoso', etapa: 1 },
  { id: 'tocar', emoji: '🤤', rotulo: 'Tocar', etapa: 1 },
  { id: 'chupar', emoji: '👅', rotulo: 'Cair de boca', etapa: 1 },
  { id: 'chupar_buceta', emoji: '👅', rotulo: 'Chupar buceta', etapa: 1 },
  { id: 'chupar_pica', emoji: '🍆', rotulo: 'Chupar pica', etapa: 1 },
  { id: 'cabecinha', emoji: '😏', rotulo: 'Só a cabecinha', etapa: 1 },
  { id: 'cavalgar', emoji: '🔥', rotulo: 'Cavalgar na pica', etapa: 2 },
  { id: 'quatro', emoji: '🍑', rotulo: 'De quatro', etapa: 2 },
  { id: 'papai', emoji: '🛏️', rotulo: 'Papai e mamãe', etapa: 2 },
  { id: 'anal', emoji: '🍑', rotulo: 'Dar o cuzinho', etapa: 2 },
  { id: 'devagar', emoji: '🐢', rotulo: 'Mais devagar', etapa: 2 },
  { id: 'forte', emoji: '⚡', rotulo: 'Mais forte', etapa: 2 },
  { id: 'gozar', emoji: '💦', rotulo: 'Gozar', etapa: 2 },
];
const ETAPAS = ['😏 Esquentando', '🔥 Preliminares', '💦 Transa'];
// Cenas de casa de swing conforme quem está na cabine (o backend confere as categorias).
type Cat = 'casal' | 'mulher' | 'homem' | 'outros';
const CENAS: { id: string; emoji: string; rotulo: string; etapa: 0 | 1 | 2; quem: Cat; alvo: Cat }[] = [
  { id: 'cc_esposas_beijo', emoji: '👩‍❤️‍💋‍👩', rotulo: 'Esposas se beijam', etapa: 0, quem: 'casal', alvo: 'casal' },
  { id: 'cc_esposas_peitos', emoji: '👭', rotulo: 'Esposas se pegam', etapa: 1, quem: 'casal', alvo: 'casal' },
  { id: 'cc_marido_pega', emoji: '🕺', rotulo: 'Marido pega a outra', etapa: 1, quem: 'casal', alvo: 'casal' },
  { id: 'cc_troca', emoji: '💑🔄', rotulo: 'Trocar de casal', etapa: 2, quem: 'casal', alvo: 'casal' },
  { id: 'cc_esposa_da', emoji: '💃', rotulo: 'Esposa dá pro outro', etapa: 2, quem: 'casal', alvo: 'casal' },
  { id: 'cc_lado_a_lado', emoji: '🛏️🛏️', rotulo: 'Lado a lado', etapa: 2, quem: 'casal', alvo: 'casal' },
  { id: 'ch_marido_libera', emoji: '😈', rotulo: 'Marido libera a esposa', etapa: 0, quem: 'casal', alvo: 'homem' },
  { id: 'hc_toca_esposa', emoji: '🤚', rotulo: 'Tocar a esposa', etapa: 0, quem: 'homem', alvo: 'casal' },
  { id: 'ch_esposa_chupa', emoji: '🍆', rotulo: 'Esposa chupa ele', etapa: 1, quem: 'casal', alvo: 'homem' },
  { id: 'hc_esposa_chupa', emoji: '🍆', rotulo: 'Pôr pra fora', etapa: 1, quem: 'homem', alvo: 'casal' },
  { id: 'ch_dupla', emoji: '🔥', rotulo: 'Os dois nela', etapa: 2, quem: 'casal', alvo: 'homem' },
  { id: 'ch_esposa_provoca', emoji: '😈', rotulo: 'Ela provoca o marido', etapa: 2, quem: 'casal', alvo: 'homem' },
  { id: 'hc_come_esposa', emoji: '💦', rotulo: 'Comer a esposa', etapa: 2, quem: 'homem', alvo: 'casal' },
  { id: 'mc_beija_esposa', emoji: '💋', rotulo: 'Beijar a esposa', etapa: 0, quem: 'mulher', alvo: 'casal' },
  { id: 'mc_beijo_triplo', emoji: '💋', rotulo: 'Beijo triplo', etapa: 0, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_beija_solteira', emoji: '💋', rotulo: 'Esposa beija ela', etapa: 0, quem: 'casal', alvo: 'mulher' },
  { id: 'cm_beijo_triplo', emoji: '💋', rotulo: 'Beijo triplo', etapa: 0, quem: 'casal', alvo: 'mulher' },
  { id: 'mc_chupa_esposa', emoji: '👅', rotulo: 'Chupar a esposa', etapa: 1, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_esposa_chupa', emoji: '👅', rotulo: 'Esposa chupa ela', etapa: 1, quem: 'casal', alvo: 'mulher' },
  { id: 'mc_da_pro_marido', emoji: '🔥', rotulo: 'Dar pro marido', etapa: 2, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_marido_come', emoji: '🔥', rotulo: 'Marido come ela', etapa: 2, quem: 'casal', alvo: 'mulher' },
  { id: 'cm_vice_versa', emoji: '🔄', rotulo: 'Vice-versa', etapa: 2, quem: 'casal', alvo: 'mulher' },
  { id: 'mc_duas_chupam', emoji: '🍆', rotulo: 'Duas chupam o marido', etapa: 1, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_duas_chupam', emoji: '🍆', rotulo: 'Duas chupam o marido', etapa: 1, quem: 'casal', alvo: 'mulher' },
  { id: 'mc_marido_reveza', emoji: '🔄', rotulo: 'Marido reveza as duas', etapa: 2, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_marido_reveza', emoji: '🔄', rotulo: 'Marido reveza as duas', etapa: 2, quem: 'casal', alvo: 'mulher' },
  { id: 'mc_mete_e_chupa', emoji: '🔥', rotulo: 'Marido mete, ela te chupa', etapa: 2, quem: 'mulher', alvo: 'casal' },
  { id: 'cm_mete_e_chupa', emoji: '🔥', rotulo: 'Marido mete, ela chupa ela', etapa: 2, quem: 'casal', alvo: 'mulher' },
  { id: 'hc_mete_e_chupa', emoji: '🔥', rotulo: 'Marido mete, ela te chupa', etapa: 2, quem: 'homem', alvo: 'casal' },
  { id: 'ch_mete_e_chupa', emoji: '🔥', rotulo: 'Marido mete, ela chupa ele', etapa: 2, quem: 'casal', alvo: 'homem' },
  { id: 'hc_da_e_chupa', emoji: '😈', rotulo: 'Ela dá e chupa o marido', etapa: 2, quem: 'homem', alvo: 'casal' },
  { id: 'ch_da_e_chupa', emoji: '😈', rotulo: 'Ela dá e chupa o marido', etapa: 2, quem: 'casal', alvo: 'homem' },
  { id: 'hc_olha_amor', emoji: '👀', rotulo: '"Olha, amor…"', etapa: 2, quem: 'homem', alvo: 'casal' },
  { id: 'hc_esposa_quatro', emoji: '🍑', rotulo: 'Esposa de quatro', etapa: 2, quem: 'homem', alvo: 'casal' },
  { id: 'ch_esposa_quatro', emoji: '🍑', rotulo: 'Esposa de quatro', etapa: 2, quem: 'casal', alvo: 'homem' },
];
// Ações que dependem do corpo de quem recebe (o backend confere igual): mulher não recebe "Chupar pica".
const PRECISA_DO_ALVO: Record<string, string[]> = {
  chupar_pica: ['homem', 'casal', 'outros'],
  chupar_buceta: ['mulher', 'casal', 'outros'],
};
const combinaCom = (acaoId: string, cat?: string) => !cat || !PRECISA_DO_ALVO[acaoId] || PRECISA_DO_ALVO[acaoId].includes(cat);
// E as que dependem do corpo de quem faz (mulher não "esfrega a cabecinha").
const PRECISA_DE_QUEM: Record<string, string[]> = { cabecinha: ['homem', 'casal', 'outros'] };
const combinaComigo = (acaoId: string, cat?: string) => !cat || !PRECISA_DE_QUEM[acaoId] || PRECISA_DE_QUEM[acaoId].includes(cat);
// 02/01/2027: "na pica" e "dar" só valem se quem recebe tem com o quê. Com uma mulher, ou
// de homem para casal (a esposa), o botão e a frase mudam de lado (igual ao backend).
const ROTULO_TROCADO: Record<string, string> = { cavalgar: 'Cavalgar', anal: 'Comer o cuzinho' };
const rotuloDaAcao = (a: { id: string; rotulo: string }, eu?: string, alvo?: string) =>
  (alvo === 'mulher' || (eu === 'homem' && alvo === 'casal')) ? (ROTULO_TROCADO[a.id] ?? a.rotulo) : a.rotulo;
// 05/12/2026: respostas de um toque, copiadas do jeito que as pessoas falam nas cabines.
// Só aparecem quando a conversa já esquentou.
const RESPOSTAS_QUENTES = ['Vem 😈', 'Manda foto 📸', 'Não para', 'Devagarinho', 'Mais forte', 'Que delícia 🔥', 'Tô quase 💦'];
const TITULO_CENA: Record<string, string> = { 'casal-casal': 'Troca de casais', 'casal-homem': 'Casal + solteiro', 'homem-casal': 'Casal + solteiro', 'casal-mulher': 'Casal + solteira', 'mulher-casal': 'Casal + solteira' };
type Entrada = Pessoa & { tipo: 'pedido' | 'convite'; aprovei: boolean; aprovados: number; convidadoAceitou: boolean };
type Cabine = {
  id: string; membros: Pessoa[]; aberta: boolean; votosPorta: number; voteiPorta: boolean; espectadores: number;
  /** Foto sorteada ao abrir a cabine (a galeria fica no admin). */
  fundo?: FotoDeFundo | null;
  espiandoLista?: Pessoa[]; anonima?: boolean;
  /** "Não aceitar pedidos": a cabine some da lista de fechadas da entrada. */
  semPedidos?: boolean;
  /** Meu id nesta cabine; decido = sou um dos dois que abriram (aprovo entradas); precisam = quantos aprovam. */
  eu?: string | null; decido?: boolean; precisam?: number;
  souMembro: boolean; souEspectador: boolean; entradas: Entrada[]; pedi: boolean; mensagens: Msg[];
  quente: boolean; votosQuente: number; voteiQuente: boolean; nivel: number; calor?: number; nivelLiberado?: number;
  /** Câmera ao vivo entre os dois (só cabine a dois). */
  vivoLiberado?: boolean; vivo?: VivoDaCabine | null;
  /** Dá para deixar quem espia ver as câmeras; e as câmeras que eu, espiando, posso ver. */
  plateiaLiberada?: boolean; cameras?: { id: string; nome: string }[];
};

/** Topou liberar preliminares e transa (servidor antigo não manda: vale como sim). */
const topa = (m: { topou?: boolean }) => m.topou !== false;
const erroDe = (e: unknown, padrao: string) => (e as any)?.response?.data?.message || padrao;

function Foto({ p, tamanho = 'h-8 w-8' }: { p: Pessoa; tamanho?: string }) {
  return (
    <div className={cn('shrink-0 overflow-hidden rounded-full bg-zinc-700 ring-2 ring-fuchsia-500/60', tamanho)}>
      {p.avatar
        ? <img src={resolveServerUrl(p.avatar)} alt={p.nome} className="h-full w-full object-cover" />
        : <div className="flex h-full w-full items-center justify-center text-xs font-bold">{p.nome.charAt(0)}</div>}
    </div>
  );
}

export default function CabineDaCasa({
  cabineId, modo, meuIdPublico: meuIdDaSala, convidaveis, onVoltar, onSaiu, outrasCabines = [], onTrocar, onVerPerfil, onChamarParaOutra,
  paraEspiar = [], onPular, onVerOutras, onPrecisaAssinar,
}: {
  /** Outras cabines em que estou (para alternar). */
  outrasCabines?: { id: string; nomes: string; novas?: number }[];
  onTrocar?: (id: string) => void;
  onVerPerfil?: (id: string) => void;
  /** Chamar quem está espiando para uma conversa privada nova (outra cabine). */
  onChamarParaOutra?: (p: Pessoa) => void;
  cabineId: string;
  modo: 'membro' | 'espiar';
  meuIdPublico: string | null;
  /** Quem está na sala agora (para convidar). */
  convidaveis: Pessoa[];
  onVoltar: () => void;
  onSaiu: () => void;
  /** Espiando: as cabines de porta aberta da sala (com esta), para pular de uma para outra. */
  paraEspiar?: string[];
  onPular?: (id: string) => void;
  /** Só há esta na sala, mas tem outras na Casa. */
  onVerOutras?: () => void;
  /** Sem assinatura: abre a oferta em vez de só avisar. */
  onPrecisaAssinar?: () => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { on, off } = useSocket();
  const [cab, setCab] = useState<Cabine | null>(null);
  // O servidor diz quem sou eu nesta cabine: na sala anônima o id da sala muda quando a
  // pessoa cai e volta, e aí ela aparecia como "outro" e não conseguia escolher com quem agir.
  const meuIdPublico = cab?.eu ?? meuIdDaSala;
  // "Fulano está digitando…" na cabine (ref para o ouvinte do socket não se reinscrever).
  const digitando = useDigitando(cabineId ? `/casa/cabine/${cabineId}/digitando` : null, meuIdPublico);
  const digitandoRef = useRef(digitando);
  digitandoRef.current = digitando;
  const [escolhendoPara, setEscolhendoPara] = useState<string | null>(null);
  const [entradaAberta, setEntradaAberta] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [vistas, setVistas] = useState<string[]>([]);
  const [vendo, setVendo] = useState<{ url: string; mime: string | null; msg: Msg } | null>(null);
  const [comentario, setComentario] = useState('');
  const [respondendo, setRespondendo] = useState<Msg | null>(null);
  const [reagindoEm, setReagindoEm] = useState<string | null>(null);
  const [convidando, setConvidando] = useState(false);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [tipoEnviando, setTipoEnviando] = useState<'foto' | 'video'>('foto');
  const [cameraAberta, setCameraAberta] = useState(false);
  const [pedindoVivo, setPedindoVivo] = useState(false);
  const fecharPedidoVivo = useCallback(() => setPedindoVivo(false), []);
  // Enviando foto/vídeo conta como "digitando": o outro vê e a Lola não interrompe (05/12/2026).
  useEffect(() => {
    if (enviando === null) return;
    digitandoRef.current.digitei();
    const t = window.setInterval(() => digitandoRef.current.digitei(), 3000);
    return () => window.clearInterval(t);
  }, [enviando === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const [midiaUnica, setMidiaUnica] = useState(true);
  // Mídia "para todos": a miniatura aparece direto na conversa.
  const [urlsLivres, setUrlsLivres] = useState<Record<string, { url: string; mime: string | null }>>({});
  const [acoesAbertas, setAcoesAbertas] = useState(false);
  // Alguém de dentro quer liberar: pergunta na hora para quem ainda não topou.
  const [pedidoEsquentar, setPedidoEsquentar] = useState<string | null>(null);
  // Aba do painel de ações; quando a Lola libera um nível novo, a aba pula para ele.
  const [aba, setAba] = useState(0);
  const [fogoPiscando, setFogoPiscando] = useState(() => !jaTocouNoFogo());
  const nivelLiberado = cab?.nivelLiberado ?? 0;
  useEffect(() => { setAba(nivelLiberado); }, [nivelLiberado]);
  const [espiaoAberto, setEspiaoAberto] = useState<Pessoa | null>(null);
  // Escolher a provocação da lista ou escrever a sua.
  const [escolhendoProvocacao, setEscolhendoProvocacao] = useState(false);
  const [provocacoes, setProvocacoes] = useState<{ nivel: number; itens: { id: string; texto: string; usada: boolean }[] }[]>([]);
  const [provocacaoEscrita, setProvocacaoEscrita] = useState('');
  const [alvo, setAlvo] = useState<string | null>(null);
  // Na cabine os dois estão envolvidos: efeito sempre grande, em fila (27/11/2026).
  const filaDeEfeitos = useFilaDeEfeitos();
  const adicionarEfeito = filaDeEfeitos.adicionar;
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const fim = useRef<HTMLDivElement>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const rota = modo === 'espiar' ? 'espiar' : 'estado';
      const { data } = await apiClient.post(`/casa/cabine/${cabineId}/${rota}`);
      setCab(data.cabine);
    } catch (e) {
      if (onPrecisaAssinar && (e as any)?.response?.data?.error === 'premium_required') { onPrecisaAssinar(); return; }
      toast({ title: erroDe(e, 'Essa cabine fechou.') });
      onSaiu();
    }
  }, [cabineId, modo, toast, onSaiu, onPrecisaAssinar]);
  useEffect(() => { void carregar(); }, [carregar]);
  // Parou de espiar (voltou ou pulou de cabine): sai da lista de quem olha na hora, sem esperar 75 s.
  useEffect(() => {
    if (modo !== 'espiar') return;
    return () => { void apiClient.post(`/casa/cabine/${cabineId}/sair`, { soEspiar: true })?.catch?.(() => {}); };
  }, [cabineId, modo]);
  // Quem espia avisa que continua olhando (senão sai sozinho em ~75s).
  useEffect(() => {
    const t = setInterval(() => { void apiClient.post(`/casa/cabine/${cabineId}/estado`).then((r) => setCab(r.data.cabine)).catch(() => {}); }, 25_000);
    return () => clearInterval(t);
  }, [cabineId]);

  useEffect(() => {
    const aoEstado = (d: { cabine: Cabine }) => { if (d.cabine.id === cabineId) setCab(d.cabine); };
    const aoMsg = (d: { cabineId: string; msg: Msg }) => {
      if (d.cabineId !== cabineId) return;
      digitandoRef.current.falou(d.msg.autor?.id);
      setCab((c) => c ? { ...c, mensagens: [...c.mensagens.slice(-299), d.msg] } : c);
      if (temEfeito(d.msg.efeito)) adicionarEfeito({ id: d.msg.id, efeito: d.msg.efeito!, texto: d.msg.texto, modo: 'cheio' });
      else if (d.msg.tipo === 'lola' && /liberei/.test(d.msg.texto)) void tocarSomDaCasa('nivel');
      else if (d.msg.tipo === 'lola' && /DADO/.test(d.msg.texto)) void tocarSomDaCasa('dado');
      else if (d.msg.tipo === 'midia' && d.msg.autor?.id !== meuIdPublico) void tocarSomDaCasa('chegou');
      // O outro fez uma ação ou a Lola liberou nível: o 🔥 pisca (sem abrir o painel por cima do chat).
      if ((d.msg.tipo === 'acao' && d.msg.autor?.id !== meuIdPublico) || (d.msg.tipo === 'lola' && /liberei/.test(d.msg.texto))) setFogoPiscando(true);
    };
    const aoEsquentar = (d: { cabineId: string; nome: string }) => {
      if (d.cabineId !== cabineId) return;
      void tocarSomDaCasa('fogo');
      try { navigator.vibrate?.([120, 60, 120]); } catch { /* sem vibração */ }
      setPedidoEsquentar(d.nome);
    };
    on('casa.cabine.esquentar', aoEsquentar);
    const aoFechou = (d: { cabineId: string; porta?: boolean }) => {
      if (d.cabineId !== cabineId) return;
      void tocarSomDaCasa('porta_fechar');
      toast({ title: d.porta ? '🔒 Fecharam a porta da cabine' : 'A cabine fechou' });
      onSaiu();
    };
    const aoRemovida = (d: { cabineId: string; id: string }) => {
      if (d.cabineId === cabineId) setCab((c) => c ? { ...c, mensagens: c.mensagens.filter((m) => m.id !== d.id) } : c);
    };
    const aoReacao = (d: { cabineId: string; mensagemId: string; reacoes: Record<string, string[]> }) => {
      if (d.cabineId === cabineId) setCab((c) => c ? { ...c, mensagens: c.mensagens.map((m) => m.id === d.mensagemId ? { ...m, reacoes: d.reacoes } : m) } : c);
    };
    on('casa.cabine.reacao', aoReacao);
    const aoDigitando = (d: { cabineId: string; id: string; nome: string }) => { if (d.cabineId === cabineId) digitandoRef.current.chegou(d.id, d.nome); };
    on('casa.cabine.digitando', aoDigitando);
    on('casa.cabine.estado', aoEstado); on('casa.cabine.mensagem', aoMsg); on('casa.cabine.fechou', aoFechou); on('casa.cabine.mensagem.removida', aoRemovida);
    return () => { off('casa.cabine.digitando', aoDigitando); off('casa.cabine.esquentar', aoEsquentar); off('casa.cabine.reacao', aoReacao); off('casa.cabine.estado', aoEstado); off('casa.cabine.mensagem', aoMsg); off('casa.cabine.fechou', aoFechou); off('casa.cabine.mensagem.removida', aoRemovida); };
  }, [on, off, cabineId, toast, onSaiu, meuIdPublico]);
  // Rolagem estilo WhatsApp: só desce sozinho se a pessoa já está no fim.
  // @menções: só quem está dentro da cabine.
  const meuNomeNaCabine = cab?.membros?.find((x) => x.id === meuIdPublico)?.nome;
  const nomesNaCabine = (cab?.membros ?? []).map((x) => x.nome);
  const teclado = useTeclado();
  const acoesVisiveis = acoesAbertas && !teclado.aberto;
  const rolagem = useRolagemDoChat({ chave: `cab:${cabineId}`, mensagens: cab?.mensagens, meuId: meuIdPublico ?? '', meuNome: meuNomeNaCabine });
  const irParaCitada = (id: string) => {
    if (!rolagem.irPara(id)) toast({ title: 'Essa mensagem já saiu do histórico da cabine.' });
  };
  // Porta abrindo/fechando e gente entrando: som (não na primeira carga).
  const antes = useRef<{ aberta: boolean; membros: number } | null>(null);
  useEffect(() => {
    if (!cab) return;
    const agora = { aberta: !!cab.aberta, membros: cab.membros?.length ?? 0 };
    const a = antes.current;
    antes.current = agora;
    if (!a) return;
    if (agora.aberta !== a.aberta) void tocarSomDaCasa(agora.aberta ? 'porta_abrir' : 'porta_fechar');
    else if (agora.membros > a.membros) void tocarSomDaCasa('porta_abrir');
  }, [cab?.aberta, cab?.membros?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (rota: string, corpo?: unknown) => {
    try { return (await apiClient.post(`/casa/cabine/${cabineId}/${rota}`, corpo)).data; }
    catch (e) { toast({ title: erroDe(e, 'Não foi possível agora.'), variant: 'destructive' }); return null; }
  };
  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    const resp = respondendo;
    setTexto('');
    setRespondendo(null);
    if (!(await post('mensagem', { texto: t, ...(resp ? { respostaA: resp.id } : {}) }))) { setTexto(t); setRespondendo(resp); }
  };
  const reagir = async (m: Msg, emoji: string) => {
    setReagindoEm(null);
    const r = await post('reagir', { mensagemId: m.id, emoji });
    if (r?.reacoes) setCab((c) => c ? { ...c, mensagens: c.mensagens.map((x) => x.id === m.id ? { ...x, reacoes: r.reacoes } : x) } : c);
  };
  // Comentário feito com a foto/vídeo aberto: vai para a cabine respondendo a mídia.
  const comentarMidia = async () => {
    const t = comentario.trim();
    if (!t || !vendo) return;
    setComentario('');
    if (await post('mensagem', { texto: t, respostaA: vendo.msg.id })) toast({ title: 'Comentário enviado 😏' });
    else setComentario(t);
  };
  const Acoes = ({ m }: { m: Msg }) => {
    const reacoes = Object.entries(m.reacoes ?? {}).filter(([, ids]) => ids.length > 0);
    if (!cab?.souMembro && reacoes.length === 0) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {reacoes.map(([emoji, ids]) => (
          <button key={emoji} type="button" disabled={!cab?.souMembro} onClick={() => void reagir(m, emoji)}
            className={cn('rounded-full px-1.5 py-0.5 text-[11px]', meuIdPublico && ids.includes(meuIdPublico) ? 'bg-rose-600/60 ring-1 ring-rose-300' : 'bg-black/30')}>
            {emoji} {ids.length}
          </button>
        ))}
        {cab?.souMembro && (
          <>
            <button type="button" onClick={() => setReagindoEm(reagindoEm === m.id ? null : m.id)} className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-white" aria-label="Reagir">😈+</button>
            <button type="button" onClick={() => setRespondendo(m)} className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-white" aria-label="Responder">↩️</button>
            {m.autor?.id === meuIdPublico && (m.tipo === 'pessoa' || m.tipo === 'midia') && (
              <button type="button" aria-label="Apagar" className="rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] text-white/60 hover:text-rose-300"
                onClick={() => {
                  if (!window.confirm('Apagar para todos da cabine?')) return;
                  void post(`mensagem/${m.id}/apagar`).then((r) => { if (r) setCab((c) => c ? { ...c, mensagens: c.mensagens.filter((x) => x.id !== m.id) } : c); });
                }}>🗑️</button>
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
  // Duração de um vídeo escolhido pelo seletor nativo (quando a câmera do navegador não abre).
  const duracaoDoVideo = (arquivo: File) => new Promise<number>((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(arquivo);
    v.preload = 'metadata';
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number.isFinite(v.duration) ? v.duration : 0); };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    v.src = url;
  });
  const enviarMidia = async (arquivo?: File) => {
    if (!arquivo) return;
    const ehVideo = arquivo.type ? arquivo.type.startsWith('video/') : /\.(mp4|mov|m4v|webm|3gp)$/i.test(arquivo.name);
    if (ehVideo && (await duracaoDoVideo(arquivo)) > MAX_VIDEO_SEG + 1) {
      toast({ title: 'Vídeo longo demais', description: `Na cabine o vídeo vai até ${MAX_VIDEO_SEG} segundos.`, variant: 'destructive' });
      if (camera.current) camera.current.value = '';
      if (galeria.current) galeria.current.value = '';
      return;
    }
    setTipoEnviando(ehVideo ? 'video' : 'foto');
    setEnviando(0);
    try {
      const up = await profileService.uploadMedia(arquivo, { source: 'chat' }, (p) => setEnviando(Math.min(100, p)));
      setEnviando(100);
      // O que estiver escrito na caixa vai junto como observação (como no WhatsApp).
      const legenda = texto.trim();
      if (await post('midia', { mediaId: up.id, livre: !midiaUnica, ...(legenda ? { legenda } : {}) }) && legenda) setTexto('');
    } catch (e) {
      toast({ title: erroDe(e, (e as Error)?.message || 'Não foi possível enviar.'), variant: 'destructive' });
    } finally {
      setEnviando(null);
      if (camera.current) camera.current.value = '';
      if (galeria.current) galeria.current.value = '';
    }
  };
  const carregarLivre = async (m: Msg) => {
    try {
      const { data } = await apiClient.post(`/casa/cabine/${cabineId}/midia/${m.id}/ver`);
      setUrlsLivres((u) => ({ ...u, [m.id]: { url: data.url, mime: data.mime ?? null } }));
    } catch { /* fica o botão "Ver" */ }
  };
  const qtdMensagens = cab?.mensagens.length ?? 0;
  // Só a última mensagem de cada convite mostra botões (sem repetir na conversa).
  const ultimoConvite = new Map<string, string>();
  for (const m of cab?.mensagens ?? []) if (m.convite) ultimoConvite.set(m.convite, m.id);
  useEffect(() => {
    for (const m of cab?.mensagens ?? []) if (m.tipo === 'midia' && m.midia?.livre && !urlsLivres[m.id]) void carregarLivre(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qtdMensagens, cabineId]);
  const ver = async (m: Msg) => {
    try {
      const { data } = await apiClient.post(`/casa/cabine/${cabineId}/midia/${m.id}/ver`);
      setComentario('');
      setVendo({ url: data.url, mime: data.mime, msg: m });
    } catch (e) { toast({ title: erroDe(e, 'Essa mídia não está mais disponível.') }); }
    if (!m.midia?.livre) setVistas((v) => [...v, m.id]);
  };
  const abrirProvocacoes = async () => {
    setEscolhendoProvocacao(true);
    try { setProvocacoes((await apiClient.get(`/casa/cabine/${cabineId}/provocacoes`)).data.niveis ?? []); } catch { /* lista vazia: dá para sortear ou escrever */ }
  };
  const mandarProvocacao = async (corpo: { escolha?: string; texto?: string; dado?: boolean }) => {
    if (await post('provocacao', corpo)) { setEscolhendoProvocacao(false); setProvocacaoEscrita(''); }
  };
  const agir = async (acao: string) => {
    const quente = ((ACOES.find((a) => a.id === acao) ?? CENAS.find((a) => a.id === acao))?.etapa ?? 0) >= 1;
    const outros = (cab?.membros ?? []).filter((m) => m.id !== meuIdPublico && (!quente || topa(m)));
    const com = outros.length === 1 ? outros[0].id : outros.some((o) => o.id === alvo) ? alvo : null;
    // Mais de uma pessoa e ninguém escolhido: pergunta com quem, já com as fotos.
    if (!com) { setAcoesAbertas(true); setEscolhendoPara(acao); return; }
    await post('acao', { acao, alvo: com });
  };
  const sair = async () => {
    await post('sair');
    onSaiu();
  };
  const continuarNoChat = async () => {
    const r = await post('conversa');
    if (r?.conversationId) navigate(`/chat/${r.conversationId}`);
  };

  // Pular de cabine: setas ou arrastar para o lado, como nos stories.
  const posicao = paraEspiar.indexOf(cabineId);
  const pular = (passo: 1 | -1) => {
    if (paraEspiar.length < 2 || !onPular) return;
    onPular(paraEspiar[(Math.max(0, posicao) + passo + paraEspiar.length) % paraEspiar.length]);
  };
  const podePular = modo === 'espiar' && !cab?.souMembro && paraEspiar.length > 1 && !!onPular;

  if (!cab) {
    return <div className="fixed inset-0 z-[9993] flex items-center justify-center bg-zinc-950 text-white/70">Abrindo a cabine…</div>;
  }
  const idsDentro = new Set(cab.membros.map((m) => m.id));
  return (
    <>
    <FundoAteABorda className="z-[9992] bg-gradient-to-b from-[#2a0010] via-[#160008] to-black">
      {cab.fundo && <CenaDaSala salaId="quarto" foto={cab.fundo} />}
    </FundoAteABorda>
    <div className="fixed inset-0 z-[9993] flex flex-col text-white"
      style={teclado.estilo ?? { paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      onTouchStart={(e) => { toque.current = podePular && !vendo && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
      onTouchEnd={(e) => {
        const de = toque.current; toque.current = null;
        if (!de) return;
        const x = e.changedTouches[0].clientX - de.x;
        if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(e.changedTouches[0].clientY - de.y)) pular(x < 0 ? 1 : -1);
      }}>
      {/* Luz vermelha de cabine: deixa claro que aqui não é a sala. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,rgba(225,29,72,0.35),transparent_70%)]" />
      {filaDeEfeitos.atual && <EfeitoDaCasa key={filaDeEfeitos.atual.id} efeito={filaDeEfeitos.atual.efeito} onFim={filaDeEfeitos.terminar} />}
      <div className="relative bg-gradient-to-r from-rose-700 via-red-600 to-rose-700 py-1 text-center text-[11px] font-black uppercase tracking-[0.15em] shadow-[0_0_20px_rgba(225,29,72,0.6)]">
        {cab.souEspectador && !cab.souMembro
          ? `👀 Você está espiando${podePular && posicao >= 0 ? ` · ${posicao + 1} de ${paraEspiar.length}` : ''}`
          : cab.aberta ? `👀 Porta aberta${cab.espectadores ? ` · ${cab.espectadores} espiando` : ''}` : '🔒 Só vocês'}
      </div>
      <div className="relative flex items-center gap-2 border-b border-rose-500/30 px-3 py-2">
        <button type="button" onClick={onVoltar} className="rounded-full p-2 hover:bg-white/10" aria-label="Voltar à sala"><ArrowLeft className="h-5 w-5" /></button>
        <div className="flex -space-x-2">
          {cab.membros.slice(0, 4).map((m) => (
            <button key={m.id} type="button" disabled={!!cab.anonima || !onVerPerfil || m.id === meuIdPublico}
              onClick={() => onVerPerfil?.(m.id)} aria-label={`Ver perfil de ${m.nome}`} className="rounded-full">
              <Foto p={m} />
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {(cab.souMembro && cab.membros.length > 1 ? cab.membros.filter((m) => m.id !== meuIdPublico) : cab.membros).map((m, i) => (
              <span key={m.id} className={cn(m.naCasa === false && 'text-white/45')}>
                {i > 0 && ', '}
                {!cab.anonima && onVerPerfil && m.id !== meuIdPublico
                  ? <button type="button" onClick={() => onVerPerfil(m.id)} className="hover:underline">{m.nome}</button>
                  : m.nome}
                {m.naCasa === false && ' 📴'}
              </span>
            ))}
          </p>
          {cab.membros.some((m) => m.naCasa === false && m.id !== meuIdPublico) && (
            <p className="text-[11px] font-semibold text-amber-300">📴 {cab.membros.filter((m) => m.naCasa === false && m.id !== meuIdPublico).map((m) => m.nome).join(', ')} saiu da Casa por enquanto</p>
          )}
        </div>
        <BotaoSomDaCasa />
        <BotaoEfeitosDaCasa />
        {cab.souMembro && (
          <button type="button" onClick={() => void sair()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sair da cabine" title="Sair da cabine">
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>

      {outrasCabines.length > 0 && onTrocar && (
        <div className="relative flex gap-1.5 overflow-x-auto border-b border-rose-500/20 bg-black/30 px-3 py-1.5">
          <span className="shrink-0 py-1 text-[11px] text-white/60">Suas cabines:</span>
          <span className="shrink-0 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold">Esta</span>
          {outrasCabines.map((o) => (
            <button key={o.id} type="button" onClick={() => onTrocar(o.id)}
              aria-label={o.novas ? `${o.nomes}: ${o.novas} novidade${o.novas === 1 ? '' : 's'}` : o.nomes}
              className={cn('flex max-w-[11rem] shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] hover:bg-white/20', o.novas ? 'bg-rose-500/25 font-bold ring-1 ring-rose-400' : 'bg-white/10')}>
              <span className="truncate">🚪 {o.nomes}</span>
              {!!o.novas && <span className="shrink-0 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold leading-4 text-white">{o.novas > 9 ? '9+' : o.novas}</span>}
            </button>
          ))}
        </div>
      )}
      {cab.souMembro && (cab.espiandoLista?.length ?? 0) > 0 && (
        <div className="relative flex items-center gap-1.5 overflow-x-auto border-b border-rose-500/20 bg-black/20 px-3 py-1.5">
          {cab.espiandoLista!.map((p) => (
            <button key={p.id} type="button" onClick={() => setEspiaoAberto(p)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 py-0.5 pl-0.5 pr-2 text-[11px] hover:bg-white/20">
              <Foto p={p} tamanho="h-5 w-5" /> {p.nome}
            </button>
          ))}
        </div>
      )}
      {cab.souMembro && <AoVivoDaCabine cabineId={cabineId} vivo={cab.vivo ?? null} pedindo={pedindoVivo} onFecharPedido={fecharPedidoVivo} onCabine={setCab} meuNome={meuNomeNaCabine}
        podePlateia={!!cab.plateiaLiberada && cab.aberta} espiando={cab.espectadores} />}
      {cab.souEspectador && !cab.souMembro && !!cab.cameras?.length && (
        <div className="relative flex h-[36dvh] w-full shrink-0 gap-px bg-black">
          {cab.cameras.map((x) => <VerAoVivo key={x.id} id={x.id} nome={x.nome} meuNome={convidaveis.find((y) => y.id === meuIdPublico)?.nome ?? meuNomeNaCabine} className="h-full min-w-0 flex-1" />)}
        </div>
      )}
      {cab.souMembro && (
        <div className="space-y-2 border-b border-white/10 px-3 py-1.5">
          {/* Uma linha só (rola para o lado no celular) para sobrar tela para a conversa. */}
          <div className="flex gap-1.5 overflow-x-auto">
            {cab.vivoLiberado && !cab.vivo && temCameraAoVivo() && (
              <button type="button" onClick={() => setPedindoVivo(true)} title="Os dois precisam topar."
                className="shrink-0 rounded-full bg-gradient-to-r from-fuchsia-600 to-rose-600 px-2.5 py-1 text-[11px] font-bold">🎥 Ao vivo</button>
            )}
            {!cab.aberta && (cab.vivo?.fase !== 'ligado' || cab.plateiaLiberada) && (
              <button type="button" title="A porta só abre quando todos aqui dentro querem."
                onClick={() => void post('porta', { abrir: !cab.voteiPorta, aoVivo: cab.vivo?.fase === 'ligado' })}
                className={cn('shrink-0 rounded-full border border-amber-400 px-2.5 py-1 text-[11px] font-bold text-amber-200', cab.voteiPorta && 'bg-amber-500/20')}>
                {cab.voteiPorta ? `👀 Esperando ${cab.votosPorta}/${cab.membros.length}` : cab.vivo?.fase === 'ligado' ? '👀 Deixar espiarem' : '👀 Abrir porta'}
              </button>
            )}
            {!cab.aberta && (
              <button type="button" title="Com a porta fechada, quem está na entrada da Casa vê que tem cabine rolando (sem nomes) e pode pedir para entrar."
                onClick={() => void post('pedidos', { aceitar: !!cab.semPedidos })}
                className={cn('shrink-0 rounded-full border px-2.5 py-1 text-[11px]', cab.semPedidos ? 'border-rose-400 text-rose-200' : 'border-white/20')}>
                {cab.semPedidos ? '🔕 Sem pedidos' : '🙋 Aceitando pedidos'}
              </button>
            )}
            {/* Quem pediu para entrar: só a foto, junto da porta (toque para decidir). */}
            {cab.entradas.map((e) => (
              <button key={e.id} type="button" onClick={() => setEntradaAberta(entradaAberta === e.id ? null : e.id)}
                aria-label={`${e.nome} quer entrar`} title={`${e.nome} quer entrar`}
                className={cn('relative shrink-0 rounded-full', entradaAberta === e.id && 'ring-2 ring-amber-400')}>
                <Foto p={e} tamanho="h-7 w-7" />
                <span className="absolute -bottom-1 -right-1 text-[10px]">{e.tipo === 'pedido' ? '🙋' : '✉️'}</span>
                {cab.decido && !e.aprovei && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-zinc-950" />}
              </button>
            ))}
            <button type="button" onClick={() => setConvidando((v) => !v)} className="shrink-0 rounded-full border border-white/20 px-2.5 py-1 text-[11px]">➕ Convidar</button>
            {cab.membros.length === 2 && (
              <button type="button" onClick={() => void continuarNoChat()} className="shrink-0 rounded-full border border-white/20 px-2.5 py-1 text-[11px]">💬 Chat</button>
            )}
            {cab.aberta && (
              <button type="button" onClick={() => void post('porta', { abrir: false })}
                className="shrink-0 rounded-full px-2 py-1 text-[11px] text-white/60">🔒 Fechar porta</button>
            )}
          </div>
          {convidando && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {convidaveis.filter((p) => !idsDentro.has(p.id) && p.id !== meuIdPublico).map((p) => (
                <button key={p.id} type="button" onClick={() => { setConvidando(false); void post('convidar', { para: p.id }); }}
                  className="flex w-14 shrink-0 flex-col items-center gap-1">
                  <Foto p={p} tamanho="h-10 w-10" />
                  <span className="w-full truncate text-center text-[10px]">{p.nome}</span>
                </button>
              ))}
              {convidaveis.filter((p) => !idsDentro.has(p.id) && p.id !== meuIdPublico).length === 0 && <p className="text-xs text-white/60">Ninguém mais na sala agora.</p>}
            </div>
          )}
          {cab.entradas.filter((e) => e.id === entradaAberta).map((e) => (
            <div key={e.id} className="flex items-center gap-2 rounded-xl bg-white/5 p-2">
              <Foto p={e} />
              <p className="min-w-0 flex-1 text-xs">
                <b>{e.nome}</b> {e.tipo === 'pedido' ? 'quer participar 🙋' : e.convidadoAceitou ? 'aceitou o convite' : 'foi convidado(a)'}
                <span className="text-white/50"> · {e.aprovados}/{cab.precisam ?? cab.membros.length} aprovaram</span>
                {!cab.decido && <span className="block text-white/50">Quem decide são os dois que abriram a cabine.</span>}
              </p>
              {cab.decido && !e.aprovei && (
                <>
                  <Button size="sm" className="h-7 bg-emerald-600 px-2 text-xs hover:bg-emerald-500" onClick={() => { setEntradaAberta(null); void post(`entrada/${e.id}`, { aprovar: true }); }}>Aprovar</Button>
                  <Button size="sm" variant="outline" className="h-7 border-white/20 bg-transparent px-2 text-xs text-white" onClick={() => { setEntradaAberta(null); void post(`entrada/${e.id}`, { aprovar: false }); }}>Não</Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={rolagem.listaRef} onScroll={rolagem.aoRolar} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {cab.mensagens.map((m) => (
          <Fragment key={m.id}>
          {rolagem.marcador === m.id && <LinhaNaoLidas />}
          <ArrastaParaResponder data-msg-id={m.id} ativo={!!cab.souMembro && m.tipo !== 'sistema' && m.tipo !== 'acao'} destacada={rolagem.destacada === m.id} onResponder={() => setRespondendo(m)} onSegurar={() => setReagindoEm(m.id)}>
          {m.tipo === 'sistema' ? (
          <p key={m.id} className="text-center text-[11px] text-white/45">{m.texto}</p>
        ) : m.tipo === 'acao' ? (
          <p key={m.id} className="mx-auto w-fit max-w-[92%] rounded-full bg-gradient-to-r from-rose-700/70 to-red-800/70 px-3 py-1.5 text-center text-sm font-semibold italic shadow-[0_0_14px_rgba(225,29,72,0.45)]">{m.texto}</p>
        ) : m.tipo === 'lola' ? (
          <div key={m.id} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-gradient-to-br from-fuchsia-700 to-rose-700 px-3 py-2">
            <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-fuchsia-100">💋 Lola · anfitriã IA</p>
            <p className="whitespace-pre-line text-sm">{m.texto}</p>
            {cab.souMembro && m.convite && ultimoConvite.get(m.convite) === m.id && (() => {
              const chip = 'rounded-full bg-black/25 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/25 active:scale-95';
              if (m.convite === 'brincar' && nivelLiberado === 0 && !cab.quente) return (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ACOES.filter((a) => ACOES_LEVES.includes(a.id)).map((a) => (
                    <button key={a.id} type="button" onClick={() => void agir(a.id)} className={chip}>{a.emoji} {a.rotulo}</button>
                  ))}
                </div>
              );
              if (m.convite === 'voltar') return (
                <button type="button" onClick={() => void sair()} className={cn('mt-2', chip)}>↩️ Voltar pra sala</button>
              );
              if (m.convite === 'liberar' && !(cab.quente && cab.voteiQuente)) return (
                <button type="button" disabled={cab.voteiQuente} onClick={() => { setAcoesAbertas(true); void post('esquentar', { quer: true }); }}
                  className={cn('mt-2', chip, cab.voteiQuente && 'opacity-60')}>
                  {cab.voteiQuente ? `⏳ Você topou · ${cab.votosQuente}/${cab.membros.length}` : `🔓 Topo esquentar (${cab.votosQuente}/${cab.membros.length})`}
                </button>
              );
              if (m.convite === 'jogos' && cab.quente && !cab.voteiQuente) return (
                <button type="button" onClick={() => { setAcoesAbertas(true); void post('esquentar', { quer: true }); }} className={cn('mt-2', chip)}>🔓 Topo também</button>
              );
              if (m.convite === 'jogos' && cab.quente) return (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => void post('provocacao', { dado: true })} className={chip}>🎲 Jogar o dado</button>
                  <button type="button" onClick={() => void abrirProvocacoes()} className={chip}>😈 Provocação</button>
                </div>
              );
              return null;
            })()}
          </div>
        ) : (
          <div key={m.id} className={cn('flex items-start gap-2', m.autor?.id === meuIdPublico && 'flex-row-reverse')}>
            {m.autor && (
              <button type="button" disabled={!!cab.anonima || !onVerPerfil || m.autor.id === meuIdPublico}
                onClick={() => onVerPerfil?.(m.autor!.id)} aria-label={`Ver perfil de ${m.autor.nome}`} className="shrink-0 rounded-full">
                <Foto p={m.autor} tamanho="h-7 w-7" />
              </button>
            )}
            <div className={cn('min-w-0 max-w-[85%] rounded-2xl px-3 py-1.5', m.autor?.id === meuIdPublico ? 'rounded-tr-sm bg-rose-700/60' : 'rounded-tl-sm bg-white/10')}>
              <p className="text-[11px] font-semibold text-white/70">{m.autor?.nome}</p>
              {m.resposta && (
                <Citacao nome={m.resposta.nome} trecho={m.resposta.trecho} onIr={() => irParaCitada(m.resposta!.id)} className="border-rose-400 bg-black/30 text-white/70" nomeClassName="text-rose-300" />
              )}
              {m.tipo === 'midia' ? (() => {
                const minha = m.autor?.id === meuIdPublico;
                const vista = vistas.includes(m.id);
                const livre = m.midia?.livre ? urlsLivres[m.id] : null;
                if (livre) return (
                  <button type="button" onClick={() => { setComentario(''); setVendo({ url: livre.url, mime: livre.mime, msg: m }); }}
                    className="relative mt-1 block overflow-hidden rounded-2xl" aria-label={livre.mime?.startsWith('video/') ? 'Ver vídeo' : 'Ver foto'}>
                    {livre.mime?.startsWith('video/') ? (
                      <>
                        <video src={`${resolveServerUrl(livre.url)}#t=0.1`} muted playsInline preload="metadata" className="block max-h-56 min-h-28 min-w-36 max-w-[220px] bg-black/50 object-cover" />
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 pl-1 text-xl">▶</span>
                        </span>
                      </>
                    ) : (
                      <img src={resolveServerUrl(livre.url)} alt="" draggable={false} className="max-h-56 max-w-[220px] object-cover" />
                    )}
                  </button>
                );
                if (m.midia?.livre) return (
                  <button type="button" onClick={() => void carregarLivre(m)}
                    className="mt-0.5 rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
                    {m.midia.tipo === 'video' ? '🎥' : '📸'} {minha ? 'Você enviou · ver' : 'Ver'}
                  </button>
                );
                return (
                  <button type="button" disabled={minha || vista} onClick={() => void ver(m)}
                    className={cn('mt-0.5 rounded-xl px-3 py-1.5 text-sm', minha || vista ? 'text-white/50' : 'bg-gradient-to-r from-rose-600 to-fuchsia-600 font-semibold')}>
                    {m.midia?.tipo === 'video' ? '🎥' : '📸'} {minha ? 'Você enviou · visualização única' : vista ? 'Aberta' : 'Toque para ver (1 vez)'}
                  </button>
                );
              })() : <p className="break-words text-sm"><TextoComMencoes texto={m.texto} nomes={nomesNaCabine} meuNome={meuNomeNaCabine} /></p>}
              {m.tipo === 'midia' && m.legenda && <p className="mt-1 break-words text-sm">{m.legenda}</p>}
              <Acoes m={m} />
            </div>
          </div>
        )}
          </ArrastaParaResponder>
          </Fragment>
        ))}
        <div ref={fim} />
      </div>
      <BotoesDeNovas
        noFim={rolagem.noFim} novas={rolagem.novas} mencao={rolagem.mencao}
        onFim={() => rolagem.irParaFim(true)}
        onMencao={() => { const id = rolagem.mencao; rolagem.setMencao(null); if (id) irParaCitada(id); }}
      />
      </div>

      {/* Com o teclado aberto as ações saem: juntas, não sobrava lugar para ler a conversa. */}
      {cab.souMembro && acoesVisiveis && (() => {
        const calor = cab.calor ?? 0;
        const outros = cab.membros.filter((m) => m.id !== meuIdPublico);
        const acaoQuente = ((ACOES.find((a) => a.id === escolhendoPara) ?? CENAS.find((a) => a.id === escolhendoPara))?.etapa ?? 0) >= 1;
        const paraEscolher = outros.length > 1 ? outros.filter((o) => !acaoQuente || topa(o)) : [];
        return (
          <div className="relative max-h-[38vh] space-y-2 overflow-y-auto border-t border-rose-500/30 bg-black/50 px-3 py-2">
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-bold text-rose-200">Tesão</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-500 to-red-600 transition-all" style={{ width: `${calor}%` }} />
              </div>
              <span className="w-8 text-right">{calor}%</span>
            </div>
            {cab.quente && cab.voteiQuente && (
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => void abrirProvocacoes()} className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold active:scale-95">😈 Provocação</button>
                <button type="button" onClick={() => void post('provocacao', { dado: true })} className="rounded-full bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold active:scale-95">🎲 Dado</button>
                <button type="button" onClick={() => void post('esquentar', { quer: false })} className="ml-auto rounded-full px-2 py-1.5 text-[11px] text-white/60">🧊 Esfriar</button>
              </div>
            )}
            {escolhendoPara && paraEscolher.length > 0 && (
              <div className="space-y-1.5 rounded-xl bg-amber-500/15 p-2 ring-1 ring-amber-400/60">
                <p className="text-xs font-bold">Com quem? 😏</p>
                <div className="flex gap-2 overflow-x-auto">
                  {paraEscolher.map((o) => (
                    <button key={o.id} type="button"
                      onClick={() => { const acao = escolhendoPara; setEscolhendoPara(null); setAlvo(o.id); void post('acao', { acao, alvo: o.id }); }}
                      className="flex w-16 shrink-0 flex-col items-center gap-1">
                      <Foto p={o} tamanho="h-10 w-10" />
                      <span className="w-full truncate text-center text-[10px]">{o.nome}</span>
                    </button>
                  ))}
                  <button type="button" onClick={() => setEscolhendoPara(null)} className="shrink-0 self-center rounded-full bg-white/10 px-2 py-1 text-[11px]">Cancelar</button>
                </div>
              </div>
            )}
            {outros.length > 1 && (
              <div className="flex gap-1 overflow-x-auto">
                <span className="shrink-0 py-1 text-[11px] text-white/60">Com:</span>
                {outros.map((o) => (
                  <button key={o.id} type="button" onClick={() => setAlvo(o.id)}
                    className={cn('shrink-0 rounded-full px-2 py-1 text-[11px]', alvo === o.id ? 'bg-rose-600 font-bold' : 'bg-white/10', aba >= 1 && cab.quente && !topa(o) && 'opacity-50')}>{aba >= 1 && cab.quente && !topa(o) && '🔒 '}{o.nome}</button>
                ))}
              </div>
            )}
            <div className="flex gap-1.5">
              {ETAPAS.slice(0, nivelLiberado + 1).map((nome, i) => (
                <button key={nome} type="button" onClick={() => setAba(i)}
                  className={cn('flex-1 rounded-xl px-2 py-2 text-xs font-bold', aba === i ? 'bg-gradient-to-r from-rose-600 to-red-700 shadow-[0_0_14px_rgba(225,29,72,0.5)]' : 'bg-white/10 text-white/70')}>
                  {nome}
                </button>
              ))}
              {nivelLiberado < 2 && (
                <span className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/20 px-2 text-center text-[10px] text-white/45">
                  🔒 libera quando esquentar
                </span>
              )}
            </div>
            {aba >= 1 && !(cab.quente && cab.voteiQuente) && (
              <button type="button" disabled={cab.voteiQuente} onClick={() => void post('esquentar', { quer: true })}
                className={cn('w-full rounded-xl px-3 py-2 text-sm font-bold', cab.voteiQuente ? 'bg-rose-900/60 text-white/70' : 'bg-gradient-to-r from-amber-500 via-rose-600 to-red-700 shadow-[0_0_18px_rgba(225,29,72,0.5)]')}>
                {cab.voteiQuente
                  ? cab.membros.length > 2 ? '⏳ Você topou · falta mais uma pessoa topar' : '⏳ Você topou · esperando a outra pessoa'
                  : `🔓 Liberar preliminares e transa (${cab.votosQuente}/${cab.membros.length} toparam)`}
              </button>
            )}
            {ETAPAS.map((nome, etapa) => {
              if (etapa !== aba) return null;
              const liberada = cab.quente && cab.voteiQuente;
              const eu = cab.membros.find((m) => m.id === meuIdPublico);
              const com = outros.length === 1 ? outros[0] : outros.find((o) => o.id === alvo);
              const semTopar = etapa >= 1 && liberada && !!com && !topa(com);
              const travada = etapa >= 1 && (!liberada || semTopar);
              const cenas = eu && com ? CENAS.filter((x) => x.etapa === etapa && x.quem === eu.cat && x.alvo === com.cat) : [];
              return (
                <div key={nome}>
                  {travada && <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-white/60">🔒 {semTopar ? `${com!.nome} ainda não topou` : outros.length > 1 ? 'com dois topando já libera, só entre quem topou' : 'os dois tocam em "Liberar"'}</p>}
                  {cenas.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-amber-200">🎭 {TITULO_CENA[`${eu!.cat}-${com!.cat}`]}:</span>
                      {cenas.map((a) => (
                        <button key={a.id} type="button" disabled={travada} onClick={() => void agir(a.id)}
                          className={cn('rounded-full px-2.5 py-1.5 text-xs font-semibold', travada ? 'bg-white/5 text-white/30' : 'bg-gradient-to-r from-amber-600 to-rose-700 ring-1 ring-amber-300/50 active:scale-95')}>
                          {a.emoji} {a.rotulo}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {ACOES.filter((a) => a.etapa === etapa && combinaCom(a.id, com?.cat) && combinaComigo(a.id, eu?.cat)).map((a) => (
                      <button key={a.id} type="button" disabled={travada} onClick={() => void agir(a.id)}
                        className={cn('rounded-full px-2.5 py-1.5 text-xs font-semibold', travada ? 'bg-white/5 text-white/30' : 'bg-gradient-to-r from-rose-600 to-red-700 active:scale-95')}>
                        {a.emoji} {rotuloDaAcao(a, eu?.cat, com?.cat)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}
      {cab.souMembro && pedidoEsquentar && !cab.voteiQuente && (
        <div className="flex items-center gap-2 border-t border-amber-400/50 bg-amber-500/15 px-3 py-2">
          <p className="min-w-0 flex-1 text-sm font-semibold">🔥 <b>{pedidoEsquentar}</b> quer esquentar. Topa?</p>
          <button type="button" onClick={() => { setPedidoEsquentar(null); void post('esquentar', { quer: false }); }} className="shrink-0 rounded-full px-3 py-1.5 text-xs text-white/70">Agora não</button>
          <button type="button" onClick={() => { setPedidoEsquentar(null); setAcoesAbertas(true); void post('esquentar', { quer: true }); }} className="shrink-0 rounded-full bg-gradient-to-r from-amber-500 to-rose-600 px-3 py-1.5 text-xs font-bold active:scale-95">Topo 🔥</button>
        </div>
      )}
      {cab.souMembro && !acoesAbertas && !teclado.aberto && !respondendo && enviando === null && (cab.calor ?? 0) >= 25 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-rose-500/20 px-3 py-1.5" data-testid="respostas-quentes">
          {RESPOSTAS_QUENTES.map((r) => (
            <button key={r} type="button" onClick={() => void post('mensagem', { texto: r })}
              className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold ring-1 ring-rose-400/30 active:scale-95">{r}</button>
          ))}
        </div>
      )}
      {cab.souMembro ? (
        <form className="relative flex items-center gap-2 border-t border-rose-500/30 px-3 py-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <button type="button" onClick={() => { if (teclado.aberto) { (document.activeElement as HTMLElement | null)?.blur(); setAcoesAbertas(true); } else setAcoesAbertas((v) => !v); setFogoPiscando(false); try { localStorage.setItem(CHAVE_FOGO, '1'); } catch { /* modo restrito */ } }}
            className={cn('flex h-10 shrink-0 items-center justify-center rounded-full px-3 text-sm font-bold', acoesVisiveis ? 'bg-rose-600' : 'bg-gradient-to-r from-rose-700 to-red-700', fogoPiscando && !acoesVisiveis && 'animate-pulse ring-2 ring-amber-300')}
            aria-label={acoesVisiveis ? 'Fechar as ações' : 'Abrir as ações na cabine'}>{acoesVisiveis ? <X className="h-5 w-5" /> : '🔥'}</button>
          <input ref={camera} type="file" accept="image/*,video/*" capture="user" className="hidden" onChange={(e) => void enviarMidia(e.target.files?.[0])} />
          <button type="button" onClick={() => setCameraAberta(true)} disabled={enviando !== null}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 disabled:opacity-50" aria-label="Foto ou vídeo de agora">
            {enviando !== null ? <span className="text-[10px] tabular-nums">{enviando < 99 ? `${enviando}%` : '⏳'}</span> : <Camera className="h-4 w-4" />}
          </button>
          <input ref={galeria} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => void enviarMidia(e.target.files?.[0])} />
          <button type="button" onClick={() => galeria.current?.click()} disabled={enviando !== null}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 disabled:opacity-50" aria-label="Foto ou vídeo da galeria" title="Da galeria">
            <ImagePlus className="h-4 w-4" />
          </button>
          {enviando !== null && (
            <div className="absolute bottom-full left-3 right-3 z-10 mb-2 rounded-2xl bg-zinc-900/95 p-3 shadow-xl ring-1 ring-rose-500/40">
              <p className="mb-1.5 flex items-center justify-between text-xs text-white/80">
                <span>
                  {enviando < 99
                    ? `Enviando ${tipoEnviando === 'video' ? 'vídeo' : 'foto'}…`
                    : tipoEnviando === 'video' ? 'Processando o vídeo… pode levar até 1 minuto' : 'Processando a foto…'}
                </span>
                <span className="tabular-nums">{enviando < 99 ? `${enviando}%` : '⏳'}</span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cn('h-full rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 transition-all', enviando >= 99 && 'animate-pulse')}
                  style={{ width: `${Math.max(4, enviando)}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-white/50">Não feche a tela até terminar.</p>
            </div>
          )}
          <CameraAoVivo
            open={cameraAberta}
            onClose={() => setCameraAberta(false)}
            onPronto={(arquivo) => void enviarMidia(arquivo)}
            onSemCamera={() => camera.current?.click()}
            unica={midiaUnica}
            onUnica={setMidiaUnica}
            legenda={texto}
            onLegenda={setTexto}
          />
          {respondendo && enviando === null && (
            <div className="absolute bottom-full left-0 right-0 flex items-center gap-2 border-t border-rose-500/30 bg-black/80 px-3 py-1.5 text-xs">
              <span className="min-w-0 flex-1 truncate">↩️ Respondendo <b className="text-rose-300">{respondendo.autor?.nome ?? 'Lola'}</b>: {respondendo.tipo === 'midia' ? (respondendo.midia?.tipo === 'video' ? '🎥 vídeo' : '📸 foto') : respondendo.texto}</span>
              <button type="button" onClick={() => setRespondendo(null)} aria-label="Cancelar resposta"><X className="h-4 w-4" /></button>
            </div>
          )}
          <SugestoesDeMencao texto={texto} onEscolher={setTexto} className={respondendo && enviando === null ? 'mb-9' : undefined}
            pessoas={(cab.membros ?? []).filter((x) => x.id !== meuIdPublico)} />
          {digitando.texto && !(respondendo && enviando === null) && <p aria-live="polite" className="pointer-events-none absolute bottom-full left-3 mb-1 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] italic text-white/75">{digitando.texto}</p>}
          <input value={texto} onChange={(e) => { setTexto(e.target.value); if (e.target.value.trim()) digitando.digitei(); }} maxLength={280} placeholder="Escreva… (@ marca)"
            className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2.5 text-[16px] text-white placeholder:text-white/40 outline-none" />
          <button type="submit" disabled={!texto.trim()} className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 disabled:opacity-40" aria-label="Enviar">
            <Send className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-2 border-t border-white/10 px-3 py-3">
          {podePular && <button type="button" onClick={() => pular(-1)} aria-label="Cabine anterior" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 active:scale-95"><ChevronLeft className="h-6 w-6" /></button>}
          <Button className="h-12 min-w-0 flex-1 rounded-full bg-gradient-to-r from-rose-600 to-fuchsia-600 font-bold" disabled={cab.pedi} onClick={() => void post('pedir')}>
            {cab.pedi ? '⏳ Pedido enviado' : '🙋 Quero entrar'}
          </Button>
          {podePular && <button type="button" onClick={() => pular(1)} aria-label="Próxima cabine" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 active:scale-95"><ChevronRight className="h-6 w-6" /></button>}
          {!podePular && onVerOutras && <button type="button" onClick={onVerOutras} className="flex h-12 shrink-0 items-center rounded-full bg-white/10 px-4 text-sm font-semibold active:scale-95">🚪 Outras</button>}
        </div>
      )}

      {espiaoAberto && (
        <div className="fixed inset-0 z-[9995] flex items-end justify-center bg-black/70 sm:items-center" onClick={() => setEspiaoAberto(null)}>
          <div className="w-full max-w-sm space-y-2 rounded-t-3xl bg-gradient-to-b from-[#2a0010] to-black p-4 ring-1 ring-rose-500/40 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <Foto p={espiaoAberto} tamanho="h-12 w-12" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{espiaoAberto.nome}</p>
                <p className="text-xs text-white/60">está espiando a sua cabine 👀</p>
              </div>
              <button type="button" onClick={() => setEspiaoAberto(null)} aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            {!cab.anonima && onVerPerfil && (
              <Button variant="outline" className="w-full border-white/20 bg-transparent text-white" onClick={() => { onVerPerfil(espiaoAberto.id); setEspiaoAberto(null); }}>Ver perfil</Button>
            )}
            <Button className="w-full bg-rose-600 hover:bg-rose-500" onClick={() => { void post('convidar', { para: espiaoAberto.id }); setEspiaoAberto(null); }}>
              🚪 Chamar para esta cabine
            </Button>
            {onChamarParaOutra && (
              <Button variant="outline" className="w-full border-rose-400/50 bg-transparent text-white" onClick={() => { onChamarParaOutra(espiaoAberto); setEspiaoAberto(null); }}>
                💬 Chamar para outra conversa privada
              </Button>
            )}
            <p className="text-center text-[11px] text-white/50">Para entrar nesta cabine, todos aqui dentro precisam aprovar.</p>
          </div>
        </div>
      )}
      {escolhendoProvocacao && (
        <div className="fixed inset-0 z-[9995] flex items-end justify-center bg-black/70 sm:items-center" style={teclado.estilo} onClick={() => setEscolhendoProvocacao(false)}>
          <div className="max-h-[min(85vh,100%)] w-full max-w-md overflow-y-auto rounded-t-3xl bg-gradient-to-b from-[#2a0010] to-black p-4 ring-1 ring-rose-500/40 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-lg font-black">😈 Escolha a provocação</p>
              <button type="button" onClick={() => setEscolhendoProvocacao(false)} aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (provocacaoEscrita.trim()) void mandarProvocacao({ texto: provocacaoEscrita }); }}>
              <input value={provocacaoEscrita} onChange={(e) => setProvocacaoEscrita(e.target.value)} maxLength={240} placeholder="Escreva a sua provocação…"
                className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2.5 text-[16px] text-white placeholder:text-white/40 outline-none" />
              <button type="submit" disabled={!provocacaoEscrita.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 disabled:opacity-40" aria-label="Mandar provocação"><Send className="h-4 w-4" /></button>
            </form>
            <button type="button" onClick={() => void mandarProvocacao({ dado: false })} className="mb-3 w-full rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold">🎲 Deixa a Lola sortear</button>
            {provocacoes.map((n) => (
              <div key={n.nivel} className="mb-3">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-rose-200">{'🔥'.repeat(n.nivel)} {n.nivel === 1 ? 'Esquentando' : n.nivel === 2 ? 'Quente' : 'Pegando fogo'}</p>
                <div className="space-y-1.5">
                  {n.itens.map((it) => (
                    <button key={it.id} type="button" onClick={() => void mandarProvocacao({ escolha: it.id })}
                      className={cn('w-full rounded-xl px-3 py-2 text-left text-sm', it.usada ? 'bg-white/5 text-white/45' : 'bg-rose-900/40 hover:bg-rose-800/60')}>
                      {it.texto}{it.usada ? ' · já foi' : ''}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {vendo && (
        <div className="fixed inset-0 z-[9996] flex flex-col bg-black" style={teclado.estilo} onContextMenu={(e) => e.preventDefault()}>
          <button type="button" onClick={() => setVendo(null)} className="absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-10 flex items-center gap-1 rounded-full bg-black/75 px-3 py-2 text-sm font-semibold text-white shadow-lg ring-1 ring-white/50" aria-label="Fechar"><X className="h-4 w-4" /> Fechar</button>
          <div className="flex min-h-0 flex-1 items-center justify-center">
            {vendo.mime?.startsWith('video/')
              ? <video src={resolveServerUrl(vendo.url)} autoPlay playsInline className="max-h-full max-w-full object-contain" />
              : <img src={resolveServerUrl(vendo.url)} alt="" draggable={false} className="max-h-full max-w-full select-none object-contain" />}
          </div>
          <div className="shrink-0 space-y-2 px-3 pt-2"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
            {cab.souMembro && (
              <>
                <div className="flex flex-wrap justify-center gap-1">
                  {REACOES.map((e) => {
                    const atual = cab.mensagens.find((x) => x.id === vendo.msg.id)?.reacoes?.[e] ?? [];
                    const minha = !!meuIdPublico && atual.includes(meuIdPublico);
                    return (
                      <button key={e} type="button" onClick={() => void reagir(vendo.msg, e)}
                        className={cn('rounded-full px-1.5 py-1 text-lg transition active:scale-125 sm:px-2 sm:text-xl', minha ? 'bg-rose-600/70 ring-1 ring-rose-300' : 'bg-white/10')}>{e}</button>
                    );
                  })}
                </div>
                <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void comentarMidia(); }}>
                  <input value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={280} placeholder={`Comentar ${vendo.msg.midia?.tipo === 'video' ? 'o vídeo' : 'a foto'}…`}
                    className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2.5 text-[16px] text-white placeholder:text-white/50 outline-none" />
                  <button type="submit" disabled={!comentario.trim()} className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 disabled:opacity-40" aria-label="Enviar comentário">
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </>
            )}
            {!vendo.msg.midia?.livre && <p className="text-center text-[11px] text-white/60">Visualização única: ao fechar, não abre de novo.</p>}
          </div>
        </div>
      )}
    </div>
    </>
  );
}
