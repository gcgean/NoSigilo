import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { appService, authService, profileService, subscriptionsService } from '@/services/api';
import { hasPremiumAccess } from '@/utils/premium';
import { guardarUltimoAcesso } from '@/utils/ultimoAcesso';
import { protegerDadosDoApp, renovarSessao } from '@/utils/sessao';
import { guardarTokenDoAparelho, lerTokenDoAparelho } from '@/lib/aparelhoConfiavel';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  bio?: string;
  status?: string;
  city?: string;
  state?: string;
  birthDate?: string;
  partnerBirthDate?: string;
  partnerName?: string;
  partnerSexualOrientation?: string;
  partnerEthnicity?: string;
  partnerHair?: string;
  partnerEyes?: string;
  partnerHeight?: string;
  partnerBodyType?: string;
  gender?: string;
  maritalStatus?: string;
  sexualOrientation?: string;
  ethnicity?: string;
  hair?: string;
  eyes?: string;
  height?: string;
  bodyType?: string;
  smokes?: string;
  drinks?: string;
  profession?: string;
  zodiacSign?: string;
  lookingFor?: string[];
  fetiches?: string[];
  intentions?: string[];
  availabilityStatus?: 'now' | 'week' | 'month' | 'online_only' | 'not_looking' | null;
  meetingTagline?: string | null;
  isVerified?: boolean;
  /** A própria pessoa tem localização por GPS (e não só a cidade do cadastro). */
  localizacaoGps?: boolean;
  isPremium?: boolean;
  isAdmin?: boolean;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  allowMessages?: 'everyone' | 'matches' | 'friends' | 'nobody';
  blockOutsidePrefs?: boolean;
  contactProfileTypes?: string[];
  /** Tipos de perfil que não encontram o meu (só vem no próprio usuário). */
  ocultoPara?: string[];
  createdAt?: string | null;
  lastSeenAt?: string | null;
  isOnline?: boolean;
  invitationStatus?: string | null;
  invitedBy?: { id: string; name: string; avatar?: string | null } | null;
  hubCustomerId?: string | null;
  hubAccessStatus?: string | null;
  hubAccessReason?: string | null;
  hubLicenseEndAt?: string | null;
  hubBanner?: string | null;
  notificationVisits?: boolean;
  notificationEmail?: boolean;
  avisoNovosRegiao?: boolean;
  billingDocument?: string | null;
  billingLegalName?: string | null;
  billingPersonType?: 'PF' | 'PJ' | null;
  billingPhone?: string | null;
  billingAddressZip?: string | null;
  billingAddressStreet?: string | null;
  billingAddressNumber?: string | null;
  billingAddressDistrict?: string | null;
  billingAddressComplement?: string | null;
  billingAddressCity?: string | null;
  billingAddressState?: string | null;
  subscriptionsEnabled?: boolean;
  ambassadorBadges?: string[] | null;
  badges?: string[];
  officialAmbassador?: boolean;
  officialAmbassadorSince?: string | null;
  officialAmbassadorHidden?: boolean;
  telegramChatId?: string | null;
  lat?: number | null;
  lon?: number | null;
  isPromoter?: boolean;
  /** Acesso vindo de Portugal ou UF "PT": plano de Portugal, cartão ou Pix (sem boleto), sem programa de promotor. */
  dePortugal?: boolean;
  /** Paga no Pix e participa dos avisos de renovação: aviso maior no dia do vencimento. */
  avisoRenovacao?: boolean;
  /** Perfil vitrine/demo. Vem só do /api/auth/me (sobre si mesmo) — nunca é
   *  exposto sobre outros usuários, senão revelaria quais perfis são vitrine. */
  isShowcase?: boolean;
  /** Conta admin que ainda não ativou o aplicativo autenticador: até lá, funciona como conta comum. */
  adminPrecisaAutenticador?: boolean;
}

