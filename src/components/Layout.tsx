import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useRestaurarRolagem } from '@/hooks/useRestaurarRolagem';
import CasaAbertaBanner from '@/components/CasaAbertaBanner';
import { useCasaStatus } from '@/utils/useCasaAberta';
import CasaAoVivoConvite from '@/components/CasaAoVivoConvite';
import { useAuth } from '@/contexts/AuthContext';
import { ehAppInstalado, jaEngajou, registrarVisitaDoDia } from '@/utils/modoDeUso';
import { appService } from '@/services/api';
import { BannerSlot, FeedBannerQueueProvider } from '@/contexts/FeedBannerQueueContext';
import { Home, Heart, MessageCircle, User, Bell, Search, Clapperboard, LogOut, Settings, Calendar, CalendarHeart, Shield, Star, Crown, Radio, Sparkles, UserPlus, Users, CheckCircle2, Circle, Camera, Send, PartyPopper, X, Gift, Moon, Sun, BadgeDollarSign, Coins, Plus, LifeBuoy, UsersRound, Smartphone, ChevronRight, Martini } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import FirstAccessTutorial from '@/components/FirstAccessTutorial';
import { startFirstAccessTutorial } from '@/components/firstAccessTutorialEvents';
import TokenBadge from '@/components/TokenBadge';
import { authService, notificationsService, chatService, supportService } from '@/services/api';
import { useToast } from '@/hooks/use-toast';
import { useSocket } from '@/contexts/SocketContext';
import { resolveServerUrl, urlMiniatura } from '@/utils/serverUrl';
import { ToastAction } from '@/components/ui/toast';
import { getNotificationHref } from '@/utils/notificationNavigation';
import { planosNoMenu } from '@/utils/planos';
import { telaDePagamento } from '@/utils/telaDePagamento';
import BrandLogo from '@/components/BrandLogo';
import PhotoGateOverlay from '@/components/PhotoGateOverlay';
import ChamadaDaReserva from '@/components/ChamadaDaReserva';
import { AvaliacaoAoSairDaCasa } from '@/components/AvaliacaoDaCasa';
import ScreenGuard from '@/components/ScreenGuard';
import RadarNightPrompt from '@/components/RadarNightPrompt';
import NotaDoApp from '@/components/NotaDoApp';
import OnboardingModal from '@/components/OnboardingModal';
import CityRequiredModal from '@/components/CityRequiredModal';
import PrimeirosPassos from '@/components/PrimeirosPassos';
import DailyAvailabilityModal from '@/components/DailyAvailabilityModal';
import WeekendAdventureModal from '@/components/WeekendAdventureModal';
import SubscribeModal from '@/components/SubscribeModal';
import OfertaPixAposCartao from '@/components/OfertaPixAposCartao';
import { registrarFunil } from '@/utils/funil';
import SupportChatDialog from '@/components/SupportChatDialog';
import ViewportDebug from '@/components/ViewportDebug'; // TEMPORÁRIO — diagnóstico do corte no iOS
import LancamentoDaCasa from '@/components/LancamentoDaCasa';
import InviteModal from '@/components/InviteModal';
import { hasPremiumAccess } from '@/utils/premium';
import { saveLastAuthRoute } from '@/utils/sessionNavigation';
import { useTheme } from '@/contexts/ThemeContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { syncPushSubscription } from '@/utils/pushNotifications';
import PwaInstallTutorial, { emNavegadorDeApp } from '@/components/PwaInstallTutorial';
import VerificacaoPerfil from '@/components/VerificacaoPerfil';
import { useLocalizacaoAutomatica } from '@/utils/useLocalizacaoAutomatica';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const navItems = [
  { path: '/feed', icon: Home, label: 'Feed' },
  { path: '/match', icon: Heart, label: 'Match' },
  { path: '/videos', icon: Clapperboard, label: 'Vídeos por tema', accentClass: 'text-fuchsia-500' },
  { path: '/radar', icon: Radio, label: 'Radar', accentClass: 'text-rose-500' },
  { path: '/planos', icon: CalendarHeart, label: 'Encontros', accentClass: 'text-pink-500' },
  { path: '/casa', icon: Martini, label: 'A Casa 🔥', accentClass: 'text-fuchsia-500' },
  { path: '/events', icon: Calendar, label: 'Eventos', accentClass: 'text-amber-500' },
  { path: '/chat', icon: MessageCircle, label: 'Chat' },
  { path: '/friends', icon: Users, label: 'Amigos' },
  { path: '/tokens', icon: Coins, label: 'Tokens' },
  { path: '/profile', icon: User, label: 'Perfil' },
];

const mobileNavItems = [
  { path: '/feed',    icon: Home,         label: 'Feed' },
  { path: '/match',   icon: Heart,        label: 'Match' },
  { path: '/stories', icon: Sparkles,     label: 'Stories' },
  { path: '/chat',    icon: MessageCircle,label: 'Chat' },
  { path: '/search',  icon: Search,       label: 'Buscar' },
];

const extraNavItems = [
  { path: '/invites', icon: UserPlus, label: 'Gerar/Gerenciar convites', highlight: true },
  { path: '/ganhe', icon: BadgeDollarSign, label: 'Ganhe dinheiro 💰', highlight: true },
  { path: '/search', icon: Search, label: 'Buscar' },
  { path: '/reels', icon: Clapperboard, label: 'Vídeos' },
  { path: '/chat/groups', icon: UsersRound, label: 'Grupos', highlight: true },
  { path: '/favorites', icon: Heart, label: 'Curtidos' },
  { path: '/subscriptions', icon: Crown, label: 'Planos' },
];

const PWA_INSTALL_DISMISS_KEY = 'nosigilo:pwa-install-dismissed-date';
const INTERESTS_NUDGE_DISMISS_KEY = 'nosigilo:interests-nudge-dismissed-date';

function parseValidDate(value?: string | null) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : time;
}

function formatRemainingTime(targetMs: number, nowMs: number) {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'expirado';
  // Acesso sem prazo (mulheres e embaixador oficial: até 2099).
  if (diff > 3650 * 24 * 60 * 60 * 1000) return 'acesso liberado';

  const hours = Math.ceil(diff / (1000 * 60 * 60));
  if (hours <= 24) return `${hours}h restantes`;

  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
  return `${days} dia(s) restantes`;
}

