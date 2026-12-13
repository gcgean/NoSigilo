import { getCoupleLabels } from '@/utils/profileAgeLabel';
import SaibaMais from '@/components/SaibaMais';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NomePerfil from '@/components/NomePerfil';
import ContactProfileFilter from '@/components/ContactProfileFilter';
import {
  User, Lock, Bell, Eye, Shield, Globe, Moon, Sun, LogOut,
  ChevronRight, Camera, Mail, MapPin, Calendar, Trash2, UserPlus, EyeOff, MessageSquarePlus, MessageCircle, CheckCircle2, Clock, XCircle, Lightbulb, Send, Zap, Film, Loader2, Download
} from 'lucide-react';
import { INTENTION_OPTIONS } from '@/pages/Search';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import TrocarEmail from '@/components/TrocarEmail';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import StoriesOcultosLista from '@/components/StoriesOcultosLista';
import BloqueadosLista from '@/components/BloqueadosLista';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/hooks/use-toast';
import { Checkbox } from '@/components/ui/checkbox';
import { authService, feedService, profileService, promoterService, suggestionsService, trocaGeneroService, usersService } from '@/services/api';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { CitySearch } from '@/components/CitySearch';
import MySubscriptionCard from '@/components/MySubscriptionCard';
import VerificacaoDuasEtapas from '@/components/VerificacaoDuasEtapas';
import { resolveServerUrl } from '@/utils/serverUrl';
import { getApiErrorInfo } from '@/utils/apiError';
import { ACCOUNT_DELETION_REASONS, PERGUNTA_POR_MOTIVO } from '@/utils/accountDeletionReasons';
import { ComunidadeCrescendo } from '@/components/ComunidadeCrescendo';
import { ConhecaACasa } from '@/components/ConhecaACasa';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushActivationState,
} from '@/utils/pushNotifications';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import VerificacaoPerfil from '@/components/VerificacaoPerfil';

type Photo = { id: string; url: string; isPrivate: boolean; isMain: boolean };

function resolveMediaUrl(url: string) {
  if (!url) return url;
  return resolveServerUrl(url);
}