/** method 'totp': admin, código do aplicativo autenticador (sem e-mail). */
export type DesafioDoisFatores = { requires2fa: true; challengeId: string; emailMasked?: string; previewCode?: string; method?: 'totp' };
/** Admin entrando pela primeira vez depois da regra: configurar o aplicativo. */
export type ConfiguracaoTotp = { requiresTotpSetup: true; setupToken: string; secret: string; otpauthUrl: string };

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Devolve o usuário, ou o pedido de código quando a verificação em duas etapas exige. */
  login: (email: string, password: string) => Promise<User | DesafioDoisFatores>;
  confirmarLoginDoisFatores: (email: string, challengeId: string, code: string, confiar: boolean) => Promise<User | ConfiguracaoTotp>;
  confirmarLoginTotp: (challengeId: string, code: string) => Promise<User>;
  /** Botão "Entrar com um toque" dos e-mails. */
  entrarPorLink: (token: string) => Promise<User>;
  /** Ativa o app e devolve os códigos de recuperação; a sessão só começa ao chamar entrar(). */
  ativarTotpNoLogin: (setupToken: string, code: string) => Promise<{ recoveryCodes: string[]; entrar: () => User }>;
  register: (data: RegisterData) => Promise<any>;
  logout: () => void;
  updateUser: (data: Partial<User>) => void;
}

