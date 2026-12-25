import React, { useEffect, useMemo, useState } from 'react';
import { textoDistancia } from '@/utils/distancia';
import {
  MapPin,
  Sparkles,
  Check,
  ChevronDown,
  Radio,
  Crown,
  MessageCircle,
  Clock3,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getUserProfileHref } from '@/utils/userProfileNavigation';
import { CitySearch } from '@/components/CitySearch';
import { locationService, radarService } from '@/services/api';
import { hasPremiumAccess } from '@/utils/premium';
import { useProfileGate } from '@/contexts/ProfileGateContext';
import { formatProfileIdentityLine } from '@/utils/profileIdentity';
import ReferralPaywallModal from '@/components/ReferralPaywallModal';
import DisponivelHoje from '@/components/DisponivelHoje';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useActivityTracker } from '@/contexts/ActivityTrackerContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { mensagemDeFalhaDoGps, pegarPosicaoDoAparelho } from '@/utils/posicaoDoAparelho';

type RadarDelivery = {
  deliveredAt: string;
  viewedAt?: string | null;
  contactedAt?: string | null;
  viewer: {
    id: string;
    name: string;
    avatar?: string | null;
    gender?: string | null;
    city?: string | null;
    state?: string | null;
  };
};

type RadarBroadcast = {
  id: string;
  city: string;
  state: string;
  message: string;
  targetGender: string[];
  radius: number;
  durationHours: number;
  createdAt: string;
  expiresAt: string;
  isActive: boolean;
  isAnonymous?: boolean;
  showOnlyOnline?: boolean;
  deliveriesCount: number;
  viewsCount: number;
  responsesCount: number;
  deliveries: RadarDelivery[];
};

type IncomingRadar = {
  id: string;
  city: string;
  state: string;
  message: string;
  targetGender: string[];
  radius: number;
  durationHours: number;
  createdAt: string;
  expiresAt: string;
  distanceKm?: number | null;
  zoneLabel?: string | null;
  isAnonymous?: boolean;
  showOnlyOnline?: boolean;
  sender: {
    id: string;
    name: string;
    avatar?: string | null;
    gender?: string | null;
    city?: string | null;
    state?: string | null;
  };
};

type RadarHeatmap = {
  totalActive: number;
  hottestZone: string | null;
  zones: Array<{ id: string; label: string; count: number }>;
};

type RadarUsage = {
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  weeklyLimit: number;
  weeklyUsed: number;
  weeklyRemaining: number;
};

/** A sugestão combina com quem escreve: antes sorteava "Homem solteiro…" até para casal. */
const sugestaoPara = (gender?: string | null) =>
  gender?.startsWith('Casal') ? 'Casal discreto na cidade hoje, a fim de conhecer gente bacana, com respeito e química.'
    : gender === 'Mulher' ? 'Mulher solteira na cidade hoje, a fim de boa conversa e boa companhia.'
      : gender === 'Homem' ? 'Homem solteiro na cidade hoje, a fim de conhecer gente nova, com respeito e discrição.'
        : 'Na cidade por poucas horas, a fim de boa companhia, com respeito e sem pressão.';