// Versão curta para a pílula do topo: "3d 12h 40m".
function formatShortCountdown(targetMs: number, nowMs: number) {
  const diff = targetMs - nowMs;
  if (diff <= 0) return null;
  const totalMinutes = Math.floor(diff / (1000 * 60));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes - days * 24 * 60) / 60);
  const minutes = totalMinutes - days * 24 * 60 - hours * 60;
  return days > 0 ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m`;
}

function formatDetailedRemainingTime(targetMs: number, nowMs: number) {
  const diff = targetMs - nowMs;
  if (diff <= 0) return null;

  const totalMinutes = Math.floor(diff / (1000 * 60));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes - days * 24 * 60) / 60);
  const minutes = totalMinutes - days * 24 * 60 - hours * 60;
  return `${days} dia(s), ${hours} hora(s) e ${minutes} minuto(s)`;
}

export default function Layout() {
  const { user, logout, updateUser } = useAuth();
  // Quem já autorizou o GPS tem a localização atualizada sozinha (ver o hook).
  const aoAtualizarLocal = useCallback((r: { city: string | null; state: string | null }) => {
    if (r.city) updateUser({ city: r.city, state: r.state ?? undefined } as any);
  }, [updateUser]);
  useLocalizacaoAutomatica(!!user?.id, aoAtualizarLocal);
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  useRestaurarRolagem();
  // Durante a noite d'A Casa o atalho "Ganhe $" vira "Entrar na Casa".
  const { aberta: casaAberta, proxima: proximaCasa } = useCasaStatus();
  // Dia de Casa: nas 8 h antes de abrir, o "Ganhe $" vira contagem regressiva (traz reservas).
  const [agoraNav, setAgoraNav] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgoraNav(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const faltaCasa = !casaAberta && proximaCasa ? proximaCasa - agoraNav : null;
  const contagemCasa = faltaCasa !== null && faltaCasa > 0 && faltaCasa <= 8 * 3_600_000
    ? (faltaCasa >= 3_600_000 ? `${Math.floor(faltaCasa / 3_600_000)}h${String(Math.floor((faltaCasa % 3_600_000) / 60_000)).padStart(2, '0')}` : `${Math.max(1, Math.ceil(faltaCasa / 60_000))}min`)
    : null;
  const navigate = useNavigate();
  const { toast } = useToast();
  const { socket } = useSocket();
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [radarSheetOpen, setRadarSheetOpen] = useState(false);
  // Confirmação antes de encerrar a sessão — "Sair" ficava a 42px do avatar,
  // ambos 36×36, sem nenhuma pergunta antes de agir.
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [unreadConversationsCount, setUnreadConversationsCount] = useState(0);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [hasUnreadMatch, setHasUnreadMatch] = useState(false);
  const [clockNow, setClockNow] = useState(Date.now());
  const [firstAccessFlow, setFirstAccessFlow] = useState<{ needsPhoto?: boolean; needsPost?: boolean } | null>(null);
  const [showFirstAccessReward, setShowFirstAccessReward] = useState(false);
  const [firstAccessFlowVersion, setFirstAccessFlowVersion] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(
    () => sessionStorage.getItem('nosigilo:banner-dismissed') === '1'
  );
  const [promoterBannerDismissed, setPromoterBannerDismissed] = useState(() => {
    try {
      const v = localStorage.getItem('nosigilo:promoter-banner-dismissed');
      if (!v) return false;
      // Reaparece após 7 dias
      return Date.now() - new Date(v).getTime() < 7 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });
  // Contagem da assinatura: o X fecha até o dia seguinte (era chata repetindo).
  const [contagemFechadaHoje, setContagemFechadaHoje] = useState(() => {
    try { return localStorage.getItem('nosigilo:contagem-fechada') === new Date().toDateString(); } catch { return false; }
  });
  // Mulher sem verificação: convite em destaque (o X fecha até o dia seguinte).
  const [verificacaoAberta, setVerificacaoAberta] = useState(false);
  const [verificacaoFechadaHoje, setVerificacaoFechadaHoje] = useState(() => {
    try { return localStorage.getItem('nosigilo:verificacao-fechada') === new Date().toDateString(); } catch { return false; }
  });
  const avisoVerificacaoVisivel = String((user as any)?.gender || '') === 'Mulher' && !(user as any)?.isVerified && !verificacaoFechadaHoje;
  const refreshUserFromServer = async () => {
    try { const fresco = await authService.getMe(); if (fresco) updateUser(fresco as any); } catch { /* segue */ }
  };
  const isMobile = useIsMobile();
  // Chat em grupo no celular: tela cheia como a conversa (a barra de baixo
  // cobria o campo de mensagem e a página rolava).
  const isMobileGroupChatRoute = isMobile && location.pathname.startsWith('/chat/group/');
  // N'A Casa os avisos do topo empurravam o mapa para baixo (11/12/2026).
  const isCasaRoute = location.pathname === '/casa' || location.pathname.startsWith('/casa/');
  // Na tela de planos o aviso do app empurrava o preço e o pagamento para baixo (12/12/2026).
  const isPlanosRoute = location.pathname.startsWith('/subscriptions');
  const isMobileChatRoute = isMobile && (location.pathname === '/chat' || location.pathname.startsWith('/chat/') || isMobileGroupChatRoute);
  const isMobileReelsRoute = isMobile && location.pathname === '/reels';
  const [isChatConvOpen, setIsChatConvOpen] = useState(false);
  const [isReelsMaximized, setIsReelsMaximized] = useState(false);
  const isMobileReelsMaximized = isMobileReelsRoute && isReelsMaximized;
  // iPhone: com zoom de pinça (ou depois do teclado), o Safari prende os
  // elementos fixos na página "sem zoom" e a barra de baixo aparecia no meio da
  // tela, por cima da foto. Enquanto a área visível não é a tela inteira, a
  // barra some e volta sozinha quando o zoom/teclado sai.
  const [telaComZoom, setTelaComZoom] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // Área visível encolhida só conta com um campo de texto em foco (teclado
    // aberto): no PWA do iPhone o Safari às vezes segue informando a altura
    // menor depois que o teclado fecha, e a barra sumia de vez (relato de
    // 28/10/2026). Ao rolar ou tirar o foco do campo, confere de novo.
    const digitando = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    };
    const conferir = () => {
      const comZoom = vv.scale > 1.05 || (vv.height < window.innerHeight * 0.72 && digitando());
      setTelaComZoom((atual) => (atual === comZoom ? atual : comZoom));
    };
    const depoisDoFoco = () => window.setTimeout(conferir, 350);
    conferir();
    vv.addEventListener('resize', conferir);
    vv.addEventListener('scroll', conferir);
    window.addEventListener('scroll', conferir, { passive: true });
    document.addEventListener('focusout', depoisDoFoco);
    document.addEventListener('focusin', depoisDoFoco);
    return () => {
      vv.removeEventListener('resize', conferir);
      vv.removeEventListener('scroll', conferir);
      window.removeEventListener('scroll', conferir);
      document.removeEventListener('focusout', depoisDoFoco);
      document.removeEventListener('focusin', depoisDoFoco);
    };
  }, []);
  // Menu de baixo estilo Instagram: encolhe (só ícones, mais estreito) ao rolar
  // para baixo e volta ao rolar para cima ou no topo da página.
  const [menuCompacto, setMenuCompacto] = useState(false);
  // 04/12/2026: no Safari do iPhone a barra ainda aparecia no meio da tela
  // (A Casa, lista de cabines). O modo compacto muda a altura da caixa fixa
  // durante a rolagem com inércia, e é isso que confunde o Safari. No iOS a
  // barra fica sempre do mesmo tamanho.
  const iosNoMenu = useMemo(() => typeof navigator !== 'undefined'
    && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)), []);
  useEffect(() => {
    if (iosNoMenu) return;
    let ultimoY = window.scrollY;
    const aoRolar = () => {
      const y = window.scrollY;
      const delta = y - ultimoY;
      if (y < 80) setMenuCompacto(false);
      else if (delta > 8) setMenuCompacto(true);
      else if (delta < -8) setMenuCompacto(false);
      if (Math.abs(delta) > 8 || y < 80) ultimoY = y;
    };
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, [iosNoMenu]);
  useEffect(() => { setMenuCompacto(false); }, [location.pathname]);
  // Rede de segurança (iOS): quando a rolagem para, confere se a barra está
  // mesmo no fim da área visível. Se o Safari a deixou perdida no meio da tela,
  // tira e põe de volta no próximo quadro, o que o obriga a reposicionar.
  const menuBaixoRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!iosNoMenu) return;
    let timer = 0;
    const conferir = () => {
      const el = menuBaixoRef.current;
      const vv = window.visualViewport;
      if (!el || !vv || vv.scale > 1.05 || el.offsetParent === null) return;
      const fimVisivel = vv.offsetTop + vv.height;
      const fimDaBarra = el.getBoundingClientRect().bottom;
      // Folga: margem de 0.5rem + área segura do iPhone (até ~34px).
      if (Math.abs(fimVisivel - fimDaBarra) > 60) {
        el.style.display = 'none';
        void el.offsetHeight;
        requestAnimationFrame(() => { el.style.display = ''; });
      }
    };
    const agendar = () => { window.clearTimeout(timer); timer = window.setTimeout(conferir, 180); };
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('touchend', agendar, { passive: true });
    window.visualViewport?.addEventListener('resize', agendar);
    const intervalo = window.setInterval(conferir, 2000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(intervalo);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('touchend', agendar);
      window.visualViewport?.removeEventListener('resize', agendar);
    };
  }, [iosNoMenu]);
  const shouldHideMobileNav = (isMobileChatRoute && isChatConvOpen) || isMobileGroupChatRoute || isMobileReelsMaximized || telaComZoom;

  // Track when Chat.tsx sets data-chat-open on body (conversation selected on mobile)
  useEffect(() => {
    const check = () => {
      setIsChatConvOpen(document.body.hasAttribute('data-chat-open'));
      setIsReelsMaximized(document.body.hasAttribute('data-reels-maximized'));
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-chat-open', 'data-reels-maximized'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isMobileChatRoute) {
      document.body.removeAttribute('data-chat-open');
      setIsChatConvOpen(false);
    }
    if (!isMobileReelsRoute) {
      document.body.removeAttribute('data-reels-maximized');
      setIsReelsMaximized(false);
    }
  }, [isMobileChatRoute, isMobileReelsRoute, location.pathname]);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPwaInstallPrompt, setShowPwaInstallPrompt] = useState(false);
  const [showPwaInstallTutorial, setShowPwaInstallTutorial] = useState(false);
  // Altura real do cabeçalho, publicada para o resto do app. Com o recuo da
  // barra de status do iPhone ela deixou de ser 56px fixos, e as telas que
  // descontavam "56px" (lista do chat, trava de foto) sobravam ou cortavam.
  const cabecalhoRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = cabecalhoRef.current;
    if (!el) return;
    const publicar = () => {
      document.documentElement.style.setProperty('--app-header-h', `${el.offsetHeight}px`);
    };
    publicar();
    const obs = new ResizeObserver(publicar);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  // iPhone/iPad no Safari: não existe botão automático de instalar, então o
  // caminho é sempre manual — por isso o convite tem prioridade e há um item
  // fixo no menu, que não some quando a pessoa dispensa o banner.
  const [ehIos] = useState(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const iPadOS = /Macintosh/.test(ua) && (navigator as any).maxTouchPoints > 1;
    return /iPad|iPhone|iPod/.test(ua) || iPadOS;
  });
  const [appInstalado] = useState(() => ehAppInstalado());
  const [noNavegadorDoInstagram] = useState(() => emNavegadorDeApp());
  const [visitasHoje] = useState(() => registrarVisitaDoDia());
  const [interestsNudgeDismissed, setInterestsNudgeDismissed] = useState(() => {
    const today = new Date().toISOString().slice(0, 10);
    return localStorage.getItem(INTERESTS_NUDGE_DISMISS_KEY) === today;
  });
  const [showSubscribeModal, setShowSubscribeModal] = useState(false);
  // Quem está pagando não é interrompido por nenhuma janela (regra do dono, 24/12/2026).
  const pagando = telaDePagamento(location.pathname) || showSubscribeModal;
  // Funil: as telas que a conta nova sem assinatura visita (o servidor descarta
  // as de contas com mais de 72 h).
  const semAssinatura = !!user && String(user.hubAccessStatus || '').toLowerCase() !== 'licensed';
  useEffect(() => {
    if (semAssinatura) registrarFunil('tela');
  }, [location.pathname, semAssinatura]);
  const [supportOpen, setSupportOpen] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const subscriptionsEnabled = user?.subscriptionsEnabled !== false;
  const trialEnds = parseValidDate(user?.trialEndsAt);
  const licenseEnds = parseValidDate(user?.hubLicenseEndAt);
  const trialDaysLeft =
    trialEnds !== null ? Math.ceil((trialEnds - clockNow) / (1000 * 60 * 60 * 24)) : null;
  const firstAccessRewardSeenKey = user?.id ? `nosigilo:first-access-reward-seen:${user.id}` : null;
  const refreshUnread = useCallback(async () => {
    try {
      const [notifs, chatUnread, supportUnread] = await Promise.all([
        notificationsService.getUnread(),
        chatService.getUnreadCount(),
        supportService.getUnreadCount().catch(() => ({ count: 0 })),
      ]);
      setUnreadCount(notifs.count || 0);
      setUnreadMessagesCount((chatUnread.messagesCount || 0) + (chatUnread.gruposCount || 0));
      setUnreadConversationsCount(chatUnread.conversationsCount || 0);
      setSupportUnreadCount(supportUnread.count || 0);
      setHasUnreadMatch(!!notifs.hasUnreadMatch);
    } catch {}
  }, []);

  const accessCountdown = useMemo(() => {
    if (!user) return null;
    if (!subscriptionsEnabled) return null;

    const hasAccess = hasPremiumAccess(user);

    if (hasAccess) {
      // Embaixador Oficial tem Premium enquanto tiver o título, sem prazo.
      if ((user as { officialAmbassadorSince?: string | null }).officialAmbassadorSince) {
        return {
          href: '/promoter',
          tone: 'premium',
          title: 'Embaixador Oficial: Premium incluso',
          label: '👑 Embaixador Oficial',
        };
      }
      if (user.isPremium && licenseEnds !== null) {
        const diff = licenseEnds - clockNow;
        const naSemanaFinal = diff > 0 && diff <= 7 * 24 * 60 * 60 * 1000;
        // Na última semana a pílula mostra o relógio correndo (3d 12h 40m);
        // antes disso, o texto calmo de sempre.
        const curta = formatShortCountdown(licenseEnds, clockNow);
        return {
          href: '/subscriptions',
          tone: diff <= 24 * 60 * 60 * 1000 ? 'danger' : 'premium',
          title: `Assinatura ativa: ${formatRemainingTime(licenseEnds, clockNow)}`,
          label: naSemanaFinal && curta ? `⏳ ${curta}` : `Assinante: ${formatRemainingTime(licenseEnds, clockNow)}`,
          // Contagem regressiva cheia, só usada na última semana.
          contagem: formatDetailedRemainingTime(licenseEnds, clockNow),
          // Versão curta (5d 15h) para o aviso caber numa linha no celular.
          curta,
          naSemanaFinal,
          ultimasHoras: diff > 0 && diff <= 24 * 60 * 60 * 1000,
          venceHoje: diff > 0 && new Date(licenseEnds).toDateString() === new Date(clockNow).toDateString(),
        };
      }
      if (trialEnds !== null && trialEnds > clockNow) {
        const expiresSoon = trialEnds - clockNow <= 24 * 60 * 60 * 1000;
        return {
          href: '/subscriptions',
          tone: expiresSoon ? 'danger' : 'muted',
          title: `Acesso grátis: ${formatRemainingTime(trialEnds, clockNow)}`,
          label: formatRemainingTime(trialEnds, clockNow),
        };
      }
      return {
        href: '/subscriptions',
        tone: 'premium',
        title: 'Assinatura Premium ativa',
        label: 'Assinante Premium',
      };
    }

    if (user.isPremium && licenseEnds !== null && licenseEnds <= clockNow) {
      return {
        href: '/subscriptions',
        tone: 'danger',
        title: 'Sua licença premium expirou — renove agora',
        label: 'Licença expirada',
      };
    }

    if (trialEnds !== null) {
      return {
        href: '/subscriptions',
        tone: 'danger',
        title: trialEnds <= clockNow ? 'Seu acesso grátis expirou' : `Acesso grátis: ${formatRemainingTime(trialEnds, clockNow)}`,
        label: trialEnds <= clockNow ? 'Acesso expirado' : formatRemainingTime(trialEnds, clockNow),
      };
    }

    return {
      href: '/subscriptions',
      tone: 'danger',
      title: 'Seu acesso não está ativo',
      label: 'Acesso inativo',
    };
  }, [clockNow, licenseEnds, subscriptionsEnabled, trialEnds, user]);

  const accessBanner = useMemo(() => {
    // Banner de cobrança/upgrade do topo ocultado a pedido (a conversão fica por
    // conta dos paywalls contextuais). Para reativar, remova o return null abaixo.
    return null as null | { href: string; tone: 'trial' | 'inactive'; message: string; cta: string };
    if (!subscriptionsEnabled) return null;
    if (!user || hasPremiumAccess(user)) return null;

    if (trialEnds !== null && trialEnds > clockNow) {
      const detailed = formatDetailedRemainingTime(trialEnds, clockNow);
      const expiresSoon = trialEnds - clockNow <= 24 * 60 * 60 * 1000;
      return {
        href: '/subscriptions',
        tone: 'trial' as const,
        message: expiresSoon
          ? `⏰ Seu teste grátis acaba em ${detailed || 'menos de 1 dia'}! Continue Premium por apenas R$ 9,90/mês.`
          : detailed
            ? `Seu teste grátis acaba em ${detailed}. Garanta o Premium por apenas R$ 9,90/mês.`
            : 'Seu teste grátis está ativo. Premium por apenas R$ 9,90/mês.',
        cta: expiresSoon ? 'ASSINAR R$ 9,90' : 'ASSINE AGORA',
      };
    }

    const licenseExpired = user.isPremium && licenseEnds !== null && licenseEnds <= clockNow;
    return {
      href: '/subscriptions',
      tone: 'inactive' as const,
      message: licenseExpired
        ? 'Sua assinatura Premium venceu! Renove agora e continue aproveitando tudo.'
        : 'Desbloqueie radar, vídeos, eventos e muito mais. Premium por apenas R$ 9,90/mês.',
      cta: licenseExpired ? 'RENOVAR R$ 9,90' : 'ASSINAR R$ 9,90',
    };
  }, [clockNow, subscriptionsEnabled, trialEnds, licenseEnds, user]);

  const visibleExtraNavItems = useMemo(
    // Portugal fica sem "Ganhe dinheiro": a comissão de promotor é paga por Pix.
    () => extraNavItems.filter((item) => (subscriptionsEnabled || item.path !== '/subscriptions') && !(user?.dePortugal && item.path === '/ganhe')),
    [subscriptionsEnabled, user?.dePortugal]
  );

  const firstAccessChecklist = useMemo(() => {
    const steps = [
      {
        key: 'photo',
        title: '1. Foto de perfil',
        description: user?.avatar || !firstAccessFlow?.needsPhoto ? 'Concluida' : 'Envie sua foto principal',
        done: Boolean(user?.avatar || !firstAccessFlow?.needsPhoto),
        action: () => navigate('/profile?firstAccess=photo#profile-photo'),
        icon: Camera,
      },
      {
        key: 'post',
        title: '2. Primeira publicação',
        description: !firstAccessFlow?.needsPost ? 'Concluida' : 'Compartilhe seu primeiro post',
        done: Boolean(!firstAccessFlow?.needsPost),
        action: () => navigate('/feed?firstAccess=post'),
        icon: Send,
      },
    ];
    const completed = steps.filter((step) => step.done).length;
    const progress = Math.round((completed / steps.length) * 100);
    return { steps, completed, progress, remaining: steps.length - completed };
  }, [firstAccessFlow?.needsPhoto, firstAccessFlow?.needsPost, navigate, user?.avatar]);

  useEffect(() => {
    saveLastAuthRoute(`${location.pathname}${location.search}${location.hash}`);
  }, [location.hash, location.pathname, location.search]);

  useEffect(() => {
    const handleFlowChange = () => setFirstAccessFlowVersion((value) => value + 1);
    window.addEventListener('nosigilo:first-access-flow-changed', handleFlowChange as EventListener);
    return () => {
      window.removeEventListener('nosigilo:first-access-flow-changed', handleFlowChange as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const key = `nosigilo:first-access-flow:${user.id}`;
    if (firstAccessRewardSeenKey && localStorage.getItem(firstAccessRewardSeenKey) === '1') {
      setShowFirstAccessReward(false);
    }
    const raw = localStorage.getItem(key);
    if (!raw) {
      setFirstAccessFlow(null);
      return;
    }

    try {
      const flow = JSON.parse(raw) as { needsPhoto?: boolean; needsPost?: boolean };
      const nextFlow = { ...flow };
      if (nextFlow.needsPhoto && user.avatar) nextFlow.needsPhoto = false;
      setFirstAccessFlow(nextFlow);

      if (nextFlow.needsPhoto || nextFlow.needsPost) {
        localStorage.setItem(key, JSON.stringify(nextFlow));
        return;
      }

      localStorage.removeItem(key);
      setFirstAccessFlow(null);
      if (firstAccessRewardSeenKey && localStorage.getItem(firstAccessRewardSeenKey) !== '1') {
        // Marca como exibido para nunca mais reaparecer em novos acessos
        localStorage.setItem(firstAccessRewardSeenKey, '1');
        setShowFirstAccessReward(true);
      }
    } catch {
      localStorage.removeItem(key);
      setFirstAccessFlow(null);
    }
  }, [firstAccessFlowVersion, firstAccessRewardSeenKey, user?.avatar, user?.id]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const refreshUnreadSafe = async () => {
      try {
        // Contador leve, não a lista: isto roda a cada 20s para todo logado.
        const [notifs, chatUnread, supportUnread] = await Promise.all([
          notificationsService.getUnread(),
          chatService.getUnreadCount(),
          supportService.getUnreadCount().catch(() => ({ count: 0 })),
        ]);
        if (!cancelled) {
          setUnreadCount(notifs.count || 0);
          setUnreadMessagesCount(chatUnread.messagesCount || 0);
          setUnreadConversationsCount(chatUnread.conversationsCount || 0);
          setSupportUnreadCount(supportUnread.count || 0);
          setHasUnreadMatch(!!notifs.hasUnreadMatch);
        }
      } catch {}
    };
    void refreshUnreadSafe();
    const intervalId = window.setInterval(() => void refreshUnreadSafe(), 20000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshUnread();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('pageshow', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('pageshow', handleResume);
    };
  }, [refreshUnread, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    void syncPushSubscription().catch(() => {});
  }, [user?.id]);

  // O sino só zera o contador na tela. Antes ele também marcava TODAS como
  // lidas no servidor na hora do toque, e a lista, que carrega logo depois,
  // chegava com tudo já lido — o destaque de "nova" aparecia ou não conforme
  // quem ganhava a corrida. Quem marca no servidor agora é a própria tela de
  // notificações, depois de carregar a lista.
  const handleNotificationsBellClick = useCallback(() => {
    if (unreadCount <= 0) return;
    setUnreadCount(0);
    setHasUnreadMatch(false);
  }, [unreadCount]);

  useEffect(() => {
    if (!socket || !user) return;
    const handler = (n: any) => {
      const href = getNotificationHref(n);
      toast({
        title: String(n?.title || 'Nova notificação'),
        description: n?.description ? String(n.description) : undefined,
        action: (
          <ToastAction
            altText="Abrir"
            onClick={() => {
              if (n?.id) void notificationsService.markAsRead(String(n.id)).catch(() => {});
              setUnreadCount((c) => Math.max(0, c - 1));
              navigate(href || '/notifications');
            }}
          >
            Abrir
          </ToastAction>
        ),
      });
      setUnreadCount((c) => c + 1);
      if (n.type === 'profile.liked') setHasUnreadMatch(true);
    };
    const messageHandler = (msg: any) => {
      if (msg && msg.senderId !== user?.id) {
        setUnreadMessagesCount((c) => c + 1);
        // We don't easily know if it's a new conversation without state,
        // so we rely on the next refreshUnread poll (20s) for the conversation count.
      }
    };
    socket.on('notification.created', handler);
    socket.on('message.created', messageHandler);
    socket.on('message.new', messageHandler);
    return () => {
      socket.off('notification.created', handler);
      socket.off('message.created', messageHandler);
      socket.off('message.new', messageHandler);
    };
  }, [socket, toast, user?.id, navigate]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    const installedHandler = () => {
      setShowPwaInstallPrompt(false);
      setShowPwaInstallTutorial(false);
      setDeferredInstallPrompt(null);
    };
    window.addEventListener('appinstalled', installedHandler);
    return () => window.removeEventListener('appinstalled', installedHandler);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || (window.navigator as any)?.standalone === true;
    if (standalone) {
      setShowPwaInstallPrompt(false);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(PWA_INSTALL_DISMISS_KEY) === today) {
      setShowPwaInstallPrompt(false);
      return;
    }
    // Hora certa: só depois da pessoa curtir/comentar/conversar ou voltar
    // pela segunda vez no dia. Exceção: conta criada há menos de 3 dias. Quem
    // instala assina 4x mais (34,9% x 8,5%, out/2026), e quem não instala logo
    // no começo raramente volta para instalar depois.
    const contaNova = !!user?.trialStartedAt
      && Date.now() - new Date(user.trialStartedAt).getTime() < 3 * 24 * 60 * 60 * 1000;
    setShowPwaInstallPrompt(jaEngajou() || visitasHoje >= 2 || contaNova);
  }, [location.pathname, user?.trialStartedAt]);

  // Abriu pelo app instalado: marca a conta e paga os 20 tokens uma vez só.
  useEffect(() => {
    if (!appInstalado || !user?.id) return;
    const chave = `nosigilo:app-instalado-avisado:${user.id}`;
    try { if (localStorage.getItem(chave)) return; } catch { /* ok */ }
    void appService.registrarAppInstalado()
      .then((r) => {
        try { localStorage.setItem(chave, '1'); } catch { /* ok */ }
        if (r?.recompensado) {
          toast({
            title: `🎉 +${r.tokens} tokens por usar o app!`,
            description: 'Continue usando pelo aplicativo: é mais rápido e você recebe os avisos na hora.',
          });
        }
      })
      .catch(() => undefined);
  }, [appInstalado, user?.id, toast]);

  const dismissPwaInstallPrompt = () => {
    localStorage.setItem(PWA_INSTALL_DISMISS_KEY, new Date().toISOString().slice(0, 10));
    setShowPwaInstallPrompt(false);
  };

  const dismissPromoterBanner = () => {
    try { localStorage.setItem('nosigilo:promoter-banner-dismissed', new Date().toISOString()); } catch {}
    setPromoterBannerDismissed(true);
  };

  const dismissInterestsNudge = () => {
    localStorage.setItem(INTERESTS_NUDGE_DISMISS_KEY, new Date().toISOString().slice(0, 10));
    setInterestsNudgeDismissed(true);
  };

  // Usa pelo navegador há mais de uma semana: o item do menu fica destacado.
  // trialStartedAt é gravado no cadastro — serve como idade da conta.
  const noNavegadorHaSemanas =
    !appInstalado &&
    !!user?.trialStartedAt &&
    Date.now() - new Date(user.trialStartedAt).getTime() > 7 * 24 * 60 * 60 * 1000;

  const hasEmptyInterests =
    !interestsNudgeDismissed &&
    !!user &&
    !user.lookingFor?.length &&
    !user.fetiches?.length &&
    !user.intentions?.length;

  const handlePwaInstall = async () => {
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setShowPwaInstallPrompt(false);
          setShowPwaInstallTutorial(false);
          setDeferredInstallPrompt(null);
          return;
        }
      } catch {
        // O navegador pode cancelar ou recusar a instalação; o tutorial permanece aberto.
      }
      return;
    }
  };

  // min-h-[100svh] em vez de min-h-screen (100vh): no iOS o 100vh é a altura
  // COM a barra do Safari escondida, então a página fica mais alta que a área
  // visível e o fim dela (incluindo a navegação inferior) some atrás da barra.
  // O svh usa a menor altura possível — nada é cortado, e não há reflow quando
  // a barra do navegador aparece/some.
  return (
    <div className="min-h-[100svh] bg-background flex flex-col">
      <ViewportDebug /> {/* TEMPORÁRIO: só com ?debugvp=1 na URL */}
      {!pagando && (
        <>
          <LancamentoDaCasa /> {/* convite diário para a próxima noite d'A Casa */}
          <CasaAoVivoConvite /> {/* com a Casa aberta: "está ao vivo, quer entrar?" 1x por noite */}
          <FirstAccessTutorial />
        </>
      )}
      {/* Header */}
      {!isMobileReelsMaximized && (
      <header
        ref={cabecalhoRef}
        className={cn("sticky top-0 z-40 glass-strong border-b", isMobileChatRoute && isChatConvOpen && "hidden md:block")}
        // No app instalado do iPhone a barra de status fica por cima da tela:
        // sem este recuo o topo briga com o relógio e a bateria.
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="container mx-auto flex h-14 items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-4">
          <NavLink to="/feed" aria-label="Ir para o Feed" className="flex min-w-0 shrink-0 items-center gap-2">
            <BrandLogo
              size="sm"
              className="gap-2"
              markClassName="h-9 w-9 shadow-[0_0_18px_rgba(236,72,153,0.5)] sm:h-10 sm:w-10"
              textClassName="hidden sm:block truncate text-xl"
            />
          </NavLink>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
            <TokenBadge />
            <NavLink to="/notifications" onClick={handleNotificationsBellClick} aria-label="Notificações">
              {/* 44px de área de toque no mobile (era 36px); o ícone
                  (h-4.5) e o badge não mudam de tamanho, só o botão. */}
              <Button variant="ghost" size="icon" tabIndex={-1} aria-hidden="true" className="relative h-11 w-11 rounded-full sm:h-10 sm:w-10">
                <Bell className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                {unreadCount > 0 ? (
                  <span className="absolute right-0.5 top-0.5 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground sm:right-1 sm:top-1 sm:min-w-5 sm:h-5 sm:text-xs">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                ) : null}
              </Button>
            </NavLink>

            {/* Tema e Divulgar seguem no topo só a partir de md: no mobile
                (393px) esses dois somavam a 9 controles na mesma faixa —
                foram para o menu do avatar, junto com Radar/Eventos/Planos/Sair. */}
            <Button
              variant="ghost"
              size="icon"
              className="hidden h-9 w-9 rounded-full sm:h-10 sm:w-10 md:inline-flex"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              title={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
            >
              {theme === 'dark'
                ? <Sun className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-amber-400" />
                : <Moon className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              }
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="hidden h-9 w-9 rounded-full sm:h-10 sm:w-10 md:inline-flex"
              onClick={() => setRadarSheetOpen(true)}
              aria-label="Divulgar: ativar radar ou criar evento"
              title="Divulgar (Radar / Evento)"
            >
              <Plus className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </Button>

            {accessCountdown && (
              <NavLink to={accessCountdown.href} className="hidden min-w-0 shrink sm:block">
                <Badge
                  className={cn(
                    'max-w-[112px] truncate rounded-full px-2 py-1 text-[11px] md:max-w-[152px] lg:max-w-[180px] lg:px-3 xl:max-w-none',
                    accessCountdown.tone === 'danger'
                      ? 'bg-destructive text-destructive-foreground'
                      : accessCountdown.tone === 'premium'
                        ? 'border border-gold/30 bg-gold/15 text-gold-text'
                        : 'bg-secondary text-secondary-foreground'
                  )}
                  title={accessCountdown.title}
                >
                  {accessCountdown.label}
                </Badge>
              </NavLink>
            )}

            {/* Desktop: avatar continua um link direto — a sidebar já cobre
                Radar/Eventos/Planos/Configurações/Sair, então não precisa de menu aqui. */}
            <NavLink to="/profile" className="hidden shrink-0 items-center gap-2 md:flex">
              <div
                className={cn(
                  'rounded-full transition-all',
                  hasPremiumAccess(user)
                    ? 'bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-500 p-[3px] shadow-[0_0_0_1px_rgba(251,191,36,0.35),0_10px_24px_rgba(245,158,11,0.28)]'
                    : ''
                )}
              >
                <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-secondary sm:h-9 sm:w-9">
                  {user?.avatar ? (
                    <img src={urlMiniatura(resolveServerUrl(user.avatar), 120)} alt={user.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                      <User className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                    </div>
                  )}
                </div>
              </div>
            </NavLink>

            {/* Mobile: o avatar abre o menu da conta em vez de navegar direto.
                Era o 9º controle de uma fileira de 36×36 — agora concentra
                tema, divulgar, radar, eventos, planos e sair num só lugar,
                com itens de tamanho cheio em vez de ícones espremidos. */}
            {/* modal={false}: o menu "modal" travava a rolagem da página ao abrir;
                com a página rolada, o cabeçalho sumia e o menu abria cortado no
                topo, com a tela presa. Sem trava, ele abre inteiro sob a foto. */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  // O avatar visível continua 32px (h-8 w-8, igual antes) — o
                  // botão que o envolve ganha 44×44 de área de toque via
                  // padding, sem alterar o tamanho aparente do círculo.
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full md:hidden"
                  aria-label="Menu da conta"
                >
                  <div
                    className={cn(
                      'rounded-full transition-all',
                      hasPremiumAccess(user)
                        ? 'bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-500 p-[3px] shadow-[0_0_0_1px_rgba(251,191,36,0.35),0_10px_24px_rgba(245,158,11,0.28)]'
                        : ''
                    )}
                  >
                    <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-secondary">
                      {user?.avatar ? (
                        <img src={urlMiniatura(resolveServerUrl(user.avatar), 120)} alt={user.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                          <User className="h-4.5 w-4.5" />
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="w-64 max-h-[calc(100dvh-5rem)] overflow-y-auto">
                <DropdownMenuLabel className="truncate">{user?.name || 'Minha conta'}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* É o item mais procurado do menu (o suporte repete "onde vejo
                    meu perfil?"): fonte maior, negrito e cor da marca. */}
                <DropdownMenuItem
                  onClick={() => navigate('/profile')}
                  className="my-1 rounded-lg bg-primary/10 py-2.5 text-base font-bold text-brand-pink focus:bg-primary/20 focus:text-brand-pink"
                >
                  <User className="mr-2 h-5 w-5" />
                  Meu perfil
                  <ChevronRight className="ml-auto h-4 w-4 opacity-70" />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={toggleTheme}>
                  {theme === 'dark'
                    ? <Sun className="mr-2 h-4 w-4 text-amber-400" />
                    : <Moon className="mr-2 h-4 w-4" />
                  }
                  {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setRadarSheetOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Divulgar (Radar / Evento)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/radar')}>
                  <Radio className="mr-2 h-4 w-4 text-rose-500" />
                  Radar
                </DropdownMenuItem>
                {planosNoMenu() && (
                  <DropdownMenuItem onClick={() => navigate('/planos')}>
                    <CalendarHeart className="mr-2 h-4 w-4 text-pink-500" />
                    Encontros do fim de semana
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => navigate('/events')}>
                  <Calendar className="mr-2 h-4 w-4 text-amber-500" />
                  Eventos
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/casa')}>
                  <Martini className="mr-2 h-4 w-4 text-fuchsia-500" />
                  A Casa 🔥
                </DropdownMenuItem>
                {/* Convites (30/11/2026): no celular só existia pelo menu lateral do
                    computador; cliente procurou aqui e não achou. */}
                <DropdownMenuItem onClick={() => navigate('/invites')}>
                  <UserPlus className="mr-2 h-4 w-4 text-emerald-500" />
                  Gerar/Gerenciar convites
                </DropdownMenuItem>
                {/* No mobile o "Ganhe $" da barra de baixo dá lugar à Casa durante a
                    contagem/noite; aqui o painel do promotor fica sempre acessível. */}
                {!user?.dePortugal && (
                  <DropdownMenuItem onClick={() => navigate(user?.isPromoter ? '/promoter' : '/ganhe')}>
                    <BadgeDollarSign className="mr-2 h-4 w-4 text-amber-500" />
                    Ganhe dinheiro 💰
                  </DropdownMenuItem>
                )}
                {subscriptionsEnabled ? (
                  <DropdownMenuItem onClick={() => navigate('/subscriptions')}>
                    <Crown className="mr-2 h-4 w-4 text-gold" />
                    Planos
                    {!hasPremiumAccess(user) ? (
                      <span className="ml-auto h-2 w-2 rounded-full bg-destructive" />
                    ) : null}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => window.open('https://www.instagram.com/nosigilo.net/', '_blank', 'noopener,noreferrer')}>
                  <Camera className="mr-2 h-4 w-4 text-pink-500" />
                  Siga no Instagram
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setLogoutConfirmOpen(true)}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      )}

      <div className="flex flex-1 min-h-0">
        <aside className="hidden md:flex w-64 border-r glass flex-col p-4 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto">
          <nav className="flex-1 space-y-1">
            {navItems.filter((item) => item.path !== '/planos' || planosNoMenu()).map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={(e) => {
                    if (location.pathname === item.path) {
                      e.preventDefault();
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg transition-all relative",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                  )}
                >
                  <item.icon className={cn("w-5 h-5", !isActive && (item as any).accentClass)} />
                  <span className="font-medium">{item.label}</span>
                  {item.path === '/match' && hasUnreadMatch && (
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-destructive animate-pulse" />
                  )}
                  {item.path === '/chat' && unreadMessagesCount > 0 && (
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 min-w-[1.25rem] h-5 px-1 flex items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </NavLink>
              );
            })}

            <div className="border-t my-3" />

            {/* Os dois botões de divulgação vão para o fim: numa tela de notebook
                (768px de altura) eles empurravam Buscar, Vídeos e Suporte para fora
                da área visível. Só muda a ordem aqui, no menu lateral do computador. */}
            {(() => {
              const divulgacao = ['/invites', '/ganhe'];
              const itemExtra = (item: (typeof visibleExtraNavItems)[number]) => {
              const isActive = location.pathname === item.path;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg transition-all relative",
                    item.highlight && !isActive && "bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90",
                    item.highlight && isActive && "bg-primary text-primary-foreground shadow-glow",
                    !item.highlight &&
                      (isActive
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary")
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="font-medium">{item.label}</span>
                  {item.highlight ? (
                    <Badge className={cn("ml-auto text-[10px]", isActive ? "bg-white/15 text-white" : "bg-white/20 text-white")}>
                      Novo
                    </Badge>
                  ) : null}
                </NavLink>
              );
            };
              return (
                <>
                  {visibleExtraNavItems.filter((i) => !divulgacao.includes(i.path)).map(itemExtra)}

            {/* Suporte — mesmo estilo dos itens acima, mas abre o chat direto
                em vez de navegar (não tem rota própria). */}
            <button
              type="button"
              onClick={() => { setSupportOpen(true); setSupportUnreadCount(0); }}
              className="relative flex w-full items-center gap-3 rounded-lg px-4 py-3 [@media(max-height:900px)]:py-1.5 text-left text-muted-foreground transition-all hover:bg-secondary hover:text-foreground"
            >
              <LifeBuoy className="h-5 w-5" />
              <span className="font-medium">Suporte</span>
              {supportUnreadCount > 0 && (
                <span className="absolute right-4 top-1/2 -translate-y-1/2 min-w-[1.25rem] h-5 px-1 flex items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
                  {supportUnreadCount > 99 ? '99+' : supportUnreadCount}
                </span>
              )}
            </button>
                  {visibleExtraNavItems.filter((i) => divulgacao.includes(i.path)).map(itemExtra)}
                </>
              );
            })()}
          </nav>

          <div className="border-t pt-4 space-y-1">
            {user?.isAdmin && (
              <NavLink
                to="/admin"
                className={cn(
                  "flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg transition-colors",
                  location.pathname === "/admin"
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                )}
              >
                <Shield className="w-5 h-5" />
                <span className="font-medium">Admin</span>
                <Badge className="ml-auto bg-destructive text-xs">Admin</Badge>
              </NavLink>
            )}

            {!appInstalado && (
              <button
                type="button"
                onClick={() => setShowPwaInstallTutorial(true)}
                className={cn(
                  'w-full flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg transition-colors',
                  noNavegadorHaSemanas
                    ? 'bg-primary/10 text-primary hover:bg-primary/15'
                    : 'text-muted-foreground hover:text-primary hover:bg-primary/10'
                )}
              >
                <Smartphone className="w-5 h-5" />
                <span className="font-medium">Instalar o app</span>
                <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                  +20 tokens
                </span>
              </button>
            )}

            <NavLink
              to="/settings"
              className={cn(
                "flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg transition-colors",
                location.pathname === "/settings"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              )}
            >
              <Settings className="w-5 h-5" />
              <span className="font-medium">Configurações</span>
            </NavLink>

            <button
              onClick={() => setLogoutConfirmOpen(true)}
              className="w-full flex items-center gap-3 px-4 py-3 [@media(max-height:900px)]:py-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <LogOut className="w-5 h-5" />
              <span className="font-medium">Sair</span>
            </button>
          </div>
        </aside>

        <main
          className={cn(
            'flex-1 min-w-0 px-3 py-3 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:py-6 md:pb-6',
            isMobileChatRoute && 'overflow-hidden px-0 py-0 pb-0 sm:px-0 sm:py-0',
            isMobileReelsRoute && 'overflow-hidden px-0 py-0 pb-0 sm:px-0 sm:py-0'
          )}
        >
          {/* Fila de prioridade dos avisos do topo do feed: instalar app,
              pílula de assinante, "ative notificações" e o card de saudação
              (os dois últimos vivem dentro do próprio <Outlet/>, em
              Feed.tsx) competiam pelo mesmo espaço e apareciam todos juntos.
              O provider é o estado compartilhado que decide qual aparece. */}
          <FeedBannerQueueProvider>
          <div className={cn('mx-auto w-full max-w-6xl', (isMobileChatRoute || isMobileReelsRoute) && 'max-w-none h-full')}>
            {!isMobileChatRoute && accessBanner && !bannerDismissed ? (
              <div className="mb-4">
                <div
                  className={cn(
                    'relative flex w-full flex-col gap-3 rounded-2xl px-4 py-3 text-white shadow-[0_14px_40px_rgba(91,33,182,0.18)] sm:flex-row sm:items-center sm:justify-between',
                    accessBanner.tone === 'trial'
                      ? 'bg-[linear-gradient(90deg,hsl(273_51%_43%),hsl(267_48%_41%))]'
                      : 'bg-[linear-gradient(90deg,hsl(355_78%_56%),hsl(8_84%_58%))]'
                  )}
                >
                  <span className="min-w-0 text-sm sm:text-base">{accessBanner.message}</span>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSubscribeModal(true)}
                      className="rounded-lg border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-white transition hover:bg-white/25"
                    >
                      {accessBanner.cta}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInviteModal(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-white/40 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 transition hover:bg-white/20"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      Convidar 3 amigos
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar aviso"
                    onClick={() => {
                      setBannerDismissed(true);
                      sessionStorage.setItem('nosigilo:banner-dismissed', '1');
                    }}
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-white/70 transition hover:bg-white/25 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
            {user?.adminPrecisaAutenticador && (
              <div className="mb-4 rounded-2xl border border-amber-400/50 bg-amber-50 p-4 dark:bg-amber-950/30">
                <p className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200"><Shield className="h-5 w-5" /> Painel de admin bloqueado até ativar o autenticador</p>
                <p className="mt-1 text-sm text-amber-900/80 dark:text-amber-100/80">
                  Conta de administrador agora entra com senha e com o código de um aplicativo autenticador. Saia e entre de novo para configurar: leva um minuto.
                </p>
                <Button size="sm" className="mt-3" onClick={() => { logout(); navigate('/login'); }}>Sair e configurar</Button>
              </div>
            )}
            <BannerSlot id="pwa-install" priority={ehIos ? 20 : 30} eligible={!isMobileChatRoute && !isMobileReelsRoute && !isCasaRoute && !isPlanosRoute && showPwaInstallPrompt}>
              <div className="mb-4">
                <div className="rounded-2xl border border-primary/25 bg-primary/10 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-primary">Instale o app e ganhe 20 tokens 🎁</p>
                      <p className="text-sm text-muted-foreground">
                        {noNavegadorDoInstagram
                          ? `Você está no navegador do Instagram. Abra no ${ehIos ? 'Safari' : 'Chrome'} para instalar: recebe aviso de mensagem na hora e ganha 20 tokens.`
                          : ehIos
                          ? 'Abre direto da tela de início, carrega mais rápido e você ganha 20 tokens na primeira vez que entrar pelo app.'
                          : 'Receba aviso de mensagem nova na hora, abra mais rápido e ganhe 20 tokens na primeira vez que entrar pelo app.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={dismissPwaInstallPrompt}>
                        Agora não
                      </Button>
                      <Button type="button" size="sm" className="bg-gradient-primary hover:opacity-90" onClick={() => setShowPwaInstallTutorial(true)}>
                        Ver como instalar
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </BannerSlot>

            <BannerSlot id="interests-nudge" priority={25} eligible={!isMobileChatRoute && !isMobileReelsRoute && !isCasaRoute && !isPlanosRoute && hasEmptyInterests}>
              <div className="mb-4">
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-semibold text-amber-500">✨ Complete seu perfil</p>
                      <p className="text-sm text-muted-foreground">
                        Preencha seus interesses e fetiches para aparecer nos resultados certos e encontrar perfis compatíveis.
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={dismissInterestsNudge}>
                        Agora não
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="bg-amber-500 text-white hover:bg-amber-600"
                        onClick={() => { navigate('/settings?tab=interesses'); dismissInterestsNudge(); }}
                      >
                        Preencher interesses
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </BannerSlot>
            {/* Mulher sem verificação: convite em destaque (vence a fila). */}
            <BannerSlot
              id="verificacao-mulher"
              priority={5}
              eligible={!isMobileChatRoute && !location.pathname.startsWith('/chat') && !location.pathname.startsWith('/reels') && avisoVerificacaoVisivel}
            >
              <div className="mb-4">
                {/* Tela baixa (iPhone SE, 667px): versão compacta, sem o texto do meio. Antes
                    o aviso empurrava os botões de curtir/passar do Match para baixo do menu. */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-pink-600 via-fuchsia-600 to-sky-600 p-4 text-white shadow-[0_8px_28px_rgba(219,39,119,0.35)] [@media(max-height:760px)]:p-3">
                  <button
                    type="button"
                    aria-label="Fechar aviso"
                    onClick={() => {
                      setVerificacaoFechadaHoje(true);
                      try { localStorage.setItem('nosigilo:verificacao-fechada', new Date().toDateString()); } catch { /* fecha só agora */ }
                    }}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white/80 hover:bg-white/25"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <p className="pr-8 text-base font-bold [@media(max-height:760px)]:text-sm">💖 Para mulheres, o NoSigilo é grátis para sempre</p>
                  <p className="mt-0.5 pr-6 text-sm text-white/90 [@media(max-height:760px)]:hidden">
                    Verifique seu perfil com uma selfie e ganhe acesso vitalício e o selo de <strong>Verificada</strong> no seu perfil.
                  </p>
                  <button
                    type="button"
                    onClick={() => setVerificacaoAberta(true)}
                    className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-bold text-pink-600 shadow hover:bg-white/90 [@media(max-height:760px)]:mt-2 [@media(max-height:760px)]:py-1.5"
                  >
                    Verificar meu perfil
                  </button>
                </div>
              </div>
            </BannerSlot>
            <Dialog open={verificacaoAberta} onOpenChange={setVerificacaoAberta}>
              <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Verificar meu perfil</DialogTitle>
                  <DialogDescription>Acesso grátis para sempre e selo de Verificada.</DialogDescription>
                </DialogHeader>
                <VerificacaoPerfil onMudou={() => void refreshUserFromServer()} />
              </DialogContent>
            </Dialog>
            <BannerSlot
              id="subscription-countdown"
              priority={10}
              // Só na reta final (7 dias ou menos): antes disso o aviso vira
              // paisagem e deixa de funcionar quando realmente importa.
              eligible={!isMobileChatRoute && !contagemFechadaHoje && !location.pathname.startsWith('/reels') && !location.pathname.startsWith('/chat') && (accessCountdown?.tone === 'premium' || accessCountdown?.tone === 'danger') && !!accessCountdown?.naSemanaFinal && !bannerDismissed}
            >
              <div className="mb-4">
                {/* Era 11px em --gold (3,63:1 sobre o próprio fundo) — a
                    mensagem que evita cancelamento era a menos legível do
                    app. Agora 14px em --gold-text (mais escuro no tema
                    claro) e com um botão de renovar ao lado. */}
                {/* No dia do vencimento (22/12/2026): cartão com o motivo e o preço, já no Pix. */}
                {user?.avisoRenovacao && accessCountdown?.venceHoje ? (
                  <div className="flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/15 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-destructive">Seu Premium vence hoje ⏳</p>
                      <p className="mt-0.5 text-sm">Renove no Pix em 1 minuto e continue conversando sem parar.</p>
                      <NavLink to="/subscriptions?metodo=pix" className="mt-2 inline-flex h-10 items-center rounded-full bg-destructive px-4 text-sm font-semibold text-white hover:opacity-90">
                        Renovar por R$ 9,90
                      </NavLink>
                    </div>
                    <button
                      type="button"
                      aria-label="Fechar aviso"
                      onClick={() => {
                        setContagemFechadaHoje(true);
                        try { localStorage.setItem('nosigilo:contagem-fechada', new Date().toDateString()); } catch { /* sem storage: fecha só agora */ }
                      }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-destructive hover:bg-destructive/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                <>
                {/* No celular, uma linha só (texto curto); a frase inteira fica do sm para cima.
                    Renovar e fechar com 36 px de altura, fáceis de tocar. */}
                <div className={cn(
                  'flex max-w-full items-center gap-1.5 rounded-full border py-1 pl-3 pr-1 sm:gap-2',
                  accessCountdown?.ultimasHoras
                    ? 'border-destructive/40 bg-destructive/15'
                    : 'border-gold/30 bg-gold/15'
                )}>
                  <NavLink
                    to="/subscriptions"
                    className={cn('min-w-0 flex-1 text-sm font-medium', accessCountdown?.ultimasHoras ? 'text-destructive' : 'text-gold-text')}
                    title={accessCountdown?.title}
                  >
                    <span className="block truncate sm:hidden">⏳ Assinatura acaba em <span className="font-bold">{String(accessCountdown?.curta || accessCountdown?.contagem || '').replace(/^(\d+d \d+h) \d+m$/, '$1')}</span></span>
                    <span className="hidden sm:inline">⏳ Faltam <span className="font-bold">{accessCountdown?.contagem}</span> para acabar sua assinatura</span>
                  </NavLink>
                  <NavLink
                    to="/subscriptions"
                    className={cn(
                      'flex h-9 shrink-0 items-center rounded-full px-3 text-xs font-semibold transition-opacity hover:opacity-90',
                      accessCountdown?.ultimasHoras ? 'bg-destructive text-white' : 'bg-gold text-black/80'
                    )}
                  >
                    Renovar<span className="hidden min-[400px]:inline">&nbsp;agora</span>
                  </NavLink>
                  <button
                    type="button"
                    aria-label="Fechar aviso"
                    onClick={() => {
                      setContagemFechadaHoje(true);
                      try { localStorage.setItem('nosigilo:contagem-fechada', new Date().toDateString()); } catch { /* sem storage: fecha só agora */ }
                    }}
                    className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', accessCountdown?.ultimasHoras ? 'text-destructive hover:bg-destructive/10' : 'text-gold-text hover:bg-gold/20')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                </>
                )}
              </div>
            </BannerSlot>
            {false && !isMobileChatRoute && !promoterBannerDismissed && location.pathname !== '/ganhe' && location.pathname !== '/promoter' && location.pathname !== '/match' && (
              <div className="mb-4">
                <div className="relative flex items-center justify-between gap-2 rounded-2xl px-4 py-3 bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 text-white shadow-[0_8px_24px_rgba(16,185,129,0.25)]">
                  <button
                    type="button"
                    onClick={() => navigate(user?.isPromoter ? '/promoter' : '/ganhe')}
                    className="flex flex-1 items-center gap-2.5 min-w-0 text-left transition-opacity hover:opacity-95"
                  >
                    <span className="text-xl shrink-0">💰</span>
                    <p className="text-sm font-semibold leading-tight">
                      {user?.isPromoter
                        ? 'Acessar área do promotor'
                        : 'Ganhe até R$1.980/mês indicando a plataforma — 100% grátis'}
                    </p>
                    <span className="ml-1 shrink-0 text-xs font-bold text-yellow-300 whitespace-nowrap">
                      {user?.isPromoter ? 'Ver painel →' : 'Saiba como →'}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Dispensar"
                    onClick={dismissPromoterBanner}
                    className="shrink-0 flex h-6 w-6 items-center justify-center rounded-full bg-black/20 text-white/80 transition hover:bg-black/40 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
            {!isMobileChatRoute && !isMobileReelsRoute && showFirstAccessReward ? (
              <div className="mb-4">
                <div className="relative overflow-hidden rounded-2xl border border-emerald-300/40 bg-gradient-to-r from-emerald-500/12 via-lime-400/10 to-amber-400/12 p-4 shadow-[0_18px_48px_rgba(16,185,129,0.12)]">
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirstAccessReward(false);
                    }}
                    className="absolute right-3 top-3 rounded-full p-1 text-muted-foreground transition hover:bg-background/70 hover:text-foreground"
                    aria-label="Fechar conquista"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="flex flex-col gap-3 pr-8 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg">
                        <PartyPopper className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">Perfil liberado</p>
                        <h2 className="text-lg font-bold sm:text-xl">100% pronto. Seu perfil já estreou do jeito certo.</h2>
                        <p className="text-sm text-muted-foreground">
                          Foto principal e primeira publicação concluídas. Agora é só aproveitar a rede com mais destaque e contexto.
                        </p>
                      </div>
                    </div>
                    <Badge className="w-fit rounded-full bg-emerald-600 px-3 py-1 text-white">Conquista desbloqueada</Badge>
                  </div>
                </div>
              </div>
            ) : null}
            {/* Banner "Jornada premium de primeiro acesso" ocultado a pedido —
                poluía a tela do usuário novo. Para reativar, remova o `false &&`. */}
            {false && !isMobileChatRoute && user?.id && firstAccessFlow && (firstAccessFlow.needsPhoto || firstAccessFlow.needsPost) ? (
              <div className="mb-4">
                <div className="overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/12 via-rose-500/10 to-orange-400/10 p-4 shadow-[0_12px_40px_rgba(236,72,153,0.08)]">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-primary">Jornada premium de primeiro acesso</p>
                      <h2 className="text-lg font-bold sm:text-xl">
                        {firstAccessChecklist.progress}% pronto. Seu perfil está quase pronto para chamar mais atenção.
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {firstAccessChecklist.remaining === 2
                          ? 'Comece pela foto principal e depois faça sua primeira publicação.'
                          : 'Falta só mais um passo para liberar sua estreia completa na rede.'}
                      </p>
                      <div className="mt-3 flex items-center gap-3">
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/60 sm:max-w-xs">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-primary via-rose-500 to-orange-400 transition-all duration-500"
                            style={{ width: `${firstAccessChecklist.progress}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                          {firstAccessChecklist.completed}/2 concluidos
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      {firstAccessChecklist.steps.map((step) => (
                        <button
                          key={step.key}
                          type="button"
                          onClick={step.action}
                          className={cn(
                            'flex items-center gap-3 rounded-xl border bg-background/80 px-4 py-3 text-left transition hover:bg-background',
                            step.done && 'border-emerald-300/60 bg-emerald-50/70'
                          )}
                        >
                          {step.done ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          ) : (
                            <Circle className="h-5 w-5 text-primary" />
                          )}
                          <div>
                            <div className="text-sm font-medium">{step.title}</div>
                            <div className="text-xs text-muted-foreground">{step.description}</div>
                          </div>
                          <step.icon className="ml-1 h-4 w-4 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
            <Suspense
              fallback={
                <div className="flex min-h-[50vh] w-full items-center justify-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
                </div>
              }
            >
              {!isMobileReelsRoute && !isPlanosRoute && <CasaAbertaBanner />}
              <Outlet />
            </Suspense>
            <PhotoGateOverlay pathname={location.pathname} />
            {!pagando && <ChamadaDaReserva casaAberta={casaAberta} pathname={location.pathname} />}
            {!pagando && <AvaliacaoAoSairDaCasa pathname={location.pathname} />}
            {/* Admin fica de fora: precisa de print e DevTools para corrigir contas. */}
            {!user?.isAdmin && <ScreenGuard />}
            {!pagando && <><RadarNightPrompt /><NotaDoApp /></>}
            <SubscribeModal open={showSubscribeModal} onClose={() => setShowSubscribeModal(false)} />
            <OfertaPixAposCartao />
            <SupportChatDialog open={supportOpen} onClose={() => setSupportOpen(false)} />
            <InviteModal open={showInviteModal} onClose={() => setShowInviteModal(false)} />
            <PwaInstallTutorial open={showPwaInstallTutorial} onOpenChange={setShowPwaInstallTutorial}
              onInstall={deferredInstallPrompt ? handlePwaInstall : undefined} />

            {/* "Sair" era um clique só, sem confirmação, a 42px do avatar —
                erro de toque comum. Vale para o menu do avatar (mobile) e a
                sidebar (desktop). */}
            <AlertDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Sair da conta?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Você vai precisar entrar novamente com seu e-mail e senha para continuar usando o NoSigilo.net.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => { setLogoutConfirmOpen(false); logout(); }}
                  >
                    Sair
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          </FeedBannerQueueProvider>
        </main>
      </div>

      {/* N'A Casa ninguém é interrompido: as perguntas do dia esperam a pessoa sair de lá. */}
      {!pagando && !/^\/casa(\/|$)/.test(location.pathname) && (
        <>
          <WeekendAdventureModal />
          <DailyAvailabilityModal />
        </>
      )}
      {!pagando && <><OnboardingModal /><CityRequiredModal /><PrimeirosPassos /></>}
      <nav ref={menuBaixoRef} data-menu-baixo data-compacto={menuCompacto ? '' : undefined} className={cn(
        // fixed (e não sticky): o sticky depende da altura do container bater
        // com a área visível, e no iOS essa altura muda sozinha conforme a barra
        // do Safari aparece/some — quando não bate, a barra de navegação fica
        // atrás da barra do navegador. O fixed ancora na viewport e independe
        // desse cálculo. O espaço para ela já está reservado no <main> abaixo
        // (pb-[calc(5.5rem+safe-area)]); Chat e Reels descontam a altura dela
        // por conta própria, então não são afetados.
        // Barra flutuante (estilo Instagram), destacada da borda inferior em vez
        // de colada nela. Encostada no fim da tela, ela disputa espaço com a
        // barra do Safari, que aparece/some durante a rolagem e a cortava. Com a
        // margem, sobra folga justamente onde essa interferência acontece.
        // A área segura entra no `bottom` (e não como padding), assim a barra
        // inteira sobe acima do indicador de home.
        // Sem backdrop-blur de propósito: desfocar um elemento fixo sobre
        // conteúdo em movimento faz o Safari recalcular o embaçado a cada quadro
        // e falhar durante a rolagem.
        // 01/12/2026 (iPhone/Safari): a barra aparecia no meio da tela ao rolar.
        // O Safari se perde quando um elemento fixo muda de tamanho/posição
        // durante a rolagem com inércia (o modo compacto mexia no left/right da
        // própria barra). Agora a caixa fixa nunca muda de geometria (largura
        // toda, camada própria com translateZ) e quem encolhe é o miolo, por
        // padding. Cliques passam pelas laterais vazias (pointer-events-none).
        "pointer-events-none fixed inset-x-0 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] z-40 [-webkit-backface-visibility:hidden] [transform:translate3d(0,0,0)] transition-[padding] duration-300 ease-out md:hidden",
        menuCompacto ? "px-10" : "px-3",
        shouldHideMobileNav && "hidden"
      )}>
        {/* px-2 (era px-1): com os cantos arredondados da barra flutuante, os
            itens das pontas encostariam na curva. */}
        <div className={cn("pointer-events-auto flex items-center justify-around border bg-background px-2 shadow-lg transition-[height,border-radius] duration-300 ease-out", menuCompacto ? "h-11 rounded-full" : "h-14 rounded-2xl")}>
          {mobileNavItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Fragment key={item.path}>
                <NavLink
                  to={item.path}
                  onClick={(e) => {
                    if (location.pathname === item.path) {
                      e.preventDefault();
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={cn(
                    "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 transition-colors",
                    isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <item.icon className={cn("h-4.5 w-4.5", isActive && "animate-scale-in")} />
                  <span className="max-w-full truncate text-[10.5px] leading-4 min-[400px]:text-xs">{item.label}</span>
                  {item.path === '/match' && hasUnreadMatch && (
                    <span className="absolute right-4 top-1.5 h-2 w-2 rounded-full bg-destructive animate-pulse" />
                  )}
                  {item.path === '/chat' && unreadMessagesCount > 0 && (
                    <span className="absolute right-2.5 top-0.5 flex h-4.5 min-w-[1.1rem] items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-[10px] font-bold text-white">
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </NavLink>
              </Fragment>
            );
          })}
          <NavLink
            to="/videos"
            className={({ isActive }) => cn(
              "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 transition-colors",
              isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Clapperboard className="h-4.5 w-4.5" />
            <span className="max-w-full truncate text-[10.5px] leading-4 min-[400px]:text-xs">Vídeos</span>
          </NavLink>
          {/* Atalho para promotor/convites — no desktop fica na sidebar; no mobile
              precisa de uma entrada fixa. Vai ao painel se já for promotor, senão
              à landing de ativação. */}
          {casaAberta ? (
            <NavLink
              to="/casa"
              className={({ isActive }) => cn(
                "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 font-bold transition-colors",
                isActive ? "text-rose-400" : "text-rose-500"
              )}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-rose-500/40" />
                <span className="relative text-base leading-none">🔥</span>
              </span>
              <span className="max-w-full truncate text-[10.5px] leading-4 min-[400px]:text-xs">A Casa</span>
              <span className="absolute -top-1 right-1 rounded-full bg-rose-600 px-1 text-[8px] font-bold uppercase text-white">ao vivo</span>
            </NavLink>
          ) : contagemCasa ? (
            <NavLink
              to="/casa"
              className={({ isActive }) => cn(
                "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 font-bold transition-colors",
                isActive ? "text-fuchsia-400" : "text-fuchsia-500"
              )}
            >
              <span className="relative text-base leading-none">🔥</span>
              <span className="max-w-full truncate text-[10.5px] leading-4 min-[400px]:text-xs">A Casa</span>
              <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 animate-pulse whitespace-nowrap rounded-full bg-gradient-to-r from-fuchsia-600 to-rose-600 px-1.5 text-[9px] font-black text-white shadow">⏳ {contagemCasa}</span>
            </NavLink>
          ) : user?.dePortugal ? (
            // Portugal: no lugar do "Ganhe $", A Casa.
            <NavLink
              to="/casa"
              className={({ isActive }) => cn(
                "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 transition-colors",
                isActive ? "text-fuchsia-400" : "text-fuchsia-500/80 hover:text-fuchsia-500"
              )}
            >
              <span className="relative text-base leading-none">🔥</span>
              <span className="max-w-full truncate text-[10.5px] leading-4 min-[400px]:text-xs">A Casa</span>
            </NavLink>
          ) : (
          <NavLink
            to={user?.isPromoter ? '/promoter' : '/ganhe'}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 min-[400px]:px-2 transition-colors",
              (location.pathname === '/promoter' || location.pathname === '/ganhe' || location.pathname === '/invites')
                ? "text-amber-500"
                : "text-amber-500/80 hover:text-amber-500"
            )}
          >
            <BadgeDollarSign className="h-4.5 w-4.5" />
            <span className="max-w-full truncate text-[10.5px] leading-4 tracking-tight min-[400px]:text-xs min-[400px]:tracking-normal">Ganhe $</span>
          </NavLink>
          )}
        </div>
      </nav>

      {/* Folha de ação do botão central: Ativar Radar ou Criar Evento */}
      <Dialog open={radarSheetOpen} onOpenChange={setRadarSheetOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Atalhos rápidos</DialogTitle>
            <DialogDescription>
              Divulgue-se para perfis compatíveis, crie eventos ou veja seus amigos.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <button
              type="button"
              onClick={() => { setRadarSheetOpen(false); navigate('/radar'); }}
              className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-left transition-colors hover:bg-primary/10"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Radio className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold">Ativar Radar</span>
                <span className="block text-xs text-muted-foreground">Avise que você está disponível agora na sua região.</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => { setRadarSheetOpen(false); navigate('/friends'); }}
              className="flex items-start gap-3 rounded-xl border border-sky-400/25 bg-sky-400/5 p-4 text-left transition-colors hover:bg-sky-400/10"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-400/15 text-sky-400">
                <Users className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold">Amigos</span>
                <span className="block text-xs text-muted-foreground">Veja sua lista de amigos e os perfis que viraram match.</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => { setRadarSheetOpen(false); navigate('/events'); }}
              className="flex items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-left transition-colors hover:bg-amber-400/10"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-500">
                <Calendar className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold">Criar Evento</span>
                <span className="block text-xs text-muted-foreground">Divulgue um encontro, festa ou viagem para a comunidade.</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRadarSheetOpen(false);
                startFirstAccessTutorial();
              }}
              className="flex items-start gap-3 rounded-xl border border-rose-400/25 bg-rose-400/5 p-4 text-left transition-colors hover:bg-rose-400/10"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-400/15 text-rose-400">
                <Sparkles className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold">Conheça a plataforma</span>
                <span className="block text-xs text-muted-foreground">Veja de novo tudo o que você pode fazer no NoSigilo.</span>
              </span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
