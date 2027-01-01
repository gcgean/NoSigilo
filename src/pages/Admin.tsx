import CotacaoEuro from '@/components/admin/CotacaoEuro';
import NaoCarregou, { numeroDoPainel } from '@/components/admin/NaoCarregou';
import ConversaDaDenuncia from '@/components/ConversaDaDenuncia';
import PromoterAssets from '@/components/PromoterAssets';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminCasaTab from '@/components/AdminCasaTab';
import AdminAnuncios from '@/components/AdminAnuncios';
import {
  Users, Image, DollarSign, FileText, Shield, Ban, Check, X,
  Eye, Search, Filter, TrendingUp, Flag, ExternalLink, Globe2, MapPin, MousePointerClick,
  Lightbulb, CheckCircle2, Clock, XCircle, MessageSquare, ChevronDown, ChevronUp, Monitor, Smartphone, Tablet,
  Gift, Award, Trophy, UserCheck, Mail, Send, RefreshCw, CheckSquare, Square, AlertCircle, Sparkles,
  BadgeDollarSign, MessageCircle, Wallet, ArrowLeft, Calendar, Loader2, AlertTriangle, Trash2, Copy, Star, ImagePlus, Bell,
  Martini,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Switch } from '@/components/ui/switch';
import { ResponsiveContainer, BarChart, Bar, Cell, LabelList, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import FormasDePagamento from '@/components/admin/FormasDePagamento';
import PagarPromotor, { type PromotorAPagar } from '@/components/admin/PagarPromotor';
import { useAuth } from '@/contexts/AuthContext';
import { Navigate } from 'react-router-dom';
import { adminDenunciasIaService, adminService, adminPromoterService, profileService, type SupportMessage, type SubscriptionAnalytics, type MissingStateUser, type PixAbandoner, type ConversionFunnel } from '@/services/api';
import { useToast } from '@/hooks/use-toast';
import { resolveServerUrl } from '@/utils/serverUrl';
import { deletionReasonLabel } from '@/utils/accountDeletionReasons';
import { cn } from '@/lib/utils';
import AdminMetrics from '@/components/AdminMetrics';
import AnalistaIa from '@/components/AnalistaIa';
import AdminRankingPromotores from '@/components/AdminRankingPromotores';
import AdminContos from '@/components/AdminContos';
import AdminVisitantes from '@/components/AdminVisitantes';
import AdminExclusoes from '@/components/AdminExclusoes';
import AdminCrescimentoBase from '@/components/AdminCrescimentoBase';
import AdminTabelaAssinaturas from '@/components/AdminTabelaAssinaturas';
import AdminPedidos from '@/components/AdminPedidos';
import AdminTelegramAvisos from '@/components/AdminTelegramAvisos';
import AdminDenunciasDescartadas from '@/components/AdminDenunciasDescartadas';
import AdminCidadesPorPeriodo from '@/components/AdminCidadesPorPeriodo';
import AdminPedidosGenero from '@/components/AdminPedidosGenero';
import AdminFinancasPorEstado from '@/components/AdminFinancasPorEstado';
import AdminDesempenho from '@/components/AdminDesempenho';
import AdminRitmo from '@/components/AdminRitmo';
import AdminNotas from '@/components/AdminNotas';
import { usePublicarPainel } from '@/utils/paineisParaIa';
import AdminVerificacoes from '@/components/AdminVerificacoes';
import MudarTipoDoPerfil from '@/components/MudarTipoDoPerfil';
import MensagemDoSuporte from '@/components/MensagemDoSuporte';
import PerfilNaCasa from '@/components/PerfilNaCasa';

type AdminPhoto = {
  id: string;
  url: string;
  userId: string;
  userName: string;
  uploadedAt?: string;
  status?: string;
};

type AdminUser = {
  id: string;
  name: string;
  email?: string;
  avatar?: string | null;
  isPremium?: boolean;
  isAdmin?: boolean;
  gender?: string | null;
  city?: string | null;
  state?: string | null;
  createdAt?: string;
  lastSeenAt?: string | null;
  trialEndsAt?: string | null;
  hubLicenseEndAt?: string | null;
  hubAccessStatus?: string | null;
  isOnline?: boolean;
  status: 'active' | 'banned';
  isDeactivated?: boolean;
  deactivatedAt?: string | null;
  deactivatedByAdmin?: boolean;
  // Preenchido só quando a própria pessoa excluiu a conta.
  exclusao?: {
    nome: string | null;
    email: string | null;
    motivo: string | null;
    motivoTexto: string | null;
    em: string | null;
  } | null;
  fromPromoter?: boolean;
  /** Pagina de SEO de onde o cadastro partiu (/swing/ceara/fortaleza/).
   *  null = veio pelo caminho principal do site. */
  signupSource?: string | null;
  origemCanal?: string | null;
  reports: number;
};

type FinanceSummary = {
  revenue: number;
  subscribers: number;
  newToday: number;
  churnRate: number;
};

type LogItem = {
  id?: string;
  action?: string;
  user?: string;
  details?: string;
  date?: string;
};

type AdminSettings = {
  subscriptionsEnabled: boolean;
};

type AdminResourcesStatus = {
  checkedAt: string;
  nodeVersion: string;
  platform: string;
  uptimeSec: number;
  cpu: {
    count: number;
    usagePercent: number;
    agoraPercent?: number;
    mediaDe15Min?: boolean;
    loadAvg1m: number;
    loadAvg5m: number;
    loadAvg15m: number;
  };
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    externalMb: number;
    arrayBuffersMb: number;
    systemTotalMb: number;
    systemFreeMb: number;
    systemUsedMb: number;
    processUsagePercent: number;
    systemUsagePercent: number;
  };
  disk: {
    totalGb: number;
    freeGb: number;
    usedGb: number;
    usagePercent: number;
  };
};

// Como a recomendação da IA aparece para o admin.
const ACOES_IA: Record<string, string> = {
  banir: 'banir o autor',
  advertir: 'advertir',
  remover_conteudo: 'remover o conteúdo',
  descartar: 'descartar',
  revisar_humano: 'precisa de você',
};

type AdminReport = {
  id: string;
  reporterName: string;
  reporterEmail: string | null;
  targetType: string;
  targetId: string;
  targetName: string | null;
  perfilId?: string | null;
  storyMedia?: { url: string; mimeType: string } | null;
  // Quantas denúncias o denunciado já recebeu (perfil, posts e stories) e de quantas pessoas.
  historico?: { total: number; pessoas: number; pendentes: number } | null;
  // Há conversa no chat entre quem denunciou e o denunciado.
  temConversa?: boolean;
  // Quantas conversas o denunciado tem no chat (com qualquer pessoa).
  conversasDoDenunciado?: number;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
  // Recomendação da IA. A decisão continua sendo do admin.
  ia?: {
    acao: string;
    gravidade: number;
    justificativa: string;
    em: string | null;
  } | null;
};

type VisitBreakdown = {
  label: string;
  count: number;
  percentage?: number;
};

type VisitHistoryItem = {
  id: string;
  createdAt: string;
  pagePath: string;
  pageTitle: string | null;
  originType: string;
  referrer: string | null;
  referrerDomain: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  country: string | null;
  region?: string | null;
  timezone: string | null;
  language: string | null;
  deviceType: string;
  userName: string | null;
  userEmail: string | null;
};

type TopAccessUser = {
  userId: string;
  name: string;
  email: string | null;
  accesses: number;
  activeDays: number;
  frequency: number;
  lastAccessAt: string | null;
};

type GrowingCity = { label: string; novos: number; total: number; growth: number };
type GrowingState = GrowingCity;

type VisitAnalytics = {
  total: number;
  today: number;
  last7Days: number;
  uniqueToday: number;
  uniqueLastHour: number;
  onlineNow: number;
  byDay: VisitBreakdown[];
  byWeekday: Array<{ weekday: number; label: string; count: number }>;
  byRegion: VisitBreakdown[];
  byAccessCity: VisitBreakdown[];
  byUserCity: VisitBreakdown[];
  byDevice: VisitBreakdown[];
  cityUsersTotal: number;
  cityUsersPeriodDays: number | null;
  topUsers: TopAccessUser[];
  byOrigin: VisitBreakdown[];
  byCountry: VisitBreakdown[];
  byPage: VisitBreakdown[];
  history: VisitHistoryItem[];
  byHour: Array<{ hour: number; count: number }>;
  /** Todos os acessos (logado ou não), média por hora nos últimos 7 dias. */
  trafficByHour: Array<{ hour: number; count: number }>;
  uniqueUsersByDay: VisitBreakdown[];
  newUsersByDay: VisitBreakdown[];
  growingCities: GrowingCity[];
  growingStates: GrowingState[];
  growthPeriodDays: number;
  regionalPages: RegionalPagePerf[];
};

/** Desempenho de uma pagina regional de SEO. `taxa` vem null quando ainda nao
 *  ha visita registrada: zero daria a impressao de pagina que nao converte,
 *  quando o que falta e a medicao. */
type RegionalPagePerf = {
  page: string;
  cadastros: number;
  visitas: number;
  visitantes: number;
  /** Visitantes únicos que clicaram no CTA e chegaram ao formulário. É a etapa
   *  do meio do funil: sem ela, "ninguém se cadastrou" pode significar duas
   *  coisas opostas — ninguém clicou, ou clicaram e desistiram no cadastro. */
  chegaram: number;
  taxa: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const DEFAULT_FINANCE: FinanceSummary = {
  revenue: 0,
  subscribers: 0,
  newToday: 0,
  churnRate: 0,
};

const DEFAULT_VISIT_ANALYTICS: VisitAnalytics = {
  total: 0,
  today: 0,
  last7Days: 0,
  uniqueToday: 0,
  uniqueLastHour: 0,
  onlineNow: 0,
  byDay: [],
  byWeekday: [],
  byRegion: [],
  byAccessCity: [],
  byUserCity: [],
  byDevice: [],
  cityUsersTotal: 0,
  cityUsersPeriodDays: null,
  topUsers: [],
  byOrigin: [],
  byCountry: [],
  byPage: [],
  history: [],
  byHour: [],
  trafficByHour: [],
  uniqueUsersByDay: [],
  newUsersByDay: [],
  growingCities: [],
  growingStates: [],
  growthPeriodDays: 30,
  regionalPages: [],
};

function parseDate(value?: string | null) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : time;
}

function formatDateTime(value?: string | null) {
  const time = parseDate(value);
  if (time === null) return 'Nunca';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(time);
}

function formatAccessRemaining(entry: AdminUser) {
  const now = Date.now();
  const target = entry.isPremium ? parseDate(entry.hubLicenseEndAt) : parseDate(entry.trialEndsAt);
  if (target === null) return entry.isPremium ? 'Sem data da licença' : 'Sem trial ativo';
  const diff = target - now;
  if (diff <= 0) return entry.isPremium ? 'Licença expirada' : 'Trial expirado';

  const hours = Math.ceil(diff / (1000 * 60 * 60));
  if (hours <= 24) return `${hours}h restantes`;
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
  return `${days} dia(s) restantes`;
}

function getDeviceMeta(deviceType: string) {
  const normalized = String(deviceType || '').toLowerCase();
  if (normalized === 'mobile') {
    return { label: 'Celular', icon: Smartphone };
  }
  if (normalized === 'tablet') {
    return { label: 'Tablet', icon: Tablet };
  }
  return { label: 'Computador', icon: Monitor };
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 100) / 100));
}

// Converte o código ISO-3166 do país (ex.: "BR", vindo do header cf-ipcountry
// do Cloudflare) em bandeira + nome legível. "T1" (saída Tor) e "XX"
// (Cloudflare não conseguiu identificar) não são códigos ISO válidos — caem
// no fallback e aparecem como estão, sem bandeira.
function formatCountryLabel(rawCode: string) {
  const code = String(rawCode || '').trim().toUpperCase();
  // 'XX' é o código do Cloudflare para "não identificado" — não é um país ISO.
  if (!code || code === 'DESCONHECIDO' || code === 'XX') return 'Desconhecido';
  if (!/^[A-Z]{2}$/.test(code)) return code;
  try {
    const flag = String.fromCodePoint(...[...code].map((c) => 127397 + c.charCodeAt(0)));
    const displayNames = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
    const name = displayNames.of(code);
    return name && name !== code ? `${flag} ${name}` : `${flag} ${code}`;
  } catch {
    return code;
  }
}