export default function Settings() {
  useDocumentTitle('Configurações');
  const { user, updateUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [myVideos, setMyVideos] = useState<Array<{ id: string; postId: string; url: string }>>([]);
  const [loadingVideos, setLoadingVideos] = useState(true);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingPushState, setIsLoadingPushState] = useState(true);
  const initialSubTab = (() => {
    const tab = new URLSearchParams(location.search).get('tab');
    if (tab === 'interesses' || tab === 'pessoal' || tab === 'midia') return tab;
    return 'geral';
  })();
  const [profileSubTab, setProfileSubTab] = useState<'geral' | 'pessoal' | 'interesses' | 'midia'>(initialSubTab);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const privateFileInputRef = useRef<HTMLInputElement | null>(null);

  const [profilePerson, setProfilePerson] = useState<1 | 2>(1);

  // ── Mudança de nome: vale na hora (sem aprovação desde 07/10/2026) ───────
  const [nameReqOpen, setNameReqOpen] = useState(false);
  const [nameReqValue, setNameReqValue] = useState('');
  const [nameReqBusy, setNameReqBusy] = useState(false);
  const handleRequestNameChange = async () => {
    const name = nameReqValue.trim();
    if (!name) return;
    setNameReqBusy(true);
    try {
      await profileService.requestNameChange(name);
      updateUser({ name });
      setProfile((atual) => ({ ...atual, name }));
      setNameReqOpen(false);
      setNameReqValue('');
      toast({ title: 'Nome alterado ✅', description: `Seu perfil agora aparece como "${name}".` });
    } catch (e: any) {
      const err = e?.response?.data?.error;
      toast({
        title: err === 'name_in_use' ? 'Nome já em uso' : err === 'name_blacklisted' ? 'Nome indisponível' : err === 'same_name' ? 'Esse já é o seu nome' : 'Não foi possível trocar o nome',
        description: 'Escolha outro nome e tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setNameReqBusy(false);
    }
  };

  // ── Troca do tipo de perfil: pedido com justificativa, o admin aprova ─────
  const [generoAberto, setGeneroAberto] = useState(false);
  const [generoPedido, setGeneroPedido] = useState('');
  const [generoMotivo, setGeneroMotivo] = useState('');
  const [generoEnviando, setGeneroEnviando] = useState(false);
  const [generoSituacao, setGeneroSituacao] = useState<{ requestedGender: string; status: string; reviewNote: string | null } | null>(null);
  useEffect(() => {
    trocaGeneroService.situacao().then((d) => setGeneroSituacao(d.request)).catch(() => {});
  }, []);
  const pedirTrocaDeGenero = async () => {
    setGeneroEnviando(true);
    try {
      await trocaGeneroService.pedir(generoPedido, generoMotivo.trim());
      setGeneroSituacao({ requestedGender: generoPedido, status: 'pending', reviewNote: null });
      setGeneroAberto(false);
      setGeneroMotivo('');
      toast({ title: 'Pedido enviado', description: 'A equipe vai analisar e você recebe a resposta nas notificações.' });
    } catch (e: any) {
      toast({ title: 'Não foi possível enviar', description: e?.response?.data?.message || 'Tente novamente.', variant: 'destructive' });
    } finally {
      setGeneroEnviando(false);
    }
  };

  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    birthDate: user?.birthDate || '',
    partnerBirthDate: user?.partnerBirthDate || '',
    partnerName: user?.partnerName || '',
    partnerSexualOrientation: user?.partnerSexualOrientation || '',
    partnerEthnicity: user?.partnerEthnicity || '',
    partnerHair: user?.partnerHair || '',
    partnerEyes: user?.partnerEyes || '',
    partnerHeight: user?.partnerHeight || '',
    partnerBodyType: user?.partnerBodyType || '',
    gender: user?.gender || '',
    maritalStatus: user?.maritalStatus || '',
    sexualOrientation: user?.sexualOrientation || '',
    ethnicity: user?.ethnicity || '',
    hair: user?.hair || '',
    eyes: user?.eyes || '',
    height: user?.height || '',
    bodyType: user?.bodyType || '',
    smokes: user?.smokes || '',
    drinks: user?.drinks || '',
    profession: user?.profession || '',
    zodiacSign: user?.zodiacSign || '',
    status: user?.status || '',
    bio: user?.bio || '',
    bioLink: (user as any)?.bioLink || '',
    city: user?.city || '',
    state: user?.state || '',
    lookingFor: (user?.lookingFor || []) as string[],
    intentions: ((user as any)?.intentions || []) as string[],
    fetiches: ((user as any)?.fetiches || []) as string[],
    availabilityStatus: ((user as any)?.availabilityStatus || '') as '' | 'now' | 'week' | 'month' | 'online_only' | 'not_looking',
    meetingTagline: ((user as any)?.meetingTagline || '') as string,
  });
  // Para o botão Salvar só grudar na tela quando há algo para salvar.
  const [perfilAoAbrir] = useState(() => JSON.stringify(profile));
  const perfilAlterado = JSON.stringify(profile) !== perfilAoAbrir;

  const FETICHE_OPTIONS = [
    'Sexo anal', 'Dotado', 'Cuckold', 'Voyerismo', 'Orgia', 'Gang Bang',
    'Sexting', 'Podolatria', 'Inversão', 'Dogging', 'Dupla penetração',
    'Sexo virtual', 'Fisting', 'Dominação', 'Submissão', 'Bondage',
    'Sadismo', 'Masoquismo', 'BBW', 'Pregnofilia', 'Bukkake',
    'Beijo grego', 'Golden shower',
  ];

  const audienceOptions = useMemo(
    () => [
      { value: 'Mulher', label: 'Mulher solteira', hint: 'single feminino' },
      { value: 'Homem', label: 'Homem solteiro', hint: 'single masculino' },
      { value: 'Casal (Ele/Ela)', label: 'Casal (Ele/Ela)', hint: 'casal hetero' },
      { value: 'Casal (Ele/Ele)', label: 'Casal (Ele/Ele)', hint: 'casal masculino' },
      { value: 'Casal (Ela/Ela)', label: 'Casal (Ela/Ela)', hint: 'casal feminino' },
      { value: 'Transexual', label: 'Pessoa trans', hint: 'perfil individual' },
      { value: 'Crossdresser (CD)', label: 'Crossdresser (CD)', hint: 'perfil individual' },
      { value: 'Travesti', label: 'Travesti', hint: 'perfil individual' },
    ],
    []
  );

  const isCoupleProfile = profile.gender.startsWith('Casal');
  // "Ele" e "Ela" (ou Ele 1/Ele 2, Ela 1/Ela 2) no lugar de "Pessoa 1" e "Pessoa 2" (12/11/2026).
  const rotulosDoCasal = getCoupleLabels(profile.gender);

  const [privacy, setPrivacy] = useState({
    profilePublic: true,
    showOnline: true,
    showLastSeen: true,
    showDistance: true,
    allowMessages: (user?.allowMessages || 'everyone') as any,
    blockOutsidePrefs: !!((user as any)?.blockOutsidePrefs),
    contactProfileTypes: user?.contactProfileTypes ?? [],
    // Pedidos de contato: ligado por padrão, sem tipos liberados automaticamente.
    pedidosContato: (user as any)?.pedidosContato ?? true,
    pedidosDireto: ((user as any)?.pedidosDireto ?? []) as string[],
    radarRecebe: (user as any)?.radarRecebe ?? true,
  });

  const [notifications, setNotifications] = useState({
    likes: true,
    matches: true,
    messages: true,
    visits: user?.notificationVisits !== false,
    email: user?.notificationEmail !== false,
    regiao: user?.avisoNovosRegiao !== false,
    push: true,
  });

  const hasTelegram = !!(user as any)?.telegramChatId;
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [telegramTesting, setTelegramTesting] = useState(false);

  // ── Alterar Senha ──────────────────────────────────────────────────────────
  const [passwords, setPasswords] = useState({ current: '', newPass: '', confirm: '' });
  const [showPasswords, setShowPasswords] = useState({ current: false, newPass: false, confirm: false });
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const handleChangePassword = async () => {
    const { current, newPass, confirm } = passwords;
    if (!current) { toast({ title: 'Informe a senha atual', variant: 'destructive' }); return; }
    if (!newPass || newPass.length < 6) { toast({ title: 'Nova senha muito curta', description: 'Use pelo menos 6 caracteres.', variant: 'destructive' }); return; }
    if (newPass !== confirm) { toast({ title: 'Senhas não coincidem', description: '"Nova senha" e "Confirmar nova senha" devem ser iguais.', variant: 'destructive' }); return; }
    setIsChangingPassword(true);
    try {
      await authService.changePassword({ currentPassword: current, newPassword: newPass });
      toast({ title: '✅ Senha alterada com sucesso!' });
      setPasswords({ current: '', newPass: '', confirm: '' });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Verifique a senha atual e tente novamente.';
      toast({ title: 'Erro ao alterar senha', description: msg, variant: 'destructive' });
    } finally {
      setIsChangingPassword(false);
    }
  };

  useEffect(() => {
    setNotifications((prev) => ({
      ...prev,
      visits: user?.notificationVisits !== false,
      email: user?.notificationEmail !== false,
      regiao: user?.avisoNovosRegiao !== false,
    }));
  }, [user?.notificationVisits, user?.notificationEmail, user?.avisoNovosRegiao]);

  useEffect(() => {
    let cancelled = false;
    const loadPushState = async () => {
      try {
        const state = await getPushActivationState();
        if (cancelled) return;
        setNotifications((prev) => ({ ...prev, push: state.enabled }));
      } catch {
        if (cancelled) return;
        setNotifications((prev) => ({ ...prev, push: false }));
      } finally {
        if (!cancelled) setIsLoadingPushState(false);
      }
    };
    void loadPushState();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveProfile = async () => {
    // O campo de cidade e um autocomplete que atualiza a cada tecla. Quem
    // digita "S" comecando a escrever "Sao Paulo" e salva sem escolher da
    // lista manda "S" para o servidor, que descarta valores com menos de 3
    // letras (sanitizeCityValue) e grava NULL — a cidade sumia em silencio e
    // com ela a busca local, o radar e a ordenacao por proximidade. Avisar
    // aqui e melhor do que deixar o servidor apagar sem dizer nada.
    const cidade = profile.city.trim();
    if (cidade && cidade.length < 3) {
      toast({
        title: 'Escolha sua cidade na lista',
        description: 'É ela que mostra perfis perto de você e faz você aparecer para quem está na sua região.',
        variant: 'destructive',
      });
      return;
    }
    setIsLoading(true);
    try {
      const profilePayload = {
        name: profile.name.trim() || undefined,
        birthDate: profile.birthDate || undefined,
        partnerBirthDate: profile.partnerBirthDate || undefined,
        partnerName: profile.partnerName.trim() || undefined,
        partnerSexualOrientation: profile.partnerSexualOrientation || undefined,
        partnerEthnicity: profile.partnerEthnicity || undefined,
        partnerHair: profile.partnerHair || undefined,
        partnerEyes: profile.partnerEyes || undefined,
        partnerHeight: profile.partnerHeight || undefined,
        partnerBodyType: profile.partnerBodyType || undefined,
        gender: profile.gender || undefined,
        maritalStatus: profile.maritalStatus || undefined,
        sexualOrientation: profile.sexualOrientation || undefined,
        ethnicity: profile.ethnicity || undefined,
        hair: profile.hair || undefined,
        eyes: profile.eyes || undefined,
        height: profile.height || undefined,
        bodyType: profile.bodyType || undefined,
        smokes: profile.smokes || undefined,
        drinks: profile.drinks || undefined,
        profession: profile.profession.trim() || undefined,
        zodiacSign: profile.zodiacSign || undefined,
        status: profile.status.trim() || undefined,
        bio: profile.bio.trim() || undefined,
        bioLink: profile.bioLink.trim(),
        city: profile.city.trim() || undefined,
        state: profile.state.trim() || undefined,
        lookingFor: profile.lookingFor,
        intentions: profile.intentions,
        fetiches: profile.fetiches,
        availabilityStatus: profile.availabilityStatus || null,
        meetingTagline: profile.meetingTagline.trim() || null,
      };

      const privacyPayload = {
        allowMessages: privacy.allowMessages,
        blockOutsidePrefs: privacy.blockOutsidePrefs,
        contactProfileTypes: privacy.contactProfileTypes,
        pedidosContato: privacy.pedidosContato,
        pedidosDireto: privacy.pedidosDireto,
        radarRecebe: privacy.radarRecebe,
      };

      if (privacy.blockOutsidePrefs && !privacy.contactProfileTypes.length) {
        toast({ title: 'Selecione quem pode entrar em contato', description: 'Marque pelo menos um tipo de perfil ou desative o filtro.', variant: 'destructive' });
        return;
      }
      await profileService.updateProfile({ ...profilePayload, ...privacyPayload });

      updateUser({ ...profilePayload, ...privacyPayload } as any);
      toast({ title: '✅ Perfil salvo!', description: 'Suas informações foram atualizadas com sucesso.' });
      // Salvou: sai da edição e mostra o perfil como os outros vão ver.
      navigate('/profile');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        (Array.isArray(err?.response?.data?.errors)
          ? err.response.data.errors.map((e: any) => e.message).join(', ')
          : null) ||
        err?.message ||
        'Verifique os campos e tente novamente.';
      console.error('[handleSaveProfile]', err?.response?.data ?? err);
      toast({ title: 'Erro ao salvar', description: msg, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveNotifications = async () => {
    setIsLoading(true);
    try {
      await profileService.updateProfile({ notificationVisits: notifications.visits, notificationEmail: notifications.email, avisoNovosRegiao: notifications.regiao });
      if (notifications.push) {
        await enablePushNotifications();
      } else {
        await disablePushNotifications();
      }
      const pushState = await getPushActivationState().catch(() => ({ enabled: false }));
      updateUser({ notificationVisits: notifications.visits, notificationEmail: notifications.email, avisoNovosRegiao: notifications.regiao });
      setNotifications((prev) => ({ ...prev, push: !!pushState.enabled }));
      toast({
        title: 'Preferências de notificação atualizadas!',
        description: notifications.push
          ? 'Este aparelho agora pode receber avisos de novas mensagens e matches.'
          : 'Os avisos push foram desligados neste aparelho.',
      });
    } catch (error: any) {
      toast({
        title: 'Erro ao salvar notificações',
        description: error?.message || 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const loadPhotos = async () => {
    try {
      const list = await feedService.getRecentPhotos();
      setPhotos(
        Array.isArray(list)
          ? list.map((p: any) => ({
              id: String(p.id),
              url: String(p.url || ''),
              isPrivate: !!p.isPrivate,
              isMain: !!p.isMain,
            }))
          : []
      );
    } catch {
      setPhotos([]);
    }
  };

  const loadMyVideos = async () => {
    if (!user?.id) { setLoadingVideos(false); return; }
    setLoadingVideos(true);
    try {
      const data = await usersService.getUserPosts(String(user.id), { videosOnly: true, limit: 30 });
      const posts = Array.isArray((data as any)?.posts) ? (data as any).posts : [];
      const vids = posts.flatMap((post: any) =>
        (post.media || [])
          .filter((m: any) => String(m.mimeType || '').startsWith('video/') && m.url)
          .map((m: any) => ({ id: String(m.id), postId: String(post.id), url: resolveMediaUrl(String(m.url || '')) }))
      );
      setMyVideos(vids);
    } catch {
      setMyVideos([]);
    } finally {
      setLoadingVideos(false);
    }
  };

  // Excluir foto direto daqui (Perfil › Mídia). Antes só dava pela aba Fotos
  // do perfil, e quem procurava aqui não achava a opção (suporte, 05/10/2026).
  const [fotoParaExcluir, setFotoParaExcluir] = useState<{ id: string; isMain: boolean } | null>(null);
  const [excluindoFoto, setExcluindoFoto] = useState(false);
  const excluirFoto = async () => {
    if (!fotoParaExcluir) return;
    setExcluindoFoto(true);
    try {
      await profileService.deleteMedia(fotoParaExcluir.id);
      if (fotoParaExcluir.isMain) updateUser({ avatar: undefined });
      await loadPhotos();
      setFotoParaExcluir(null);
    } catch {
      toast({ title: 'Não foi possível remover', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setExcluindoFoto(false);
    }
  };

  const handleDeleteVideo = async (mediaId: string) => {
    setDeletingVideoId(mediaId);
    try {
      await profileService.deleteMedia(mediaId);
      setMyVideos((prev) => prev.filter((v) => v.id !== mediaId));
    } catch {
      toast({ title: 'Erro ao remover', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setDeletingVideoId(null);
    }
  };

  useEffect(() => {
    void loadPhotos();
    void loadMyVideos();
  }, []);

  const handleChangeAvatar = async (file: File) => {
    try {
      setIsUploading(true);
      const uploaded = await profileService.uploadMedia(file, { isPrivate: false });
      const mediaId = uploaded?.id ? String(uploaded.id) : '';
      const url = uploaded?.url ? String(uploaded.url) : '';
      if (mediaId) {
        try {
          await feedService.createPost({ content: '', mediaIds: [mediaId] });
        } catch {}
      }
      if (mediaId) await profileService.setMainPhoto(mediaId);
      if (url) updateUser({ avatar: resolveMediaUrl(url) });
      await loadPhotos();
    } catch (e: any) {
      toast({ title: 'Falha ao atualizar', description: e?.message || 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadPrivate = async (file: File) => {
    try {
      setIsUploading(true);
      await profileService.uploadMedia(file, { isPrivate: true });
      await loadPhotos();
    } catch (e: any) {
      toast({ title: 'Falha ao enviar', description: e?.message || 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsUploading(false);
    }
  };

  const [isDeactivating, setIsDeactivating] = useState(false);

  const handleDeactivateProfile = async () => {
    setIsDeactivating(true);
    try {
      await profileService.deactivateProfile();
      toast({
        title: 'Perfil desativado',
        description: 'Seu perfil foi ocultado. Para reativar, basta fazer login novamente.',
      });
      logout();
    } catch {
      toast({ title: 'Erro ao desativar perfil', variant: 'destructive' });
    } finally {
      setIsDeactivating(false);
    }
  };

  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [baixandoDados, setBaixandoDados] = useState(false);
  const [deleteReasonCode, setDeleteReasonCode] = useState<string>('');
  const [deleteReasonText, setDeleteReasonText] = useState('');
  const [excluirAberto, setExcluirAberto] = useState(false);
  const [alternativaOcupada, setAlternativaOcupada] = useState(false);

  // Em vez de apagar tudo: pausar (perfil some, nada se perde; volta ao entrar).
  // Quase metade de quem exclui só queria sumir por um tempo ou ter discrição.
  const pausarConta = async () => {
    setAlternativaOcupada(true);
    try {
      await profileService.deactivateProfile();
      toast({ title: 'Conta pausada ⏸', description: 'Seu perfil não aparece para ninguém. Para voltar, é só entrar de novo.' });
      setExcluirAberto(false);
      logout();
    } catch {
      toast({ title: 'Não foi possível pausar agora', description: 'Tente de novo.', variant: 'destructive' });
    } finally {
      setAlternativaOcupada(false);
    }
  };
  const desligarEmails = async () => {
    setAlternativaOcupada(true);
    try {
      await profileService.updateProfile({ notificationEmail: false });
      updateUser({ notificationEmail: false });
      setNotifications((n: any) => ({ ...n, email: false }));
      toast({ title: 'E-mails desligados ✅', description: 'Você não recebe mais avisos por e-mail. Dá para religar em Notificações.' });
      setExcluirAberto(false);
    } catch {
      toast({ title: 'Não foi possível desligar agora', variant: 'destructive' });
    } finally {
      setAlternativaOcupada(false);
    }
  };

  const handleDeleteAccount = async () => {
    // Texto sempre opcional (13/11/2026, a pedido do dono: excluir tem que ser
    // fácil). Antes "Outro motivo" exigia texto e a janela fechava com um aviso.
    setIsDeletingAccount(true);
    try {
      await profileService.deleteAccount({
        reasonCode: deleteReasonCode || undefined,
        reasonText: deleteReasonText.trim() || undefined,
      });
      toast({ title: 'Conta excluída', description: 'Sua conta foi removida.' });
      logout();
    } catch (error) {
      const info = getApiErrorInfo(error, { title: 'Erro ao excluir conta', description: 'Tente novamente.' });
      toast({ title: info.title, description: info.description, variant: 'destructive' });
    } finally {
      setIsDeletingAccount(false);
    }
  };

  // A aba vem da URL (?aba=security). Com #excluir-conta, rola até a Zona de
  // Perigo e pisca a borda — é o caminho que o suporte mais repete.
  const [parametrosUrl] = useSearchParams();
  const abaPedida = parametrosUrl.get('aba') || '';
  const [abaAtiva, setAbaAtiva] = useState(
    ['profile', 'privacy', 'notifications', 'security', 'suggestions'].includes(abaPedida) ? abaPedida : 'profile'
  );
  const zonaPerigoRef = useRef<HTMLDivElement | null>(null);
  const [destacarZonaPerigo, setDestacarZonaPerigo] = useState(false);
  // Mesmo atalho para a verificação em duas etapas (link vindo do Perfil).
  const duasEtapasRef = useRef<HTMLDivElement | null>(null);
  const [destacarDuasEtapas, setDestacarDuasEtapas] = useState(false);
  useEffect(() => {
    if (window.location.hash !== '#duas-etapas') return;
    setAbaAtiva('security');
    const t = window.setTimeout(() => {
      duasEtapasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setDestacarDuasEtapas(true);
      window.setTimeout(() => setDestacarDuasEtapas(false), 2600);
    }, 250);
    return () => window.clearTimeout(t);
  }, []);

  // Leva até "Pausar / Excluir conta" (aba Segurança) e destaca. Usado pelo link
  // #excluir-conta e pelo atalho fixo no fim da tela (13/11/2026: muita gente ia
  // ao suporte por não achar onde excluir).
  const irParaZonaDePerigo = useCallback(() => {
    setAbaAtiva('security');
    window.setTimeout(() => {
      zonaPerigoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setDestacarZonaPerigo(true);
      window.setTimeout(() => setDestacarZonaPerigo(false), 2600);
    }, 250);
  }, []);
  useEffect(() => {
    const conferir = () => { if (window.location.hash === '#excluir-conta') irParaZonaDePerigo(); };
    conferir();
    window.addEventListener('hashchange', conferir);
    return () => window.removeEventListener('hashchange', conferir);
  }, [irParaZonaDePerigo]);

  return (
    <div className="max-w-3xl mx-auto w-full">
      <h1 className="text-2xl font-bold mb-6">Configurações</h1>

      {/* Assinatura em destaque, fora das abas — é o que os usuários mais
          procuram aqui (status e cancelamento), e some se ficar dentro de uma aba. */}
      <div className="mb-6">
        <MySubscriptionCard />
      </div>

      <Tabs value={abaAtiva} onValueChange={setAbaAtiva} className="space-y-6">
        <TabsList className="grid h-auto w-full grid-cols-5">
          <TabsTrigger value="profile" className="flex-col gap-0.5 px-1 py-2 sm:flex-row sm:gap-2 sm:px-3">
            <User className="w-4 h-4" />
            <span className="text-[10px] sm:hidden">Perfil</span>
            <span className="hidden sm:inline">Perfil</span>
          </TabsTrigger>
          <TabsTrigger value="privacy" className="flex-col gap-0.5 px-1 py-2 sm:flex-row sm:gap-2 sm:px-3">
            <Eye className="w-4 h-4" />
            <span className="text-[10px] sm:hidden">Privacidade</span>
            <span className="hidden sm:inline">Privacidade</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="flex-col gap-0.5 px-1 py-2 sm:flex-row sm:gap-2 sm:px-3">
            <Bell className="w-4 h-4" />
            <span className="text-[10px] sm:hidden">Avisos</span>
            <span className="hidden sm:inline">Notificações</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="flex-col gap-0.5 px-1 py-2 sm:flex-row sm:gap-2 sm:px-3">
            <Shield className="w-4 h-4" />
            <span className="text-[10px] sm:hidden">Segurança</span>
            <span className="hidden sm:inline">Segurança</span>
          </TabsTrigger>
          <TabsTrigger value="suggestions" className="flex-col gap-0.5 px-1 py-2 sm:flex-row sm:gap-2 sm:px-3">
            <Lightbulb className="w-4 h-4" />
            <span className="text-[10px] sm:hidden">Dicas</span>
            <span className="hidden sm:inline">Sugestões</span>
          </TabsTrigger>
        </TabsList>

        {/* Profile Tab */}
        <TabsContent value="profile" className="space-y-4">

          {/* ── Sub-navegação Geral / Pessoal / Interesses / Mídia ── */}
          <div className="flex rounded-xl overflow-hidden border border-border">
            {(['geral', 'pessoal', 'interesses', 'midia'] as const).map((tab) => {
              const labels = { geral: 'Geral', pessoal: 'Pessoal', interesses: 'Interesses', midia: 'Mídia' };
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setProfileSubTab(tab)}
                  className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                    profileSubTab === tab
                      ? 'bg-primary text-white'
                      : 'bg-background text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {labels[tab]}
                </button>
              );
            })}
          </div>

          {/* ══════════════ GERAL ══════════════ */}
          {profileSubTab === 'geral' && (
            <div className="glass rounded-xl p-4 sm:p-6 space-y-5">

              {/* Foto */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Foto de Perfil</h3>
                <div className="flex items-center gap-4">
                  <Avatar className="w-20 h-20">
                    <AvatarImage src={user?.avatar} />
                    <AvatarFallback>{user?.name?.[0]}</AvatarFallback>
                  </Avatar>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      disabled={isUploading}
                      onClick={() => avatarFileInputRef.current?.click()}
                    >
                      <Camera className="w-4 h-4" />
                      {isUploading ? 'Enviando...' : 'Alterar Foto'}
                    </Button>
                    <p className="text-xs text-muted-foreground mt-2">JPG, PNG ou GIF · máx 5 MB</p>
                  </div>
                </div>
                <input
                  ref={avatarFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleChangeAvatar(file);
                    if (e.target) e.target.value = '';
                  }}
                />
              </div>

              <div className="border-t" />

              {/* Quem pode enviar mensagem — destacado aqui na edição do perfil,
                  além de continuar disponível na aba Privacidade. */}
              <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-semibold text-brand-pink">Quem pode te enviar mensagem</h3>
                </div>
                <p className="text-xs text-muted-foreground">Controle quem consegue iniciar uma conversa com você.</p>
                <Select
                  value={privacy.allowMessages}
                  onValueChange={(v) => setPrivacy({ ...privacy, allowMessages: v })}
                >
                  <SelectTrigger className="bg-background" aria-label="Quem pode te enviar mensagem">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="everyone">Todos</SelectItem>
                    <SelectItem value="matches">Apenas Matches</SelectItem>
                    <SelectItem value="friends">Apenas Amigos</SelectItem>
                    <SelectItem value="nobody">Ninguém</SelectItem>
                  </SelectContent>
                </Select>
                <ContactProfileFilter
                  enabled={privacy.blockOutsidePrefs}
                  selected={privacy.contactProfileTypes}
                  options={audienceOptions}
                  onEnabledChange={(enabled) => setPrivacy({ ...privacy, blockOutsidePrefs: enabled })}
                  onSelectionChange={(selected) => setPrivacy({ ...privacy, contactProfileTypes: selected })}
                />
                <p className="text-xs text-muted-foreground">{privacy.pedidosContato ? 'Desconhecidos chegam como pedido; vocês decidem.' : 'Contatos permitidos entram direto nas conversas.'}</p>
                <Button type="button" onClick={handleSaveProfile} disabled={isLoading} className="min-h-11 w-full">{isLoading ? 'Salvando...' : 'Salvar minhas preferências'}</Button>
              </div>

              <div className="border-t" />

              {/* Identidade */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Identidade</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="name">Nome</Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      {/* Tocar no campo já abre a troca: o campo cinza e travado
                          fazia a pessoa achar que o nome não mudava (e excluir a conta). */}
                      <Input
                        id="name"
                        value={profile.name}
                        readOnly
                        onClick={() => setNameReqOpen(true)}
                        className="pl-9 cursor-pointer"
                      />
                    </div>
                    {nameReqOpen ? (
                      <div className="space-y-2 rounded-lg border bg-secondary/30 p-3">
                        <p className="text-xs text-muted-foreground">Digite o novo nome. Ele vale na hora.</p>
                        <Input
                          value={nameReqValue}
                          onChange={(e) => setNameReqValue(e.target.value)}
                          placeholder="Novo nome"
                          maxLength={60}
                          className="h-12 sm:h-10"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" disabled={nameReqBusy || !nameReqValue.trim()} onClick={() => void handleRequestNameChange()}>
                            {nameReqBusy ? 'Salvando...' : 'Trocar nome'}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setNameReqOpen(false); setNameReqValue(''); }}>Cancelar</Button>
                        </div>
                      </div>
                    ) : (
                      <Button type="button" size="sm" variant="outline" className="h-9" onClick={() => setNameReqOpen(true)}>
                        Mudar nome
                      </Button>
                    )}
                    <p className="text-[11px] text-muted-foreground/70">
                      {isCoupleProfile ? 'É o nome do perfil do casal, que todo mundo vê. ' : ''}A troca vale na hora.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">E-mail</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        value={profile.email}
                        className="pl-9"
                        disabled
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Tipo de perfil</Label>
                    <Select
                      value={profile.gender}
                      onValueChange={(v) => setProfile({ ...profile, gender: v })}
                      disabled={!!user?.gender}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Como seu perfil será exibido" />
                      </SelectTrigger>
                      <SelectContent>
                        {audienceOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!!user?.gender && user?.isVerified && generoSituacao?.status !== 'pending' && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Seu perfil é verificado: se a troca de tipo for aprovada, ele perde a verificação e você precisa verificar de novo.
                      </p>
                    )}
                    {!!user?.gender && (
                      generoSituacao?.status === 'pending' ? (
                        <p className="text-xs text-amber-600">
                          Pedido em análise: mudar para <strong>"{generoSituacao.requestedGender}"</strong>. Você recebe a resposta nas notificações.
                        </p>
                      ) : generoAberto ? (
                        <div className="space-y-2 rounded-lg border bg-secondary/30 p-3">
                          <p className="text-xs text-muted-foreground">
                            A troca do tipo de perfil passa pela análise da equipe. Escolha o novo tipo e conte por que quer mudar.
                          </p>
                          <Select value={generoPedido} onValueChange={setGeneroPedido}>
                            <SelectTrigger><SelectValue placeholder="Novo tipo de perfil" /></SelectTrigger>
                            <SelectContent>
                              {audienceOptions.filter((o) => o.value !== user?.gender).map((option) => (
                                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Textarea
                            value={generoMotivo}
                            onChange={(e) => setGeneroMotivo(e.target.value)}
                            placeholder="Por que você quer mudar? (ex.: me cadastrei errado, agora somos um casal...)"
                            maxLength={500}
                            rows={3}
                          />
                          <div className="flex gap-2">
                            <Button size="sm" disabled={generoEnviando || !generoPedido || generoMotivo.trim().length < 10} onClick={() => void pedirTrocaDeGenero()}>
                              {generoEnviando ? 'Enviando...' : 'Enviar para análise'}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => { setGeneroAberto(false); setGeneroMotivo(''); setGeneroPedido(''); }}>Cancelar</Button>
                          </div>
                          {generoMotivo.trim().length > 0 && generoMotivo.trim().length < 10 && (
                            <p className="text-[11px] text-muted-foreground">Escreva pelo menos 10 letras.</p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {generoSituacao?.status === 'rejected' && (
                            <p className="text-xs text-muted-foreground">
                              Seu último pedido (para "{generoSituacao.requestedGender}") foi recusado{generoSituacao.reviewNote ? `: ${generoSituacao.reviewNote}` : '.'}
                            </p>
                          )}
                          <Button type="button" size="sm" variant="outline" className="h-auto min-h-9 whitespace-normal py-2 text-left" onClick={() => setGeneroAberto(true)}>
                            Cadastrou errado? Pedir mudança de tipo de perfil
                          </Button>
                        </div>
                      )
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Estado civil</Label>
                    <Select value={profile.maritalStatus} onValueChange={(v) => setProfile({ ...profile, maritalStatus: v })}>
                      <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Solteiro(a)">Solteiro(a)</SelectItem>
                        <SelectItem value="Namorando">Namorando</SelectItem>
                        <SelectItem value="Casado(a)">Casado(a)</SelectItem>
                        <SelectItem value="Separado(a)">Separado(a)</SelectItem>
                        <SelectItem value="Liberal">Liberal</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="border-t" />

              {/* Localização */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Localização</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="city">Cidade</Label>
                    <CitySearch
                      value={profile.city}
                      onChange={(val) => setProfile(prev => ({ ...prev, city: val }))}
                      onSelect={(city, state) => setProfile(prev => ({ ...prev, city, state }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">Estado (UF)</Label>
                    <Select
                      value={profile.state || ''}
                      onValueChange={(val) => setProfile((prev) => ({ ...prev, state: val }))}
                    >
                      <SelectTrigger id="state">
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].map((uf) => (
                          <SelectItem key={uf} value={uf}>{uf}</SelectItem>
                        ))}
                        {/* Portugal usa "PT" no lugar da UF (cidades de Portugal na mesma base). */}
                        <SelectItem value="PT">PT (Portugal)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="border-t" />

              {/* Status + Bio */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Apresentação</h3>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="status">Status <span className="text-xs text-muted-foreground font-normal">(frase curta exibida no card)</span></Label>
                    <Input
                      id="status"
                      value={profile.status}
                      onChange={(e) => setProfile({ ...profile, status: e.target.value })}
                      placeholder="Ex.: Casal discreto em busca de conexões..."
                      className="h-12 sm:h-10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bio">Descrição <span className="text-xs text-muted-foreground font-normal">(aparece no perfil completo)</span></Label>
                    <Textarea
                      id="bio"
                      value={profile.bio}
                      onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                      placeholder="Conte sobre vocês, o que buscam e o que oferecem..."
                      rows={5}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bioLink">Link da bio <span className="text-xs text-muted-foreground font-normal">(aparece como botão no seu perfil)</span></Label>
                    <Input
                      id="bioLink"
                      type="url"
                      inputMode="url"
                      value={profile.bioLink}
                      onChange={(e) => setProfile({ ...profile, bioLink: e.target.value })}
                      placeholder="instagram.com/seuperfil, onlyfans.com/..., seu site..."
                      className="h-12 sm:h-10"
                    />
                  </div>
                </div>
              </div>

            </div>
          )}

          {profileSubTab !== 'midia' && (
            <div className="mb-4"><VerificacaoPerfil onMudou={() => { authService.getMe().then((f) => { if (f) updateUser(f as any); }).catch(() => {}); }} /></div>
          )}

          {/* ══════════════ MÍDIA ══════════════ */}
          {profileSubTab === 'midia' && (
            <div className="glass rounded-xl p-4 sm:p-6 space-y-6">
              <AlertDialog open={fotoParaExcluir !== null} onOpenChange={(aberto) => { if (!aberto && !excluindoFoto) setFotoParaExcluir(null); }}>
                <AlertDialogContent className="max-w-[92vw] sm:max-w-md">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Excluir esta foto?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {fotoParaExcluir?.isMain
                        ? 'É a sua foto principal: o perfil fica sem foto até você escolher outra. Não dá para desfazer.'
                        : 'Ela sai do seu perfil e das postagens. Não dá para desfazer.'}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={excluindoFoto}>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      disabled={excluindoFoto}
                      onClick={(e) => { e.preventDefault(); void excluirFoto(); }}
                    >
                      {excluindoFoto ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Excluir'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              {/* Fotos públicas */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Fotos públicas</h3>
                <p className="text-xs text-muted-foreground mb-3">Aparecem no seu perfil para todos.</p>
                {photos.filter((p) => !p.isPrivate).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border/60 p-6 text-center text-sm text-muted-foreground">
                    <Camera className="mx-auto mb-2 h-6 w-6 opacity-60" />
                    Nenhuma foto pública ainda. Publique pelo feed para aparecerem aqui.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {photos.filter((p) => !p.isPrivate).map((p) => (
                      <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl">
                        <img src={resolveMediaUrl(p.url)} alt="" className="h-full w-full object-cover" />
                        {p.isMain && (
                          <span className="absolute left-1.5 top-1.5 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-primary-foreground">Principal</span>
                        )}
                        <button
                          type="button"
                          aria-label="Excluir foto"
                          onClick={() => setFotoParaExcluir({ id: p.id, isMain: p.isMain })}
                          className="absolute right-0 top-0 p-1"
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20">
                            <Trash2 className="h-4 w-4" />
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t" />

              {/* Fotos Privadas */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Fotos Privadas</h3>
                <p className="text-xs text-muted-foreground mb-3">Visíveis apenas para quem você autorizar.</p>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {photos.filter((p) => p.isPrivate).slice(0, 5).map((p) => (
                    <div key={p.id} className="relative aspect-square rounded-xl overflow-hidden">
                      <img src={resolveMediaUrl(p.url)} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        aria-label="Excluir foto"
                        onClick={() => setFotoParaExcluir({ id: p.id, isMain: p.isMain })}
                        className="absolute right-0 top-0 p-1"
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20">
                          <Trash2 className="h-4 w-4" />
                        </span>
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="aspect-square rounded-xl border-2 border-dashed border-primary/40 flex items-center justify-center hover:border-primary/70 hover:bg-primary/5 transition-colors disabled:opacity-50"
                    disabled={isUploading}
                    onClick={() => privateFileInputRef.current?.click()}
                  >
                    <Camera className="w-5 h-5 text-primary/60" />
                  </button>
                </div>
                <input
                  ref={privateFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadPrivate(file);
                    if (e.target) e.target.value = '';
                  }}
                />
              </div>

              <div className="border-t" />

              {/* Meus vídeos */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Meus vídeos</h3>
                <p className="text-xs text-muted-foreground mb-3">Vídeos que você publicou no seu perfil.</p>
                {loadingVideos ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando vídeos...
                  </div>
                ) : myVideos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border/60 p-6 text-center text-sm text-muted-foreground">
                    <Film className="mx-auto mb-2 h-6 w-6 opacity-60" />
                    Você ainda não publicou vídeos. Publique pelo feed para aparecerem aqui.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {myVideos.map((v) => (
                      <div key={v.id} className="group relative aspect-[9/16] overflow-hidden rounded-xl bg-black">
                        <video src={v.url} className="h-full w-full object-cover" preload="metadata" playsInline controls />
                        <button
                          type="button"
                          onClick={() => void handleDeleteVideo(v.id)}
                          disabled={deletingVideoId === v.id}
                          className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-destructive disabled:opacity-50"
                          aria-label="Remover vídeo"
                        >
                          {deletingVideoId === v.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ══════════════ PESSOAL ══════════════ */}
          {profileSubTab === 'pessoal' && (
            <div className="glass rounded-xl p-4 sm:p-6 space-y-5">

              {/* Toggle Pessoa 1 / Pessoa 2 (só para casais) */}
              {isCoupleProfile && (
                <div className="flex rounded-xl overflow-hidden border border-border">
                  {([1, 2] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProfilePerson(p)}
                      className={`flex-1 py-2.5 text-sm font-semibold transition-colors ${
                        profilePerson === p
                          ? 'bg-primary text-white'
                          : 'bg-background text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {/* Pessoa 1 não tem nome próprio (o nome do perfil é do casal):
                          mostrar o nome do perfil aqui parecia um campo editável. */}
                      {p === 1 ? rotulosDoCasal[0] : (profile.partnerName || rotulosDoCasal[1])}
                    </button>
                  ))}
                </div>
              )}

              {/* Nascimento */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Nascimento</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {(!isCoupleProfile || profilePerson === 1) && (
                    <div className="space-y-2">
                      <Label htmlFor="birthDate">{isCoupleProfile ? `Nascimento — ${rotulosDoCasal[0]}` : 'Data de nascimento'}</Label>
                      <div className="relative">
                        <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input
                          id="birthDate"
                          type="date"
                          value={profile.birthDate}
                          onChange={(e) => setProfile({ ...profile, birthDate: e.target.value })}
                          className="h-12 pl-9 sm:h-10"
                        />
                      </div>
                    </div>
                  )}
                  {isCoupleProfile && profilePerson === 2 && (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="partnerName">Nome — {rotulosDoCasal[1]}</Label>
                        <Input
                          id="partnerName"
                          value={profile.partnerName}
                          onChange={(e) => setProfile({ ...profile, partnerName: e.target.value })}
                          placeholder="Nome da pessoa 2"
                          className="h-12 sm:h-10"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="partnerBirthDate">Nascimento — {rotulosDoCasal[1]}</Label>
                        <div className="relative">
                          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          <Input
                            id="partnerBirthDate"
                            type="date"
                            value={profile.partnerBirthDate}
                            onChange={(e) => setProfile({ ...profile, partnerBirthDate: e.target.value })}
                            className="h-12 pl-9 sm:h-10"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="border-t" />

              {/* Características físicas — Pessoa 1 ou 2 */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Características físicas</h3>
                {(!isCoupleProfile || profilePerson === 1) ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Orientação Sexual</Label>
                      <Select value={profile.sexualOrientation} onValueChange={(v) => setProfile({ ...profile, sexualOrientation: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Heterossexual">Heterossexual</SelectItem>
                          <SelectItem value="Homossexual">Homossexual</SelectItem>
                          <SelectItem value="Bissexual">Bissexual</SelectItem>
                          <SelectItem value="Pansexual">Pansexual</SelectItem>
                          <SelectItem value="Assexual">Assexual</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Etnia</Label>
                      <Select value={profile.ethnicity} onValueChange={(v) => setProfile({ ...profile, ethnicity: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Branco">Branco</SelectItem>
                          <SelectItem value="Pardo">Pardo</SelectItem>
                          <SelectItem value="Preto">Preto</SelectItem>
                          <SelectItem value="Indígena">Indígena</SelectItem>
                          <SelectItem value="Amarelo">Amarelo</SelectItem>
                          <SelectItem value="Prefiro não informar">Prefiro não informar</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Cabelos</Label>
                      <Select value={profile.hair} onValueChange={(v) => setProfile({ ...profile, hair: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Pretos (lisos)','Pretos (cacheados)','Castanhos (lisos)','Castanhos (cacheados)','Loiros','Ruivos','Grisalhos','Careca'].map((h) => (
                            <SelectItem key={h} value={h}>{h}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Olhos</Label>
                      <Select value={profile.eyes} onValueChange={(v) => setProfile({ ...profile, eyes: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Castanhos','Azuis','Verdes','Pretos','Mel'].map((e) => (
                            <SelectItem key={e} value={e}>{e}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Altura</Label>
                      <Input value={profile.height} onChange={(e) => setProfile({ ...profile, height: e.target.value })} placeholder="Ex.: 1,78 m" className="h-12 sm:h-10" />
                    </div>
                    <div className="space-y-2">
                      <Label>Corpo</Label>
                      <Select value={profile.bodyType} onValueChange={(v) => setProfile({ ...profile, bodyType: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Atlético(a)','Magro(a)','Normal','Acima do peso','Plus size'].map((b) => (
                            <SelectItem key={b} value={b}>{b}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : (
                  /* Pessoa 2 */
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Orientação Sexual</Label>
                      <Select value={profile.partnerSexualOrientation} onValueChange={(v) => setProfile({ ...profile, partnerSexualOrientation: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Heterossexual">Heterossexual</SelectItem>
                          <SelectItem value="Homossexual">Homossexual</SelectItem>
                          <SelectItem value="Bissexual">Bissexual</SelectItem>
                          <SelectItem value="Pansexual">Pansexual</SelectItem>
                          <SelectItem value="Assexual">Assexual</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Etnia</Label>
                      <Select value={profile.partnerEthnicity} onValueChange={(v) => setProfile({ ...profile, partnerEthnicity: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Branco">Branco</SelectItem>
                          <SelectItem value="Pardo">Pardo</SelectItem>
                          <SelectItem value="Preto">Preto</SelectItem>
                          <SelectItem value="Indígena">Indígena</SelectItem>
                          <SelectItem value="Amarelo">Amarelo</SelectItem>
                          <SelectItem value="Prefiro não informar">Prefiro não informar</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Cabelos</Label>
                      <Select value={profile.partnerHair} onValueChange={(v) => setProfile({ ...profile, partnerHair: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Pretos (lisos)','Pretos (cacheados)','Castanhos (lisos)','Castanhos (cacheados)','Loiros','Ruivos','Grisalhos','Careca'].map((h) => (
                            <SelectItem key={h} value={h}>{h}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Olhos</Label>
                      <Select value={profile.partnerEyes} onValueChange={(v) => setProfile({ ...profile, partnerEyes: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Castanhos','Azuis','Verdes','Pretos','Mel'].map((e) => (
                            <SelectItem key={e} value={e}>{e}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Altura</Label>
                      <Input value={profile.partnerHeight} onChange={(e) => setProfile({ ...profile, partnerHeight: e.target.value })} placeholder="Ex.: 1,65 m" className="h-12 sm:h-10" />
                    </div>
                    <div className="space-y-2">
                      <Label>Corpo</Label>
                      <Select value={profile.partnerBodyType} onValueChange={(v) => setProfile({ ...profile, partnerBodyType: v })}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {['Atlético(a)','Magro(a)','Normal','Acima do peso','Plus size'].map((b) => (
                            <SelectItem key={b} value={b}>{b}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>

              {/* Estilo de vida — só na Pessoa 1 */}
              {(!isCoupleProfile || profilePerson === 1) && (
                <>
                  <div className="border-t" />
                  <div>
                    <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Estilo de vida</h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Profissão</Label>
                        <Input value={profile.profession} onChange={(e) => setProfile({ ...profile, profession: e.target.value })} placeholder="Ex.: Empresário(a), Estudante..." className="h-12 sm:h-10" />
                      </div>
                      <div className="space-y-2">
                        <Label>Signo</Label>
                        <Select value={profile.zodiacSign} onValueChange={(v) => setProfile({ ...profile, zodiacSign: v })}>
                          <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>
                            {['Áries','Touro','Gêmeos','Câncer','Leão','Virgem','Libra','Escorpião','Sagitário','Capricórnio','Aquário','Peixes'].map((s) => (
                              <SelectItem key={s} value={s}>{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Fuma</Label>
                        <Select value={profile.smokes} onValueChange={(v) => setProfile({ ...profile, smokes: v })}>
                          <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Não">Não</SelectItem>
                            <SelectItem value="Socialmente">Socialmente</SelectItem>
                            <SelectItem value="Sim">Sim</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Bebe</Label>
                        <Select value={profile.drinks} onValueChange={(v) => setProfile({ ...profile, drinks: v })}>
                          <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Não">Não</SelectItem>
                            <SelectItem value="Socialmente">Socialmente</SelectItem>
                            <SelectItem value="Sim">Sim</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </>
              )}

            </div>
          )}

          {/* ══════════════ INTERESSES ══════════════ */}
          {profileSubTab === 'interesses' && (
            <div className="glass rounded-xl p-4 sm:p-6 space-y-6">

              {/* Perfis que busca */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Perfis que você quer encontrar</h3>
                  <span className="text-xs text-muted-foreground">{profile.lookingFor.length} selecionado(s)</span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {audienceOptions.map((option) => {
                    const checked = profile.lookingFor.includes(option.value);
                    return (
                      <label key={option.value} className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${checked ? 'border-primary bg-primary/8' : 'border-border hover:border-primary/30'}`}>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            const next = !!v;
                            setProfile((prev) => ({
                              ...prev,
                              lookingFor: next
                                ? Array.from(new Set([...prev.lookingFor, option.value]))
                                : prev.lookingFor.filter((x) => x !== option.value),
                            }));
                          }}
                        />
                        <div className="space-y-0.5">
                          <span className="text-sm font-medium">{option.label}</span>
                          <p className="text-xs text-muted-foreground">{option.hint}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="border-t" />

              {/* Fetiches */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Fetiches</h3>
                  <span className="text-xs text-muted-foreground">{profile.fetiches.length} selecionado(s)</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FETICHE_OPTIONS.map((fetiche) => {
                    const checked = profile.fetiches.includes(fetiche);
                    return (
                      <label key={fetiche} className={`flex items-center gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${checked ? 'border-primary bg-primary/8' : 'border-border hover:border-primary/30'}`}>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            const next = !!v;
                            setProfile((prev) => ({
                              ...prev,
                              fetiches: next
                                ? Array.from(new Set([...prev.fetiches, fetiche]))
                                : prev.fetiches.filter((x) => x !== fetiche),
                            }));
                          }}
                        />
                        <span className="text-sm">{fetiche}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="border-t" />

              {/* O que buscam */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">O que vocês buscam</h3>
                  <span className="text-xs text-muted-foreground">{profile.intentions.length} selecionado(s)</span>
                </div>
                <p className="text-xs text-muted-foreground">Aparece como ícones nos cards e ativa filtros na busca.</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {INTENTION_OPTIONS.map((opt) => {
                    const checked = profile.intentions.includes(opt.value);
                    return (
                      <label key={opt.value} className={`flex items-center gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${checked ? 'border-primary bg-primary/8' : 'border-border hover:border-primary/30'}`}>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            const next = !!v;
                            setProfile((prev) => ({
                              ...prev,
                              intentions: next
                                ? Array.from(new Set([...prev.intentions, opt.value]))
                                : prev.intentions.filter((x) => x !== opt.value),
                            }));
                          }}
                        />
                        <span className="text-sm">{opt.emoji} {opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="border-t" />

              {/* Disponibilidade */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Disponibilidade para encontro</h3>
                </div>
                <p className="text-xs text-muted-foreground">Badge ⚡ nos cards da busca e no modo "Encontro Hoje". Expira automaticamente.</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([
                    { value: '',            label: 'Não definida',        emoji: '—',  hint: 'Não aparece em filtros especiais' },
                    { value: 'now',         label: 'Disponível hoje',     emoji: '⚡', hint: 'Badge verde · expira em 24h' },
                    { value: 'week',        label: 'Esta semana',         emoji: '📅', hint: 'Badge laranja · expira em 7 dias' },
                    { value: 'month',       label: 'Este mês',            emoji: '🗓️', hint: 'Badge roxo · expira em 30 dias' },
                    { value: 'online_only', label: 'Só online',           emoji: '💬', hint: 'Disponível apenas online / sexting' },
                    { value: 'not_looking', label: 'Não estou buscando',  emoji: '🔒', hint: 'Sinaliza que não quer encontros agora' },
                  ] as const).map((opt) => (
                    <label key={opt.value} className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${profile.availabilityStatus === opt.value ? 'border-primary bg-primary/8' : 'border-border hover:border-primary/30'}`}>
                      <input
                        type="radio"
                        name="availabilityStatus"
                        value={opt.value}
                        checked={profile.availabilityStatus === opt.value}
                        onChange={() => setProfile({ ...profile, availabilityStatus: opt.value })}
                        className="mt-0.5 accent-primary"
                      />
                      <div>
                        <p className="text-sm font-medium">{opt.emoji} {opt.label}</p>
                        <p className="text-xs text-muted-foreground">{opt.hint}</p>
                      </div>
                    </label>
                  ))}
                </div>
                {profile.availabilityStatus && profile.availabilityStatus !== 'not_looking' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="meetingTagline" className="text-xs font-medium">Seu convite (aparece nos cards da busca)</Label>
                    <Input
                      id="meetingTagline"
                      value={profile.meetingTagline}
                      onChange={(e) => setProfile({ ...profile, meetingTagline: e.target.value.slice(0, 100) })}
                      placeholder='Ex.: "Buscamos casal para soft swing em Fortaleza 😈"'
                      maxLength={100}
                      className="h-12 sm:h-10"
                    />
                    <p className="text-right text-xs text-muted-foreground">{profile.meetingTagline.length}/100</p>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* Botão Salvar (some na aba Mídia, que salva automaticamente). Fica
              grudado na tela, acima da barra de baixo, só quando há mudança sem
              salvar; sem mudança, fica no fim da página e não cobre o conteúdo. */}
          {profileSubTab !== 'midia' && (
            <div className={cn(
              '-mx-1 mt-2 rounded-xl border border-border/60 bg-background/95 p-2',
              perfilAlterado && 'sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30 backdrop-blur md:bottom-4'
            )}>
              <Button
                onClick={handleSaveProfile}
                className="w-full gap-2 bg-gradient-primary hover:opacity-90"
                disabled={isLoading}
              >
                {isLoading ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </div>
          )}

        </TabsContent>

        {/* Privacy Tab */}
        <TabsContent value="privacy" className="space-y-6">
          <div className="glass rounded-xl p-4 sm:p-6 space-y-6">
            <h3 className="font-semibold">Visibilidade do Perfil</h3>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Perfil Público</p>
                <p className="text-sm text-muted-foreground">Permitir que outros vejam seu perfil</p>
              </div>
              <Switch
                checked={privacy.profilePublic}
                onCheckedChange={(v) => setPrivacy({ ...privacy, profilePublic: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Mostrar Status Online</p>
                <p className="text-sm text-muted-foreground">Outros podem ver quando você está online</p>
              </div>
              <Switch
                checked={privacy.showOnline}
                onCheckedChange={(v) => setPrivacy({ ...privacy, showOnline: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Mostrar Última Visita</p>
                <p className="text-sm text-muted-foreground">Exibir quando esteve online por último</p>
              </div>
              <Switch
                checked={privacy.showLastSeen}
                onCheckedChange={(v) => setPrivacy({ ...privacy, showLastSeen: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Mostrar Distância</p>
                <p className="text-sm text-muted-foreground">Exibir distância para outros usuários</p>
              </div>
              <Switch
                checked={privacy.showDistance}
                onCheckedChange={(v) => setPrivacy({ ...privacy, showDistance: v })}
              />
            </div>
          </div>

          <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">Quem pode enviar mensagens</h3>
            <Select
              value={privacy.allowMessages}
              onValueChange={(v) => setPrivacy({ ...privacy, allowMessages: v })}
            >
              <SelectTrigger aria-label="Quem pode enviar mensagens">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="everyone">Todos</SelectItem>
                <SelectItem value="matches">Apenas Matches</SelectItem>
                <SelectItem value="friends">Apenas Amigos</SelectItem>
                <SelectItem value="nobody">Ninguém</SelectItem>
              </SelectContent>
            </Select>

            <ContactProfileFilter
              enabled={privacy.blockOutsidePrefs}
              selected={privacy.contactProfileTypes}
              options={audienceOptions}
              onEnabledChange={(enabled) => setPrivacy({ ...privacy, blockOutsidePrefs: enabled })}
              onSelectionChange={(selected) => setPrivacy({ ...privacy, contactProfileTypes: selected })}
            />

            {/* Avisos do Radar: dá para não receber nenhum. */}
            <div className="flex items-start justify-between gap-4 pt-2 border-t border-border/50">
              <div>
                <p className="font-medium">Receber avisos do Radar</p>
                <SaibaMais resumo="Mensagens de quem ativou o Radar perto de você.">
                  Quando alguém perto de você ativa o Radar, o aviso chega como pedido de contato no Chat (no máximo 1 por dia). Desligando, você não recebe mais nenhum.
                </SaibaMais>
              </div>
              <Switch
                checked={privacy.radarRecebe}
                onCheckedChange={(v) => setPrivacy({ ...privacy, radarRecebe: v })}
              />
            </div>

            {/* Pedidos de contato: quem não é dos tipos marcados cai em "Pedidos". */}
            <div className="space-y-3 pt-2 border-t border-border/50">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium">Pedidos de contato</p>
                  <SaibaMais resumo="Desconhecidos chegam como pedido, e vocês decidem.">
                    Mensagem de quem você ainda não conhece cai em "Pedidos de contato", e não nas suas conversas, até você aceitar. Quem você curtiu ou é seu amigo vai sempre direto.
                  </SaibaMais>
                </div>
                <Switch
                  checked={privacy.pedidosContato}
                  onCheckedChange={(v) => setPrivacy({ ...privacy, pedidosContato: v })}
                />
              </div>
              {privacy.pedidosContato && (
                <div>
                  <p className="mb-2 text-sm font-medium">Vão direto para as conversas:</p>
                  <div className="flex flex-wrap gap-2">
                    {([['mulher', 'Mulheres'], ['casal', 'Casais'], ['homem', 'Homens'], ['outros', 'Outros perfis']] as const).map(([k, rotulo]) => {
                      const marcado = privacy.pedidosDireto.includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={marcado}
                          onClick={() => setPrivacy({
                            ...privacy,
                            pedidosDireto: marcado ? privacy.pedidosDireto.filter((x) => x !== k) : [...privacy.pedidosDireto, k],
                          })}
                          className={cn(
                            'min-h-[36px] rounded-full border px-3.5 text-sm font-medium transition-colors',
                            marcado ? 'border-primary bg-primary/10 text-brand-pink' : 'border-border text-muted-foreground'
                          )}
                        >
                          {marcado ? '✓ ' : ''}{rotulo}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Os outros tipos de perfil chegam como pedido.</p>
                </div>
              )}
            </div>
          </div>

          <div className="glass rounded-xl p-4 sm:p-6">
            <BloqueadosLista />
          </div>

          <div className="glass rounded-xl p-4 sm:p-6">
            <StoriesOcultosLista />
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={handleSaveProfile} disabled={isLoading}>
              {isLoading ? 'Salvando...' : 'Salvar privacidade'}
            </Button>
          </div>
        </TabsContent>

        {/* Notifications Tab */}
        <TabsContent value="notifications" className="space-y-6">
          <div className="glass rounded-xl p-4 sm:p-6 space-y-6">
            <h3 className="font-semibold">Notificações no App</h3>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Curtidas</p>
                <p className="text-sm text-muted-foreground">Quando alguém curtir seu perfil</p>
              </div>
              <Switch
                checked={notifications.likes}
                onCheckedChange={(v) => setNotifications({ ...notifications, likes: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Matches</p>
                <p className="text-sm text-muted-foreground">Quando você der match com alguém</p>
              </div>
              <Switch
                checked={notifications.matches}
                onCheckedChange={(v) => setNotifications({ ...notifications, matches: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Mensagens</p>
                <p className="text-sm text-muted-foreground">Quando receber novas mensagens</p>
              </div>
              <Switch
                checked={notifications.messages}
                onCheckedChange={(v) => setNotifications({ ...notifications, messages: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Visitas ao Perfil</p>
                <p className="text-sm text-muted-foreground">Quando alguém visitar seu perfil</p>
              </div>
              <Switch
                checked={notifications.visits}
                onCheckedChange={(v) => setNotifications({ ...notifications, visits: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Novos perfis na minha região</p>
                <p className="text-sm text-muted-foreground">Um aviso à noite quando entrar gente nova perto de você que combina com o que você procura (no máximo 4 por semana)</p>
              </div>
              <Switch
                checked={notifications.regiao}
                onCheckedChange={(v) => setNotifications({ ...notifications, regiao: v })}
              />
            </div>
          </div>

          {/* Appearance */}
          <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">Aparência</h3>
            <p className="text-sm text-muted-foreground">Escolha como o NoSigilo aparece para você.</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all ${
                  theme === 'light'
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
                  <Sun className="h-5 w-5 text-amber-500" />
                </div>
                <span className="text-sm font-medium">Claro</span>
                {theme === 'light' && (
                  <span className="text-[10px] font-semibold text-brand-pink">Ativo</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all ${
                  theme === 'dark'
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800">
                  <Moon className="h-5 w-5 text-slate-300" />
                </div>
                <span className="text-sm font-medium">Escuro</span>
                {theme === 'dark' && (
                  <span className="text-[10px] font-semibold text-brand-pink">Ativo</span>
                )}
              </button>
            </div>
          </div>

          <div className="glass rounded-xl p-4 sm:p-6 space-y-6">
            <h3 className="font-semibold">Notificações Externas</h3>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">E-mail</p>
                <p className="text-sm text-muted-foreground">Receber resumos por e-mail</p>
              </div>
              <Switch
                checked={notifications.email}
                onCheckedChange={(v) => setNotifications({ ...notifications, email: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Push</p>
                <p className="text-sm text-muted-foreground">
                  Avisos no celular instalado como app para novas mensagens e matches
                </p>
              </div>
              <Switch
                checked={notifications.push}
                onCheckedChange={(v) => setNotifications({ ...notifications, push: v })}
                disabled={isLoadingPushState}
              />
            </div>

            <div className="border-t pt-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#229ED9]/15 text-xl">
                    ✈️
                  </div>
                  <div>
                    <p className="font-medium">Telegram</p>
                    <p className="text-sm text-muted-foreground">
                      Receba notificações de radar e matches direto no seu Telegram
                    </p>
                    {hasTelegram && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-500">
                        ✓ Conectado
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  {hasTelegram ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={telegramTesting}
                        onClick={async () => {
                          setTelegramTesting(true);
                          try {
                            await profileService.testTelegram();
                            toast({ title: '✅ Mensagem de teste enviada', description: 'Confira seu Telegram.' });
                          } catch (error) {
                            const info = getApiErrorInfo(error, { title: 'Erro ao enviar teste', description: 'Tente novamente.' });
                            toast({ title: info.title, description: info.description, variant: 'destructive' });
                          } finally {
                            setTelegramTesting(false);
                          }
                        }}
                      >
                        {telegramTesting ? 'Enviando...' : 'Testar'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={telegramLoading}
                        onClick={async () => {
                          setTelegramLoading(true);
                          try {
                            await profileService.disconnectTelegram();
                            updateUser({ ...(user as any), telegramChatId: null });
                            toast({ title: 'Telegram desconectado' });
                          } catch {
                            toast({ title: 'Erro ao desconectar', variant: 'destructive' });
                          } finally {
                            setTelegramLoading(false);
                          }
                        }}
                      >
                        Desconectar
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      className="bg-[#229ED9] hover:bg-[#1a8bc4] text-white"
                      disabled={telegramLoading}
                      onClick={async () => {
                        setTelegramLoading(true);
                        try {
                          const { url } = await profileService.generateTelegramLink();
                          window.open(url, '_blank');
                          toast({ title: 'Abrindo Telegram...', description: 'Clique em Iniciar no bot para conectar sua conta.' });
                          // Detecta conexão quando o usuário volta para a aba
                          const onVisible = async () => {
                            if (document.hidden) return;
                            document.removeEventListener('visibilitychange', onVisible);
                            try {
                              const me = await authService.getMe();
                              if (me?.telegramChatId) {
                                updateUser({ telegramChatId: me.telegramChatId });
                                toast({ title: '✅ Telegram conectado!', description: 'Você receberá notificações de match e radar direto no Telegram.' });
                              }
                            } catch {}
                          };
                          document.addEventListener('visibilitychange', onVisible);
                          setTimeout(() => document.removeEventListener('visibilitychange', onVisible), 5 * 60 * 1000);
                        } catch {
                          toast({ title: 'Erro ao gerar link', variant: 'destructive' });
                        } finally {
                          setTelegramLoading(false);
                        }
                      }}
                    >
                      Conectar Telegram
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              onClick={handleSaveNotifications}
              className="w-full sm:w-auto bg-gradient-primary hover:opacity-90"
              disabled={isLoading}
            >
              {isLoading ? 'Salvando...' : 'Salvar preferências'}
            </Button>
          </div>
        </TabsContent>

        {/* Security Tab */}
        <TabsContent value="security" className="space-y-6">
          {user?.email && <TrocarEmail emailAtual={String(user.email)} />}

          {user?.email && (
            <div
              id="duas-etapas"
              ref={duasEtapasRef}
              className={cn(
                'scroll-mt-24 rounded-xl transition-shadow',
                destacarDuasEtapas && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
              )}
            >
              <VerificacaoDuasEtapas email={String(user.email)} />
            </div>
          )}

          {user?.officialAmbassadorSince && (
            <div className="glass flex items-start justify-between gap-4 rounded-xl p-4 sm:p-6">
              <div>
                <h3 className="font-semibold">👑 Selo de Embaixador Oficial</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Mostra no seu perfil que você é Embaixador Oficial e te dá destaque na busca. Se preferir discrição, esconda o selo — o Premium e o suporte prioritário continuam.
                </p>
              </div>
              <Switch
                checked={!user.officialAmbassadorHidden}
                onCheckedChange={async (mostrar) => {
                  try {
                    await promoterService.visibilidadeEmbaixador(!mostrar);
                    updateUser({ officialAmbassadorHidden: !mostrar });
                    toast({ title: mostrar ? 'Selo visível no seu perfil' : 'Selo escondido' });
                  } catch {
                    toast({ title: 'Não foi possível salvar', variant: 'destructive' });
                  }
                }}
                aria-label="Mostrar selo de Embaixador Oficial"
              />
            </div>
          )}

          <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="font-semibold">Convites e padrinhos</h3>
                <p className="text-sm text-muted-foreground">
                  O acesso ao NoSigilo acontece por indicação. Gere links únicos e aprove apenas quem você realmente quer trazer para a rede.
                </p>
              </div>
              <NavLink to="/invites" className="w-full sm:w-auto">
                <Button type="button" className="w-full bg-gradient-primary hover:opacity-90 gap-2">
                  <UserPlus className="w-4 h-4" />
                  Abrir Gerar/Gerenciar convites
                </Button>
              </NavLink>
            </div>

            {user?.invitedBy ? (
              <div className="rounded-xl border bg-secondary/30 p-4 text-sm">
                Você entrou por convite de <NomePerfil id={user.invitedBy.id} nome={user.invitedBy.name} className="font-semibold" />.
              </div>
            ) : null}

            <div className="rounded-xl border bg-secondary/20 p-4 text-sm text-muted-foreground">
              Use a tela exclusiva de convites para gerar links, aprovar novos cadastros, negar acessos e acompanhar quem entrou por sua indicação.
            </div>
          </div>

          <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">Alterar Senha</h3>

            <div className="space-y-4">
              {/* Senha atual */}
              <div className="space-y-2">
                <Label>Senha Atual</Label>
                <div className="relative">
                  <Input
                    type={showPasswords.current ? 'text' : 'password'}
                    placeholder="Sua senha atual"
                    value={passwords.current}
                    onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
                    className="h-12 pr-10 sm:h-10"
                  />
                  <button type="button" className="absolute -right-0.5 top-1/2 -translate-y-1/2 p-3.5 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPasswords((s) => ({ ...s, current: !s.current }))}
                    aria-label={showPasswords.current ? 'Ocultar senha atual' : 'Mostrar senha atual'}>
                    {showPasswords.current ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Nova senha */}
              <div className="space-y-2">
                <Label>Nova Senha</Label>
                <div className="relative">
                  <Input
                    type={showPasswords.newPass ? 'text' : 'password'}
                    placeholder="Mínimo 6 caracteres"
                    value={passwords.newPass}
                    onChange={(e) => setPasswords((p) => ({ ...p, newPass: e.target.value }))}
                    className={`h-12 pr-10 sm:h-10 ${passwords.newPass && passwords.newPass.length < 6 ? 'border-destructive' : ''}`}
                  />
                  <button type="button" className="absolute -right-0.5 top-1/2 -translate-y-1/2 p-3.5 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPasswords((s) => ({ ...s, newPass: !s.newPass }))}
                    aria-label={showPasswords.newPass ? 'Ocultar nova senha' : 'Mostrar nova senha'}>
                    {showPasswords.newPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {passwords.newPass && passwords.newPass.length < 6 && (
                  <p className="text-xs text-destructive">Mínimo 6 caracteres</p>
                )}
              </div>

              {/* Confirmar nova senha */}
              <div className="space-y-2">
                <Label>Confirmar Nova Senha</Label>
                <div className="relative">
                  <Input
                    type={showPasswords.confirm ? 'text' : 'password'}
                    placeholder="Repita a nova senha"
                    value={passwords.confirm}
                    onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
                    className={`h-12 pr-10 sm:h-10 ${passwords.confirm && passwords.confirm !== passwords.newPass ? 'border-destructive' : passwords.confirm && passwords.confirm === passwords.newPass ? 'border-success' : ''}`}
                  />
                  <button type="button" className="absolute -right-0.5 top-1/2 -translate-y-1/2 p-3.5 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPasswords((s) => ({ ...s, confirm: !s.confirm }))}
                    aria-label={showPasswords.confirm ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}>
                    {showPasswords.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {passwords.confirm && passwords.confirm !== passwords.newPass && (
                  <p className="text-xs text-destructive">As senhas não coincidem</p>
                )}
                {passwords.confirm && passwords.confirm === passwords.newPass && passwords.newPass.length >= 6 && (
                  <p className="text-xs text-success">Senhas coincidem ✓</p>
                )}
              </div>

              <Button
                variant="outline"
                onClick={() => void handleChangePassword()}
                disabled={isChangingPassword || !passwords.current || !passwords.newPass || !passwords.confirm}
              >
                {isChangingPassword ? 'Alterando...' : 'Alterar Senha'}
              </Button>
            </div>
          </div>

          <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">Sessões Ativas</h3>
            <p className="text-sm text-muted-foreground">
              Você está logado neste dispositivo. Clique abaixo para sair de todas as sessões.
            </p>
            <Button variant="outline" onClick={logout} className="gap-2">
              <LogOut className="w-4 h-4" />
              Sair de Todas as Sessões
            </Button>
          </div>

          {/* LGPD: cópia dos dados da conta */}
          <div className="glass rounded-xl p-4 sm:p-6 space-y-3">
            <h3 className="font-semibold flex items-center gap-2">
              <Download className="w-5 h-5 text-primary" />
              Seus dados
            </h3>
            <SaibaMais resumo="Baixe uma cópia de tudo que está na sua conta.">
              Perfil, fotos e vídeos (com links), posts, stories, contos, comentários, curtidas, mensagens que você enviou,
              compras e comissões. É um arquivo .json, que abre em qualquer editor de texto.
            </SaibaMais>
            <Button
              variant="outline"
              className="gap-2 min-h-[44px]"
              disabled={baixandoDados}
              onClick={async () => {
                setBaixandoDados(true);
                try {
                  await profileService.baixarMeusDados();
                  toast({ title: 'Arquivo baixado ✅', description: 'Os links das fotos privadas valem por 24 horas.' });
                } catch (e: any) {
                  const status = e?.response?.status;
                  toast({
                    title: 'Não foi possível baixar',
                    description: status === 429 ? 'Aguarde um minuto para baixar de novo.' : 'Tente novamente em instantes.',
                    variant: 'destructive',
                  });
                } finally {
                  setBaixandoDados(false);
                }
              }}
            >
              {baixandoDados ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {baixandoDados ? 'Preparando...' : 'Baixar meus dados'}
            </Button>
          </div>

          <div
            id="excluir-conta"
            ref={zonaPerigoRef}
            className={cn(
              'glass rounded-xl p-4 sm:p-6 space-y-6 border border-destructive/20 scroll-mt-24 transition-shadow',
              destacarZonaPerigo && 'ring-2 ring-destructive ring-offset-2 ring-offset-background'
            )}
          >
            <h3 className="font-semibold text-destructive">Zona de Perigo</h3>

            {/* Deactivate profile */}
            <div className="space-y-3 pb-5 border-b border-border/50">
              <div>
                <p className="font-medium">Desativar perfil</p>
                <SaibaMais className="mt-1" resumo="Esconde o perfil sem apagar nada.">
                  Seu perfil ficará oculto para outros usuários enquanto estiver desativado. Suas conversas, fotos e dados são preservados. Para reativar, basta fazer login novamente.
                </SaibaMais>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="gap-2 border-orange-400/40 text-orange-600 hover:bg-orange-50 hover:text-orange-700"
                    disabled={isDeactivating}
                  >
                    <EyeOff className="w-4 h-4" />
                    {isDeactivating ? 'Desativando...' : 'Desativar Perfil'}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Desativar seu perfil?</AlertDialogTitle>
                    <AlertDialogDescription className="space-y-2">
                      <span className="block">Enquanto desativado, seu perfil:</span>
                      <ul className="list-disc list-inside space-y-1 text-sm">
                        <li>Não aparece nas buscas e no feed de outros usuários</li>
                        <li>Não recebe novas mensagens</li>
                        <li>Tem fotos e dados preservados</li>
                      </ul>
                      <span className="block mt-2 font-medium text-foreground">Para reativar, basta fazer login novamente.</span>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeactivateProfile}
                      className="bg-orange-500 hover:bg-orange-600 text-white"
                    >
                      Sim, desativar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            {/* Delete account */}
            <div className="space-y-3">
              <div>
                <p className="font-medium">Excluir conta</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Sua conta e seus dados são apagados de vez: perfil, fotos e vídeos, posts, stories, mensagens que você enviou, comentários, curtidas e localização. Ficam só os registros de pagamento que a lei obriga a guardar. Essa ação não pode ser desfeita. Se quiser uma cópia, baixe seus dados antes.
                </p>
              </div>
              <AlertDialog open={excluirAberto} onOpenChange={setExcluirAberto}>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    className="gap-2"
                    disabled={isDeletingAccount}
                  >
                    <Trash2 className="w-4 h-4" />
                    {isDeletingAccount ? 'Excluindo...' : 'Excluir Minha Conta'}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Excluir sua conta?</AlertDialogTitle>
                    <AlertDialogDescription className="space-y-2">
                      <span className="block">Esta ação é definitiva:</span>
                      <ul className="list-disc list-inside space-y-1 text-sm">
                        <li>Seu perfil, fotos, vídeos, posts, stories e mensagens enviadas são apagados</li>
                        <li>Seu perfil some de buscas, feed e chat</li>
                        <li>Você não consegue mais entrar nessa conta, nem com Google</li>
                      </ul>
                      <span className="block mt-2 font-medium text-foreground">Não é possível desfazer nem recuperar depois.</span>
                    </AlertDialogDescription>
                  </AlertDialogHeader>

                  {/* A Casa antes de excluir (08/12/2026, pedido do dono). */}
                  <ConhecaACasa onConhecer={() => { setExcluirAberto(false); navigate('/casa'); }} />

                  {/* Motivo da saída — opcional, mas ajuda a melhorar a plataforma */}
                  <div className="space-y-2 border-t pt-4">
                    <p className="text-sm font-medium">
                      Antes de ir, o que te fez sair? <span className="font-normal text-muted-foreground">(opcional)</span>
                    </p>
                    <div className="space-y-1">
                      {ACCOUNT_DELETION_REASONS.map((r) => (
                        <label
                          key={r.code}
                          className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-secondary/60"
                        >
                          <input
                            type="radio"
                            name="delete-reason"
                            className="accent-destructive"
                            checked={deleteReasonCode === r.code}
                            onChange={() => setDeleteReasonCode(r.code)}
                          />
                          <span>{r.label}</span>
                        </label>
                      ))}
                    </div>
                    {/* Alternativa ao "excluir" conforme o motivo escolhido. */}
                    {['temporary_break', 'privacy_concern', 'fear_exposed', 'partner_quit'].includes(deleteReasonCode) && (
                      <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
                        <p className="text-sm font-semibold">⏸ Prefere só pausar?</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Seu perfil some para todo mundo (busca, feed, chat) e nada é apagado: fotos, conversas e assinatura ficam guardadas. Para voltar, é só entrar de novo.
                        </p>
                        <Button type="button" size="sm" disabled={alternativaOcupada} onClick={() => void pausarConta()} className="mt-2 bg-sky-600 text-white hover:bg-sky-700">
                          Pausar minha conta
                        </Button>
                      </div>
                    )}
                    {deleteReasonCode === 'too_many_emails' && (
                      <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
                        <p className="text-sm font-semibold">📭 Dá para só desligar os e-mails</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">Você para de receber avisos por e-mail e continua com a conta.</p>
                        <Button type="button" size="sm" disabled={alternativaOcupada} onClick={() => void desligarEmails()} className="mt-2 bg-sky-600 text-white hover:bg-sky-700">
                          Desligar e-mails
                        </Button>
                      </div>
                    )}
                    {deleteReasonCode === 'wrong_signup' && (
                      <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
                        <p className="text-sm font-semibold">✏️ Dá para corrigir sem excluir</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">Trocar o nome vale na hora. O tipo de perfil você pede ali mesmo, em Perfil › Identidade.</p>
                        <Button type="button" size="sm" onClick={() => { setExcluirAberto(false); setAbaAtiva('profile'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="mt-2 bg-sky-600 text-white hover:bg-sky-700">
                          Corrigir meu perfil
                        </Button>
                      </div>
                    )}
                    {['no_one_in_region', 'few_active_users'].includes(deleteReasonCode) && <ComunidadeCrescendo />}
                    {['no_one_in_region', 'few_active_users'].includes(deleteReasonCode) && (
                      <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
                        <p className="text-sm font-semibold">📍 Já olhou o estado todo?</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">Na Busca, escolha o raio "Qualquer" para ver todos os perfis do seu estado, não só da sua cidade.</p>
                        <Button type="button" size="sm" onClick={() => { setExcluirAberto(false); navigate('/search'); }} className="mt-2 bg-sky-600 text-white hover:bg-sky-700">
                          Ver perfis do meu estado
                        </Button>
                      </div>
                    )}
                    {deleteReasonCode ? (
                      <>
                        <p className="text-sm font-medium">
                          {PERGUNTA_POR_MOTIVO[deleteReasonCode] ?? 'O que faltou para você ficar?'}
                        </p>
                        <Textarea
                          value={deleteReasonText}
                          onChange={(e) => setDeleteReasonText(e.target.value.slice(0, 500))}
                          placeholder='Opcional: sua resposta ajuda a melhorar'
                          rows={2}
                          className="text-sm"
                        />
                        <p className="text-right text-xs text-muted-foreground">{deleteReasonText.length}/500</p>
                      </>
                    ) : null}
                  </div>

                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                    >
                      Sim, excluir
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </TabsContent>

        {/* Suggestions Tab */}
        <TabsContent value="suggestions" className="space-y-6">
          <SuggestionsTab />
        </TabsContent>
      </Tabs>

      {/* Atalho discreto, em qualquer aba: pausar ou excluir sem precisar procurar. */}
      <div className="mt-8 border-t border-border/60 pt-4 text-center">
        <button type="button" onClick={irParaZonaDePerigo} className="min-h-11 px-3 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Pausar ou excluir minha conta
        </button>
      </div>
    </div>
  );
}

const SUGGESTION_CATEGORIES = [
  { value: 'feature', label: 'Nova funcionalidade' },
  { value: 'improvement', label: 'Melhoria' },
  { value: 'bug', label: 'Problema / Bug' },
  { value: 'general', label: 'Geral' },
];

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  new:      { label: 'Recebida',  color: 'bg-blue-500/10 text-blue-600',   icon: <Clock className="w-3.5 h-3.5" /> },
  read:     { label: 'Lida',      color: 'bg-muted text-muted-foreground',  icon: <Eye className="w-3.5 h-3.5" /> },
  planned:  { label: 'Planejada', color: 'bg-purple-500/10 text-purple-600',icon: <Lightbulb className="w-3.5 h-3.5" /> },
  done:     { label: 'Concluída', color: 'bg-green-500/10 text-green-600',  icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  rejected: { label: 'Não aplicável', color: 'bg-red-500/10 text-red-500', icon: <XCircle className="w-3.5 h-3.5" /> },
};

function SuggestionsTab() {
  const { toast } = useToast();
  const [category, setCategory] = useState('general');
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  useEffect(() => {
    suggestionsService.getMine()
      .then((data) => setHistory(Array.isArray(data) ? data : []))
      .catch(() => setHistory([]))
      .finally(() => setIsLoadingHistory(false));
  }, []);

  const handleSend = async () => {
    if (content.trim().length < 10) {
      toast({ title: 'Mensagem muito curta', description: 'Escreva pelo menos 10 caracteres.', variant: 'destructive' });
      return;
    }
    setIsSending(true);
    try {
      await suggestionsService.submit({ category, content: content.trim() });
      toast({ title: 'Sugestão enviada!', description: 'Obrigado pelo feedback. Vamos analisar em breve.' });
      setContent('');
      const data = await suggestionsService.getMine();
      setHistory(Array.isArray(data) ? data : []);
    } catch {
      toast({ title: 'Erro ao enviar', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Composer */}
      <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquarePlus className="w-5 h-5 text-primary" />
          <h3 className="font-semibold">Enviar sugestão ou feedback</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Tem uma ideia, encontrou um problema ou quer sugerir uma melhoria? Conta pra gente!
        </p>
        <div className="space-y-3">
          <div>
            <Label className="mb-1.5 block">Categoria</Label>
            <div className="flex flex-wrap gap-2">
              {SUGGESTION_CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                    category === c.value
                      ? 'border-primary bg-primary/10 text-brand-pink font-medium'
                      : 'border-border text-muted-foreground hover:border-primary/50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label className="mb-1.5 block">Mensagem</Label>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Descreva sua sugestão ou problema com o máximo de detalhes..."
              rows={5}
              maxLength={2000}
              className="resize-none"
            />
            <div className="mt-1 text-right text-xs text-muted-foreground">{content.length}/2000</div>
          </div>
          <div className="flex justify-end">
            <Button
              className="bg-gradient-primary hover:opacity-90 gap-2"
              disabled={isSending || content.trim().length < 10}
              onClick={() => void handleSend()}
            >
              <Send className="w-4 h-4" />
              {isSending ? 'Enviando...' : 'Enviar'}
            </Button>
          </div>
        </div>
      </div>

      {/* History */}
      <div className="glass rounded-xl p-4 sm:p-6 space-y-4">
        <h3 className="font-semibold">Minhas sugestões</h3>
        {isLoadingHistory && <p className="text-sm text-muted-foreground">Carregando...</p>}
        {!isLoadingHistory && history.length === 0 && (
          <p className="text-sm text-muted-foreground">Você ainda não enviou nenhuma sugestão.</p>
        )}
        {!isLoadingHistory && history.map((s) => {
          const cfg = STATUS_CONFIG[s.status] ?? STATUS_CONFIG.new;
          const catLabel = SUGGESTION_CATEGORIES.find((c) => c.value === s.category)?.label ?? s.category;
          return (
            <div key={s.id} className="rounded-xl border bg-card p-4 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-medium text-muted-foreground">{catLabel}</span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${cfg.color}`}>
                  {cfg.icon}{cfg.label}
                </span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{s.content}</p>
              {s.adminReply && (
                <div className="mt-2 rounded-lg bg-primary/5 border border-primary/15 px-3 py-2">
                  <p className="text-xs font-semibold text-brand-pink mb-1">Resposta da equipe</p>
                  <p className="text-sm text-muted-foreground">{s.adminReply}</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {new Date(s.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
