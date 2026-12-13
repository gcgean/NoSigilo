import { useEffect, useRef, useState } from 'react';
import { 
  Calendar, 
  MapPin, 
  Users, 
  Plus, 
  Clock, 
  Image as ImageIcon, 
  Sparkles,
  Send,
  MessageCircle,
  Bell,
  Check,
  ChevronRight,
  Eye,
  Lock,
  Globe,
  Camera,
  X,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { hasPremiumAccess } from '@/utils/premium';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { dataDoEvento } from '@/utils/dataDoEvento';
import ReferralPaywallModal from '@/components/ReferralPaywallModal';
import { eventsService, eventoPublicoService, profileService, usosTokensService } from '@/services/api';
import SemTokensDialog from '@/components/SemTokensDialog';
import EditarEventoDialog, { type EventoEditavel } from '@/components/EditarEventoDialog';
import { CitySearch } from '@/components/CitySearch';
import BackToTop from '@/components/BackToTop';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const EVENT_TYPES = [
  { value: 'party', label: 'Festa', icon: '🎉' },
  { value: 'meetup', label: 'Encontro', icon: '👋' },
  { value: 'travel', label: 'Viagem', icon: '✈️' },
  { value: 'dinner', label: 'Jantar', icon: '🍷' },
  { value: 'club', label: 'Balada', icon: '🪩' },
  { value: 'beach', label: 'Praia', icon: '🏖️' },
  { value: 'private', label: 'Privado', icon: '🔒' },
];

interface Event {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  location: string;
  eventType: string;
  image: string;
  attendees: number;
  maxAttendees: number;
  isGoing: boolean;
  isPremium?: boolean;
  isPrivate?: boolean;
  notificationsSent?: number;
  createdBy?: string;
  groupId?: string | null;
  /** A data já passou (horário de Brasília): fica na aba Encerrados. */
  encerrado?: boolean;
  /** Grupos de perfil aceitos (vazio = todos). */
  perfisPermitidos?: string[];
  /** Atingiu o limite de participantes. */
  lotado?: boolean;
  /** Destacado com tokens: aparece no topo da lista. */
  emDestaque?: boolean;
  souCriador?: boolean;
}

// Quem pode participar (o servidor esconde o evento de quem não está na lista).
const GRUPOS_DE_PERFIL = [
  { value: 'casal', label: 'Casais', icon: '👫' },
  { value: 'mulher', label: 'Mulheres', icon: '👩' },
  { value: 'homem', label: 'Homens', icon: '👨' },
  { value: 'trans', label: 'Trans e travestis', icon: '🏳️‍⚧️' },
  { value: 'cd', label: 'Crossdressers', icon: '💄' },
];
const nomesDosPerfis = (lista?: string[]) =>
  (lista ?? []).map((v) => GRUPOS_DE_PERFIL.find((g) => g.value === v)?.label).filter(Boolean).join(', ');

const DEFAULT_EVENT_IMAGE = 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=600';
const normalizeEvent = (raw: any): Event => {
  return {
    id: String(raw?.id || ''),
    title: String(raw?.title || ''),
    description: String(raw?.description || ''),
    date: String(raw?.date || ''),
    time: String(raw?.time || ''),
    location: String(raw?.location || ''),
    eventType: String(raw?.eventType || ''),
    image: String(raw?.image || DEFAULT_EVENT_IMAGE),
    attendees: Number(raw?.attendees ?? 1),
    maxAttendees: Number(raw?.maxAttendees ?? 50),
    isGoing: !!raw?.isGoing,
    isPremium: !!raw?.isPremium,
    isPrivate: !!raw?.isPrivate,
    notificationsSent: raw?.notificationsSent ? Number(raw.notificationsSent) : undefined,
    createdBy: raw?.createdBy ? String(raw.createdBy) : undefined,
    perfisPermitidos: Array.isArray(raw?.perfisPermitidos) ? raw.perfisPermitidos.map(String) : [],
    lotado: !!raw?.lotado,
    groupId: raw?.groupId ? String(raw.groupId) : null,
    encerrado: !!raw?.encerrado,
    emDestaque: !!raw?.emDestaque,
    souCriador: !!raw?.souCriador,
  };
};

const mockEvents: Event[] = [
  {
    id: '1',
    title: 'Encontro em São Paulo',
    description: 'Um evento especial para conhecer pessoas da comunidade.',
    date: '2025-02-15',
    time: '20:00',
    location: 'São Paulo, SP',
    eventType: 'meetup',
    image: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=600',
    attendees: 45,
    maxAttendees: 100,
    isGoing: false,
  },
  {
    id: '2',
    title: 'Festa de Carnaval',
    description: 'A maior festa do ano está chegando! Venha celebrar conosco.',
    date: '2025-03-01',
    time: '22:00',
    location: 'Rio de Janeiro, RJ',
    eventType: 'party',
    image: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600',
    attendees: 120,
    maxAttendees: 200,
    isGoing: true,
  },
  {
    id: '3',
    title: 'Happy Hour Premium',
    description: 'Evento exclusivo para membros premium. Drinks e networking.',
    date: '2025-02-20',
    time: '19:00',
    location: 'Belo Horizonte, MG',
    eventType: 'dinner',
    image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600',
    attendees: 28,
    maxAttendees: 50,
    isGoing: false,
    isPremium: true,
  },
];

export default function Events() {
  useDocumentTitle('Eventos');
  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const premiumAccess = hasPremiumAccess(user);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  // Veio de um evento do feed (?evento=id): rola até ele e destaca.
  const [searchParams, setSearchParams] = useSearchParams();
  const eventoAlvo = searchParams.get('evento');
  const [eventoDestacado, setEventoDestacado] = useState<string | null>(null);
  const [aba, setAba] = useState<'proximos' | 'encerrados'>('proximos');
  useEffect(() => {
    if (!eventoAlvo || events.length === 0) return;
    const alvo = events.find((e) => e.id === eventoAlvo);
    if (alvo?.encerrado && aba !== 'encerrados') { setAba('encerrados'); return; }
    const el = document.getElementById(`evento-${eventoAlvo}`);
    if (el) {
      window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
      setEventoDestacado(eventoAlvo);
      window.setTimeout(() => setEventoDestacado(null), 3500);
    } else {
      toast({ title: 'Esse evento não está mais disponível', description: 'Veja os outros eventos abaixo.' });
    }
    const resto = new URLSearchParams(searchParams);
    resto.delete('evento');
    setSearchParams(resto, { replace: true });
  }, [eventoAlvo, events.length, aba]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [step, setStep] = useState(1);
  const [citySearchInput, setCitySearchInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);

  useEffect(() => {
    let cancelled = false;
    eventsService
      .getEvents()
      .then((data) => {
        if (cancelled) return;
        setEvents(Array.isArray(data) ? data.map(normalizeEvent) : []);
      })
      .catch(() => {
        if (cancelled) return;
        setEvents(mockEvents);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  
  // Form state
  const [newEvent, setNewEvent] = useState({
    title: '',
    description: '',
    date: '',
    time: '',
    location: '',
    eventType: '',
    maxAttendees: 50 as number | '',
    isPrivate: false,
    image: '',
    perfisPermitidos: [] as string[],
  });
  
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingImage(true);
      const result = await profileService.uploadMedia(file, { isPrivate: false });
      if (result?.url) {
        setNewEvent(prev => ({ ...prev, image: result.url }));
      }
    } catch (error) {
      toast({ 
        title: 'Erro ao enviar imagem', 
        description: 'Não foi possível carregar a foto. Tente novamente.',
        variant: 'destructive'
      });
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };
  
  // Notification settings
  const [notificationSettings, setNotificationSettings] = useState({
    enabled: true,
    targetCities: [] as string[],
    targetGender: ['all'] as string[],
    radius: [50],
    ageRange: [18, 50],
    onlyVerified: false,
    onlyPremium: false,
    customMessage: '',
  });

  // 🔗 Divulgar fora do app: link público do evento (com convite se for promotor).
  const [divulgandoEvento, setDivulgandoEvento] = useState<string | null>(null);
  const divulgarEvento = async (event: { id: string; title?: string }) => {
    setDivulgandoEvento(event.id);
    try {
      const r = await eventoPublicoService.link(event.id);
      const texto = `${event.title || 'Evento'}: confirme sua presença no NoSigilo 🔥`;
      let compartilhou = false;
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try { await navigator.share({ title: event.title || 'Evento', text: texto, url: r.url }); compartilhou = true; } catch { /* cancelou */ }
      }
      if (!compartilhou) {
        try { await navigator.clipboard.writeText(r.url); } catch { /* sem clipboard */ }
        toast({ title: 'Link copiado!', description: r.url });
      }
      if (!r.promotor && r.podeSerPromotor) {
        toast({
          title: 'Ganhe com a divulgação 💰',
          description: 'Ative o programa de promotores (menu Ganhe dinheiro): cada pessoa que se cadastrar pelo seu evento e assinar gera comissão para você.',
        });
      }
    } catch {
      toast({ title: 'Não foi possível gerar o link', description: 'Tente de novo.', variant: 'destructive' });
    } finally {
      setDivulgandoEvento(null);
    }
  };

  // 🎉 Destacar evento: 30 tokens, fica no topo da lista até a data do evento.
  const [destacandoEvento, setDestacandoEvento] = useState<string | null>(null);
  const [semTokensEvento, setSemTokensEvento] = useState(false);
  const [editandoEvento, setEditandoEvento] = useState<EventoEditavel | null>(null);
  const destacarEvento = async (eventId: string) => {
    setDestacandoEvento(eventId);
    try {
      await usosTokensService.destacarEvento(eventId);
      setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, emDestaque: true } : e)));
      toast({ title: '🎉 Evento em destaque!', description: 'Ele aparece no topo da lista de eventos até a data dele.' });
    } catch (e: any) {
      if (e?.response?.status === 402) setSemTokensEvento(true);
      else toast({ title: 'Não foi possível destacar', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setDestacandoEvento(null);
    }
  };

  const handleToggleAttendance = async (eventId: string) => {
    if (!premiumAccess) { setPaywallOpen(true); return; }
    const target = events.find((e) => e.id === eventId);
    if (!target) return;
    try {
      if (target.isGoing) {
        const { attendeesCount } = await eventsService.leaveEvent(eventId);
        setEvents((prev) => prev.map((e) => e.id === eventId ? { ...e, isGoing: false, attendees: attendeesCount ?? Math.max(0, e.attendees - 1) } : e));
      } else {
        const { groupId, attendeesCount } = await eventsService.attendEvent(eventId);
        setEvents((prev) => prev.map((e) => e.id === eventId ? { ...e, isGoing: true, attendees: attendeesCount ?? e.attendees + 1, groupId } : e));
        toast({ title: 'Presença confirmada!', description: 'Você entrou no chat do grupo desse evento.' });
      }
    } catch (err: any) {
      const codigo = err?.response?.data?.error;
      if (err?.response?.status === 403 && codigo === 'premium_required') { setPaywallOpen(true); return; }
      toast({
        title: target.isGoing ? 'Não foi possível desconfirmar' : 'Não foi possível confirmar presença',
        description: codigo === 'evento_lotado' || codigo === 'perfil_nao_permitido'
          ? String(err.response.data.message)
          : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const handleNextStep = () => {
    if (step === 1 && (!newEvent.title || !newEvent.date || !newEvent.location)) {
      toast({
        title: 'Preencha os campos obrigatórios',
        description: 'Título, data e local são obrigatórios',
        variant: 'destructive',
      });
      return;
    }
    setStep(step + 1);
  };

  const handlePrevStep = () => {
    setStep(step - 1);
  };

  const handleCreateEvent = async () => {
    if (isCreatingEvent) return;
    setIsCreatingEvent(true);
    try {
      const payload = {
        title: newEvent.title,
        description: newEvent.description,
        date: newEvent.date,
        time: newEvent.time,
        location: newEvent.location,
        eventType: newEvent.eventType,
        maxAttendees: Number(newEvent.maxAttendees) || 50,
        perfisPermitidos: newEvent.perfisPermitidos,
        isPrivate: newEvent.isPrivate,
        image: newEvent.image || undefined,
        notificationSettings: {
          enabled: notificationSettings.enabled,
          targetCities: notificationSettings.targetCities,
          targetGender: notificationSettings.targetGender,
          radius: notificationSettings.radius?.[0] ?? 50,
          ageRange: notificationSettings.ageRange as [number, number],
          onlyVerified: notificationSettings.onlyVerified,
          onlyPremium: notificationSettings.onlyPremium,
          customMessage: notificationSettings.customMessage,
        },
      };
      const created = await eventsService.createEvent(payload);
      if (created?.event) {
        setEvents((prev) => [normalizeEvent(created.event), ...prev]);
      } else {
        const list = await eventsService.getEvents();
        setEvents(Array.isArray(list) ? list.map(normalizeEvent) : []);
      }
    
      toast({
        title: 'Evento criado',
        description: 'Seu evento foi criado com sucesso.',
      });
    } catch (e: any) {
      const codigoErro = String(e?.response?.data?.error || '');
      const premiumRequired = codigoErro === 'premium_required';
      // Regra dos eventos (data, local, sem venda de conteúdo): mostra o motivo.
      const regra = codigoErro.startsWith('evento_') ? String(e?.response?.data?.message || '') : '';
      toast({
        title: premiumRequired ? 'Criar eventos é Premium' : regra ? 'Não deu para criar o evento' : 'Erro ao criar evento',
        description: premiumRequired ? 'Assine um plano para criar eventos após o teste grátis.' : regra || 'Tente novamente.',
        variant: 'destructive',
      });
      if (premiumRequired) setPaywallOpen(true);
      return;
    } finally {
      setIsCreatingEvent(false);
    }

    // Reset form
    setShowCreateDialog(false);
    setStep(1);
    setNewEvent({
      title: '',
      description: '',
      date: '',
      time: '',
      location: '',
      eventType: '',
      maxAttendees: 50,
      isPrivate: false,
      image: '',
      perfisPermitidos: [],
    });
    setNotificationSettings({
      enabled: true,
      targetCities: [],
      targetGender: ['all'],
      radius: [50],
      ageRange: [18, 50],
      onlyVerified: false,
      onlyPremium: false,
      customMessage: '',
    });
  };

  const handleGenderToggle = (gender: string) => {
    if (gender === 'all') {
      setNotificationSettings(prev => ({ ...prev, targetGender: ['all'] }));
    } else {
      setNotificationSettings(prev => {
        const newGenders = prev.targetGender.filter(g => g !== 'all');
        if (newGenders.includes(gender)) {
          const filtered = newGenders.filter(g => g !== gender);
          return { ...prev, targetGender: filtered.length === 0 ? ['all'] : filtered };
        }
        return { ...prev, targetGender: [...newGenders, gender] };
      });
    }
  };

  const handleCityToggle = (cityState: string) => {
    setNotificationSettings(prev => {
      if (prev.targetCities.includes(cityState)) {
        return { ...prev, targetCities: prev.targetCities.filter(c => c !== cityState) };
      }
      return { ...prev, targetCities: [...prev.targetCities, cityState] };
    });
  };

  const proximos = events
    .filter((e) => !e.encerrado)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const encerrados = events
    .filter((e) => e.encerrado)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const listaDaAba = aba === 'proximos' ? proximos : encerrados;

  const formatDate = (dateStr: string) => {
    const date = dataDoEvento(dateStr);
    return date.toLocaleDateString('pt-BR', { 
      weekday: 'short', 
      day: 'numeric', 
      month: 'short' 
    });
  };

  const getEventTypeIcon = (type: string) => {
    return EVENT_TYPES.find(t => t.value === type)?.icon || '📅';
  };

  return (
    <div className="max-w-4xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Eventos</h1>
          <p className="text-muted-foreground">Encontros e festas da comunidade</p>
        </div>

        <Dialog
          open={showCreateDialog}
          onOpenChange={(open) => {
            if (open && !premiumAccess) {
              setPaywallOpen(true);
              return;
            }
            setShowCreateDialog(open);
            if (!open) setStep(1);
          }}
        >
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto bg-gradient-primary hover:opacity-90 gap-2">
              <Plus className="w-4 h-4" />
              Criar Evento
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <DialogHeader>
              <DialogTitle>
                {step === 1 && 'Criar Novo Evento'}
                {step === 2 && 'Configurar Notificações'}
                {step === 3 && 'Revisar e Publicar'}
              </DialogTitle>
            </DialogHeader>

            {/* Progress indicator */}
            <div className="flex items-center gap-2 mb-4">
              {[1, 2, 3].map((s) => (
                <div 
                  key={s}
                  className={`flex-1 h-1 rounded-full transition-colors ${
                    s <= step ? 'bg-primary' : 'bg-secondary'
                  }`}
                />
              ))}
            </div>

            {/* Step 1: Event Details */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Tipo de Evento</Label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {EVENT_TYPES.map((type) => (
                      <button
                        key={type.value}
                        type="button"
                        onClick={() => setNewEvent({ ...newEvent, eventType: type.value })}
                        className={`p-3 rounded-lg border text-center transition-all ${
                          newEvent.eventType === type.value
                            ? 'border-primary bg-primary/10'
                            : 'border-border hover:border-primary/50'
                        }`}
                      >
                        <span className="text-2xl">{type.icon}</span>
                        <p className="text-xs mt-1">{type.label}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Título *</Label>
                  <Input
                    value={newEvent.title}
                    onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
                    placeholder="Ex.: Festa dos casais no sábado"
                    className="h-12 text-base sm:h-10 sm:text-sm"
                    enterKeyHint="next"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea
                    value={newEvent.description}
                    onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                    placeholder="Descreva o evento e o que as pessoas podem esperar..."
                    rows={3}
                    className="text-base sm:text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-2">
                    <Label>Data *</Label>
                    <Input
                      type="date"
                      value={newEvent.date}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setNewEvent({ ...newEvent, date: e.target.value })}
                      className="h-12 text-base sm:h-10 sm:text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Horário</Label>
                    <Input
                      type="time"
                      value={newEvent.time}
                      onChange={(e) => setNewEvent({ ...newEvent, time: e.target.value })}
                      className="h-12 text-base sm:h-10 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Local *</Label>
                  <CitySearch 
                    value={newEvent.location} 
                    onChange={(val) => setNewEvent({ ...newEvent, location: val })}
                    onSelect={(city, state) => setNewEvent({ ...newEvent, location: state ? `${city}, ${state}` : city })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Quem pode participar?</Label>
                  <p className="text-xs text-muted-foreground">
                    Só esses perfis veem o evento e conseguem confirmar presença. Sem nada marcado, fica aberto para todos.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setNewEvent({ ...newEvent, perfisPermitidos: [] })}
                      className={`min-h-[44px] rounded-full border px-4 text-sm transition-all ${
                        newEvent.perfisPermitidos.length === 0 ? 'border-primary bg-primary/15 font-medium text-foreground' : 'border-border text-muted-foreground'
                      }`}
                    >
                      🌍 Todos
                    </button>
                    {GRUPOS_DE_PERFIL.map((g) => {
                      const marcado = newEvent.perfisPermitidos.includes(g.value);
                      return (
                        <button
                          key={g.value}
                          type="button"
                          aria-pressed={marcado}
                          onClick={() => setNewEvent({
                            ...newEvent,
                            perfisPermitidos: marcado
                              ? newEvent.perfisPermitidos.filter((v) => v !== g.value)
                              : [...newEvent.perfisPermitidos, g.value],
                          })}
                          className={`min-h-[44px] rounded-full border px-4 text-sm transition-all ${
                            marcado ? 'border-primary bg-primary/15 font-medium text-foreground' : 'border-border text-muted-foreground'
                          }`}
                        >
                          {marcado ? '✓ ' : ''}{g.icon} {g.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Limite de participantes</Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-12 shrink-0 text-xl"
                      aria-label="Diminuir"
                      onClick={() => setNewEvent({ ...newEvent, maxAttendees: Math.max(2, (Number(newEvent.maxAttendees) || 50) - 1) })}
                    >
                      −
                    </Button>
                    <Input
                      type="number"
                      inputMode="numeric"
                      value={newEvent.maxAttendees}
                      onChange={(e) => {
                        const v = e.target.value;
                        setNewEvent({ ...newEvent, maxAttendees: v === '' ? '' : Math.min(10000, Math.max(0, parseInt(v, 10) || 0)) });
                      }}
                      onBlur={() => {
                        if (!newEvent.maxAttendees || Number(newEvent.maxAttendees) < 2) setNewEvent({ ...newEvent, maxAttendees: 2 });
                      }}
                      min={2}
                      max={10000}
                      className="h-12 text-center text-base"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-12 shrink-0 text-xl"
                      aria-label="Aumentar"
                      onClick={() => setNewEvent({ ...newEvent, maxAttendees: Math.min(10000, (Number(newEvent.maxAttendees) || 50) + 1) })}
                    >
                      +
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[4, 10, 20, 50, 100].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNewEvent({ ...newEvent, maxAttendees: n })}
                        className={`min-h-[36px] rounded-full border px-3 text-xs ${
                          Number(newEvent.maxAttendees) === n ? 'border-primary bg-primary/15 text-foreground' : 'border-border text-muted-foreground'
                        }`}
                      >
                        {n} pessoas
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Quando lotar, ninguém mais consegue confirmar presença.</p>
                </div>

                <div className="flex min-h-[48px] items-center justify-between gap-3 rounded-lg border border-border px-3">
                  <span className="flex items-center gap-2 text-sm">
                    {newEvent.isPrivate ? <><Lock className="w-4 h-4" /> Privado</> : <><Globe className="w-4 h-4" /> Público</>}
                  </span>
                  <Switch
                    checked={newEvent.isPrivate}
                    onCheckedChange={(checked) => setNewEvent({ ...newEvent, isPrivate: checked })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Capa do Evento</Label>
                  <div 
                    onClick={() => !isUploadingImage && fileInputRef.current?.click()}
                    className={`relative border-2 border-dashed rounded-lg p-4 text-center cursor-pointer hover:border-primary transition-all overflow-hidden aspect-video flex flex-col items-center justify-center gap-2 ${
                      newEvent.image ? "border-solid border-primary/50" : "border-border"
                    }`}
                  >
                    {isUploadingImage ? (
                      <div className="flex flex-col items-center gap-2">
                        <Clock className="w-8 h-8 text-muted-foreground animate-spin" />
                        <p className="text-sm text-muted-foreground">Enviando imagem...</p>
                      </div>
                    ) : newEvent.image ? (
                      <>
                        <img 
                          src={resolveServerUrl(newEvent.image)} 
                          alt="Capa do evento" 
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                          <div className="bg-white/20 backdrop-blur-md rounded-full p-2">
                            <Camera className="w-6 h-6 text-white" />
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="absolute top-2 right-2 h-8 w-8 rounded-full z-10"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewEvent(prev => ({ ...prev, image: '' }));
                          }}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-8 h-8 text-muted-foreground" />
                        <div className="space-y-1">
                          <p className="text-sm font-medium">Clique para adicionar imagem</p>
                          <p className="text-xs text-muted-foreground">JPG, PNG ou GIF até 5MB</p>
                        </div>
                      </>
                    )}
                  </div>
                  <input 
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept="image/*"
                    onChange={handleImageUpload}
                  />
                </div>

                <div className="sticky bottom-0 -mx-4 bg-background/95 px-4 pb-1 pt-2 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:p-0">
                  <Button onClick={handleNextStep} className="h-12 w-full sm:h-10">
                    Próximo: Configurar Notificações
                    <ChevronRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 2: Notification Settings */}
            {step === 2 && (
              <div className="space-y-4">
                <Card className="border-primary/30">
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                          <Bell className="w-5 h-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium">Notificar pessoas</p>
                          <p className="text-sm text-muted-foreground">
                            Envie convites para pessoas compatíveis
                          </p>
                        </div>
                      </div>
                      <Switch 
                        checked={notificationSettings.enabled}
                        onCheckedChange={(checked) => 
                          setNotificationSettings(prev => ({ ...prev, enabled: checked }))
                        }
                      />
                    </div>
                  </CardContent>
                </Card>

                {notificationSettings.enabled && (
                  <>
                    {/* Target Cities */}
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2">
                        <MapPin className="w-4 h-4" />
                        Cidades para notificar
                      </Label>
                      <p className="text-xs text-muted-foreground mb-2">
                        Busque e adicione as cidades de onde deseja atrair pessoas
                      </p>
                      
                      <CitySearch 
                        value={citySearchInput} 
                        onChange={setCitySearchInput}
                        onSelect={(city, state) => {
                          handleCityToggle(state ? `${city}, ${state}` : city);
                          setCitySearchInput('');
                        }}
                        placeholder="Buscar cidade para adicionar..."
                        showLocate={false}
                      />

                      <div className="flex flex-wrap gap-2 mt-3 p-2 bg-secondary/50 rounded-lg min-h-[40px]">
                        {notificationSettings.targetCities.length > 0 ? (
                          notificationSettings.targetCities.map((cityState) => (
                            <Badge
                              key={cityState}
                              variant="default"
                              className="cursor-pointer"
                              onClick={() => handleCityToggle(cityState)}
                            >
                              <Check className="w-3 h-3 mr-1" />
                              {cityState}
                            </Badge>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">Nenhuma cidade adicionada</p>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Nenhuma cidade selecionada = apenas cidade do evento
                      </p>
                    </div>

                    {/* Target Gender */}
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        Quem você quer convidar
                      </Label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { value: 'all', label: 'Todos' },
                          { value: 'female', label: 'Mulheres' },
                          { value: 'male', label: 'Homens' },
                          { value: 'couple', label: 'Casais' },
                        ].map((option) => (
                          <Badge
                            key={option.value}
                            variant={notificationSettings.targetGender.includes(option.value) ? 'default' : 'outline'}
                            className="cursor-pointer"
                            onClick={() => handleGenderToggle(option.value)}
                          >
                            {notificationSettings.targetGender.includes(option.value) && (
                              <Check className="w-3 h-3 mr-1" />
                            )}
                            {option.label}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    {/* Radius */}
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <Label>Raio de alcance</Label>
                        <span className="text-sm text-muted-foreground">{notificationSettings.radius[0]} km</span>
                      </div>
                      <Slider
                        value={notificationSettings.radius}
                        onValueChange={(v) => setNotificationSettings(prev => ({ ...prev, radius: v }))}
                        max={200}
                        min={10}
                        step={10}
                      />
                    </div>

                    {/* Age Range */}
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <Label>Faixa etária</Label>
                        <span className="text-sm text-muted-foreground">
                          {notificationSettings.ageRange[0]} - {notificationSettings.ageRange[1]} anos
                        </span>
                      </div>
                      <Slider
                        value={notificationSettings.ageRange}
                        onValueChange={(v) => setNotificationSettings(prev => ({ ...prev, ageRange: v }))}
                        max={70}
                        min={18}
                        step={1}
                      />
                    </div>

                    {/* Verified & Premium Filters */}
                    <div className="space-y-4 pt-2">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label>Apenas verificados</Label>
                          <p className="text-xs text-muted-foreground">Somente usuários com perfil verificado</p>
                        </div>
                        <Switch
                          checked={notificationSettings.onlyVerified}
                          onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, onlyVerified: checked }))}
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label>Apenas premium</Label>
                          <p className="text-xs text-muted-foreground">Somente assinantes premium</p>
                        </div>
                        <Switch
                          checked={notificationSettings.onlyPremium}
                          onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, onlyPremium: checked }))}
                        />
                      </div>
                    </div>

                    {/* Custom Message */}
                    <div className="space-y-2">
                      <Label>Mensagem personalizada (opcional)</Label>
                      <Textarea
                        placeholder="Adicione uma mensagem especial para o convite..."
                        value={notificationSettings.customMessage}
                        onChange={(e) => setNotificationSettings(prev => ({ ...prev, customMessage: e.target.value }))}
                        className="resize-none"
                      />
                    </div>
                  </>
                )}

                <div className="flex flex-col-reverse sm:flex-row gap-2">
                  <Button variant="outline" onClick={handlePrevStep} className="flex-1">
                    Voltar
                  </Button>
                  <Button onClick={handleNextStep} className="flex-1">
                    Revisar
                    <ChevronRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 3: Review */}
            {step === 3 && (
              <div className="space-y-4">
                {/* Event Preview */}
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{getEventTypeIcon(newEvent.eventType)}</span>
                      <CardTitle className="text-lg">{newEvent.title}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {newEvent.description && (
                      <p className="text-muted-foreground">{newEvent.description}</p>
                    )}
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Calendar className="w-4 h-4" />
                      <span>{formatDate(newEvent.date)} às {newEvent.time || '--:--'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <MapPin className="w-4 h-4" />
                      <span>{newEvent.location}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Users className="w-4 h-4" />
                      <span>Até {Number(newEvent.maxAttendees) || 50} pessoas</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <span>👥</span>
                      <span>{newEvent.perfisPermitidos.length ? `Só para: ${nomesDosPerfis(newEvent.perfisPermitidos)}` : 'Aberto para todos os perfis'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {newEvent.isPrivate ? (
                        <Badge variant="secondary">
                          <Lock className="w-3 h-3 mr-1" /> Privado
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          <Globe className="w-3 h-3 mr-1" /> Público
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Notification Summary */}
                {notificationSettings.enabled && (
                  <Card className="border-primary/30 bg-primary/5">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Send className="w-4 h-4 text-primary" />
                        Notificações
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-muted-foreground" />
                        <span>
                          Alcance estimado: <strong className="text-brand-pink">~{Math.floor(Math.random() * 500) + 100}</strong> pessoas
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MapPin className="w-4 h-4" />
                        <span>
                          {notificationSettings.targetCities.length === 0 
                            ? 'Cidade do evento' 
                            : `${notificationSettings.targetCities.length} cidades`}
                          {' • '}{notificationSettings.radius[0]}km
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Users className="w-4 h-4" />
                        <span>
                          {notificationSettings.targetGender.includes('all') 
                            ? 'Todos' 
                            : notificationSettings.targetGender.join(', ')}
                          {' • '}{notificationSettings.ageRange[0]}-{notificationSettings.ageRange[1]} anos
                        </span>
                      </div>
                      {notificationSettings.customMessage && (
                        <div className="mt-2 p-2 bg-background rounded text-xs italic">
                          "{notificationSettings.customMessage}"
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                <div className="flex gap-2">
                  <Button variant="outline" onClick={handlePrevStep} className="flex-1" disabled={isCreatingEvent}>
                    Voltar
                  </Button>
                  <Button
                    onClick={handleCreateEvent}
                    className="flex-1 bg-gradient-primary"
                    disabled={isCreatingEvent}
                  >
                    {isCreatingEvent ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 mr-2" />
                    )}
                    {isCreatingEvent ? 'Publicando...' : 'Publicar Evento'}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {/* Próximos x Encerrados */}
      {events.length > 0 && (
        <div className="mb-4 grid grid-cols-2 rounded-xl bg-muted p-1 text-sm sm:inline-grid sm:w-auto" role="tablist">
          {([['proximos', 'Próximos', proximos.length], ['encerrados', 'Encerrados', encerrados.length]] as const).map(([k, rotulo, qtd]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={aba === k}
              onClick={() => setAba(k)}
              className={cn('min-h-[36px] rounded-lg px-4 font-semibold transition-colors', aba === k ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}
            >
              {rotulo} <span className="text-xs font-normal opacity-70">({qtd})</span>
            </button>
          ))}
        </div>
      )}
      {events.length > 0 && listaDaAba.length === 0 && (
        <p className="mb-6 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {aba === 'proximos' ? 'Nenhum evento marcado por enquanto. Que tal criar um?' : 'Nenhum evento encerrado ainda.'}
        </p>
      )}

      {/* Events Grid */}
      <div className="grid gap-6 md:grid-cols-2">
        {listaDaAba.map((event) => (
          <Card
            key={event.id}
            id={`evento-${event.id}`}
            className={cn('overflow-hidden glass group scroll-mt-24 transition-shadow duration-500', eventoDestacado === event.id && 'ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.35)]')}
          >
            {/* Event Image */}
            <div className="relative aspect-video">
              <img 
                src={event.image} 
                alt={event.title}
                className={cn('w-full h-full object-cover group-hover:scale-105 transition-transform duration-300', event.encerrado && 'grayscale opacity-70')}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              {event.encerrado && (
                <Badge variant="secondary" className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-background/90">Encerrado</Badge>
              )}
              
              {/* Type Icon */}
              <div className="absolute top-4 left-4 w-10 h-10 rounded-full bg-background/90 backdrop-blur-sm flex items-center justify-center text-xl">
                {getEventTypeIcon(event.eventType)}
              </div>

              {/* Date Badge */}
              <div className="absolute top-4 right-4 bg-background/90 backdrop-blur-sm rounded-lg px-3 py-2 text-center">
                <p className="text-xs text-muted-foreground">{formatDate(event.date).split(',')[0]}</p>
                <p className="text-xl font-bold">{dataDoEvento(event.date).getDate()}</p>
              </div>

              {/* Premium Badge */}
              {event.isPremium && (
                <Badge className="absolute bottom-4 left-4 bg-gold text-black gap-1">
                  <Sparkles className="w-3 h-3" /> Premium
                </Badge>
              )}

              {/* Notification sent indicator */}
              {event.notificationsSent && event.notificationsSent > 0 && (
                <Badge variant="secondary" className="absolute bottom-4 right-4 gap-1">
                  <Send className="w-3 h-3" /> {event.notificationsSent} notificados
                </Badge>
              )}
            </div>

            {/* Event Info */}
            <div className="p-4">
              <h3 className="font-semibold text-lg mb-2">{event.title}</h3>
              {event.emDestaque ? (
                <span className="mb-2 inline-block rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-500">🎉 Em destaque</span>
              ) : null}
              <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                {event.description}
              </p>

              <div className="space-y-2 mb-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-4 h-4" />
                  <span>{event.time}</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <MapPin className="w-4 h-4" />
                  <span>{event.location}</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="w-4 h-4" />
                  <span>{event.attendees}/{event.maxAttendees} confirmados{event.lotado ? ' · lotado' : ''}</span>
                </div>
                {event.perfisPermitidos && event.perfisPermitidos.length > 0 ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="w-4 text-center">👥</span>
                    <span>Só para: {nomesDosPerfis(event.perfisPermitidos)}</span>
                  </div>
                ) : null}
              </div>

              {event.encerrado ? (
                <p className="rounded-lg bg-muted px-3 py-2 text-center text-sm text-muted-foreground">
                  Este evento já aconteceu{event.isGoing ? ' — você confirmou presença' : ''}.
                </p>
              ) : (
                <Button
                  onClick={() => void handleToggleAttendance(event.id)}
                  disabled={!event.isGoing && event.lotado}
                  className={event.isGoing
                    ? "w-full"
                    : "w-full bg-gradient-primary hover:opacity-90"
                  }
                  variant={event.isGoing ? "outline" : "default"}
                >
                  {event.isGoing ? 'Cancelar Presença' : event.lotado ? 'Evento lotado' : 'Confirmar Presença'}
                </Button>
              )}
              {event.souCriador && !event.encerrado && (
                <Button type="button" variant="outline" onClick={() => setEditandoEvento({ ...event, perfisPermitidos: event.perfisPermitidos ?? [] })}
                  className="mt-2 w-full">
                  ✏️ Editar ou excluir evento
                </Button>
              )}
              {event.souCriador && !event.encerrado && (
                <Button type="button" variant="outline" disabled={divulgandoEvento === event.id} onClick={() => void divulgarEvento(event)}
                  className="mt-2 w-full border-fuchsia-400/50 text-fuchsia-600 hover:bg-fuchsia-400/10 dark:text-fuchsia-300">
                  🔗 Divulgar fora do app (Instagram, WhatsApp)
                </Button>
              )}
              {event.souCriador && !event.encerrado && !event.emDestaque && (
                <Button type="button" variant="outline" disabled={destacandoEvento === event.id} onClick={() => void destacarEvento(event.id)}
                  className="mt-2 w-full border-amber-400/50 text-amber-600 hover:bg-amber-400/10 dark:text-amber-400">
                  🎉 Destacar no topo · 30 tokens
                </Button>
              )}
              {event.isGoing && event.groupId && (
                <Button
                  variant="secondary"
                  className="mt-2 w-full gap-2"
                  onClick={() => navigate(`/chat/group/${event.groupId}`)}
                >
                  <MessageCircle className="h-4 w-4" /> {event.encerrado ? 'Ver a conversa do grupo (só leitura)' : 'Ir para o chat do grupo'}
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Empty State */}
      {events.length === 0 && (
        <div className="glass rounded-xl overflow-hidden">
          {/* Hero */}
          <div className="px-6 py-10 text-center border-b border-border/50">
            <div className="flex justify-center gap-3 mb-4 text-4xl">
              <span>🎉</span><span>👋</span><span>🍷</span>
            </div>
            <h3 className="text-xl font-bold mb-2">Seja o primeiro a criar um evento</h3>
            <p className="text-muted-foreground text-sm max-w-sm mx-auto">
              Organize um encontro, festa ou jantar e notifique pessoas da sua região em segundos.
            </p>
            <Button
              onClick={() => setShowCreateDialog(true)}
              className="mt-6 bg-gradient-primary hover:opacity-90 gap-2"
            >
              <Plus className="w-4 h-4" />
              Criar meu primeiro evento
            </Button>
          </div>

          {/* How it works */}
          <div className="px-6 py-6">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-4">Como funciona</p>
            <div className="space-y-4">
              {[
                { step: '1', icon: '📝', title: 'Crie o evento', desc: 'Dê um nome, data, local e tipo — festa, encontro, jantar e muito mais.' },
                { step: '2', icon: '📣', title: 'Notifique a comunidade', desc: 'Envie notificações para pessoas próximas por cidade, faixa etária e gênero.' },
                { step: '3', icon: '✅', title: 'Receba confirmações', desc: 'Acompanhe em tempo real quem vai confirmar presença no seu evento.' },
              ].map(({ step, icon, title, desc }) => (
                <div key={step} className="flex items-start gap-4">
                  <div className="shrink-0 w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-lg">
                    {icon}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Event type pills */}
          <div className="px-6 pb-6">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Tipos de evento</p>
            <div className="flex flex-wrap gap-2">
              {EVENT_TYPES.map((t) => (
                <span
                  key={t.value}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs"
                >
                  {t.icon} {t.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <EditarEventoDialog
        evento={editandoEvento}
        grupos={GRUPOS_DE_PERFIL}
        onClose={() => setEditandoEvento(null)}
        onSalvo={(id, ev) => setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, ...normalizeEvent({ ...e, ...ev }), attendees: e.attendees, isGoing: e.isGoing, groupId: e.groupId, souCriador: true, emDestaque: e.emDestaque } : e)))}
        onExcluido={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
      />
      <SemTokensDialog open={semTokensEvento} onOpenChange={setSemTokensEvento} custo={30} recurso="Destacar o evento" />
      <ReferralPaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} />

      <BackToTop />
    </div>
  );
}
