import { aHora, navegadorEmPortugal } from '@/utils/horarioDaCasa';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { lePrimeiroToque } from '@/utils/primeiroToque';
import { consumirDestinoPosCadastro, vaiParaACasa } from '@/utils/destinoPosCadastro';
import apiClient from '@/utils/apiClient';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { guardarUltimoAcesso, oferecerSalvarSenha } from '@/utils/ultimoAcesso';
import { useAuth } from '@/contexts/AuthContext';
import { useFavorites } from '@/contexts/FavoritesContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, ArrowRight, Check, Users } from 'lucide-react';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { useToast } from '@/hooks/use-toast';
import { leOrigem, limpaOrigem } from '@/utils/origemCadastro';
import LegalSheet, { type LegalDoc } from '@/components/LegalSheet';
import { VERSAO_POLITICA } from '@/pages/Privacy';
import { getApiErrorInfo } from '@/utils/apiError';
import { cn } from '@/lib/utils';
import { onboardingService, authService, marcarPassoCadastro } from '@/services/api';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useAgeGate } from '@/contexts/AgeGateContext';
import { sugestaoDeEmail } from '@/utils/ajudaCadastro';
import { sugerirApelido } from '@/utils/apelido';
import { marcarNovoCadastro } from '@/utils/primeiroAcesso';
import BrandLogo from '@/components/BrandLogo';

// ─── Options ─────────────────────────────────────────────────────────────────

const primaryOptions = [
  { value: 'Casal (Ele/Ela)', label: 'Somos um casal', emoji: '👫', hint: 'casal hetero' },
  { value: 'Mulher',          label: 'Sou mulher',     emoji: '👩', hint: 'single feminina' },
  { value: 'Homem',           label: 'Sou homem',      emoji: '👨', hint: 'single masculino' },
] as const;

const otherOptions = [
  { value: 'Casal (Ele/Ele)',    label: 'Dois homens', emoji: '👬', hint: '' },
  { value: 'Casal (Ela/Ela)',    label: 'Duas mulheres', emoji: '👭', hint: '' },
  { value: 'Transexual',         label: 'Pessoa trans',    emoji: '🏳️‍⚧️', hint: '' },
  { value: 'Crossdresser (CD)',  label: 'Crossdresser',    emoji: '✨', hint: '' },
  { value: 'Travesti',           label: 'Travesti',        emoji: '🌈', hint: '' },
] as const;

const allOptions = [...primaryOptions, ...otherOptions];

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Derive a sensible default lookingFor from the profile type so the user
// doesn't need to fill an extra step — they can refine it inside the platform.
// Respostas do "Espiar" na página inicial (estado e quem a pessoa procura).
// Chegam pela URL e também ficam na sessão, caso ela navegue no meio do caminho.
function lerEspiar(params: URLSearchParams): { uf: string; interesse: string } {
  const daUrl = { uf: (params.get('uf') || '').toUpperCase(), interesse: params.get('interesse') || '' };
  if (daUrl.uf || daUrl.interesse) return daUrl;
  try {
    const bruto = sessionStorage.getItem('nosigilo:espiar');
    if (bruto) {
      const salvo = JSON.parse(bruto);
      return { uf: String(salvo?.uf || '').toUpperCase(), interesse: String(salvo?.interesse || '') };
    }
  } catch { /* sessão indisponível */ }
  return { uf: '', interesse: '' };
}

// O que a pessoa respondeu no Espiar vale mais que o padrão por tipo de perfil.
function lookingForDoEspiar(interesse: string, gender: string): string[] {
  if (interesse === 'Casal (Ele/Ela)') return ['Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)'];
  if (interesse === 'Mulher') return ['Mulher'];
  if (interesse === 'Homem') return ['Homem'];
  if (interesse === 'outros') return ['Transexual', 'Crossdresser (CD)', 'Travesti'];
  return defaultLookingFor(gender);
}

function defaultLookingFor(gender: string): string[] {
  if (gender === 'Mulher') return ['Casal (Ele/Ela)', 'Homem'];
  if (gender === 'Homem')  return ['Casal (Ele/Ela)', 'Mulher'];
  // Casal do mesmo sexo não recebe "todos" por padrão (ver backend googleDefaultLookingFor).
  if (gender === 'Casal (Ela/Ela)') return ['Mulher', 'Casal (Ela/Ela)', 'Casal (Ele/Ela)'];
  if (gender === 'Casal (Ele/Ele)') return ['Homem', 'Casal (Ele/Ele)', 'Casal (Ele/Ela)'];
  if (gender.startsWith('Casal'))
    return ['Mulher', 'Homem', 'Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)', 'Transexual', 'Crossdresser (CD)', 'Travesti'];
  return ['Mulher', 'Homem', 'Casal (Ele/Ela)'];
}

// ─── Social proof ticker ───────────────────────────────────────────────────────

// Só frases fixas: o dono preferiu não mostrar contagem de perfis no cadastro.
// Passo 1: a maioria de quem desiste sai daqui sem nem tentar preencher
// (curiosidade sem convencimento). Lembrar o que ela ganha lá dentro, em fatos.
const BENEFICIOS = [
  { icon: '📍', text: 'Perfis perto de você, ordenados por distância' },
  { icon: '💬', text: 'Match e chat com casais, mulheres e homens da sua região' },
  { icon: '🔒', text: 'Discreto: seu e-mail e sua localização exata nunca aparecem' },
];

const SOCIAL_PROOFS = [
  { icon: '🔒', text: 'Seu e-mail nunca aparece para ninguém' },
  { icon: '🔥', text: 'Ninguém aqui vai te julgar' },
];

// ─── Steps ────────────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Perfil' },
  { id: 2, label: 'Acesso' },
  { id: 3, label: 'Entrar' },
];