interface RegisterData {
  email: string;
  password: string;
  name: string;
  birthDate?: string;
  partnerBirthDate?: string;
  gender: string;
  inviteToken?: string;
  /** Pagina regional de SEO de onde o cadastro partiu (ex.: swing/ceara/fortaleza).
   *  Ausente quando veio pelo caminho principal do site. */
  signupSource?: string;
  city?: string;
  state?: string;
  lookingFor?: string[];
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

// Billing PII fields — kept in memory but NOT persisted to localStorage
const BILLING_PII_FIELDS: Array<keyof User> = [
  'billingDocument',
  'billingLegalName',
  'billingPersonType',
  'billingPhone',
  'billingAddressZip',
  'billingAddressStreet',
  'billingAddressNumber',
  'billingAddressDistrict',
  'billingAddressComplement',
  'billingAddressCity',
  'billingAddressState',
];

function stripPIIForStorage(user: User): Omit<User, typeof BILLING_PII_FIELDS[number]> {
  const copy = { ...user } as any;
  for (const key of BILLING_PII_FIELDS) delete copy[key];
  return copy;
}

function saveUserToStorage(user: User) {
  localStorage.setItem('nosigilo_user', JSON.stringify(stripPIIForStorage(user)));
}

// Demo users for testing
const DEMO_USERS: Record<string, { password: string; user: User }> = {
  'demo@nosigilo.com': {
    password: 'demo123',
    user: {
      id: 'user-1',
      email: 'demo@nosigilo.com',
      name: 'Marina Santos',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200',
      bio: 'Apaixonada por viagens e novas experiências ✨',
      status: 'Vamos conversar?',
      city: 'São Paulo',
      state: 'SP',
      birthDate: '1996-05-20',
      partnerBirthDate: undefined,
      gender: 'Mulher',
      maritalStatus: 'Solteiro(a)',
      sexualOrientation: 'Heterossexual',
      ethnicity: 'Branco',
      hair: 'Castanhos',
      eyes: 'Castanhos',
      height: '1.68 m',
      bodyType: 'Atlético(a)',
      smokes: 'Não',
      drinks: 'Socialmente',
      profession: 'Designer',
      zodiacSign: 'Gêmeos',
      isVerified: true,
      isPremium: false,
      isAdmin: false,
    },
  },
  'admin@nosigilo.com': {
    password: 'admin123',
    user: {
      id: 'admin-1',
      email: 'admin@nosigilo.com',
      name: 'Admin NoSigilo',
      avatar: undefined,
      city: 'São Paulo',
      state: 'SP',
      isVerified: true,
      isPremium: true,
      isAdmin: true,
    },
  },
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const getStoredUser = (): User | null => {
    if (!USE_MOCKS && !localStorage.getItem('token')) {
      localStorage.removeItem('nosigilo_user');
      return null;
    }
    const savedUser = localStorage.getItem('nosigilo_user');
    if (!savedUser) return null;
    try {
      return JSON.parse(savedUser) as User;
    } catch {
      localStorage.removeItem('nosigilo_user');
      return null;
    }
  };

  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [isLoading, setIsLoading] = useState(() => {
    if (USE_MOCKS) return false;
    const token = localStorage.getItem('token');
    const storedUser = getStoredUser();
    return Boolean(token && !storedUser);
  });

  useEffect(() => {
    /** Reconcilia o acesso pago com o billing ao abrir o app.
     *
     *  O webhook do pagamento e o caminho normal e marca is_premium na hora.
     *  Mas quando ele falha ou atrasa, quem acabou de pagar continua vendo
     *  cadeado em toda tela, e recarregar a pagina nao adianta: o boot so chama
     *  getMe(), que le o banco, e nada pergunta ao billing. So a tela de
     *  assinatura chamava /subscriptions/status, que e quem sincroniza — entao
     *  fora dela a liberacao dependia de alguem fazer na mao.
     *
     *  Perguntar so quando o usuario NAO tem acesso limita o custo ao caso em
     *  que a resposta pode mudar algo. E o servidor ja corta curto quem nunca
     *  iniciou um pagamento (sem hub_customer_id ele responde sem falar com o
     *  billing), entao a esmagadora maioria dos boots nao gera chamada externa.
     *
     *  Falha aqui e silenciosa de proposito: abrir o app nao pode depender do
     *  billing estar de pe. Na pior hipotese fica como estava antes. */
    const reconciliaAcessoPago = async (u: User): Promise<User> => {
      if (USE_MOCKS || !localStorage.getItem('token')) return u;
      if (hasPremiumAccess(u)) return u;
      try {
        const status = await subscriptionsService.getStatus();
        if (status?.canAccess !== true) return u;
        const atualizado = await authService.getMe();
        return atualizado ?? u;
      } catch {
        return u;
      }
    };

    const applySettings = async (currentUser: User | null) => {
      const [settings, freshMe] = await Promise.all([
        appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
        (!USE_MOCKS && localStorage.getItem('token'))
          ? authService.getMe().catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!currentUser) return null;
      const base = freshMe ?? currentUser;
      // A checagem de acesso le subscriptionsEnabled, entao vem depois do merge.
      const mergedUser = { ...base, subscriptionsEnabled: settings?.subscriptionsEnabled !== false };
      saveUserToStorage(mergedUser);

      // Em segundo plano, para nao atrasar a primeira renderizacao: quem ja tem
      // acesso nem chega a perguntar, e quem nao tem prefere ver o app agora e
      // destravar em seguida a esperar o billing responder para entrar.
      void reconciliaAcessoPago(mergedUser).then((liberado) => {
        if (liberado === mergedUser) return;
        saveUserToStorage(liberado);
        setUser(liberado);
      });

      return mergedUser;
    };

    const savedUser = localStorage.getItem('nosigilo_user');
    const token = localStorage.getItem('token');
    if (!USE_MOCKS && savedUser && !token) {
      localStorage.removeItem('nosigilo_user');
      setUser(null);
      setIsLoading(false);
      return;
    }
    if (savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser);
        void applySettings(parsedUser).then((nextUser) => {
          if (nextUser) setUser(nextUser);
        });
      } catch {
        localStorage.removeItem('nosigilo_user');
      }
    }
    if (!USE_MOCKS && token && !savedUser) {
      Promise.all([authService.getMe(), appService.getSettings().catch(() => ({ subscriptionsEnabled: true }))])
        .then(([me, settings]) => {
          const mergedUser = { ...me, subscriptionsEnabled: settings?.subscriptionsEnabled !== false };
          saveUserToStorage(mergedUser);
          setUser(mergedUser);
        })
        .catch(() => {
          // Token recusado já foi apagado pelo apiClient. Aqui sobra falha de
          // rede: apagar deslogava quem abriu o app sem sinal.
        })
        .finally(() => setIsLoading(false));
      return;
    }
    setIsLoading(false);
  }, [USE_MOCKS]);