function formatElapsed(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return 'agora';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} d`;
}

function formatRemaining(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Encerrado';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min restantes`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h restantes`;
  const days = Math.floor(hours / 24);
  return `${days} d restantes`;
}

function audienceLabel(targets: string[]) {
  const labels: Record<string, string> = {
    all: 'Todos',
    female: 'Mulheres solteiras',
    male: 'Homens solteiros',
    couple: 'Casais',
  };
  return targets.map((item) => labels[item] || item).join(', ');
}

export default function Radar() {
  useDocumentTitle('Radar');
  const { user } = useAuth();
  const { toast } = useToast();
  const { registerActivity } = useActivityTracker();
  const navigate = useNavigate();
  const radarAllowed = hasPremiumAccess(user);
  const { requireFields } = useProfileGate();

  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [message, setMessage] = useState('');
  const [targetGender, setTargetGender] = useState<string[]>(['all']);
  const [radius, setRadius] = useState([25]);
  const [duration, setDuration] = useState('1');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [showOnlyOnline, setShowOnlyOnline] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [canCreate, setCanCreate] = useState(radarAllowed);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [todosRecebidos, setTodosRecebidos] = useState(false);
  const [myBroadcasts, setMyBroadcasts] = useState<RadarBroadcast[]>([]);
  const [incoming, setIncoming] = useState<IncomingRadar[]>([]);
  const [heatmap, setHeatmap] = useState<RadarHeatmap>({ totalActive: 0, hottestZone: null, zones: [] });
  const [usage, setUsage] = useState<RadarUsage>({
    dailyLimit: 1,
    dailyUsed: 0,
    dailyRemaining: 1,
    weeklyLimit: 1,
    weeklyUsed: 0,
    weeklyRemaining: 1,
  });

  const loadRadar = async () => {
    setIsLoading(true);
    try {
      const data = await radarService.getOverview();
      setCanCreate(!!data?.canCreate);
      setMyBroadcasts(Array.isArray(data?.myBroadcasts) ? data.myBroadcasts : []);
      setIncoming(Array.isArray(data?.incoming) ? data.incoming : []);
      setHeatmap({
        totalActive: Number(data?.heatmap?.totalActive || 0),
        hottestZone: data?.heatmap?.hottestZone ? String(data.heatmap.hottestZone) : null,
        zones: Array.isArray(data?.heatmap?.zones) ? data.heatmap.zones : [],
      });
      setUsage({
        dailyLimit: Number(data?.usage?.dailyLimit || 1),
        dailyUsed: Number(data?.usage?.dailyUsed || 0),
        dailyRemaining: Number(data?.usage?.dailyRemaining ?? 1),
        weeklyLimit: Number(data?.usage?.weeklyLimit || 1),
        weeklyUsed: Number(data?.usage?.weeklyUsed || 0),
        weeklyRemaining: Number(data?.usage?.weeklyRemaining ?? 1),
      });
    } catch {
      toast({ title: 'Erro ao carregar radar', description: 'Tente novamente.', variant: 'destructive' });
      setMyBroadcasts([]);
      setIncoming([]);
      setHeatmap({ totalActive: 0, hottestZone: null, zones: [] });
      setUsage({
        dailyLimit: 1,
        dailyUsed: 0,
        dailyRemaining: 1,
        weeklyLimit: 3,
        weeklyUsed: 0,
        weeklyRemaining: 3,
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRadar();
  }, []);

  const activeBroadcasts = useMemo(() => myBroadcasts.filter((item) => item.isActive), [myBroadcasts]);
  const inactiveBroadcasts = useMemo(() => myBroadcasts.filter((item) => !item.isActive), [myBroadcasts]);
  const limitReached = usage.dailyRemaining <= 0 || usage.weeklyRemaining <= 0;

  const handleGenderToggle = (gender: string) => {
    if (gender === 'all') {
      setTargetGender(['all']);
      return;
    }
    setTargetGender((prev) => {
      const filtered = prev.filter((item) => item !== 'all');
      if (filtered.includes(gender)) {
        const next = filtered.filter((item) => item !== gender);
        return next.length > 0 ? next : ['all'];
      }
      return [...filtered, gender];
    });
  };

  const handleSendBroadcast = async () => {
    if (!radarAllowed || !canCreate) {
      setPaywallOpen(true);
      return;
    }
    const ok = await requireFields(['photo', 'birthDate', 'city']);
    if (!ok) return;
    if (limitReached) {
      toast({
        title: 'Limite do radar atingido',
        description:
          usage.dailyRemaining <= 0
            ? 'Você já usou seu radar hoje. Amanhã o envio volta a liberar.'
            : 'Você atingiu o limite de 1 radar por semana.',
        variant: 'destructive',
      });
      return;
    }
    if (!city || !state || !message.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Escolha cidade, estado e escreva a mensagem do radar.',
        variant: 'destructive',
      });
      return;
    }
    setIsSending(true);
    try {
      await radarService.createBroadcast({
        city,
        state,
        message: message.trim(),
        targetGender,
        radius: radius[0],
        durationHours: Number(duration),
        isAnonymous,
        showOnlyOnline,
      });
      registerActivity('radar');
      toast({
        title: 'Radar ativado',
        description: `Seu aviso já foi publicado para ${city}, ${state}.`,
      });
      setMessage('');
      setCity('');
      setState('');
      setCityInput('');
      setTargetGender(['all']);
      setRadius([25]);
      setDuration('1');
      setIsAnonymous(false);
      setShowOnlyOnline(false);
      await loadRadar();
    } catch (error: any) {
      const apiError = String(error?.response?.data?.error || '');
      const premiumRequired = apiError === 'premium_required';
      const dailyLimitError = apiError === 'radar_daily_limit';
      const weeklyLimitError = apiError === 'radar_weekly_limit';
      toast({
        title:
          premiumRequired
            ? 'O radar faz parte do Premium'
            : dailyLimitError
              ? 'Você já usou o radar hoje'
              : weeklyLimitError
                ? 'Você atingiu o limite semanal do radar'
                : 'Não foi possível ativar o radar',
        description: premiumRequired
          ? 'Escolha um plano para usar o radar.'
          : dailyLimitError
            ? 'O radar libera de novo amanhã.'
            : weeklyLimitError
              ? 'O limite atual é de 1 radar por semana.'
              : 'Tente novamente.',
        variant: 'destructive',
      });
      if (premiumRequired) setPaywallOpen(true);
      if (dailyLimitError || weeklyLimitError) await loadRadar();
    } finally {
      setIsSending(false);
    }
  };

  const handleUseDeviceLocation = async () => {
    setIsLocating(true);
    try {
      const position = await pegarPosicaoDoAparelho();

      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      await locationService.updateLocation(lat, lon);
      const nearest = await locationService.getNearestCity(lat, lon);

      const nextCity = String(nearest?.name || '').trim();
      const nextState = String(nearest?.state || '').trim().toUpperCase();
      if (nextCity && nextState) {
        setCity(nextCity);
        setState(nextState);
        setCityInput(`${nextCity}, ${nextState}`);
      }

      toast({
        title: 'Localização atualizada',
        description: nextCity && nextState
          ? `Radar configurado para ${nextCity}, ${nextState}.`
          : 'Sua localização foi atualizada com sucesso.',
      });
    } catch (erro) {
      toast({ ...mensagemDeFalhaDoGps(erro), variant: 'destructive' });
    } finally {
      setIsLocating(false);
    }
  };

  const handleDeactivateBroadcast = async (id: string) => {
    try {
      await radarService.deactivateBroadcast(id);
      toast({ title: 'Radar desativado', description: 'Ele não será mais entregue para novas pessoas.' });
      await loadRadar();
    } catch {
      toast({ title: 'Erro ao desativar radar', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const handleContactRadar = async (radarId: string) => {
    try {
      const data = await radarService.contactFromRadar(radarId);
      navigate('/chat', { state: { conversationId: data?.conversationId } });
    } catch {
      toast({ title: 'Não foi possível abrir a conversa', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  return (
    <div className="container max-w-6xl min-w-0 space-y-4 overflow-x-hidden px-3 py-4 pb-24 sm:px-8 sm:space-y-6 sm:py-6 md:pb-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Radio className="h-6 w-6 text-primary" /> Radar</h1>
        <p className="text-sm text-muted-foreground">Avise que você está na cidade. Quem combina com você recebe.</p>
      </div>

      {/* Quem avisou que está por perto vem primeiro: é com quem dá para falar agora. */}
      {incoming.length > 0 && (
        <Card className="glass overflow-hidden border-primary/30">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-lg">🔥 Perto de você agora</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4 pt-0">
            {incoming.slice(0, todosRecebidos ? undefined : 1).map((item) => (
                  <div key={item.id} className="rounded-xl border border-border/50 bg-secondary/40 p-3.5 sm:p-4">
                    <div className="mb-3 flex items-start gap-3">
                      <div className="h-12 w-12 overflow-hidden rounded-full bg-secondary">
                        {item.sender.avatar ? (
                          <img src={resolveServerUrl(item.sender.avatar)} alt={item.sender.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-semibold">
                            {item.sender.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="text-left font-medium hover:underline"
                          onClick={() => navigate(getUserProfileHref(item.sender.id, user?.id, '/radar'))}
                        >
                          {item.sender.name}
                        </button>
                        <div className="text-xs text-muted-foreground">{formatProfileIdentityLine(item.sender) || `${item.city}, ${item.state}`}</div>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" /> há {formatElapsed(item.createdAt)}</span>
                          <span>{formatRemaining(item.expiresAt)}</span>
                          {typeof item.distanceKm === 'number' ? <span>{textoDistancia(item.distanceKm, { cidade: item.city, deVoce: true })}</span> : null}
                        </div>
                      </div>
                    </div>
                    <p className="mb-3 text-sm leading-6">{item.message}</p>
                    <Button className="h-11 w-full gap-2 rounded-xl bg-gradient-primary hover:opacity-90" onClick={() => void handleContactRadar(item.id)}>
                      <MessageCircle className="h-4 w-4" />
                      Conversar
                    </Button>
                  </div>
                ))}
            {!todosRecebidos && incoming.length > 1 && (
              <Button variant="ghost" className="h-11 w-full" onClick={() => setTodosRecebidos(true)}>Ver mais {incoming.length - 1}</Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card className="glass overflow-hidden">
          <CardContent className="space-y-4 p-4 sm:p-6">
            {!canCreate && (
              <div className="flex flex-col gap-3 rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <span>O radar faz parte do Premium. Escolha um plano para usar.</span>
                <Button type="button" size="sm" className="h-10 w-full gap-2 bg-gradient-primary hover:opacity-90 sm:w-auto" onClick={() => setPaywallOpen(true)}>
                  <Crown className="h-4 w-4" />
                  Ver planos
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <Label>Em qual cidade?</Label>
              <CitySearch
                value={cityInput}
                onChange={(value) => {
                  setCityInput(value);
                  if (value.includes(',')) {
                    const [nextCity, nextState] = value.split(',').map((item) => item.trim());
                    setCity(nextCity || '');
                    setState((nextState || '').slice(0, 2).toUpperCase());
                  } else {
                    setCity(value);
                    setState('');
                  }
                }}
                onSelect={(nextCity, nextState) => {
                  setCity(nextCity);
                  setState(nextState);
                  setCityInput(`${nextCity}, ${nextState}`);
                }}
              />
              {/* Digitar sem escolher da lista deixa "state" vazio e o botão de
                  publicar travado sem explicação — este aviso fecha essa lacuna. */}
              {cityInput.trim().length > 0 && !state && (
                <p className="text-xs text-amber-500">
                  Selecione uma cidade da lista de sugestões para continuar.
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleUseDeviceLocation()}
                disabled={isLocating}
                className="h-11 w-full justify-center gap-2 rounded-xl text-sm sm:h-9 sm:rounded-md"
              >
                <MapPin className="h-4 w-4" />
                {isLocating ? 'Procurando você...' : 'Usar onde estou agora'}
              </Button>
            </div>

            <div className="space-y-2">
              <Label>Sua mensagem</Label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ex.: Casal na cidade hoje, a fim de conhecer gente nova."
                className="min-h-[88px] rounded-xl text-base leading-6 sm:text-sm"
                maxLength={200}
              />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{message.length}/200</span>
                <button type="button" className="min-h-[40px] text-sm font-semibold text-brand-pink hover:underline" onClick={() => setMessage(sugestaoPara(user?.gender))}>
                  <Sparkles className="mr-1 inline h-3 w-3" />
                  Usar sugestão
                </button>
              </div>
            </div>

            <details className="group rounded-xl border border-border/60 px-3">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><b>Opções</b> <span className="text-muted-foreground">{audienceLabel(targetGender)} · {radius[0]} km · {duration} h{isAnonymous ? ' · anônimo' : ''}</span></span>
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-4 pb-3 pt-1">
            <div className="space-y-2">
              <Label>Quem recebe</Label>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: 'all', label: 'Todos' },
                  { value: 'female', label: 'Mulheres solteiras' },
                  { value: 'male', label: 'Homens solteiros' },
                  { value: 'couple', label: 'Casais' },
                ].map((option) => (
                  <Badge key={option.value} variant={targetGender.includes(option.value) ? 'default' : 'outline'} className="min-h-9 cursor-pointer px-3 py-2 text-sm" onClick={() => handleGenderToggle(option.value)}>
                    {targetGender.includes(option.value) && <Check className="mr-1 h-3 w-3" />}
                    {option.label}
                  </Badge>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between">
                <Label>Distância</Label>
                <span className="text-sm text-muted-foreground">{radius[0]} km</span>
              </div>
              <div className="px-1 py-3">
                <Slider value={radius} onValueChange={setRadius} max={100} min={5} step={5} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Por quanto tempo</Label>
              <Select value={duration} onValueChange={setDuration}>
                <SelectTrigger className="h-12 rounded-xl text-base sm:h-10 sm:rounded-md sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 hora</SelectItem>
                  <SelectItem value="3">3 horas</SelectItem>
                  <SelectItem value="6">6 horas</SelectItem>
                  <SelectItem value="12">12 horas</SelectItem>
                  <SelectItem value="24">24 horas</SelectItem>
                  <SelectItem value="48">48 horas</SelectItem>
                  <SelectItem value="72">72 horas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-4 rounded-xl border bg-secondary/20 p-3">
                <div className="min-w-0 space-y-0.5">
                  <Label className="text-sm">Modo anônimo</Label>
                  <p className="text-xs text-muted-foreground">Seu nome aparece como perfil discreto.</p>
                </div>
                <Switch checked={isAnonymous} onCheckedChange={setIsAnonymous} />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border bg-secondary/20 p-3">
                <div className="min-w-0 space-y-0.5">
                  <Label className="text-sm">Só quem está online</Label>
                </div>
                <Switch checked={showOnlyOnline} onCheckedChange={setShowOnlyOnline} />
              </div>
            </div>

              </div>
            </details>

            <Button className="h-12 w-full rounded-xl bg-gradient-primary text-base font-semibold hover:opacity-90" size="lg" onClick={handleSendBroadcast} disabled={isSending || !city || !state || !message.trim() || limitReached}>
              {isSending ? (
                <>
                  <Radio className="h-4 w-4 animate-pulse" />
                  Ativando radar...
                </>
              ) : (
                <>
                  <Radio className="h-4 w-4" />
                  {limitReached ? 'Você já usou o radar' : 'Avisar agora'}
                </>
              )}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {usage.weeklyRemaining <= 0
                ? `Limite de ${usage.weeklyLimit} por semana usado.`
                : usage.dailyRemaining <= 0
                  ? 'Você já usou o radar hoje. Amanhã libera de novo.'
                  : `${usage.weeklyLimit} por semana · ${usage.weeklyRemaining} ${usage.weeklyRemaining === 1 ? 'disponível' : 'disponíveis'}`}
            </p>
          </CardContent>
        </Card>

        <div className="space-y-4 sm:space-y-6">
          <DisponivelHoje />

          {myBroadcasts.length > 0 && (
          <Card className="glass overflow-hidden">
            <CardHeader className="p-4 pb-3">
              <CardTitle className="text-lg">Seus radares</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0">
                  {activeBroadcasts.map((broadcast) => (
                    <div key={broadcast.id} className="rounded-xl border border-border/50 bg-secondary/50 p-3.5 sm:p-4">
                      <div className="mb-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="font-medium">{broadcast.city}, {broadcast.state}</p>
                          <p className="text-xs text-muted-foreground">
                            Ativo há {formatElapsed(broadcast.createdAt)} · {formatRemaining(broadcast.expiresAt)}
                          </p>
                        </div>
                        <Button variant="ghost" size="sm" className="h-9 w-full sm:w-auto" onClick={() => void handleDeactivateBroadcast(broadcast.id)}>
                          Desativar
                        </Button>
                      </div>
                      <p className="mb-3 text-sm">{broadcast.message}</p>
                      <div className="mb-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <Badge variant="secondary">{audienceLabel(broadcast.targetGender)}</Badge>
                        <Badge variant="secondary">{broadcast.radius} km</Badge>
                        <Badge variant="secondary">{broadcast.durationHours} h</Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center text-sm">
                        <div className="rounded-lg bg-background/60 px-1 py-2">
                          <div className="font-semibold">{broadcast.deliveriesCount}</div>
                          <div className="text-xs text-muted-foreground">receberam</div>
                        </div>
                        <div className="rounded-lg bg-background/60 px-1 py-2">
                          <div className="font-semibold">{broadcast.viewsCount}</div>
                          <div className="text-xs text-muted-foreground">viram</div>
                        </div>
                        <div className="rounded-lg bg-background/60 px-1 py-2">
                          <div className="font-semibold">{broadcast.responsesCount}</div>
                          <div className="text-xs text-muted-foreground">conversaram</div>
                        </div>
                      </div>
                      {broadcast.deliveries.length > 0 ? (
                        <div className="mt-4 space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Quem recebeu</p>
                          {broadcast.deliveries.slice(0, 6).map((delivery) => (
                            <div key={`${broadcast.id}-${delivery.viewer.id}-${delivery.deliveredAt}`} className="flex min-w-0 flex-col gap-3 rounded-lg border bg-background/50 p-3 min-[420px]:flex-row min-[420px]:items-center">
                              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-secondary">
                                {delivery.viewer.avatar ? (
                                  <img src={resolveServerUrl(delivery.viewer.avatar)} alt={delivery.viewer.name} className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-sm font-semibold">
                                    {delivery.viewer.name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  className="truncate text-left text-sm font-medium hover:underline"
                                  onClick={() => navigate(getUserProfileHref(delivery.viewer.id, user?.id, '/radar'))}
                                >
                                  {delivery.viewer.name}
                                </button>
                                <div className="text-xs text-muted-foreground">{formatProfileIdentityLine(delivery.viewer) || 'Perfil da rede'}</div>
                              </div>
                              <div className="flex shrink-0 flex-wrap gap-1">
                                <Badge variant="outline">Recebido</Badge>
                                {delivery.viewedAt ? <Badge variant="outline">Visualizou</Badge> : null}
                                {delivery.contactedAt ? <Badge className="bg-primary/15 text-brand-pink">Conversou</Badge> : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}

                  {inactiveBroadcasts.length > 0 ? (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Encerrados</p>
                      {inactiveBroadcasts.slice(0, 3).map((broadcast) => (
                        <div key={broadcast.id} className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                          {broadcast.city}, {broadcast.state} · {broadcast.viewsCount} viram · {broadcast.responsesCount} conversaram
                        </div>
                      ))}
                    </div>
                  ) : null}
            </CardContent>
          </Card>
          )}

          {!isLoading && heatmap.totalActive > 0 && (
            <Card className="glass overflow-hidden border-primary/20">
              <CardHeader className="p-4 pb-3">
                <CardTitle className="text-lg">📍 {heatmap.totalActive} {heatmap.totalActive === 1 ? 'radar ativo' : 'radares ativos'} na sua região</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 p-4 pt-0">
                {heatmap.zones.filter((zone) => zone.count > 0).map((zone) => (
                  <span key={zone.id} className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm">{zone.label} <b>{zone.count}</b></span>
                ))}
              </CardContent>
            </Card>
          )}

          <details className="group rounded-2xl border border-border/60 px-4 text-sm">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between font-semibold">Como funciona <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
            <ul className="space-y-2 pb-4 text-muted-foreground">
              <li>Quem combina com você perto da cidade recebe o aviso e pode chamar no chat.</li>
              <li>Você vê quem recebeu, quem viu e quem conversou.</li>
              <li>No modo anônimo, seu nome não aparece no aviso.</li>
            </ul>
          </details>
        </div>
      </div>

      <ReferralPaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} />
    </div>
  );
}
