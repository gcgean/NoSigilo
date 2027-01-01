import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState, useRef, useCallback, Fragment, Suspense, lazy } from 'react';
import NomePerfil from '@/components/NomePerfil';
import { textoDistancia } from '@/utils/distancia';
import { ArrowDown, CalendarHeart, Flame, ArrowLeft, Ban, BellOff, Check, CheckCheck, ChevronRight, Copy, Crown, Eye, EyeOff, Heart, HeartHandshake, Image, Lock, Mail, MessageCircle, MoreVertical, Phone, Pin, Plus, Radio, Reply, ScanFace, Search, Send, Smile, Star, Trash2, User, Users, Video, WifiOff, X, Zap } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { ToastAction } from '@/components/ui/toast';
import { authService, chatService, groupsService, regiaoService, profileService, matchService, storiesService, usersService, usosTokensService, type EsquentarOpcoes, type GroupSummary } from '@/services/api';
import SemTokensDialog from '@/components/SemTokensDialog';
import ProvaRealCamera from '@/components/ProvaRealCamera';
import { CartaoEsquentar, PainelEsquentar, type EsquentarDaMensagem } from '@/components/Esquentar';
import { CartaoCombinou, CartaoEncontro, PainelEncontro } from '@/components/Encontro';
import DepoimentoDoEncontro from '@/components/DepoimentoDoEncontro';
import type { Encontro, EncontroDaMensagem } from '@/utils/planos';
import { useMensagemProntaDoEncontro } from '@/hooks/useMensagemProntaDoEncontro';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { naoPrecisaPagar } from '@/components/GratisParaMulher';
import { useFavorites } from '@/contexts/FavoritesContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { textoComAtalhos } from '@/utils/textoDoChat';
import { diaDaConversa } from '@/utils/diaDaConversa';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { formatStatCount } from '@/utils/statCount';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { resolveServerUrl } from '@/utils/serverUrl';
// Os nomes do seletor vêm em inglês de fábrica.
const CATEGORIAS_EMOJI = [
  ['suggested', 'Mais usados'], ['smileys_people', 'Carinhas e pessoas'], ['animals_nature', 'Animais e natureza'],
  ['food_drink', 'Comidas e bebidas'], ['travel_places', 'Viagens e lugares'], ['activities', 'Atividades'],
  ['objects', 'Objetos'], ['symbols', 'Símbolos'], ['flags', 'Bandeiras'],
].map(([category, name]) => ({ category, name }));
const EmojiPicker = lazy(() => import('emoji-picker-react').then(m => ({ default: m.default })));
import { formatProfileIdentityLine } from '@/utils/profileIdentity';
import { backgroundCss } from '@/lib/storyBackgrounds';
import { PHOTO_REACTIONS, REACTION_EMOJI, type PhotoReaction } from '@/lib/reactions';

// Emojis "safados" de acesso rápido no topo do seletor de emoji do chat.
const SPICY_EMOJIS = ['😈','🔥','💦','🍆','🍑','👅','💋','😏','🥵','🤤','😍','👄','🫦','🍒','🌶️','❤️‍🔥','😉','🙈','🛏️','👙','🩲','🔞','🍌','🥴','😜','🫣','👀','🤭','😻','💐','🤙','💥'];
import { hasPremiumAccess } from '@/utils/premium';
import ReferralPaywallModal from '@/components/ReferralPaywallModal';
import { useProfileGate } from '@/contexts/ProfileGateContext';
import VideoWithPreview from '@/components/VideoWithPreview';
import MobileState from '@/components/MobileState';
import NovosNaRegiao from '@/components/NovosNaRegiao';
import { getUserProfileHref } from '@/utils/userProfileNavigation';
import { useActivityTracker } from '@/contexts/ActivityTrackerContext';
import { cartaoContatosLiberadoHoje, contarNovosNaRegiao, marcarRegiaoVista, registrarCartaoContatosHoje } from '@/utils/avisosDoChat';

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

// Quantas conversas são renderizadas por "página" da rolagem infinita da lista.
const CONVERSATIONS_PAGE_SIZE = 20;

// Preço nos avisos de bloqueio do chat.
//
// Mostrar o valor logo no bloqueio: R$ 9,90 é barato, e "Assine" sem número
// deixa a pessoa imaginar um preço maior e desistir antes de ver os planos.
// Os gatilhos usados são todos verdadeiros — preço por dia, sem fidelidade e
// o fato de que alguém escreveu de verdade. Nada de contagem regressiva ou
// escassez inventada: num site adulto, promessa falsa derruba a confiança que
// faz a pessoa pagar.
//
// Fica escrito aqui como no resto do site (Layout, Login, SubscribeModal). Se
// o plano mudar de preço, procurar "9,90" no projeto.
const PRECO_MENSAL = 'R$ 9,90';
const PRECO_POR_DIA = '33 centavos por dia'; // 9,90 / 30
// Regra de texto: o preço nunca fica colado a uma ação sobre UMA mensagem
// ("leia por R$ 9,90"), que soa como cobrança por mensagem. Ele sempre vem com
// "assinatura mensal" e com o que ela libera: todas as conversas.
const LINHA_ASSINATURA = `Assinatura mensal · libera todas as conversas · cancele quando quiser`;
// Quem topa no bloqueio do chat sai achando que "tudo é pago". Dizer o que
// continua livre evita a conta ser abandonada por engano.
const LINHA_GRATIS = 'Ver o feed, curtir no Match e comentar continuam grátis. A assinatura libera o chat.';

/** "Olá, João! " a partir do nome do perfil de quem está lendo, ou vazio.
 *  Só o primeiro nome, com inicial maiúscula ("joao silva" vira "Joao" — o
 *  acento não se inventa). Muitos perfis usam apelido
 *  ("cornudo01", "Casal_lascivo_PA"); o primeiro "pedaço" deles continua
 *  sendo como a pessoa escolheu ser chamada. */
function saudacaoDoLeitor(nome: string | null | undefined): string {
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
  if (!primeiro) return '';
  return `Olá, ${primeiro.charAt(0).toLocaleUpperCase('pt-BR')}${primeiro.slice(1)}! `;
}

type Conversation = {
  id: string;
  user: { id: string; name: string; avatar?: string | null; gender?: string | null; city?: string | null; state?: string | null; distanceKm?: number | null; isOnline?: boolean; lastSeenAt?: string | null };
  createdAt?: string;
  lastMessageAt?: string | null;
  lastMessage?: { senderId: string; content: string | null; hasMedia?: boolean; mediaUrl?: string | null; mediaMime?: string | null; locked?: boolean } | null;
  unreadCount?: number;
  isHighlighted?: boolean;
  highlightNote?: string | null;
  highlightColor?: 'rose' | 'amber' | 'violet' | 'sky' | null;
  /** Pedido de contato recebido (ainda não aceito). */
  pedido?: boolean;
  /** Pedido de contato que EU mandei e ainda não foi aceito. */
  pedidoEnviado?: boolean;
  pedidoDestaque?: boolean;
};

const CUSTO_DESTAQUE_PEDIDO = 20;