  // Renova a sessão ao abrir e sempre que o app volta para a frente.
  const logado = !!user;
  useEffect(() => {
    if (USE_MOCKS || !logado) return;
    protegerDadosDoApp();
    const renovar = () => { if (document.visibilityState === 'visible') void renovarSessao(); };
    renovar();
    document.addEventListener('visibilitychange', renovar);
    return () => document.removeEventListener('visibilitychange', renovar);
  }, [logado]);

  const login = async (email: string, password: string) => {
    if (USE_MOCKS) {
      const demoAccount = DEMO_USERS[email.toLowerCase()];
      if (demoAccount && demoAccount.password === password) {
        setUser(demoAccount.user);
        saveUserToStorage(demoAccount.user);
        localStorage.setItem('token', 'mock-token');
        return demoAccount.user;
      }
      throw new Error('Credenciais inválidas');
    }

    const [result, settings] = await Promise.all([
      authService.login(email, password, lerTokenDoAparelho(email)),
      appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
    ]);
    // Aparelho novo com a verificação ligada: ainda não há token, só o desafio.
    if (result?.requires2fa) return result as DesafioDoisFatores;
    return concluirSessao(result, settings);
  };

  const concluirSessao = (result: any, settings?: { subscriptionsEnabled?: boolean }) => {
    const mergedUser = { ...result.user, subscriptionsEnabled: settings?.subscriptionsEnabled !== false };
    localStorage.setItem('token', result.token);
    saveUserToStorage(mergedUser);
    setUser(mergedUser);
    localStorage.setItem('nosigilo_feed_filter', 'all'); // sempre abrir o feed em "Todos" ao logar
    return mergedUser as User;
  };

  const confirmarLoginDoisFatores = async (email: string, challengeId: string, code: string, confiar: boolean) => {
    const [result, settings] = await Promise.all([
      authService.loginVerify(challengeId, code, confiar),
      appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
    ]);
    if (result?.requiresTotpSetup) return result as ConfiguracaoTotp;
    if (result?.deviceToken) guardarTokenDoAparelho(email, String(result.deviceToken));
    return concluirSessao(result, settings);
  };

  const confirmarLoginTotp = async (challengeId: string, code: string) => {
    const [result, settings] = await Promise.all([
      authService.loginTotp(challengeId, code),
      appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
    ]);
    return concluirSessao(result, settings);
  };

  const entrarPorLink = async (token: string) => {
    const [result, settings] = await Promise.all([
      authService.entrarPorLink(token),
      appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
    ]);
    // Da próxima vez o login já vem pronto: e-mail preenchido ou o aviso do Google.
    if (result.metodo === 'google') guardarUltimoAcesso({ metodo: 'google' });
    else if (result.user?.email) guardarUltimoAcesso({ metodo: 'senha', email: String(result.user.email) });
    return concluirSessao(result, settings);
  };

  // Não grava a sessão ainda: a tela mostra os códigos de recuperação primeiro
  // e só entra quando a pessoa confirmar que guardou (ver Login.tsx).
  const ativarTotpNoLogin = async (setupToken: string, code: string) => {
    const [result, settings] = await Promise.all([
      authService.loginTotpSetup(setupToken, code),
      appService.getSettings().catch(() => ({ subscriptionsEnabled: true })),
    ]);
    return {
      recoveryCodes: (result.recoveryCodes || []) as string[],
      entrar: () => concluirSessao(result, settings),
    };
  };