// ─── Component ────────────────────────────────────────────────────────────────

// Rascunho do wizard. Abrir Termos/Privacidade/Diretrizes desmontava o
// formulário e o usuário voltava ao Passo 1 sem nada preenchido. Guardamos em
// sessionStorage (morre ao fechar a aba) e NUNCA a senha.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RASCUNHO_KEY = 'nosigilo:register-draft';

type RascunhoCadastro = {
  currentStep: number;
  name: string;
  email: string;
  gender: string;
  city: string;
  state: string;
  acceptTerms: boolean;
};

function lerRascunho(): Partial<RascunhoCadastro> | null {
  try {
    const bruto = sessionStorage.getItem(RASCUNHO_KEY);
    if (!bruto) return null;
    const dados = JSON.parse(bruto);
    return dados && typeof dados === 'object' ? dados : null;
  } catch {
    return null;
  }
}

function limparRascunho() {
  try {
    sessionStorage.removeItem(RASCUNHO_KEY);
  } catch {
    // sessionStorage indisponível (modo privado antigo) — seguir sem rascunho.
  }
}

export default function Register() {
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite')?.trim() || '';
  const profileParam = searchParams.get('profile')?.trim() || '';
  const initialProfile = allOptions.some((option) => option.value === profileParam)
    ? profileParam
    : '';

  // Quem veio pela página d'A Casa continua vendo para onde está indo: sem isso
  // o cadastro só falava de match e perfis perto, e a pessoa perdia o contexto.
  const [cadastroDaCasa] = useState(vaiParaACasa);
  const [faixaDaCasa, setFaixaDaCasa] = useState('🔥 Falta pouco para entrar na Casa');
  useEffect(() => {
    if (!cadastroDaCasa) return;
    // Visitante em Portugal (fuso do navegador): a noite de Portugal, na hora de Lisboa.
    const lisboa = navegadorEmPortugal();
    apiClient.get('/casa/publico', lisboa ? { params: { pais: 'PT' } } : undefined).then(({ data }) => {
      if (lisboa && data?.proximaPortugal) {
        const q = new Date(data.proximaPortugal);
        const diaPt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'Europe/Lisbon' }).format(q).replace('-feira', '');
        setFaixaDaCasa(`🔥 Falta pouco: noite de Portugal n'A Casa, ${diaPt} às 22h (hora de Lisboa)`);
        return;
      }
      if (data?.aberta) { setFaixaDaCasa('🔥 A Casa está aberta agora: falta pouco para entrar'); return; }
      if (!data?.proximaAbertura) return;
      const quando = new Date(data.proximaAbertura);
      const timeZone = lisboa ? 'Europe/Lisbon' : 'America/Sao_Paulo';
      const dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone }).format(quando).replace('-feira', '');
      const hora = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hour12: false, timeZone }).format(quando));
      setFaixaDaCasa(`🔥 Falta pouco: ${data.proximoTema?.nome ? `${data.proximoTema.nome}, ` : 'A Casa abre '}${dia} ${aHora(`${hora}h`)}${lisboa ? ' (hora de Lisboa)' : ''}`);
    }).catch(() => { /* fica a frase genérica */ });
  }, [cadastroDaCasa]);

  // Lido uma única vez, antes do primeiro render, para o wizard já nascer no
  // passo certo (sem piscar o Passo 1).
  const [rascunho] = useState(lerRascunho);
  const [currentStep, setCurrentStep] = useState(() => {
    const passo = Number(rascunho?.currentStep);
    return passo >= 1 && passo <= 3 ? passo : 1;
  });
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [nameStatus, setNameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'blacklisted'>('idle');
  // Nome em uso: variações livres para escolher com um toque.
  const [sugestoesNome, setSugestoesNome] = useState<string[]>([]);
  const [loadingLabel, setLoadingLabel] = useState('Criando sua conta...');
  const [proofIndex, setProofIndex] = useState(0);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<string[]>([]);

  // Apelido que nós colocamos: enquanto a pessoa não mexe, dá para trocar por outro livre.
  const [apelidoInicial] = useState(() => { const perfil = rascunho?.gender || initialProfile; return !rascunho?.name && perfil ? sugerirApelido(perfil) : ''; });
  const apelidoSugerido = useRef(apelidoInicial);
  const trocasDeApelido = useRef(0);
  const [formData, setFormData] = useState({
    name: rascunho?.name || apelidoInicial,
    email: rascunho?.email ?? '',
    // A senha nunca é persistida: fica só em memória.
    password: '',
    gender: rascunho?.gender || initialProfile,
    city: rascunho?.city ?? '',
    state: rascunho?.state ?? '',
    acceptTerms: rascunho?.acceptTerms ?? false,
  });
  // Orientação: opcional (alimenta o filtro da Busca; ajuda a comunidade LGBT a se achar).
  const [orientacao, setOrientacao] = useState('');

  const nameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Erro por campo, mostrado embaixo do próprio campo. Antes a única resposta
  // a um formulário inválido era um toast no topo da tela.
  type CampoErro = 'gender' | 'name' | 'email' | 'password';
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CampoErro, string>>>({});

  const refDoCampo: Record<CampoErro, React.RefObject<HTMLInputElement>> = {
    gender: nameInputRef, // o seletor de perfil são cards; levamos o foco ao campo seguinte
    name: nameInputRef,
    email: emailInputRef,
    password: passwordInputRef,
  };

  const { register } = useAuth();
  const { addFavorite } = useFavorites();
  const { confirmAge } = useAgeGate();
  const navigate = useNavigate();
  const { toast, dismiss } = useToast();

  // Salva o rascunho a cada mudança de passo ou de campo — sem a senha.
  useEffect(() => {
    try {
      sessionStorage.setItem(RASCUNHO_KEY, JSON.stringify({
        currentStep,
        name: formData.name,
        email: formData.email,
        gender: formData.gender,
        city: formData.city,
        state: formData.state,
        acceptTerms: formData.acceptTerms,
      } satisfies RascunhoCadastro));
    } catch {
      // Sem sessionStorage o cadastro continua funcionando, só não guarda nada.
    }
  }, [currentStep, formData.name, formData.email, formData.gender, formData.city, formData.state, formData.acceptTerms]);

  const isCouple = formData.gender.toLowerCase().includes('casal');

  const updateField = (field: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Corrigiu o campo: o erro inline some e o aviso preso no topo também.
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const proximo = { ...prev };
      delete proximo[field as CampoErro];
      return proximo;
    });
    dismiss();
  };

  const usarApelido = (perfil = formData.gender) => {
    apelidoSugerido.current = sugerirApelido(perfil, apelidoSugerido.current);
    setNameStatus('idle');
    updateField('name', apelidoSugerido.current);
  };
  const nomeEhSugestao = !!formData.name && formData.name === apelidoSugerido.current;

  // Validação ao sair do campo: com o "Próximo" desabilitado, sem isto o
  // usuário via só um botão apagado, sem saber o que estava errado.
  const validarAoSair = (campo: CampoErro) => {
    const email = formData.email.trim();
    let erro = '';
    if (campo === 'email' && email && !EMAIL_RE.test(email)) {
      erro = 'E-mail inválido. Confira se está escrito corretamente.';
    }
    if (campo === 'password' && formData.password && formData.password.length < 6) {
      erro = 'Senha muito curta. Use pelo menos 6 caracteres.';
    }
    if (campo === 'name' && !formData.name.trim()) {
      erro = 'Informe seu nome ou apelido.';
    }
    setFieldErrors((prev) => {
      if (!erro) {
        if (!(campo in prev)) return prev;
        const proximo = { ...prev };
        delete proximo[campo];
        return proximo;
      }
      return { ...prev, [campo]: erro };
    });
  };

  // Marca o campo, leva o foco até ele e avisa também no toast (para quem
  // estiver com o campo fora da tela).
  const marcarErro = (campo: CampoErro, titulo: string, descricao?: string) => {
    marcarPassoCadastro(`erro_${campo}`);
    setFieldErrors({ [campo]: descricao ? `${titulo} ${descricao}` : titulo });
    toast({ title: titulo, description: descricao, variant: 'destructive' });
    // Depois do render, para o campo já existir quando pedirmos o foco.
    window.setTimeout(() => refDoCampo[campo]?.current?.focus(), 60);
  };

  // Estado já preenchido a partir do Espiar — um campo a menos para digitar.
  const [respostasEspiar] = useState(() => lerEspiar(new URLSearchParams(window.location.search)));
  useEffect(() => {
    if (respostasEspiar.uf && !formData.state) {
      setFormData((atual) => ({ ...atual, state: respostasEspiar.uf }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Medição do funil: uma marcação por abertura da tela de cadastro.
  useEffect(() => {
    marcarPassoCadastro('abriu');
  }, []);

  // Erro vindo do OAuth (ex.: Google sem escolher o tipo de perfil).
  useEffect(() => {
    if (searchParams.get('error') === 'profile_type_required') {
      toast({
        title: 'Escolha o tipo de perfil',
        description: 'Informe se é Homem, Mulher, Casal ou outro perfil para continuar o cadastro.',
        variant: 'destructive',
      });
    }
  }, [searchParams, toast]);

  // ── Social proof ticker ───────────────────────────────────────────────────
  useEffect(() => {
    const t = setInterval(
      () => setProofIndex((i) => (i + 1) % SOCIAL_PROOFS.length),
      3500
    );
    return () => clearInterval(t);
  }, []);

  // ── Checa disponibilidade do nome em tempo real (com debounce) ────────────
  useEffect(() => {
    const name = formData.name.trim();
    if (name.length < 2) { setNameStatus('idle'); return; }
    setNameStatus('checking');
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const { available, reason, sugestoes } = await authService.checkName(name);
        if (cancelled) return;
        setSugestoesNome(available === false && reason !== 'blacklisted' ? (sugestoes ?? []) : []);
        if (available === true) setNameStatus('available');
        else if (reason === 'blacklisted') setNameStatus('blacklisted');
        else if (available === false) setNameStatus('taken');
        else setNameStatus('idle');
      } catch {
        if (!cancelled) setNameStatus('idle');
      }
    }, 450);
    return () => { cancelled = true; clearTimeout(t); };
  }, [formData.name]);

  // O apelido que nós sugerimos já existe: troca sozinho, a pessoa nem vê o erro.
  useEffect(() => {
    if ((nameStatus !== 'taken' && nameStatus !== 'blacklisted') || !nomeEhSugestao || trocasDeApelido.current >= 5) return;
    trocasDeApelido.current += 1;
    usarApelido();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameStatus]);

  // ── Load suggestions when reaching step 3 ────────────────────────────────
  useEffect(() => {
    if (currentStep !== 3 || !formData.gender) return;
    let cancelled = false;
    setIsLoadingSuggestions(true);
    const lookingFor = defaultLookingFor(formData.gender);
    onboardingService
      .getSuggestions({
        lookingFor,
        city: formData.city || undefined,
        state: formData.state || undefined,
      })
      .then((data) => {
        if (cancelled) return;
        setSuggestions(
          Array.isArray(data) ? data.filter((u: any) => u.avatar).slice(0, 6) : []
        );
      })
      .catch(() => { if (!cancelled) setSuggestions([]); })
      .finally(() => { if (!cancelled) setIsLoadingSuggestions(false); });
    return () => { cancelled = true; };
  }, [currentStep, formData.gender, formData.city, formData.state]);

  // Guardado só para destacar o que falta (o botão continua clicável de
  // propósito: botão apagado no celular não diz o que fazer, e a pessoa
  // desiste. Ao clicar, handleNext aponta o campo que falta).
  const passoAtualValido =
    currentStep === 1
      ? Boolean(formData.gender) &&
        formData.name.trim().length > 0 &&
        nameStatus !== 'taken' &&
        nameStatus !== 'blacklisted'
      : currentStep === 2
        // A cidade é pedida logo depois da conta criada (CityRequiredModal).
        ? EMAIL_RE.test(formData.email.trim()) && formData.password.length >= 6
        : true;

  // ── Card select — já traz um apelido; sem foco no campo, para o teclado não cobrir o botão ───────────────────────────
  const handleSelectGender = (value: string) => {
    updateField('gender', value);
    if (!formData.name.trim() || nomeEhSugestao) usarApelido(value);
  };

  // ── Navigation ────────────────────────────────────────────────────────────
  const handleNext = async () => {
    if (currentStep === 1) {
      if (!formData.gender) {
        marcarErro('gender', 'Selecione seu perfil', 'Clique em um dos cards acima.');
        return;
      }
      if (!formData.name.trim()) {
        marcarPassoCadastro('erro_name_vazio');
        marcarErro('name', 'Como quer ser chamado?', 'Informe seu nome ou apelido.');
        return;
      }
      if (nomeEhSugestao && (nameStatus === 'taken' || nameStatus === 'blacklisted')) { usarApelido(); return; }
      if (nameStatus === 'taken' || nameStatus === 'blacklisted') {
        marcarPassoCadastro(nameStatus === 'blacklisted' ? 'erro_name_bloqueado' : 'erro_name_em_uso');
        marcarErro('name', nameStatus === 'blacklisted' ? 'Nome indisponível' : 'Nome já em uso', sugestoesNome.length ? 'Toque numa das sugestões abaixo ou escolha outro.' : 'Escolha outro nome para continuar.');
        return;
      }
      // Se ainda não confirmou disponível, valida agora antes de avançar.
      if (nameStatus !== 'available') {
        try {
          setIsLoading(true);
          const { available, reason } = await authService.checkName(formData.name.trim());
          if (!available && nomeEhSugestao) { usarApelido(); return; }
          if (!available) {
            setNameStatus(reason === 'blacklisted' ? 'blacklisted' : 'taken');
            marcarErro('name', reason === 'blacklisted' ? 'Nome indisponível' : 'Nome já em uso', 'Escolha outro nome para continuar.');
            return;
          }
          setNameStatus('available');
        } catch {
          // Se a checagem falhar, deixa seguir — o cadastro final ainda valida.
        } finally {
          setIsLoading(false);
        }
      }
      marcarPassoCadastro('passo1_ok');
      setCurrentStep(2);
      return;
    }

    if (currentStep === 2) {
      if (!formData.email.trim()) {
        marcarErro('email', 'E-mail obrigatório', 'Informe o e-mail de acesso.');
        return;
      }
      if (!EMAIL_RE.test(formData.email)) {
        marcarErro('email', 'E-mail inválido', 'Confira se está escrito corretamente.');
        return;
      }
      if (!formData.password || formData.password.length < 6) {
        marcarErro('password', 'Senha muito curta', 'Use pelo menos 6 caracteres.');
        return;
      }
      try {
        setIsLoading(true);
        const { available } = await authService.checkEmail(formData.email);
        if (!available) {
          marcarErro('email', 'E-mail já cadastrado', 'Use outro e-mail ou faça login.');
          return;
        }
      } catch {
        toast({
          title: 'Erro ao validar e-mail',
          description: 'Tente novamente.',
          variant: 'destructive',
        });
        return;
      } finally {
        setIsLoading(false);
      }
      marcarPassoCadastro('passo2_ok');
      setCurrentStep(3);
    }
  };

  // Trocar de passo zera erros e avisos — antes um "E-mail inválido" seguia
  // visível nos passos seguintes, com o e-mail já corrigido.
  useEffect(() => {
    setFieldErrors({});
    dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep]);

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep((s) => s - 1);
  };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.acceptTerms) {
      marcarPassoCadastro('erro_terms');
      toast({
        title: 'Aceite os termos para continuar.',
        variant: 'destructive',
      });
      return;
    }
    marcarPassoCadastro('enviou');

    const payload = {
      name: formData.name,
      email: formData.email,
      password: formData.password,
      ...(inviteToken ? { inviteToken } : {}),
      ...(leOrigem() ? { signupSource: leOrigem() } : {}),
      gender: formData.gender,
      city: formData.city || undefined,
      state: formData.state || undefined,
      lookingFor: lookingForDoEspiar(respostasEspiar.interesse, formData.gender),
      sexualOrientation: orientacao || undefined,
      // Registro do aceite (LGPD: quem trata os dados precisa provar o consentimento).
      termosVersao: VERSAO_POLITICA,
      // De onde a pessoa veio na 1ª visita (Instagram, Google, link com UTM...).
      primeiroToque: lePrimeiroToque(),
    };

    const attemptRegister = async (attempt: number): Promise<Awaited<ReturnType<typeof register>>> => {
      try {
        return await register(payload);
      } catch (err: any) {
        const status = err?.response?.status as number | undefined;
        // Retry up to 3 times on transient server errors (5xx / network) — server may be warming up after deploy
        const maxAttempts = 3;
        if (attempt < maxAttempts && (!status || status >= 500)) {
          setLoadingLabel(attempt === 1 ? 'Reconectando...' : 'Aguardando servidor...');
          await new Promise((r) => setTimeout(r, 2500 * attempt)); // 2.5s, 5s
          setLoadingLabel('Criando sua conta...');
          return attemptRegister(attempt + 1);
        }
        throw err;
      }
    };

    setIsLoading(true);
    setLoadingLabel('Criando sua conta...');
    try {
      const createdUser = await attemptRegister(1);

      // A origem ja cumpriu o papel dela. Limpar evita que uma segunda conta
      // criada no mesmo navegador herde o credito da pagina regional da primeira.
      limpaOrigem();

      if (selectedSuggestionIds.length > 0) {
        selectedSuggestionIds.forEach((id) => {
          const user = suggestions.find((s) => String(s.id) === id);
          if (user)
            addFavorite({
              id: user.id,
              name: user.name,
              avatar: user.avatar,
              addedAt: new Date().toISOString(),
            });
        });
      }

      sessionStorage.setItem('nosigilo_login_email', formData.email);
      guardarUltimoAcesso({ metodo: 'senha', email: formData.email.trim().toLowerCase() });
      void oferecerSalvarSenha(formData.email.trim().toLowerCase(), formData.password);
      if (createdUser?.user?.id) {
        marcarNovoCadastro(createdUser.user.id);
        localStorage.setItem(
          `nosigilo:first-access-flow:${createdUser.user.id}`,
          JSON.stringify({
            needsPhoto: true,
            needsPost: true,
            startedAt: new Date().toISOString(),
          })
        );
        window.dispatchEvent(new CustomEvent('nosigilo:first-access-flow-changed'));
      }
      confirmAge(); // user accepted 18+ terms during registration
      limparRascunho(); // cadastro concluído: nada mais a restaurar
      marcarPassoCadastro('criou_conta');
      toast({ title: 'Conta criada! Bem-vindo(a)' });
      // Todo cadastro novo cai no Feed, independente do tipo de perfil
      // (exceto quem veio pela página d'A Casa: vai direto para ela).
      navigate(consumirDestinoPosCadastro('/feed'));
    } catch (error) {
      const info = getApiErrorInfo(error, {
        title: 'Erro ao criar conta',
        description: 'Tente novamente mais tarde.',
      });
      const data = (error as any)?.response?.data;
      const serverMsg =
        data?.debug ||
        data?.message ||
        (Array.isArray(data?.errors) ? data.errors.map((e: any) => e.message).join(', ') : null);
      marcarPassoCadastro('erro_envio');
      console.error('[Register handleSubmit]', data ?? error);
      toast({
        title: info.title,
        description: serverMsg ? serverMsg : info.description,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
      setLoadingLabel('Criando sua conta...');
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="flex min-h-screen items-start justify-center overflow-x-hidden bg-background p-2 py-3 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-gradient-hero" />

      <div className="relative z-10 w-full max-w-lg min-w-0">
        <Link
          to="/"
          className="mb-4 inline-flex min-h-10 items-center gap-2 text-muted-foreground transition-colors hover:text-foreground sm:mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </Link>

        <div className="glass-strong rounded-2xl p-5 shadow-glow sm:p-8">
          {/* ── Header ─────────────────────────────────────────────────── */}
          <div className="mb-4 flex min-w-0 items-center gap-3">
            <BrandLogo size="md" showText={false} />
            <div className="min-w-0">
              <h1 className="text-2xl font-bold leading-tight">Criar Conta</h1>
              <p className="text-muted-foreground text-sm">Passo {currentStep} de 3</p>
            </div>
          </div>

          {/* ── Social Proof Ticker ─────────────────────────────────────── */}
          <div className="mb-5 flex items-center gap-2.5 overflow-hidden rounded-xl border border-primary/15 bg-primary/8 px-3.5 py-2.5">
            <span className="shrink-0 animate-pulse text-xs text-primary">●</span>
            <span className="truncate text-sm text-muted-foreground">
              {cadastroDaCasa ? faixaDaCasa : `${SOCIAL_PROOFS[proofIndex].icon} ${SOCIAL_PROOFS[proofIndex].text}`}
            </span>
          </div>

          {/* ── Progress bar ────────────────────────────────────────────── */}
          <div className="mb-6 flex items-center gap-1.5">
            {STEPS.map((step, idx) => (
              <div key={step.id} className="flex flex-1 items-center">
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-all',
                    currentStep > step.id
                      ? 'bg-primary text-primary-foreground'
                      : currentStep === step.id
                        ? 'bg-gradient-primary text-primary-foreground shadow-glow'
                        : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {currentStep > step.id ? <Check className="h-3.5 w-3.5" /> : step.id}
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={cn(
                      'mx-1.5 h-1 flex-1 rounded-full transition-all',
                      currentStep > step.id ? 'bg-primary' : 'bg-secondary'
                    )}
                  />
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleSubmit}>
            {/* ══════════════════════════════════════════════════════════
                PASSO 1 — Quem vai entrar nessa? + Nome
            ══════════════════════════════════════════════════════════ */}
            {currentStep === 1 && (
              <div className="space-y-5 animate-fade-in">
                <div>
                  <h2 className="text-lg font-semibold">Quem vai entrar nessa?</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Escolha seu perfil — define como outros te encontram.
                  </p>
                </div>

                {/* Primary cards */}
                <div className="grid grid-cols-3 gap-2.5">
                  {primaryOptions.map((opt) => {
                    const selected = formData.gender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectGender(opt.value)}
                        className={cn(
                          'relative flex flex-col items-center gap-2 rounded-xl border-2 px-2 py-3 text-center transition-all active:scale-95',
                          selected
                            ? 'border-primary bg-primary/10 shadow-glow'
                            : 'border-border hover:border-primary/40 hover:bg-secondary/50'
                        )}
                      >
                        {selected && (
                          <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                            <Check className="h-2.5 w-2.5 text-primary-foreground" />
                          </span>
                        )}
                        <span className="text-3xl leading-none">{opt.emoji}</span>
                        <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                        <span className="text-[10px] text-muted-foreground leading-tight">{opt.hint}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Demais perfis: sempre visíveis. A última linha (2 cards) fica centralizada no celular. */}
                <div className="grid grid-cols-6 gap-2 sm:grid-cols-5">
                  {otherOptions.map((opt, i) => {
                    const selected = formData.gender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectGender(opt.value)}
                        className={cn(
                          'relative col-span-2 flex flex-col items-center gap-1.5 rounded-xl border-2 px-1 py-2 text-center text-xs transition-all active:scale-95 sm:col-span-1',
                          i === 3 && 'col-start-2 sm:col-start-auto',
                          selected
                            ? 'border-primary bg-primary/10 shadow-glow'
                            : 'border-border hover:border-primary/40 hover:bg-secondary/50'
                        )}
                      >
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary">
                            <Check className="h-2 w-2 text-primary-foreground" />
                          </span>
                        )}
                        <span className="text-2xl leading-none">{opt.emoji}</span>
                        <span className="font-medium leading-tight">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Desde 07/11 os 8 perfis ficam à mostra e homens e casais hetero passaram a
                    tocar em "Casal (ela/ela)" por engano (49 em meio mês, antes ~10/mês). */}
                {(formData.gender === 'Casal (Ela/Ela)' || formData.gender === 'Casal (Ele/Ele)') && (
                  <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                    Perfil de casal formado por {formData.gender === 'Casal (Ela/Ela)' ? 'duas mulheres' : 'dois homens'}.{' '}
                    É homem e mulher?{' '}
                    <button type="button" onClick={() => handleSelectGender('Casal (Ele/Ela)')} className="font-semibold text-primary underline underline-offset-2">
                      Escolher "Somos um casal"
                    </button>
                  </p>
                )}

                {fieldErrors.gender ? (
                  <p id="erro-gender" role="alert" className="px-1 text-xs font-medium text-destructive">
                    {fieldErrors.gender}
                  </p>
                ) : null}

                {/* Name */}
                <div className="space-y-2">
                  <Label htmlFor="name">
                    {isCouple ? 'Como vocês querem ser chamados?' : 'Como quer ser chamado(a)?'}
                  </Label>
                  <Input
                    id="name"
                    ref={nameInputRef}
                    placeholder={isCouple ? 'Apelido do casal (ex: Casal SP)' : 'Seu apelido ou nome'}
                    value={formData.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    className={cn(
                      'h-12 rounded-xl text-base sm:h-10 sm:rounded-md sm:text-sm',
                      nameStatus === 'available' && 'border-emerald-500 focus-visible:ring-emerald-500/40',
                      (nameStatus === 'taken' || nameStatus === 'blacklisted' || fieldErrors.name) && 'border-destructive focus-visible:ring-destructive/40'
                    )}
                    autoComplete="nickname"
                    // Tocou para trocar: seleciona tudo, e a primeira letra já substitui a sugestão.
                    onFocus={(e) => { if (nomeEhSugestao) e.target.select(); }}
                    onBlur={() => (!formData.name.trim() && formData.gender ? usarApelido() : validarAoSair('name'))}
                    aria-invalid={fieldErrors.name ? true : undefined}
                    aria-describedby={fieldErrors.name ? 'erro-name' : undefined}
                  />
                  {fieldErrors.name ? (
                    <p id="erro-name" role="alert" className="px-1 text-xs font-medium text-destructive">
                      {fieldErrors.name}
                    </p>
                  ) : null}
                  {nameStatus === 'checking' && !nomeEhSugestao && (
                    <p className="px-1 text-xs text-muted-foreground">Verificando disponibilidade…</p>
                  )}
                  {nomeEhSugestao ? (
                    <div className="flex items-center justify-between gap-2 px-1">
                      <p className="text-xs text-muted-foreground">Use este apelido ou escreva o seu. Dá para mudar depois.</p>
                      <button type="button" onClick={() => { trocasDeApelido.current = 0; usarApelido(); }} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-primary">Trocar</button>
                    </div>
                  ) : nameStatus === 'available' && (
                    <p className="px-1 text-xs font-medium text-emerald-600">✓ Nome disponível</p>
                  )}
                  {nameStatus === 'taken' && !nomeEhSugestao && (
                    <div className="space-y-2 px-1">
                      <p className="text-xs font-medium text-destructive">
                        Esse nome já está em uso.{sugestoesNome.length ? ' Que tal um destes? É só tocar:' : ' Escolha outro.'}
                      </p>
                      {sugestoesNome.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {sugestoesNome.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => { updateField('name', sug); marcarPassoCadastro('nome_sugestao_usada'); }}
                              className="min-h-[40px] rounded-full border border-primary/40 bg-primary/10 px-4 text-sm font-medium text-foreground transition-colors hover:bg-primary/20 active:scale-95"
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {nameStatus === 'blacklisted' && (
                    <p className="px-1 text-xs font-medium text-destructive">Esse nome não está disponível. Escolha outro.</p>
                  )}
                  {nameStatus === 'idle' && !fieldErrors.name && !nomeEhSugestao && (
                    <p className="px-1 text-xs text-muted-foreground/70">
                      É o nome visível no seu perfil. Pode ser apelido — sem sobrenome necessário.
                    </p>
                  )}
                </div>

                {!formData.gender && (
                  <ul className="space-y-1.5 rounded-xl border border-border/60 bg-secondary/30 px-3.5 py-3">
                    {BENEFICIOS.map((b) => (
                      <li key={b.text} className="flex items-start gap-2 text-sm leading-snug">
                        <span aria-hidden="true">{b.icon}</span>
                        <span>{b.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                PASSO 2 — E-mail + Senha + Cidade
            ══════════════════════════════════════════════════════════ */}
            {currentStep === 2 && (
              <div className="space-y-4 animate-fade-in">
                <div>
                  <h2 className="text-lg font-semibold">Seu acesso</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    E-mail e senha são privados — nunca aparecem no perfil.
                  </p>
                  {nomeEhSugestao && (
                    <p className="mt-1 flex items-center gap-1 text-sm">
                      <span className="min-w-0 truncate">Seu apelido: <strong>{formData.name}</strong></span>
                      <button type="button" onClick={handleBack} className="min-h-11 shrink-0 px-2 font-semibold text-primary">Trocar</button>
                    </p>
                  )}
                </div>

                {/* Google Sign-In — fastest path */}
                <GoogleSignInButton
                  destaque
                  label="Entrar com Google em 1 toque"
                  gender={formData.gender}
                  name={formData.name}
                  city={formData.city}
                  state={formData.state}
                  registrarAceite
                  convite={inviteToken}
                />
                <p className="text-center text-[11px] text-muted-foreground">Ao continuar, você tem 18+ e aceita os termos no fim da página.</p>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">ou cadastre com e-mail</span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                {/* Email */}
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="seu@email.com"
                      value={formData.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      ref={emailInputRef}
                      className={cn(
                        'h-12 rounded-xl pl-10 text-base sm:h-10 sm:rounded-md sm:text-sm',
                        fieldErrors.email && 'border-destructive focus-visible:ring-destructive/40'
                      )}
                      autoComplete="email"
                      required
                      onBlur={() => validarAoSair('email')}
                      aria-invalid={fieldErrors.email ? true : undefined}
                      aria-describedby={fieldErrors.email ? 'erro-email' : undefined}
                    />
                  </div>
                  {fieldErrors.email ? (
                    <p id="erro-email" role="alert" className="px-1 text-xs font-medium text-destructive">
                      {fieldErrors.email}
                    </p>
                  ) : null}
                  {sugestaoDeEmail(formData.email) && (
                    <button
                      type="button"
                      onClick={() => { updateField('email', sugestaoDeEmail(formData.email)); marcarPassoCadastro('email_corrigido'); }}
                      className="min-h-10 w-full rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-left text-sm"
                    >
                      Você quis dizer <strong>{sugestaoDeEmail(formData.email)}</strong>? Toque para corrigir.
                    </button>
                  )}
                </div>

                {/* Password */}
                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Mínimo 6 caracteres"
                      value={formData.password}
                      onChange={(e) => updateField('password', e.target.value)}
                      ref={passwordInputRef}
                      className={cn(
                        'h-12 rounded-xl pl-10 pr-11 text-base sm:h-10 sm:rounded-md sm:text-sm',
                        fieldErrors.password && 'border-destructive focus-visible:ring-destructive/40'
                      )}
                      autoComplete="new-password"
                      required
                      onBlur={() => validarAoSair('password')}
                      aria-invalid={fieldErrors.password ? true : undefined}
                      aria-describedby={fieldErrors.password ? 'erro-password' : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p id="erro-password" role="alert" className="px-1 text-xs font-medium text-destructive">
                      {fieldErrors.password}
                    </p>
                  ) : (
                    <p className="px-1 text-xs text-muted-foreground/70">
                      Sua conta é só sua — nenhuma informação é compartilhada sem permissão.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>Orientação <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { v: 'Heterossexual', l: 'Hétero' },
                      { v: 'Homossexual', l: 'Gay / Lésbica' },
                      { v: 'Bissexual', l: 'Bi' },
                      { v: 'Pansexual', l: 'Pan' },
                    ].map((o) => (
                      <button key={o.v} type="button" onClick={() => setOrientacao(orientacao === o.v ? '' : o.v)}
                        className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors',
                          orientacao === o.v ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-border text-muted-foreground hover:border-primary/40')}>
                        {o.l}
                      </button>
                    ))}
                  </div>
                  <p className="px-1 text-xs text-muted-foreground/70">Ajuda quem procura o mesmo que você a te encontrar. Dá para mudar depois.</p>
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                PASSO 3 — Termos + Sugestões + Entrar
            ══════════════════════════════════════════════════════════ */}
            {currentStep === 3 && (
              <div className="space-y-5 animate-fade-in">
                <div>
                  <h2 className="text-lg font-semibold">Tudo pronto!</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Leia e confirme abaixo para liberar seu acesso.
                  </p>
                </div>

                {/* Terms */}
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-4 text-sm text-muted-foreground space-y-1.5">
                  <p className="font-medium text-foreground">Antes de entrar</p>
                  <p>
                    O NoSigilo é uma plataforma +18 para interações adultas consensuais, com foco
                    em casais e singles. Ao criar a conta, você confirma que é maior de idade e
                    vai usar a plataforma de forma legal, consensual e respeitosa.
                  </p>
                </div>

                <label
                  htmlFor="terms"
                  className={cn(
                    'flex cursor-pointer items-start gap-4 rounded-xl border p-4 transition-all',
                    formData.acceptTerms
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:bg-secondary/40'
                  )}
                >
                  <div className="relative mt-0.5 shrink-0">
                    <input
                      id="terms"
                      type="checkbox"
                      checked={formData.acceptTerms}
                      onChange={(e) => updateField('acceptTerms', e.target.checked)}
                      className="sr-only"
                    />
                    <div
                      className={cn(
                        'flex h-6 w-6 items-center justify-center rounded-md border-2 transition-all',
                        formData.acceptTerms
                          ? 'border-primary bg-primary'
                          : 'border-border bg-background'
                      )}
                    >
                      {formData.acceptTerms && (
                        <Check className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={3} />
                      )}
                    </div>
                  </div>
                  <span className="text-sm leading-relaxed text-muted-foreground">
                    Tenho 18 anos ou mais e aceito os{' '}
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLegalDoc('terms'); }}
                    >
                      Termos de Uso
                    </button>{' '}
                    e a{' '}
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLegalDoc('privacy'); }}
                    >
                      Política de Privacidade
                    </button>
                    . Li as{' '}
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLegalDoc('guidelines'); }}
                    >
                      Diretrizes da Comunidade
                    </button>
                    . <strong className="font-medium text-foreground">Autorizo o uso das informações do meu perfil, como preferências e orientação, para encontrar pessoas compatíveis.</strong>
                  </span>
                </label>

                {/* Submit */}
                <Button
                  type="submit"
                  className="h-14 w-full rounded-xl bg-gradient-primary text-base font-semibold shadow-glow hover:opacity-90 sm:h-12 sm:rounded-md"
                  disabled={isLoading || !formData.acceptTerms}
                >
                  {isLoading ? (
                    loadingLabel
                  ) : (
                    <>
                      Entrar no NoSigilo
                      <ArrowRight className="ml-2 h-5 w-5" />
                    </>
                  )}
                </Button>

                {/* Suggestions (optional favorites) */}
                {(isLoadingSuggestions || suggestions.length > 0) && (
                  <div className="rounded-xl border bg-secondary/30 p-4 space-y-3">
                    <h3 className="font-semibold flex items-center gap-2 text-sm">
                      <Users className="h-4 w-4 text-primary" />
                      Perfis que combinam com {isCouple ? 'vocês' : 'você'}
                    </h3>
                    {isLoadingSuggestions ? (
                      <p className="text-sm text-muted-foreground">Carregando sugestões...</p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2.5">
                        {suggestions.map((u: any) => {
                          const id = String(u.id);
                          const selected = selectedSuggestionIds.includes(id);
                          return (
                            <div
                              key={id}
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                setSelectedSuggestionIds((prev) =>
                                  prev.includes(id)
                                    ? prev.filter((x) => x !== id)
                                    : [...prev, id]
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ')
                                  setSelectedSuggestionIds((prev) =>
                                    prev.includes(id)
                                      ? prev.filter((x) => x !== id)
                                      : [...prev, id]
                                  );
                              }}
                              className={cn(
                                'cursor-pointer rounded-xl border p-2.5 text-left transition-all',
                                selected
                                  ? 'border-primary bg-primary/10'
                                  : 'border-border hover:bg-secondary/40'
                              )}
                            >
                              <div className="aspect-square overflow-hidden rounded-lg bg-gradient-card mb-2">
                                <img
                                  src={resolveServerUrl(u.avatar)}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <p className="truncate text-xs font-medium">{u.name}</p>
                              <p className="truncate text-[10px] text-muted-foreground">
                                {u.city ?? ''}
                              </p>
                              <div className="mt-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 w-full rounded-lg text-xs"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {selected ? '✓ Favoritado' : 'Favoritar'}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── Navigation buttons ──────────────────────────────────── */}
            {currentStep > 2 ? (
              <div className="mt-6 flex gap-3">
                <Button type="button" variant="outline" onClick={handleBack} className="h-12 flex-1 rounded-xl sm:h-10 sm:rounded-md" disabled={isLoading}>
                  Voltar
                </Button>
              </div>
            ) : createPortal(
              // Preso ao pé da tela: no navegador do Instagram a barra de baixo cortava o botão.
              <div
                data-botoes-do-cadastro
                className="fixed inset-x-0 bottom-0 z-40 flex justify-center border-t border-border bg-background/95 px-4 pt-3"
                style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
              >
                <div className="flex w-full max-w-lg gap-3">
                  {currentStep > 1 && (
                    <Button type="button" variant="outline" onClick={handleBack} className="h-12 flex-1 rounded-xl" disabled={isLoading}>
                      Voltar
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={handleNext}
                    disabled={isLoading}
                    className="h-12 flex-1 gap-2 rounded-xl bg-gradient-primary hover:opacity-90"
                  >
                    {isLoading ? 'Verificando...' : passoAtualValido ? 'Próximo' : 'Continuar'}
                    {!isLoading && <ArrowRight className="h-4 w-4" />}
                  </Button>
                </div>
              </div>,
              document.body,
            )}
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Já tem uma conta?{' '}
            <Link to="/login" className="font-medium text-primary hover:underline">
              Entrar
            </Link>
          </p>
          {currentStep === 2 && (
            <div className="mt-4 border-t border-border/60 pt-4">
              <AceiteGoogle abrir={setLegalDoc} />
            </div>
          )}
          {/* Espaço para o fim da página não ficar atrás do botão preso ao pé da tela. */}
          {currentStep < 3 && <div className="h-20" aria-hidden="true" />}
        </div>
      </div>

      <LegalSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
}

// Quem cria a conta pelo Google pula a caixinha do último passo: o aceite vem
// no fim da página, com o mesmo texto (e o destaque dos dados sensíveis), e o
// botão avisa em uma linha que ele existe.
function AceiteGoogle({ abrir }: { abrir: (doc: LegalDoc) => void }) {
  const link = (doc: LegalDoc, texto: string) => (
    <button type="button" className="text-primary hover:underline" onClick={() => abrir(doc)}>
      {texto}
    </button>
  );
  return (
    <p className="text-center text-xs leading-relaxed text-muted-foreground">
      Ao continuar com o Google, você confirma que tem 18 anos ou mais, aceita os {link('terms', 'Termos de Uso')} e a{' '}
      {link('privacy', 'Política de Privacidade')}{' '}
      <span className="font-medium text-foreground">e autoriza o uso das informações do seu perfil, como preferências e orientação, para encontrar pessoas compatíveis.</span>
    </p>
  );
}