function formatUptimeLabel(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.trunc(totalSeconds || 0));
  const days = Math.floor(safeSeconds / 86400);
  const hours = Math.floor((safeSeconds % 86400) / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function getUsageHealth(percent: number) {
  const safe = clampPercent(percent);
  if (safe >= 90) return { label: 'Muito alto', tone: 'text-destructive', bar: 'bg-destructive' };
  if (safe >= 75) return { label: 'Atenção', tone: 'text-amber-600', bar: 'bg-amber-500' };
  return { label: 'Saudável', tone: 'text-emerald-600', bar: 'bg-emerald-500' };
}

/** O que o painel busca ao abrir, com o nome que aparece para o admin. */
const PARTES_DO_PAINEL = {
  fotos: 'Fotos',
  usuarios: 'Usuários',
  logs: 'Logs',
  financas: 'Finanças',
  cobranca: 'Cobrança',
  denuncias: 'Denúncias',
  receita: 'Relatório de receita',
  pix: 'Pix não pago',
} as const;
type ParteDoPainel = keyof typeof PARTES_DO_PAINEL;

export default function Admin() {
  const USERS_PAGE_SIZE = 200;
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersOnlineNow, setUsersOnlineNow] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [isLoadingMoreUsers, setIsLoadingMoreUsers] = useState(false);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [finance, setFinance] = useState<FinanceSummary>(DEFAULT_FINANCE);
  const [pixAbandon, setPixAbandon] = useState<Awaited<ReturnType<typeof adminService.getPixAbandonment>> | null>(null);
  const [pixAbandoners, setPixAbandoners] = useState<PixAbandoner[] | null>(null);
  const [pixAbandonersLoading, setPixAbandonersLoading] = useState(false);
  const [funnel, setFunnel] = useState<ConversionFunnel | null>(null);
  const [funnelLoading, setFunnelLoading] = useState(true);
  const [funnelPeriod, setFunnelPeriod] = useState<'all' | '7' | '30' | '90'>('all');
  const [showcaseProfiles, setShowcaseProfiles] = useState<Awaited<ReturnType<typeof adminService.getShowcaseProfiles>>['profiles']>([]);
  const [showOnlyShowcase, setShowOnlyShowcase] = useState(false);
  const [nameRequests, setNameRequests] = useState<Awaited<ReturnType<typeof adminService.getNameChangeRequests>>['requests']>([]);
  const loadNameRequests = async () => {
    try { const d = await adminService.getNameChangeRequests(); setNameRequests(d.requests); } catch { /* ignora */ }
  };
  const handleApproveNameChange = async (id: string) => {
    try { await adminService.approveNameChange(id); await loadNameRequests(); toast({ title: 'Nome aprovado e alterado' }); }
    catch { toast({ title: 'Erro ao aprovar (nome pode estar em uso)', variant: 'destructive' }); }
  };
  const handleRejectNameChange = async (id: string) => {
    try { await adminService.rejectNameChange(id); await loadNameRequests(); toast({ title: 'Solicitação rejeitada' }); }
    catch { toast({ title: 'Erro ao rejeitar', variant: 'destructive' }); }
  };
  const loadShowcase = async () => {
    try { const d = await adminService.getShowcaseProfiles(); setShowcaseProfiles(d.profiles); } catch { /* ignora */ }
  };
  const [revenueReport, setRevenueReport] = useState<Awaited<ReturnType<typeof adminService.getRevenueReport>> | null>(null);
  // Simulador da projeção com cancelamentos: null = usar a média real do Hub.
  const [simCancelPct, setSimCancelPct] = useState<number | null>(null);
  const [simCadastrosMes, setSimCadastrosMes] = useState<number | null>(null);
  const [simConversaoPct, setSimConversaoPct] = useState<number | null>(null);
  const [missingState, setMissingState] = useState<MissingStateUser[]>([]);
  const [missingStateMeta, setMissingStateMeta] = useState({ total: 0, withSuggestion: 0, ambiguous: 0 });
  const [missingStateLoading, setMissingStateLoading] = useState(false);
  const [statesBusy, setStatesBusy] = useState(false);
  const statesFileRef = useRef<HTMLInputElement>(null);
  const [subAnalytics, setSubAnalytics] = useState<SubscriptionAnalytics | null>(null);
  const [vistaAssinaturas, setVistaAssinaturas] = useState<'mes' | 'dia'>('mes');
  const [subAnalyticsLoading, setSubAnalyticsLoading] = useState(true);
  const [subAnalyticsError, setSubAnalyticsError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Filtros da lista de usuários — todos aplicados no servidor (combinados com AND),
  // para valer sobre a base inteira, não só sobre o que já foi carregado.
  // "/swing/ceara/fortaleza/" -> "Fortaleza", "/swing/ceara/" -> "Ceara".
  // Os acentos se perdem porque o caminho e um slug; o caminho inteiro fica no
  // title do badge, para nao restar duvida de qual pagina foi.
  const nomeDaPagina = (caminho: string) => {
    const partes = caminho.split('/').filter(Boolean);           // ['swing','ceara','fortaleza']
    const ultima = partes[partes.length - 1] || '';
    if (!ultima || ultima === 'swing') return 'Hub de estados';
    const menores = new Set(['de', 'do', 'da', 'dos', 'das', 'e']);
    return ultima.split('-')
      .map((w, i) => (i > 0 && menores.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');
  };

  const [filterCity, setFilterCity] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterCreatedFrom, setFilterCreatedFrom] = useState('');
  // '' = todas, 'regional' = veio de alguma pagina de SEO, 'direto' = home/link/convite
  const [filterOrigem, setFilterOrigem] = useState('');
  const [filterVerificado, setFilterVerificado] = useState('');
  const [filterSituacao, setFilterSituacao] = useState('');
  // Canal do primeiro contato (Instagram, Google...) + contagem de cada um.
  const [filterCanal, setFilterCanal] = useState('');
  const [contagemCanais, setContagemCanais] = useState<Array<{ canal: string; total: number; homens?: number; mulheres?: number; casais?: number; outros?: number }>>([]);
  const [receitaCanais, setReceitaCanais] = useState<Map<string, { receitaCents: number; pagantes: number }>>(new Map());
  const [filterCreatedTo, setFilterCreatedTo] = useState('');
  // Receita por canal (pagamentos do Hub) com os mesmos filtros de data/cidade/UF.
  useEffect(() => {
    const t = setTimeout(() => {
      adminService.receitaPorCanal({
        city: filterCity || undefined, state: filterState || undefined,
        createdFrom: filterCreatedFrom || undefined, createdTo: filterCreatedTo || undefined,
      }).then((r) => setReceitaCanais(new Map(r.canais.map((c) => [c.canal, { receitaCents: c.receitaCents, pagantes: c.pagantes }]))))
        .catch(() => setReceitaCanais(new Map()));
    }, 500);
    return () => clearTimeout(t);
  }, [filterCity, filterState, filterCreatedFrom, filterCreatedTo]);
  const usersFilterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const usersFilterMountedRef = useRef(false);
  const usersSentinelRef = useRef<HTMLDivElement | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Partes do painel que já chegaram. O que não está aqui aparece como "—" e
  // com botão de tentar de novo, nunca como zero.
  const [carregadas, setCarregadas] = useState<ParteDoPainel[]>([]);
  const carregadasRef = useRef(new Set<ParteDoPainel>());
  const marcarCarregada = useCallback((parte: ParteDoPainel) => {
    if (carregadasRef.current.has(parte)) return;
    carregadasRef.current.add(parte);
    setCarregadas([...carregadasRef.current]);
  }, []);
  const [tentativaDoPainel, setTentativaDoPainel] = useState(0);
  const [tentativaAssinaturas, setTentativaAssinaturas] = useState(0);
  const [tentativaFunil, setTentativaFunil] = useState(0);
  const numero = (parte: ParteDoPainel, valor: string | number) => numeroDoPainel(carregadas.includes(parte), isLoading, valor);
  const naoCarregou = (parte: ParteDoPainel) => !isLoading && !carregadas.includes(parte);
  const partesQueFaltam = isLoading ? [] : (Object.keys(PARTES_DO_PAINEL) as ParteDoPainel[]).filter((p) => !carregadas.includes(p));
  const tentarPainelDeNovo = () => setTentativaDoPainel((n) => n + 1);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AdminSettings>({ subscriptionsEnabled: true });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isLoadingResourcesStatus, setIsLoadingResourcesStatus] = useState(false);
  const [resourcesStatus, setResourcesStatus] = useState<AdminResourcesStatus | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  // Perfil do denunciado aberto por cima da lista (inclusive banido: admin vê).
  const [perfilDenunciado, setPerfilDenunciado] = useState<string | null>(null);
  const [conversaDaDenuncia, setConversaDaDenuncia] = useState<string | null>(null);
  const [visitAnalytics, setVisitAnalytics] = useState<VisitAnalytics>(DEFAULT_VISIT_ANALYTICS);
  const [visitAnalyticsLoading, setVisitAnalyticsLoading] = useState(false);
  const [visitAnalyticsError, setVisitAnalyticsError] = useState(false);
  const [menConv, setMenConv] = useState<Awaited<ReturnType<typeof adminService.getMenConversion>> | null>(null);
  const [menConvPeriod, setMenConvPeriod] = useState<1 | 7 | 30>(7);
  const [cityUsersPeriod, setCityUsersPeriod] = useState<'all' | '30' | '90' | '365'>('all');
  const [accessPeriod, setAccessPeriod] = useState<'all' | '7' | '30' | '90'>('all');
  // ?aba=casa abre direto numa aba (ex.: link da página d'A Casa).
  const [abaAtiva, setAbaAtiva] = useState(() => new URLSearchParams(window.location.search).get('aba') || 'metrics');

  // Painéis que o Analista IA enxerga. Só números agregados: listas de pessoas
  // (usuários, quem abandonou o PIX, promotores) não são publicadas.
  // Valores padrão (zerados) = ainda não carregou; publicar zeros levaria a IA a
  // concluir em cima de um número que não existe.
  usePublicarPainel('Finanças — resumo', 'finance', finance === DEFAULT_FINANCE ? null : finance);
  usePublicarPainel('Finanças — receita', 'finance', revenueReport);
  usePublicarPainel('Finanças — PIX gerado e não pago', 'finance', pixAbandon);
  usePublicarPainel('Funil de conversão', 'finance', funnel, { periodo_dias: funnelPeriod });
  usePublicarPainel('Conversão de homens', 'finance', menConv, { periodo_dias: menConvPeriod });
  usePublicarPainel('Assinaturas (Hub): mensal, diário, churn e projeção', 'finance', subAnalytics);
  usePublicarPainel('Visitas', 'visits', visitAnalytics === DEFAULT_VISIT_ANALYTICS ? null : visitAnalytics, { cidades_periodo: cityUsersPeriod, acessos_periodo: accessPeriod });
  const cpuUsagePercent = resourcesStatus
    ? clampPercent(
        resourcesStatus.cpu.usagePercent || (
          resourcesStatus.cpu.count > 0
            ? (resourcesStatus.cpu.loadAvg1m / resourcesStatus.cpu.count) * 100
            : 0
        )
      )
    : 0;
  const memoryUsagePercent = resourcesStatus ? clampPercent(resourcesStatus.memory.systemUsagePercent) : 0;
  const diskUsagePercent = resourcesStatus ? clampPercent(resourcesStatus.disk.usagePercent) : 0;
  const cpuHealth = getUsageHealth(cpuUsagePercent);
  const memoryHealth = getUsageHealth(memoryUsagePercent);
  const diskHealth = getUsageHealth(diskUsagePercent);

  useEffect(() => {
    let cancelled = false;

    const normalizeUsers = (input: unknown) => {
      const usersArray = Array.isArray(input)
        ? input
        : isRecord(input) && Array.isArray((input as any).users)
          ? ((input as any).users as unknown[])
          : [];
      const total = isRecord(input) && typeof (input as any).total === 'number'
        ? Number((input as any).total)
        : usersArray.length;
      const page = isRecord(input) && typeof (input as any).page === 'number'
        ? Number((input as any).page)
        : 1;
      const hasMore = isRecord(input) && typeof (input as any).hasMore === 'boolean'
        ? Boolean((input as any).hasMore)
        : usersArray.length >= USERS_PAGE_SIZE;
      const onlineNow = isRecord(input) && typeof (input as any).onlineNow === 'number'
        ? Number((input as any).onlineNow)
        : 0;

      const mapped = usersArray.map((entry) => {
        const item = isRecord(entry) ? entry : {};
        return {
          id: String(item.id || ''),
          name: String(item.name || 'Usuário'),
          email: item.email ? String(item.email) : undefined,
          avatar: item.avatar ? resolveServerUrl(String(item.avatar)) : undefined,
          isPremium: !!item.isPremium,
          isAdmin: !!item.isAdmin,
          gender: item.gender ? String(item.gender) : null,
          city: item.city ? String(item.city) : null,
          state: item.state ? String(item.state) : null,
          createdAt: item.createdAt ? String(item.createdAt) : undefined,
          lastSeenAt: item.lastSeenAt ? String(item.lastSeenAt) : null,
          trialEndsAt: item.trialEndsAt ? String(item.trialEndsAt) : null,
          hubLicenseEndAt: item.hubLicenseEndAt ? String(item.hubLicenseEndAt) : null,
          hubAccessStatus: item.hubAccessStatus ? String(item.hubAccessStatus) : null,
          isOnline: !!item.isOnline,
          status: item.isBanned ? 'banned' as const : 'active' as const,
          isDeactivated: !!item.isDeactivated,
          deactivatedAt: item.deactivatedAt ? String(item.deactivatedAt) : null,
          deactivatedByAdmin: !!item.deactivatedByAdmin,
          exclusao: (item as any).exclusao ?? null,
          // Estes dois faltavam aqui e existiam so na recarga com filtros. Como
          // e esta a lista que aparece ao abrir o admin, os badges de origem
          // ficavam invisiveis ate alguem filtrar alguma coisa — o de promotor
          // desde sempre, o da pagina de SEO desde que foi criado.
          fromPromoter: !!item.fromPromoter,
          signupSource: item.signupSource ? String(item.signupSource) : null,
          origemCanal: (item as any).origemCanal ? String((item as any).origemCanal) : null,
          reports: 0,
        } satisfies AdminUser;
      });

      return { mapped, total, page, hasMore, onlineNow };
    };

    const load = async () => {
      setIsLoading(true);
      // Ao tentar de novo, busca só o que faltou: o que já está na tela (e pode
      // ter sido mexido) fica como está, e o servidor não refaz tudo.
      const chegou = new Set<ParteDoPainel>();
      const buscar = async <T,>(parte: ParteDoPainel, pedir: () => Promise<T>): Promise<T | null> => {
        if (carregadasRef.current.has(parte)) return null;
        try {
          const dados = await pedir();
          chegou.add(parte);
          return dados;
        } catch {
          return null;
        }
      };
      try {
        const [rawPhotos, rawUsersResult, rawLogs, rawFinance, rawSettings, rawReportsResult, rawRevenue, rawPixAbandon] = await Promise.all([
          buscar('fotos', () => adminService.getPendingPhotos()),
          buscar('usuarios', () => adminService.getUsers({ page: 1, limit: USERS_PAGE_SIZE })),
          buscar('logs', () => adminService.getLogs()),
          buscar('financas', () => adminService.getFinanceSummary()),
          buscar('cobranca', () => adminService.getSettings()),
          buscar('denuncias', () => adminService.getReports('pending')),
          buscar('receita', () => adminService.getRevenueReport()),
          buscar('pix', () => adminService.getPixAbandonment()),
        ]);
        const rawReports = rawReportsResult;

        if (cancelled) return;

        if (chegou.has('fotos')) setPhotos(
          Array.isArray(rawPhotos)
            ? rawPhotos.map((photo) => {
                const item = isRecord(photo) ? photo : {};
                return {
                  id: String(item.id || ''),
                  url: resolveServerUrl(String(item.url || '')),
                  userId: String(item.userId || ''),
                  userName: String(item.userName || 'Usuário'),
                  uploadedAt: item.uploadedAt ? String(item.uploadedAt) : undefined,
                  status: item.status ? String(item.status) : 'pending',
                };
              })
            : []
        );

        const normalizedUsers = normalizeUsers(rawUsersResult);
        // Contagem por canal também na carga inicial (antes só vinha ao mexer num filtro).
        if (isRecord(rawUsersResult) && Array.isArray((rawUsersResult as any).contagemCanais)) {
          setContagemCanais((rawUsersResult as any).contagemCanais);
        }
        const pendingReportCounts = new Map<string, number>();
        if (Array.isArray(rawReports)) {
          for (const entry of rawReports) {
            const item = isRecord(entry) ? entry : {};
            const targetType = String(item.targetType || '');
            const targetId = String(item.targetId || '');
            if (targetType !== 'user' || !targetId) continue;
            pendingReportCounts.set(targetId, (pendingReportCounts.get(targetId) || 0) + 1);
          }
        }
        if (chegou.has('usuarios')) {
          setUsers(
            normalizedUsers.mapped.map((entry) => ({
              ...entry,
              reports: pendingReportCounts.get(entry.id) || 0,
            }))
          );
          setUsersTotal(normalizedUsers.total);
          setUsersPage(normalizedUsers.page);
          setHasMoreUsers(normalizedUsers.hasMore);
          setUsersOnlineNow(normalizedUsers.onlineNow);
        }

        if (chegou.has('logs')) setLogs(
          Array.isArray(rawLogs)
            ? rawLogs.map((entry) => {
                const item = isRecord(entry) ? entry : {};
                return {
                  id: item.id ? String(item.id) : undefined,
                  action: item.action ? String(item.action) : undefined,
                  user: item.user ? String(item.user) : undefined,
                  details: item.details ? String(item.details) : undefined,
                  date: item.date ? String(item.date) : undefined,
                };
              })
            : []
        );
        if (chegou.has('financas')) setFinance(isRecord(rawFinance) ? { ...DEFAULT_FINANCE, ...rawFinance } as FinanceSummary : DEFAULT_FINANCE);
        if (chegou.has('receita')) setRevenueReport(rawRevenue ?? null);
        if (chegou.has('pix')) setPixAbandon(rawPixAbandon ?? null);
        if (chegou.has('cobranca')) setSettings({
          subscriptionsEnabled: rawSettings?.subscriptionsEnabled !== false,
        });
        chegou.forEach(marcarCarregada);
        if (chegou.has('denuncias')) setReports(
          Array.isArray(rawReports)
            ? rawReports.map((entry) => {
                const item = isRecord(entry) ? entry : {};
                return {
                  id: String(item.id || ''),
                  reporterName: String(item.reporterName || 'Usuário'),
                  reporterEmail: item.reporterEmail ? String(item.reporterEmail) : null,
                  targetType: String(item.targetType || 'user'),
                  targetId: String(item.targetId || ''),
                  targetName: item.targetName ? String(item.targetName) : null,
                  perfilId: item.perfilId ? String(item.perfilId) : null,
                  historico: (item as any).historico ?? null,
                  temConversa: !!(item as any).temConversa,
                  conversasDoDenunciado: Number((item as any).conversasDoDenunciado || 0),
                  reason: String(item.reason || ''),
                  details: item.details ? String(item.details) : null,
                  status: String(item.status || 'pending'),
                  createdAt: String(item.createdAt || ''),
                  ia: (item as any).ia ?? null,
                };
              })
            : []
        );
      } catch {
        if (cancelled) return;
        toast({
          title: 'Falha ao carregar o painel',
          description: 'Não foi possível buscar os dados administrativos.',
          variant: 'destructive',
        });
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [toast, tentativaDoPainel, marcarCarregada]);

  // ── Quem gerou PIX e não pagou (lista para recuperação) ─────────────────────
  const loadPixAbandoners = async () => {
    setPixAbandonersLoading(true);
    try {
      const data = await adminService.getPixAbandoners();
      setPixAbandoners(data.users ?? []);
    } catch {
      toast({ title: 'Erro ao carregar a lista', variant: 'destructive' });
    } finally {
      setPixAbandonersLoading(false);
    }
  };

  const handleExportAbandonersCsv = () => {
    if (!pixAbandoners || pixAbandoners.length === 0) return;
    const cell = (v: string) => { const s = String(v ?? ''); return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const header = ['nome', 'email', 'cidade', 'uf', 'tentativas', 'ultima_geracao'];
    const lines = pixAbandoners.map((u) => [
      u.name, u.email, u.city, u.state, String(u.attempts),
      u.lastGeneratedAt ? new Date(u.lastGeneratedAt).toLocaleString('pt-BR') : '',
    ].map(cell).join(';'));
    const csv = '﻿' + [header.join(';'), ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gerou-pix-nao-pagou-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Cidades sem UF: carga, preenchimento automático, export/import CSV ──────
  const loadMissingStates = async () => {
    setMissingStateLoading(true);
    try {
      const data = await adminService.getUsersMissingState();
      setMissingState(data.users ?? []);
      setMissingStateMeta({
        total: Number(data.total || 0),
        withSuggestion: Number(data.withSuggestion || 0),
        ambiguous: Number(data.ambiguous || 0),
      });
    } catch {
      toast({ title: 'Erro ao carregar cidades sem UF', variant: 'destructive' });
    } finally {
      setMissingStateLoading(false);
    }
  };

  const handleAutofillStates = async () => {
    setStatesBusy(true);
    try {
      const r = await adminService.autofillUserStates();
      toast({ title: `${r.updated} usuário(s) corrigido(s)`, description: `${r.remaining} ainda precisam de correção manual.` });
      await loadMissingStates();
    } catch {
      toast({ title: 'Erro ao preencher automaticamente', variant: 'destructive' });
    } finally {
      setStatesBusy(false);
    }
  };

  const csvCell = (v: string) => {
    const s = String(v ?? '');
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const handleExportStatesCsv = () => {
    const header = ['id', 'nome', 'email', 'cidade', 'uf_sugerida', 'uf'];
    const lines = missingState.map((u) =>
      [u.id, u.name, u.email, u.city, u.suggestedState ?? '', u.suggestedState ?? ''].map(csvCell).join(';')
    );
    // BOM + ';' para o Excel pt-BR abrir com acentuação e colunas corretas.
    const csv = '﻿' + [header.join(';'), ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cidades-sem-uf-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportStatesCsv = async (file: File) => {
    setStatesBusy(true);
    try {
      const text = (await file.text()).replace(/^﻿/, '');
      const rows = text.split(/\r?\n/).filter((l) => l.trim());
      if (rows.length < 2) throw new Error('Planilha vazia');
      const delim = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ';' : ',';
      const splitRow = (line: string) => {
        const out: string[] = [];
        let cur = '', inQ = false;
        for (let i = 0; i < line.length; i++) {
          const c = line[i];
          if (c === '"') {
            if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ;
          } else if (c === delim && !inQ) { out.push(cur); cur = ''; } else cur += c;
        }
        out.push(cur);
        return out.map((s) => s.trim());
      };
      const header = splitRow(rows[0]).map((h) => h.toLowerCase());
      const idIdx = header.indexOf('id');
      const ufIdx = header.lastIndexOf('uf');
      if (idIdx < 0 || ufIdx < 0) throw new Error('A planilha precisa ter as colunas "id" e "uf"');

      const updates: Array<{ userId: string; state: string }> = [];
      for (let i = 1; i < rows.length; i++) {
        const cols = splitRow(rows[i]);
        const userId = cols[idIdx];
        const uf = String(cols[ufIdx] || '').toUpperCase();
        if (userId && /^[A-Z]{2}$/.test(uf)) updates.push({ userId, state: uf });
      }
      if (updates.length === 0) throw new Error('Nenhuma linha com UF válida (2 letras) encontrada');

      const r = await adminService.applyUserStates(updates);
      toast({ title: `${r.updated} usuário(s) atualizado(s)`, description: r.skipped ? `${r.skipped} linha(s) ignorada(s).` : undefined });
      await loadMissingStates();
    } catch (e) {
      toast({ title: 'Erro ao importar', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setStatesBusy(false);
    }
  };

  // Perfis de vitrine + solicitações de nome — carrega uma vez.
  useEffect(() => { void loadShowcase(); void loadNameRequests(); }, []);

  // Funil de conversão (cadastro → uso → paywall → PIX → assinatura).
  useEffect(() => {
    let cancelled = false;
    setFunnelLoading(true);
    const days = funnelPeriod === 'all' ? undefined : Number(funnelPeriod);
    adminService.getConversionFunnel(days)
      .then((data) => { if (!cancelled) setFunnel(data); })
      .catch(() => { if (!cancelled) setFunnel(null); })
      .finally(() => { if (!cancelled) setFunnelLoading(false); });
    return () => { cancelled = true; };
  }, [funnelPeriod, tentativaFunil]);

  // Analytics de assinaturas (dados reais do Hub) — carrega em separado para não
  // travar o load principal do admin (a chamada ao Hub pode levar alguns segundos).
  useEffect(() => {
    let cancelled = false;
    setSubAnalyticsLoading(true);
    setSubAnalyticsError(false);
    adminService.getSubscriptionAnalytics()
      .then((data) => { if (!cancelled) setSubAnalytics(data); })
      .catch(() => { if (!cancelled) { setSubAnalytics(null); setSubAnalyticsError(true); } })
      .finally(() => { if (!cancelled) setSubAnalyticsLoading(false); });
    return () => { cancelled = true; };
  }, [tentativaAssinaturas]);

  // Endpoint pesado (~17 queries em paralelo sobre site_visits) — em vez de
  // esconder falha/timeout mostrando cards zerados como se fossem dado real,
  // guarda o erro visivelmente e permite tentar de novo sem recarregar a página.
  const loadVisitAnalytics = useCallback(async () => {
    const periodDays = cityUsersPeriod === 'all' ? undefined : Number(cityUsersPeriod);
    const accessDays = accessPeriod === 'all' ? undefined : Number(accessPeriod);
    setVisitAnalyticsLoading(true);
    setVisitAnalyticsError(false);
    try {
      const rawVisitAnalytics = await adminService.getVisitAnalytics(120, periodDays, accessDays);
      setVisitAnalytics(isRecord(rawVisitAnalytics) ? { ...DEFAULT_VISIT_ANALYTICS, ...rawVisitAnalytics } as VisitAnalytics : DEFAULT_VISIT_ANALYTICS);
    } catch {
      setVisitAnalyticsError(true);
    } finally {
      setVisitAnalyticsLoading(false);
    }
  }, [cityUsersPeriod, accessPeriod]);

  useEffect(() => {
    void loadVisitAnalytics();
  }, [loadVisitAnalytics]);

  useEffect(() => {
    let cancelled = false;
    adminService.getMenConversion(menConvPeriod)
      .then((d) => { if (!cancelled) setMenConv(d); })
      .catch(() => { if (!cancelled) setMenConv(null); });
    return () => { cancelled = true; };
  }, [menConvPeriod]);

  // Busca uma página de usuários já aplicando os filtros ativos (busca, cidade,
  // estado, data de cadastro — todos combinados no servidor). `mode: 'replace'`
  // é usado ao trocar filtros (volta pra página 1); `'append'` é a rolagem infinita.
  const fetchUsersPage = async (page: number, mode: 'append' | 'replace') => {
    const reportCountMap = new Map<string, number>();
    for (const report of reports) {
      if (report.targetType !== 'user' || !report.targetId) continue;
      reportCountMap.set(report.targetId, (reportCountMap.get(report.targetId) || 0) + 1);
    }
    const rawUsersResult = await adminService.getUsers({
      page,
      limit: USERS_PAGE_SIZE,
      search: searchQuery || undefined,
      city: filterCity || undefined,
      state: filterState || undefined,
      createdFrom: filterCreatedFrom || undefined,
      origem: filterOrigem || undefined,
      verificado: filterVerificado || undefined,
      situacao: filterSituacao || undefined,
      canal: filterCanal || undefined,
      createdTo: filterCreatedTo || undefined,
    });
    if (isRecord(rawUsersResult) && Array.isArray((rawUsersResult as any).contagemCanais)) {
      setContagemCanais((rawUsersResult as any).contagemCanais);
    }
    const usersArray = Array.isArray(rawUsersResult)
      ? rawUsersResult
      : isRecord(rawUsersResult) && Array.isArray((rawUsersResult as any).users)
        ? ((rawUsersResult as any).users as unknown[])
        : [];
    const mapped = usersArray.map((entry) => {
      const item = isRecord(entry) ? entry : {};
      return {
        id: String(item.id || ''),
        name: String(item.name || 'Usuário'),
        email: item.email ? String(item.email) : undefined,
        avatar: item.avatar ? resolveServerUrl(String(item.avatar)) : undefined,
        isPremium: !!item.isPremium,
        isAdmin: !!item.isAdmin,
        gender: item.gender ? String(item.gender) : null,
        city: item.city ? String(item.city) : null,
        state: item.state ? String(item.state) : null,
        createdAt: item.createdAt ? String(item.createdAt) : undefined,
        lastSeenAt: item.lastSeenAt ? String(item.lastSeenAt) : null,
        trialEndsAt: item.trialEndsAt ? String(item.trialEndsAt) : null,
        hubLicenseEndAt: item.hubLicenseEndAt ? String(item.hubLicenseEndAt) : null,
        hubAccessStatus: item.hubAccessStatus ? String(item.hubAccessStatus) : null,
        isOnline: !!item.isOnline,
        status: item.isBanned ? 'banned' as const : 'active' as const,
        isDeactivated: !!item.isDeactivated,
        deactivatedAt: item.deactivatedAt ? String(item.deactivatedAt) : null,
        deactivatedByAdmin: !!item.deactivatedByAdmin,
        exclusao: (item as any).exclusao ?? null,
        fromPromoter: !!item.fromPromoter,
        signupSource: item.signupSource ? String(item.signupSource) : null,
        origemCanal: (item as any).origemCanal ? String((item as any).origemCanal) : null,
        reports: reportCountMap.get(String(item.id || '')) || 0,
      } satisfies AdminUser;
    });
    const nextHasMore = isRecord(rawUsersResult) && typeof (rawUsersResult as any).hasMore === 'boolean'
      ? Boolean((rawUsersResult as any).hasMore)
      : mapped.length >= USERS_PAGE_SIZE;
    const nextOnlineNow = isRecord(rawUsersResult) && typeof (rawUsersResult as any).onlineNow === 'number'
      ? Number((rawUsersResult as any).onlineNow)
      : usersOnlineNow;
    const nextTotal = isRecord(rawUsersResult) && typeof (rawUsersResult as any).total === 'number'
      ? Number((rawUsersResult as any).total)
      : usersTotal;

    if (mode === 'replace') {
      setUsers(mapped);
      marcarCarregada('usuarios');
    } else {
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        const merged = [...prev];
        for (const item of mapped) {
          if (!item.id || seen.has(item.id)) continue;
          seen.add(item.id);
          merged.push(item);
        }
        return merged;
      });
    }
    setUsersPage(page);
    setHasMoreUsers(nextHasMore);
    setUsersOnlineNow(nextOnlineNow);
    setUsersTotal(nextTotal);
  };

  const loadMoreUsers = async () => {
    if (isLoadingMoreUsers || !hasMoreUsers) return;
    setIsLoadingMoreUsers(true);
    try {
      await fetchUsersPage(usersPage + 1, 'append');
    } catch {
      toast({
        title: 'Falha ao carregar mais usuários',
        description: 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    } finally {
      setIsLoadingMoreUsers(false);
    }
  };

  // Dispara ao mudar qualquer filtro (busca, cidade, estado, data): sempre volta
  // para a página 1, filtrando na base inteira (não só no que já foi carregado).
  useEffect(() => {
    if (!usersFilterMountedRef.current) {
      usersFilterMountedRef.current = true;
      return; // 1ª renderização: o load() inicial já buscou a página 1
    }
    if (usersFilterDebounceRef.current) clearTimeout(usersFilterDebounceRef.current);
    usersFilterDebounceRef.current = setTimeout(() => {
      setIsLoadingMoreUsers(true);
      fetchUsersPage(1, 'replace')
        .catch(() => {
          toast({ title: 'Falha ao filtrar usuários', description: 'Tente novamente em instantes.', variant: 'destructive' });
        })
        .finally(() => setIsLoadingMoreUsers(false));
    }, 400);
    return () => { if (usersFilterDebounceRef.current) clearTimeout(usersFilterDebounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, filterCity, filterState, filterCreatedFrom, filterCreatedTo, filterOrigem, filterVerificado, filterSituacao, filterCanal]);

  // Rolagem infinita: observa o sentinel no fim da lista e carrega a próxima
  // página quando ele entra na viewport.
  useEffect(() => {
    if (!hasMoreUsers) return;
    const sentinel = usersSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) void loadMoreUsers(); },
      { root: null, rootMargin: '400px', threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMoreUsers, isLoadingMoreUsers]);

  const showcaseIds = useMemo(() => new Set(showcaseProfiles.map((p) => p.id)), [showcaseProfiles]);
  // Busca, cidade, estado e data de cadastro já vêm filtrados do servidor
  // (fetchUsersPage). "Só vitrine" continua client-side — depende só da lista
  // de vitrine já carregada, não precisa ir ao servidor.
  const filteredUsers = useMemo(
    () => users.filter((u) => !showOnlyShowcase || showcaseIds.has(u.id)),
    [users, showOnlyShowcase, showcaseIds]
  );

  if (!user?.isAdmin) {
    return <Navigate to="/feed" replace />;
  }

  const handleToggleSubscriptions = async (enabled: boolean) => {
    setIsSavingSettings(true);
    try {
      const result = await adminService.setSubscriptionsEnabled(enabled);
      const nextEnabled = result?.subscriptionsEnabled !== false;
      setSettings({ subscriptionsEnabled: nextEnabled });
      updateUser({ subscriptionsEnabled: nextEnabled });
      toast({
        title: nextEnabled ? 'Assinaturas ativadas' : 'Assinaturas desativadas',
        description: nextEnabled
          ? 'A cobrança premium voltou a ficar disponível na rede.'
          : 'Os bloqueios de assinatura foram desativados para toda a rede.',
      });
    } catch {
      toast({
        title: 'Falha ao salvar configuração',
        description: 'Não foi possível atualizar o estado das assinaturas.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleApprovePhoto = async (photoId: string) => {
    setBusyPhotoId(photoId);
    try {
      await adminService.approvePhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      toast({ title: 'Foto aprovada' });
    } catch {
      toast({ title: 'Erro ao aprovar foto', variant: 'destructive' });
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleRejectPhoto = async (photoId: string) => {
    setBusyPhotoId(photoId);
    try {
      await adminService.rejectPhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      toast({ title: 'Foto rejeitada' });
    } catch {
      toast({ title: 'Erro ao rejeitar foto', variant: 'destructive' });
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!window.confirm('Remover esta foto permanentemente de toda a plataforma? A imagem sai do feed, stories e perfil, e o arquivo é apagado. Esta ação não pode ser desfeita.')) return;
    setBusyPhotoId(photoId);
    try {
      await adminService.deletePhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      toast({ title: 'Foto removida da plataforma' });
    } catch {
      toast({ title: 'Erro ao remover foto', variant: 'destructive' });
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleBanUser = async (userId: string) => {
    setBusyUserId(userId);
    try {
      await adminService.banUser(userId);
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: 'banned' } : u)));
      toast({ title: 'Usuário marcado como banido' });
    } catch {
      toast({ title: 'Erro ao banir usuário', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUnbanUser = async (userId: string) => {
    setBusyUserId(userId);
    try {
      await adminService.unbanUser(userId);
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: 'active' } : u)));
      toast({ title: 'Usuário desbanido' });
    } catch {
      toast({ title: 'Erro ao desbanir usuário', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeactivateUser = async (userId: string) => {
    if (!window.confirm('Desativar esta conta agora? A pessoa deixará de acessar e aparecer na plataforma até reativação.')) return;
    setBusyUserId(userId);
    try {
      await adminService.deactivateUser(userId);
      setUsers((prev) => prev.map((u) => (
        u.id === userId
          ? { ...u, isDeactivated: true, deactivatedAt: new Date().toISOString(), deactivatedByAdmin: true }
          : u
      )));
      toast({ title: 'Conta desativada pela administração' });
    } catch {
      toast({ title: 'Erro ao desativar conta', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleMarkShowcase = async (userId: string) => {
    setBusyUserId(userId);
    try {
      await adminService.setShowcase(userId, true);
      await loadShowcase();
      toast({ title: 'Perfil marcado como vitrine', description: 'Ele some do Match/Radar/Busca e entra no revezamento do feed/stories.' });
    } catch {
      toast({ title: 'Erro ao marcar vitrine', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const [runningRotation, setRunningRotation] = useState(false);
  const handleRunRotation = async () => {
    setRunningRotation(true);
    try {
      const r = await adminService.runShowcaseRotation();
      await loadShowcase();
      toast({
        title: 'Revezamento executado ✅',
        description: `${r.profiles} perfil(is) · +${r.storiesCreated} stories · ${r.postsBumped} post(s) resurgido(s).`,
      });
    } catch {
      toast({ title: 'Erro ao rodar o revezamento', variant: 'destructive' });
    } finally {
      setRunningRotation(false);
    }
  };

  const handleRemoveShowcase = async (userId: string) => {
    setBusyUserId(userId);
    try {
      await adminService.setShowcase(userId, false);
      await loadShowcase();
      toast({ title: 'Perfil removido da vitrine' });
    } catch {
      toast({ title: 'Erro ao remover da vitrine', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const [triandoDenuncias, setTriandoDenuncias] = useState(false);
  const recarregarDenuncias = async () => {
      const atualizadas = await adminService.getReports('pending').catch(() => null);
      if (Array.isArray(atualizadas)) {
        setReports(atualizadas.map((item: any) => ({
          id: String(item.id || ''),
          reporterName: String(item.reporterName || 'Usuário'),
          reporterEmail: item.reporterEmail ? String(item.reporterEmail) : null,
          targetType: String(item.targetType || 'user'),
          targetId: String(item.targetId || ''),
          targetName: item.targetName ? String(item.targetName) : null,
          perfilId: item.perfilId ? String(item.perfilId) : null,
          historico: item.historico ?? null,
          temConversa: !!item.temConversa,
          conversasDoDenunciado: Number(item.conversasDoDenunciado || 0),
          reason: String(item.reason || ''),
          details: item.details ? String(item.details) : null,
          status: String(item.status || 'pending'),
          createdAt: String(item.createdAt || ''),
          ia: item.ia ?? null,
        })));
      }
  };
  const handleTriagemIa = async () => {
    setTriandoDenuncias(true);
    try {
      const r = await adminDenunciasIaService.triagem();
      await recarregarDenuncias();
      toast({
        title: `${r.analisadas} denúncia(s) analisada(s)`,
        description: r.graves > 0
          ? `${r.graves} com gravidade máxima — elas subiram para o topo da fila.`
          : 'Nenhum caso grave encontrado agora.',
      });
    } catch {
      toast({ title: 'Não foi possível analisar agora', variant: 'destructive' });
    } finally {
      setTriandoDenuncias(false);
    }
  };

  const handleReactivateUser = async (userId: string) => {
    setBusyUserId(userId);
    try {
      await adminService.reactivateUser(userId);
      setUsers((prev) => prev.map((u) => (
        u.id === userId
          ? { ...u, isDeactivated: false, deactivatedAt: null, deactivatedByAdmin: false }
          : u
      )));
      toast({ title: 'Conta reativada' });
    } catch {
      toast({ title: 'Erro ao reativar conta', variant: 'destructive' });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResolveReport = async (reportId: string, action: 'ban' | 'warn' | 'remove_content' | 'dismiss' = 'dismiss') => {
    setBusyReportId(reportId);
    try {
      await adminService.resolveReport(reportId, action);
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      const msg =
        action === 'ban' ? 'Usuário banido e denúncia resolvida'
        : action === 'warn' ? 'Advertência enviada e denúncia resolvida'
        : action === 'remove_content' ? 'Conteúdo removido e denúncia resolvida'
        : 'Denúncia descartada';
      toast({ title: msg });
    } catch {
      toast({ title: 'Erro ao resolver denúncia', variant: 'destructive' });
    } finally {
      setBusyReportId(null);
    }
  };

  const handleLoadResourcesStatus = async () => {
    setIsLoadingResourcesStatus(true);
    try {
      const data = await adminService.getResourcesStatus();
      if (!isRecord(data)) {
        throw new Error('invalid_payload');
      }
      setResourcesStatus({
        checkedAt: String(data.checkedAt || ''),
        nodeVersion: String(data.nodeVersion || ''),
        platform: String(data.platform || ''),
        uptimeSec: Number(data.uptimeSec || 0),
        cpu: {
          count: Number((data as any).cpu?.count || 0),
          usagePercent: Number((data as any).cpu?.usagePercent || 0),
          agoraPercent: Number((data as any).cpu?.agoraPercent ?? NaN),
          mediaDe15Min: !!(data as any).cpu?.mediaDe15Min,
          loadAvg1m: Number((data as any).cpu?.loadAvg1m || 0),
          loadAvg5m: Number((data as any).cpu?.loadAvg5m || 0),
          loadAvg15m: Number((data as any).cpu?.loadAvg15m || 0),
        },
        memory: {
          rssMb: Number((data as any).memory?.rssMb || 0),
          heapUsedMb: Number((data as any).memory?.heapUsedMb || 0),
          heapTotalMb: Number((data as any).memory?.heapTotalMb || 0),
          externalMb: Number((data as any).memory?.externalMb || 0),
          arrayBuffersMb: Number((data as any).memory?.arrayBuffersMb || 0),
          systemTotalMb: Number((data as any).memory?.systemTotalMb || 0),
          systemFreeMb: Number((data as any).memory?.systemFreeMb || 0),
          systemUsedMb: Number((data as any).memory?.systemUsedMb || 0),
          processUsagePercent: Number((data as any).memory?.processUsagePercent || 0),
          systemUsagePercent: Number((data as any).memory?.systemUsagePercent || 0),
        },
        disk: {
          totalGb: Number((data as any).disk?.totalGb || 0),
          freeGb: Number((data as any).disk?.freeGb || 0),
          usedGb: Number((data as any).disk?.usedGb || 0),
          usagePercent: Number((data as any).disk?.usagePercent || 0),
        },
      });
      toast({ title: 'Status de recursos atualizado' });
    } catch {
      toast({
        title: 'Falha ao consultar recursos',
        description: 'Não foi possível buscar o uso de CPU e memória do servidor agora.',
        variant: 'destructive',
      });
    } finally {
      setIsLoadingResourcesStatus(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto w-full">
      <PerfilNaCasa userId={perfilDenunciado} onFechar={() => setPerfilDenunciado(null)} />
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-gradient-primary flex items-center justify-center">
          <Shield className="w-6 h-6 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Painel Admin</h1>
          <p className="text-muted-foreground">Gerencie usuários, fotos e dados do sistema</p>
        </div>
      </div>

      {partesQueFaltam.length > 0 && (
        <NaoCarregou className="mb-6" oQue={partesQueFaltam.map((p) => PARTES_DO_PAINEL[p]).join(', ')} onTentar={tentarPainelDeNovo} />
      )}

      <div className="grid grid-cols-1 gap-4 mb-6 sm:grid-cols-2 xl:grid-cols-5">
        <Card className="p-4 glass">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center">
              <Users className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold">{numero('usuarios', usersTotal)}</p>
              <p className="text-xs text-muted-foreground">Usuários</p>
            </div>
          </div>
        </Card>
        <Card className="p-4 glass">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-warning/20 flex items-center justify-center">
              <Image className="w-5 h-5 text-warning" />
            </div>
            <div>
              <p className="text-2xl font-bold">{numero('fotos', photos.length)}</p>
              <p className="text-xs text-muted-foreground">Fotos</p>
            </div>
          </div>
        </Card>
        <Card className="p-4 glass">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-success/20 flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-success" />
            </div>
            <div>
              <p className="text-2xl font-bold">{numero('financas', `R$ ${Number(finance.revenue || 0).toLocaleString('pt-BR')}`)}</p>
              <p className="text-xs text-muted-foreground">Receita</p>
            </div>
          </div>
        </Card>
        <Card className="p-4 glass">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gold/20 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-gold" />
            </div>
            <div>
              <p className="text-2xl font-bold">{numero('financas', Number(finance.subscribers || 0))}</p>
              <p className="text-xs text-muted-foreground">Assinantes</p>
            </div>
          </div>
        </Card>
        <Card className="p-4 glass sm:col-span-2 xl:col-span-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Globe2 className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold">{numeroDoPainel(Number(visitAnalytics.total || 0) > 0, visitAnalyticsLoading, Number(visitAnalytics.total || 0))}</p>
              <p className="text-xs text-muted-foreground">Visitas registradas</p>
            </div>
          </div>
        </Card>
      </div>

      <Card className="mb-6 border-primary/20 bg-primary/5 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-brand-pink">Assinaturas da rede</p>
            <h3 className="text-xl font-semibold">
              {!carregadas.includes('cobranca') ? (isLoading ? 'Carregando…' : 'Situação da cobrança não carregou') : settings.subscriptionsEnabled ? 'Cobrança premium ativa' : 'Cobrança premium desligada'}
            </h3>
            <p className="text-sm text-muted-foreground">
              Desligando esta opção, os bloqueios premium deixam de valer e a área de planos para de oferecer checkout.
            </p>
          </div>
          <div className="flex items-center gap-3 self-start rounded-2xl border bg-background px-4 py-3">
            <span className={settings.subscriptionsEnabled ? 'text-sm font-medium text-emerald-600' : 'text-sm font-medium text-muted-foreground'}>
              {!carregadas.includes('cobranca') ? '—' : settings.subscriptionsEnabled ? 'Ativadas' : 'Desativadas'}
            </span>
            <Switch
              checked={settings.subscriptionsEnabled}
              disabled={isSavingSettings || !carregadas.includes('cobranca')}
              onCheckedChange={(checked) => void handleToggleSubscriptions(Boolean(checked))}
            />
          </div>
        </div>
      </Card>

      <CotacaoEuro />

      <Card className="mb-6 p-5 glass">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold">Recursos do servidor</p>
            <p className="text-sm text-muted-foreground">
              Veja em porcentagem quanto do servidor está sendo usado agora para decidir se já está na hora de fazer upgrade.
            </p>
          </div>
          <Button
            type="button"
            className="self-start gap-2"
            onClick={() => void handleLoadResourcesStatus()}
            disabled={isLoadingResourcesStatus}
          >
            <Eye className="w-4 h-4" />
            {isLoadingResourcesStatus ? 'Consultando...' : 'Ver uso do servidor'}
          </Button>
        </div>

        {resourcesStatus ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Uso de CPU</p>
                  <p className="text-3xl font-bold">{cpuUsagePercent.toLocaleString('pt-BR')}%</p>
                </div>
                <span className={`text-xs font-semibold ${cpuHealth.tone}`}>{cpuHealth.label}</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${cpuHealth.bar}`} style={{ width: `${cpuUsagePercent}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {resourcesStatus.cpu.mediaDe15Min ? 'Média dos últimos 15 min' : 'Uso medido agora'} nos {resourcesStatus.cpu.count} núcleo(s) da máquina (todos os sistemas dela, não só o NoSigilo).
                {resourcesStatus.cpu.mediaDe15Min && Number.isFinite(resourcesStatus.cpu.agoraPercent) ? ` Neste instante: ${Math.round(resourcesStatus.cpu.agoraPercent ?? 0)}% (inclui a carga de abrir este painel).` : ''}
              </p>
            </div>

            <div className="rounded-xl border bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Uso de memória</p>
                  <p className="text-3xl font-bold">{memoryUsagePercent.toLocaleString('pt-BR')}%</p>
                </div>
                <span className={`text-xs font-semibold ${memoryHealth.tone}`}>{memoryHealth.label}</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${memoryHealth.bar}`} style={{ width: `${memoryUsagePercent}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {resourcesStatus.memory.systemUsedMb.toLocaleString('pt-BR')} MB / {resourcesStatus.memory.systemTotalMb.toLocaleString('pt-BR')} MB
              </p>
              <p className="text-xs text-muted-foreground">
                O site está usando {resourcesStatus.memory.processUsagePercent.toLocaleString('pt-BR')}% da memória total do servidor.
              </p>
            </div>

            <div className="rounded-xl border bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Uso de armazenamento</p>
                  <p className="text-3xl font-bold">{diskUsagePercent.toLocaleString('pt-BR')}%</p>
                </div>
                <span className={`text-xs font-semibold ${diskHealth.tone}`}>{diskHealth.label}</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${diskHealth.bar}`} style={{ width: `${diskUsagePercent}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {resourcesStatus.disk.usedGb.toLocaleString('pt-BR')} GB / {resourcesStatus.disk.totalGb.toLocaleString('pt-BR')} GB
              </p>
              <p className="text-xs text-muted-foreground">
                Espaço livre: {resourcesStatus.disk.freeGb.toLocaleString('pt-BR')} GB
              </p>
            </div>

            <div className="rounded-xl border bg-background p-4">
              <p className="text-xs text-muted-foreground">Servidor ligado há</p>
              <p className="text-3xl font-bold">{formatUptimeLabel(resourcesStatus.uptimeSec)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Última atualização: {formatDateTime(resourcesStatus.checkedAt)}
              </p>
              <p className="text-xs text-muted-foreground">
                Node {resourcesStatus.nodeVersion} · {resourcesStatus.platform}
              </p>
            </div>

            <div className="rounded-xl border bg-background p-4 md:col-span-3">
              <p className="text-xs text-muted-foreground">
                Leitura rápida: abaixo de 75% costuma estar confortável; entre 75% e 89% pede atenção; acima de 90% já é sinal forte para avaliar upgrade.
              </p>
            </div>
          </div>
        ) : null}
        {/* Gráficos de desempenho: só depois de "Ver uso do servidor". */}
        {resourcesStatus ? <AdminDesempenho /> : null}
      </Card>

      <AnalistaIa abaAtiva={abaAtiva} />
      <Tabs value={abaAtiva} onValueChange={setAbaAtiva} className="space-y-6">
        <TabsList className="flex w-full max-w-full justify-start overflow-x-auto">
          {/* Suporte em primeiro: é a aba mais aberta no dia a dia. As conversas
              ficavam escondidas no fim da aba Promotores. */}
          <TabsTrigger value="suporte" className="gap-2">
            <MessageCircle className="w-4 h-4" />
            Suporte
          </TabsTrigger>
          <TabsTrigger value="casa" className="gap-2">
            <Martini className="w-4 h-4" />
            A Casa
          </TabsTrigger>
          <TabsTrigger value="anuncios" className="gap-2">
            <TrendingUp className="w-4 h-4" />
            Anúncios
          </TabsTrigger>
          <TabsTrigger value="metrics" className="gap-2">
            <TrendingUp className="w-4 h-4" />
            Métricas
          </TabsTrigger>
          <TabsTrigger value="photos" className="gap-2">
            <Image className="w-4 h-4" />
            Moderação de Fotos
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-2">
            <Users className="w-4 h-4" />
            Usuários
          </TabsTrigger>
          <TabsTrigger value="reports" className="gap-2 relative">
            <Flag className="w-4 h-4" />
            Denúncias
            {reports.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
                {reports.length > 9 ? '9+' : reports.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="finance" className="gap-2">
            <DollarSign className="w-4 h-4" />
            Finanças
          </TabsTrigger>
          <TabsTrigger value="states" className="gap-2">
            <MapPin className="w-4 h-4" />
            Cidades sem UF
          </TabsTrigger>
          <TabsTrigger value="visits" className="gap-2">
            <Globe2 className="w-4 h-4" />
            Visitas
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-2">
            <FileText className="w-4 h-4" />
            Logs
          </TabsTrigger>
          <TabsTrigger value="suggestions" className="gap-2">
            <Lightbulb className="w-4 h-4" />
            Sugestões
          </TabsTrigger>
          <TabsTrigger value="referrals" className="gap-2">
            <Gift className="w-4 h-4" />
            Indicações
          </TabsTrigger>
          <TabsTrigger value="reengagement" className="gap-2">
            <Mail className="w-4 h-4" />
            Reengajamento
          </TabsTrigger>
          <TabsTrigger value="promoters" className="gap-2">
            <BadgeDollarSign className="w-4 h-4" />
            Promotores
          </TabsTrigger>
          <TabsTrigger value="visitantes" className="gap-2">
            <MousePointerClick className="w-4 h-4" />
            Visitantes
          </TabsTrigger>
          <TabsTrigger value="notas" className="gap-2">
            <Star className="w-4 h-4" />
            Nota do app
          </TabsTrigger>
          <TabsTrigger value="exclusoes" className="gap-2">
            <UserCheck className="w-4 h-4" />
            Exclusões
          </TabsTrigger>
          <TabsTrigger value="contos" className="gap-2">
            <FileText className="w-4 h-4" />
            Contos
          </TabsTrigger>
          <TabsTrigger value="telegram" className="gap-2">
            <Bell className="w-4 h-4" />
            Telegram
          </TabsTrigger>
        </TabsList>

        <TabsContent value="metrics">
          <div className="glass rounded-xl p-6">
            <h3 className="font-semibold mb-6">Dashboard de Métricas</h3>
            <AdminMetrics />
          </div>
          <AdminPedidos />
        </TabsContent>

        <TabsContent value="photos">
          <div className="glass rounded-xl p-6">
            <h3 className="font-semibold mb-4">Fotos enviadas</h3>

            {isLoading ? (
              <div className="py-12 text-center text-muted-foreground">Carregando...</div>
            ) : naoCarregou('fotos') ? (
              <NaoCarregou oQue="Fotos" onTentar={tentarPainelDeNovo} />
            ) : photos.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Check className="w-12 h-12 mx-auto mb-4" />
                <p>Nenhuma foto disponível no momento.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {photos.map((photo) => (
                  <div key={photo.id} className="relative group">
                    <img src={photo.url} alt={photo.userName} className="w-full aspect-square object-cover rounded-lg" />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex flex-col items-center justify-center gap-2 p-3">
                      <p className="text-white text-sm font-medium text-center">{photo.userName}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          size="sm"
                          className="bg-success hover:bg-success/90"
                          disabled={busyPhotoId === photo.id}
                          onClick={() => void handleApprovePhoto(photo.id)}
                        >
                          <Check className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busyPhotoId === photo.id}
                          onClick={() => void handleRejectPhoto(photo.id)}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busyPhotoId === photo.id}
                          onClick={() => void handleDeletePhoto(photo.id)}
                        >
                          Remover
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="users">
          {/* ── Pedidos de verificação (selfie com código) ── */}
          <AdminVerificacoes />

          {/* ── Pedidos de troca do tipo de perfil (aprovação) ── */}
          <AdminPedidosGenero />

          {/* ── Pedidos antigos de nome (antes da troca na hora) ── */}
          {nameRequests.length > 0 && (
            <div className="glass rounded-xl p-6 mb-4">
              <h3 className="mb-1 font-semibold">Solicitações de mudança de nome ({nameRequests.length})</h3>
              <p className="mb-4 text-xs text-muted-foreground">Aprove ou rejeite os pedidos de troca de nome de perfil.</p>
              <div className="space-y-2">
                {nameRequests.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                    <a href={`/users/${r.userId}`} target="_blank" rel="noopener noreferrer" title="Ver perfil" className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-secondary ring-primary/40 hover:ring-2">
                      {r.avatar ? (
                        <img src={resolveServerUrl(r.avatar)} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sm font-bold text-muted-foreground">{(r.currentName || r.requestedName || '?')[0]}</div>
                      )}
                    </a>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="text-muted-foreground line-through">{r.currentName || '—'}</span>
                        <span className="mx-2">→</span>
                        <span className="font-semibold text-foreground">{r.requestedName}</span>
                        <a href={`/users/${r.userId}`} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs text-primary hover:underline">ver perfil ↗</a>
                      </p>
                      <p className="text-xs text-muted-foreground">{r.email || 'sem e-mail'} · {formatDateTime(r.createdAt)}</p>
                      {r.reason ? <p className="text-xs text-muted-foreground">Motivo: {r.reason}</p> : null}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => void handleApproveNameChange(r.id)}>Aprovar</Button>
                      <Button size="sm" variant="outline" onClick={() => void handleRejectNameChange(r.id)}>Rejeitar</Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Perfis de vitrine (seed/manada) ── */}
          <div className="glass rounded-xl p-6 mb-4">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-amber-500">★</span>
                <h3 className="font-semibold">Perfis de vitrine ({showcaseProfiles.length})</h3>
              </div>
              <Button
                size="sm"
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                disabled={runningRotation || showcaseProfiles.length === 0}
                onClick={() => void handleRunRotation()}
              >
                {runningRotation ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>▶</span>}
                {runningRotation ? 'Rodando...' : 'Ativar revezamento agora'}
              </Button>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">
              Conteúdo curado que mantém o feed/stories vivos (efeito manada). Não aparecem no Match/Radar/Busca e respondem DM com um aviso honesto.
              O sistema <strong>reveza automaticamente</strong> os stories (mantém 3 ativos por perfil) e resurge 1 post por perfil em horários de pico (09/13/17/20/23h).
              Marque um perfil pela lista de usuários abaixo (botão <strong>☆ Vitrine</strong>) — suba fotos/vídeos e posts nesse perfil normalmente.
            </p>
            {showcaseProfiles.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum perfil de vitrine ainda. Crie perfis normais e marque-os como vitrine na lista abaixo.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {showcaseProfiles.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-secondary">
                      {p.avatar ? (
                        <img src={resolveServerUrl(p.avatar)} alt={p.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sm font-bold text-muted-foreground">{(p.name || '?')[0]}</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.mediaCount} mídia(s) · {p.postsCount} post(s) · {p.storiesActive} story ativo(s)
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-xs text-muted-foreground hover:text-destructive"
                      disabled={busyUserId === p.id}
                      onClick={() => void handleRemoveShowcase(p.id)}
                    >
                      Remover
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass rounded-xl p-6">
            <div className="flex items-center gap-4 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar usuário..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Button
                variant={showOnlyShowcase ? 'default' : 'outline'}
                className={cn('gap-2', showOnlyShowcase && 'bg-amber-500 hover:bg-amber-600 text-white')}
                onClick={() => setShowOnlyShowcase((v) => !v)}
              >
                <span>★</span>
                Só vitrine
              </Button>
            </div>

            {/* Filtros: data de cadastro, cidade, estado — combinados com a busca acima */}
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Cadastro de</label>
                <Input
                  type="date"
                  value={filterCreatedFrom}
                  onChange={(e) => setFilterCreatedFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Cadastro até</label>
                <Input
                  type="date"
                  value={filterCreatedTo}
                  onChange={(e) => setFilterCreatedTo(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Cidade</label>
                <Input
                  placeholder="Ex.: Fortaleza"
                  value={filterCity}
                  onChange={(e) => setFilterCity(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Estado (UF)</label>
                <Input
                  placeholder="Ex.: CE"
                  maxLength={2}
                  value={filterState}
                  onChange={(e) => setFilterState(e.target.value.toUpperCase())}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Veio de</label>
                {/* Um filtro só: canal de chegada (os mesmos dos cartões abaixo) ou página do site. */}
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={filterCanal ? `canal:${filterCanal}` : filterOrigem ? `pagina:${filterOrigem}` : ''}
                  onChange={(e) => {
                    const [tipo, ...resto] = e.target.value.split(':');
                    const valor = resto.join(':');
                    setFilterCanal(tipo === 'canal' ? valor : '');
                    setFilterOrigem(tipo === 'pagina' ? valor : '');
                  }}
                >
                  <option value="">Qualquer origem</option>
                  <optgroup label="Canal de chegada">
                    {contagemCanais.map((c) => (
                      <option key={c.canal || '__sem__'} value={`canal:${c.canal || '__sem__'}`}>
                        {c.canal || 'Sem registro'} ({c.total.toLocaleString('pt-BR')})
                      </option>
                    ))}
                    {filterCanal && !contagemCanais.some((c) => (c.canal || '__sem__') === filterCanal) && (
                      <option value={`canal:${filterCanal}`}>{filterCanal === '__sem__' ? 'Sem registro' : filterCanal} (0)</option>
                    )}
                  </optgroup>
                  <optgroup label="Página do site">
                    <option value="pagina:regional">Páginas de cidade/estado</option>
                    <option value="pagina:/swing/casa-de-swing-online/">Página Casa de swing online</option>
                    <option value="pagina:/swing/portugal/casa-de-swing-online/">Página Casa de swing online (Portugal)</option>
                    <option value="pagina:direto">Cadastro direto</option>
                  </optgroup>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Verificação</label>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={filterVerificado}
                  onChange={(e) => setFilterVerificado(e.target.value)}
                >
                  <option value="">Todos</option>
                  <option value="1">Só verificados</option>
                  <option value="0">Não verificados</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Situação</label>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={filterSituacao}
                  onChange={(e) => setFilterSituacao(e.target.value)}
                >
                  <option value="">Todos</option>
                  <option value="banido">Só banidos</option>
                  <option value="ativo">Só ativos</option>
                </select>
              </div>
            </div>

            {contagemCanais.length > 0 && (
              <div className="mb-3">
                <p className="mb-1.5 text-xs text-muted-foreground">Canal de chegada (primeiro contato com o site, gravado desde 14/10/2026). Em verde: tudo o que quem chegou por esse canal já pagou (Hub de pagamentos) e quantos pagaram.</p>
                <div className="flex flex-wrap gap-1.5">
                  {(() => {
                    const icone = (canal: string) =>
                      ({ Instagram: '📸', Google: '🔍', Facebook: '📘', WhatsApp: '💬', TikTok: '🎵', 'E-mail': '✉️', Direto: '🔗' } as Record<string, string>)[canal.split(' ')[0]] ?? (canal ? '🌐' : '❔');
                    const reais = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                    type Tipos = { homens?: number; mulheres?: number; casais?: number; outros?: number };
                    const chip = (chave: string, valor: string, rotulo: string, total: number, receita?: { receitaCents: number; pagantes: number }, tipos?: Tipos) => (
                      <button key={chave} type="button" onClick={() => { setFilterCanal(valor); setFilterOrigem(''); }}
                        title={receita ? `${receita.pagantes} pagante(s) · ${reais(receita.receitaCents)} em pagamentos` : 'Nenhum pagamento'}
                        className={`flex flex-col items-start rounded-xl border px-3 py-1 text-left text-xs leading-tight transition-colors ${filterCanal === valor ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary/50'}`}>
                        <span>{rotulo} <strong>{total.toLocaleString('pt-BR')}</strong></span>
                        <span className={filterCanal === valor ? 'opacity-90' : 'text-emerald-600 dark:text-emerald-400'}>
                          {receita ? `${reais(receita.receitaCents)} · ${receita.pagantes} pag.` : 'R$ 0,00'}
                        </span>
                        {tipos && (
                          <span className={filterCanal === valor ? 'opacity-90' : 'text-muted-foreground'}>
                            👨 {tipos.homens ?? 0} · 👩 {tipos.mulheres ?? 0} · 👫 {tipos.casais ?? 0}{tipos.outros ? ` · ⚧ ${tipos.outros}` : ''}
                          </span>
                        )}
                      </button>
                    );
                    const somaTipos = contagemCanais.reduce<Tipos>((acc, c) => ({
                      homens: (acc.homens ?? 0) + (c.homens ?? 0), mulheres: (acc.mulheres ?? 0) + (c.mulheres ?? 0),
                      casais: (acc.casais ?? 0) + (c.casais ?? 0), outros: (acc.outros ?? 0) + (c.outros ?? 0),
                    }), {});
                    const totalReceita = [...receitaCanais.values()].reduce(
                      (acc, r) => ({ receitaCents: acc.receitaCents + r.receitaCents, pagantes: acc.pagantes + r.pagantes }),
                      { receitaCents: 0, pagantes: 0 });
                    return [
                      chip('__todos__', '', 'Todos', contagemCanais.reduce((soma, c) => soma + c.total, 0), totalReceita, somaTipos),
                      ...contagemCanais.map((c) => chip(c.canal || '__sem__', c.canal || '__sem__', `${icone(c.canal)} ${c.canal || 'Sem registro'}`, c.total, receitaCanais.get(c.canal), c)),
                    ];
                  })()}
                </div>
              </div>
            )}

            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {isLoadingMoreUsers && users.length === 0
                  ? 'Buscando…'
                  : <>
                      <strong className="text-foreground">{numero('usuarios', usersTotal)}</strong> usuário(s) encontrado(s)
                      {showOnlyShowcase ? <> · {filteredUsers.length} na vitrine</> : null}
                    </>}
              </p>
              {(filterCity || filterState || filterCreatedFrom || filterCreatedTo || searchQuery || filterOrigem || filterVerificado || filterSituacao || filterCanal) && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterCity('');
                    setFilterState('');
                    setFilterCreatedFrom('');
                    setFilterCreatedTo('');
                    setFilterOrigem('');
                    setFilterVerificado('');
                    setFilterSituacao('');
                    setFilterCanal('');
                  }}
                >
                  Limpar filtros
                </button>
              )}
            </div>

            <div className="space-y-3">
              {filteredUsers.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between p-4 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Avatar>
                      <AvatarImage src={entry.avatar || undefined} />
                      <AvatarFallback>{entry.name[0]}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{entry.name}</p>
                        {entry.gender && (
                          <Badge variant="outline" className="text-xs">
                            {(() => {
                              const g = entry.gender.toLowerCase();
                              if (g.startsWith('casal')) return '👫 Casal';
                              if (g === 'homem' || g.startsWith('homem')) return '👨 Homem';
                              if (g === 'mulher' || g.startsWith('mulher')) return '👩 Mulher';
                              return `⚧ ${entry.gender}`;
                            })()}
                          </Badge>
                        )}
                        {entry.fromPromoter ? (
                          <Badge className="bg-violet-500/15 text-violet-500 border border-violet-500/30 text-xs">📣 Promotor</Badge>
                        ) : entry.signupSource ? (
                          <Badge
                            className="bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-xs"
                            title={`Cadastrou-se pela página ${entry.signupSource}`}
                          >
                            🔎 {nomeDaPagina(entry.signupSource)}
                          </Badge>
                        ) : null}
                        {/* Canal do primeiro contato (Instagram, Google, Direto...). Antes
                            de 14/10/2026 não era gravado: aí vale o selo antigo. */}
                        {entry.origemCanal && !(entry.signupSource && entry.origemCanal.startsWith('Páginas')) ? (
                          <Badge variant="outline" className="text-xs" title="De onde a pessoa chegou ao site pela primeira vez">
                            {({ Instagram: '📸', Google: '🔍', Facebook: '📘', WhatsApp: '💬', TikTok: '🎵', 'E-mail': '✉️', Direto: '🔗' } as Record<string, string>)[entry.origemCanal.split(' ')[0]] ?? '🌐'} {entry.origemCanal}
                          </Badge>
                        ) : !entry.fromPromoter && !entry.signupSource ? (
                          <Badge variant="outline" className="text-xs text-muted-foreground">Cadastro direto</Badge>
                        ) : null}
                        {entry.isPremium && <Badge className="bg-gold text-black text-xs">Premium</Badge>}
                        {entry.isAdmin && <Badge variant="secondary" className="text-xs">Admin</Badge>}
                        {entry.status === 'banned' && <Badge variant="destructive" className="text-xs">Banido</Badge>}
                        {entry.exclusao
                          ? <Badge variant="destructive" className="text-xs">Excluída pelo usuário</Badge>
                          : entry.isDeactivated && <Badge variant="outline" className="text-xs">Conta desativada</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">{entry.email || 'Sem e-mail público'}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {entry.city || entry.state ? (
                          <span>Local: {[entry.city, entry.state].filter(Boolean).join('/')}</span>
                        ) : null}
                        {entry.createdAt ? <span>Cadastro: {formatDateTime(entry.createdAt)}</span> : null}
                        <span>Último acesso: {entry.isOnline ? 'Online agora' : formatDateTime(entry.lastSeenAt)}</span>
                        <span>
                          {entry.isPremium ? 'Assinatura' : 'Trial'}: <strong className="text-foreground">{formatAccessRemaining(entry)}</strong>
                        </span>
                        {entry.hubAccessStatus ? <span>Status Hub: {entry.hubAccessStatus}</span> : null}
                        {entry.isDeactivated && !entry.exclusao ? <span>Desativada em: {formatDateTime(entry.deactivatedAt)}</span> : null}
                      </div>
                      {/* Conta excluída: quem era e por que saiu. */}
                      {entry.exclusao ? (
                        <div className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs">
                          <p className="font-semibold text-destructive">
                            Excluída pelo próprio usuário em {formatDateTime(entry.exclusao.em)}
                          </p>
                          <p className="text-muted-foreground">
                            Era: <span className="font-medium text-foreground">{entry.exclusao.nome || 'nome não registrado'}</span>
                            {entry.exclusao.email ? ` · ${entry.exclusao.email}` : ''}
                          </p>
                          <p className="text-muted-foreground">
                            Motivo: <span className="font-medium text-foreground">{deletionReasonLabel(entry.exclusao.motivo)}</span>
                          </p>
                          {entry.exclusao.motivoTexto ? (
                            <p className="mt-0.5 italic text-muted-foreground">“{entry.exclusao.motivoTexto}”</p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Badge variant="outline" className="gap-1">
                      <Eye className="w-3 h-3" />
                      {entry.reports} denúncias
                    </Badge>
                    {!entry.isAdmin && (
                      <MudarTipoDoPerfil userId={entry.id} nome={entry.name} generoAtual={entry.gender}
                        onMudou={(novo) => setUsers((prev) => prev.map((u) => (u.id === entry.id ? { ...u, gender: novo } : u)))} />
                    )}
                    {entry.isDeactivated ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyUserId === entry.id}
                        onClick={() => void handleReactivateUser(entry.id)}
                      >
                        Reativar conta
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyUserId === entry.id || entry.isAdmin}
                        onClick={() => void handleDeactivateUser(entry.id)}
                      >
                        Desativar conta
                      </Button>
                    )}
                    {showcaseProfiles.some((p) => p.id === entry.id) ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-amber-400/50 text-amber-600 hover:bg-amber-400/10"
                        disabled={busyUserId === entry.id}
                        onClick={() => void handleRemoveShowcase(entry.id)}
                      >
                        ★ Remover vitrine
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyUserId === entry.id || entry.isAdmin}
                        onClick={() => void handleMarkShowcase(entry.id)}
                      >
                        ☆ Vitrine
                      </Button>
                    )}
                    {entry.status === 'banned' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyUserId === entry.id}
                        onClick={() => void handleUnbanUser(entry.id)}
                      >
                        Desbanir
                      </Button>
                    ) : (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busyUserId === entry.id || entry.isAdmin}
                        onClick={() => void handleBanUser(entry.id)}
                      >
                        <Ban className="w-4 h-4 mr-1" />
                        Banir
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {naoCarregou('usuarios') ? (
                <NaoCarregou oQue="Usuários" onTentar={tentarPainelDeNovo} />
              ) : !isLoading && filteredUsers.length === 0 ? (
                <div className="text-sm text-muted-foreground">Nenhum usuário encontrado.</div>
              ) : null}
              {/* Rolagem infinita: sentinel observado carrega a próxima página sozinho */}
              {!isLoading && hasMoreUsers && (
                <div ref={usersSentinelRef} className="flex items-center justify-center py-4">
                  {isLoadingMoreUsers && (
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
                  )}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="reports">
          <div className="glass rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold">Denúncias pendentes</h3>
              <ConversaDaDenuncia reportId={conversaDaDenuncia} onFechar={() => setConversaDaDenuncia(null)} />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={triandoDenuncias}
                  onClick={() => void handleTriagemIa()}
                >
                  {triandoDenuncias ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Analisar com IA
                </Button>
                <Badge variant="outline" className="gap-1">
                  <Flag className="w-3 h-3" />
                  {numero('denuncias', reports.length)} pendente(s)
                </Badge>
              </div>
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-muted-foreground">Carregando...</div>
            ) : naoCarregou('denuncias') ? (
              <NaoCarregou oQue="Denúncias" onTentar={tentarPainelDeNovo} />
            ) : reports.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Check className="w-12 h-12 mx-auto mb-4" />
                <p>Nenhuma denúncia pendente.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {reports.map((report) => (
                  <div key={report.id} className="rounded-lg border bg-secondary/20 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="destructive" className="text-xs capitalize">
                            {report.targetType === 'user' ? 'Perfil' : report.targetType === 'story' ? 'Story' : report.targetType}
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            {report.reason === 'fake' ? 'Perfil falso' :
                             report.reason === 'spam' ? 'Spam' :
                             report.reason === 'harassment' ? 'Assédio' :
                             report.reason === 'inappropriate' ? 'Conteúdo inapropriado' :
                             report.reason === 'underage' ? 'Menor de idade' : 'Outro motivo'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{formatDateTime(report.createdAt)}</span>
                          {report.ia ? (
                            <Badge
                              className={cn(
                                'text-xs',
                                report.ia.gravidade >= 5 ? 'bg-destructive text-white'
                                  : report.ia.gravidade >= 3 ? 'bg-amber-500 text-black'
                                    : 'bg-secondary text-secondary-foreground'
                              )}
                            >
                              IA: {ACOES_IA[report.ia.acao] ?? report.ia.acao} · gravidade {report.ia.gravidade}/5
                            </Badge>
                          ) : null}
                        </div>
                        {report.ia?.justificativa ? (
                          <p className="rounded-md bg-primary/5 px-2 py-1 text-xs text-muted-foreground">
                            🤖 {report.ia.justificativa}
                          </p>
                        ) : null}
                        <p className="font-medium">
                          Denunciado:{' '}
                          {report.perfilId ? (
                            <button type="button" onClick={() => setPerfilDenunciado(report.perfilId!)} className="text-brand-pink hover:underline">
                              {report.targetName || report.targetId}
                            </button>
                          ) : (
                            <span>{report.targetName || report.targetId}</span>
                          )}
                          {report.perfilId && (
                            <a href={`/users/${encodeURIComponent(report.perfilId)}`} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center text-muted-foreground hover:text-brand-pink" title="Abrir o perfil completo em outra aba">
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {report.targetType === 'post' && report.targetId && (
                            <a href={`/feed?postId=${encodeURIComponent(report.targetId)}`} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs text-muted-foreground hover:text-brand-pink hover:underline">ver o post</a>
                          )}
                          {report.targetType === 'story' && (
                            report.storyMedia ? (
                              <a href={resolveServerUrl(report.storyMedia.url)} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs text-muted-foreground hover:text-brand-pink hover:underline">
                                ver o story ({report.storyMedia.mimeType.startsWith('video/') ? 'vídeo' : 'foto'})
                              </a>
                            ) : (
                              <span className="ml-2 text-xs text-muted-foreground">(story já apagado)</span>
                            )
                          )}
                        </p>
                        {report.historico && (
                          <p className={cn('inline-flex flex-wrap items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold',
                            report.historico.pessoas >= 3 ? 'bg-destructive/15 text-destructive' : report.historico.total >= 2 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'bg-muted text-muted-foreground')}>
                            🚩 {report.historico.total} {report.historico.total === 1 ? 'denúncia' : 'denúncias'} contra este perfil
                            {' '}· de {report.historico.pessoas} {report.historico.pessoas === 1 ? 'pessoa' : 'pessoas diferentes'}
                            {report.historico.pendentes > 1 ? ` · ${report.historico.pendentes} pendentes` : ''}
                            {report.historico.pessoas >= 3 ? ' · ⚠️ padrão: avalie com cuidado' : ''}
                          </p>
                        )}
                        <p className="text-sm text-muted-foreground">
                          Por: {report.reporterName}
                          {report.reporterEmail ? ` (${report.reporterEmail})` : ''}
                        </p>
                        {(report.conversasDoDenunciado ?? 0) > 0 && (
                          <button type="button" onClick={() => setConversaDaDenuncia(report.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-primary/30 px-3 py-1 text-xs font-semibold text-brand-pink hover:bg-primary/5">
                            💬 Conversas do denunciado ({report.conversasDoDenunciado}){report.temConversa ? ' · inclui a de quem denunciou' : ''}
                          </button>
                        )}
                        {report.details && (
                          <p className="text-sm text-muted-foreground italic">"{report.details}"</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0 justify-end">
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={busyReportId === report.id}
                          onClick={() => void handleResolveReport(report.id, 'ban')}
                        >
                          <Ban className="w-4 h-4 mr-1" />
                          {report.targetType === 'user' ? 'Banir' : 'Banir autor'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-amber-500/50 text-amber-600 hover:bg-amber-500/10"
                          disabled={busyReportId === report.id}
                          onClick={() => void handleResolveReport(report.id, 'warn')}
                        >
                          <AlertTriangle className="w-4 h-4 mr-1" />
                          Advertir
                        </Button>
                        {report.targetType !== 'user' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-destructive/50 text-destructive hover:bg-destructive/10"
                            disabled={busyReportId === report.id}
                            onClick={() => void handleResolveReport(report.id, 'remove_content')}
                          >
                            <Trash2 className="w-4 h-4 mr-1" />
                            Remover conteúdo
                          </Button>
                        )}
                        {report.perfilId && (
                          <MudarTipoDoPerfil userId={report.perfilId} nome={report.targetName || 'o denunciado'} className="py-1.5" />
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busyReportId === report.id}
                          onClick={() => void handleResolveReport(report.id, 'dismiss')}
                        >
                          <Check className="w-4 h-4 mr-1" />
                          Descartar
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <AdminDenunciasDescartadas onReaberta={() => void recarregarDenuncias()} />
          </div>
        </TabsContent>

        <TabsContent value="finance">
          {/* Painel de Assinaturas — dados reais de billing (Hub) */}
          <Card className="p-6 glass mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h3 className="font-semibold text-lg">Painel de Assinaturas</h3>
              {subAnalytics && (
                <span className="text-xs text-muted-foreground">
                  {subAnalytics.product?.name ?? 'NoSigilo'} · atualizado {new Date(subAnalytics.generatedAt).toLocaleString('pt-BR')}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mb-4">Faturamento, churn, retenção e projeção — com valores reais de pagamentos. Compra de tokens soma no faturamento; MRR, churn e ticket médio são só de assinaturas.</p>

            {subAnalyticsLoading ? (
              <div className="flex justify-center py-10">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
              </div>
            ) : (subAnalyticsError || !subAnalytics) ? (
              <NaoCarregou oQue="Painel de Assinaturas" onTentar={() => setTentativaAssinaturas((n) => n + 1)} />
            ) : (() => {
              const a = subAnalytics;
              const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
              // Tokens: produto à parte, soma no faturamento (não em MRR/churn/ARPU).
              const tkMes = (mes: string) => a.tokens?.porMes[mes] ?? 0;
              const tkDia = (dia: string) => a.tokens?.porDia[dia] ?? 0;
              const maxRev = Math.max(1, ...a.monthly.map((m) => m.revenueCents + tkMes(m.month)));
              const maxProj = Math.max(1, ...a.projection.map((m) => m.projectedRevenueCents));
              const fmtMonth = (m: string) => { const [y, mo] = m.split('-'); return `${mo}/${y.slice(2)}`; };
              const kpis = [
                { label: 'Assinantes ativos', value: String(a.summary.activeSubscribers), tone: 'text-foreground' },
                { label: 'MRR (receita mensal)', value: brl(a.summary.mrrCents), tone: 'text-success' },
                { label: 'Faturamento 12 meses (assinaturas)', value: brl(a.summary.revenueLast12moCents), tone: 'text-success' },
                ...(a.tokens ? [
                  { label: `Tokens 12 meses (${a.tokens.compras12m} compras · ${a.tokens.compradores12m} compradores)`, value: brl(a.tokens.total12mCents), tone: 'text-amber-500' },
                  { label: 'Faturamento total 12m (assinaturas + tokens)', value: brl(a.summary.revenueLast12moCents + a.tokens.total12mCents), tone: 'text-success' },
                ] : []),
                { label: 'Projeção próximos 12m', value: brl(a.summary.projectedNext12moCents), tone: 'text-brand-pink' },
                { label: 'Novos (12m)', value: `+${a.summary.newLast12mo}`, tone: 'text-brand-pink' },
                { label: 'Não renovaram (12m)', value: String(a.summary.churnedLast12mo), tone: 'text-destructive' },
                { label: 'Churn / Retenção', value: `${a.summary.churnRatePct}% / ${a.summary.retentionRatePct}%`, tone: 'text-foreground' },
                { label: 'Ticket médio (ARPU)', value: brl(a.summary.arpuCents), tone: 'text-foreground' },
                ...(a.triais ? [{
                  label: `Triais convertidos (${a.triais.taxaPct.toString().replace('.', ',')}% dos ${a.triais.encerrados} encerrados · ${a.triais.emAndamento} em teste agora)`,
                  value: `${a.triais.convertidos} de ${a.triais.total}`,
                  tone: 'text-success',
                }] : []),
              ];
              return (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {kpis.map((k) => (
                      <div key={k.label} className="rounded-xl bg-secondary/30 p-4">
                        <p className={`text-xl font-bold ${k.tone}`}>{k.value}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{k.label}</p>
                      </div>
                    ))}
                  </div>

                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Faturamento — últimos 12 meses</h4>
                    {(() => {
                      const current = a.monthly[a.monthly.length - 1];
                      if (!current) return null;
                      const now = new Date(a.generatedAt);
                      const [cy, cm] = current.month.split('-').map(Number);
                      if (now.getFullYear() !== cy || now.getMonth() + 1 !== cm) return null; // só mostra p/ o mês corrente
                      const daysInMonth = new Date(cy, cm, 0).getDate();
                      const daysElapsed = Math.min(now.getDate(), daysInMonth);
                      const tokensMesCents = tkMes(current.month);
                      const realizadoCents = current.revenueCents + tokensMesCents;
                      // Média dos últimos 7 dias COMPLETOS (01/12/2026): antes era realizado ÷
                      // dias corridos, e no dia 1 o dia ainda em andamento × 31 dava uma
                      // previsão sem sentido. Previsto = realizado + média × o que falta
                      // (o resto de hoje e os dias seguintes).
                      const hojeChave = new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
                      const completos = (a.daily ?? []).filter((d) => d.day < hojeChave).slice(-7);
                      const dailyAvgCents = completos.length > 0
                        ? completos.reduce((n, d) => n + d.revenueCents + tkDia(d.day), 0) / completos.length
                        : (daysElapsed > 0 ? realizadoCents / daysElapsed : 0);
                      const horaBr = (now.getUTCHours() + 21) % 24 + now.getUTCMinutes() / 60;
                      const faltaDias = (daysInMonth - daysElapsed) + Math.max(0, 1 - horaBr / 24);
                      const projectedCents = realizadoCents + dailyAvgCents * faltaDias;
                      // Crescimento projetado vs mês anterior — compara mês completo com mês
                      // completo (previsto de fim de mês vs. total já fechado do mês passado),
                      // já que o mês atual ainda está em andamento.
                      const previous = a.monthly[a.monthly.length - 2];
                      const anteriorCents = previous ? previous.revenueCents + tkMes(previous.month) : 0;
                      const growthPct = previous && anteriorCents > 0
                        ? ((projectedCents - anteriorCents) / anteriorCents) * 100
                        : null;
                      return (
                        <div className="mb-3 flex flex-wrap gap-4 rounded-xl border border-primary/20 bg-primary/5 p-3">
                          <div>
                            <p className="text-[11px] text-muted-foreground">Realizado até agora ({daysElapsed}/{daysInMonth} dias)</p>
                            <p className="text-sm font-bold text-success">{brl(realizadoCents)}</p>
                            {a.tokens && (
                              <p className="text-[10px] text-muted-foreground">{brl(current.revenueCents - (current.cardRevenueCents ?? 0))} Pix{current.cardRevenueCents ? <> + <span className="text-sky-600 dark:text-sky-400">{brl(current.cardRevenueCents)} cartão</span></> : null} + <span className="text-amber-500">{brl(tokensMesCents)} tokens</span></p>
                            )}
                          </div>
                          <div className="border-l border-border/40 pl-4">
                            <p className="text-[11px] text-muted-foreground">Média por dia (últimos 7 dias completos)</p>
                            <p className="text-sm font-bold text-foreground">{brl(dailyAvgCents)}</p>
                          </div>
                          <div className="border-l border-border/40 pl-4">
                            <p className="text-[11px] text-muted-foreground">Previsto até o fim do mês (realizado + média × dias que faltam)</p>
                            <p className="text-sm font-bold text-brand-pink">{brl(projectedCents)}</p>
                          </div>
                          {growthPct !== null && (
                            <div className="border-l border-border/40 pl-4">
                              <p className="text-[11px] text-muted-foreground">Crescimento vs. mês anterior ({fmtMonth(previous!.month)})</p>
                              <p className={`text-sm font-bold ${growthPct >= 0 ? 'text-success' : 'text-destructive'}`}>
                                {growthPct >= 0 ? '+' : ''}{growthPct.toFixed(1)}%
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex h-40 items-end gap-1.5">
                      {a.monthly.map((m) => (
                        <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${fmtMonth(m.month)}: ${brl(m.revenueCents)} assinaturas + ${brl(tkMes(m.month))} tokens`}>
                          {tkMes(m.month) > 0 && (
                            <div className="w-full rounded-t bg-gradient-to-t from-amber-500 to-amber-300" style={{ height: `${(tkMes(m.month) / maxRev) * 100}%` }} />
                          )}
                          <div className={`w-full bg-gradient-to-t from-emerald-600 to-emerald-400 ${tkMes(m.month) > 0 ? '' : 'rounded-t'}`} style={{ height: `${Math.max(2, (m.revenueCents / maxRev) * 100)}%` }} />
                          <span className="text-[9px] text-muted-foreground">{fmtMonth(m.month)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <AdminTabelaAssinaturas a={a} vista={vistaAssinaturas} onVista={setVistaAssinaturas} />
                  </div>

                  <div>
                    <h4 className="mb-1 text-sm font-semibold">Projeção — próximos 12 meses</h4>
                    <p className="mb-2 text-xs text-muted-foreground">
                      Estimativa a partir do MRR atual e do crescimento líquido recente ({a.summary.netMonthlyGrowthPct}%/mês). É projeção, não garantia.
                    </p>
                    <div className="flex h-32 items-end gap-1.5">
                      {a.projection.map((m) => (
                        <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${fmtMonth(m.month)}: ${brl(m.projectedRevenueCents)}`}>
                          <div className="w-full rounded-t bg-gradient-to-t from-primary/70 to-primary/30" style={{ height: `${Math.max(2, (m.projectedRevenueCents / maxProj) * 100)}%` }} />
                          <span className="text-[9px] text-muted-foreground">{fmtMonth(m.month)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="p-6 glass">
              <h3 className="font-semibold mb-4">Resumo Financeiro</h3>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Receita Total</span>
                  <span className="text-2xl font-bold text-success">
                    {numero('financas', `R$ ${Number(finance.revenue || 0).toLocaleString('pt-BR')}`)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Assinantes Ativos</span>
                  <span className="font-semibold">{numero('financas', Number(finance.subscribers || 0))}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Novos Hoje</span>
                  <span className="font-semibold text-brand-pink">{numero('financas', `+${Number(finance.newToday || 0)}`)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Taxa de Churn</span>
                  <span className="font-semibold">{numero('financas', `${Number(finance.churnRate || 0)}%`)}</span>
                </div>
              </div>
            </Card>

            <Card className="p-6 glass">
              <h3 className="font-semibold mb-4">Leitura atual da API</h3>
              <div className="space-y-3 text-sm text-muted-foreground">
                <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30">
                  <span>Usuários carregados</span>
                  <span className="font-semibold text-foreground">{numero('usuarios', `${users.length} / ${usersTotal}`)}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30">
                  <span>Online simultâneos</span>
                  <span className="font-semibold text-foreground">{numero('usuarios', usersOnlineNow)}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30">
                  <span>Fotos retornadas</span>
                  <span className="font-semibold text-foreground">{numero('fotos', photos.length)}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30">
                  <span>Logs retornados</span>
                  <span className="font-semibold text-foreground">{numero('logs', logs.length)}</span>
                </div>
              </div>
            </Card>
          </div>

          {/* Funil de conversão: cadastro → uso → paywall → PIX → assinatura */}
          <Card className="p-6 glass mt-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="font-semibold">Funil de conversão</h3>
                <p className="text-xs text-muted-foreground">
                  Onde os usuários caem fora entre cadastrar e assinar — para saber onde investir para aumentar a conversão.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {[
                  { value: 'all' as const, label: 'Todos' },
                  { value: '7' as const, label: '7 dias' },
                  { value: '30' as const, label: '30 dias' },
                  { value: '90' as const, label: '90 dias' },
                ].map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant={funnelPeriod === option.value ? 'default' : 'outline'}
                    className="h-8 px-3 text-xs"
                    onClick={() => setFunnelPeriod(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
            {funnelPeriod !== 'all' && (
              <p className="mt-1 text-xs text-brand-pink">
                Mostrando apenas quem se cadastrou nos últimos {funnelPeriod} dias (coorte).
              </p>
            )}

            {funnelLoading ? (
              <div className="flex justify-center py-10">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
              </div>
            ) : !funnel ? (
              <NaoCarregou className="mt-4" oQue="Funil de conversão" onTentar={() => setTentativaFunil((n) => n + 1)} />
            ) : (() => {
              const f = funnel;
              const max = Math.max(1, ...f.funnel.map((s) => s.count));
              const nc = f.nonConverters;
              return (
                <div className="mt-4 space-y-6">
                  {/* Funil visual */}
                  <div className="space-y-2">
                    {f.funnel.map((s, i) => {
                      const pctOfMax = Math.max(4, Math.round((s.count / max) * 100));
                      const dropFromPrev = i > 0 ? f.funnel[i - 1].count - s.count : 0;
                      return (
                        <div key={s.stage}>
                          <div className="flex items-center justify-between text-xs mb-0.5">
                            <span className="text-muted-foreground">{s.stage}</span>
                            <span className="font-semibold">{s.count}</span>
                          </div>
                          <div className="h-6 w-full rounded-md bg-secondary/30 overflow-hidden">
                            <div
                              className="h-full rounded-md bg-gradient-to-r from-primary/60 to-primary"
                              style={{ width: `${pctOfMax}%` }}
                            />
                          </div>
                          {i > 0 && dropFromPrev > 0 && (
                            <p className="mt-0.5 text-[10px] text-destructive">−{dropFromPrev} não avançaram desta etapa</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-secondary/30 p-4">
                      <p className="text-2xl font-bold text-brand-pink">{f.overallConversionPct}%</p>
                      <p className="text-xs text-muted-foreground">Conversão geral (cadastro → assinante)</p>
                    </div>
                    <div className="rounded-xl bg-secondary/30 p-4">
                      <p className="text-2xl font-bold text-foreground">{f.conversionByEngagement.engaged.ratePct}% <span className="text-sm text-muted-foreground font-normal">vs</span> {f.conversionByEngagement.notEngaged.ratePct}%</p>
                      <p className="text-xs text-muted-foreground">Converte quem usa o app (postou/curtiu/mandou msg) vs quem não usa</p>
                    </div>
                  </div>

                  {/* Comportamento de quem viu o paywall e não assinou */}
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">
                      Viram que precisam pagar e não assinaram: <span className="text-destructive">{nc.total}</span> usuário(s)
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg bg-secondary/30 p-3">
                        <p className="text-xl font-bold text-destructive">{nc.neverEngaged}</p>
                        <p className="text-xs text-muted-foreground">Nunca usaram o app de verdade — cadastraram e sumiram</p>
                      </div>
                      <div className="rounded-lg bg-secondary/30 p-3">
                        <p className="text-xl font-bold text-amber-500">{nc.engagedNoPix}</p>
                        <p className="text-xs text-muted-foreground">Usaram o app, viram o paywall, mas nem tentaram pagar</p>
                      </div>
                      <div className="rounded-lg bg-secondary/30 p-3">
                        <p className="text-xl font-bold text-orange-500">{nc.generatedPixNoPay}</p>
                        <p className="text-xs text-muted-foreground">Chegaram a gerar o PIX, mas não pagaram</p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Leitura: se <strong>"nunca usaram"</strong> for o maior grupo, o problema é o produto não engajar antes do trial acabar
                      (onboarding/primeira experiência). Se for <strong>"usaram e não tentaram pagar"</strong>, o preço/oferta não convenceu
                      quem já viu valor — teste preço, trial mais longo ou oferta de desconto na hora do paywall. Se for
                      <strong> "gerou PIX e não pagou"</strong>, é fricção no checkout — use a lista de "Quem gerou o PIX e não pagou" abaixo
                      para recuperar diretamente.
                    </p>
                  </div>
                </div>
              );
            })()}
          </Card>

          {/* Abandono de PIX — gerou o código mas não pagou (carência de 24h) */}
          <Card className="p-6 glass mt-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">Abandono de PIX</h3>
                <p className="text-xs text-muted-foreground">
                  Usuários que geraram o PIX há mais de {pixAbandon?.graceHours ?? 24}h e ainda não assinaram.
                </p>
              </div>
            </div>
            {pixAbandon && pixAbandon.eligibleUsers > 0 ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg bg-secondary/30 p-4">
                  <p className="text-3xl font-bold text-destructive">{pixAbandon.abandonmentRate}%</p>
                  <p className="text-xs text-muted-foreground">Taxa de abandono</p>
                </div>
                <div className="rounded-lg bg-secondary/30 p-4">
                  <p className="text-3xl font-bold text-foreground">{pixAbandon.abandonedUsers}</p>
                  <p className="text-xs text-muted-foreground">Desistiram (de {pixAbandon.eligibleUsers} que geraram)</p>
                </div>
                <div className="rounded-lg bg-secondary/30 p-4">
                  <p className="text-3xl font-bold text-success">{pixAbandon.convertedUsers}</p>
                  <p className="text-xs text-muted-foreground">Geraram e assinaram</p>
                </div>
              </div>
            ) : naoCarregou('pix') ? (
              <NaoCarregou className="mt-4" oQue="Pix não pago" onTentar={tentarPainelDeNovo} />
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                Ainda sem dados elegíveis. A métrica passa a contar as gerações de PIX a partir de agora
                (gerações com menos de 24h ficam em carência).
              </p>
            )}

            {/* Lista: quem gerou o PIX e não pagou (recuperação) */}
            <div className="mt-5 border-t border-border/40 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">Quem gerou o PIX e não pagou</p>
                  <p className="text-xs text-muted-foreground">Lista de usuários para recuperar (não são premium/licenciados hoje).</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => void loadPixAbandoners()} disabled={pixAbandonersLoading}>
                    <RefreshCw className={`w-4 h-4 ${pixAbandonersLoading ? 'animate-spin' : ''}`} /> Ver lista
                  </Button>
                  {pixAbandoners && pixAbandoners.length > 0 && (
                    <Button variant="outline" size="sm" onClick={handleExportAbandonersCsv}>
                      <ExternalLink className="w-4 h-4" /> Exportar
                    </Button>
                  )}
                </div>
              </div>

              {pixAbandonersLoading ? (
                <div className="flex justify-center py-6">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
                </div>
              ) : pixAbandoners === null ? null : pixAbandoners.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Ninguém pendente — todos que geraram PIX (há +24h) já pagaram. 🎉</p>
              ) : (
                <>
                  <p className="mt-3 text-sm">
                    <strong className="text-destructive">{pixAbandoners.length}</strong> usuário(s) geraram o PIX e não pagaram.
                  </p>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3">Usuário</th>
                          <th className="px-3 py-2">Cidade</th>
                          <th className="px-3 py-2 text-right">Tentativas</th>
                          <th className="px-3 py-2 text-right">Última geração</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pixAbandoners.slice(0, 200).map((u) => (
                          <tr key={u.id} className="border-b border-border/30">
                            <td className="py-1.5 pr-3">
                              <span className="font-medium">{u.name || '—'}</span>
                              <span className="block text-xs text-muted-foreground">{u.email}</span>
                            </td>
                            <td className="px-3 py-1.5">{[u.city, u.state].filter(Boolean).join(', ') || '—'}</td>
                            <td className="px-3 py-1.5 text-right">{u.attempts}</td>
                            <td className="px-3 py-1.5 text-right text-xs text-muted-foreground">
                              {u.lastGeneratedAt ? new Date(u.lastGeneratedAt).toLocaleString('pt-BR') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {pixAbandoners.length > 200 && (
                    <p className="mt-2 text-xs text-muted-foreground">Mostrando 200 de {pixAbandoners.length}. O "Exportar" traz todos.</p>
                  )}
                </>
              )}
            </div>
          </Card>

          {/* Pix x cartão x boleto: quantidade, valor e % */}
          <FormasDePagamento />

          {/* ── Finanças por estado ── */}
          <AdminFinancasPorEstado />

          {/* Relatório de MRR — projeção mês a mês */}
          {revenueReport && (() => {
            const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
            const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
            const lbl = (m: string) => { const [y, mm] = m.split('-'); return `${MESES[Number(mm) - 1]}/${y.slice(2)}`; };
            const compacto = (reais: number) => reais >= 1000 ? `${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : String(reais);
            // Só mês a mês, do mês atual até 12 meses à frente (sem o histórico
            // estimado, que achatava tudo e inflava o crescimento).
            const data = revenueReport.projection.map((p) => ({
              month: lbl(p.month),
              valor: Math.round(p.mrrCents / 100),
              pagantes: p.payingUsers,
              real: p.real,
              fimDoAno: p.month === revenueReport.fimDoAno,
            }));
            const novos = revenueReport.novosPorMes;
            return (
              <Card className="mt-6 p-6 glass">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h3 className="font-semibold flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Receita recorrente (MRR) — projeção mês a mês</h3>
                </div>

                <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">MRR atual</p>
                    <p className="text-xl font-bold text-success">{brl(revenueReport.currentMrrCents)}</p>
                    <p className="text-[11px] text-muted-foreground">{revenueReport.payingUsers} assinantes</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">Receita recorrente mensal: o que entra por mês com as assinaturas ativas (assinantes × preço do plano).</p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">ARR (anual)</p>
                    <p className="text-xl font-bold">{brl(revenueReport.arrCents)}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">Receita recorrente anual: MRR × 12. Quanto entraria em um ano se o número de assinantes ficasse igual ao de hoje.</p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">Novos assinantes por mês</p>
                    <p className={cn('text-xl font-bold', novos >= 0 ? 'text-emerald-500' : 'text-destructive')}>
                      {novos >= 0 ? '+' : ''}{novos.toLocaleString('pt-BR')}
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                      Média de assinantes ganhos por mês, já descontando quem saiu, nos meses {revenueReport.baseDaMedia === 'real' ? 'registrados' : 'estimados'}. É o que a projeção soma a cada mês.
                    </p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">MRR em {lbl(revenueReport.fimDoAno)} (fim do ano)</p>
                    <p className="text-xl font-bold text-brand-pink">{brl(revenueReport.projetadoFimDoAnoCents)}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                      Somando os meses, até dezembro devem entrar {brl(revenueReport.receitaAteFimDoAnoCents)}. Daqui a 12 meses: {brl(revenueReport.projected12mCents)}/mês.
                    </p>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 18, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" interval={0} />
                      <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v) => `R$${compacto(Number(v))}`} />
                      <Tooltip
                        formatter={(v: any, _n: any, item: any) => [
                          `${Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} · ${Number(item?.payload?.pagantes || 0).toLocaleString('pt-BR')} assinantes`,
                          item?.payload?.real ? 'Atual (real)' : 'Projeção',
                        ]}
                        contentStyle={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }}
                      />
                      <Bar dataKey="valor" radius={[4, 4, 0, 0]}>
                        {data.map((d) => (
                          <Cell key={d.month} fill={d.real ? '#10b981' : d.fimDoAno ? '#db2777' : '#eb477899'} />
                        ))}
                        <LabelList dataKey="valor" position="top" formatter={(v: any) => compacto(Number(v))} style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Mês atual (real)</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#eb477899]" /> Projeção</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-pink-600" /> Fim do ano</span>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Projeção linear: cada mês soma {novos.toLocaleString('pt-BR')} assinantes ao anterior, no preço atual do plano ({brl(revenueReport.planPriceCents)}). É estimativa, não garantia, e o mês atual ainda está em andamento.
                </p>
              </Card>
            );
          })()}

          {/* Receita ativa com cancelamentos — dados reais de pagamento do Hub.
              A seção de cima só soma assinantes; esta desconta, todo mês, a
              média de quem não renovou (em %) e soma a média de novos. */}
          {subAnalytics && subAnalytics.monthly.length > 0 && (() => {
            const a = subAnalytics;
            const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
            const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
            const lbl = (m: string) => { const [y, mm] = m.split('-'); return `${MESES[Number(mm) - 1]}/${y.slice(2)}`; };
            const compacto = (reais: number) => reais >= 1000 ? `${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : String(reais);

            // Base ativa no começo de cada mês, reconstruída de trás para frente a
            // partir dos ativos de hoje: início = fim − novos + cancelados.
            const meses = [...a.monthly].sort((x, y) => x.month.localeCompare(y.month));
            const inicioDoMes = new Map<string, number>();
            let fim = a.summary.activeSubscribers;
            for (let i = meses.length - 1; i >= 0; i--) {
              const inicio = Math.max(0, fim - meses[i].newCustomers + meses[i].churned);
              inicioDoMes.set(meses[i].month, inicio);
              fim = inicio;
            }
            // Taxa de cancelamento só do mês atual (a partir de setembro/26, a
            // pedido: os meses anteriores tinham base pequena e distorciam a média).
            const mesAtual = meses[meses.length - 1].month;
            const atual = meses[meses.length - 1];
            const inicioAtual = inicioDoMes.get(mesAtual) ?? 0;
            const cancelRealPct = inicioAtual > 0 ? Math.round(Math.min(1, atual.churned / inicioAtual) * 1000) / 10 : 0;

            // Novos assinantes = cadastros na plataforma × % desses que assinam.
            // Cadastros do mês atual projetados para o mês inteiro pelo ritmo diário.
            const cadAtual = revenueReport?.cadastrosPorMes.find((c) => c.month === mesAtual)?.cadastros ?? 0;
            const diaDoMes = revenueReport?.diaDoMes || 1;
            const diasNoMes = revenueReport?.diasNoMes || 30;
            const cadastrosReal = Math.round((cadAtual / diaDoMes) * diasNoMes);
            // Conversão: novos pagantes do mês ÷ cadastros do mês (os dois até hoje).
            const conversaoRealPct = cadAtual > 0 ? Math.round((atual.newCustomers / cadAtual) * 1000) / 10 : 0;

            const cancelPct = simCancelPct ?? cancelRealPct;
            const cadastrosMes = simCadastrosMes ?? cadastrosReal;
            const conversaoPct = simConversaoPct ?? conversaoRealPct;
            const novosMes = Math.round(cadastrosMes * (conversaoPct / 100));
            const ticket = a.summary.arpuCents || revenueReport?.planPriceCents || 990;
            const somaMes = (m: string, n: number) => {
              const [y, mm] = m.split('-').map(Number);
              const d = new Date(Date.UTC(y, mm - 1 + n, 1));
              return d.toISOString().slice(0, 7);
            };

            const serie: Array<{ month: string; label: string; ativos: number; valor: number; real: boolean; fimDoAno: boolean; cancelados: number; novos: number }> = [];
            let ativos = a.summary.activeSubscribers;
            serie.push({ month: mesAtual, label: lbl(mesAtual), ativos, valor: Math.round(a.summary.mrrCents / 100), real: true, fimDoAno: mesAtual.endsWith('-12'), cancelados: 0, novos: 0 });
            for (let i = 1; i <= 12; i++) {
              const m = somaMes(mesAtual, i);
              const cancelados = Math.round(ativos * (cancelPct / 100));
              ativos = Math.max(0, ativos - cancelados + novosMes);
              serie.push({ month: m, label: lbl(m), ativos, valor: Math.round((ativos * ticket) / 100), real: false, fimDoAno: m.endsWith('-12'), cancelados, novos: novosMes });
            }
            const dez = serie.find((p) => p.fimDoAno) ?? serie[serie.length - 1];
            const receita12m = serie.slice(1).reduce((s, p) => s + p.valor, 0);
            const equilibrio = cancelPct > 0 ? Math.round(novosMes / (cancelPct / 100)) : null;
            const simulando = simCancelPct != null || simCadastrosMes != null || simConversaoPct != null;

            return (
              <Card className="mt-6 p-6 glass">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Receita ativa com cancelamentos — próximos 12 meses</h3>
                  <span className="text-[11px] text-muted-foreground">Dados reais de pagamento (Hub)</span>
                </div>
                <p className="mb-4 text-xs text-muted-foreground">
                  Todo mês sai a média de quem não renova (em %) e entra a média de novos assinantes. Mostra para onde a receita vai de verdade, não só quanto entra.
                </p>

                <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">Assinantes ativos hoje</p>
                    <p className="text-xl font-bold text-success">{a.summary.activeSubscribers.toLocaleString('pt-BR')}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">Com pagamento em dia no Hub. MRR real: {brl(a.summary.mrrCents)} (ticket médio {brl(ticket)}).</p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">Cancelamento médio por mês</p>
                    <p className="text-xl font-bold text-destructive">{cancelPct.toLocaleString('pt-BR')}%</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                      De quem estava ativo no início do mês, quantos % não renovaram. Taxa de {lbl(mesAtual)}: {cancelRealPct.toLocaleString('pt-BR')}% ({atual.churned} de {inicioAtual}).
                    </p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">Novos assinantes por mês</p>
                    <p className="text-xl font-bold text-brand-pink">+{novosMes.toLocaleString('pt-BR')}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                      {cadastrosMes.toLocaleString('pt-BR')} cadastros/mês na plataforma × {conversaoPct.toLocaleString('pt-BR')}% que assinam.
                      Em {lbl(mesAtual)}: {cadAtual.toLocaleString('pt-BR')} cadastros até o dia {diaDoMes} e {atual.newCustomers} novos pagantes.
                    </p>
                  </div>
                  <div className="rounded-xl border bg-secondary/30 p-3">
                    <p className="text-xs text-muted-foreground">MRR em {lbl(dez.month)} (fim do ano)</p>
                    <p className="text-xl font-bold text-brand-pink">{brl(dez.valor * 100)}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                      {dez.ativos.toLocaleString('pt-BR')} assinantes. Receita somada dos próximos 12 meses: {brl(receita12m * 100)}.
                    </p>
                  </div>
                </div>

                {/* Simulador: mudar % de cancelamento e novos/mês para ver o efeito */}
                <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-border p-3">
                  <label className="text-xs text-muted-foreground">
                    Simular cancelamento (%/mês)
                    <input
                      type="number" min={0} max={100} step={1}
                      value={cancelPct}
                      onChange={(e) => setSimCancelPct(e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value))))}
                      className="mt-1 block h-9 w-28 rounded-md border bg-background px-2 text-sm text-foreground"
                    />
                  </label>
                  <label className="text-xs text-muted-foreground">
                    Cadastros por mês
                    <input
                      type="number" min={0} step={100}
                      value={cadastrosMes}
                      onChange={(e) => setSimCadastrosMes(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))}
                      className="mt-1 block h-9 w-28 rounded-md border bg-background px-2 text-sm text-foreground"
                    />
                  </label>
                  <label className="text-xs text-muted-foreground">
                    Conversão em assinante (%)
                    <input
                      type="number" min={0} max={100} step={0.5}
                      value={conversaoPct}
                      onChange={(e) => setSimConversaoPct(e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value))))}
                      className="mt-1 block h-9 w-28 rounded-md border bg-background px-2 text-sm text-foreground"
                    />
                  </label>
                  {simulando && (
                    <button type="button" onClick={() => { setSimCancelPct(null); setSimCadastrosMes(null); setSimConversaoPct(null); }} className="h-9 rounded-md px-3 text-xs font-medium text-brand-pink hover:underline">
                      Voltar para a média real
                    </button>
                  )}
                  {equilibrio != null && (
                    <p className="basis-full text-[11px] text-muted-foreground">
                      Com esses números a base tende a se estabilizar em torno de <strong className="text-foreground">{equilibrio.toLocaleString('pt-BR')} assinantes</strong> ({brl(equilibrio * ticket)}/mês): é quando os cancelamentos do mês empatam com os novos.
                    </p>
                  )}
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={serie} margin={{ top: 18, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" interval={0} />
                      <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v) => `R$${compacto(Number(v))}`} />
                      <Tooltip
                        formatter={(v: any, _n: any, item: any) => {
                          const p = item?.payload;
                          const det = p?.real ? `${p.ativos} assinantes` : `${p.ativos} assinantes (−${p.cancelados} +${p.novos})`;
                          return [`${Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} · ${det}`, p?.real ? 'Atual (real)' : 'Projeção'];
                        }}
                        contentStyle={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }}
                      />
                      <Bar dataKey="valor" radius={[4, 4, 0, 0]}>
                        {serie.map((d) => (
                          <Cell key={d.month} fill={d.real ? '#10b981' : d.fimDoAno ? '#7c3aed' : '#8b5cf699'} />
                        ))}
                        <LabelList dataKey="valor" position="top" formatter={(v: any) => compacto(Number(v))} style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Mês atual (real, Hub)</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#8b5cf699]" /> Projeção com cancelamentos</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-600" /> Fim do ano</span>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Conta de cada mês: assinantes do mês anterior − {cancelPct.toLocaleString('pt-BR')}% que cancelam + {novosMes.toLocaleString('pt-BR')} novos ({cadastrosMes.toLocaleString('pt-BR')} cadastros × {conversaoPct.toLocaleString('pt-BR')}%), vezes o ticket médio ({brl(ticket)}). Cadastros e conversão ficam no ritmo de {lbl(mesAtual)}; mude nos campos acima para simular crescimento. É estimativa, não garantia, e o mês atual ainda está em andamento.
                </p>
              </Card>
            );
          })()}
        </TabsContent>

        <TabsContent value="logs">
          <div className="glass rounded-xl p-6">
            <h3 className="font-semibold mb-4">Logs do Sistema</h3>
            {naoCarregou('logs') ? (
              <NaoCarregou oQue="Logs" onTentar={tentarPainelDeNovo} />
            ) : logs.length === 0 ? (
              <div className="text-sm text-muted-foreground">A API atual não retornou logs.</div>
            ) : (
              <div className="space-y-2">
                {logs.map((log, index) => (
                  <div key={log.id || `${log.action || 'log'}-${index}`} className="flex items-center gap-4 p-3 rounded-lg bg-secondary/30 text-sm">
                    <span className="text-muted-foreground w-36">{log.date || '—'}</span>
                    <Badge variant="outline" className="font-mono">{log.action || 'log'}</Badge>
                    <span>{log.user || 'sistema'}</span>
                    {log.details ? <span className="text-muted-foreground">{log.details}</span> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="states">
          <Card className="p-6 glass">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">Cidades sem estado (UF)</h3>
                <p className="text-xs text-muted-foreground">
                  Usuários com cidade preenchida mas sem UF. A maioria é resolvida automaticamente pela base de cidades;
                  o resto você corrige na planilha e importa de volta.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void loadMissingStates()} disabled={missingStateLoading || statesBusy}>
                  <RefreshCw className={`w-4 h-4 ${missingStateLoading ? 'animate-spin' : ''}`} /> Carregar
                </Button>
                <Button size="sm" onClick={() => void handleAutofillStates()} disabled={statesBusy || missingStateMeta.withSuggestion === 0}>
                  <CheckSquare className="w-4 h-4" /> Preencher automático ({missingStateMeta.withSuggestion})
                </Button>
                <Button variant="outline" size="sm" onClick={handleExportStatesCsv} disabled={missingState.length === 0}>
                  <ExternalLink className="w-4 h-4" /> Exportar planilha
                </Button>
                <Button variant="outline" size="sm" onClick={() => statesFileRef.current?.click()} disabled={statesBusy}>
                  <FileText className="w-4 h-4" /> Importar planilha
                </Button>
                <input
                  ref={statesFileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportStatesCsv(f); e.target.value = ''; }}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-lg bg-secondary/30 p-3">
                <p className="text-2xl font-bold">{missingStateMeta.total}</p>
                <p className="text-xs text-muted-foreground">Sem UF</p>
              </div>
              <div className="rounded-lg bg-secondary/30 p-3">
                <p className="text-2xl font-bold text-success">{missingStateMeta.withSuggestion}</p>
                <p className="text-xs text-muted-foreground">Resolvem automático</p>
              </div>
              <div className="rounded-lg bg-secondary/30 p-3">
                <p className="text-2xl font-bold text-destructive">{missingStateMeta.ambiguous}</p>
                <p className="text-xs text-muted-foreground">Ambíguas (mesma cidade em UFs diferentes)</p>
              </div>
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              Na planilha, preencha a coluna <strong>uf</strong> (2 letras, ex: CE) e importe de volta. As colunas
              <strong> id</strong> e <strong>uf</strong> são as únicas usadas — não apague o <strong>id</strong>.
            </p>

            <div className="mt-4 overflow-x-auto">
              {missingStateLoading ? (
                <div className="flex justify-center py-10">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
                </div>
              ) : missingState.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {missingStateMeta.total === 0 ? 'Clique em "Carregar" para buscar os usuários sem UF.' : 'Nenhum usuário sem UF. 🎉'}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Usuário</th>
                      <th className="px-3 py-2">Cidade</th>
                      <th className="px-3 py-2">UF sugerida</th>
                    </tr>
                  </thead>
                  <tbody>
                    {missingState.slice(0, 300).map((u) => (
                      <tr key={u.id} className="border-b border-border/30">
                        <td className="py-1.5 pr-3">
                          <span className="font-medium">{u.name || '—'}</span>
                          <span className="block text-xs text-muted-foreground">{u.email}</span>
                        </td>
                        <td className="px-3 py-1.5">{u.city}</td>
                        <td className="px-3 py-1.5">
                          {u.suggestedState ? (
                            <span className="rounded bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">{u.suggestedState}</span>
                          ) : u.ambiguous ? (
                            <span className="text-xs text-destructive">ambígua — preencha manualmente</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">não encontrada</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {missingState.length > 300 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Mostrando 300 de {missingState.length}. A planilha exporta todos.
                </p>
              )}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="visits">
          <div className="space-y-6">
            {/* A consulta de visitas é pesada (várias queries agregadas) e pode
                falhar por timeout — nesse caso os números abaixo NÃO são reais
                (zerados), então avisamos em vez de deixar parecer que é dado
                verdadeiro. */}
            {visitAnalyticsError && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                <p className="text-sm text-destructive">
                  Não foi possível carregar os dados de visitas agora (a consulta é pesada e pode ter demorado demais). Os números abaixo estão incompletos.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void loadVisitAnalytics()}
                  disabled={visitAnalyticsLoading}
                >
                  {visitAnalyticsLoading ? 'Tentando...' : 'Tentar novamente'}
                </Button>
              </div>
            )}
            {/* ── KPI row ── */}
            <div className="grid gap-3 grid-cols-2 lg:grid-cols-7">
              {[
                { icon: Globe2,           color: 'text-primary',        bg: 'bg-primary/10',       value: visitAnalytics.total.toLocaleString('pt-BR'),       label: 'Total de visitas' },
                { icon: MousePointerClick,color: 'text-amber-500',      bg: 'bg-amber-500/10',     value: visitAnalytics.today.toLocaleString('pt-BR'),       label: 'Últimas 24h' },
                { icon: TrendingUp,       color: 'text-emerald-600',    bg: 'bg-emerald-500/10',   value: visitAnalytics.last7Days.toLocaleString('pt-BR'),   label: 'Últimos 7 dias' },
                { icon: Users,            color: 'text-blue-600',       bg: 'bg-blue-500/10',      value: visitAnalytics.uniqueToday.toLocaleString('pt-BR'), label: 'Únicos (24h)' },
                { icon: Users,            color: 'text-sky-600',        bg: 'bg-sky-500/10',       value: visitAnalytics.uniqueLastHour.toLocaleString('pt-BR'), label: 'Únicos (última hora)' },
                { icon: Users,            color: 'text-emerald-600',    bg: 'bg-emerald-500/15',   value: visitAnalytics.onlineNow.toString(),                label: 'Online agora' },
                { icon: TrendingUp,       color: 'text-purple-600',     bg: 'bg-purple-500/10',    value: visitAnalytics.byDay.length.toString(),             label: 'Dias c/ dados (30d)' },
              ].map(({ icon: Icon, color, bg, value, label }) => (
                <Card key={label} className="p-4 glass">
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center shrink-0`}>
                      <Icon className={`w-4 h-4 ${color}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xl font-bold leading-tight">{value}</p>
                      <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {/* ── Conversão de Homens (funil, retorno, sinal, ação) ── */}
            <Card className="p-5 glass">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">Conversão de Homens</h3>
                  <p className="text-xs text-muted-foreground">
                    Homens cadastrados no período · por que não assinam e se a isca (sinal da vitrine) está convertendo
                  </p>
                </div>
                <div className="flex gap-1">
                  {([[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']] as Array<[1 | 7 | 30, string]>).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMenConvPeriod(v)}
                      className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${menConvPeriod === v ? 'bg-primary text-primary-foreground' : 'bg-secondary/50 text-muted-foreground hover:bg-secondary'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {!menConv ? (
                <p className="text-sm text-muted-foreground">Carregando…</p>
              ) : menConv.funnel.homens === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum homem cadastrado no período.</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {/* Funil */}
                  <div className="rounded-xl border border-border/50 bg-secondary/20 p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-pink">Funil</p>
                    <p className="text-3xl font-bold leading-none">{menConv.funnel.conversaoPct ?? 0}%</p>
                    <p className="mb-3 text-xs text-muted-foreground">{menConv.funnel.assinaram} de {menConv.funnel.homens} assinaram</p>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      <li className="flex justify-between"><span>Não assinaram</span><span className="font-semibold text-foreground">{menConv.funnel.naoAssinaram}</span></li>
                      <li className="flex justify-between"><span>Abriram checkout</span><span className="font-semibold text-foreground">{menConv.funnel.abriramCheckout}</span></li>
                      <li className="flex justify-between"><span>Gerou Pix, não pagou</span><span className="font-semibold text-foreground">{menConv.funnel.gerouPixNaoPagou}</span></li>
                      <li className="flex justify-between"><span>Nunca abriu checkout</span><span className="font-semibold text-amber-500">{menConv.funnel.nuncaAbriuCheckout}</span></li>
                    </ul>
                  </div>
                  {/* Sinal */}
                  <div className="rounded-xl border border-border/50 bg-secondary/20 p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-rose-500">Sinal recebido</p>
                    <p className="text-3xl font-bold leading-none">{menConv.sinal.comSinal}</p>
                    <p className="mb-3 text-xs text-muted-foreground">com sinal · {menConv.sinal.semSinal} sem sinal</p>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      <li className="flex justify-between"><span>Conv. c/ sinal</span><span className="font-semibold text-emerald-600">{menConv.sinal.convPctComSinal ?? 0}%</span></li>
                      <li className="flex justify-between"><span>Conv. s/ sinal</span><span className="font-semibold text-foreground">{menConv.sinal.convPctSemSinal ?? 0}%</span></li>
                    </ul>
                  </div>
                  {/* Retorno */}
                  <div className="rounded-xl border border-border/50 bg-secondary/20 p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-500">Retorno</p>
                    <p className="text-3xl font-bold leading-none">{menConv.retorno.churnPct ?? 0}%</p>
                    <p className="mb-3 text-xs text-muted-foreground">sumiram na 1ª sessão</p>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      <li className="flex justify-between"><span>Não assinantes</span><span className="font-semibold text-foreground">{menConv.retorno.naoAssinantes}</span></li>
                      <li className="flex justify-between"><span>Sumiram 1ª sessão</span><span className="font-semibold text-amber-500">{menConv.retorno.sumiram1aSessao}</span></li>
                      <li className="flex justify-between"><span>Voltaram</span><span className="font-semibold text-emerald-600">{menConv.retorno.voltaram}</span></li>
                    </ul>
                  </div>
                  {/* Ação */}
                  <div className="rounded-xl border border-border/50 bg-secondary/20 p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-violet-500">Engajamento (não assinantes)</p>
                    <p className="text-3xl font-bold leading-none">{menConv.acao.engajouNaoPagou}</p>
                    <p className="mb-3 text-xs text-muted-foreground">engajaram mas não pagaram</p>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      <li className="flex justify-between"><span>Não fez nada</span><span className="font-semibold text-foreground">{menConv.acao.naoFezNada}</span></li>
                      <li className="flex justify-between"><span>Explorou pouco (1–5)</span><span className="font-semibold text-foreground">{menConv.acao.explorouPouco}</span></li>
                    </ul>
                  </div>
                </div>
              )}

              {/* Por que não assinaram: cada homem conta numa etapa só, a mais longe
                  que alcançou (backend/src/ondeParou.ts · docs/por-que-nao-assinaram.md). */}
              {menConv?.porQueNaoAssinaram && menConv.porQueNaoAssinaram.naoAssinaram > 0 && (
                <div className="mt-4 rounded-xl border border-border/50 bg-secondary/20 p-4" data-testid="por-que-nao-assinaram">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-500">Por que não assinaram</p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Dos {menConv.porQueNaoAssinaram.naoAssinaram} homens que não assinaram, onde cada um parou (cada um conta uma vez, na etapa mais longe)
                  </p>
                  <div className="space-y-2">
                    {menConv.porQueNaoAssinaram.etapas.map((e) => (
                      <div key={e.key} className="text-xs">
                        <div className="flex items-center gap-3">
                          <span className="w-56 shrink-0 text-foreground">{e.label}</span>
                          <div className="relative h-4 flex-1 overflow-hidden rounded-full bg-background/50">
                            <div className="h-full rounded-full bg-amber-500/70" style={{ width: `${Math.min(100, e.pct ?? 0)}%` }} />
                          </div>
                          <span className="w-20 shrink-0 text-right font-semibold text-foreground">{e.qtd} · {e.pct ?? 0}%</span>
                        </div>
                        <p className="mt-0.5 pl-0 text-[11px] text-muted-foreground sm:pl-[14.75rem]">→ {e.acao}</p>
                      </div>
                    ))}
                  </div>
                  {menConv.porQueNaoAssinaram.telasDoCadeado.length > 0 && (
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Onde viram o cadeado: {menConv.porQueNaoAssinaram.telasDoCadeado.map((t) => `${t.tela} (${t.qtd})`).join(' · ')}
                    </p>
                  )}
                  {menConv.porQueNaoAssinaram.lembretePix.enviados > 0 && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Lembrete do Pix: {menConv.porQueNaoAssinaram.lembretePix.enviados} enviados · {menConv.porQueNaoAssinaram.lembretePix.pagaramDepois} pagaram depois
                    </p>
                  )}
                </div>
              )}

              {/* Jornada: até onde os que NÃO assinaram chegam antes de sair */}
              {menConv && menConv.jornada && menConv.jornada.base > 0 && (
                <div className="mt-4 rounded-xl border border-border/50 bg-secondary/20 p-4">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-500">Até onde vão (não assinantes)</p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Dos {menConv.jornada.base} homens que não assinaram, quantos alcançaram cada tela antes de sair
                  </p>
                  <div className="space-y-1.5">
                    {menConv.jornada.etapas.map((e) => {
                      const p = menConv.jornada.base > 0 ? Math.round((1000 * e.men) / menConv.jornada.base) / 10 : 0;
                      return (
                        <div key={e.key} className="flex items-center gap-3 text-xs">
                          <span className="w-28 shrink-0 truncate text-muted-foreground">{e.label}</span>
                          <div className="relative h-4 flex-1 overflow-hidden rounded-full bg-background/50">
                            <div className="h-full rounded-full bg-sky-500/70" style={{ width: `${Math.min(100, p)}%` }} />
                          </div>
                          <span className="w-20 shrink-0 text-right font-semibold text-foreground">{e.men} · {p}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Página de origem: de onde vieram os cliques em "assinar" */}
              {menConv && menConv.porPagina.length > 0 && (
                <div className="mt-4 rounded-xl border border-border/50 bg-secondary/20 p-4">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-pink">Página de origem</p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Onde o usuário estava ao gerar o PIX · mostra pra onde vale mais mandar tráfego masculino
                  </p>
                  <div className="space-y-1.5">
                    {menConv.porPagina.map((p) => (
                      <div key={p.pagePath ?? '(sem-registro)'} className="flex items-center justify-between gap-3 rounded-lg bg-background/40 px-3 py-2 text-xs">
                        <span className="font-mono text-foreground">{p.pagePath ?? '(antes do rastreamento)'}</span>
                        <div className="flex items-center gap-3 text-muted-foreground">
                          <span>{p.geracoes} geraç{p.geracoes === 1 ? 'ão' : 'ões'}</span>
                          <span>{p.convertidos}/{p.usuarios} converteram</span>
                          <span className="w-12 text-right font-semibold text-emerald-600">{p.conversaoPct ?? 0}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            {/* ── Acessos por dia + Novos usuários por dia (bar charts) ── */}
            <div className="grid gap-4 xl:grid-cols-2">
              {/* Visits by day */}
              {(() => {
                const items = [...visitAnalytics.byDay].reverse();
                const max = Math.max(1, ...items.map(d => d.count));
                return (
                  <Card className="p-5 glass">
                    <h3 className="font-semibold mb-1">Acessos por dia</h3>
                    <p className="text-xs text-muted-foreground mb-4">Últimos 30 dias</p>
                    {items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Sem dados por dia ainda.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {items.map((d) => (
                          <div key={d.label} className="flex items-center gap-2 text-xs">
                            <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{d.label.slice(5)}</span>
                            <div className="flex-1 h-5 bg-secondary/40 rounded overflow-hidden">
                              <div
                                className="h-full bg-primary/70 rounded transition-all"
                                style={{ width: `${(d.count / max) * 100}%` }}
                              />
                            </div>
                            <span className="w-8 text-right shrink-0 font-medium tabular-nums">{d.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })()}

              {/* New users by day */}
              {(() => {
                const items = visitAnalytics.newUsersByDay;
                const max = Math.max(1, ...items.map(d => d.count));
                return (
                  <Card className="p-5 glass">
                    <h3 className="font-semibold mb-1">Novos cadastros por dia</h3>
                    <p className="text-xs text-muted-foreground mb-4">Últimos 30 dias</p>
                    {items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Sem dados de cadastro ainda.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {items.map((d) => (
                          <div key={d.label} className="flex items-center gap-2 text-xs">
                            <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{d.label.slice(5)}</span>
                            <div className="flex-1 h-5 bg-secondary/40 rounded overflow-hidden">
                              <div
                                className="h-full bg-emerald-500/70 rounded transition-all"
                                style={{ width: `${(d.count / max) * 100}%` }}
                              />
                            </div>
                            <span className="w-8 text-right shrink-0 font-medium tabular-nums">{d.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })()}
            </div>

            {/* ── Acessos por dia da semana ── */}
            {(() => {
              // Reordena Segunda→Domingo (mais natural para leitura); dado vem 0=Domingo..6=Sábado
              const order = [1, 2, 3, 4, 5, 6, 0];
              const items = order
                .map((w) => visitAnalytics.byWeekday.find((d) => d.weekday === w))
                .filter((d): d is { weekday: number; label: string; count: number } => !!d);
              const max = Math.max(1, ...items.map((d) => d.count));
              const todayWeekday = new Date().getDay();
              return (
                <Card className="p-5 glass">
                  <h3 className="font-semibold mb-1">Acessos por dia da semana</h3>
                  <p className="text-xs text-muted-foreground mb-4">Soma dos últimos 30 dias, por dia da semana</p>
                  {items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem dados ainda.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {items.map((d) => (
                        <div key={d.weekday} className="flex items-center gap-2 text-xs">
                          <span className={cn('w-20 shrink-0 tabular-nums', d.weekday === todayWeekday ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                            {d.label}
                          </span>
                          <div className="flex-1 h-5 bg-secondary/40 rounded overflow-hidden">
                            <div
                              className={cn('h-full rounded transition-all', d.weekday === todayWeekday ? 'bg-amber-500/80' : 'bg-primary/70')}
                              style={{ width: `${(d.count / max) * 100}%` }}
                            />
                          </div>
                          <span className="w-12 text-right shrink-0 font-medium tabular-nums">{d.count.toLocaleString('pt-BR')}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })()}

            <AdminCrescimentoBase />

            {/* ── Usuários únicos online por hora (média, horário de pico) ── */}
            {visitAnalytics.byHour.some((h) => h.count > 0) && (
              <Card className="p-5 glass">
                <h3 className="font-semibold mb-1">Usuários únicos online por hora (média)</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Média de usuários únicos a cada hora do dia (horário de Brasília), considerando os últimos 7 dias — mostra o horário de pico de gente online.
                </p>
                {(() => {
                  const max = Math.max(1, ...visitAnalytics.byHour.map(h => h.count));
                  const peakHour = visitAnalytics.byHour.reduce((a, b) => (b.count > a.count ? b : a), visitAnalytics.byHour[0]);
                  return (
                    <>
                      <p className="mb-3 text-sm">
                        <span className="text-muted-foreground">Horário de pico: </span>
                        <span className="font-semibold text-foreground">{peakHour.hour}h</span>
                        <span className="text-muted-foreground"> · ~{peakHour.count} únicos/hora em média</span>
                      </p>
                      <div className="flex items-end gap-0.5 h-24">
                        {visitAnalytics.byHour.map((h) => {
                          const pct = (h.count / max) * 100;
                          const isPeak = h.count === max;
                          return (
                            <div key={h.hour} className="group relative flex h-full flex-1 items-end">
                              <div className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 hidden group-hover:block bg-popover border rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap z-10 shadow-sm">
                                {h.hour}h: {h.count} únicos/h
                              </div>
                              <div
                                className={`w-full rounded-sm transition-all ${isPeak ? 'bg-primary' : 'bg-primary/40'}`}
                                style={{ height: `${Math.max(2, pct)}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-1 flex gap-0.5">
                        {visitAnalytics.byHour.map((h) => (
                          <span key={h.hour} className="flex-1 text-center text-[9px] text-muted-foreground tabular-nums">
                            {h.hour % 6 === 0 ? `${h.hour}h` : ''}
                          </span>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </Card>
            )}

            {/* ── Tráfego total por hora: horário de menor movimento ── */}
            {visitAnalytics.trafficByHour.some((h) => h.count > 0) && (
              <Card className="p-5 glass">
                <h3 className="font-semibold mb-1">Tráfego por hora (média)</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Todos os acessos à plataforma (páginas abertas, de quem está logado ou não) a cada hora do dia, em média nos últimos 7 dias (horário de Brasília). Mostra o horário de menor movimento, o melhor para manutenção.
                </p>
                {(() => {
                  const itens = visitAnalytics.trafficByHour;
                  const max = Math.max(1, ...itens.map((h) => h.count));
                  const vale = itens.reduce((a, b) => (b.count < a.count ? b : a), itens[0]);
                  const pico = itens.reduce((a, b) => (b.count > a.count ? b : a), itens[0]);
                  const total = itens.reduce((s, h) => s + h.count, 0);
                  return (
                    <>
                      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <span>
                          <span className="text-muted-foreground">Menor movimento: </span>
                          <span className="font-semibold text-emerald-600">{vale.hour}h</span>
                          <span className="text-muted-foreground"> · ~{vale.count.toLocaleString('pt-BR')} acessos/h</span>
                        </span>
                        <span>
                          <span className="text-muted-foreground">Pico: </span>
                          <span className="font-semibold text-foreground">{pico.hour}h</span>
                          <span className="text-muted-foreground"> · ~{pico.count.toLocaleString('pt-BR')} acessos/h</span>
                        </span>
                        <span className="text-muted-foreground">~{total.toLocaleString('pt-BR')} acessos/dia</span>
                      </p>
                      <div className="flex items-end gap-0.5 h-24">
                        {itens.map((h) => {
                          const pct = (h.count / max) * 100;
                          const ehVale = h.hour === vale.hour;
                          return (
                            <div key={h.hour} className="group relative flex h-full flex-1 items-end">
                              <div className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 hidden group-hover:block bg-popover border rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap z-10 shadow-sm">
                                {h.hour}h: ~{h.count.toLocaleString('pt-BR')} acessos/h
                              </div>
                              <div
                                className={`w-full rounded-sm transition-all ${ehVale ? 'bg-emerald-500' : 'bg-sky-500/40'}`}
                                style={{ height: `${Math.max(2, pct)}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-1 flex gap-0.5">
                        {itens.map((h) => (
                          <span key={h.hour} className="flex-1 text-center text-[9px] text-muted-foreground tabular-nums">
                            {h.hour % 6 === 0 ? `${h.hour}h` : ''}
                          </span>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </Card>
            )}

            {/* ── Usuários únicos por dia (últimos 30 dias) ── */}
            {visitAnalytics.uniqueUsersByDay.length > 0 && (
              <Card className="p-5 glass">
                <h3 className="font-semibold mb-1">Usuários únicos por dia (últimos 30 dias)</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Quantos usuários únicos acessaram a plataforma em cada dia (horário de Brasília).
                </p>
                {(() => {
                  const items = visitAnalytics.uniqueUsersByDay;
                  const max = Math.max(1, ...items.map((d) => d.count));
                  const avg = Math.round(items.reduce((s, d) => s + d.count, 0) / Math.max(1, items.length));
                  return (
                    <>
                      <p className="mb-3 text-sm">
                        <span className="text-muted-foreground">Média diária: </span>
                        <span className="font-semibold text-foreground">{avg.toLocaleString('pt-BR')}</span>
                        <span className="text-muted-foreground"> usuários únicos/dia</span>
                      </p>
                      <div className="flex items-end gap-0.5 h-28">
                        {items.map((d) => {
                          const pct = (d.count / max) * 100;
                          const isPeak = d.count === max;
                          return (
                            <div key={d.label} className="group relative flex h-full flex-1 items-end">
                              <div className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 hidden group-hover:block bg-popover border rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap z-10 shadow-sm">
                                {d.label.split('-').reverse().join('/')}: {d.count.toLocaleString('pt-BR')} únicos
                              </div>
                              <div
                                className={`w-full rounded-sm transition-all ${isPeak ? 'bg-emerald-500' : 'bg-emerald-500/40'}`}
                                style={{ height: `${Math.max(2, pct)}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-1 flex gap-0.5">
                        {items.map((d) => (
                          <span key={d.label} className="flex-1 text-center text-[9px] text-muted-foreground tabular-nums">
                            {d.label.slice(8, 10)}
                          </span>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </Card>
            )}

            {/* ── Cidades em crescimento ── */}
            <Card className="p-5 glass">
              <div className="flex items-start justify-between gap-4 mb-1">
                <div>
                  <h3 className="font-semibold">Cidades em crescimento 🔥</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Ordenado pelo nº de novos usuários nos últimos {visitAnalytics.growthPeriodDays} dias (mín. 5 usuários na cidade). A % mostra quanto isso representa do total da cidade.
                  </p>
                </div>
              </div>
              {visitAnalytics.growingCities.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-4">Nenhuma cidade com 5+ usuários e cadastros no período ainda.</p>
              ) : (
                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {visitAnalytics.growingCities.slice(0, 15).map((city, i) => {
                    const isHot    = city.growth >= 50;
                    const isUp     = city.growth > 0;
                    const isStable = city.growth === 0;
                    const isDown   = city.growth < 0;
                    const bgClass  = isHot ? 'bg-orange-500/10 border-orange-400/30' : isUp ? 'bg-emerald-500/10 border-emerald-400/30' : isDown ? 'bg-red-500/10 border-red-400/20' : 'bg-secondary/40 border-transparent';
                    const textClass= isHot ? 'text-orange-600' : isUp ? 'text-emerald-600' : isDown ? 'text-red-500' : 'text-muted-foreground';
                    const arrow    = isHot ? '🔥' : isUp ? '↑' : isDown ? '↓' : '→';
                    return (
                      <div key={city.label} className={`rounded-xl border p-3 ${bgClass}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs text-muted-foreground mb-0.5">#{i + 1}</p>
                            <p className="font-medium text-sm truncate">{city.label}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              <span className="font-medium">{city.novos}</span> novos &nbsp;·&nbsp; de {city.total} no total
                            </p>
                          </div>
                          <div className={`text-right shrink-0 ${textClass}`}>
                            <p className="text-lg font-bold leading-none">{arrow} {city.novos}</p>
                            <p className="text-[10px] mt-1 text-muted-foreground">novos · {Math.abs(city.growth)}% da cidade</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* ── Cidades por período (datas digitadas) ── */}
            <AdminCidadesPorPeriodo tipo="cidades" />

            {/* ── Estados em crescimento ── */}
            <Card className="p-5 glass">
              <div className="flex items-start justify-between gap-4 mb-1">
                <div>
                  <h3 className="font-semibold">Estados em crescimento 🔥</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Mesmo critério do card de cidades, agregado por UF: novos usuários nos últimos {visitAnalytics.growthPeriodDays} dias (mín. 5 usuários no estado). A % mostra quanto isso representa do total do estado.
                  </p>
                </div>
              </div>
              {visitAnalytics.growingStates.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-4">Nenhum estado com 5+ usuários e cadastros no período ainda.</p>
              ) : (
                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {visitAnalytics.growingStates.slice(0, 15).map((state, i) => {
                    const isHot    = state.growth >= 50;
                    const isUp     = state.growth > 0;
                    const isStable = state.growth === 0;
                    const isDown   = state.growth < 0;
                    const bgClass  = isHot ? 'bg-orange-500/10 border-orange-400/30' : isUp ? 'bg-emerald-500/10 border-emerald-400/30' : isDown ? 'bg-red-500/10 border-red-400/20' : 'bg-secondary/40 border-transparent';
                    const textClass= isHot ? 'text-orange-600' : isUp ? 'text-emerald-600' : isDown ? 'text-red-500' : 'text-muted-foreground';
                    const arrow    = isHot ? '🔥' : isUp ? '↑' : isDown ? '↓' : '→';
                    return (
                      <div key={state.label} className={`rounded-xl border p-3 ${bgClass}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs text-muted-foreground mb-0.5">#{i + 1}</p>
                            <p className="font-medium text-sm truncate">{state.label}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              <span className="font-medium">{state.novos}</span> novos &nbsp;·&nbsp; de {state.total} no total
                            </p>
                          </div>
                          <div className={`text-right shrink-0 ${textClass}`}>
                            <p className="text-lg font-bold leading-none">{arrow} {state.novos}</p>
                            <p className="text-[10px] mt-1 text-muted-foreground">novos · {Math.abs(state.growth)}% do estado</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* ── Estados por período (datas digitadas) ── */}
            <AdminCidadesPorPeriodo tipo="estados" />

            {/* ── Desempenho das páginas de cidade e estado ── */}
            <Card className="p-5 glass">
              <div className="flex items-start justify-between gap-4 mb-1">
                <div>
                  <h3 className="font-semibold">Páginas de cidade e estado 🔎</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Ordenado por cadastros. O funil vai de visitante → abriu o cadastro →
                    criou conta, para separar quem não se interessou pela página de quem
                    se interessou e desistiu no formulário. A taxa é cadastros ÷ visitas.
                  </p>
                </div>
              </div>
              {visitAnalytics.regionalPages.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-4">
                  Nenhuma página trouxe cadastro nem visita registrada ainda.
                </p>
              ) : (
                <>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {visitAnalytics.regionalPages.slice(0, 15).map((pg, i) => {
                      const temTaxa = pg.taxa !== null;
                      const bom     = temTaxa && pg.taxa! >= 5;
                      const medio   = temTaxa && pg.taxa! >= 1 && pg.taxa! < 5;
                      const bgClass = pg.cadastros === 0
                        ? 'bg-secondary/40 border-transparent'
                        : bom ? 'bg-orange-500/10 border-orange-400/30'
                        : medio ? 'bg-emerald-500/10 border-emerald-400/30'
                        : 'bg-emerald-500/5 border-emerald-400/20';
                      const textClass = pg.cadastros === 0
                        ? 'text-muted-foreground'
                        : bom ? 'text-orange-600' : 'text-emerald-600';
                      return (
                        <div key={pg.page} className={`rounded-xl border p-3 ${bgClass}`} title={pg.page}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs text-muted-foreground mb-0.5">#{i + 1}</p>
                              <p className="font-medium text-sm truncate">{nomeDaPagina(pg.page)}</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                <span className="font-medium">{pg.visitantes || pg.visitas}</span> visitante(s)
                                &nbsp;→&nbsp; <span className="font-medium">{pg.chegaram}</span> abriram o cadastro
                                &nbsp;→&nbsp; <span className="font-medium">{pg.cadastros}</span> criaram conta
                              </p>
                              {pg.visitantes > 0 && pg.chegaram === 0 && pg.cadastros === 0 && (
                                <p className="text-[11px] text-amber-600 mt-0.5">
                                  Ninguém clicou no CTA — o problema é a página, não o cadastro.
                                </p>
                              )}
                              {pg.chegaram > 0 && pg.cadastros === 0 && (
                                <p className="text-[11px] text-amber-600 mt-0.5">
                                  Abriram o cadastro e desistiram — o problema é o formulário, não a página.
                                </p>
                              )}
                            </div>
                            <div className={`text-right shrink-0 ${textClass}`}>
                              <p className="text-lg font-bold leading-none">
                                {bom ? '🔥' : pg.cadastros > 0 ? '↑' : '→'} {pg.cadastros}
                              </p>
                              <p className="text-[10px] mt-1 text-muted-foreground">
                                {temTaxa ? <>cadastros · {pg.taxa}% de conversão</> : <>cadastros · sem visita medida</>}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {visitAnalytics.regionalPages.some((p) => p.taxa === null) && (
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Páginas sem taxa ainda não têm visita registrada. A marcação de visita nas
                      páginas estáticas é mais recente que a de cadastro, então a conversão só
                      passa a fazer sentido para o tráfego que chegar a partir de agora.
                    </p>
                  )}
                </>
              )}
            </Card>

            {/* ── Origem / País / Páginas / Dispositivo ── */}
            <div className="grid gap-4 xl:grid-cols-4 xl:gap-6">
              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">Origem das visitas</h3>
                <div className="space-y-3">
                  {visitAnalytics.byOrigin.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Ainda sem visitas registradas.</p>
                  ) : (
                    visitAnalytics.byOrigin.map((entry) => (
                      <div key={entry.label} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                        <span className="min-w-0 truncate capitalize">{entry.label}</span>
                        <Badge variant="outline" className="shrink-0">{entry.count}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">Acessos por país</h3>
                {visitAnalytics.byCountry.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Ainda sem local identificado.</p>
                ) : (() => {
                  const max = Math.max(1, ...visitAnalytics.byCountry.map((c) => c.count));
                  return (
                    <div className="space-y-2">
                      {visitAnalytics.byCountry.map((entry) => {
                        const label = formatCountryLabel(entry.label);
                        return (
                          <div key={entry.label} className="flex items-center gap-2 text-xs">
                            <span className="w-28 shrink-0 truncate" title={label}>{label}</span>
                            <div className="h-5 flex-1 overflow-hidden rounded bg-secondary/40">
                              <div
                                className="h-full rounded bg-primary/70 transition-all"
                                style={{ width: `${(entry.count / max) * 100}%` }}
                              />
                            </div>
                            <span className="w-8 shrink-0 text-right font-medium tabular-nums">{entry.count}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </Card>

              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">Páginas mais vistas</h3>
                <div className="space-y-3">
                  {visitAnalytics.byPage.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Ainda sem páginas registradas.</p>
                  ) : (
                    visitAnalytics.byPage.map((entry) => (
                      <div key={entry.label} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                        <span className="min-w-0 truncate">{entry.label}</span>
                        <Badge variant="outline" className="shrink-0">{entry.count}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">Acessos por dispositivo</h3>
                <div className="space-y-3">
                  {visitAnalytics.byDevice.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Ainda sem dados de dispositivo.</p>
                  ) : (
                    visitAnalytics.byDevice.map((entry) => {
                      const deviceMeta = getDeviceMeta(entry.label);
                      const DeviceIcon = deviceMeta.icon;
                      return (
                        <div key={entry.label} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <DeviceIcon className="h-4 w-4 shrink-0 text-primary" />
                            <span className="truncate">{deviceMeta.label}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge variant="outline">{entry.count}</Badge>
                            <Badge variant="secondary">{Number(entry.percentage || 0).toFixed(2)}%</Badge>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>
            </div>

            {/* ── Região / Cidade de acesso / Ranking cadastros ── */}
            {/* Seletor de período para os acessos por região e cidade */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">Período dos acessos:</span>
              {[
                { value: 'all' as const, label: 'Todos' },
                { value: '7' as const, label: '7 dias' },
                { value: '30' as const, label: '30 dias' },
                { value: '90' as const, label: '90 dias' },
              ].map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={accessPeriod === option.value ? 'default' : 'outline'}
                  className="h-8 px-3 text-xs"
                  onClick={() => setAccessPeriod(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-3 xl:gap-6">
              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">
                  Acessos por região
                  {accessPeriod !== 'all' && <span className="ml-1 text-xs font-normal text-muted-foreground">· últimos {accessPeriod} dias</span>}
                </h3>
                <div className="space-y-2">
                  {visitAnalytics.byRegion.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem dados por região ainda.</p>
                  ) : (
                    visitAnalytics.byRegion.map((entry) => (
                      <div key={entry.label} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                        <span className="min-w-0 truncate">{entry.label}</span>
                        <Badge variant="outline" className="shrink-0">{entry.count}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">
                  Acessos por cidade (ranking)
                  {accessPeriod !== 'all' && <span className="ml-1 text-xs font-normal text-muted-foreground">· últimos {accessPeriod} dias</span>}
                </h3>
                <div className="space-y-2">
                  {visitAnalytics.byAccessCity.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem dados por cidade ainda.</p>
                  ) : (
                    visitAnalytics.byAccessCity.map((entry, index) => (
                      <div key={`${entry.label}-${index}`} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                        <span className="min-w-0 truncate">
                          <span className="mr-2 shrink-0 text-xs text-muted-foreground">#{index + 1}</span>
                          {entry.label}
                        </span>
                        <Badge variant="outline" className="shrink-0">{entry.count}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">
                  Usuários que mais acessam (frequência)
                  <span className="ml-1 text-xs font-normal text-muted-foreground">· últimos {accessPeriod === 'all' ? '30' : accessPeriod} dias</span>
                </h3>
                <div className="space-y-2">
                  {visitAnalytics.topUsers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem usuários autenticados suficientes para gerar ranking.</p>
                  ) : (
                    visitAnalytics.topUsers.map((entry) => (
                      <div key={entry.userId} className="rounded-lg bg-secondary/30 p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-foreground">{entry.name}</p>
                            <p className="text-xs text-muted-foreground">{entry.email || 'Sem e-mail público'}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">{entry.accesses} acessos</Badge>
                            <Badge variant="outline">{entry.activeDays} dia(s)</Badge>
                            <Badge variant="secondary">{entry.frequency} / dia</Badge>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">Último acesso: {formatDateTime(entry.lastAccessAt)}</p>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-4 glass sm:p-6">
                <h3 className="mb-4 font-semibold">Usuários cadastrados por cidade (ranking)</h3>
                <div className="mb-3 flex flex-wrap gap-2">
                  {[
                    { value: 'all' as const, label: 'Todos' },
                    { value: '30' as const, label: '30 dias' },
                    { value: '90' as const, label: '90 dias' },
                    { value: '365' as const, label: '365 dias' },
                  ].map((option) => (
                    <Button
                      key={option.value}
                      type="button"
                      size="sm"
                      variant={cityUsersPeriod === option.value ? 'default' : 'outline'}
                      className="h-8 px-3 text-xs"
                      onClick={() => setCityUsersPeriod(option.value)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
                <p className="mb-3 text-xs text-muted-foreground">
                  Base considerada: {visitAnalytics.cityUsersTotal.toLocaleString('pt-BR')} usuário(s).
                </p>
                <div className="space-y-2">
                  {visitAnalytics.byUserCity.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem dados de cidade para exibir.</p>
                  ) : (
                    visitAnalytics.byUserCity.map((entry, index) => (
                      <div key={`${entry.label}-${index}`} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-secondary/30 p-3 text-sm">
                        <span className="min-w-0 truncate">
                          <span className="mr-2 text-xs text-muted-foreground">#{index + 1}</span>
                          {entry.label}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="outline">{entry.count}</Badge>
                          <Badge variant="secondary">{Number(entry.percentage || 0).toFixed(2)}%</Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            <div className="glass rounded-xl p-6">
              <div className="mb-4">
                <h3 className="font-semibold">Histórico detalhado</h3>
                <p className="text-sm text-muted-foreground">
                  Registro cronológico com origem, local e rota acessada.
                </p>
              </div>

              {visitAnalytics.history.length === 0 ? (
                <div className="py-10 text-sm text-muted-foreground">Nenhuma visita registrada até agora.</div>
              ) : (
                <div className="space-y-3">
                  {visitAnalytics.history.map((item) => (
                    <div key={item.id} className="rounded-xl border bg-secondary/20 p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="capitalize">{item.originType}</Badge>
                            <Badge variant="secondary">{item.deviceType}</Badge>
                            <span className="text-sm text-muted-foreground">{formatDateTime(item.createdAt)}</span>
                          </div>
                          <div>
                            <p className="font-medium">{item.pageTitle || item.pagePath}</p>
                            <p className="text-sm text-muted-foreground">{item.pagePath}</p>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                            <span>Referrer: {item.referrerDomain || item.referrer || 'Direto'}</span>
                            <span>UTM: {item.utmSource || '—'}</span>
                            <span>Local: {item.region || item.country || 'Desconhecido'}</span>
                            <span>Fuso: {item.timezone || '—'}</span>
                            <span>Idioma: {item.language || '—'}</span>
                          </div>
                        </div>
                        <div className="text-sm text-muted-foreground lg:text-right">
                          <p className="font-medium text-foreground">{item.userName || 'Visitante anônimo'}</p>
                          <p>{item.userEmail || 'Sem login identificado'}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="suggestions">
          <AdminSuggestionsTab />
        </TabsContent>

        <TabsContent value="referrals">
          <AdminReferralsTab />
        </TabsContent>

        <TabsContent value="reengagement">
          <AdminReengagementTab />
        </TabsContent>

        <TabsContent value="casa">
          <AdminCasaTab />
        </TabsContent>

        <TabsContent value="anuncios">
          <AdminAnuncios />
        </TabsContent>

        <TabsContent value="telegram">
          <AdminTelegramAvisos />
        </TabsContent>

        <TabsContent value="suporte">
          <AdminPromotersTab modo="suporte" />
        </TabsContent>

        <TabsContent value="promoters">
          <AdminPromotersTab modo="promotores" />
        </TabsContent>

        <TabsContent value="visitantes">
          <AdminVisitantes />
        </TabsContent>

        <TabsContent value="notas">
          <AdminNotas />
        </TabsContent>

        <TabsContent value="exclusoes">
          <div className="space-y-4">
            <AdminRitmo />
            <AdminExclusoes />
          </div>
        </TabsContent>

        <TabsContent value="contos">
          <AdminContos />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Referrals Tab ─────────────────────────────────────────────────────────

type ReferralStats = {
  statusCounts: Record<string, number>;
  tierStats: Array<{ rewardType: string; count: number; totalDays: number }>;
  topInviters: Array<{ userId: string; name: string; avatar: string | null; validatedCount: number }>;
  recentRewards: Array<{ id: string; inviterUserId: string; inviterName: string; inviterAvatar: string | null; rewardType: string; validInvitesCount: number; premiumDaysGranted: number; grantedAt: string }>;
  badgeCounts: Record<string, number>;
};

const TIER_META: Record<string, { label: string; icon: typeof Award; color: string }> = {
  ambassador: { label: 'Embaixador (3 indicações)', icon: Award, color: 'text-amber-600' },
  ambassador_gold: { label: 'Embaixador Gold (10 indicações)', icon: Trophy, color: 'text-yellow-500' },
  ambassador_elite: { label: 'Embaixador Elite (30 indicações)', icon: Gift, color: 'text-purple-500' },
};

function formatDateShort(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}

function AdminReferralsTab() {
  const { toast } = useToast();
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  usePublicarPainel('Indicações (convites)', 'referrals', stats);

  const load = async () => {
    setIsLoading(true);
    try {
      const data = await adminService.getReferralStats();
      setStats(data as ReferralStats);
    } catch {
      toast({ title: 'Erro ao carregar stats de indicações', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (isLoading) {
    return <div className="py-16 text-center text-muted-foreground">Carregando estatísticas de indicações...</div>;
  }

  if (!stats) {
    return <div className="py-16 text-center text-muted-foreground">Não foi possível carregar os dados.</div>;
  }

  const { statusCounts, tierStats, topInviters, recentRewards, badgeCounts } = stats;

  return (
    <div className="space-y-6">
      {/* Status Counts */}
      <div className="glass rounded-xl p-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-primary" />
          Status das indicações
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { key: 'total', label: 'Total', value: Object.values(statusCounts).reduce((a, b) => a + b, 0), color: 'text-foreground', bg: 'bg-secondary/50' },
            { key: 'pending', label: 'Pendentes', value: statusCounts['pending'] ?? 0, color: 'text-amber-600', bg: 'bg-amber-500/10' },
            { key: 'validated', label: 'Validadas', value: statusCounts['validated'] ?? 0, color: 'text-emerald-600', bg: 'bg-emerald-500/10' },
            { key: 'failed', label: 'Falhas', value: statusCounts['failed'] ?? 0, color: 'text-destructive', bg: 'bg-destructive/10' },
            { key: 'expired', label: 'Expiradas', value: statusCounts['expired'] ?? 0, color: 'text-muted-foreground', bg: 'bg-muted/50' },
          ].map((item) => (
            <div key={item.key} className={`rounded-xl p-4 ${item.bg} flex flex-col gap-1`}>
              <span className="text-xs text-muted-foreground">{item.label}</span>
              <span className={`text-2xl font-bold ${item.color}`}>{item.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Ambassador Badge Counts */}
      <div className="glass rounded-xl p-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-500" />
          Badges concedidos
        </h3>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-amber-500/10 p-4 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Embaixador</span>
            <span className="text-2xl font-bold text-amber-600">{badgeCounts['ambassador'] ?? 0}</span>
          </div>
          <div className="rounded-xl bg-yellow-500/10 p-4 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Gold</span>
            <span className="text-2xl font-bold text-yellow-500">{badgeCounts['ambassador_gold'] ?? 0}</span>
          </div>
          <div className="rounded-xl bg-purple-500/10 p-4 flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Elite</span>
            <span className="text-2xl font-bold text-purple-500">{badgeCounts['ambassador_elite'] ?? 0}</span>
          </div>
        </div>
      </div>

      {/* Tier Stats */}
      <div className="glass rounded-xl p-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <Trophy className="w-4 h-4 text-yellow-500" />
          Recompensas por tier
        </h3>
        {tierStats.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma recompensa concedida ainda.</p>
        ) : (
          <div className="space-y-3">
            {tierStats.map((tier) => {
              const meta = TIER_META[tier.rewardType] ?? { label: tier.rewardType, icon: Gift, color: 'text-primary' };
              const MetaIcon = meta.icon;
              return (
                <div key={tier.rewardType} className="flex items-center justify-between gap-4 rounded-xl bg-secondary/30 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <MetaIcon className={`w-5 h-5 ${meta.color}`} />
                    <div>
                      <p className="text-sm font-medium">{meta.label}</p>
                      <p className="text-xs text-muted-foreground">+{tier.totalDays} dias distribuídos</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold">{tier.count}</p>
                    <p className="text-xs text-muted-foreground">recompensas</p>
                  </div>
                </div>
              );
            })}
            <div className="mt-2 flex items-center justify-between rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-3">
              <span className="text-sm font-medium text-brand-pink">Total de dias premium distribuídos</span>
              <span className="text-lg font-bold text-primary">
                {tierStats.reduce((acc, t) => acc + t.totalDays, 0)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Top Inviters Leaderboard */}
      <div className="glass rounded-xl p-6">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" />
          Top indicadores (top 20)
        </h3>
        {topInviters.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum indicador registrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Nome</th>
                  <th className="pb-2 text-right font-medium">Validadas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {topInviters.map((inviter, index) => (
                  <tr key={inviter.userId} className="hover:bg-secondary/30 transition-colors">
                    <td className="py-2.5 pr-3 font-bold text-muted-foreground">{index + 1}</td>
                    <td className="py-2.5 font-medium">{inviter.name}</td>
                    <td className="py-2.5 text-right">
                      <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600">
                        {inviter.validatedCount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Rewards */}
      <div className="glass rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold flex items-center gap-2">
            <Gift className="w-4 h-4 text-emerald-500" />
            Recompensas recentes (últimas 30)
          </h3>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Atualizar
          </Button>
        </div>
        {recentRewards.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma recompensa concedida ainda.</p>
        ) : (
          <div className="space-y-2">
            {recentRewards.map((reward) => (
              <div key={reward.id} className="flex items-center justify-between gap-4 rounded-xl bg-secondary/30 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{reward.inviterName}</p>
                  <p className="text-xs text-muted-foreground">{formatDateShort(reward.grantedAt)}</p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600">
                    <Gift className="w-3 h-3" />
                    +{reward.premiumDaysGranted}d
                  </span>
                  <p className="mt-0.5 text-xs text-muted-foreground">{TIER_META[reward.rewardType]?.label ?? reward.rewardType}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Reengagement Tab ─────────────────────────────────────────────────────────

type ReengagementUser = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
  lastEmailSentAt: string | null;
  lastEmailStatus: string | null;
  emailSendCount: number;
  stats: { visits: number; likes: number; messages: number; matches: number };
};

type ReengagementMetrics = {
  totalEmailed: number;
  totalSends: number;
  successfulSends: number;
  failedSends: number;
  returnedCount: number;
  returnRate: number;
  recentBatches: Array<{ batchAt: string; total: number; sent: number; errors: number }>;
  byPeriod?: {
    last7d:  { sent: number; errors: number };
    last30d: { sent: number; errors: number };
    last90d: { sent: number; errors: number };
  };
  byDay?: Array<{ date: string; sent: number; errors: number }>;
};

function formatLastSeen(iso: string | null) {
  if (!iso) return 'Nunca acessou';
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 30) return `${diffDays} dias atrás`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} ${Math.floor(diffDays / 30) === 1 ? 'mês' : 'meses'} atrás`;
  return `${Math.floor(diffDays / 365)} ${Math.floor(diffDays / 365) === 1 ? 'ano' : 'anos'} atrás`;
}

function AdminReengagementTab() {
  const { toast } = useToast();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [withPhoto, setWithPhoto] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; pages: number; users: ReengagementUser[] } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSending, setIsSending] = useState(false);
  const [isSendingAll, setIsSendingAll] = useState(false);
  const [isSendingCampaign, setIsSendingCampaign] = useState(false);
  const [isSendingCampaignSelected, setIsSendingCampaignSelected] = useState(false);
  const [campaignResult, setCampaignResult] = useState<{ sent: number; errors: number; skipped: number; total: number } | null>(null);
  const [sendResult, setSendResult] = useState<{ sent: number; errors: number; skipped: number } | null>(null);

  // Win-back campaign
  const [winbackInactiveDays, setWinbackInactiveDays] = useState(0);
  const [winbackLimit, setWinbackLimit] = useState(200);
  const [winbackResend, setWinbackResend] = useState(false);
  const [winbackDryRun, setWinbackDryRun] = useState(true);
  const [winbackNonSubscribersOnly, setWinbackNonSubscribersOnly] = useState(true);
  const [isSendingWinback, setIsSendingWinback] = useState(false);
  const [winbackResult, setWinbackResult] = useState<{ sent: number; errors: number; skipped: number; total: number; dryRun?: boolean } | null>(null);
  const [metrics, setMetrics] = useState<ReengagementMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState(false);
  usePublicarPainel('Reengajamento', 'reengagement', metrics);

  const loadMetrics = async () => {
    setMetricsLoading(true);
    setMetricsError(false);
    try {
      const m = await adminService.getReengagementMetrics();
      setMetrics(m);
    } catch {
      setMetricsError(true);
    } finally {
      setMetricsLoading(false);
    }
  };

  // Load metrics on mount
  useEffect(() => { loadMetrics(); }, []);

  const load = async (p = page) => {
    setIsLoading(true);
    setSelectedIds(new Set());
    setSendResult(null);
    try {
      const res = await adminService.getReengagementUsers({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search || undefined,
        withPhoto: withPhoto || undefined,
        emailSent: emailSent || undefined,
        page: p,
      });
      setData(res);
      setPage(p);
    } catch (err: any) {
      const detail = err?.response?.data?.detail || err?.response?.data?.error || err?.message || '';
      toast({ title: 'Erro ao carregar usuários', description: detail || undefined, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const toggleAll = () => {
    if (!data) return;
    if (selectedIds.size === data.users.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.users.map((u) => u.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSend = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Enviar e-mail de reengajamento para ${selectedIds.size} usuário(s)?`)) return;
    setIsSending(true);
    setSendResult(null);
    try {
      const result = await adminService.sendReengagementEmails([...selectedIds]);
      setSendResult({ sent: result.sent, errors: result.errors, skipped: result.skipped });
      toast({
        title: `${result.sent} e-mail(s) enviado(s)`,
        description: result.errors > 0 ? `${result.errors} erro(s) encontrado(s).` : 'Envio concluído com sucesso.',
        variant: result.errors > 0 ? 'destructive' : 'default',
      });
      setSelectedIds(new Set());
      loadMetrics(); // refresh return-rate metrics after send
    } catch {
      toast({ title: 'Erro ao enviar e-mails', variant: 'destructive' });
    } finally {
      setIsSending(false);
    }
  };

  const handleSendAll = async () => {
    const total = data?.total ?? 0;
    if (!confirm(`Enviar e-mail de reengajamento para TODOS os ${total} usuários do filtro atual?\n\nO envio roda em segundo plano e pode levar vários minutos. Acompanhe pelas Métricas.`)) return;
    setIsSendingAll(true);
    setSendResult(null);
    try {
      const result = await adminService.sendReengagementEmailsAll({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search || undefined,
        withPhoto: withPhoto || undefined,
        emailSent: emailSent || undefined,
      });
      toast({
        title: `📨 Envio iniciado para ${result.total} usuário(s)`,
        description: 'O disparo roda em segundo plano. Acompanhe o progresso nas Métricas (atualize em alguns minutos).',
      });
      // Atualiza as métricas algumas vezes para mostrar o progresso do background
      loadMetrics();
      [30, 60, 120].forEach((s) => window.setTimeout(() => loadMetrics(), s * 1000));
    } catch {
      toast({ title: 'Erro ao iniciar o envio', variant: 'destructive' });
    } finally {
      setIsSendingAll(false);
    }
  };

  const handleSendPromoterCampaignAll = async () => {
    const total = data?.total ?? 0;
    if (!confirm(`Enviar e-mail da campanha de promotores para TODOS os ${total} usuários do filtro atual?\n\nO envio roda em segundo plano e pode levar vários minutos. Acompanhe pelas Métricas.`)) return;
    setIsSendingCampaign(true);
    setCampaignResult(null);
    try {
      const result = await adminService.sendPromoterCampaign({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search || undefined,
        withPhoto: withPhoto || undefined,
        emailSent: emailSent || undefined,
      });
      toast({
        title: `💰 Campanha iniciada para ${result.total} usuário(s)`,
        description: 'O disparo roda em segundo plano. Acompanhe o progresso nas Métricas (atualize em alguns minutos).',
      });
      loadMetrics();
      [30, 60, 120].forEach((s) => window.setTimeout(() => loadMetrics(), s * 1000));
    } catch {
      toast({ title: 'Erro ao iniciar a campanha', variant: 'destructive' });
    } finally {
      setIsSendingCampaign(false);
    }
  };

  const handleSendWinback = async () => {
    const audienceDesc = winbackNonSubscribersOnly ? 'não-assinantes' : 'todos os usuários';
    const inactivityDesc = winbackInactiveDays > 0 ? ` inativos há ≥ ${winbackInactiveDays} dias` : '';
    if (winbackDryRun) {
      if (!confirm(`Pré-visualizar quantos ${audienceDesc}${inactivityDesc} receberiam o e-mail win-back (limite ${winbackLimit})?\n\nNenhum e-mail será enviado.`)) return;
    } else {
      if (!confirm(`Enviar e-mail win-back "30 dias grátis" para ${audienceDesc}${inactivityDesc} (limite: ${winbackLimit})?\n\nIsso irá disparar e-mails reais!`)) return;
    }
    setIsSendingWinback(true);
    setWinbackResult(null);
    try {
      const result = await adminService.sendWinbackCampaign({
        inactiveDays: winbackInactiveDays,
        limit: winbackLimit,
        resend: winbackResend,
        dryRun: winbackDryRun,
        nonSubscribersOnly: winbackNonSubscribersOnly,
      });
      setWinbackResult(result);
      toast({
        title: winbackDryRun
          ? `Pré-visualização: ${result.total} usuário(s) seriam contactados`
          : `🎁 Win-back: ${result.sent} e-mail(s) enviado(s)`,
        description: winbackDryRun
          ? 'Desmarque "Simulação" e clique novamente para enviar de verdade.'
          : result.errors > 0 ? `${result.errors} erro(s).` : 'Campanha enviada com sucesso!',
        variant: !winbackDryRun && result.errors > 0 ? 'destructive' : 'default',
      });
    } catch {
      toast({ title: 'Erro ao enviar campanha win-back', variant: 'destructive' });
    } finally {
      setIsSendingWinback(false);
    }
  };

  const handleSendPromoterCampaignSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Enviar e-mail da campanha de promotores para ${selectedIds.size} usuário(s) selecionado(s)?`)) return;
    setIsSendingCampaignSelected(true);
    setCampaignResult(null);
    try {
      const result = await adminService.sendPromoterCampaign({ userIds: Array.from(selectedIds) });
      const sent = result.sent ?? 0;
      const errors = result.errors ?? 0;
      setCampaignResult({ sent, errors, skipped: result.skipped ?? 0, total: result.total });
      toast({
        title: `💰 ${sent} e-mail(s) da campanha enviado(s)`,
        description: errors > 0 ? `${errors} erro(s).` : 'Campanha enviada com sucesso!',
        variant: errors > 0 ? 'destructive' : 'default',
      });
    } catch {
      toast({ title: 'Erro ao enviar campanha', variant: 'destructive' });
    } finally {
      setIsSendingCampaignSelected(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Info header */}
      <div className="glass rounded-xl p-6">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold text-base mb-1">E-mail de reengajamento</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Filtre usuários pelo último acesso, selecione os que deseja reconquistar e envie um e-mail persuasivo com as notificações pendentes deles. O e-mail inclui link direto para <strong>nosigilo.net</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Metrics panel */}
      <div className="glass rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Métricas de envio</h4>
          <button onClick={loadMetrics} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <RefreshCw className={cn("w-3.5 h-3.5", metricsLoading && "animate-spin")} /> Atualizar
          </button>
        </div>
          {metricsLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><RefreshCw className="w-4 h-4 animate-spin" /> Carregando métricas...</div>
          ) : metricsError ? (
            <div className="text-sm text-destructive">Erro ao carregar métricas. <button onClick={loadMetrics} className="underline">Tentar novamente</button></div>
          ) : metrics && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                <div className="bg-secondary/40 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold">{metrics.totalEmailed}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Usuários contatados</p>
                </div>
                <div className="bg-secondary/40 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-emerald-600">{metrics.returnedCount}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Voltaram ao site</p>
                </div>
                <div className={cn("rounded-lg p-3 text-center", metrics.returnRate >= 30 ? "bg-emerald-500/15" : metrics.returnRate >= 10 ? "bg-amber-500/15" : "bg-secondary/40")}>
                  <p className={cn("text-2xl font-bold", metrics.returnRate >= 30 ? "text-emerald-600" : metrics.returnRate >= 10 ? "text-amber-600" : "text-muted-foreground")}>
                    {metrics.returnRate}%
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">Taxa de retorno</p>
                </div>
                <div className="bg-secondary/40 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold">{metrics.successfulSends}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">E-mails enviados</p>
                  {metrics.failedSends > 0 && <p className="text-[11px] text-destructive mt-0.5">{metrics.failedSends} erro(s)</p>}
                </div>
              </div>
              {/* By period */}
              {metrics.byPeriod && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Envios por período</p>
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { label: 'Últimos 7 dias',  key: 'last7d'  },
                      { label: 'Últimos 30 dias', key: 'last30d' },
                      { label: 'Últimos 90 dias', key: 'last90d' },
                    ] as const).map(({ label, key }) => {
                      const p = metrics.byPeriod![key];
                      return (
                        <div key={key} className="bg-secondary/40 rounded-lg p-3 text-center">
                          <p className="text-xl font-bold text-emerald-600 tabular-nums">{p.sent}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                          {p.errors > 0 && <p className="text-[11px] text-destructive mt-0.5">{p.errors} erro(s)</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Daily bar chart — last 30 days */}
              {metrics.byDay && metrics.byDay.length > 0 && (() => {
                const maxVal = Math.max(1, ...metrics.byDay!.map(d => d.sent + d.errors));
                return (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Histórico diário (últimos 30 dias)</p>
                    <div className="flex items-end gap-1 h-20">
                      {metrics.byDay!.map((d) => {
                        const totalH = Math.round(((d.sent + d.errors) / maxVal) * 100);
                        const errH   = Math.round((d.errors / Math.max(1, d.sent + d.errors)) * totalH);
                        const sentH  = totalH - errH;
                        return (
                          <div key={d.date} className="flex-1 flex flex-col items-center gap-0.5 group relative" title={`${d.date}: ${d.sent} enviados${d.errors ? `, ${d.errors} erros` : ''}`}>
                            <div className="w-full flex flex-col-reverse" style={{ height: 72 }}>
                              {sentH > 0 && <div className="w-full rounded-sm bg-emerald-500/70" style={{ height: sentH }} />}
                              {errH  > 0 && <div className="w-full rounded-sm bg-destructive/60" style={{ height: errH }} />}
                            </div>
                            <span className="text-[9px] text-muted-foreground hidden group-hover:block absolute -bottom-4 whitespace-nowrap">
                              {new Date(d.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/70 inline-block" />Enviados</span>
                      <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-destructive/60 inline-block" />Erros</span>
                    </div>
                  </div>
                );
              })()}

              {metrics.recentBatches.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Últimos lotes enviados</p>
                  <div className="space-y-1">
                    {metrics.recentBatches.map((b) => (
                      <div key={b.batchAt} className="flex items-center justify-between text-xs px-3 py-1.5 rounded-md bg-secondary/30">
                        <span className="text-muted-foreground">{new Date(b.batchAt).toLocaleString('pt-BR')}</span>
                        <div className="flex items-center gap-3">
                          <span className="text-emerald-600 font-medium">{b.sent} enviado(s)</span>
                          {b.errors > 0 && <span className="text-destructive font-medium">{b.errors} erro(s)</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {metrics.totalEmailed === 0 && (
                <p className="text-sm text-muted-foreground">Nenhum e-mail enviado ainda. Envie o primeiro lote e volte aqui para ver a taxa de retorno.</p>
              )}
            </>
          )}
      </div>

      {/* Promoter Campaign Email */}
      <div className="glass rounded-xl overflow-hidden border border-emerald-500/30">
        <div className="bg-gradient-to-r from-emerald-600/10 to-teal-600/10 px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl">💰</span>
              <h4 className="font-semibold text-base">Ganhe até R$1.980/mês indicando a plataforma — 100% grátis</h4>
            </div>
            <p className="text-sm text-muted-foreground">
              Convida usuários a se tornarem promotores e receberem R$1,98 por cada assinatura confirmada via Pix todo mês. Use os botões <strong>💰 Campanha</strong> na lista abaixo para enviar com os filtros ativos.
            </p>
            {campaignResult && (
              <p className={`mt-2 text-sm font-medium ${campaignResult.errors > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                ✓ {campaignResult.sent} enviado(s) de {campaignResult.total} usuários
                {campaignResult.errors > 0 && ` · ${campaignResult.errors} erro(s)`}
                {campaignResult.skipped > 0 && ` · ${campaignResult.skipped} sem e-mail configurado`}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Win-back Campaign */}
      <div className="glass rounded-xl overflow-hidden border border-pink-500/30">
        <div className="bg-gradient-to-r from-pink-600/10 to-rose-600/10 px-6 py-5">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl">🎁</span>
            <h4 className="font-semibold text-base">Campanha Win-back — 30 dias grátis</h4>
          </div>
          <p className="text-sm text-muted-foreground mb-5">
            Envia um e-mail promocional para usuários que entraram uma vez e nunca mais voltaram, oferecendo 30 dias de acesso Premium gratuito via link assinado. Após os 30 dias, o plano custa apenas <strong>R$ 9,90/mês</strong>.
          </p>

          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground font-medium">
                Inativos há (dias) <span className="text-xs opacity-60">— 0 = todos</span>
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={winbackInactiveDays}
                onChange={(e) => setWinbackInactiveDays(Math.max(0, Number(e.target.value)))}
                className="h-9 w-28 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground font-medium">Limite de envios</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={winbackLimit}
                onChange={(e) => setWinbackLimit(Math.max(1, Number(e.target.value)))}
                className="h-9 w-28 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer h-9 px-1 select-none">
              <input
                type="checkbox"
                checked={winbackNonSubscribersOnly}
                onChange={(e) => setWinbackNonSubscribersOnly(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              <span className="text-sm text-muted-foreground whitespace-nowrap">Apenas não-assinantes</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer h-9 px-1 select-none">
              <input
                type="checkbox"
                checked={winbackResend}
                onChange={(e) => setWinbackResend(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              <span className="text-sm text-muted-foreground whitespace-nowrap">Reenviar para quem já recebeu</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer h-9 px-1 select-none">
              <input
                type="checkbox"
                checked={winbackDryRun}
                onChange={(e) => setWinbackDryRun(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span className="text-sm text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap">Simulação (não envia)</span>
            </label>
            <Button
              onClick={handleSendWinback}
              disabled={isSendingWinback}
              className={cn(
                'gap-2 h-9',
                winbackDryRun
                  ? 'bg-amber-500 hover:bg-amber-600 text-white'
                  : 'bg-pink-600 hover:bg-pink-700 text-white'
              )}
            >
              {isSendingWinback
                ? <RefreshCw className="w-4 h-4 animate-spin" />
                : winbackDryRun ? <Search className="w-4 h-4" /> : <Send className="w-4 h-4" />
              }
              {isSendingWinback
                ? (winbackDryRun ? 'Calculando...' : 'Enviando...')
                : (winbackDryRun ? 'Simular' : 'Enviar Win-back')
              }
            </Button>
          </div>

          {winbackResult && (
            <div className={cn(
              'mt-4 flex flex-wrap items-center gap-4 rounded-lg px-4 py-3 text-sm',
              winbackResult.dryRun
                ? 'bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400'
                : winbackResult.errors > 0
                  ? 'bg-destructive/10 border border-destructive/30 text-destructive'
                  : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
            )}>
              {winbackResult.dryRun ? (
                <>
                  <span className="font-semibold">{winbackResult.total}</span> usuário(s) seriam contactados
                  {winbackResult.skipped > 0 && <>, <span className="font-semibold">{winbackResult.skipped}</span> já receberam (seriam pulados)</>}
                  <span className="text-xs opacity-70">— Desmarque "Simulação" e clique "Enviar Win-back" para disparar de verdade.</span>
                </>
              ) : (
                <>
                  <span>🎁 <strong>{winbackResult.sent}</strong> e-mail(s) enviado(s)</span>
                  {winbackResult.errors > 0 && <span><strong>{winbackResult.errors}</strong> erro(s)</span>}
                  {winbackResult.skipped > 0 && <span><strong>{winbackResult.skipped}</strong> pulado(s)</span>}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-6">
        <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Filtros</h4>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground font-medium">E-mail ou nome</label>
            <input
              type="text"
              placeholder="Buscar por e-mail ou nome..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load(1)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground font-medium">Último acesso de</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground font-medium">Até</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer h-9 px-1 select-none">
            <input
              type="checkbox"
              checked={withPhoto}
              onChange={(e) => setWithPhoto(e.target.checked)}
              className="w-4 h-4 accent-primary rounded"
            />
            <span className="text-sm text-muted-foreground whitespace-nowrap">Somente com foto</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer h-9 px-1 select-none">
            <input
              type="checkbox"
              checked={emailSent}
              onChange={(e) => setEmailSent(e.target.checked)}
              className="w-4 h-4 accent-primary rounded"
            />
            <span className="text-sm text-muted-foreground whitespace-nowrap">Já recebeu e-mail</span>
          </label>
          <Button onClick={() => load(1)} disabled={isLoading} className="h-9">
            {isLoading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Search className="w-4 h-4 mr-2" />}
            Buscar
          </Button>
          {(dateFrom || dateTo || search || withPhoto || emailSent) && (
            <Button variant="ghost" className="h-9 text-muted-foreground" onClick={() => { setDateFrom(''); setDateTo(''); setSearch(''); setWithPhoto(false); setEmailSent(false); }}>
              Limpar filtros
            </Button>
          )}
        </div>
      </div>

      {/* Result */}
      {data && (
        <div className="glass rounded-xl overflow-hidden">
          {/* Toolbar */}
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border/50">
            <div className="flex items-center gap-3">
              <button onClick={toggleAll} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
                {selectedIds.size === data.users.length && data.users.length > 0
                  ? <CheckSquare className="w-4 h-4 text-primary" />
                  : <Square className="w-4 h-4" />
                }
                {selectedIds.size > 0 ? `${selectedIds.size} selecionado(s)` : 'Selecionar todos'}
              </button>
              <span className="text-xs text-muted-foreground">| {data.total} usuário(s) encontrado(s)</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <Button
                onClick={handleSend}
                disabled={selectedIds.size === 0 || isSending || isSendingAll || isSendingCampaign || isSendingCampaignSelected}
                size="sm"
                variant="outline"
                className="gap-2"
              >
                {isSending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSending ? 'Enviando...' : `Enviar selecionados (${selectedIds.size})`}
              </Button>
              <Button
                onClick={handleSendAll}
                disabled={!data || data.total === 0 || isSending || isSendingAll || isSendingCampaign || isSendingCampaignSelected}
                size="sm"
                className="gap-2 bg-primary"
              >
                {isSendingAll ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSendingAll ? 'Enviando para todos...' : `Enviar para todos (${data?.total ?? 0})`}
              </Button>
              <Button
                onClick={handleSendPromoterCampaignSelected}
                disabled={selectedIds.size === 0 || isSending || isSendingAll || isSendingCampaign || isSendingCampaignSelected}
                size="sm"
                variant="outline"
                className="gap-2 border-emerald-500/50 text-emerald-600 hover:bg-emerald-500/10"
              >
                {isSendingCampaignSelected ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>💰</span>}
                {isSendingCampaignSelected ? 'Enviando...' : `Campanha selecionados (${selectedIds.size})`}
              </Button>
              <Button
                onClick={handleSendPromoterCampaignAll}
                disabled={!data || data.total === 0 || isSending || isSendingAll || isSendingCampaign || isSendingCampaignSelected}
                size="sm"
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isSendingCampaign ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>💰</span>}
                {isSendingCampaign ? 'Enviando campanha...' : `Campanha todos (${data?.total ?? 0})`}
              </Button>
            </div>
          </div>

          {/* Send result banner */}
          {sendResult && (
            <div className={`flex items-center gap-3 px-6 py-3 text-sm border-b ${sendResult.errors > 0 ? 'bg-destructive/10 border-destructive/20' : 'bg-emerald-500/10 border-emerald-500/20'}`}>
              {sendResult.errors > 0
                ? <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                : <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              }
              <span>
                <strong>{sendResult.sent}</strong> enviado(s)
                {sendResult.errors > 0 && <>, <strong>{sendResult.errors}</strong> erro(s)</>}
                {sendResult.skipped > 0 && <>, <strong>{sendResult.skipped}</strong> pulado(s) (sem config. de e-mail)</>}
              </span>
            </div>
          )}

          {/* User list */}
          {isLoading ? (
            <div className="p-12 text-center text-muted-foreground text-sm">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-3" />
              Carregando...
            </div>
          ) : data.users.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground text-sm">
              Nenhum usuário encontrado com esses filtros.
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {data.users.map((user) => (
                <div
                  key={user.id}
                  onClick={() => toggleOne(user.id)}
                  className={cn(
                    'flex items-center gap-4 px-6 py-3.5 cursor-pointer hover:bg-secondary/30 transition-colors',
                    selectedIds.has(user.id) && 'bg-primary/5'
                  )}
                >
                  {/* Checkbox */}
                  <div className="shrink-0">
                    {selectedIds.has(user.id)
                      ? <CheckSquare className="w-5 h-5 text-primary" />
                      : <Square className="w-5 h-5 text-muted-foreground" />
                    }
                  </div>

                  {/* Avatar */}
                  <Avatar className="w-9 h-9 shrink-0">
                    <AvatarImage src={user.avatar ?? undefined} />
                    <AvatarFallback className="text-xs bg-primary/10 text-primary">
                      {user.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{user.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                  </div>

                  {/* Last seen */}
                  <div className="text-right shrink-0 hidden sm:block">
                    <p className="text-xs font-medium">{formatLastSeen(user.lastSeenAt)}</p>
                    <p className="text-[11px] text-muted-foreground">último acesso</p>
                  </div>

                  {/* Email status */}
                  {user.lastEmailSentAt ? (
                    <div className="text-right shrink-0 hidden md:block">
                      <span className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                        user.lastEmailStatus === 'sent'
                          ? 'bg-emerald-500/10 text-emerald-700'
                          : 'bg-destructive/10 text-destructive'
                      )}>
                        {user.lastEmailStatus === 'sent' ? '✓' : '✕'} {user.lastEmailStatus === 'sent' ? 'Enviado' : 'Falhou'}
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {formatLastSeen(user.lastEmailSentAt)}
                        {user.emailSendCount > 1 && ` · ${user.emailSendCount}x`}
                      </p>
                    </div>
                  ) : (
                    <div className="shrink-0 hidden md:block w-16" />
                  )}

                  {/* Notification stats */}
                  <div className="flex items-center gap-2 shrink-0">
                    {user.stats.visits > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-600">
                        👁 {user.stats.visits}
                      </span>
                    )}
                    {user.stats.likes > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/10 px-2 py-0.5 text-[11px] font-medium text-pink-600">
                        💜 {user.stats.likes}
                      </span>
                    )}
                    {user.stats.messages > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600">
                        💬 {user.stats.messages}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {data.pages > 1 && (
            <div className="flex items-center justify-center gap-2 px-6 py-4 border-t border-border/50">
              <Button variant="outline" size="sm" disabled={page <= 1 || isLoading} onClick={() => load(page - 1)}>
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                Página {page} de {data.pages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= data.pages || isLoading} onClick={() => load(page + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </div>
      )}

      {!data && !isLoading && (
        <div className="glass rounded-xl p-12 text-center text-muted-foreground text-sm">
          <Mail className="w-8 h-8 mx-auto mb-3 opacity-40" />
          <p>Use os filtros acima e clique em <strong>Buscar</strong> para listar usuários inativos.</p>
        </div>
      )}
    </div>
  );
}

const SUGGESTION_STATUS_OPTIONS = [
  { value: 'all',      label: 'Todas' },
  { value: 'new',      label: 'Novas' },
  { value: 'read',     label: 'Lidas' },
  { value: 'planned',  label: 'Planejadas' },
  { value: 'done',     label: 'Concluídas' },
  { value: 'rejected', label: 'Não aplicável' },
];

const SUGGESTION_STATUS_STYLES: Record<string, string> = {
  new:      'bg-blue-500/10 text-blue-600',
  read:     'bg-muted text-muted-foreground',
  planned:  'bg-purple-500/10 text-purple-600',
  done:     'bg-green-500/10 text-green-600',
  rejected: 'bg-red-500/10 text-red-500',
};

const SUGGESTION_CATEGORIES: Record<string, string> = {
  feature:     'Nova funcionalidade',
  improvement: 'Melhoria',
  bug:         'Bug / Problema',
  general:     'Geral',
};

function AdminSuggestionsTab() {
  const { toast } = useToast();
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [replyStatus, setReplyStatus] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState<Record<string, boolean>>({});

  const load = async (status: string) => {
    setIsLoading(true);
    try {
      const data = await adminService.getSuggestions(status);
      setSuggestions(Array.isArray(data) ? data : []);
    } catch {
      setSuggestions([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void load(filterStatus); }, [filterStatus]);

  const handleSaveReply = async (id: string) => {
    const reply = (replyDraft[id] || '').trim();
    const status = replyStatus[id];
    setIsSaving((p) => ({ ...p, [id]: true }));
    try {
      await adminService.replySuggestion(id, reply, status || undefined);
      toast({ title: 'Resposta salva' });
      await load(filterStatus);
      setExpandedId(null);
    } catch {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    } finally {
      setIsSaving((p) => ({ ...p, [id]: false }));
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTION_STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setFilterStatus(opt.value)}
            className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
              filterStatus === opt.value
                ? 'border-primary bg-primary/10 text-primary font-medium'
                : 'border-border text-muted-foreground hover:border-primary/50'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
      {!isLoading && suggestions.length === 0 && (
        <div className="glass rounded-xl p-8 text-center text-sm text-muted-foreground">
          Nenhuma sugestão encontrada.
        </div>
      )}

      {!isLoading && suggestions.map((s) => {
        const isExpanded = expandedId === s.id;
        const statusStyle = SUGGESTION_STATUS_STYLES[s.status] ?? SUGGESTION_STATUS_STYLES.new;
        const catLabel = SUGGESTION_CATEGORIES[s.category] ?? s.category;
        return (
          <Card key={s.id} className="p-4 space-y-3">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="w-8 h-8 shrink-0">
                  <AvatarImage src={s.user.avatar ? resolveServerUrl(s.user.avatar) : undefined} />
                  <AvatarFallback>{String(s.user.name || 'U')[0]}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{s.user.name}</p>
                  <p className="text-xs text-muted-foreground">{catLabel} · {new Date(s.createdAt).toLocaleDateString('pt-BR')}</p>
                </div>
              </div>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium shrink-0 ${statusStyle}`}>
                {s.status === 'new' && <Clock className="w-3.5 h-3.5" />}
                {s.status === 'done' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {s.status === 'rejected' && <XCircle className="w-3.5 h-3.5" />}
                {SUGGESTION_STATUS_OPTIONS.find((o) => o.value === s.status)?.label ?? s.status}
              </span>
            </div>

            {/* Content */}
            <p className="text-sm whitespace-pre-wrap">{s.content}</p>

            {/* Admin reply preview */}
            {s.adminReply && !isExpanded && (
              <div className="rounded-lg bg-primary/5 border border-primary/15 px-3 py-2">
                <p className="text-xs font-semibold text-primary mb-1">Sua resposta</p>
                <p className="text-sm text-muted-foreground line-clamp-2">{s.adminReply}</p>
              </div>
            )}

            {/* Toggle reply panel */}
            <button
              type="button"
              className="flex items-center gap-1.5 text-xs text-primary hover:underline"
              onClick={() => {
                setExpandedId(isExpanded ? null : s.id);
                if (!replyDraft[s.id]) setReplyDraft((p) => ({ ...p, [s.id]: s.adminReply ?? '' }));
                if (!replyStatus[s.id]) setReplyStatus((p) => ({ ...p, [s.id]: s.status }));
              }}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              {isExpanded ? 'Fechar' : 'Responder / alterar status'}
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {isExpanded && (
              <div className="space-y-3 border-t pt-3">
                <div className="flex flex-wrap gap-2">
                  {SUGGESTION_STATUS_OPTIONS.filter((o) => o.value !== 'all').map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setReplyStatus((p) => ({ ...p, [s.id]: opt.value }))}
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                        (replyStatus[s.id] ?? s.status) === opt.value
                          ? 'border-primary bg-primary/10 text-primary font-medium'
                          : 'border-border text-muted-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <textarea
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40"
                  rows={3}
                  placeholder="Escreva uma resposta para o usuário (opcional)..."
                  value={replyDraft[s.id] ?? ''}
                  onChange={(e) => setReplyDraft((p) => ({ ...p, [s.id]: e.target.value }))}
                />
                <div className="flex justify-end">
                  <Button size="sm" className="bg-gradient-primary hover:opacity-90" disabled={isSaving[s.id]} onClick={() => void handleSaveReply(s.id)}>
                    {isSaving[s.id] ? 'Salvando...' : 'Salvar'}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

// ─── Promotores Tab ────────────────────────────────────────────────────────

type PromoterRow = {
  userId: string; fullName: string; pixKey: string; whatsapp: string | null; contactEmail: string | null; status: string;
  activatedAt: string; userName: string; userEmail: string; userAvatar: string | null;
  totalSubscriptions: number; pendingCents: number; approvedCents: number; paidCents: number;
};

type CommissionRow = {
  id: string; promoterUserId: string; promoterName: string; promoterPix: string;
  subscriberUserId: string; subscriptionAmount: number; commissionAmount: number;
  status: string; period: string | null; paidAt: string | null; createdAt: string;
};

const COMM_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending:   { label: 'Pendente',   color: 'bg-yellow-500/10 text-yellow-600 border-yellow-400/30' },
  approved:  { label: 'Aprovada',   color: 'bg-blue-500/10 text-blue-600 border-blue-400/30' },
  paid:      { label: 'Paga ✓',     color: 'bg-emerald-500/10 text-emerald-600 border-emerald-400/30' },
  cancelled: { label: 'Cancelada',  color: 'bg-red-500/10 text-red-500 border-red-400/30' },
};

function formatBRLAdmin(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateAdmin(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Calculate the due date for a period (e.g. '2025-06' → 10th of July 2025) */
function calcDueDate(period: string | null): string {
  if (!period) return '—';
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return '—';
  const due = new Date(y, m, 10); // month is 0-indexed in JS, so m = next month's 1st = index m
  return due.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function AdminPromotersTab({ modo = 'promotores' }: { modo?: 'promotores' | 'suporte' }) {
  const { toast } = useToast();
  const [promoters, setPromoters] = useState<PromoterRow[]>([]);
  // Fila de pagamento: por padrão mostra só quem já pode receber (saldo >= mínimo).
  const [soLiberados, setSoLiberados] = useState(true);
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [commFilter, setCommFilter] = useState<string>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  // Mínimo acumulado (em centavos) para liberar pagamento — vem do backend
  // (fonte única da regra), com fallback de R$10 caso a API ainda não retorne o campo.
  const [minPayoutCents, setMinPayoutCents] = useState(1000);

  // Monthly summary email
  const currentPeriod = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const [summaryPeriod, setSummaryPeriod] = useState(currentPeriod);
  const [isSendingSummary, setIsSendingSummary] = useState(false);
  const [summaryResult, setSummaryResult] = useState<{ sent: number; errors: number; skipped: number; total: number; dueDate: string } | null>(null);

  // Incentive email (para promotores já ativos, reforça o engajamento)
  const [isSendingIncentive, setIsSendingIncentive] = useState(false);
  const [incentiveResult, setIncentiveResult] = useState<{ sent: number; errors: number; skipped: number; total: number } | null>(null);
  // Comunicado unico sobre o pagamento. A previa vem antes de qualquer envio.
  const [rulesPreview, setRulesPreview] = useState<Awaited<ReturnType<typeof adminPromoterService.previewRulesNotice>> | null>(null);
  const [isLoadingRules, setIsLoadingRules] = useState(false);
  const [rulesResult, setRulesResult] = useState<{ enviados: number; erros: number; jaReceberam: number; semEmail: number; total: number } | null>(null);

  // Support chat state
  // Alvo mínimo do chat — atende tanto PromoterRow quanto um usuário comum de suporte.
  type ChatTarget = { userId: string; fullName: string; pixKey: string; userEmail: string };
  const [selectedChat, setSelectedChat] = useState<ChatTarget | null>(null);
  const [perfilDoChat, setPerfilDoChat] = useState<string | null>(null);
  const [banindoDoChat, setBanindoDoChat] = useState(false);
  const banirDoChat = async (alvo: ChatTarget) => {
    if (!window.confirm(`Banir ${alvo.fullName}? A pessoa perde o acesso à plataforma.`)) return;
    setBanindoDoChat(true);
    try {
      await adminService.banUser(alvo.userId);
      toast({ title: `${alvo.fullName} foi banido(a)` });
    } catch {
      toast({ title: 'Erro ao banir usuário', variant: 'destructive' });
    } finally {
      setBanindoDoChat(false);
    }
  };
  const [chatMessages, setChatMessages] = useState<SupportMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  // Print/foto anexada à resposta do suporte (botão ou Ctrl+V no campo).
  const [chatImage, setChatImage] = useState<{ file: File; preview: string } | null>(null);
  const chatFileRef = useRef<HTMLInputElement>(null);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [supportChats, setSupportChats] = useState<Awaited<ReturnType<typeof adminPromoterService.listSupportChats>>['chats']>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [filtroSuporte, setFiltroSuporte] = useState<'pendentes' | 'todos' | 'usuarios' | 'promotores'>('pendentes');
  const [iaSuporte, setIaSuporte] = useState<{ enabled: boolean; instructions: string; apiKeyConfigured: boolean } | null>(null);
  const [salvandoIa, setSalvandoIa] = useState(false);

  useEffect(() => {
    adminPromoterService.getSupportAi().then(setIaSuporte).catch(() => setIaSuporte(null));
  }, []);

  const salvarIaSuporte = async (proximo: { enabled: boolean; instructions: string }) => {
    setSalvandoIa(true);
    try {
      await adminPromoterService.saveSupportAi(proximo);
      setIaSuporte((atual) => (atual ? { ...atual, ...proximo } : atual));
    } catch {
      /* mantém o estado anterior na tela */
    } finally {
      setSalvandoIa(false);
    }
  };

  // A rodinha só aparece na primeira abertura. Nas atualizações a tela continua
  // montada: trocá-la pela rodinha fazia a página voltar ao topo a cada "Pagar".
  const cargaAtual = useRef(0);
  const loadAll = async () => {
    const carga = ++cargaAtual.current;
    try {
      const [pRes, cRes, chatRes] = await Promise.all([
        adminPromoterService.listPromoters(),
        adminPromoterService.listCommissions(commFilter !== 'all' ? commFilter : undefined),
        adminPromoterService.listSupportChats().catch(() => ({ chats: [] })),
      ]);
      if (carga !== cargaAtual.current) return; // já há uma busca mais nova
      setPromoters(pRes.promoters ?? []);
      if (pRes.minPayoutCents) setMinPayoutCents(pRes.minPayoutCents);
      setCommissions(cRes.commissions ?? []);
      const map: Record<string, number> = {};
      for (const c of (chatRes.chats ?? [])) map[c.userId] = c.unreadCount;
      setUnreadMap(map);
      setSupportChats(chatRes.chats ?? []);
    } catch { /* silent */ }
    finally { setIsLoading(false); }
  };

  useEffect(() => { void loadAll(); }, [commFilter]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const openChat = async (target: ChatTarget) => {
    setSelectedChat(target);
    setChatMessages([]);
    try {
      const data = await adminPromoterService.getSupportMessages(target.userId);
      setChatMessages(data.messages);
      setUnreadMap((prev) => ({ ...prev, [target.userId]: 0 }));
    } catch {}
  };

  const escolherImagemChat = (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Só imagens', description: 'Envie um print ou foto (JPG, PNG, WEBP ou GIF).', variant: 'destructive' });
      return;
    }
    setChatImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.preview);
      return { file, preview: URL.createObjectURL(file) };
    });
  };

  const limparImagemChat = () => {
    setChatImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.preview);
      return null;
    });
    if (chatFileRef.current) chatFileRef.current.value = '';
  };

  // Reescreve o rascunho com a IA e devolve para a caixa (quem envia é o admin).
  const [melhorandoResposta, setMelhorandoResposta] = useState(false);
  const [rascunhoAntesDaIa, setRascunhoAntesDaIa] = useState<string | null>(null);
  const melhorarRespostaComIa = async () => {
    if (!selectedChat || !chatInput.trim()) return;
    setMelhorandoResposta(true);
    try {
      const original = chatInput;
      const data = await adminPromoterService.melhorarRespostaSuporte(selectedChat.userId, original.trim());
      if (data?.texto) { setRascunhoAntesDaIa(original); setChatInput(String(data.texto)); }
    } catch (e: any) {
      toast({ title: 'A IA não conseguiu agora', description: e?.response?.data?.message || 'Tente de novo ou envie como está.', variant: 'destructive' });
    } finally {
      setMelhorandoResposta(false);
    }
  };

  const handleSendChat = async () => {
    if (!selectedChat || (!chatInput.trim() && !chatImage)) return;
    setIsSendingChat(true);
    try {
      let imageUrl: string | undefined;
      if (chatImage) {
        const up = await profileService.uploadMedia(chatImage.file, { source: 'chat' });
        imageUrl = String(up.url);
      }
      await adminPromoterService.sendSupportMessage(selectedChat.userId, chatInput.trim(), imageUrl);
      setChatInput('');
      setRascunhoAntesDaIa(null);
      limparImagemChat();
      const data = await adminPromoterService.getSupportMessages(selectedChat.userId);
      setChatMessages(data.messages);
    } catch {
      toast({ title: 'Erro ao enviar', description: 'Tente novamente.', variant: 'destructive' });
    } finally { setIsSendingChat(false); }
  };

  const handleCommStatus = async (id: string, status: 'pending' | 'approved' | 'paid' | 'cancelled') => {
    try {
      await adminPromoterService.updateCommissionStatus(id, status);
      toast({ title: 'Status atualizado' });
      void loadAll();
    } catch { toast({ title: 'Erro', variant: 'destructive' }); }
  };

  const handleBatchApprove = async (period: string) => {
    setIsBusy(true);
    try {
      await adminPromoterService.batchApprove(period);
      toast({ title: `Comissões de ${period} aprovadas` });
      void loadAll();
    } catch { toast({ title: 'Erro', variant: 'destructive' }); }
    finally { setIsBusy(false); }
  };

  // Registra como pago o saldo aprovado ACUMULADO de um promotor (todos os
  // períodos), desde que atinja o mínimo, com recibo por e-mail e aviso no chat.
  // O Pix em si é feito pelo dono, com o QR Code da janela.
  const [pagando, setPagando] = useState<PromotorAPagar | null>(null);
  const registrarPagamento = async (alvo: PromotorAPagar): Promise<boolean> => {
    setIsBusy(true);
    try {
      const r = await adminPromoterService.batchPay({ promoterUserId: alvo.userId, valorCents: alvo.approvedCents });
      if (r.paid === 0) {
        toast({
          title: 'Nenhum pagamento registrado',
          description: r.skippedBelowThreshold > 0
            ? `O saldo está abaixo do mínimo de ${formatBRLAdmin(minPayoutCents)}.`
            : 'Este promotor não tem comissão em aberto. Talvez já esteja pago.',
          variant: 'destructive',
        });
        void loadAll();
        return false;
      }
      toast({
        title: `${r.paid} comissão(ões) marcada(s) como paga(s)`,
        description: [
          (r.chatAvisos ?? 0) > 0 ? '💬 Aviso enviado no chat de suporte do promotor.' : null,
          r.receiptsSent > 0 ? '🧾 Recibo enviado por e-mail.' : 'Recibo por e-mail não enviado.',
        ].filter(Boolean).join(' '),
      });
      // Sai da fila na hora, mesmo que a atualização da lista demore ou falhe.
      setPromoters((atual) => atual.map((p) => (p.userId === alvo.userId
        ? { ...p, paidCents: p.paidCents + alvo.approvedCents, approvedCents: Math.max(0, p.approvedCents - alvo.approvedCents) }
        : p)));
      void loadAll();
      return true;
    } catch (e: any) {
      toast({ title: 'Não foi possível registrar', description: e?.response?.data?.message || 'O Pix não foi marcado como pago. Tente de novo.', variant: 'destructive' });
      return false;
    } finally { setIsBusy(false); }
  };
  const proximoAPagar = [...promoters]
    .filter((p) => p.approvedCents >= minPayoutCents && p.userId !== pagando?.userId)
    .sort((a, b) => b.approvedCents - a.approvedCents)[0] ?? null;

  // Lista pronta pra colar no WhatsApp: nome, chave Pix e valor de cada
  // promotor com comissão aprovada no período — pra quem paga manualmente.
  const handleCopyApprovedList = async (period: string, groups: Array<{ name: string; pix: string; approvedCents: number }>) => {
    const approvedGroups = groups.filter((g) => g.approvedCents > 0);
    if (approvedGroups.length === 0) return;
    const lines = approvedGroups.map((g) => `${g.name}\nPix: ${g.pix}\nValor: ${formatBRLAdmin(g.approvedCents)}`);
    const totalCents = approvedGroups.reduce((s, g) => s + g.approvedCents, 0);
    const text = `Comissões aprovadas — ${period}\n\n${lines.join('\n\n')}\n\nTotal: ${formatBRLAdmin(totalCents)}`;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Lista copiada!', description: 'Cole no WhatsApp.' });
    } catch {
      toast({ title: 'Não foi possível copiar', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const handleSendMonthlySummary = async () => {
    if (!summaryPeriod.match(/^\d{4}-\d{2}$/)) { toast({ title: 'Período inválido (use AAAA-MM)', variant: 'destructive' }); return; }
    if (!confirm(`Enviar resumo mensal de comissões de ${summaryPeriod} para todos os promotores ativos?`)) return;
    setIsSendingSummary(true);
    setSummaryResult(null);
    try {
      const result = await adminPromoterService.sendMonthlySummary(summaryPeriod);
      setSummaryResult(result);
      toast({ title: `📧 ${result.sent} e-mail(s) enviado(s) para promotores`, description: result.errors > 0 ? `${result.errors} erro(s).` : 'Resumo enviado com sucesso!' });
    } catch { toast({ title: 'Erro ao enviar resumo', variant: 'destructive' }); }
    finally { setIsSendingSummary(false); }
  };

  const handleSendIncentive = async () => {
    if (!confirm('Enviar e-mail de incentivo (indicar a plataforma) para todos os promotores ativos?')) return;
    setIsSendingIncentive(true);
    setIncentiveResult(null);
    try {
      const result = await adminPromoterService.sendIncentive();
      setIncentiveResult(result);
      toast({ title: `📧 ${result.sent} e-mail(s) de incentivo enviado(s)`, description: result.errors > 0 ? `${result.errors} erro(s).` : 'Incentivo enviado com sucesso!' });
    } catch { toast({ title: 'Erro ao enviar incentivo', variant: 'destructive' }); }
    finally { setIsSendingIncentive(false); }
  };

  const handlePreviewRules = async () => {
    setIsLoadingRules(true);
    try {
      setRulesPreview(await adminPromoterService.previewRulesNotice());
    } catch { toast({ title: 'Erro ao gerar prévia', variant: 'destructive' }); }
    finally { setIsLoadingRules(false); }
  };

  const handleSendRules = async () => {
    if (!rulesPreview) return;
    const pendentes = rulesPreview.total - rulesPreview.jaReceberam;
    if (pendentes <= 0) { toast({ title: 'Todos os promotores já receberam este comunicado' }); return; }
    if (!confirm(`Enviar o comunicado sobre pagamento de comissão para ${pendentes} promotor(es)? Vai por e-mail, notificação no app e push. Cada promotor recebe uma única vez.`)) return;
    setIsLoadingRules(true);
    try {
      const result = await adminPromoterService.sendRulesNotice();
      setRulesResult(result);
      setRulesPreview(null);
      toast({ title: `📣 Comunicado enviado para ${result.enviados} promotor(es)`, description: result.erros > 0 ? `${result.erros} erro(s) — clique de novo para tentar só esses.` : undefined });
    } catch { toast({ title: 'Erro ao enviar comunicado', variant: 'destructive' }); }
    finally { setIsLoadingRules(false); }
  };

  // Group commissions by period
  const byPeriod = useMemo(() => {
    const map = new Map<string, CommissionRow[]>();
    for (const c of commissions) {
      const key = c.period ?? 'sem-período';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [commissions]);

  const totalPending = promoters.reduce((s, p) => s + p.pendingCents, 0);
  const totalApproved = promoters.reduce((s, p) => s + p.approvedCents, 0);
  const totalPaid = promoters.reduce((s, p) => s + p.paidCents, 0);

  if (isLoading) return <div className="py-20 text-center text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;

  // ── Support chat view ──────────────────────────────────────────────────────
  if (selectedChat) {
    return (
      <div className="glass rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setSelectedChat(null)} className="rounded-full p-1.5 hover:bg-secondary">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              <button type="button" onClick={() => setPerfilDoChat(selectedChat.userId)} className="hover:text-primary hover:underline" title="Ver o perfil">
                {selectedChat.fullName}
              </button>
              <a href={`/users/${selectedChat.userId}`} target="_blank" rel="noopener noreferrer" className="ml-1 text-xs text-muted-foreground hover:text-primary" title="Abrir o perfil em outra aba">↗</a>
            </p>
            <p className="text-xs text-muted-foreground">
              {selectedChat.userEmail}{selectedChat.pixKey ? ` · Pix: ${selectedChat.pixKey}` : ''}
            </p>
          </div>
          <button type="button" disabled={banindoDoChat} onClick={() => void banirDoChat(selectedChat)}
            className="rounded-full border border-destructive/40 px-3 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50">
            🚫 Banir
          </button>
        </div>
        <PerfilNaCasa userId={perfilDoChat} onFechar={() => setPerfilDoChat(null)} />

        {/* Messages */}
        <div className="space-y-2 h-96 overflow-y-auto border rounded-xl p-3 bg-secondary/20 pr-2">
          {chatMessages.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">Nenhuma mensagem ainda.</p>}
          {chatMessages.map((m) => (
            <div key={m.id} className={`flex ${m.senderType === 'admin' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm ${m.senderType === 'admin' ? 'bg-primary text-primary-foreground rounded-br-sm' : 'bg-card border rounded-bl-sm'}`}>
                {m.senderType === 'promoter' && <p className="text-[10px] font-semibold mb-0.5 text-muted-foreground">{selectedChat.fullName}</p>}
                {m.isAi && <p className="text-[10px] font-semibold mb-0.5 text-primary-foreground/80">💋 Lola (IA)</p>}
                {m.imageUrl && (
                  <a href={resolveServerUrl(m.imageUrl)} target="_blank" rel="noreferrer" className="block mb-1">
                    <img src={resolveServerUrl(m.imageUrl)} alt="Imagem enviada" className="max-h-64 rounded-lg" />
                  </a>
                )}
                {m.message && (
                  <MensagemDoSuporte texto={m.message} />
                )}
                <p className={`text-[10px] mt-0.5 ${m.senderType === 'admin' ? 'text-primary-foreground/70 text-right' : 'text-muted-foreground'}`}>{formatDateAdmin(m.createdAt)}</p>
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {/* Input */}
        {chatImage && (
          <div className="flex items-center gap-2 rounded-xl border bg-secondary/30 p-2">
            <img src={chatImage.preview} alt="Prévia" className="h-16 w-16 rounded-lg object-cover" />
            <p className="flex-1 truncate text-xs text-muted-foreground">{chatImage.file.name || 'print colado'}</p>
            <button onClick={limparImagemChat} className="rounded-full p-1.5 hover:bg-secondary" title="Remover imagem">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {rascunhoAntesDaIa !== null && (
          <button type="button" onClick={() => { setChatInput(rascunhoAntesDaIa); setRascunhoAntesDaIa(null); }}
            className="self-start text-xs text-muted-foreground hover:text-foreground hover:underline">
            ↩ Voltar ao meu texto
          </button>
        )}
        <div className="flex gap-2">
          <input
            ref={chatFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => escolherImagemChat(e.target.files?.[0])}
          />
          <button
            onClick={() => chatFileRef.current?.click()}
            disabled={isSendingChat}
            className="rounded-xl border px-3 py-2 text-muted-foreground hover:bg-secondary disabled:opacity-50"
            title="Enviar foto ou print (também dá para colar com Ctrl+V)"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <textarea
            rows={chatInput.length > 90 || chatInput.includes(String.fromCharCode(10)) ? 4 : 1}
            className="flex-1 resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            placeholder="Responder... (Ctrl+V cola um print)"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onPaste={(e) => {
              const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
              if (item) { e.preventDefault(); escolherImagemChat(item.getAsFile()); }
            }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleSendChat(); }}}
          />
          <button
            onClick={() => void melhorarRespostaComIa()}
            disabled={!chatInput.trim() || melhorandoResposta || isSendingChat}
            className="rounded-xl border px-3 py-2 text-sm text-primary hover:bg-primary/10 disabled:opacity-50 flex items-center gap-1.5"
            title="Reescreve seu rascunho com a IA (não envia). Você revisa e envia."
          >
            {melhorandoResposta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Melhorar com IA</span>
          </button>
          <button
            onClick={handleSendChat}
            disabled={(!chatInput.trim() && !chatImage) || isSendingChat}
            className="rounded-xl bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 flex items-center gap-1.5"
          >
            {isSendingChat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Enviar
          </button>
        </div>
      </div>
    );
  }

  // ── Main view ──────────────────────────────────────────────────────────────
  // Suporte ganhou aba própria no admin: mesmo componente, cada aba mostra só a
  // sua parte (as conversas abertas usam o mesmo estado nas duas).
  return (
    <div className="space-y-6">
      {modo === 'promotores' && (<>

      <details className="rounded-2xl border-2 border-primary/30 bg-primary/5 p-4"><summary className="cursor-pointer font-semibold py-2">Central de divulgação · publicar fotos e vídeos</summary><div className="pt-4"><PromoterAssets admin /></div></details>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Promotores ativos', value: promoters.length, color: 'text-blue-500', icon: BadgeDollarSign },
          { label: 'Pendente de pagto', value: formatBRLAdmin(totalPending), color: 'text-yellow-600', icon: Clock },
          { label: 'Aprovado', value: formatBRLAdmin(totalApproved), color: 'text-blue-600', icon: CheckCircle2 },
          { label: 'Total já pago', value: formatBRLAdmin(totalPaid), color: 'text-emerald-600', icon: Wallet },
        ].map((item) => (
          <Card key={item.label} className="p-4 glass space-y-1">
            <item.icon className={`w-4 h-4 ${item.color}`} />
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="text-lg font-bold">{item.value}</p>
          </Card>
        ))}
      </div>

      {/* Monthly Summary Email */}
      <div className="glass rounded-xl overflow-hidden border border-blue-500/30">
        <div className="bg-gradient-to-r from-blue-600/10 to-indigo-600/10 px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-500" />
              <h4 className="font-semibold">Resumo mensal de comissões</h4>
            </div>
            <p className="text-sm text-muted-foreground">
              Envia para cada promotor ativo um e-mail com o total de assinaturas, valor de comissão e data de pagamento prevista para o período selecionado.
            </p>
            {summaryResult && (
              <p className={`text-sm font-medium ${summaryResult.errors > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                ✓ {summaryResult.sent} enviado(s) · vencimento {summaryResult.dueDate}
                {summaryResult.errors > 0 && ` · ${summaryResult.errors} erro(s)`}
                {summaryResult.skipped > 0 && ` · ${summaryResult.skipped} sem e-mail`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="month"
              value={summaryPeriod}
              onChange={(e) => setSummaryPeriod(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <Button
              onClick={handleSendMonthlySummary}
              disabled={isSendingSummary || promoters.length === 0}
              className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"
              size="sm"
            >
              {isSendingSummary ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isSendingSummary ? 'Enviando...' : `Enviar para ${promoters.length} promotor(es)`}
            </Button>
          </div>
        </div>
      </div>

      {/* Comunicado unico: como a comissao e paga */}
      <div className="glass rounded-xl overflow-hidden border border-blue-500/30">
        <div className="bg-gradient-to-r from-blue-600/10 to-indigo-600/10 px-6 py-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-blue-500" />
                <h4 className="font-semibold">Comunicado: como a comissão é paga</h4>
              </div>
              <p className="text-sm text-muted-foreground">
                Envio único para todos os promotores ativos (e-mail, notificação e push): Pix a partir de R$ 10,00 aprovados, saldo acumula entre meses, comissão todo mês na renovação e o valor retroativo creditado a cada um. Quem já recebeu é pulado.
              </p>
              {rulesResult && (
                <p className={`text-sm font-medium ${rulesResult.erros > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                  ✓ {rulesResult.enviados} enviado(s)
                  {rulesResult.jaReceberam > 0 && ` · ${rulesResult.jaReceberam} já tinham recebido`}
                  {rulesResult.semEmail > 0 && ` · ${rulesResult.semEmail} só no app (sem e-mail)`}
                  {rulesResult.erros > 0 && ` · ${rulesResult.erros} erro(s)`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button onClick={handlePreviewRules} disabled={isLoadingRules} variant="outline" size="sm" className="gap-2">
                {isLoadingRules && !rulesPreview ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                Pré-visualizar
              </Button>
              <Button
                onClick={handleSendRules}
                disabled={isLoadingRules || !rulesPreview}
                className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"
                size="sm"
                title={!rulesPreview ? 'Gere a prévia antes de enviar' : undefined}
              >
                {isLoadingRules && rulesPreview ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {rulesPreview ? `Enviar para ${rulesPreview.total - rulesPreview.jaReceberam}` : 'Enviar'}
              </Button>
            </div>
          </div>

          {rulesPreview && (
            <div className="rounded-lg border bg-background/60 max-h-80 overflow-y-auto">
              <p className="px-3 py-2 text-xs text-muted-foreground border-b">
                {rulesPreview.total} promotor(es) · {rulesPreview.jaReceberam} já receberam · {rulesPreview.semEmail} sem e-mail (recebem só no app)
              </p>
              {rulesPreview.promotores.map((p) => (
                <div key={p.userId} className={`px-3 py-2 border-b last:border-0 text-xs ${p.jaRecebeu ? 'opacity-50' : ''}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-medium text-sm">{p.nome}</span>
                    <span className="text-muted-foreground">{p.email ?? 'sem e-mail'}</span>
                    <span>saldo {formatBRLAdmin(p.saldoCents)}</span>
                    {p.creditadoCents > 0 && <span className="text-blue-600 font-medium">+{formatBRLAdmin(p.creditadoCents)} creditado</span>}
                    {p.jaRecebeu && <span className="text-emerald-600">já recebeu</span>}
                  </div>
                  <p className="text-muted-foreground mt-0.5">{p.textoNoApp}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Incentive Email */}
      <div className="glass rounded-xl overflow-hidden border border-emerald-500/30">
        <div className="bg-gradient-to-r from-emerald-600/10 to-green-600/10 px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <BadgeDollarSign className="w-4 h-4 text-emerald-500" />
              <h4 className="font-semibold">Incentivo para indicar a plataforma</h4>
            </div>
            <p className="text-sm text-muted-foreground">
              Envia um e-mail motivacional para todos os promotores ativos, com as indicações e o valor já ganho por cada um, incentivando a continuar divulgando o link.
            </p>
            {incentiveResult && (
              <p className={`text-sm font-medium ${incentiveResult.errors > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                ✓ {incentiveResult.sent} enviado(s)
                {incentiveResult.errors > 0 && ` · ${incentiveResult.errors} erro(s)`}
                {incentiveResult.skipped > 0 && ` · ${incentiveResult.skipped} sem e-mail`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={handleSendIncentive}
              disabled={isSendingIncentive || promoters.length === 0}
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              size="sm"
            >
              {isSendingIncentive ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isSendingIncentive ? 'Enviando...' : `Enviar para ${promoters.length} promotor(es)`}
            </Button>
          </div>
        </div>
      </div>

      {/* Ranking de promotores e título de Embaixador Oficial */}
      <AdminRankingPromotores />

      </>)}

      {modo === 'suporte' && (<>
      {/* IA do suporte — responde usuários e promotores no chat de suporte. */}
      {iaSuporte && (
        <div className="glass rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">💋 Lola, assistente IA do suporte (DeepSeek)</h3>
              <p className="text-xs text-muted-foreground">
                Responde sozinho no chat de suporte (usuários e promotores). Quando precisa de alguém da equipe, avisa no Telegram.
                Se você responder uma conversa, a IA fica quieta nela por 12 horas.
              </p>
            </div>
            <Button
              size="sm"
              variant={iaSuporte.enabled ? 'default' : 'outline'}
              disabled={salvandoIa}
              onClick={() => void salvarIaSuporte({ enabled: !iaSuporte.enabled, instructions: iaSuporte.instructions })}
            >
              {iaSuporte.enabled ? 'Ligada — clique para desligar' : 'Desligada — clique para ligar'}
            </Button>
          </div>
          {!iaSuporte.apiKeyConfigured && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
              A chave DEEPSEEK_API_KEY não está configurada no servidor. Enquanto isso, a IA não responde mesmo ligada.
            </p>
          )}
          <div className="space-y-1.5">
            <p className="text-xs font-medium">Instruções extras (opcional)</p>
            <textarea
              className="min-h-[90px] w-full rounded-lg border bg-background p-2 text-sm"
              placeholder="Ex.: Horário de atendimento humano: seg a sex, 9h às 18h."
              maxLength={4000}
              value={iaSuporte.instructions}
              onChange={(e) => setIaSuporte({ ...iaSuporte, instructions: e.target.value })}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={salvandoIa}
              onClick={() => void salvarIaSuporte({ enabled: iaSuporte.enabled, instructions: iaSuporte.instructions })}
            >
              {salvandoIa ? 'Salvando...' : 'Salvar instruções'}
            </Button>
          </div>
        </div>
      )}

      {/* Suporte — todas as conversas num lugar só: usuários e promotores usam o
          mesmo chat, então separar em duas listas só fazia o admin procurar em
          dois cantos. Quem aguarda atendente vem primeiro, depois não lidas,
          depois as mais recentes. */}
      {(() => {
        if (supportChats.length === 0) return null;
        const naoLidas = (c: (typeof supportChats)[number]) => unreadMap[c.userId] ?? c.unreadCount;
        const filtradas = supportChats.filter((c) =>
          filtroSuporte === 'todos' ? true
            : filtroSuporte === 'promotores' ? !!c.isPromoter
            : filtroSuporte === 'usuarios' ? !c.isPromoter
            : !!c.humanRequested || naoLidas(c) > 0
        );
        const ordenadas = [...filtradas].sort((a, b) =>
          Number(!!b.humanRequested) - Number(!!a.humanRequested)
          || Number(!!b.officialAmbassador && naoLidas(b) > 0) - Number(!!a.officialAmbassador && naoLidas(a) > 0)
          || Number(naoLidas(b) > 0) - Number(naoLidas(a) > 0)
          || String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || ''))
        );
        const contagem = {
          todos: supportChats.length,
          pendentes: supportChats.filter((c) => !!c.humanRequested || naoLidas(c) > 0).length,
          usuarios: supportChats.filter((c) => !c.isPromoter).length,
          promotores: supportChats.filter((c) => !!c.isPromoter).length,
        };
        return (
          <div className="glass rounded-xl p-5 space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              Suporte — Conversas ({supportChats.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {([
                ['pendentes', 'Precisam de resposta'],
                ['todos', 'Todas'],
                ['usuarios', 'Usuários'],
                ['promotores', 'Promotores'],
              ] as const).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setFiltroSuporte(valor)}
                  className={`rounded-full border px-3 py-1 text-xs ${filtroSuporte === valor ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-secondary'}`}
                >
                  {rotulo} ({contagem[valor]})
                </button>
              ))}
            </div>
            {ordenadas.length === 0 ? (
              <p className="text-sm text-muted-foreground">{filtroSuporte === 'pendentes' ? 'Nenhuma conversa esperando resposta.' : 'Nenhuma conversa neste filtro.'}</p>
            ) : (
              <div className="space-y-2 max-h-[32rem] overflow-y-auto pr-1">
                {ordenadas.map((c) => (
                  <button
                    key={c.userId}
                    onClick={() => void openChat({ userId: c.userId, fullName: c.fullName, pixKey: c.pixKey, userEmail: c.userEmail })}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border bg-secondary/20 p-3 text-left hover:bg-secondary/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {c.fullName}
                        {c.officialAmbassador ? (
                          <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-600">👑 Embaixador · prioridade</span>
                        ) : c.isPromoter && (
                          <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">Promotor</span>
                        )}
                        {c.humanRequested && (
                          <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-600">🙋 aguarda atendente</span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{c.userEmail}</p>
                      {c.lastMessage && <p className="text-xs text-muted-foreground truncate">{c.lastMessage}</p>}
                    </div>
                    {naoLidas(c) > 0 && (
                      <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                        {naoLidas(c)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      </>)}

      {modo === 'promotores' && (<>
      {pagando && (
        <PagarPromotor
          key={pagando.userId}
          promotor={pagando}
          proximo={proximoAPagar}
          onPago={registrarPagamento}
          onProximo={() => setPagando(proximoAPagar)}
          onFechar={() => setPagando(null)}
        />
      )}
      {/* Fila de pagamento — pagamento é sempre pelo saldo aprovado ACUMULADO
          (todos os períodos) e só é liberado ao atingir o mínimo de minPayoutCents,
          pra acabar com o Pix picado de comissões pequenas. */}
      <div className="glass rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            Promotores / Fila de pagamento ({promoters.length})
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Pagamento liberado a partir de <strong>{formatBRLAdmin(minPayoutCents)}</strong> de comissão aprovada acumulada (soma de todos os períodos).
          </p>
        </div>
        {promoters.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">Nenhum promotor ainda.</p>}
        {(() => {
          const liberados = promoters.filter((p) => p.approvedCents >= minPayoutCents);
          const total = liberados.reduce((soma, p) => soma + p.approvedCents, 0);
          return promoters.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">
                <strong>{liberados.length}</strong> promotor(es) para pagar agora · total <strong>{formatBRLAdmin(total)}</strong>
                <span className="block text-xs text-muted-foreground">Toque em "Pagar" para abrir o QR Code do Pix.</span>
              </p>
              <button type="button" onClick={() => setSoLiberados((v) => !v)}
                className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-secondary">
                {soLiberados ? `Ver todos os ${promoters.length} promotores` : 'Mostrar só quem está liberado'}
              </button>
            </div>
          ) : null;
        })()}
        <div className="space-y-3">
          {[...promoters]
            .filter((p) => !soLiberados || p.approvedCents >= minPayoutCents)
            // Quem já pode receber primeiro (maior saldo antes); depois o resto.
            .sort((a, b) => Number(b.approvedCents >= minPayoutCents) - Number(a.approvedCents >= minPayoutCents) || b.approvedCents - a.approvedCents)
            .map((p) => {
            const eligible = p.approvedCents >= minPayoutCents;
            const missingCents = Math.max(0, minPayoutCents - p.approvedCents);
            return (
            <div key={p.userId} className="rounded-xl border bg-secondary/20 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold truncate">{p.fullName}</p>
                  <span className={`text-xs rounded-full px-2 py-0.5 border ${p.status === 'active' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-400/30' : 'bg-red-500/10 text-red-500 border-red-400/30'}`}>
                    {p.status === 'active' ? 'Ativo' : 'Suspenso'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{p.userEmail}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  Pix: <strong className="break-all text-foreground">{p.pixKey}</strong>
                  {p.pixKey && (
                    <button type="button" onClick={() => {
                      void navigator.clipboard.writeText(String(p.pixKey)).then(
                        () => toast({ title: 'Chave Pix copiada', description: `${p.fullName}: ${formatBRLAdmin(p.approvedCents)}` }),
                        () => toast({ title: 'Não foi possível copiar', variant: 'destructive' }),
                      );
                    }} className="rounded border px-1.5 py-0.5 text-[10px] font-medium hover:bg-secondary">
                      Copiar
                    </button>
                  )}
                </p>
                {p.whatsapp && <p className="text-xs text-muted-foreground">WhatsApp: <strong>{p.whatsapp}</strong></p>}
                <p className="text-xs text-muted-foreground">
                  📧 {p.contactEmail ?? p.userEmail}
                  {p.contactEmail && p.contactEmail !== p.userEmail && <span className="ml-1 text-[10px] text-muted-foreground/70">(notif.)</span>}
                </p>
                <p className="text-xs text-muted-foreground">Ativo desde {formatDateAdmin(p.activatedAt)}</p>
              </div>
              <div className="flex gap-4 text-center">
                <div>
                  <p className="text-sm font-bold">{p.totalSubscriptions}</p>
                  <p className="text-[10px] text-muted-foreground">assinaturas</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-yellow-600">{formatBRLAdmin(p.pendingCents)}</p>
                  <p className="text-[10px] text-muted-foreground">pendente</p>
                </div>
                <div>
                  <p className={`text-sm font-bold ${eligible ? 'text-emerald-600' : 'text-blue-600'}`}>{formatBRLAdmin(p.approvedCents)}</p>
                  <p className="text-[10px] text-muted-foreground">aprovado</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-emerald-600">{formatBRLAdmin(p.paidCents)}</p>
                  <p className="text-[10px] text-muted-foreground">pago</p>
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                {eligible ? (
                  <button
                    onClick={() => setPagando(p)}
                    disabled={isBusy}
                    className="text-xs rounded-lg bg-emerald-500 text-white px-3 py-1.5 hover:bg-emerald-600 disabled:opacity-50 flex items-center gap-1 font-medium"
                  >
                    <Check className="w-3 h-3" /> Pagar {formatBRLAdmin(p.approvedCents)}
                  </button>
                ) : p.approvedCents > 0 ? (
                  <span className="text-[11px] rounded-lg border border-dashed px-2.5 py-1.5 text-muted-foreground text-center leading-tight">
                    Faltam {formatBRLAdmin(missingCents)}<br />p/ liberar
                  </span>
                ) : null}
                <button
                  onClick={() => openChat(p)}
                  className="relative text-xs rounded-lg border px-3 py-1.5 hover:bg-secondary flex items-center gap-1"
                >
                  <MessageCircle className="w-3 h-3" /> Chat
                  {supportChats.some((c) => c.userId === p.userId && c.humanRequested) && <span title="Aguarda atendente">🙋</span>}
                  {(unreadMap[p.userId] ?? 0) > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] rounded-full w-4 h-4 flex items-center justify-center font-bold">
                      {unreadMap[p.userId]}
                    </span>
                  )}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {/* Commissions by period */}
      <div className="glass rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-500" />
              Comissões por período
            </h3>
            <p className="text-xs text-muted-foreground mt-1">Pagamento é feito por promotor, na Fila de pagamento acima, ao atingir {formatBRLAdmin(minPayoutCents)} acumulados.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {['pending', 'approved', 'paid', 'cancelled', 'all'].map((s) => (
              <button
                key={s}
                onClick={() => setCommFilter(s)}
                className={`text-xs rounded-full px-3 py-1 border font-medium transition-colors ${commFilter === s ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-secondary'}`}
              >
                {{ pending: 'Pendentes', approved: 'Aprovadas', paid: 'Pagas', cancelled: 'Canceladas', all: 'Todas' }[s]}
              </button>
            ))}
          </div>
        </div>

        {byPeriod.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">Nenhuma comissão neste filtro.</p>}

        {byPeriod.map(([period, items]) => {
          const totalCents = items.reduce((s, c) => s + c.commissionAmount, 0);
          const pendingItems = items.filter((c) => c.status === 'pending');
          const approvedItems = items.filter((c) => c.status === 'approved');

          // Agrupado por promotor: Pix + total + pagar tudo dele (com recibo).
          // Calculado uma vez aqui — reaproveitado pela lista renderizada abaixo
          // e pelo botão "Copiar lista" (WhatsApp), sem duplicar a lógica.
          const byPromoter = new Map<string, CommissionRow[]>();
          for (const c of items) {
            if (!byPromoter.has(c.promoterUserId)) byPromoter.set(c.promoterUserId, []);
            byPromoter.get(c.promoterUserId)!.push(c);
          }
          const groups = Array.from(byPromoter.entries())
            .map(([uid, list]) => {
              const approved = list.filter((c) => c.status === 'approved');
              const approvedCents = approved.reduce((s, c) => s + c.commissionAmount, 0);
              const groupTotalCents = list.reduce((s, c) => s + c.commissionAmount, 0);
              const paidCount = list.filter((c) => c.status === 'paid').length;
              const pendingCount = list.filter((c) => c.status === 'pending').length;
              return { uid, name: list[0].promoterName, pix: list[0].promoterPix, list, approved, approvedCents, totalCents: groupTotalCents, paidCount, pendingCount };
            })
            .sort((a, b) => b.approvedCents - a.approvedCents || b.totalCents - a.totalCents);

          return (
            <div key={period} className="rounded-xl border bg-card">
              {/* Period header */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b bg-secondary/30 rounded-t-xl">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <Calendar className="w-4 h-4 text-primary" />
                    {period}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Vencimento: <strong>{calcDueDate(period)}</strong>
                  </span>
                  <span className="text-xs font-semibold text-emerald-600">{formatBRLAdmin(totalCents)} total</span>
                </div>
                <div className="flex gap-2">
                  {pendingItems.length > 0 && (
                    <button
                      onClick={() => handleBatchApprove(period)}
                      disabled={isBusy}
                      className="text-xs rounded-lg bg-blue-500 text-white px-3 py-1.5 hover:bg-blue-600 disabled:opacity-50 flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Aprovar todas ({pendingItems.length})
                    </button>
                  )}
                  {approvedItems.length > 0 && (
                    <button
                      onClick={() => void handleCopyApprovedList(period, groups)}
                      className="text-xs rounded-lg bg-secondary text-foreground border px-3 py-1.5 hover:bg-secondary/70 flex items-center gap-1"
                      title="Copiar nome, Pix e valor de cada promotor aprovado — pronto pra colar no WhatsApp"
                    >
                      <Copy className="w-3 h-3" /> Copiar lista (WhatsApp)
                    </button>
                  )}
                </div>
              </div>

              {/* Agrupado por promotor: Pix + total + pagar tudo dele (com recibo) */}
              <div className="divide-y">
                {groups.map((g) => (
                    <div key={g.uid}>
                      {/* Cabeçalho do promotor */}
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-secondary/20">
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{g.name}</p>
                          <p className="text-xs text-muted-foreground">Pix: {g.pix}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {g.list.length} parcela(s) · {g.approved.length} aprovada(s) · {g.paidCount} paga(s) · {g.pendingCount} pendente(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-[11px] text-muted-foreground leading-tight">Aprovado neste período</p>
                            <p className="font-bold text-emerald-600 leading-tight">{formatBRLAdmin(g.approvedCents)}</p>
                            <p className="text-[11px] text-muted-foreground leading-tight">Total período: {formatBRLAdmin(g.totalCents)}</p>
                          </div>
                        </div>
                      </div>
                      {/* Parcelas individuais do promotor */}
                      <div className="divide-y bg-background/40">
                        {g.list.map((c) => {
                          const statusMeta = COMM_STATUS_LABELS[c.status] ?? COMM_STATUS_LABELS.pending;
                          return (
                            <div key={c.id} className="flex flex-wrap items-center gap-3 px-6 py-2 text-sm">
                              <div className="text-right">
                                <p className="font-semibold text-emerald-600">{formatBRLAdmin(c.commissionAmount)}</p>
                                <p className="text-[11px] text-muted-foreground">{formatBRLAdmin(c.subscriptionAmount)} assinatura</p>
                              </div>
                              <span className={`text-xs rounded-full px-2.5 py-0.5 border font-medium ${statusMeta.color}`}>
                                {statusMeta.label}
                              </span>
                              {c.paidAt && <span className="text-xs text-muted-foreground">Pago em {formatDateAdmin(c.paidAt)}</span>}
                              <div className="ml-auto flex gap-1">
                                {c.status === 'pending' && (
                                  <>
                                    <button onClick={() => handleCommStatus(c.id, 'approved')} className="text-[11px] rounded-lg bg-blue-500/10 text-blue-600 border border-blue-400/30 px-2 py-1 hover:bg-blue-500/20">Aprovar</button>
                                    <button onClick={() => handleCommStatus(c.id, 'cancelled')} className="text-[11px] rounded-lg bg-red-500/10 text-red-500 border border-red-400/30 px-2 py-1 hover:bg-red-500/20">Cancelar</button>
                                  </>
                                )}
                                {c.status === 'approved' && (
                                  <button onClick={() => handleCommStatus(c.id, 'paid')} className="text-[11px] rounded-lg bg-emerald-500/10 text-emerald-600 border border-emerald-400/30 px-2 py-1 hover:bg-emerald-500/20">
                                    Marcar paga
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      </>)}
    </div>
  );
}