function formatLastSeen(lastSeenAt: string | null | undefined, isOnline?: boolean): string {
  if (isOnline) return 'Online agora';
  if (!lastSeenAt) return '';
  const diff = Date.now() - new Date(lastSeenAt).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 2) return 'Visto agora há pouco';
  if (minutes < 60) return `Visto há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Visto há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Visto ontem';
  if (days < 7) return `Visto há ${days} dias`;
  // Mais antigo: data e hora exatas (na vitrine não aparece "sumido"; aqui sim,
  // para quem já abriu a conversa saber quando a pessoa entrou pela última vez).
  const d = new Date(lastSeenAt);
  if (Number.isNaN(d.getTime())) return '';
  const mesmoAno = d.getFullYear() === new Date().getFullYear();
  const dia = d.toLocaleDateString('pt-BR', mesmoAno ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `Último acesso: ${dia} às ${hora}`;
}

// Hora compacta da última mensagem para a lista de conversas (estilo WhatsApp).
function formatConvTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const t = d.getTime();
  if (Number.isNaN(t)) return '';
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'ontem';
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// 06/12/2026: as sugestões antigas (longas, "disposto(a)", "Casal, seu perfil…")
// tinham 12% de resposta contra 19% de um simples "oi". Agora são curtas, naturais,
// falam com o casal no plural e puxam algo do perfil (cidade, fetiche, intenção).
const INTENCAO_TEXTO: Record<string, string> = {
  mesmo_ambiente: 'sexo no mesmo ambiente',
  exibicionismo: 'exibicionismo',
  sexo_grupo: 'sexo em grupo',
  troca_casal: 'troca de casal',
  menage_f_com_bi: 'ménage',
  menage_m_sem_bi: 'ménage',
  menage_f_sem_bi: 'ménage',
  menage_m_com_bi: 'ménage',
};

function sortear<T>(lista: T[]): T[] {
  return [...lista].sort(() => Math.random() - 0.5);
}

/** "Oi, casal!", "Oi, Carla!" ou só "Oi!" quando o apelido não parece nome. */
function saudacao(nome: string, ehCasal: boolean): string {
  if (ehCasal) return 'Oi, casal!';
  const primeiro = String(nome || '').trim().split(/\s+/)[0] ?? '';
  const pareceNome = /^[A-Za-zÀ-ÿ]{3,12}$/.test(primeiro) && !/^(casal|sigilo|discreto|safad[oa]|hot|real)$/i.test(primeiro);
  if (!pareceNome) return 'Oi!';
  return `Oi, ${primeiro.charAt(0).toUpperCase()}${primeiro.slice(1).toLowerCase()}!`;
}

function generateIceBreakers(perfil: {
  nome: string;
  genero?: string | null;
  cidade?: string | null;
  minhaCidade?: string | null;
  fetiches?: string[] | null;
  intencoes?: string[] | null;
}): string[] {
  const ehCasal = /^casal/i.test(String(perfil.genero ?? ''));
  const oi = saudacao(perfil.nome, ehCasal);
  const voce = ehCasal ? 'vocês' : 'você';
  const h = new Date().getHours();
  const periodo = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';

  const doPerfil: string[] = [];
  const cidade = String(perfil.cidade ?? '').trim();
  if (cidade && perfil.minhaCidade && cidade.toLowerCase() === String(perfil.minhaCidade).trim().toLowerCase()) {
    doPerfil.push(`${oi} Também sou de ${cidade} 😏`);
  } else if (cidade) {
    doPerfil.push(`${oi} Como tá aí em ${cidade}?`);
  }
  const fetiche = sortear((perfil.fetiches ?? []).filter((f) => typeof f === 'string' && f.length <= 20))[0];
  if (fetiche) doPerfil.push(`${oi} Vi que ${ehCasal ? 'curtem' : 'curte'} ${fetiche.toLowerCase()} 😈`);
  const intencao = sortear((perfil.intencoes ?? []).map((i) => INTENCAO_TEXTO[i]).filter(Boolean))[0];
  if (intencao) doPerfil.push(`${oi} ${ehCasal ? 'Vocês curtem' : 'Curte'} ${intencao}? 🔥`);

  const geral = ehCasal
    ? [
        `${oi} Tudo bem com vocês? 😊`,
        `${oi} Curti o perfil de vocês 🔥`,
        `${periodo}, casal! Bora conversar? 😏`,
        `${oi} Gostei das fotos de vocês 😍`,
        `${oi} O que vocês procuram por aqui?`,
      ]
    : [
        `${oi} Tudo bem? 😊`,
        `${oi} Curti seu perfil 🔥`,
        `${periodo}! Bora conversar? 😏`,
        `${oi} Gostei das suas fotos 😍`,
        `${oi} O que ${voce} procura por aqui?`,
      ];

  // Até 2 do perfil (as mais pessoais) e o resto das gerais, sem repetir.
  const escolhidas = sortear(doPerfil).slice(0, 2);
  for (const g of sortear(geral)) {
    if (escolhidas.length >= 4) break;
    escolhidas.push(g);
  }
  return sortear(escolhidas);
}

type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  content: string | null;
  mediaId?: string | null;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  isViewOnce?: boolean;
  isViewed?: boolean;
  isDelivered?: boolean;
  isRead?: boolean;
  isLocked?: boolean;
  isDeletedForAll?: boolean;
  isDeletedForMe?: boolean;
  replyStory?: { id: string; mediaUrl: string | null; mimeType: string | null; text?: string | null; background?: string | null } | null;
  replyTo?: { id: string; senderId: string; content: string | null; hasMedia: boolean } | null;
  reaction?: string | null;
  viaRadar?: boolean;
  createdAt: string;
  isSending?: boolean;
  clientId?: string;
  /** Presente pago em tokens (rosa, champanhe...): vira cartão animado. */
  presente?: string | null;
  /** "Pedir foto agora": pedido, foto tirada na câmera do app ou recusa. */
  provaReal?: 'pedido' | 'foto' | 'recusou' | null;
  /** "Esquentar": verdade, desafio, vontades em segredo e as respostas. */
  esquentar?: EsquentarDaMensagem | null;
  /** "Os dois toparam o plano" ou convite de encontro. */
  encontro?: EncontroDaMensagem | null;
};

// Presentes do chat: mesma lista de PRESENTES_CHAT no backend.
const PRESENTES_CHAT = [
  { id: 'beijo', emoji: '💋', nome: 'Beijo', tokens: 3 },
  { id: 'rosa', emoji: '🌹', nome: 'Rosa', tokens: 5 },
  { id: 'gostoso', emoji: '🔥', nome: 'Te achei gostoso(a)', tokens: 10 },
  { id: 'champanhe', emoji: '🍾', nome: 'Champanhe', tokens: 15 },
  { id: 'coroa', emoji: '👑', nome: 'Coroa', tokens: 30 },
];

const HIGHLIGHT_COLORS: Array<{ id: 'rose' | 'amber' | 'violet' | 'sky'; label: string; className: string; borderColor: string }> = [
  { id: 'rose', label: 'Rosa', className: 'bg-rose-50/70', borderColor: '#f43f5e' },
  { id: 'amber', label: 'Âmbar', className: 'bg-amber-50/70', borderColor: '#f59e0b' },
  { id: 'violet', label: 'Violeta', className: 'bg-violet-50/70', borderColor: '#8b5cf6' },
  { id: 'sky', label: 'Azul', className: 'bg-sky-50/70', borderColor: '#0ea5e9' },
];

function getHighlightColorMeta(color?: 'rose' | 'amber' | 'violet' | 'sky' | null) {
  return HIGHLIGHT_COLORS.find((item) => item.id === color) || HIGHLIGHT_COLORS[0];
}

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function isMutualMatchSystemMessage(message: Message) {
  return !message.mediaId && String(message.content || '').trim() === 'Vocês se curtiram mutuamente. Agora podem conversar por aqui.';
}

function formatDistanceLabel(distanceKm?: number | null, cidade?: string | null) {
  return textoDistancia(distanceKm, { cidade, deVoce: true }) ?? '';
}

export default function Chat() {
  const { user, updateUser } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { emit, on, off, isConnected } = useSocket();
  const { toast } = useToast();
  const { registerActivity } = useActivityTracker();
  const { isFavorite, addFavorite } = useFavorites();
  const location = useLocation();
  // A conversa aberta mora na URL (/chat/:conversationId). Assim o gesto de
  // voltar do iOS retorna à lista em vez de sair do chat, e a aba descartada
  // pelo Safari em segundo plano volta na conversa certa.
  const { conversationId: conversationIdDaUrl } = useParams<{ conversationId: string }>();
  const selectedChat = conversationIdDaUrl ?? null;

  // `setSelectedChat(id)` empilha histórico; `setSelectedChat(null)` volta à lista.
  const setSelectedChat = useCallback((id: string | null) => {
    navigate(id ? `/chat/${encodeURIComponent(id)}` : '/chat');
  }, [navigate]);
  const [selectedConversationSnapshot, setSelectedConversationSnapshot] = useState<Conversation | null>(null);
  const [message, setMessage] = useState('');
  const [otherTyping, setOtherTyping] = useState(false);
  const typingHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingEmitAtRef = useRef(0);
  const stopTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [search, setSearch] = useState('');
  const [conversationTab, setConversationTab] = useState<'all' | 'unread' | 'new'>('all');
  // Conversas x Pedidos de contato (mensagens de quem você ainda não aceitou).
  // "regiao" = perfis novos perto de você (o aviso das 19h30 abre com ?aba=regiao).
  const [caixa, setCaixa] = useState<'conversas' | 'pedidos' | 'grupos' | 'regiao'>(
    () => (new URLSearchParams(window.location.search).get('aba') === 'regiao' ? 'regiao' : 'conversas')
  );
  // Grupos dos eventos em que confirmei presença, com as mensagens novas.
  const [grupos, setGrupos] = useState<GroupSummary[] | null>(null);
  useEffect(() => {
    let vivo = true;
    groupsService.getGroups().then((g) => { if (vivo) setGrupos(Array.isArray(g) ? g : []); }).catch(() => { if (vivo) setGrupos([]); });
    return () => { vivo = false; };
  }, [caixa]);
  const gruposComNovas = (grupos ?? []).filter((g) => (g.unreadCount ?? 0) > 0 && !g.silenciado).length;
  // "Na região": bolinha com os perfis novos que a pessoa ainda não viu na aba.
  const [idsRegiao, setIdsRegiao] = useState<string[]>([]);
  const [novosRegiao, setNovosRegiao] = useState(0);
  useEffect(() => {
    let vivo = true;
    regiaoService.novos()
      .then((r) => { if (vivo) setIdsRegiao((r.perfis ?? []).map((p) => String(p.id))); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    if (caixa === 'regiao') { marcarRegiaoVista(String(user.id), idsRegiao); setNovosRegiao(0); return; }
    setNovosRegiao(contarNovosNaRegiao(String(user.id), idsRegiao));
  }, [caixa, idsRegiao, user?.id]);
  // Cartão "Novos contatos": uma vez por dia. Decide ao abrir a tela e não some
  // no meio da visita; a aba Pedidos continua com o número.
  const [cartaoContatosHoje] = useState(() => (user?.id ? cartaoContatosLiberadoHoje(String(user.id)) : true));
  const [acaoPedido, setAcaoPedido] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [showOnlyHighlighted, setShowOnlyHighlighted] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [acoesAbertas, setAcoesAbertas] = useState(false);
  useEffect(() => { setAcoesAbertas(false); }, [selectedChat]);
  const [isViewOnceEnabled, setIsViewOnceEnabled] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  // 🎁 Presentes no chat (pagos em tokens, que vão para a pessoa).
  const [presentesAbertos, setPresentesAbertos] = useState(false);
  const [enviandoPresente, setEnviandoPresente] = useState<string | null>(null);
  const [semTokensPresente, setSemTokensPresente] = useState<{ custo: number } | null>(null);
  const enviarPresente = async (presente: string) => {
    if (!selectedChat) return;
    setEnviandoPresente(presente);
    try {
      const r = await usosTokensService.enviarPresente(selectedChat, presente);
      setMessages((prev) => (prev.some((m) => m.id === r.message.id) ? prev : [...prev, r.message]));
      setPresentesAbertos(false);
    } catch (e: any) {
      if (e?.response?.status === 402) {
        setPresentesAbertos(false);
        setSemTokensPresente({ custo: Number(e?.response?.data?.custo || 0) });
      } else {
        toast({ title: 'Não foi possível mandar o presente', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
      }
    } finally {
      setEnviandoPresente(null);
    }
  };
  // 📸 "Pedir foto agora" (30/11/2026): prova de que a pessoa do chat é real.
  const [pedindoProva, setPedindoProva] = useState(false);
  const [provaRespondendo, setProvaRespondendo] = useState<string | null>(null); // id do pedido
  const [recusandoProva, setRecusandoProva] = useState<string | null>(null);
  const juntarMensagem = (m: Message) => setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  const erroDaProva = (e: any, titulo: string) =>
    toast({ title: titulo, description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
  const pedirProva = async () => {
    if (!selectedChat || !user?.id || pedindoProva) return;
    if (!podeConversar) { redirectToPlans(); return; }
    setPedindoProva(true);
    try {
      const r = await chatService.provaReal(selectedChat, { acao: 'pedir' });
      juntarMensagem({ id: r.id, conversationId: selectedChat, senderId: user.id, content: '📸 Pediu uma foto agora (opcional)', provaReal: 'pedido', isDelivered: true, createdAt: r.createdAt });
      setAcoesAbertas(false);
      toast({ title: 'Pedido enviado', description: 'Quando a pessoa tirar a foto, ela chega aqui como visualização única.' });
    } catch (e: any) {
      erroDaProva(e, 'Não foi possível pedir a foto');
    } finally {
      setPedindoProva(false);
    }
  };
  const enviarProva = async (foto: File) => {
    const pedidoId = provaRespondendo;
    if (!selectedChat || !user?.id || !pedidoId) return;
    try {
      const { id: mediaId } = await profileService.uploadMedia(foto, { source: 'chat' });
      const r = await chatService.provaReal(selectedChat, { acao: 'enviar', pedidoId, mediaId });
      juntarMensagem({ id: r.id, conversationId: selectedChat, senderId: user.id, content: null, mediaId, mediaUrl: URL.createObjectURL(foto), mediaMimeType: 'image/jpeg', isViewOnce: true, provaReal: 'foto', isDelivered: true, createdAt: r.createdAt, replyTo: { id: pedidoId, senderId: '', content: '📸 Pediu uma foto agora', hasMedia: false } });
      setProvaRespondendo(null);
    } catch (e: any) {
      erroDaProva(e, 'Não foi possível enviar a foto');
    }
  };
  const recusarProva = async (pedidoId: string) => {
    if (!selectedChat || !user?.id) return;
    setRecusandoProva(pedidoId);
    try {
      const r = await chatService.provaReal(selectedChat, { acao: 'recusar', pedidoId });
      juntarMensagem({ id: r.id, conversationId: selectedChat, senderId: user.id, content: 'Preferiu não enviar agora', provaReal: 'recusou', isDelivered: true, createdAt: r.createdAt, replyTo: { id: pedidoId, senderId: '', content: '📸 Pediu uma foto agora', hasMedia: false } });
    } catch (e: any) {
      erroDaProva(e, 'Não foi possível responder');
    } finally {
      setRecusandoProva(null);
    }
  };
  // 🔥 "Esquentar" (23/12/2026): fica dentro do "+", e só quando os dois já conversam.
  const [esquentarOpcoes, setEsquentarOpcoes] = useState<(EsquentarOpcoes & { conversa: string }) | null>(null);
  const [painelEsquentar, setPainelEsquentar] = useState<{ cartaoId: string | null } | null>(null);
  const [enviandoEsquentar, setEnviandoEsquentar] = useState(false);
  const conversaEngatou = useMemo(() => {
    let minhas = 0; let delas = 0;
    for (const m of messages) if (m.conversationId === selectedChat && !m.isSending) { if (m.senderId === user?.id) minhas++; else delas++; }
    return minhas >= 2 && delas >= 2;
  }, [messages, selectedChat, user?.id]);
  const temCartaoDela = messages.some((m) => m.esquentar?.tipo === 'vontades' && m.senderId !== user?.id);
  useEffect(() => { setPainelEsquentar(null); }, [selectedChat]);
  useEffect(() => {
    if (!selectedChat || !(conversaEngatou || temCartaoDela)) return;
    let vivo = true;
    chatService.esquentarOpcoes(selectedChat).then((o) => { if (vivo) setEsquentarOpcoes({ ...o, conversa: selectedChat }); }).catch(() => { /* sem a opção */ });
    return () => { vivo = false; };
  }, [selectedChat, conversaEngatou, temCartaoDela]);
  const opcoesDaqui = esquentarOpcoes?.conversa === selectedChat ? esquentarOpcoes : null;
  const recusouEsquentar = messages.some((m) => m.esquentar?.tipo === 'recusou' && m.senderId !== user?.id && Date.now() - new Date(m.createdAt).getTime() < 7 * 86_400_000);
  const mandarEsquentar = async (dados: Parameters<typeof chatService.esquentar>[1]) => {
    if (!selectedChat || enviandoEsquentar) return;
    setEnviandoEsquentar(true);
    try {
      juntarMensagem(await chatService.esquentar(selectedChat, dados));
      setPainelEsquentar(null);
      setAcoesAbertas(false);
    } catch (e: any) {
      toast({ title: 'Não deu para enviar', description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
    } finally {
      setEnviandoEsquentar(false);
    }
  };
  // 📅 Convite de encontro (24/12/2026). O cartão mostra a situação atual, então os
  // convites vêm separados das mensagens e são relidos quando algo muda.
  const [encontros, setEncontros] = useState<{ conversa: string; liberado: boolean; hoje: string; encontros: Encontro[] } | null>(null);
  const [painelEncontro, setPainelEncontro] = useState<{ sugerindo: string | null } | null>(null);
  const [enviandoEncontro, setEnviandoEncontro] = useState(false);
  const [deporSobre, setDeporSobre] = useState<Encontro | null>(null);
  const temCartaoDeEncontro = messages.some((m) => m.encontro);
  const carregarEncontros = useCallback(async (conversa: string) => {
    try { const r = await chatService.encontros(conversa); setEncontros({ ...r, conversa }); } catch { /* o cartão mostra só o texto */ }
  }, []);
  useEffect(() => { setPainelEncontro(null); setDeporSobre(null); }, [selectedChat]);
  useEffect(() => {
    if (selectedChat && (conversaEngatou || temCartaoDeEncontro)) void carregarEncontros(selectedChat);
  }, [selectedChat, conversaEngatou, temCartaoDeEncontro, carregarEncontros]);
  useEffect(() => {
    const mudou = (p: { conversationId: string }) => { if (p?.conversationId === selectedChat) void carregarEncontros(p.conversationId); };
    on('encontro.atualizado', mudou);
    return () => off('encontro.atualizado', mudou);
  }, [on, off, selectedChat, carregarEncontros]);
  const encontrosDaqui = encontros?.conversa === selectedChat ? encontros : null;
  const encontroAberto = !!encontrosDaqui?.encontros.some((e) => !e.passou && (e.status === 'proposto' || e.status === 'aceito'));
  const diasDoPlano = messages.flatMap((m) => (m.encontro?.tipo === 'combinou' ? Object.values(m.encontro.datas) : [])) as string[];
  const agirNoEncontro = async (dados: Parameters<typeof chatService.encontro>[1]) => {
    if (!selectedChat || enviandoEncontro) return;
    setEnviandoEncontro(true);
    try {
      const r = await chatService.encontro(selectedChat, dados);
      if (r.mensagem) juntarMensagem(r.mensagem);
      setPainelEncontro(null);
      setAcoesAbertas(false);
      if (dados.acao === 'aconteceu' && dados.sim) setDeporSobre(encontros?.encontros.find((x) => x.id === dados.encontroId) ?? null);
      if (dados.acao === 'aconteceu') toast({ title: r.ganhou ? '🥂 Você ganhou o selo Encontro real!' : 'Resposta guardada em segredo' });
    } catch (e: any) {
      toast({ title: 'Não deu certo', description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
    } finally {
      await carregarEncontros(selectedChat);
      setEnviandoEncontro(false);
    }
  };
  const [contextMenu, setContextMenu] = useState<{ messageId: string; x: number; y: number } | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState(false);
  const [confirmBlockConv, setConfirmBlockConv] = useState(false);
  const [bloqueando, setBloqueando] = useState(false);
  // Long-press menu na lista de conversas
  const [convListMenu, setConvListMenu] = useState<{ id: string; name: string } | null>(null);
  const convLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Marca que o long-press abriu o menu, para suprimir o clique sintético que o
  // iOS dispara ao soltar o dedo (senão abriria a conversa por cima do menu).
  const convLongPressFired = useRef(false);
  // Estrela do cabeçalho: amarela quando o perfil já foi curtido.
  const [activeProfileLiked, setActiveProfileLiked] = useState(false);
  const [isTogglingLike, setIsTogglingLike] = useState(false);
  const [highlightDialogOpen, setHighlightDialogOpen] = useState(false);
  const [highlightNoteDraft, setHighlightNoteDraft] = useState('');
  const [highlightColorDraft, setHighlightColorDraft] = useState<'rose' | 'amber' | 'violet' | 'sky'>('rose');
  const [isSavingHighlight, setIsSavingHighlight] = useState(false);
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  // Rolagem infinita da lista de conversas (renderização incremental)
  // Ficha do outro na conversa ainda sem mensagens. A lista de conversas não
  // traz "membro desde" nem os contadores, então busca-se o perfil só neste
  // caso — não vale inchar o payload da lista inteira por causa disso.
  type FichaDoOutro = {
    gender?: string | null;
    city?: string | null;
    state?: string | null;
    createdAt?: string | null;
    isPremium?: boolean;
    followersCount?: number;
    profileVisitsCount?: number;
    fetiches?: string[] | null;
    intentions?: string[] | null;
    badges?: string[] | null;
  };
  const [emptyStateProfile, setEmptyStateProfile] = useState<FichaDoOutro | null>(null);
  const [isFollowingFromChat, setIsFollowingFromChat] = useState(false);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);
  const [visibleConversationsCount, setVisibleConversationsCount] = useState(CONVERSATIONS_PAGE_SIZE);
  const conversationsScrollRef = useRef<HTMLDivElement>(null);
  const conversationsSentinelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null); // for auto-scroll-to-bottom
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Capture touch coords at touch-start so they're available when timer fires
  const touchCoords = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const selectedConversation = conversations.find((c) => c.id === selectedChat);
  const activeConversation =
    selectedConversation ?? (selectedConversationSnapshot?.id === selectedChat ? selectedConversationSnapshot : null);

  // Conversa aberta que ainda não teve nenhuma mensagem (dos dois lados).
  const conversaVazia =
    !isLoadingMessages &&
    !USE_MOCKS &&
    messages.length === 0 &&
    !!activeConversation &&
    !activeConversation.lastMessageAt &&
    !((activeConversation.unreadCount || 0) > 0);

  // O título da aba passa a nomear a conversa aberta — importante no seletor
  // de abas do iOS, onde as 12 rotas apareciam com o mesmo nome.
  useDocumentTitle(activeConversation?.user?.name ? `Conversa com ${activeConversation.user.name}` : 'Conversas');
  const premiumAccess = hasPremiumAccess(user);
  // Contatos com story no ar: anel na foto da lista (colorido = tem novo) e
  // tocar na foto abre o story. Sem assinatura, a oferta abre aqui mesmo.
  const [storiesDosContatos, setStoriesDosContatos] = useState<Map<string, { storyId: string; novo: boolean }>>(new Map());
  const [paywallStories, setPaywallStories] = useState(false);
  useEffect(() => {
    storiesService.getFeed()
      .then((r) => {
        const mapa = new Map<string, { storyId: string; novo: boolean; em: string }>();
        for (const st of r.stories as unknown as Array<{ id: string; viewed: boolean; createdAt: string; author: { id: string } }>) {
          const atual = mapa.get(st.author.id);
          const novo = !st.viewed;
          // Abre no story mais antigo que falta ver (igual à barra do feed).
          if (!atual || (novo && (!atual.novo || st.createdAt < atual.em))) mapa.set(st.author.id, { storyId: st.id, novo, em: st.createdAt });
        }
        setStoriesDosContatos(new Map([...mapa].map(([k, v]) => [k, { storyId: v.storyId, novo: v.novo }])));
      })
      .catch(() => {});
  }, []);
  // Casal sem assinatura lê o que recebe e responde quem puxou conversa
  // (o servidor confere de novo). Iniciar conversa continua sendo pago.
  const ehCasal = String((user as any)?.gender || '').trim().toLowerCase().startsWith('casal');
  // Mulher sem verificar segue a mesma regra no servidor; a tela só conhecia o
  // casal e mostrava a mensagem dela trancada, com preço (01/01/2027).
  const leEResponde = ehCasal || naoPrecisaPagar(user);
  const { requireFields } = useProfileGate();
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  // Tracks whether the sm: breakpoint (640px) is active – needed for header height (3.5rem vs 4rem)
  const [isSmMobile, setIsSmMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : false
  );
  // Dynamically computed style for the outer chat container on mobile.
  // Uses position:fixed + visualViewport tracking so the chat correctly
  // shrinks/moves when the on-screen keyboard appears on iOS and Android.
  const [mobileStyle, setMobileStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobileViewport(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 640px)');
    const onChange = () => setIsSmMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // ─── Mobile layout: visualViewport-aware positioning ───────────────────────
  // Problem: on iOS Safari, when the on-screen keyboard opens the layout
  // viewport does NOT shrink. The browser may also scroll the page to keep the
  // focused input visible, shifting our sticky/fixed elements out of view.
  //
  // Fix: when a conversation is open on mobile, switch the outer container to
  // position:fixed and re-compute its top/height from visualViewport every time
  // the viewport resizes or scrolls (i.e., every time the keyboard
  // appears/disappears). This keeps the chat panel pixel-perfect within the
  // visible screen area regardless of keyboard state. See the selectedChat
  // branch comments below for a full explanation of the iOS Safari quirk and fix.
  //
  // For the conversation list (no selected chat) we keep the CSS-calc approach
  // because the user isn't typing and keyboard interactions there are brief.
  useEffect(() => {
    if (!isMobileViewport) {
      setMobileStyle({});
      return;
    }

    // Altura do cabeçalho medida pelo Layout (--app-header-h). Antes era fixa
    // em 56/64px — no app instalado do iPhone o cabeçalho tem também o recuo
    // da barra de status, e a lista ficava com a conta errada.
    const alturaMedida = () => {
      const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-h'));
      return Number.isFinite(v) && v > 0 ? v : (isSmMobile ? 64 : 56);
    };
    const headerRem = 'var(--app-header-h, 3.5rem)';

    const vv = window.visualViewport;
    let alturaSemTeclado = vv?.height ?? window.innerHeight;

    const update = () => {
      const viewport = window.visualViewport;
      const vh = viewport ? viewport.height : window.innerHeight;
      const vWidth = viewport ? Math.round(viewport.width) : window.innerWidth;

      if (selectedChat) {
        const editando = document.activeElement === messageInputRef.current;
        if (!editando) alturaSemTeclado = Math.max(vh, window.innerHeight);
        const tecladoAberto = Math.max(alturaSemTeclado, window.innerHeight) - vh > 100;
        // No Safari a página pode rolar durante a animação do teclado.
        // O portal usa as coordenadas do documento, como visualViewport.pageTop.
        setMobileStyle({
          position: 'absolute',
          top: viewport?.pageTop ?? window.scrollY,
          left: viewport?.pageLeft ?? window.scrollX,
          width: vWidth,
          height: Math.round(vh),
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: tecladoAberto ? 0 : 'env(safe-area-inset-bottom, 0px)',
          boxSizing: 'border-box',
          zIndex: 60,
          overflow: 'hidden',
        });
      } else {
        // Conversation list on iPhone Safari also needs visual viewport tracking,
        // otherwise the bottom browser bar can leave an empty clipped area.
        setMobileStyle({
          position: 'relative',
          top: 0,
          left: 0,
          width: '100%',
          height: Math.max(Math.floor(vh) - alturaMedida() - 56, 260),
          maxHeight: `calc(var(--vh, 100dvh) - ${headerRem} - 3.5rem - env(safe-area-inset-bottom, 0px))`,
          overflowX: 'hidden',
        });
      }
    };

    if (vv) {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    }
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, { passive: true });
    let aposTeclado: ReturnType<typeof setTimeout>;
    const aoMudarFoco = () => {
      clearTimeout(aposTeclado);
      aposTeclado = setTimeout(update, 400);
    };
    document.addEventListener('focusin', aoMudarFoco);
    document.addEventListener('focusout', aoMudarFoco);
    update();

    return () => {
      const vv2 = window.visualViewport;
      if (vv2) {
        vv2.removeEventListener('resize', update);
        vv2.removeEventListener('scroll', update);
      }
      clearTimeout(aposTeclado);
      document.removeEventListener('focusin', aoMudarFoco);
      document.removeEventListener('focusout', aoMudarFoco);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      setMobileStyle({});
    };
  }, [isMobileViewport, selectedChat, isSmMobile]);

  // Lock page scroll while a conversation is open on mobile so iOS can't scroll
  // the page under our fixed chat panel when the keyboard appears.
  useEffect(() => {
    const lock = isMobileViewport && !!selectedChat;
    if (lock) {
      // Reset horizontal scroll before locking so the fixed chat panel
      // aligns correctly with the viewport left edge (scrollX must be 0).
      window.scrollTo(0, window.scrollY);
      document.documentElement.style.overflow = 'hidden';
      document.documentElement.style.overflowX = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.overflowX = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.documentElement.style.overflowX = '';
      document.body.style.overflow = '';
      document.body.style.overflowX = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.documentElement.style.overflowX = '';
      document.body.style.overflow = '';
      document.body.style.overflowX = '';
    };
  }, [isMobileViewport, selectedChat]);
  // ───────────────────────────────────────────────────────────────────────────

  // When a conversation is open on mobile, signal Layout to hide the bottom nav so
  // the chat can use the full screen (keyboard-aware via --vh CSS variable).
  useEffect(() => {
    if (selectedChat && isMobileViewport) {
      document.body.setAttribute('data-chat-open', '1');
    } else {
      document.body.removeAttribute('data-chat-open');
    }
    return () => {
      document.body.removeAttribute('data-chat-open');
    };
  }, [selectedChat, isMobileViewport]);

  // Todo bloqueio do chat vai para a PAGINA de planos.
  //
  // Antes havia dois destinos: a faixa "Acesso bloqueado" levava a
  // /subscriptions, e a mensagem borrada abria o modal "Premium bloqueado"
  // (convite ou assinatura), cujo "Assinar agora" abria OUTRO modal com os
  // planos. Um passo a mais, com titulo que puxava para convite. E o painel so
  // conta "Viu os Planos" por visita a /subscriptions, entao quem via os planos
  // pelo modal sumia da metrica. O cartao "Convide 3 amigos" continua na
  // propria pagina de planos.
  const redirectToPlans = () => {
    navigate('/subscriptions');
  };

  const goToUserProfile = (userId?: string) => {
    navigate(getUserProfileHref(userId, user?.id, '/chat'));
  };

  // Carrega o status de curtida do outro usuário quando a conversa é aberta,
  // para a estrela do cabeçalho refletir (amarela = já curtido).
  const activeUserId = activeConversation?.user.id;
  useEffect(() => {
    if (!activeUserId) {
      setActiveProfileLiked(false);
      return;
    }
    let cancelled = false;
    setActiveProfileLiked(false);
    matchService
      .getLikeStatus(activeUserId)
      .then((s) => { if (!cancelled) setActiveProfileLiked(!!s?.liked); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeUserId]);

  // Estrela: favorita localmente e curte o perfil (se ainda não curtido).
  // Curtir exige premium — em 403 abre o paywall, como em UserProfile. Nunca
  // descurte pela estrela (poderia desfazer um match/amizade).
  const handleToggleFavoriteLike = async () => {
    const target = activeConversation?.user;
    if (!target?.id || isTogglingLike) return;

    if (!isFavorite(target.id)) {
      addFavorite({ id: target.id, name: target.name, avatar: target.avatar || undefined, addedAt: new Date().toISOString() });
    }

    if (activeProfileLiked) {
      toast({ title: 'Perfil já curtido', description: `${target.name} está nos seus favoritos.` });
      return;
    }

    if (!premiumAccess) { redirectToPlans(); return; }
    setIsTogglingLike(true);
    try {
      const res = await matchService.like(target.id);
      setActiveProfileLiked(true);
      if (res?.mutual) {
        toast({ title: 'É um match!', description: `Você e ${target.name} se curtiram. Agora são amigos!` });
      } else {
        toast({ title: 'Perfil curtido e favoritado', description: `${target.name} foi notificado(a).` });
      }
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) redirectToPlans();
      else toast({ title: 'Não foi possível curtir', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsTogglingLike(false);
    }
  };

  useEffect(() => {
    const outroId = activeConversation?.user?.id ? String(activeConversation.user.id) : '';
    if (!conversaVazia || !outroId) { setEmptyStateProfile(null); return; }
    let cancelled = false;
    usersService
      .getUser(outroId)
      .then((data) => { if (!cancelled) setEmptyStateProfile(data ?? null); })
      .catch(() => { if (!cancelled) setEmptyStateProfile(null); });
    return () => { cancelled = true; };
  }, [conversaVazia, activeConversation?.user?.id]);

  const handleMarkConversationUnread = async () => {
    if (!selectedChat) return;
    const convId = selectedChat;
    try {
      const res = await chatService.markAsUnread(convId);
      if (res?.unread === false) {
        toast({ title: 'Nada para marcar', description: 'Esta conversa ainda não tem mensagens recebidas.' });
        return;
      }
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: Math.max(1, c.unreadCount || 0) } : c))
      );
      setSelectedChat(null);
      setMessages([]);
    } catch {
      toast({ title: 'Erro ao marcar como não lida', variant: 'destructive' });
    }
  };

  // Cada conversa guarda o próprio rascunho. Antes o texto (e o "Respondendo a…")
  // escrito para uma pessoa aparecia pronto na conversa de outra.
  const rascunhosRef = useRef(new Map<string, string>());
  const conversaDoRascunhoRef = useRef(selectedChat);
  useEffect(() => {
    const anterior = conversaDoRascunhoRef.current;
    if (anterior === selectedChat) return;
    if (anterior) rascunhosRef.current.set(anterior, message);
    conversaDoRascunhoRef.current = selectedChat;
    setMessage(selectedChat ? rascunhosRef.current.get(selectedChat) ?? '' : '');
    setReplyingTo(null);
    // A busca também é da conversa: sem limpar, a próxima abria filtrada (parecia vazia).
    setMessageSearch('');
    setShowMessageSearch(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChat]);

  // Rolagem como em aplicativo: a conversa acompanha o fim só se a pessoa já está
  // no fim. Antes qualquer mudança (curtida, "lida", mensagem nova) puxava para
  // baixo quem estava lendo mensagens antigas.
  const noFimRef = useRef(true);
  const ultimaMensagemRef = useRef<string | null>(null);
  const [longeDoFim, setLongeDoFim] = useState(false);
  const [novasAbaixo, setNovasAbaixo] = useState(0);
  const irParaOFim = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    noFimRef.current = true;
    setLongeDoFim(false);
    setNovasAbaixo(0);
  }, []);
  const aoRolarMensagens = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const falta = el.scrollHeight - el.clientHeight - el.scrollTop;
    noFimRef.current = falta < 80;
    setLongeDoFim(falta > 300);
    if (noFimRef.current) setNovasAbaixo(0);
  };
  useEffect(() => {
    noFimRef.current = true;
    ultimaMensagemRef.current = null;
    setLongeDoFim(false);
    setNovasAbaixo(0);
  }, [selectedChat]);
  useEffect(() => {
    const ultima = messages[messages.length - 1];
    const chave = ultima ? String(ultima.clientId || ultima.id) : null;
    const chegou = !!chave && chave !== ultimaMensagemRef.current;
    ultimaMensagemRef.current = chave;
    if (noFimRef.current || (chegou && ultima.senderId === user?.id)) irParaOFim();
    else if (chegou) setNovasAbaixo((n) => n + 1);
  }, [messages, user?.id, irParaOFim]);

  // Teclado abrindo/fechando, foto que termina de carregar e "digitando…" mudam a
  // altura: quem estava no fim continua no fim. Girar o celular troca o painel.
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { if (noFimRef.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    for (const filho of Array.from(el.children)) observer.observe(filho);
    return () => observer.disconnect();
  }, [selectedChat, conversaVazia, isMobileViewport]);

  const adjustMessageInputHeight = () => {
    const el = messageInputRef.current;
    if (!el) return;
    el.style.height = '0px';
    const lineHeight = 20;
    const minHeight = 24;
    // Até 5 linhas à vista (24px são o respiro do campo; 2px, a borda).
    const maxHeight = lineHeight * 5 + 24;
    const next = Math.max(minHeight, Math.min(el.scrollHeight + 2, maxHeight));
    el.style.height = `${next}px`;
  };

  useEffect(() => {
    adjustMessageInputHeight();
  }, [message]);

  const sugestoesDaConversa = useMemo(() => {
    if (!activeConversation) return [];
    return generateIceBreakers({
      nome: activeConversation.user.name,
      genero: emptyStateProfile?.gender ?? activeConversation.user.gender,
      cidade: emptyStateProfile?.city ?? activeConversation.user.city,
      minhaCidade: user?.city,
      fetiches: emptyStateProfile?.fetiches,
      intencoes: emptyStateProfile?.intentions,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.id, emptyStateProfile, user?.city]);

  const unreadConversationsCount = useMemo(() => {
    return conversations.filter(c => !c.pedido && (c.unreadCount || 0) > 0).length;
  }, [conversations]);

  const isConversationNew = useCallback((conversation: Conversation) => {
    const baseDate = conversation.lastMessageAt || conversation.createdAt;
    if (!baseDate) return false;
    const timestamp = new Date(baseDate).getTime();
    if (Number.isNaN(timestamp)) return false;
    return Date.now() - timestamp <= 24 * 60 * 60 * 1000;
  }, []);

  const unreadTabCount = useMemo(
    () => conversations.filter((c) => (c.unreadCount || 0) > 0).length,
    [conversations]
  );

  const newTabCount = useMemo(
    () => conversations.filter((c) => isConversationNew(c) && (c.unreadCount || 0) > 0).length,
    [conversations, isConversationNew]
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const lista = conversations.filter((c) => {
      if (caixa === 'pedidos' ? !c.pedido : c.pedido) return false;
      if (conversationTab === 'unread' && (c.unreadCount || 0) <= 0) return false;
      if (conversationTab === 'new' && !(isConversationNew(c) && (c.unreadCount || 0) > 0)) return false;
      if (showOnlyHighlighted && !c.isHighlighted) return false;
      if (!q) return true;
      return (
        c.user?.name?.toLowerCase().includes(q) ||
        (c.highlightNote || '').toLowerCase().includes(q)
      );
    });
    // Pedidos em destaque (pagos com tokens) vêm primeiro.
    return caixa === 'pedidos'
      ? [...lista].sort((a, b) => Number(!!b.pedidoDestaque) - Number(!!a.pedidoDestaque))
      : lista;
  }, [search, conversations, showOnlyHighlighted, conversationTab, isConversationNew, caixa]);
  const pedidosCount = useMemo(() => conversations.filter((c) => c.pedido).length, [conversations]);
  const cartaoContatosVisivel = caixa === 'conversas' && pedidosCount > 0 && cartaoContatosHoje;
  useEffect(() => {
    if (cartaoContatosVisivel && user?.id) registrarCartaoContatosHoje(String(user.id));
  }, [cartaoContatosVisivel, user?.id]);
  // Abriu um pedido pelo push/link: mostra a aba de pedidos, onde ele está.
  useEffect(() => {
    if (activeConversation?.pedido) setCaixa('pedidos');
  }, [activeConversation?.id, activeConversation?.pedido]);

  // Renderiza a lista em blocos: só o trecho visível vai para o DOM e o restante
  // entra conforme o usuário rola. Filtros, busca e contadores continuam
  // trabalhando sobre a lista completa.
  const visibleConversations = useMemo(
    () => filteredConversations.slice(0, visibleConversationsCount),
    [filteredConversations, visibleConversationsCount]
  );

  const hasMoreConversations = filteredConversations.length > visibleConversations.length;

  // Ao mudar filtro/busca, volta para a primeira página e sobe a rolagem.
  useEffect(() => {
    setVisibleConversationsCount(CONVERSATIONS_PAGE_SIZE);
    conversationsScrollRef.current?.scrollTo({ top: 0 });
  }, [search, conversationTab, showOnlyHighlighted]);

  useEffect(() => {
    if (!hasMoreConversations) return;
    const sentinel = conversationsSentinelRef.current;
    const root = conversationsScrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleConversationsCount((prev) => prev + CONVERSATIONS_PAGE_SIZE);
        }
      },
      { root, rootMargin: '400px', threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreConversations, isLoadingConversations]);

  const filteredMessages = useMemo(() => {
    const q = messageSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => String(m.content || '').toLowerCase().includes(q));
  }, [messages, messageSearch]);
  // Tipo de perfil e, se a pessoa for do MESMO estado, a cidade dela.
  const getIdentityLine = (profile?: { gender?: string | null; city?: string | null; state?: string | null } | null) => {
    const genero = String(profile?.gender || '').trim();
    const mesmoEstado = !!profile?.state && !!user?.state
      && String(profile.state).trim().toUpperCase() === String(user.state).trim().toUpperCase();
    const cidade = mesmoEstado ? String(profile?.city || '').trim() : '';
    return [genero, cidade].filter(Boolean).join(' · ');
  };

  // Quem tem centenas de conversas recebe as 300 mais recentes; as antigas
  // vêm no botão do fim da lista ou ao buscar (e continuam depois).
  const [conversasAntigas, setConversasAntigas] = useState(0);
  const todasConversasRef = useRef(false);
  const loadConversations = useCallback(async () => {
    if (USE_MOCKS) return;
    setIsLoadingConversations(true);
    try {
      const { lista, maisAntigas } = await chatService.listarConversas(todasConversasRef.current);
      setConversations(lista);
      setConversasAntigas(maisAntigas);
    } catch {
      toast({ title: 'Erro ao carregar conversas', description: 'Tente novamente.', variant: 'destructive' });
      setConversations([]);
    } finally {
      setIsLoadingConversations(false);
    }
  }, [toast]);

  useEffect(() => {
    if (USE_MOCKS) return;
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (search.trim() && conversasAntigas > 0 && !todasConversasRef.current) {
      todasConversasRef.current = true;
      void loadConversations();
    }
  }, [search, conversasAntigas, loadConversations]);

  useEffect(() => {
    const stateConversationId = (location.state as any)?.conversationId ? String((location.state as any).conversationId) : '';
    const queryConversationId = new URLSearchParams(location.search).get('conversationId') || '';
    const conversationId = stateConversationId || queryConversationId;
    if (!conversationId) return;
    // Veio de outra tela por state/query: troca pela URL canônica sem criar
    // uma entrada extra no histórico.
    navigate(`/chat/${encodeURIComponent(conversationId)}`, { replace: true });
  }, [location.state, location.search, navigate]);

  // Tocou no aviso "Gente nova na sua região" com o Chat já aberto.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('aba') === 'regiao') setCaixa('regiao');
  }, [location.search]);

  // Abre ou cria conversa diretamente quando ?userId= está na URL (ex: "Mandar msg" nos Stories)
  useEffect(() => {
    const targetUserId = new URLSearchParams(location.search).get('userId');
    if (!targetUserId) return;
    // Iniciar conversa é premium: leva aos planos em vez de falhar calado.
    // replace: este efeito roda sozinho ao abrir /chat?userId=. Com navegacao
    // normal, o "voltar" reabriria o chat, que mandaria de novo para os planos
    // — a pessoa ficaria presa. Assim o voltar retorna para onde ela estava.
    if (!premiumAccess) { navigate('/subscriptions', { replace: true }); return; }
    (async () => {
      try {
        const data = await chatService.createConversation(targetUserId);
        if (data?.id) {
          await loadConversations();
          navigate(`/chat/${encodeURIComponent(data.id)}`, { replace: true });
        }
      } catch (err: any) {
        // Antes era silencioso: quem tocava em "Mandar msg" caía na lista sem
        // saber por quê. Agora diz o motivo (ex.: o perfil só aceita matches).
        if (err?.response?.data?.error === 'premium_required') { redirectToPlans(); return; }
        toast({
          title: 'Não foi possível iniciar a conversa',
          description: err?.response?.data?.message || 'Tente novamente em instantes.',
          variant: 'destructive',
        });
      }
    })();
  }, [location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedChat) {
      setSelectedConversationSnapshot(null);
      return;
    }
    if (selectedConversation) {
      setSelectedConversationSnapshot(selectedConversation);
    }
  }, [selectedChat, selectedConversation]);

  useEffect(() => {
    if (USE_MOCKS) return;
    if (!selectedChat || !user?.id) return;
    setMessageSearch('');
    setShowMessageSearch(false);
    setOtherTyping(false);

    // Reset unread count locally
    setConversations(prev => prev.map(c => 
      c.id === selectedChat ? { ...c, unreadCount: 0 } : c
    ));

    emit('join.conversation', selectedChat);
    
    // Mark as read in backend
    chatService.markAsRead(selectedChat).catch(() => {});

    let cancelled = false;
    setIsLoadingMessages(true);
    chatService
      .getMessages(selectedChat)
      .then((data) => {
        if (cancelled) return;
        setMessages(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (cancelled) return;
        toast({ title: 'Erro ao carregar mensagens', description: 'Tente novamente.', variant: 'destructive' });
        setMessages([]);
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedChat, emit, toast, loadConversations, user?.id]);

  useEffect(() => {
    if (USE_MOCKS) return;
    const handler = async (msg: Message) => {
      if (!msg) return;
      
      // Update conversations list with unread count and move to top
      setConversations(prev => {
        const index = prev.findIndex(c => c.id === msg.conversationId);
        
        if (index === -1) {
          // If conversation not found, we should fetch it or just reload the list
          void loadConversations();
          return prev;
        }
        
        const updated = [...prev];
        const conv = updated[index];

        // Atualiza o preview (última mensagem + hora) em tempo real. Conteúdo
        // recebido fica travado para não-premium (igual à lista do servidor).
        const isMine = msg.senderId === user?.id;
        const locked = !isMine && !premiumAccess && !leEResponde;
        const lastMessage = {
          senderId: msg.senderId,
          content: locked ? null : (msg.content ?? null),
          hasMedia: !!msg.mediaId,
          mediaUrl: locked ? null : (msg.mediaUrl ?? null),
          mediaMime: locked ? null : (msg.mediaMimeType ?? null),
          locked,
        };
        const lastMessageAt = msg.createdAt || new Date().toISOString();
        const base = { ...conv, lastMessage, lastMessageAt };

        if (msg.conversationId !== selectedChat) {
          updated[index] = { ...base, unreadCount: (conv.unreadCount || 0) + 1 };

          // Notify user about new message in another conversation
          if (msg.senderId !== user?.id) {
            toast({
              title: `Nova mensagem de ${conv.user.name}`,
              description: locked ? '🔒 Assine para ler' : (msg.content || (msg.mediaId ? 'Mídia enviada' : 'Nova mensagem')),
              onClick: () => setSelectedChat(msg.conversationId)
            });
          }
        } else {
          updated[index] = base;
        }

        // Move to top
        const [removed] = updated.splice(index, 1);
        updated.unshift(removed);

        return updated;
      });

      if (msg.conversationId !== selectedChat) return;
      
      // If receiver gets a message in the active chat, mark as read immediately
      if (msg.senderId !== user?.id) {
        chatService.markAsRead(selectedChat).catch(() => {});
      }

      setMessages((prev) => {
        // If we have a message with the same ID, don't add
        if (prev.some((m) => m.id === msg.id)) return prev;
        
        // If we have a message with the same clientId, replace it
        if (msg.clientId && prev.some(m => m.clientId === msg.clientId)) {
          return prev.map(m => m.clientId === msg.clientId ? msg : m);
        }

        return [...prev, msg];
      });
    };

    const readHandler = ({ conversationId, readerId }: { conversationId: string; readerId: string }) => {
      if (conversationId === selectedChat && readerId !== user?.id) {
        setMessages(prev => prev.map(m => 
          m.senderId === user?.id ? { ...m, isRead: true } : m
        ));
      }
    };

    const viewedHandler = ({ messageId, conversationId }: { messageId: string; conversationId: string }) => {
      if (conversationId === selectedChat) {
        setMessages(prev => prev.map(m =>
          m.id === messageId ? { ...m, isViewed: true } : m
        ));
      }
    };

    const deletedHandler = ({ messageId, conversationId, forEveryone }: { messageId: string; conversationId: string; forEveryone: boolean }) => {
      if (conversationId === selectedChat && forEveryone) {
        setMessages(prev => prev.map(m =>
          m.id === messageId ? { ...m, isDeletedForAll: true, isDeletedForMe: true, content: null, mediaId: null, mediaUrl: null } : m
        ));
      }
    };

    const reactionHandler = ({ messageId, conversationId, reaction }: { messageId: string; conversationId: string; reaction: string | null }) => {
      if (conversationId === selectedChat) {
        setMessages(prev => prev.map(m =>
          m.id === messageId ? { ...m, reaction: reaction ?? null } : m
        ));
      }
    };

    // "Digitando…" do outro participante — some sozinho se parar de emitir
    // (proteção contra o evento de "parou" se perder).
    const typingHandler = (payload: { conversationId: string; userId: string; typing: boolean }) => {
      if (payload?.conversationId !== selectedChat || payload?.userId === user?.id) return;
      if (typingHideTimer.current) clearTimeout(typingHideTimer.current);
      if (payload.typing) {
        setOtherTyping(true);
        typingHideTimer.current = setTimeout(() => setOtherTyping(false), 4000);
      } else {
        setOtherTyping(false);
      }
    };

    on('message.created', handler);
    on('message.new', handler);
    on('message.read', readHandler);
    on('message.viewed', viewedHandler);
    on('message.deleted', deletedHandler);
    on('message.reaction', reactionHandler);
    on('typing', typingHandler);
    return () => {
      off('message.created', handler);
      off('message.new', handler);
      off('message.read', readHandler);
      off('message.viewed', viewedHandler);
      off('message.deleted', deletedHandler);
      off('message.reaction', reactionHandler);
      off('typing', typingHandler);
    };
  }, [on, off, selectedChat, user?.id]);

  const handleDeleteMessage = useCallback(async (messageId: string, forEveryone: boolean) => {
    setContextMenu(null);
    try {
      await chatService.deleteMessage(messageId, forEveryone);
      setMessages(prev => prev.map(m =>
        m.id === messageId
          ? {
              ...m,
              isDeletedForMe: true,
              isDeletedForAll: forEveryone ? true : m.isDeletedForAll,
              content: null,
              mediaId: null,
              mediaUrl: null,
            }
          : m
      ));
    } catch {
      toast({ title: 'Não foi possível apagar a mensagem', variant: 'destructive' });
    }
  }, [toast]);

  const handleReactToMessage = useCallback(async (messageId: string, reaction: PhotoReaction) => {
    setContextMenu(null);
    const target = messages.find((m) => m.id === messageId);
    if (!target || target.isSending || target.id.startsWith('temp-')) return;
    // Otimista: toggle local imediato
    const optimistic = target.reaction === reaction ? null : reaction;
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reaction: optimistic } : m)));
    try {
      const { reaction: saved } = await chatService.reactToMessage(messageId, reaction);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reaction: saved } : m)));
    } catch {
      // Reverte em caso de erro
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reaction: target.reaction ?? null } : m)));
      toast({ title: 'Não foi possível reagir', variant: 'destructive' });
    }
  }, [messages, toast]);

  const handleCopyMessageText = useCallback(async (messageId: string) => {
    const messageToCopy = messages.find((messageItem) => messageItem.id === messageId);
    const text = String(messageToCopy?.content || '').trim();
    setContextMenu(null);
    if (!text) {
      toast({ title: 'Nada para copiar', description: 'Essa mensagem não possui texto.', variant: 'destructive' });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Texto copiado' });
    } catch {
      toast({ title: 'Não foi possível copiar', description: 'Tente novamente.', variant: 'destructive' });
    }
  }, [messages, toast]);

  const handleReplyToMessage = useCallback((messageId: string) => {
    setContextMenu(null);
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    setReplyingTo(target);
    messageInputRef.current?.focus();
  }, [messages]);

  const openContextMenu = useCallback((e: React.MouseEvent, messageId: string) => {
    e.preventDefault();
    setContextMenu({ messageId, x: e.clientX, y: e.clientY });
  }, []);

  const startLongPress = useCallback((e: React.TouchEvent, messageId: string) => {
    // Capture coords NOW (before timer fires and touches collection clears)
    touchCoords.current = {
      x: e.touches[0]?.clientX ?? 0,
      y: e.touches[0]?.clientY ?? 0,
    };
    // 480ms — fires before iOS native callout (~500ms) so our menu appears instead
    longPressTimer.current = setTimeout(() => {
      navigator.vibrate?.(12);
      setContextMenu({ messageId, x: touchCoords.current.x, y: touchCoords.current.y });
    }, 480);
  }, []);

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  // Arrastar a mensagem para a direita responde, como no WhatsApp. Mexe direto no
  // elemento para não redesenhar a lista a cada movimento. Toque que começa na
  // borda fica livre para o gesto de voltar do iPhone.
  const arrasteRef = useRef<{ x: number; y: number; dx: number; ativo: boolean } | null>(null);
  const iniciarArraste = (e: React.TouchEvent) => {
    const t = e.touches[0];
    arrasteRef.current = t && e.touches.length === 1 && t.clientX > 28 ? { x: t.clientX, y: t.clientY, dx: 0, ativo: false } : null;
  };
  const moverArraste = (e: React.TouchEvent<HTMLElement>) => {
    const a = arrasteRef.current;
    const t = e.touches[0];
    if (!a || !t) return;
    const dx = t.clientX - a.x;
    const dy = Math.abs(t.clientY - a.y);
    if (!a.ativo) {
      if (dy > 12) { arrasteRef.current = null; return; }
      if (dx < 12 || dx < dy * 1.5) return;
      a.ativo = true;
    }
    const antes = a.dx;
    a.dx = Math.max(0, Math.min(dx, 80));
    if (antes < 56 && a.dx >= 56) navigator.vibrate?.(12);
    e.currentTarget.style.transition = 'none';
    e.currentTarget.style.transform = `translateX(${a.dx}px)`;
  };
  const soltarArraste = (e: React.TouchEvent<HTMLElement>, messageId: string | null) => {
    const a = arrasteRef.current;
    arrasteRef.current = null;
    if (!a?.ativo) return;
    e.currentTarget.style.transition = 'transform .18s ease-out';
    e.currentTarget.style.transform = '';
    if (messageId && a.dx >= 56) handleReplyToMessage(messageId);
  };

  // Emite "digitando…" no máx. 1x a cada 2.5s (throttle) e agenda o "parou"
  // automaticamente 3s depois da última tecla — sem precisar de blur explícito.
  const recebeuNestaConversa = messages.some((m) => m.senderId !== user?.id && !String(m.id).startsWith('temp-'));
  const podeConversar = premiumAccess || (leEResponde && recebeuNestaConversa);
  const mensagemPronta = useMensagemProntaDoEncontro({
    conversa: selectedChat, mensagens: messages, carregando: isLoadingMessages, podeConversar, texto: message, setTexto: setMessage,
    souCasal: ehCasal, outroEhCasal: String(activeConversation?.user?.gender ?? '').startsWith('Casal'),
  });
  const mostrarMarcar = podeConversar && !!encontrosDaqui?.liberado && !encontroAberto;
  const mostrarEsquentar = podeConversar && conversaEngatou && !!opcoesDaqui?.liberado && !recusouEsquentar;

  const notifyTyping = useCallback(() => {
    if (!selectedChat || !podeConversar) return;
    const now = Date.now();
    if (now - typingEmitAtRef.current > 2500) {
      typingEmitAtRef.current = now;
      emit('typing', { conversationId: selectedChat, typing: true });
    }
    if (stopTypingTimer.current) clearTimeout(stopTypingTimer.current);
    stopTypingTimer.current = setTimeout(() => {
      emit('typing', { conversationId: selectedChat, typing: false });
      typingEmitAtRef.current = 0;
    }, 3000);
  }, [selectedChat, podeConversar, emit]);

  const handleSendMessage = async (content?: string, mediaId?: string, localUrl?: string) => {
    if (!podeConversar || !user?.avatar || !user?.birthDate) {
      // Os dados da conta no aparelho podem estar velhos (logo após o
      // cadastro, sem a foto ou o período grátis): antes de bloquear, busca a
      // conta no servidor. Em 04/10/2026 um casal ficou 1h sem conseguir
      // enviar até fechar e abrir o app, e excluiu a conta.
      try {
        const fresco = await authService.getMe();
        if (fresco) {
          updateUser(fresco as any);
          if (!hasPremiumAccess({ ...(user as any), ...(fresco as any) }) && !podeConversar) {
            redirectToPlans();
            return;
          }
        } else if (!podeConversar) {
          redirectToPlans();
          return;
        }
      } catch {
        if (!podeConversar) {
          redirectToPlans();
          return;
        }
      }
    }
    // Envio corta o "digitando…" na hora (não espera o timeout de 3s).
    if (stopTypingTimer.current) { clearTimeout(stopTypingTimer.current); stopTypingTimer.current = null; }
    if (selectedChat) emit('typing', { conversationId: selectedChat, typing: false });
    typingEmitAtRef.current = 0;
    const profileOk = await requireFields(['photo', 'birthDate']);
    if (!profileOk) return;
    if (!content?.trim() && !mediaId) return;
    if (!selectedChat) return;
    if (USE_MOCKS) {
      setMessage('');
      return;
    }

    const clientId = Math.random().toString(36).substring(7);
    const msgContent = content?.trim() || null;
    const replySource = replyingTo;

    // Optimistic update
    const tempMsg: Message = {
      id: `temp-${clientId}`,
      clientId,
      conversationId: selectedChat,
      senderId: user?.id || 'me',
      content: msgContent,
      mediaId: mediaId || null,
      mediaUrl: localUrl || null,
      isViewOnce: isViewOnceEnabled,
      isDelivered: false,
      isRead: false,
      isSending: true,
      createdAt: new Date().toISOString(),
      replyTo: replySource
        ? { id: replySource.id, senderId: replySource.senderId, content: replySource.content, hasMedia: !!replySource.mediaId }
        : null,
    };

    setMessages((prev) => [...prev, tempMsg]);
    if (!mediaId) setMessage('');
    setReplyingTo(null);

    try {
      const sent = await chatService.sendMessage(selectedChat, {
        content: msgContent || undefined,
        mediaId: mediaId || undefined,
        clientId,
        isViewOnce: isViewOnceEnabled,
        replyToMessageId: replySource && !replySource.id.startsWith('temp-') ? replySource.id : undefined,
      });
      
      if (sent?.id) {
        setMessages(prev => prev.map(m =>
          m.clientId === clientId ? { ...m, id: String(sent.id), isSending: false, isDelivered: true } : m
        ));
        setIsViewOnceEnabled(false);
        registerActivity('message');
        // Responder um pedido de contato = aceitar (o backend já marcou).
        if (activeConversation?.pedido) {
          const aceita = selectedChat;
          setConversations((prev) => prev.map((c) => (c.id === aceita ? { ...c, pedido: false } : c)));
          setCaixa('conversas');
        }
      }
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.clientId !== clientId));
      // Não enviou: devolve o texto para a pessoa não ter de escrever de novo.
      if (!mediaId && msgContent) {
        if (conversaDoRascunhoRef.current === selectedChat) setMessage((atual) => atual || msgContent);
        else if (!rascunhosRef.current.get(selectedChat)) rascunhosRef.current.set(selectedChat, msgContent);
      }
      const codigo = err?.response?.data?.error;
      if (codigo === 'premium_required') { redirectToPlans(); return; }
      // Quando quem recebe restringiu as mensagens, o servidor explica o motivo:
      // "Tente novamente" fazia a pessoa insistir achando que era defeito.
      toast({
        title: codigo === 'message_not_allowed' ? 'Mensagem não enviada' : 'Não foi possível enviar',
        description: err?.response?.data?.message || 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!podeConversar) {
      redirectToPlans();
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const localUrl = URL.createObjectURL(file);
    setIsUploading(true);
    try {
      const { id } = await profileService.uploadMedia(file, { source: 'chat' });
      await handleSendMessage(undefined, id, localUrl);
    } catch (err) {
      // Revoke the blob URL if we never managed to send it
      URL.revokeObjectURL(localUrl);
      toast({
        title: 'Erro no upload',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive'
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteConversation = async () => {
    if (!selectedChat) return;
    try {
      await chatService.deleteConversation(selectedChat);
      setConversations(prev => prev.filter(c => c.id !== selectedChat));
      setSelectedChat(null);
      setMessages([]);
      setConfirmDeleteConv(false);
    } catch {
      setConfirmDeleteConv(false);
      toast({ title: 'Erro ao apagar conversa', variant: 'destructive' });
    }
  };

  // Bloquear pelo chat (opção discreta no menu ⋮): a pessoa não é avisada,
  // não consegue mais mandar mensagem nem ver o perfil, e a conversa some.
  const handleBlockFromChat = async () => {
    const alvo = conversations.find(c => c.id === selectedChat)?.user;
    if (!selectedChat || !alvo?.id || bloqueando) return;
    setBloqueando(true);
    try {
      await usersService.blockUser(alvo.id);
      setConversations(prev => prev.filter(c => c.id !== selectedChat));
      setSelectedChat(null);
      setMessages([]);
      setConfirmBlockConv(false);
      toast({ title: 'Perfil bloqueado', description: `${alvo.name} não pode mais te mandar mensagens. A pessoa não é avisada.` });
    } catch {
      toast({ title: 'Não foi possível bloquear agora', description: 'Tente de novo em instantes.', variant: 'destructive' });
    } finally {
      setBloqueando(false);
    }
  };

  // Long-press handlers para a lista de conversas
  const startConvLongPress = (conv: Conversation) => {
    convLongPressFired.current = false;
    convLongPressTimer.current = setTimeout(() => {
      convLongPressFired.current = true;
      setConvListMenu({ id: conv.id, name: conv.user.name });
    }, 500);
  };
  const cancelConvLongPress = () => {
    if (convLongPressTimer.current) {
      clearTimeout(convLongPressTimer.current);
      convLongPressTimer.current = null;
    }
  };

  const handleDeleteConvFromList = async (convId: string) => {
    setConvListMenu(null);
    try {
      await chatService.deleteConversation(convId);
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (selectedChat === convId) { setSelectedChat(null); setMessages([]); }
    } catch {
      toast({ title: 'Erro ao apagar conversa', variant: 'destructive' });
    }
  };

  const openHighlightDialog = () => {
    if (!selectedConversation) return;
    setHighlightNoteDraft(selectedConversation.highlightNote || '');
    setHighlightColorDraft(selectedConversation.highlightColor || 'rose');
    setHighlightDialogOpen(true);
  };

  const handleSaveConversationHighlight = async () => {
    if (!selectedConversation) return;
    setIsSavingHighlight(true);
    try {
      await chatService.updateConversationHighlight(selectedConversation.id, {
        highlighted: true,
        note: highlightNoteDraft.trim() || null,
        color: highlightColorDraft,
      });
      setConversations((prev) =>
        prev.map((conversation) =>
          conversation.id === selectedConversation.id
            ? {
                ...conversation,
                isHighlighted: true,
                highlightNote: highlightNoteDraft.trim() || null,
                highlightColor: highlightColorDraft,
              }
            : conversation
        )
      );
      setHighlightDialogOpen(false);
      void loadConversations();
    } catch {
      toast({ title: 'Erro ao destacar conversa', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsSavingHighlight(false);
    }
  };

  const handleRemoveConversationHighlight = async () => {
    if (!selectedConversation) return;
    try {
      await chatService.updateConversationHighlight(selectedConversation.id, {
        highlighted: false,
      });
      setConversations((prev) =>
        prev.map((conversation) =>
          conversation.id === selectedConversation.id
            ? { ...conversation, isHighlighted: false, highlightNote: null, highlightColor: null }
            : conversation
        )
      );
      void loadConversations();
    } catch {
      toast({ title: 'Erro ao remover destaque', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const painelChat = (
    <div
      className={cn(
        "flex w-full min-h-0 max-w-full md:overflow-hidden md:h-[calc(100dvh-8.5rem)] md:min-h-[28rem]",
        // On mobile with a conversation open the container is position:fixed
        // – no overflow-hidden needed (the fixed bounds contain children) and
        // it would clip the input bar's box-shadow at the bottom edge.
        isMobileViewport && selectedChat && "bg-background",
        !isMobileViewport && "overflow-hidden"
      )}
      style={isMobileViewport ? mobileStyle : undefined}
    >
      {/* Conversations List */}
      <div className={cn(
        "w-full md:w-80 lg:w-96 border-r flex flex-col",
        selectedChat && "hidden md:flex"
      )}>
        <div className="p-4 border-b">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-xl font-bold">Mensagens</h1>
            {unreadConversationsCount > 0 && (
              <Badge variant="destructive" className="rounded-full">
                {unreadConversationsCount} {unreadConversationsCount === 1 ? 'conversa' : 'conversas'}
              </Badge>
            )}
          </div>
          {/* Conversas x Pedidos de contato */}
          <div className="mb-3 grid grid-cols-4 rounded-xl bg-muted p-1 text-[13px]" role="tablist">
            {(['conversas', 'pedidos', 'grupos', 'regiao'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={caixa === k}
                onClick={() => setCaixa(k)}
                className={cn(
                  // A aba ativa em rosa e negrito: antes era fundo branco sobre
                  // cinza claro, e no tema claro mal dava para ver qual estava aberta.
                  'flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg font-bold transition-colors',
                  caixa === k ? 'bg-primary text-primary-foreground shadow-md' : 'text-foreground/70 hover:bg-background/60 hover:text-foreground'
                )}
              >
                {k === 'conversas' ? 'Conversas' : k === 'pedidos' ? 'Pedidos' : k === 'grupos' ? 'Grupos' : 'Na região'}
                {k === 'pedidos' && pedidosCount > 0 && (
                  <span className={cn('rounded-full px-1.5 text-[11px] leading-5', caixa === k ? 'bg-white text-primary' : 'bg-primary text-white')}>{pedidosCount}</span>
                )}
                {k === 'grupos' && gruposComNovas > 0 && (
                  <span className={cn('rounded-full px-1.5 text-[11px] leading-5', caixa === k ? 'bg-white text-primary' : 'bg-primary text-white')}>{gruposComNovas}</span>
                )}
                {k === 'regiao' && caixa !== k && novosRegiao > 0 && (
                  <span aria-label={`${novosRegiao} novos na região`} className="rounded-full bg-primary px-1.5 text-[11px] leading-5 text-white">{novosRegiao > 99 ? '99+' : novosRegiao}</span>
                )}
              </button>
            ))}
          </div>
          {/* Cartão "novos contatos" no topo das Conversas: antes os pedidos só
              apareciam na aba "Pedidos", que muita gente nem abria. */}
          {caixa === 'conversas' && pedidosCount > 0 && cartaoContatosHoje && (() => {
            const primeiros = conversations
              .filter((c) => c.pedido)
              .sort((a, b) => Number(!!b.pedidoDestaque) - Number(!!a.pedidoDestaque))
              .slice(0, 3);
            return (
              <button
                type="button"
                onClick={() => setCaixa('pedidos')}
                className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/15 via-fuchsia-500/10 to-transparent px-3 py-2.5 text-left transition-colors hover:from-primary/25"
              >
                <span className="flex shrink-0 -space-x-3">
                  {primeiros.map((c) => (
                    <span key={c.id} className="rounded-full ring-2 ring-background">
                      <UserAvatar user={c.user} className="h-9 w-9" largura={120} />
                    </span>
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    {pedidosCount === 1 ? 'Novo contato' : 'Novos contatos'}
                    <span className="rounded-full bg-primary px-1.5 text-[11px] leading-5 text-white">
                      {pedidosCount} {pedidosCount === 1 ? 'novo' : 'novos'}
                    </span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">Veja quem quer falar com você</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })()}
          {caixa === 'pedidos' && (
            <p className="mb-3 rounded-lg bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
              Aqui ficam mensagens de perfis que você ainda não conhece. Abra, e aceite o pedido para virar conversa — ou exclua. Quem mandou não fica sabendo se você excluiu.
            </p>
          )}
          {caixa !== 'grupos' && caixa !== 'regiao' && (<>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Buscar conversas..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          {/* Filtros numa linha só (rola para o lado se não couber), para sobrar
              espaço para as conversas no celular. Contador só quando há algo. */}
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none sm:flex-wrap sm:overflow-visible">
            {([
              { id: 'all', rotulo: 'Todas', total: 0 },
              { id: 'unread', rotulo: 'Não lidas', total: unreadTabCount },
              { id: 'new', rotulo: 'Novas', total: newTabCount },
            ] as const).map((f) => {
              const ativo = conversationTab === f.id;
              return (
                <Button
                  key={f.id}
                  type="button"
                  size="sm"
                  variant={ativo ? 'default' : 'outline'}
                  className="h-9 shrink-0 rounded-full px-3 text-xs sm:h-7"
                  onClick={() => setConversationTab(f.id)}
                >
                  {f.rotulo}
                  {f.total > 0 && (
                    <span className={cn("ml-1.5 rounded-full px-1.5 py-0.5 text-[10px]", ativo ? "bg-primary-foreground/20" : "bg-muted")}>
                      {f.total}
                    </span>
                  )}
                </Button>
              );
            })}
            {(() => {
              const destacadas = conversations.filter((c) => c.isHighlighted).length;
              return (
                <Button
                  type="button"
                  size="sm"
                  variant={showOnlyHighlighted ? 'default' : 'outline'}
                  className="h-9 shrink-0 rounded-full px-3 text-xs sm:h-7"
                  onClick={() => setShowOnlyHighlighted((prev) => !prev)}
                  aria-pressed={showOnlyHighlighted}
                >
                  <Pin className="mr-1 h-3.5 w-3.5" />
                  Destacadas
                  {destacadas > 0 && (
                    <span className={cn("ml-1.5 rounded-full px-1.5 py-0.5 text-[10px]", showOnlyHighlighted ? "bg-primary-foreground/20" : "bg-muted")}>
                      {destacadas}
                    </span>
                  )}
                </Button>
              );
            })()}
          </div>
          </>)}
        </div>

        {caixa === 'regiao' ? (
          <NovosNaRegiao
            viewerId={user?.id}
            premiumAccess={premiumAccess}
            onEnviada={() => { void loadConversations(); }}
          />
        ) : caixa === 'grupos' ? (
          <div className="flex-1 overflow-y-auto overscroll-y-contain p-2" style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
            {grupos === null ? (
              <div className="flex justify-center py-8"><div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" /></div>
            ) : grupos.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Você ainda não está em nenhum grupo. Confirme presença em um evento para entrar no chat do grupo.
              </p>
            ) : (
              grupos.map((g) => {
                const novas = g.unreadCount ?? 0;
                return (
                  <Link
                    key={g.groupId}
                    to={`/chat/group/${g.groupId}`}
                    className="flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-secondary/50"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-secondary">
                      {g.image ? <img src={resolveServerUrl(g.image)} alt="" className="h-full w-full object-cover" /> : <Users className="m-3 h-6 w-6 text-muted-foreground" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className={cn('truncate', novas > 0 ? 'font-bold' : 'font-medium')}>{g.title}</p>
                        {g.silenciado && <BellOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Silenciado" />}
                        {g.encerrado && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">Encerrado</span>}
                      </div>
                      <p className={cn('truncate text-sm', novas > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                        {g.lastMessagePreview != null
                          ? `${g.lastSenderName ? `${g.lastSenderName}: ` : ''}${g.lastMessagePreview || '📷 Mídia'}`
                          : `${g.memberCount} participantes · nenhuma mensagem ainda`}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {g.lastMessageAt && (
                        <span className={cn('text-[11px]', novas > 0 && !g.silenciado ? 'font-semibold text-primary' : 'text-muted-foreground')}>
                          {new Date(g.lastMessageAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                      {novas > 0 && (
                        <span className={cn('min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-bold leading-5', g.silenciado ? 'bg-muted text-muted-foreground' : 'bg-primary text-white')}>
                          {novas > 99 ? '99+' : novas}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        ) : (
        <>
        {/* Native div – Radix ScrollArea has known issues with dynamic height on iOS/Android */}
        <div
          ref={conversationsScrollRef}
          className="flex-1 overflow-y-auto overscroll-y-contain"
          style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
        >
          {isLoadingConversations && (
            <div className="p-3 sm:p-4">
              <MobileState
                loading
                title="Carregando conversas"
                description="Buscando suas mensagens mais recentes."
              />
            </div>
          )}
          {!isLoadingConversations && filteredConversations.length === 0 ? (
            <div className="p-3 sm:p-4">
              <MobileState
                icon={MessageCircle}
                title="Nenhuma conversa por aqui"
                description="Quando alguém falar com você, a conversa aparece nesta lista."
              />
              {/* Conta nova caía aqui sem nada para fazer e ia embora: leva para
                  quem está online, onde dá para puxar a primeira conversa. */}
              {conversations.length === 0 && caixa === 'conversas' && !search.trim() && (
                <Button className="mt-3 w-full" onClick={() => navigate('/search')} data-testid="chat-vazio-buscar">
                  Ver quem está online agora
                </Button>
              )}
            </div>
          ) : null}
          {!isLoadingConversations && (USE_MOCKS ? [] : visibleConversations).map((conversation) => {
            const highlightMeta = getHighlightColorMeta(conversation.highlightColor);
            return (
              <Link
              key={conversation.id}
              to={`/chat/${encodeURIComponent(conversation.id)}`}
              onClick={(e) => {
                cancelConvLongPress();
                // Se o long-press já abriu o menu, ignora o clique sintético
                if (convLongPressFired.current) { convLongPressFired.current = false; e.preventDefault(); }
              }}
              onTouchStart={() => startConvLongPress(conversation)}
              onTouchEnd={cancelConvLongPress}
              onTouchMove={cancelConvLongPress}
              onMouseDown={() => startConvLongPress(conversation)}
              onMouseUp={cancelConvLongPress}
              onMouseLeave={cancelConvLongPress}
              className={cn(
                "w-full border-b p-3 flex items-center gap-3 hover:bg-secondary/50 transition-colors sm:p-4",
                selectedChat === conversation.id && "bg-secondary",
                conversation.isHighlighted && highlightMeta.className
              )}
              style={conversation.isHighlighted ? { borderLeft: `3px solid ${highlightMeta.borderColor}` } : undefined}
            >
              {(() => {
                const st = storiesDosContatos.get(String(conversation.user.id));
                if (!st) return (
                  <div className="relative">
                    <UserAvatar user={conversation.user} className="h-11 w-11 sm:h-10 sm:w-10" />
                  </div>
                );
                return (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Ver o story de ${conversation.user.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      if (premiumAccess) navigate(`/stories?open=${encodeURIComponent(st.storyId)}&from=chat`);
                      else setPaywallStories(true);
                    }}
                    onTouchStart={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    className={cn(
                      'relative shrink-0 rounded-full p-[2px]',
                      st.novo ? 'bg-gradient-to-tr from-primary via-fuchsia-500 to-violet-600' : 'bg-muted-foreground/30'
                    )}
                  >
                    <span className="block rounded-full bg-background p-[2px]">
                      <UserAvatar user={conversation.user} className="h-10 w-10 sm:h-9 sm:w-9" />
                    </span>
                  </span>
                );
              })()}
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {conversation.isHighlighted ? (
                      <Pin className="h-3.5 w-3.5 shrink-0 text-primary" />
                    ) : null}
                    <span className="truncate pr-2 text-[0.98rem] font-medium sm:text-base">
                      {conversation.user.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {conversation.lastMessageAt ? (
                      <span className={cn(
                        'text-[11px] leading-none',
                        conversation.unreadCount && conversation.unreadCount > 0 ? 'font-semibold text-brand-pink' : 'text-muted-foreground'
                      )}>
                        {formatConvTime(conversation.lastMessageAt)}
                      </span>
                    ) : null}
                    {conversation.unreadCount && conversation.unreadCount > 0 ? (
                      <Badge variant="destructive" className="flex h-5 min-w-[1.2rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold">
                        {conversation.unreadCount}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                {getIdentityLine(conversation.user) ? (
                  <p className="text-xs truncate text-muted-foreground">{getIdentityLine(conversation.user)}</p>
                ) : null}
                {conversation.isHighlighted && conversation.highlightNote ? (
                  <p className="text-xs truncate text-brand-pink font-medium">
                    {conversation.highlightNote}
                  </p>
                ) : null}
                <div className={cn(
                  "flex items-center gap-1.5 text-[13px] sm:text-sm",
                  conversation.unreadCount && conversation.unreadCount > 0 ? "text-foreground font-medium" : "text-muted-foreground"
                )}>
                  {(() => {
                    const lm = conversation.lastMessage;
                    const isMine = lm?.senderId === user?.id;
                    const prefix = isMine ? 'Você: ' : '';
                    const mime = String(lm?.mediaMime || '');
                    const isImg = !!lm && !lm.locked && !!lm.mediaUrl && mime.startsWith('image/');
                    const isVid = !!lm && !lm.locked && lm.hasMedia && mime.startsWith('video/');
                    let text: string;
                    if (!lm) text = 'Toque para abrir';
                    else if (lm.locked) text = '🔒 Nova mensagem — assine para ler';
                    else if (isImg) text = `${prefix}${lm.content || 'Foto'}`;
                    else if (isVid) text = `${prefix}🎥 ${lm.content || 'Vídeo'}`;
                    else if (lm.hasMedia) text = `${prefix}📷 Mídia`;
                    else text = `${prefix}${lm.content || 'Nova mensagem'}`;
                    return (
                      <>
                        {isImg ? (
                          <img src={resolveServerUrl(lm!.mediaUrl!)} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />
                        ) : null}
                        <span className="truncate">{text.trim()}</span>
                      </>
                    );
                  })()}
                </div>
              </div>
              </Link>
            );
          })}
          {!isLoadingConversations && !USE_MOCKS && hasMoreConversations && (
            <div ref={conversationsSentinelRef} className="flex items-center justify-center py-4">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
            </div>
          )}
          {!isLoadingConversations && !hasMoreConversations && conversasAntigas > 0 && (
            <div className="flex justify-center py-4">
              <Button variant="outline" size="sm" onClick={() => { todasConversasRef.current = true; void loadConversations(); }}>
                Carregar {conversasAntigas} {conversasAntigas === 1 ? 'conversa mais antiga' : 'conversas mais antigas'}
              </Button>
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Chat Area */}
      {selectedChat ? (
        <div className="flex w-full min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden bg-background">
          {/* Chat Header */}
          <div className="z-20 flex w-full min-w-0 max-w-full shrink-0 items-center justify-between border-b bg-background/95 px-2.5 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:static md:glass md:p-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full bg-primary/10 text-primary hover:bg-primary/20 md:hidden"
                aria-label="Voltar para a lista de conversas"
                onClick={() => {
                  // Dismiss the keyboard BEFORE clearing selectedChat so iOS
                  // doesn't trigger a simultaneous keyboard-close + layout-change
                  // that can swallow the state update and appear to "do nothing".
                  if (document.activeElement instanceof HTMLElement) {
                    document.activeElement.blur();
                  }
                  // Mesmo caminho do gesto de deslizar da borda no iOS. Mas no
                  // PWA do iPhone a conversa aberta por notificação/link não tem
                  // página anterior e o "voltar" não fazia nada (28/10/2026):
                  // sem histórico do app, vai direto para a lista.
                  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
                  if (idx > 0) navigate(-1);
                  else navigate('/chat', { replace: true });
                }}
              >
                <ArrowLeft className="h-6 w-6" strokeWidth={2.5} />
              </Button>
              <div className="shrink-0">
                <UserAvatar user={activeConversation?.user} className="h-9 w-9 sm:h-10 sm:w-10" />
              </div>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    className="truncate text-left text-[15px] font-semibold leading-5 hover:underline"
                    onClick={() => goToUserProfile(activeConversation?.user.id)}
                  >
                    {activeConversation?.user.name || 'Conversa'}
                  </button>
                  {!isConnected && (
                    <WifiOff
                      className="w-3 h-3 text-destructive animate-pulse"
                      aria-label="Desconectado"
                    />
                  )}
                </div>
                <span className="block truncate text-[11px] leading-4 text-muted-foreground">
                  {getIdentityLine(activeConversation?.user) || 'Chat'}
                </span>
                {otherTyping ? (
                  <span className="block truncate text-[11px] leading-4 font-medium text-brand-pink">
                    digitando…
                  </span>
                ) : formatLastSeen(activeConversation?.user.lastSeenAt, activeConversation?.user.isOnline) ? (
                  <span className={cn(
                    "block truncate text-[11px] leading-4 font-medium",
                    activeConversation?.user.isOnline ? "text-success" : "text-muted-foreground"
                  )}>
                    {formatLastSeen(activeConversation?.user.lastSeenAt, activeConversation?.user.isOnline)}
                  </span>
                ) : formatDistanceLabel(activeConversation?.user.distanceKm, (activeConversation?.user as any)?.city) ? (
                  <span className="block truncate text-[11px] leading-4 font-medium text-brand-pink">
                    {formatDistanceLabel(activeConversation?.user.distanceKm, (activeConversation?.user as any)?.city)}
                  </span>
                ) : null}
                {activeConversation?.isHighlighted && activeConversation.highlightNote ? (
                  <span className="block truncate text-[11px] leading-4 font-medium text-brand-pink">
                    {activeConversation.highlightNote}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center md:gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 rounded-full md:h-9 md:w-9"
                disabled={isTogglingLike}
                onClick={() => void handleToggleFavoriteLike()}
                aria-label={activeProfileLiked ? 'Perfil curtido' : 'Favoritar e curtir perfil'}
                title={activeProfileLiked ? 'Perfil curtido' : 'Favoritar e curtir perfil'}
              >
                <Star
                  className={cn(
                    'h-5 w-5 transition-colors',
                    activeProfileLiked ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'
                  )}
                />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 rounded-full md:h-9 md:w-9"
                onClick={() => void pedirProva()}
                disabled={pedindoProva}
                aria-label="Pedir foto agora"
                title="Pedir foto agora: saiba que a pessoa é real"
              >
                <ScanFace className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                // Ainda não funciona: no celular só tirava espaço do nome.
                className="hidden h-9 w-9 rounded-full md:inline-flex"
                onClick={() => toast({ title: 'Em breve', description: 'Chamadas de voz estão chegando em breve.' })}
                aria-label="Chamada de voz"
              >
                <Phone className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="hidden h-9 w-9 rounded-full sm:inline-flex"
                onClick={() => toast({ title: 'Em breve', description: 'Chamadas de vídeo estão chegando em breve.' })}
                aria-label="Chamada de vídeo"
              >
                <Video className="h-5 w-5" />
              </Button>
              {/* modal={false}: o scroll-lock do Radix (react-remove-scroll) trava o
                  pointer-events do body dentro do container position:fixed do chat
                  mobile, deixando o menu "sem ação". Mesmo motivo pelo qual os outros
                  overlays desta tela foram reescritos sem Radix Dialog. */}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full md:h-9 md:w-9" aria-label="Mais opções da conversa">
                    <MoreVertical className="h-5 w-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" collisionPadding={8} className="z-[70]">
                  {/* No computador as ações ficam sempre à vista; aqui não enche a barra. */}
                  {mostrarMarcar && !isMobileViewport && (
                    <DropdownMenuItem onClick={() => setPainelEncontro({ sugerindo: null })}>
                      <CalendarHeart className="w-4 h-4 mr-2 text-pink-500" />
                      Marcar encontro
                    </DropdownMenuItem>
                  )}
                  {mostrarEsquentar && !isMobileViewport && (
                    <DropdownMenuItem onClick={() => setPainelEsquentar({ cartaoId: null })}>
                      <Flame className="w-4 h-4 mr-2 text-orange-500" />
                      Esquentar a conversa
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => navigate(getUserProfileHref(activeConversation?.user.id, user?.id, '/chat'))}>
                    <User className="w-4 h-4 mr-2" />
                    Ver Perfil
                  </DropdownMenuItem>
                  {isMobileViewport && (
                    <DropdownMenuItem onClick={() => { setMessageSearch(''); setShowMessageSearch((v) => !v); }}>
                      <Search className="w-4 h-4 mr-2" />
                      {showMessageSearch ? 'Fechar busca' : 'Buscar na conversa'}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={openHighlightDialog}>
                    <Pin className="w-4 h-4 mr-2" />
                    {activeConversation?.isHighlighted ? 'Editar destaque' : 'Destacar conversa'}
                  </DropdownMenuItem>
                  {activeConversation?.isHighlighted ? (
                    <DropdownMenuItem onClick={() => void handleRemoveConversationHighlight()}>
                      <X className="w-4 h-4 mr-2" />
                      Remover destaque
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onClick={() => void handleMarkConversationUnread()}>
                    <Mail className="w-4 h-4 mr-2" />
                    Marcar como não lida
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setConfirmBlockConv(true)}>
                    <Ban className="w-4 h-4 mr-2" />
                    Bloquear perfil
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setConfirmDeleteConv(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Apagar Conversa
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Search bar — always visible on desktop, toggle-controlled on mobile */}
          {(!isMobileViewport || showMessageSearch) && (
            <div className="shrink-0 border-b bg-background px-2.5 py-2 md:px-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar nesta conversa..."
                  value={messageSearch}
                  onChange={(e) => setMessageSearch(e.target.value)}
                  className="h-9 pl-9 pr-9"
                  autoFocus={isMobileViewport && showMessageSearch}
                />
                {isMobileViewport && (
                  <button
                    type="button"
                    onClick={() => { setMessageSearch(''); setShowMessageSearch(false); }}
                    aria-label="Fechar busca na conversa"
                    className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Messages – native scrollable div; ref used for scroll-to-bottom */}
          {/* flex-col + the leading flex-1 spacer keeps messages pinned to the   */}
          {/* bottom when content is shorter than the container (e.g. after the   */}
          {/* iOS keyboard closes and the container height suddenly grows).        */}
          <div
            ref={messagesContainerRef}
            onScroll={aoRolarMensagens}
            className={cn(
              "flex-1 min-h-0 w-full min-w-0 max-w-full overflow-y-auto overscroll-y-contain overflow-x-hidden flex flex-col [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
              // Conversa vazia (sem mensagem nenhuma ainda): centraliza
              // verticalmente em vez de empurrar para o fim — sem isso o
              // spacer abaixo (feito para colar mensagens no rodapé) deixava
              // ~280px de vão em branco entre o cabeçalho e "Comece a conversa".
              conversaVazia && "justify-center"
            )}
            style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
          >
            {/* Spacer: pushes messages to the bottom when content < container height.
                Fica de fora quando a conversa está vazia — ele brigaria com o
                justify-center acima, sempre vencendo por ter flex-1 próprio. */}
            {!conversaVazia && <div className="hidden md:block md:flex-1 md:shrink-0" />}
            <div className="flex flex-col gap-2.5 px-2.5 py-3 md:gap-4 md:p-4">
              {isLoadingMessages && <div className="text-sm text-muted-foreground">Carregando...</div>}
              {!isLoadingMessages && messageSearch.trim() && messages.length > 0 && filteredMessages.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma mensagem encontrada.</p>
              )}
              {conversaVazia && activeConversation && (
                <div className="flex flex-col items-center gap-3 py-6 px-2">
                  {/* Ficha de quem está do outro lado: dá contexto antes da
                      primeira mensagem, em vez de abrir numa tela vazia. */}
                  <div className="flex w-full max-w-sm flex-col items-center gap-2 rounded-2xl border bg-secondary/20 px-4 py-5 text-center">
                    <UserAvatar user={activeConversation.user} className="h-20 w-20" />
                    <div className="flex items-center gap-1.5">
                      <p className="text-base font-semibold"><NomePerfil id={activeConversation.user.id} nome={activeConversation.user.name} /></p>
                      {emptyStateProfile?.isPremium ? (
                        <Crown role="img" aria-label="Assinante" className="h-4 w-4 shrink-0 text-gold" />
                      ) : null}
                    </div>

                    {(() => {
                      const partes: string[] = [];
                      const genero = String(emptyStateProfile?.gender ?? activeConversation.user.gender ?? '').trim();
                      const cidade = String(emptyStateProfile?.city ?? activeConversation.user.city ?? '').trim();
                      const uf = String(emptyStateProfile?.state ?? activeConversation.user.state ?? '').trim();
                      if (genero) partes.push(genero);
                      const local = [cidade, uf].filter(Boolean).join('/');
                      if (local) partes.push(local);
                      const desde = emptyStateProfile?.createdAt ? new Date(String(emptyStateProfile.createdAt)) : null;
                      if (desde && !Number.isNaN(desde.getTime())) {
                        partes.push(`Desde ${format(desde, "MMMM'/'yyyy", { locale: ptBR })}`);
                      }
                      return partes.length > 0 ? (
                        <p className="text-sm text-muted-foreground">{partes.join(' · ')}</p>
                      ) : null;
                    })()}

                    {emptyStateProfile?.badges?.includes('quick_reply') ? (
                      <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-500">
                        Responde rápido
                      </span>
                    ) : null}

                    {emptyStateProfile ? (
                      <p className="text-sm text-muted-foreground">
                        {formatStatCount(Number(emptyStateProfile.followersCount || 0))} seguidores
                        {' · '}
                        {formatStatCount(Number(emptyStateProfile.profileVisitsCount || 0))} visualizações
                      </p>
                    ) : null}

                    <div className="mt-1 flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={isTogglingFollow || isFollowingFromChat}
                        onClick={async () => {
                          // Seguir/curtir perfil é grátis. O 403 continua tratado
                          // abaixo por segurança, caso a regra do servidor mude.
                          const alvo = String(activeConversation.user.id);
                          setIsTogglingFollow(true);
                          try {
                            await matchService.like(alvo);
                            setIsFollowingFromChat(true);
                          } catch (err) {
                            const status = (err as { response?: { status?: number } })?.response?.status;
                            if (status === 403) redirectToPlans();
                            else toast({ title: 'Não foi possível curtir', description: 'Tente novamente.', variant: 'destructive' });
                          } finally {
                            setIsTogglingFollow(false);
                          }
                        }}
                      >
                        <Heart className={cn('h-4 w-4', isFollowingFromChat && 'fill-current text-brand-pink')} />
                        {isFollowingFromChat ? 'Seguindo' : 'Seguir'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(getUserProfileHref(activeConversation.user.id, user?.id, '/chat'))}
                      >
                        Ver perfil
                      </Button>
                    </div>
                  </div>

                  <div className="text-center">
                    <p className="text-sm font-medium text-foreground">Comece a conversa</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Toque em uma sugestão ou escreva sua mensagem
                    </p>
                    <p className="mt-1.5 inline-block rounded-full bg-brand-pink/10 px-3 py-1 text-xs font-medium text-brand-pink">
                      Mensagem curta ou foto recebe até 2x mais resposta
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 w-full max-w-sm">
                    {sugestoesDaConversa.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setMessage(suggestion)}
                        className="text-left rounded-xl border border-border bg-secondary/40 px-3 py-2.5 text-sm text-foreground hover:bg-secondary/80 transition-colors"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!isLoadingMessages && (USE_MOCKS ? [] : filteredMessages).map((msg, i, lista) => {
                const dia = diaDaConversa(msg.createdAt);
                const mudouODia = !!dia && dia !== (i > 0 ? diaDaConversa(lista[i - 1].createdAt) : '');
                const isMine = msg.senderId === user?.id;
                const isDeleted = msg.isDeletedForMe || msg.isDeletedForAll;
                const isMutualMatchMessage = isMutualMatchSystemMessage(msg);
                const podeResponder = !isDeleted && !msg.isSending && !isMutualMatchMessage && podeConversar;
                return (
                  <Fragment key={msg.id}>
                  {mudouODia && (
                    <div className="flex justify-center py-1">
                      <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-medium text-muted-foreground">{dia}</span>
                    </div>
                  )}
                  <div
                    onTouchStart={podeResponder ? iniciarArraste : undefined}
                    onTouchMove={podeResponder ? moverArraste : undefined}
                    onTouchEnd={podeResponder ? (e) => soltarArraste(e, msg.id) : undefined}
                    onTouchCancel={podeResponder ? (e) => soltarArraste(e, null) : undefined}
                    className={cn(
                      'flex w-full min-w-0 touch-pan-y items-end gap-2',
                      isMutualMatchMessage ? 'justify-center' : isMine ? 'justify-end' : 'justify-start',
                    )}
                  >
                    {/* Small avatar beside received messages — hidden on very small screens to maximise message width */}
                    {!isMine && !isMutualMatchMessage && (
                      <div className="hidden min-[380px]:block shrink-0 mb-0.5">
                        <UserAvatar user={activeConversation?.user} className="h-7 w-7" />
                      </div>
                    )}
                    <div
                      className={cn(
                        'group relative min-w-0',
                        isMutualMatchMessage
                          ? 'max-w-[92%] rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-center shadow-sm sm:max-w-[80%] md:max-w-[70%]'
                          : cn(
                              'max-w-[88%] rounded-2xl px-3 py-2.5 min-[380px]:max-w-[84%] sm:max-w-[76%] md:max-w-[65%] md:px-4 md:py-2',
                              isMine
                                ? 'bg-gradient-primary text-primary-foreground rounded-br-sm'
                                : 'bg-secondary rounded-bl-sm'
                            )
                      )}
                      style={{
                        // Prevents iOS native callout (Save Image / Copy Text) from
                        // appearing on long-press — our custom context menu handles this
                        WebkitTouchCallout: 'none',
                        userSelect: 'none',
                      } as React.CSSProperties}
                      onContextMenu={(e) => { e.preventDefault(); if (!isDeleted && !msg.isSending && !isMutualMatchMessage) openContextMenu(e, msg.id); }}
                      onTouchStart={(e) => { if (!isDeleted && !msg.isSending && !isMutualMatchMessage) startLongPress(e, msg.id); }}
                      onTouchEnd={cancelLongPress}
                      onTouchMove={cancelLongPress}
                    >
                      {isDeleted ? (
                        <p className="italic text-[13px] opacity-60">
                          {msg.isDeletedForAll ? 'Mensagem apagada' : 'Você apagou esta mensagem'}
                        </p>
                      ) : msg.isLocked ? (
                        <button
                          type="button"
                          className="flex items-center gap-2 text-left"
                          onClick={redirectToPlans}
                        >
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>
                            <span className="block text-sm font-medium">
                              {saudacaoDoLeitor(user?.name)}{activeConversation?.user?.name || 'Alguém'} te escreveu. Assine o Premium por {PRECO_MENSAL}/mês para ler
                            </span>
                            <span className="block text-xs opacity-80">{LINHA_ASSINATURA}</span>
                            <span className="mt-1 block text-xs font-medium text-emerald-600">{LINHA_GRATIS}</span>
                          </span>
                        </button>
                      ) : (!premiumAccess && !leEResponde && !isMine && !isMutualMatchMessage) ? (
                        /* Premium gate — blur incoming messages for non-subscribers */
                        <button
                          type="button"
                          className="flex w-full items-center gap-2.5 text-left"
                          onClick={redirectToPlans}
                        >
                          <Lock className="w-4 h-4 shrink-0 text-muted-foreground/80" />
                          <div className="min-w-0 flex-1">
                            {/* Blurred placeholder lines simulating hidden text */}
                            <div className="space-y-1.5 select-none pointer-events-none">
                              <div className="h-3.5 w-36 max-w-full rounded bg-muted-foreground/25 blur-[3px]" />
                              {(msg.content?.length ?? 0) > 40 && (
                                <div className="h-3.5 w-24 rounded bg-muted-foreground/20 blur-[3px]" />
                              )}
                            </div>
                            <p className="mt-1.5 text-sm font-semibold text-brand-pink">
                              {saudacaoDoLeitor(user?.name)}
                              {activeConversation?.user?.name
                                ? `${activeConversation.user.name} te escreveu. Assine o Premium por ${PRECO_MENSAL}/mês para ler`
                                : `Assine o Premium por ${PRECO_MENSAL}/mês para ler`}
                            </p>
                            <p className="text-xs text-muted-foreground">{LINHA_ASSINATURA}</p>
                            <p className="mt-1 text-xs font-medium text-emerald-600">{LINHA_GRATIS}</p>
                          </div>
                        </button>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {msg.viaRadar && !isMine && (
                            <div className="rounded-lg border border-primary/30 bg-primary/10 p-2">
                              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-pink">
                                <Radio className="h-3.5 w-3.5" /> Contato via Radar de Disponibilidade
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                                Quer ativar o seu radar também para encontrar pessoas próximas?
                              </p>
                              <button
                                type="button"
                                onClick={() => navigate('/radar')}
                                className="mt-1.5 w-full rounded-md bg-gradient-primary px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                              >
                                Ativar meu radar
                              </button>
                            </div>
                          )}
                          {isMutualMatchMessage && (
                            <div className="flex items-center justify-center gap-2 text-brand-pink">
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary/12">
                                <HeartHandshake className="h-4 w-4" />
                              </span>
                              <span className="text-xs font-bold uppercase tracking-[0.18em]">
                                Novo match confirmado
                              </span>
                            </div>
                          )}
                          {msg.mediaId && (
                            <div className="relative rounded-lg overflow-hidden max-w-full">
                              {msg.isViewOnce ? (
                                msg.isViewed ? (
                                  <div className="bg-black/10 backdrop-blur-sm p-4 flex items-center gap-3 border border-white/10 rounded-lg opacity-60">
                                    <EyeOff className="w-5 h-5 text-muted-foreground" />
                                    <span className="text-xs font-medium italic">Mensagem visualizada</span>
                                  </div>
                                ) : (
                                  <div
                                    className="bg-black/20 backdrop-blur-md p-8 flex flex-col items-center justify-center gap-2 border border-white/20 rounded-lg cursor-pointer hover:bg-black/30 transition-colors"
                                    onClick={async () => {
                                      if (!msg.mediaUrl || msg.isViewed || msg.id.startsWith('temp-')) return;
                                      const finalUrl = msg.mediaUrl.startsWith('blob:') ? msg.mediaUrl : resolveServerUrl(msg.mediaUrl);
                                      setViewingPhoto(finalUrl);
                                      try {
                                        await chatService.markMessageAsViewed(msg.id);
                                        setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, isViewed: true } : m));
                                      } catch (err) {
                                        console.error('Failed to mark as viewed:', err);
                                      }
                                    }}
                                  >
                                    <Zap className="w-8 h-8 text-yellow-400" />
                                    <span className="text-xs font-medium">Foto de visualização única</span>
                                    <button type="button" className="mt-2 h-8 px-3 text-sm rounded-md bg-secondary flex items-center gap-1">
                                      <Eye className="w-4 h-4 mr-1" /> Visualizar
                                    </button>
                                  </div>
                                )
                              ) : (
                                msg.mediaMimeType?.startsWith('video/') ? (
                                  <VideoWithPreview
                                    src={msg.mediaUrl?.startsWith('blob:') ? msg.mediaUrl : (msg.mediaUrl ? resolveServerUrl(msg.mediaUrl) : '')}
                                    controls
                                    className="max-h-60 max-w-full w-auto rounded-lg"
                                  />
                                ) : (
                                  <img
                                    src={msg.mediaUrl?.startsWith('blob:') ? msg.mediaUrl : (msg.mediaUrl ? resolveServerUrl(msg.mediaUrl) : '')}
                                    alt="Mídia"
                                    className="max-h-72 max-w-full w-auto object-contain rounded-lg"
                                    draggable={false}
                                    onContextMenu={(e) => e.preventDefault()}
                                    style={{ WebkitTouchCallout: 'none' } as React.CSSProperties}
                                    onClick={() => {
                                      if (!msg.mediaUrl) return;
                                      const finalUrl = msg.mediaUrl.startsWith('blob:') ? msg.mediaUrl : resolveServerUrl(msg.mediaUrl);
                                      setViewingPhoto(finalUrl);
                                    }}
                                  />
                                )
                              )}
                            </div>
                          )}
                          {msg.replyStory && (
                            <div className={cn(
                              'mb-1 flex items-center gap-2 rounded-lg border p-1.5',
                              isMine ? 'border-primary-foreground/25 bg-black/15' : 'border-foreground/15 bg-foreground/5'
                            )}>
                              {msg.replyStory.mediaUrl ? (
                                msg.replyStory.mimeType?.startsWith('video/') ? (
                                  <video
                                    src={resolveServerUrl(msg.replyStory.mediaUrl)}
                                    className="h-12 w-9 shrink-0 rounded object-cover"
                                    muted
                                    playsInline
                                  />
                                ) : (
                                  <img
                                    src={resolveServerUrl(msg.replyStory.mediaUrl)}
                                    alt="Story"
                                    className="h-12 w-9 shrink-0 rounded object-cover"
                                  />
                                )
                              ) : msg.replyStory.text ? (
                                <div
                                  className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded px-0.5 text-center"
                                  style={{ background: backgroundCss(msg.replyStory.background) }}
                                >
                                  <span className="text-[7px] font-semibold leading-tight text-white line-clamp-3 break-words">
                                    {msg.replyStory.text}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded bg-foreground/10 text-[9px] opacity-60">
                                  Story
                                </div>
                              )}
                              <span className="text-[11px] opacity-70">
                                {isMine ? 'Você respondeu ao story' : 'Respondeu ao seu story'}
                              </span>
                            </div>
                          )}
                          {msg.replyTo && !['resultado', 'recusou'].includes(msg.esquentar?.tipo ?? '') && (
                            <div className={cn(
                              'mb-1 rounded-lg border-l-2 px-2 py-1',
                              isMine ? 'border-primary-foreground/50 bg-black/15' : 'border-primary bg-foreground/5'
                            )}>
                              <p className={cn('text-[11px] font-semibold', isMine ? 'text-primary-foreground/90' : 'text-brand-pink')}>
                                {msg.replyTo.senderId === user?.id ? 'Você' : (activeConversation?.user?.name || 'Mensagem')}
                              </p>
                              <p className="truncate text-[12px] opacity-75">
                                {msg.replyTo.content
                                  ? msg.replyTo.content
                                  : msg.replyTo.hasMedia ? '📷 Mídia' : 'Mensagem'}
                              </p>
                            </div>
                          )}
                          {msg.provaReal === 'foto' && (
                            <p className="text-[11px] font-medium opacity-80">Tirada agora pela câmera do NoSigilo</p>
                          )}
                          {msg.provaReal === 'pedido' ? (() => {
                            const resposta = messages.find((m) => m.replyTo?.id === msg.id && (m.provaReal === 'foto' || m.provaReal === 'recusou'));
                            const quem = activeConversation?.user?.name || 'A pessoa';
                            return (
                              /* Discreto (30/11): cartão pequeno, "opcional", sem notificação. */
                              <div className="flex flex-col gap-1.5">
                                <p className="text-[14px] font-medium leading-5">
                                  <ScanFace className="-mt-0.5 mr-1.5 inline h-4 w-4 opacity-80" />
                                  {isMine ? 'Você pediu uma foto agora' : `${quem} pediu uma foto agora`}
                                  <span className="ml-1 text-[11px] font-normal opacity-70">· opcional</span>
                                </p>
                                {resposta ? (
                                  <p className="text-[12px] opacity-80">
                                    {resposta.provaReal === 'foto' ? 'Foto enviada' : 'Preferiu não enviar agora'}
                                  </p>
                                ) : isMine ? (
                                  <p className="text-[12px] opacity-80">Só pela câmera do app, visualização única.</p>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button type="button" onClick={() => setProvaRespondendo(msg.id)}
                                      className="rounded-full bg-foreground/10 px-3 py-1 text-[12px] font-semibold hover:bg-foreground/15">
                                      Tirar foto
                                    </button>
                                    <button type="button" disabled={recusandoProva === msg.id} onClick={() => void recusarProva(msg.id)}
                                      className="rounded-full px-3 py-1 text-[12px] opacity-75 hover:bg-foreground/5 hover:opacity-100 disabled:opacity-50">
                                      Agora não
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })() : msg.provaReal === 'recusou' ? (
                            <p className="text-[14px] italic opacity-80">{isMine ? 'Você preferiu não enviar agora' : 'Preferiu não enviar a foto agora'}</p>
                          ) : msg.encontro?.tipo === 'combinou' ? (
                            <CartaoCombinou dados={msg.encontro} texto={msg.content || ''} minha={isMine} podeMarcar={mostrarMarcar || !podeConversar}
                              hoje={encontrosDaqui?.hoje} ocupado={enviandoEncontro}
                              onSugerido={(c) => podeConversar ? void agirNoEncontro({ acao: 'propor', ...c }) : redirectToPlans()}
                              onMarcar={() => podeConversar ? setPainelEncontro({ sugerindo: null }) : redirectToPlans()} />
                          ) : msg.encontro ? (() => {
                            const e = encontrosDaqui?.encontros.find((x) => x.mensagemId === msg.id) ?? null;
                            return (
                              <CartaoEncontro encontro={e} texto={msg.content || ''} minha={isMine} nome={activeConversation?.user?.name || 'a pessoa'} ocupado={enviandoEncontro}
                                onAgir={(acao, sim) => { if (!e) return; if (!podeConversar && acao !== 'aconteceu') { redirectToPlans(); return; } void agirNoEncontro({ acao, encontroId: e.id, sim }); }}
                                onDepor={() => setDeporSobre(e)}
                                onSugerir={() => e && (podeConversar ? setPainelEncontro({ sugerindo: e.id }) : redirectToPlans())} />
                            );
                          })() : msg.esquentar ? (
                            <CartaoEsquentar
                              dados={msg.esquentar} texto={msg.content || ''} minha={isMine} eu={String(user?.id || '')}
                              nome={activeConversation?.user?.name || 'A pessoa'} ocupado={enviandoEsquentar}
                              respondida={messages.some((m) => m.replyTo?.id === msg.id && m.senderId === user?.id)}
                              onResponder={() => podeConversar ? handleReplyToMessage(msg.id) : redirectToPlans()}
                              onMarcar={() => podeConversar ? setPainelEsquentar({ cartaoId: msg.id }) : redirectToPlans()}
                              onRecusar={() => void mandarEsquentar({ acao: 'recusar', cartaoId: msg.id })}
                            />
                          ) : msg.presente ? (() => {
                            const p = PRESENTES_CHAT.find((x) => x.id === msg.presente);
                            if (!p) return null;
                            return (
                              <div className="flex flex-col items-center gap-1 px-3 py-2 text-center">
                                <span className="animate-presente text-6xl leading-none drop-shadow">{p.emoji}</span>
                                <span className="text-sm font-bold">{p.nome}</span>
                                <span className="text-[11px] opacity-80">presente · {isMine ? `você enviou ${p.tokens} tokens` : `+${p.tokens} tokens para você`}</span>
                              </div>
                            );
                          })() : msg.content && (
                            <p
                              className={cn(
                                'whitespace-pre-wrap break-words text-[16px] leading-6 md:text-base',
                                isMutualMatchMessage && 'text-sm font-semibold leading-5 text-brand-pink md:text-sm',
                              )}
                            >
                              {/* Link de outro site só clica em conversa aceita: pedido de desconhecido é onde vem spam. */}
                              {textoComAtalhos(msg.content, navigate, { externos: !activeConversation?.pedido })}
                            </p>
                          )}
                        </div>
                      )}
                      <div className={cn(
                        'flex items-center gap-1 mt-1',
                        isMutualMatchMessage
                          ? 'justify-center text-muted-foreground'
                          : isMine
                            ? 'justify-end text-primary-foreground/70'
                            : 'justify-end text-muted-foreground'
                      )}>
                        <span className="text-[11px]">{formatTime(msg.createdAt)}</span>
                        {isMine && !isMutualMatchMessage && (
                          <span className="flex items-center">
                            {msg.isSending ? (
                              <div className="w-3 h-3 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                            ) : msg.isRead ? (
                              <CheckCheck className="w-3 h-3 text-blue-400" />
                            ) : msg.isDelivered ? (
                              <CheckCheck className="w-3 h-3" />
                            ) : (
                              <Check className="w-3 h-3" />
                            )}
                          </span>
                        )}
                      </div>
                      {/* Reação safada na bolha — estilo Instagram */}
                      {!isDeleted && msg.reaction && REACTION_EMOJI[msg.reaction] && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); if (!isMutualMatchMessage) openContextMenu(e, msg.id); }}
                          className={cn(
                            'absolute -bottom-3 flex h-7 items-center justify-center rounded-full border border-border bg-background px-1.5 text-sm shadow-md',
                            isMine ? 'left-1' : 'right-1'
                          )}
                          aria-label="Reação"
                        >
                          {REACTION_EMOJI[msg.reaction]}
                        </button>
                      )}
                    </div>
                  </div>
                  </Fragment>
                );
              })}
              {/* "Digitando…" no fim da conversa, como no WhatsApp (o aviso do
                  cabeçalho passava despercebido). */}
              {otherTyping && activeConversation && (
                <div className="flex items-end gap-2 px-1" aria-live="polite" aria-label={`${activeConversation.user.name} está digitando`}>
                  <UserAvatar user={activeConversation.user} className="h-7 w-7" largura={120} />
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-muted px-3 py-2.5">
                    {[0, 150, 300].map((atraso) => (
                      <span key={atraso} className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/70" style={{ animationDelay: `${atraso}ms` }} />
                    ))}
                  </div>
                </div>
              )}
            </div>{/* end inner flex-col messages wrapper */}
          </div>
          {(longeDoFim || novasAbaixo > 0) && (
            <div className="relative z-10 h-0">
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={irParaOFim}
                aria-label={novasAbaixo > 0 ? `Ver ${novasAbaixo} ${novasAbaixo === 1 ? 'mensagem nova' : 'mensagens novas'}` : 'Ir para a última mensagem'}
                className="absolute bottom-3 right-3 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border bg-background px-3 text-sm font-semibold text-foreground shadow-lg active:scale-95"
              >
                {novasAbaixo > 0 && <span className="text-brand-pink">{novasAbaixo} {novasAbaixo === 1 ? 'nova' : 'novas'}</span>}
                <ArrowDown className="h-5 w-5" />
              </button>
            </div>
          )}

          {/* Message Input
              NOTE: no "sticky" here – the chat panel is position:fixed and this
              element sits naturally at the bottom of the flex-col container.
              Using sticky inside a fixed overflow:hidden parent causes the bar
              to anchor to the viewport bottom (behind the home indicator) instead
              of the container bottom, which clips the icons on the left. */}
          <div
            className="w-full min-w-0 max-w-full border-t bg-background/96 pt-2 pb-0.5 backdrop-blur supports-[backdrop-filter]:bg-background/82 md:p-4"
            style={{
              paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.625rem, env(safe-area-inset-right))',
              // O container externo (mobileStyle) já aplica
              // env(safe-area-inset-bottom) quando o teclado está fechado, e a
              // altura do teclado quando está aberto. Repetir o env aqui somava
              // o recuo duas vezes (~68px de folga em vez de ~40px), então aqui
              // fica só o respiro do próprio composer.
            }}
          >
            {/* Vai direto para a area de assinatura, em vez de abrir o modal de
                convite antes. A opcao gratuita nao se perde: o card "Convide 3
                amigos" fica na propria pagina de planos. */}
            {!podeConversar && (
              <button
                type="button"
                onClick={() => navigate('/subscriptions')}
                aria-label={naoPrecisaPagar(user) ? 'Para você, é grátis. Toque para verificar seu perfil.' : `Assinatura Premium de ${PRECO_MENSAL} por mês. Toque para assinar.`}
                className="mb-2 flex w-full items-center justify-between rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-left transition-colors hover:bg-destructive/10 active:scale-[0.99]"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="font-medium text-destructive">{naoPrecisaPagar(user) ? 'Para você, é grátis' : `Premium por só ${PRECO_MENSAL}/mês`}</p>
                  <p className="text-sm text-muted-foreground">{naoPrecisaPagar(user) ? 'Verifique seu perfil com uma foto e converse com todo mundo.' : `Assinatura mensal: leia e responda todas as conversas. Cerca de ${PRECO_POR_DIA}.`}</p>
                </div>
                {/* Rotulo e seta explicitos: no celular nao ha hover, e sem eles a
                    caixa lia como aviso morto — a pessoa nem tentava tocar. O
                    cadeado sozinho parece decoracao, nao acao. */}
                <span className="ml-3 flex shrink-0 items-center gap-1 rounded-full bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground">
                  {naoPrecisaPagar(user) ? 'Verificar' : 'Assinar'}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}
            {/* Pedido de contato recebido: é só responder que vira conversa
                normal (o backend aceita na primeira resposta). Antes a tela
                perguntava "Aceita?" com dois botões e parecia obrigatório. */}
            {activeConversation?.pedido && (
              <div className="mb-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="text-sm font-semibold">Começar conversa com {activeConversation.user.name}?</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {podeConversar
                    ? `É só responder: a conversa vai para suas Conversas e ${activeConversation.user.name} passa a ver quando você está online.`
                    : `${naoPrecisaPagar(user) ? 'Verifique seu perfil' : 'Assine'} para ler e responder. Se não quiser conversar, é só recusar.`}
                </p>
                <Button
                  variant="outline"
                  className="mt-2 h-10 w-full text-destructive"
                  disabled={acaoPedido}
                  onClick={async () => {
                    setAcaoPedido(true);
                    try {
                      await chatService.excluirPedido(activeConversation.id);
                      setConversations((prev) => prev.filter((c) => c.id !== activeConversation.id));
                      setSelectedChat(null);
                      toast({ title: 'Pedido recusado e excluído' });
                    } catch {
                      toast({ title: 'Não foi possível excluir agora', variant: 'destructive' });
                    } finally {
                      setAcaoPedido(false);
                    }
                  }}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" /> Recusar e excluir
                </Button>
              </div>
            )}

            {/* Pedido que EU mandei: aguardando; pode destacar com tokens. */}
            {activeConversation?.pedidoEnviado && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  {activeConversation.pedidoDestaque
                    ? 'Seu pedido está em destaque no topo dos pedidos.'
                    : `Sua mensagem chegou como pedido de contato. ${activeConversation.user.name} decide se aceita.`}
                </p>
                {!activeConversation.pedidoDestaque && (
                  <Button
                    size="sm"
                    className="h-9 shrink-0 bg-amber-500 text-white hover:bg-amber-600"
                    disabled={acaoPedido}
                    onClick={async () => {
                      setAcaoPedido(true);
                      try {
                        await chatService.destacarPedido(activeConversation.id);
                        setConversations((prev) => prev.map((c) => (c.id === activeConversation.id ? { ...c, pedidoDestaque: true } : c)));
                        toast({ title: 'Pedido destacado!', description: `Ele aparece no topo dos pedidos de ${activeConversation.user.name}.` });
                      } catch (e: any) {
                        const semSaldo = e?.response?.data?.error === 'saldo_insuficiente';
                        toast({
                          title: semSaldo ? 'Faltam tokens para destacar' : 'Não foi possível destacar',
                          description: e?.response?.data?.message || 'Tente de novo.',
                          variant: semSaldo ? undefined : 'destructive',
                          action: semSaldo ? (
                            <ToastAction altText="Comprar tokens" onClick={() => navigate('/tokens?comprar=1')}>Comprar tokens</ToastAction>
                          ) : undefined,
                        });
                      } finally {
                        setAcaoPedido(false);
                      }
                    }}
                  >
                    Destacar ({CUSTO_DESTAQUE_PEDIDO} tokens)
                  </Button>
                )}
              </div>
            )}

            {/* Reply preview — mensagem sendo respondida */}
            {replyingTo && (
              <div className="mb-1.5 flex items-center gap-2 rounded-xl border-l-2 border-primary bg-secondary/50 px-3 py-2">
                <Reply className="h-3.5 w-3.5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-brand-pink">
                    Respondendo a {replyingTo.senderId === user?.id ? 'você' : (activeConversation?.user?.name || 'mensagem')}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {replyingTo.content ? replyingTo.content : (replyingTo.mediaId ? '📷 Mídia' : 'Mensagem')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="shrink-0 rounded p-0.5 text-muted-foreground transition hover:bg-secondary"
                  aria-label="Cancelar resposta"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {mensagemPronta && <p className="mb-1 px-3 text-xs text-muted-foreground">Mensagem pronta: envie assim ou mude o que quiser.</p>}

            {/* View-once active banner */}
            {isViewOnceEnabled && (
              <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3 py-2">
                <Zap className="h-3.5 w-3.5 shrink-0 fill-yellow-400 text-yellow-400" />
                <p className="min-w-0 flex-1 text-xs font-medium text-yellow-700 dark:text-yellow-300">
                  Visualização única ativa — a próxima mídia só poderá ser vista uma vez pelo destinatário.
                </p>
                <button
                  type="button"
                  onClick={() => setIsViewOnceEnabled(false)}
                  className="shrink-0 rounded p-0.5 text-yellow-600 transition hover:bg-yellow-400/20"
                  aria-label="Desativar visualização única"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className={cn(
              "w-full min-w-0 max-w-full rounded-[1.25rem] p-1.5 shadow-sm transition-colors duration-200 md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none",
              isViewOnceEnabled
                ? "border border-yellow-400/70 bg-yellow-400/8"
                : "border border-border/70 bg-background"
            )}>
              <div className="flex w-full min-w-0 max-w-full flex-wrap items-end gap-1 md:flex-nowrap md:gap-2">
                <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*"
                onChange={handleImageUpload}
                />
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full md:hidden"
                  aria-label="Mais opções de mensagem" aria-controls="chat-acoes" aria-expanded={acoesAbertas}
                  onPointerDown={(e) => e.preventDefault()} onClick={() => setAcoesAbertas(v => !v)}>
                  {acoesAbertas ? <X /> : <Plus />}
                </Button>
                <div id="chat-acoes" className={cn(
                  "order-first w-full items-center justify-around rounded-xl bg-muted/40 py-1 md:order-none md:flex md:w-auto md:shrink-0 md:bg-transparent md:py-0",
                  "max-md:[&_button[aria-label]]:h-auto max-md:[&_button[aria-label]]:min-h-11 max-md:[&_button[aria-label]]:w-auto max-md:[&_button[aria-label]]:flex-col max-md:[&_button[aria-label]]:gap-1 max-md:[&_button[aria-label]]:px-1",
                  // Seis itens em celular estreito (com o "Esquentar"): aperta só o texto.
                  mostrarEsquentar && "max-[374px]:[&_button[aria-label]]:px-0 max-[374px]:[&_button_span]:text-[10px] max-[374px]:[&_button_span]:tracking-tight",
                  // Sete itens: duas linhas no celular.
                  mostrarEsquentar && mostrarMarcar && "max-md:grid-cols-4 max-md:justify-items-center max-md:gap-y-1",
                  acoesAbertas ? (mostrarEsquentar && mostrarMarcar ? "max-md:grid" : "flex") : "hidden"
                )}>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => podeConversar ? fileInputRef.current?.click() : redirectToPlans()}
                    disabled={isUploading}
                    className="h-11 w-9 rounded-xl md:h-9 md:w-9"
                    aria-label="Enviar imagem"
                  >
                    {isUploading ? (
                      <div className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                    ) : (
                      <Image className="w-5 h-5" />
                    )}
                  <span className="text-[11px] leading-none md:hidden">Foto</span>
                    </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void pedirProva()}
                    disabled={pedindoProva}
                    className="h-11 w-9 rounded-xl md:hidden"
                    aria-label="Pedir foto agora"
                  >
                    <ScanFace className="w-5 h-5" />
                    <span className="text-[11px] leading-none">É real?</span>
                  </Button>

                  {mostrarEsquentar && (
                    <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl md:hidden" aria-label="Esquentar a conversa"
                      onClick={() => setPainelEsquentar({ cartaoId: null })}>
                      <Flame className="w-5 h-5 text-orange-500" />
                      <span className="text-[11px] leading-none">Esquentar</span>
                    </Button>
                  )}

                  {mostrarMarcar && (
                    <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl md:hidden" aria-label="Marcar encontro"
                      onClick={() => setPainelEncontro({ sugerindo: null })}>
                      <CalendarHeart className="w-5 h-5 text-pink-500" />
                      <span className="text-[11px] leading-none">Marcar</span>
                    </Button>
                  )}

                  {/* z-[70] nas janelas do chat: no celular a conversa fica numa camada fixa z-60
                      e o padrão (z-50) abria por trás — o 🎁 "não fazia nada". */}
                  <Popover open={presentesAbertos} onOpenChange={setPresentesAbertos}>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-lg md:h-9 md:w-9" aria-label="Mandar presente">
                        🎁
                      <span className="text-[11px] leading-none md:hidden">Presente</span>
                    </Button>
                    </PopoverTrigger>
                    <PopoverContent side="top" align="center" sideOffset={8} collisionPadding={8} className="z-[70] w-72 p-3">
                      <p className="text-sm font-semibold">Mandar um presente</p>
                      <p className="mb-2 text-xs text-muted-foreground">Quebra o gelo: os tokens vão para a pessoa.</p>
                      <div className="grid grid-cols-1 gap-1.5">
                        {PRESENTES_CHAT.map((p) => (
                          <button key={p.id} type="button" disabled={!!enviandoPresente} onClick={() => void enviarPresente(p.id)}
                            className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-left text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50">
                            <span className="text-2xl leading-none">{p.emoji}</span>
                            <span className="min-w-0 flex-1 font-medium">{p.nome}</span>
                            <span className="shrink-0 text-xs font-semibold text-amber-500">{enviandoPresente === p.id ? '...' : `${p.tokens} tokens`}</span>
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" disabled={!podeConversar} className="h-11 w-9 rounded-xl md:h-9 md:w-9" aria-label="Inserir emoji">
                        <Smile className="w-5 h-5" />
                      <span className="text-[11px] leading-none md:hidden">Emoji</span>
                    </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="center"
                      sideOffset={8}
                      collisionPadding={8}
                      className="z-[70] flex max-h-[min(420px,50svh)] w-auto flex-col overflow-hidden border-none p-0"
                    >
                      {/* Safados — acesso rápido aos emojis picantes */}
                      <div className="shrink-0 border-b bg-background p-2">
                        <p className="mb-1.5 px-1 text-[11px] font-semibold text-muted-foreground">Safados</p>
                        <div className="grid grid-cols-8 gap-0.5">
                          {SPICY_EMOJIS.map((e) => (
                            <button
                              key={e}
                              type="button"
                              onClick={() => setMessage((prev) => prev + e)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-xl transition-transform hover:scale-125 hover:bg-secondary active:scale-110"
                              aria-label={`Inserir ${e}`}
                            >
                              {e}
                            </button>
                          ))}
                        </div>
                      </div>
                      <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Carregando…</div>}>
                        <div className="overflow-y-auto">
                          <EmojiPicker
                            onEmojiClick={(emojiData: { emoji: string }) => setMessage(prev => prev + emojiData.emoji)}
                            theme={theme as any}
                            // Sem foco automático: no celular abria o teclado por cima dos emojis.
                            autoFocusSearch={false}
                            searchPlaceholder="Buscar emoji"
                            categories={CATEGORIAS_EMOJI as any}
                            previewConfig={{ showPreview: false }}
                            width={Math.min(350, typeof window !== 'undefined' ? window.innerWidth - 16 : 350)}
                          />
                        </div>
                      </Suspense>
                    </PopoverContent>
                  </Popover>

                  <TooltipProvider delayDuration={300}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => podeConversar ? setIsViewOnceEnabled(!isViewOnceEnabled) : redirectToPlans()}
                          className={cn(
                            "h-11 w-9 rounded-xl transition-all duration-200 md:h-9 md:w-9",
                            isViewOnceEnabled
                              ? "bg-yellow-400/20 text-yellow-500 ring-1 ring-yellow-400/60 hover:bg-yellow-400/30"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                          aria-label="Visualização única"
                          disabled={!podeConversar}
                        >
                          <Zap className={cn("w-5 h-5 transition-all", isViewOnceEnabled && "fill-yellow-400 drop-shadow-[0_0_4px_rgba(250,204,21,0.8)]")} />
                        <span className="text-[11px] leading-none md:hidden">Ver uma vez</span>
                    </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="z-[70] max-w-[220px] text-center text-xs">
                        <p className="font-semibold">Visualização única</p>
                        <p className="mt-0.5 text-muted-foreground">
                          {isViewOnceEnabled
                            ? 'Ativo — a próxima mídia só poderá ser vista uma vez. Toque para desativar.'
                            : 'Ative para enviar uma foto que some após ser visualizada uma vez.'}
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>

              <textarea
                ref={messageInputRef}
                onFocus={() => setAcoesAbertas(false)}
                placeholder={isMobileViewport ? "Mensagem..." : "Digite sua mensagem..."}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  adjustMessageInputHeight();
                  if (e.target.value.trim()) notifyTyping();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !isMobileViewport) {
                    e.preventDefault();
                    void handleSendMessage(message);
                  }
                }}
                rows={1}
                className={cn(
                  "min-h-[48px] w-full min-w-0 flex-1 resize-none overflow-y-auto rounded-3xl border px-3.5 py-3 text-[16px] leading-5 outline-none transition-all duration-200 focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 placeholder:text-muted-foreground/90 md:min-h-[40px] md:rounded-md md:border-input md:px-3 md:py-2 md:text-sm",
                  isViewOnceEnabled
                    ? "border-yellow-400/50 bg-yellow-400/5 focus-visible:ring-yellow-400/40 placeholder:text-yellow-700/50 dark:placeholder:text-yellow-300/50"
                    : "border-primary/15 bg-background focus-visible:ring-primary/40"
                )}
                // readOnly, nao disabled: navegador nao dispara clique em campo
                // desativado. Com disabled, o onClick abaixo nunca rodava — o
                // nao-assinante tocava na caixa (o gesto mais natural ao abrir
                // uma conversa) e nada acontecia, nem teclado, nem aviso.
                readOnly={!podeConversar}
                aria-label={podeConversar ? undefined : naoPrecisaPagar(user) ? 'Verifique seu perfil para enviar mensagens' : 'Assine para enviar mensagens'}
                onClick={() => {
                  if (!podeConversar) redirectToPlans();
                }}
              />
              <Button
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full bg-gradient-primary hover:opacity-90 md:h-10 md:w-10 md:rounded-md"
                onMouseDown={(e) => {
                  // Prevent textarea from losing focus on iOS (keeps keyboard open)
                  e.preventDefault();
                }}
                onClick={() => handleSendMessage(message)}
                // Para nao-assinante fica ativo: handleSendMessage ja manda para
                // os planos logo na entrada. Desativado, esse caminho nunca rodava.
                disabled={podeConversar ? (!message.trim() || isUploading) : false}
                aria-label="Enviar mensagem"
              >
                <Send className="h-5 w-5" />
              </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center text-muted-foreground">
          <div className="text-center">
            <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mx-auto mb-4">
              <Send className="w-10 h-10 text-muted-foreground" />
            </div>
            <p className="text-lg">Selecione uma conversa para começar</p>
          </div>
        </div>
      )}
      
      {/* Message context menu */}
      {contextMenu && (() => {
        // Use visualViewport on iOS Safari — window.innerHeight includes hidden browser chrome
        const vp = typeof window !== 'undefined' ? window.visualViewport : null;
        const vw = vp ? Math.round(vp.width) : (typeof window !== 'undefined' ? window.innerWidth : 400);
        const vh = vp ? Math.round(vp.height) : (typeof window !== 'undefined' ? window.innerHeight : 700);
        const contextMessage = messages.find((m) => m.id === contextMenu.messageId);
        const canCopyText = Boolean(String(contextMessage?.content || '').trim());
        const canDeleteForEveryone = contextMessage?.senderId === user?.id;
        const currentReaction = contextMessage?.reaction ?? null;
        const menuW = 240;
        // Responder e Apagar para mim aparecem sempre.
        const itemCount = 2 + (canCopyText ? 1 : 0) + (canDeleteForEveryone ? 1 : 0);
        const menuH = itemCount * 45 + 56; // +56 p/ a barra de reações
        const x = Math.max(8, Math.min(contextMenu.x, vw - menuW - 8));
        // 34px livres embaixo: é onde fica a barra do sistema do iPhone.
        const y = Math.max(8, Math.min(contextMenu.y, vh - menuH - 34));
        return (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setContextMenu(null)}
              onTouchStart={() => setContextMenu(null)}
            />
            <div
              className="fixed z-50 min-w-[240px] overflow-hidden rounded-xl border bg-background shadow-2xl"
              style={{ left: x, top: y }}
            >
              {/* Barra de reações safadas — estilo Instagram */}
              <div className="flex items-center justify-between gap-0.5 border-b bg-secondary/40 px-2 py-2">
                {PHOTO_REACTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-label={`Reagir ${r.emoji}`}
                    onClick={() => void handleReactToMessage(contextMenu.messageId, r.id)}
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 active:scale-110',
                      currentReaction === r.id && 'bg-primary/20 scale-110 ring-2 ring-primary/40'
                    )}
                  >
                    {r.emoji}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-4 py-3 text-sm hover:bg-secondary transition-colors"
                onClick={() => handleReplyToMessage(contextMenu.messageId)}
              >
                <Reply className="h-4 w-4 text-muted-foreground" />
                Responder
              </button>
              {canCopyText && (
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 border-t px-4 py-3 text-sm hover:bg-secondary transition-colors"
                  onClick={() => void handleCopyMessageText(contextMenu.messageId)}
                >
                  <Copy className="h-4 w-4 text-muted-foreground" />
                  Copiar texto
                </button>
              )}
              <button
                type="button"
                className="flex w-full items-center gap-2.5 border-t px-4 py-3 text-sm hover:bg-secondary transition-colors first:border-t-0"
                onClick={() => handleDeleteMessage(contextMenu.messageId, false)}
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
                Apagar para mim
              </button>
              {canDeleteForEveryone && (
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 px-4 py-3 text-sm text-destructive hover:bg-destructive/10 transition-colors border-t"
                  onClick={() => handleDeleteMessage(contextMenu.messageId, true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Apagar para todos
                </button>
              )}
            </div>
          </>
        );
      })()}

      {/* Delete conversation confirmation — overlay customizado (sem Radix Dialog para evitar freeze mobile) */}
      {confirmDeleteConv && (
        <div
          className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setConfirmDeleteConv(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold">Apagar conversa?</h3>
              <p className="text-sm text-muted-foreground">
                Esta ação não pode ser desfeita. Todas as mensagens serão removidas para você.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmDeleteConv(false)}>Cancelar</Button>
              <Button variant="destructive" onClick={() => void handleDeleteConversation()}>Apagar</Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmar bloqueio — mesmo overlay customizado (sem Radix Dialog) */}
      {confirmBlockConv && (
        <div
          className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setConfirmBlockConv(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold">Bloquear {activeConversation?.user.name}?</h3>
              <p className="text-sm text-muted-foreground">
                Esse perfil não vai mais conseguir te mandar mensagens nem ver o seu perfil, e a conversa sai da sua lista. A pessoa não é avisada. Dá para desbloquear depois pelo perfil dela.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmBlockConv(false)}>Cancelar</Button>
              <Button variant="destructive" disabled={bloqueando} onClick={() => void handleBlockFromChat()}>Bloquear</Button>
            </div>
          </div>
        </div>
      )}

      {/* Long-press menu na lista de conversas */}
      {convListMenu && (
        <div
          className="fixed inset-0 z-[9990] flex items-end justify-center bg-black/60 p-4"
          onClick={() => setConvListMenu(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-background shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b">
              <p className="font-semibold truncate">{convListMenu.name}</p>
              <p className="text-xs text-muted-foreground">Selecione uma ação</p>
            </div>
            <button
              type="button"
              className="w-full flex items-center gap-3 px-5 py-4 text-left text-destructive hover:bg-destructive/10 transition-colors"
              onClick={() => void handleDeleteConvFromList(convListMenu.id)}
            >
              <Trash2 className="h-4 w-4" />
              <span className="text-sm font-medium">Apagar conversa</span>
            </button>
            <button
              type="button"
              className="w-full flex items-center gap-3 px-5 py-4 text-left text-muted-foreground hover:bg-secondary transition-colors border-t"
              onClick={() => setConvListMenu(null)}
            >
              <X className="h-4 w-4" />
              <span className="text-sm font-medium">Cancelar</span>
            </button>
          </div>
        </div>
      )}

      <Dialog open={highlightDialogOpen} onOpenChange={setHighlightDialogOpen}>
        {/* Acima do chat do celular (z-index 60). */}
        <DialogContent overlayClassName="z-[80]" className="z-[80]">
          <DialogTitle>Destacar conversa</DialogTitle>
          <DialogDescription>
            Marque esta conversa como prioridade e adicione um lembrete rápido para não esquecer.
          </DialogDescription>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Cor do destaque</p>
              <select
                value={highlightColorDraft}
                onChange={(e) => setHighlightColorDraft(e.target.value as 'rose' | 'amber' | 'violet' | 'sky')}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              >
                {HIGHLIGHT_COLORS.map((color) => (
                  <option key={color.id} value={color.id}>
                    {color.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Lembrete (opcional)</p>
              <Input
                value={highlightNoteDraft}
                onChange={(e) => setHighlightNoteDraft(e.target.value)}
                maxLength={120}
                placeholder="Ex.: chamar quando estiver em cidade X"
              />
              <p className="text-[11px] text-muted-foreground">{highlightNoteDraft.length}/120</p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setHighlightDialogOpen(false)}>Cancelar</Button>
            <Button disabled={isSavingHighlight} onClick={() => void handleSaveConversationHighlight()}>
              {isSavingHighlight ? 'Salvando...' : 'Salvar destaque'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Photo lightbox — custom overlay (avoids Radix Dialog scroll-lock bug on mobile) */}
      {viewingPhoto && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/90"
          style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
          onClick={() => setViewingPhoto(null)}
        >
          <img
            src={viewingPhoto}
            alt="Visualização"
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
            style={{ WebkitTouchCallout: 'none', maxHeight: 'min(90vh, 90svh)' } as React.CSSProperties}
            className="max-w-[95vw] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            aria-label="Fechar"
            style={{ top: 'max(1rem, env(safe-area-inset-top, 1rem))' }}
            className="absolute right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm hover:bg-white/20"
            onClick={() => setViewingPhoto(null)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {deporSobre && (
        <DepoimentoDoEncontro encontroId={deporSobre.id} outroId={deporSobre.outroId} nome={activeConversation?.user?.name || 'a pessoa'}
          onFechar={() => { setDeporSobre(null); if (selectedChat) void carregarEncontros(selectedChat); }} />
      )}
      {painelEncontro && encontrosDaqui && (
        <PainelEncontro
          nome={activeConversation?.user?.name || 'a pessoa'} hoje={encontrosDaqui.hoje} preferidas={diasDoPlano}
          sugerindo={!!painelEncontro.sugerindo} enviando={enviandoEncontro} onFechar={() => setPainelEncontro(null)}
          onEnviar={(c) => void agirNoEncontro(painelEncontro.sugerindo ? { acao: 'sugerir', encontroId: painelEncontro.sugerindo, ...c } : { acao: 'propor', ...c })}
        />
      )}
      {painelEsquentar && opcoesDaqui && (
        <PainelEsquentar
          opcoes={opcoesDaqui} nome={activeConversation?.user?.name || 'A pessoa'}
          respondendo={!!painelEsquentar.cartaoId} enviando={enviandoEsquentar}
          onFechar={() => setPainelEsquentar(null)}
          onEnviar={(e) => void mandarEsquentar({ ...e, ...(painelEsquentar.cartaoId ? { cartaoId: painelEsquentar.cartaoId } : {}) })}
        />
      )}
      <ProvaRealCamera
        aberto={!!provaRespondendo}
        nomeDeQuemPediu={activeConversation?.user?.name || 'a pessoa'}
        onFechar={() => setProvaRespondendo(null)}
        onEnviar={enviarProva}
      />
      <SemTokensDialog open={!!semTokensPresente} onOpenChange={(v) => { if (!v) setSemTokensPresente(null); }} custo={semTokensPresente?.custo || 0} recurso="Esse presente" />
      <ReferralPaywallModal open={paywallStories} onClose={() => setPaywallStories(false)} contexto="stories" />
    </div>
  );
  return isMobileViewport && selectedChat ? createPortal(painelChat, document.body) : painelChat;
}