  const register = async (data: RegisterData) => {
    if (USE_MOCKS) {
        const newUser: User = {
          id: `user-${Date.now()}`,
          email: data.email,
          name: data.name,
          city: data.city,
          state: data.state,
          birthDate: data.birthDate,
          partnerBirthDate: data.partnerBirthDate,
          gender: data.gender,
          isVerified: false,
          isPremium: false,
          isAdmin: false,
      };
      setUser(newUser);
      saveUserToStorage(newUser);
      localStorage.setItem('token', 'mock-token');
      return { token: 'mock-token', user: newUser, httpStatus: 200 };
    }

    const result = await authService.register(data);
    if (result?.token && result?.user) {
      const settings = await appService.getSettings().catch(() => ({ subscriptionsEnabled: true }));
      const mergedUser = { ...result.user, subscriptionsEnabled: settings?.subscriptionsEnabled !== false };
      localStorage.setItem('token', result.token);
      saveUserToStorage(mergedUser);
      setUser(mergedUser);
      localStorage.setItem('nosigilo_feed_filter', 'all'); // novo usuário abre o feed em "Todos"
      return { ...result, user: mergedUser };
    }
    return result;
  };

  const logout = () => {
    localStorage.removeItem('nosigilo_user');
    localStorage.removeItem('token');
    // Limpa o flag do banner "quem procura por mim" para reaparecer no próximo login.
    try { sessionStorage.removeItem('nosigilo:seeking-you-session'); } catch { /* ignora */ }
    setUser(null);
    window.location.href = '/login';
  };

  const updateUser = (data: Partial<User>) => {
    setUser(prev => {
      if (!prev) return null;
      const updated = { ...prev, ...data };
      saveUserToStorage(updated);
      if (!USE_MOCKS && localStorage.getItem('token')) {
        const allowedKeys: Array<keyof User> = [
          'name',
          'avatar',
          'bio',
          'status',
          'city',
          'state',
          'birthDate',
          'partnerBirthDate',
          'partnerName',
          'partnerSexualOrientation',
          'partnerEthnicity',
          'partnerHair',
          'partnerEyes',
          'partnerHeight',
          'partnerBodyType',
          'gender',
          'maritalStatus',
          'sexualOrientation',
          'ethnicity',
          'hair',
          'eyes',
          'height',
          'bodyType',
          'smokes',
          'drinks',
          'profession',
          'zodiacSign',
          'lookingFor',
          'fetiches',
          'intentions',
          'availabilityStatus',
          'meetingTagline',
          'allowMessages',
          'blockOutsidePrefs',
          'contactProfileTypes',
          'ocultoPara',
          'notificationVisits',
          'notificationEmail',
          'avisoNovosRegiao',
          'billingDocument',
          'billingLegalName',
          'billingPersonType',
          'billingPhone',
          'billingAddressZip',
          'billingAddressStreet',
          'billingAddressNumber',
          'billingAddressDistrict',
          'billingAddressComplement',
          'billingAddressCity',
          'billingAddressState',
        ];
        const patch: Partial<User> = {};
        // Só grava o que mudou de verdade. Quando a tela recarrega o usuário do
        // servidor (updateUser(getMe())), vinha o perfil inteiro e ele era
        // regravado à toa; em conta sem foto o avatar vazio era recusado (400).
        for (const key of allowedKeys) {
          if (!(key in data)) continue;
          const novo = (data as any)[key];
          if (JSON.stringify(novo ?? null) === JSON.stringify((prev as any)[key] ?? null)) continue;
          (patch as any)[key] = novo;
        }
        if (Object.keys(patch).length > 0) {
          void profileService.updateProfile(patch).catch(() => { /* a tela que pediu a mudança já avisa */ });
        }
      }
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: USE_MOCKS ? !!user : !!user && !!localStorage.getItem('token'),
        login,
        confirmarLoginDoisFatores,
        confirmarLoginTotp,
        entrarPorLink,
        ativarTotpNoLogin,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
