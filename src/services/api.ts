import { guardarRespostasPendentes } from '@/utils/disponibilidade';
import { guardarLiberacao, type ComQuem, type Dia, type Encontro, type Lugar, type OQue, type Plano } from '@/utils/planos';
import apiClient from '@/utils/apiClient';
import { compressImageFile, ehFotoHeic, fotoLidaNaMemoria } from '@/utils/mediaCompression';
import type { DadosDaFoto } from '@/utils/dadosDaFoto';
import { marcarEngajamento } from '@/utils/modoDeUso';
import axios from 'axios';

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

export const appService = {
  getSettings: async () => {
    const response = await apiClient.get('/app/settings');
    return response.data;
  },

  // Primeira abertura pelo app instalado: marca a conta e paga os tokens.
  registrarAppInstalado: async (): Promise<{ recompensado: boolean; tokens: number }> => {
    const response = await apiClient.post('/app/instalado');
    return response.data;
  },

  getStats: async (): Promise<{ totalUsers: number; realUsers?: number; onlineNow: number }> => {
    const response = await apiClient.get('/app/stats');
    return response.data;
  },

  trackVisit: async (payload: {
    path?: string;
    title?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmTerm?: string;
    utmContent?: string;
    timezone?: string;
    language?: string;
    deviceType?: 'mobile' | 'tablet' | 'desktop';
    displayMode?: 'app' | 'navegador';
    screenWidth?: number;
    screenHeight?: number;
  }) => {
    const response = await apiClient.post('/analytics/visit', payload);
    return response.data;
  },
};

// Auth Service
export const authService = {
  // Trocar o e-mail da conta: senha atual + código enviado ao e-mail novo.
  trocarEmail: async (novoEmail: string, senha: string) => {
    const response = await apiClient.post('/auth/email/trocar', { novoEmail, senha });
    return response.data as { challengeId: string; emailMasked: string | null; previewCode?: string };
  },
  confirmarTrocaDeEmail: async (challengeId: string, code: string) => {
    const response = await apiClient.post('/auth/email/confirmar', { challengeId, code });
    return response.data as { ok: true; email: string };
  },
  login: async (email: string, password: string, deviceToken?: string) => {
    if (USE_MOCKS) {
      return { token: 'mock-token', user: { id: '1', email, name: 'Mock User' } };
    }
    const response = await apiClient.post('/auth/login', { email, password, ...(deviceToken ? { deviceToken } : {}) });
    return response.data;
  },

  // Botão "Entrar com um toque" dos e-mails (link de uso único).
  entrarPorLink: async (token: string) => {
    const response = await apiClient.post('/auth/entrar-link', { token });
    return response.data;
  },

  // Segundo passo do login quando a verificação em duas etapas pede código.
  loginVerify: async (challengeId: string, code: string, trustDevice: boolean) => {
    const response = await apiClient.post('/auth/login/2fa', { challengeId, code, trustDevice });
    return response.data;
  },

  // Admin: código do aplicativo autenticador (ou de recuperação).
  loginTotp: async (challengeId: string, code: string) => {
    const response = await apiClient.post('/auth/login/totp', { challengeId, code });
    return response.data;
  },

  // Admin, primeira vez: confere o primeiro código do app e ativa.
  loginTotpSetup: async (setupToken: string, code: string) => {
    const response = await apiClient.post('/auth/login/totp-setup', { setupToken, code });
    return response.data;
  },

  loginResend: async (challengeId: string): Promise<{ challengeId: string; previewCode?: string }> => {
    const response = await apiClient.post('/auth/login/2fa/resend', { challengeId });
    return response.data;
  },

  register: async (data: any) => {
    if (USE_MOCKS) {
      return { token: 'mock-token', user: { id: '1', ...data } };
    }
    const response = await apiClient.post('/auth/register', data);
    return { ...response.data, httpStatus: response.status };
  },

  checkEmail: async (email: string) => {
    if (USE_MOCKS) {
      return { available: true };
    }
    const response = await apiClient.post('/auth/check-email', { email });
    return response.data;
  },

  checkName: async (name: string): Promise<{ available: boolean | null; reason?: string; sugestoes?: string[] }> => {
    if (USE_MOCKS) return { available: true };
    const response = await apiClient.get('/auth/check-name', { params: { name } });
    return response.data;
  },

  getInviteInfo: async (token: string) => {
    const response = await apiClient.get(`/invites/public/${encodeURIComponent(token)}`);
    return response.data;
  },

  // Conta a visita ao link do promotor (painel "visitas hoje"). Nunca falha para quem chega.
  registrarVisitaDoConvite: async (token: string) => {
    try { await apiClient.post(`/invites/public/${encodeURIComponent(token)}/visita`); } catch { /* só estatística */ }
  },

  getPendingAccess: async (email: string) => {
    const response = await apiClient.get('/auth/pending-access', { params: { email } });
    return response.data;
  },

  getMe: async () => {
    const response = await apiClient.get('/auth/me');
    return response.data;
  },

  refreshSession: async () => {
    const response = await apiClient.post('/auth/refresh');
    return response.data;
  },

  requestPasswordResetCode: async (email: string) => {
    const response = await apiClient.post('/auth/forgot-password/request', { email });
    return response.data;
  },

  confirmPasswordReset: async (data: { email: string; code: string; newPassword: string }) => {
    const response = await apiClient.post('/auth/forgot-password/confirm', data);
    return response.data;
  },

  changePassword: async (data: { currentPassword: string; newPassword: string }) => {
    const response = await apiClient.put('/auth/change-password', data);
    return response.data;
  },
};

// Verificação em duas etapas (Configurações › Segurança)
export const twoFactorService = {
  status: async (deviceToken?: string): Promise<{
    enabled: boolean;
    hasPassword: boolean;
    devices: Array<{ id: string; label: string; createdAt: string; lastUsedAt: string | null; current: boolean }>;
  }> => {
    const response = await apiClient.get('/auth/2fa', { params: deviceToken ? { deviceToken } : {} });
    return response.data;
  },
  enableStart: async (): Promise<{ challengeId: string; emailMasked: string; previewCode?: string }> => {
    const response = await apiClient.post('/auth/2fa/enable/start');
    return response.data;
  },
  enableConfirm: async (challengeId: string, code: string): Promise<{ ok: boolean; deviceToken: string }> => {
    const response = await apiClient.post('/auth/2fa/enable/confirm', { challengeId, code });
    return response.data;
  },
  disable: async (password: string) => {
    const response = await apiClient.post('/auth/2fa/disable', { password });
    return response.data;
  },
  revokeDevice: async (id: string) => {
    const response = await apiClient.delete(`/auth/2fa/devices/${encodeURIComponent(id)}`);
    return response.data;
  },
  revokeAll: async () => {
    const response = await apiClient.delete('/auth/2fa/devices');
    return response.data;
  },
};

// Feed Service
// Teste dos 5 vídeos grátis do homem novo (grupo A). O servidor decide quem
// participa e conta os vídeos liberados.
export const amostraVideosService = {
  estado: async (): Promise<{ ativo: boolean; premium: boolean; limite: number; usados: number; liberados: string[] }> => {
    const response = await apiClient.get('/videos/amostra');
    return response.data;
  },
  liberar: async (postId: string): Promise<{ liberado: boolean; usados: number; limite: number }> => {
    const response = await apiClient.post('/videos/amostra', { postId });
    return response.data;
  },
};

export const videoSearchService = {
  search: async (params?: {
    page?: number;
    limit?: number;
    gender?: string;
    city?: string;
    maxDistanceKm?: number;
    sort?: string;
    all?: boolean;
    tema?: string;
  }): Promise<{
    videos: Array<{
      mediaId: string;
      postId: string;
      videoUrl: string;
      content: string;
      createdAt: string;
      likesCount: number;
      commentsCount: number;
      viewsCount: number;
      temas?: string[];
      distanceKm: number | null;
      author: {
        id: string;
        name: string;
        avatar: string | null;
        gender: string | null;
        city: string | null;
        state: string | null;
      };
    }>;
    hasMore: boolean;
  }> => {
    const response = await apiClient.get('/videos/search', { params, timeout: 30000 });
    return response.data;
  },
  /** Temas dos vídeos (os mesmos dos contos) com quantos vídeos há em cada. */
  temas: async (): Promise<{ temas: Array<{ slug: string; nome: string; total: number }> }> => {
    const response = await apiClient.get('/videos/temas');
    return response.data;
  },
};

/** Vídeos pelos ids de mídia, na ordem pedida — base do filtro "Vistos". */
export const videosVistosService = {
  buscar: async (mediaIds: string[]) => {
    const response = await apiClient.post('/videos/by-ids', { mediaIds }, { timeout: 30000 });
    return response.data as Awaited<ReturnType<typeof videoSearchService.search>>;
  },
  /** Vídeos que a pessoa curtiu ou comentou, da interação mais recente. */
  minhas: async (tipo: 'curtidos' | 'comentados') => {
    const response = await apiClient.get('/videos/minhas', { params: { tipo }, timeout: 30000 });
    return response.data as Awaited<ReturnType<typeof videoSearchService.search>>;
  },
};

export const discoveryService = {
  // Quantos perfis procuram alguém do gênero do usuário (+ prévias de avatar).
  getSeekingMe: async (): Promise<{ count: number; previews: string[] }> => {
    const response = await apiClient.get('/discovery/seeking-me');
    return response.data;
  },
  // Sinal REAL recebido: quantas pessoas curtiram/visitaram meu perfil.
  getInterestInMe: async (): Promise<{ count: number; previews: string[] }> => {
    const response = await apiClient.get('/discovery/interest-in-me');
    return response.data;
  },
};

export const feedService = {
  // Uma publicação sozinha (destino das notificações de post).
  /** Quem curtiu (só o dono da publicação recebe). */
  getPostLikes: async (postId: string): Promise<{ likes: Array<{ id: string; name: string; avatar: string | null; gender: string | null; reaction: string; createdAt: string }> }> => {
    const response = await apiClient.get(`/posts/${encodeURIComponent(postId)}/likes`);
    return response.data;
  },
  getPost: async (postId: string) => {
    const response = await apiClient.get(`/posts/${encodeURIComponent(postId)}`);
    return response.data as {
      post: {
        id: string; content: string; createdAt: string;
        media: Array<{ id: string; url: string | null; mimeType: string | null }>;
        likesCount: number; commentsCount: number; viewsCount: number; likedByMe: boolean;
        author: { id: string; name: string; avatar: string | null };
      };
    };
  },

  getFeed: async (params?: { page?: number; limit?: number; includeReelsOnly?: boolean; seenIds?: string; maxDistanceKm?: number; cityOnly?: boolean; filter?: string }) => {
    if (USE_MOCKS) {
      return { posts: [], hasMore: false, insights: null };
    }
    const response = await apiClient.get('/feed', { params });
    return response.data;
  },

  createPost: async (data: { content: string; mediaIds?: string[]; reelsOnly?: boolean; temas?: string[] }) => {
    const response = await apiClient.post('/posts', data);
    return response.data;
  },

  /** Marca/troca o tema do vídeo da própria publicação (até 2). */
  setTemasVideo: async (postId: string, temas: string[]): Promise<{ temas: string[] }> => {
    const response = await apiClient.patch(`/posts/${encodeURIComponent(postId)}/temas`, { temas });
    return response.data;
  },

  updatePost: async (postId: string, content: string) => {
    const response = await apiClient.patch(`/posts/${encodeURIComponent(postId)}`, { content });
    return response.data as { ok: boolean; content: string };
  },

  deletePost: async (postId: string) => {
    const response = await apiClient.delete(`/posts/${postId}`);
    return response.data;
  },

  /** Dono do post liga/desliga os comentários da publicação. */
  setComentariosDesligados: async (postId: string, desligados: boolean) => {
    const response = await apiClient.put(`/posts/${postId}/comentarios`, { desligados });
    return response.data as { ok: boolean; comentariosDesligados: boolean };
  },

  // Registra 1 visualização (dedup por usuário no servidor) — chamar quando o
  // post fica visível na tela (feed) ou o vídeo entra no viewport (reels).
  viewPost: async (postId: string): Promise<{ viewsCount: number }> => {
    const response = await apiClient.post(`/posts/${postId}/view`);
    return response.data;
  },

  getRecentPhotos: async (params?: { limit?: number }) => {
    if (USE_MOCKS) {
      return [];
    }
    const response = await apiClient.get('/photos/recent', { params });
    return response.data;
  },

  getSocialPulse: async () => {
    const response = await apiClient.get('/feed/social-pulse');
    return response.data as {
      likesToday: number;
      visitorsToday: number;
      mutualLikes: number;
      unreadNotifs: number;
      recentVisitors: Array<{ id: string; name: string; avatar: string | null }> | null;
      recentLikers: Array<{ id: string; name: string; avatar: string | null }> | null;
      isPremium: boolean;
    };
  },

  dailyCheckin: async () => {
    const response = await apiClient.post('/users/daily-checkin');
    return response.data as {
      streak: number;
      maxStreak: number;
      isNewDay: boolean;
      streakBroken: boolean;
      todayUtc: string;
    };
  },

  registerActivity: async (action: string) => {
    const timezoneOffsetMinutes = new Date().getTimezoneOffset(); // negative for UTC+
    const response = await apiClient.post('/users/register-activity', { action, timezoneOffsetMinutes });
    return response.data as {
      streak: number;
      maxStreak: number;
      streakRegistered: boolean;
      alreadyDoneToday: boolean;
      streakBroken: boolean;
      action: string;
      todayLocal: string;
    };
  },
};

export const experienceService = {
  getFeed: async (params?: { page?: number; limit?: number; categoria?: string; ordem?: 'recentes' | 'votados'; leitura?: 'todos' | 'nao_lidos' | 'lidos'; q?: string; audio?: 1 }) => {
    const response = await apiClient.get('/feed/experiences', { params });
    return response.data;
  },

  /** Sobe uma parte em áudio do conto (até 15 MB / 3 min). Devolve o id para mandar em create(). */
  uploadAudio: async (arquivo: Blob, nome: string): Promise<{ id: string; url: string }> => {
    const form = new FormData();
    form.append('file', arquivo, nome);
    const response = await apiClient.post('/experiences/audio', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 });
    return response.data;
  },

  create: async (data: { title: string; description: string; categoria: string; mediaIds?: string[]; audios?: Array<{ mediaId: string; duracaoSeg: number; disfarcada?: boolean }> }): Promise<{ id: string; status: 'publicado' | 'em_revisao' }> => {
    const response = await apiClient.post('/experiences', data);
    return response.data;
  },

  categorias: async (): Promise<{ categorias: Array<{ slug: string; nome: string; total: number; naoLidos: number }>; total: number; naoLidos: number }> => {
    const response = await apiClient.get('/experiences/categorias');
    return response.data;
  },

  marcarLido: async (experienceId: string) => {
    const response = await apiClient.post(`/experiences/${encodeURIComponent(experienceId)}/lido`);
    return response.data;
  },

  delete: async (experienceId: string) => {
    const response = await apiClient.delete(`/experiences/${experienceId}`);
    return response.data;
  },

  getByUser: async (userId: string) => {
    const response = await apiClient.get(`/users/${userId}/experiences`);
    return response.data;
  },
};

// Profile Service
export type AlcanceDaFoto = { casais: number; mulheres: number; homens: number; outros: number; onde: string };

export const profileService = {
  /** Quantas pessoas ativas da região curtem o tipo de perfil de quem está logado. */
  alcanceDaFoto: async (): Promise<AlcanceDaFoto | null> => {
    const response = await apiClient.get('/profile/alcance-da-foto');
    return response.data?.alcance ?? null;
  },

  getProfile: async () => {
    const response = await apiClient.get('/profile');
    return response.data;
  },

  updateProfile: async (data: any) => {
    const response = await apiClient.put('/profile', data);
    return response.data;
  },

  requestNameChange: async (name: string, reason?: string) => {
    const response = await apiClient.post('/profile/name-change-request', { name, reason });
    return response.data;
  },
  getNameChangeStatus: async (): Promise<{ request: { requestedName: string; status: string; createdAt: string; reviewedAt: string | null } | null }> => {
    const response = await apiClient.get('/profile/name-change-request');
    return response.data;
  },

  generateTelegramLink: async (): Promise<{ url: string }> => {
    const response = await apiClient.post('/profile/telegram/link');
    return response.data;
  },

  disconnectTelegram: async () => {
    const response = await apiClient.delete('/profile/telegram');
    return response.data;
  },

  testTelegram: async () => {
    const response = await apiClient.post('/profile/telegram/test');
    return response.data;
  },

  getVisits: async () => {
    const response = await apiClient.get('/profile/visits');
    return response.data;
  },

  getStats: async () => {
    const response = await apiClient.get('/profile/stats');
    return response.data;
  },

  uploadMedia: async (
    file: File,
    options?: { isPrivate?: boolean; source?: 'post' | 'chat' | 'profile' },
    onProgress?: (percent: number) => void
  ) => {
    let uploadFile = file;
    if (file.type.startsWith('image/') || ehFotoHeic(file)) {
      // 18/12/2026: foto que o celular não consegue ler (só na nuvem do Google
      // Fotos, ou acesso perdido depois de escolher) saía como "Network Error"
      // sem nem chegar ao servidor. Lê os bytes antes para avisar direito.
      uploadFile = await fotoLidaNaMemoria(file);
      uploadFile = await compressImageFile(uploadFile, { maxDimension: 1600, quality: 0.82 });
    }
    const formData = new FormData();
    formData.append('file', uploadFile);
    // A Cloudflare recusa envios acima de 100 MB. Arquivo grande vai direto ao
    // servidor por upload.nosigilo.net (sem proxy, só aceita esta rota).
    const ENVIO_DIRETO_ACIMA_DE = 90 * 1024 * 1024;
    const rotaDoEnvio = uploadFile.size > ENVIO_DIRETO_ACIMA_DE
      ? 'https://upload.nosigilo.net/api/media/upload'
      : '/media/upload';
    try {
      const response = await apiClient.post(rotaDoEnvio, formData, {
        params: { isPrivate: options?.isPrivate ? 1 : 0, source: options?.source || 'post' },
        headers: { 'Content-Type': 'multipart/form-data' },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        // 15 min, igual ao servidor e ao nginx (03/12/2026: vídeo grande em
        // internet lenta era cortado aos 5 min no servidor e a pessoa via "Erro").
        timeout: 15 * 60 * 1000,
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
        },
      });
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 413) {
        throw new Error('O arquivo passou do limite de envio (500 MB). Grave em qualidade menor (720p) ou corte o vídeo e tente de novo.');
      }
      // Envio que demorou demais (internet lenta) ou caiu no meio do caminho.
      if (axios.isAxiosError(error) && (error.response?.status === 408 || error.code === 'ECONNABORTED'
        || (error.response?.status === 400 && !error.response?.data && rotaDoEnvio.startsWith('https://upload.')))) {
        throw new Error('O vídeo é grande e o envio demorou demais. Conecte no Wi-Fi ou grave em qualidade menor (720p) e tente de novo.');
      }
      if (axios.isAxiosError(error) && !error.response && rotaDoEnvio.startsWith('https://upload.')) {
        throw new Error('Não conseguimos enviar esse vídeo grande agora. Tente um vídeo de até 90 MB (grave em 720p) ou tente de novo em alguns minutos.');
      }
      // Sem resposta do servidor: a conexão caiu ou o celular não conseguiu ler o
      // arquivo (comum com vídeo que está só na nuvem). "Network Error" cru não
      // dizia nada à pessoa.
      if (axios.isAxiosError(error) && !error.response && uploadFile.type.startsWith('video/')) {
        throw new Error('O envio do vídeo falhou. Se ele está só na nuvem (Google Fotos/iCloud), baixe para o celular e escolha de novo; se não, tente outra vez.');
      }
      if (axios.isAxiosError(error) && !error.response) {
        throw new Error('A conexão caiu durante o envio. Confira a internet e toque em Publicar de novo.');
      }
      throw error;
    }
  },

  setMainPhoto: async (mediaId: string) => {
    const response = await apiClient.patch(`/media/${mediaId}/main`);
    return response.data;
  },

  updateMediaVisibility: async (mediaId: string, isPrivate: boolean) => {
    const response = await apiClient.patch(`/media/${mediaId}/visibility`, { isPrivate });
    return response.data;
  },

  deleteMedia: async (mediaId: string) => {
    const response = await apiClient.delete(`/media/${mediaId}`);
    return response.data;
  },

  deactivateProfile: async () => {
    const response = await apiClient.put('/profile/deactivate');
    return response.data;
  },

  // LGPD: baixa um JSON com todos os dados da conta.
  baixarMeusDados: async () => {
    const response = await apiClient.get('/profile/meus-dados', { responseType: 'blob', timeout: 2 * 60 * 1000 });
    const disposicao = String(response.headers?.['content-disposition'] || '');
    const nome = /filename="([^"]+)"/.exec(disposicao)?.[1] || 'nosigilo-meus-dados.json';
    const url = URL.createObjectURL(response.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },

  deleteAccount: async (data?: { reasonCode?: string; reasonText?: string }) => {
    const response = await apiClient.post('/profile/delete-account', data ?? {});
    return response.data;
  },

  reactivateProfile: async () => {
    const response = await apiClient.put('/profile/reactivate');
    return response.data;
  },
};

// Match Service
// Aba "Na região" do Chat: perfis que entraram há pouco perto de quem olha.
export type PerfilNovoNaRegiao = {
  id: string;
  name: string;
  gender: string | null;
  city: string | null;
  state: string | null;
  avatar: string;
  createdAt: string;
  distanceKm: number | null;
  curtido: boolean;
  boasVindasEnviada: boolean;
};

export const regiaoService = {
  novos: async (): Promise<{ cidade: string | null; perfis: PerfilNovoNaRegiao[] }> => {
    const response = await apiClient.get('/regiao/novos');
    return response.data;
  },
};

export const matchService = {
  getCards: async (params?: { city?: string; ageRange?: string; genders?: string; radar?: string; search?: string }) => {
    if (USE_MOCKS) {
      return [];
    }
    const response = await apiClient.get('/match/cards', { params });
    return response.data;
  },

  like: async (userId: string, opcoes?: { superCurtida?: boolean }) => {
    const response = await apiClient.post('/match/like', { userId, ...(opcoes?.superCurtida ? { superCurtida: true } : {}) });
    return response.data as { ok: boolean; mutual?: boolean; conversationId?: string; superCurtida?: boolean; tokensRestantes?: number | null };
  },

  pass: async (userId: string) => {
    const response = await apiClient.post('/match/pass', { userId });
    return response.data;
  },

  getLikedProfiles: async () => {
    const response = await apiClient.get('/match/liked');
    return response.data;
  },

  getLikeStatus: async (userId: string): Promise<{ liked: boolean; isFriend: boolean }> => {
    const response = await apiClient.get('/match/like-status', { params: { userId } });
    return response.data;
  },

  getSuggestions: async () => {
    const response = await apiClient.get('/match/suggestions');
    return response.data;
  },
};

export type ActiveNowProfile = {
  id: string;
  name: string;
  avatar: string | null;
  gender: string | null;
  city: string | null;
  state: string | null;
  distanceKm: number | null;
  isOnline: boolean;
  lastActiveAt: string | null;
  reason: 'posted' | 'radar' | 'online';
};

export type TopDayPost = {
  id: string;
  rank: number;
  likeCount: number;
  createdAt: string;
  mediaUrl: string | null;
  mimeType: string | null;
  author: { id: string; name: string; avatar: string | null };
};

export const radarService = {
  getOverview: async () => {
    const response = await apiClient.get('/radar');
    return response.data;
  },

  getActiveNow: async (params?: { maxDistanceKm?: number; cityOnly?: boolean }): Promise<{ profiles: ActiveNowProfile[] }> => {
    const response = await apiClient.get('/feed/active-now', { params });
    return response.data;
  },

  getTopDay: async (): Promise<{ posts: TopDayPost[] }> => {
    const response = await apiClient.get('/feed/top-day');
    return response.data;
  },

  getHighlights: async () => {
    const response = await apiClient.get('/radar/highlights');
    return response.data;
  },

  createBroadcast: async (data: {
    city: string;
    state: string;
    message: string;
    targetGender: string[];
    radius: number;
    durationHours: number;
    isAnonymous?: boolean;
    showOnlyOnline?: boolean;
  }) => {
    const response = await apiClient.post('/radar', data);
    return response.data;
  },

  deactivateBroadcast: async (broadcastId: string) => {
    const response = await apiClient.post(`/radar/${broadcastId}/deactivate`);
    return response.data;
  },

  contactFromRadar: async (broadcastId: string) => {
    const response = await apiClient.post(`/radar/${broadcastId}/contact`);
    return response.data;
  },
};

// Planos do fim de semana (24/12/2026): só aparece quem combina dos dois lados.
export type PerfilDoPlano = {
  id: string; name: string; avatar: string | null; gender?: string | null; city?: string | null; distanceKm: number | null; isVerified?: boolean; isOnline?: boolean; badges?: string[];
  emComum: { dias: Dia[]; oQue: OQue[] }; estaraEm?: string | null; conversationId?: string;
  /** Mora além da minha distância, mas topa vir. */
  vemAteVoce?: boolean;
};
export type RespostaPlanos = {
  liberado: boolean; aberto?: boolean; temLocal?: boolean; minhaCidade?: string | null; tipo?: ComQuem | null; dias?: Dia[]; datas?: Record<Dia, string>; plano?: Plano | null;
  perfis?: PerfilDoPlano[]; toparam?: PerfilDoPlano[]; respondidos?: (PerfilDoPlano & { minhaResposta: 'topo' | 'passo' })[]; encontros?: (Encontro & { conversationId: string; nome: string })[];
  /** Alguém da lista topou (o servidor não diz quem). */
  alguemTopou?: boolean;
  /** Lista vazia: a menor distância em que já aparece alguém. */
  sugestao?: { raioKm: number; quantos: number } | null;
};
export const planosService = {
  ver: async () => {
    const r = (await apiClient.get('/planos')).data as RespostaPlanos;
    guardarLiberacao(!!r.liberado);
    guardarRespostasPendentes(r.aberto && r.plano ? r.perfis?.length ?? 0 : 0);
    return r;
  },
  salvar: async (p: Plano) => (await apiClient.put('/planos', p)).data as { ok: boolean },
  apagar: async () => (await apiClient.delete('/planos')).data as { ok: boolean },
  responder: async (userId: string, resposta: 'topo' | 'passo') =>
    (await apiClient.post('/planos/responder', { userId, resposta, ...(resposta === 'topo' ? { avisar: true } : {}) })).data as { combinou: boolean; conversationId?: string; nome?: string },
};

// Chat Service
export type EsquentarOpcoes = {
  liberado: boolean;
  verdades: { id: string; texto: string }[];
  desafios: { id: string; texto: string }[];
  vontades: { id: string; emoji: string; rotulo: string }[];
  maxVontades: number;
};

export const chatService = {
  // Pedidos de contato.
  aceitarPedido: async (conversationId: string) => {
    const response = await apiClient.post(`/conversations/${encodeURIComponent(conversationId)}/pedido/aceitar`, {});
    return response.data as { ok: true };
  },
  excluirPedido: async (conversationId: string) => {
    const response = await apiClient.post(`/conversations/${encodeURIComponent(conversationId)}/pedido/excluir`, {});
    return response.data as { ok: true };
  },
  destacarPedido: async (conversationId: string) => {
    const response = await apiClient.post(`/conversations/${encodeURIComponent(conversationId)}/pedido/destacar`, {});
    return response.data as { ok: true; balance?: number; custo?: number; jaDestacado?: boolean };
  },
  getConversations: async () => {
    if (USE_MOCKS) {
      return [];
    }
    const response = await apiClient.get('/conversations');
    return response.data;
  },
  /** Lista do Chat: as 300 mais recentes (+ as que pedem atenção) ou, com todas=true, tudo. */
  listarConversas: async (todas = false): Promise<{ lista: any[]; maisAntigas: number }> => {
    const response = await apiClient.get('/conversations', { params: todas ? { todas: 1 } : undefined });
    const maisAntigas = Number(response.headers?.['x-mais-conversas'] || 0);
    return { lista: Array.isArray(response.data) ? response.data : [], maisAntigas: Number.isFinite(maisAntigas) ? maisAntigas : 0 };
  },

  getUnreadCount: async () => {
    const response = await apiClient.get('/conversations/unread-count');
    return response.data;
  },

  createConversation: async (userId: string, opcoes?: { boasVindas?: boolean }) => {
    const response = await apiClient.post('/conversations', { userId, ...(opcoes?.boasVindas ? { boasVindas: true } : {}) });
    return response.data;
  },

  getMessages: async (conversationId: string, params?: { page?: number }) => {
    const response = await apiClient.get(`/conversations/${conversationId}/messages`, { params });
    return response.data;
  },

  sendMessage: async (conversationId: string, data: { content?: string; mediaId?: string; clientId?: string; isViewOnce?: boolean; replyToMessageId?: string; boasVindas?: boolean }) => {
    marcarEngajamento(); // curtir/comentar/conversar = hora certa de convidar a instalar
    const response = await apiClient.post(`/conversations/${conversationId}/messages`, data);
    return response.data;
  },

  deleteConversation: async (conversationId: string) => {
    const response = await apiClient.delete(`/conversations/${conversationId}`);
    return response.data;
  },

  updateConversationHighlight: async (
    conversationId: string,
    data: { highlighted: boolean; note?: string | null; color?: 'rose' | 'amber' | 'violet' | 'sky' | null }
  ) => {
    const response = await apiClient.patch(`/conversations/${conversationId}/highlight`, data);
    return response.data;
  },

  /** "Pedir foto agora" (30/11/2026): pedir, enviar a foto tirada na câmera ou recusar. */
  provaReal: async (conversationId: string, data: { acao: 'pedir' | 'enviar' | 'recusar'; pedidoId?: string; mediaId?: string }) => {
    const response = await apiClient.post(`/conversations/${conversationId}/prova-real`, data);
    return response.data as { id: string; createdAt: string; provaReal: 'pedido' | 'foto' | 'recusou' };
  },

  /** "Esquentar" (23/12/2026): Verdade ou Desafio e vontades em segredo. */
  esquentarOpcoes: async (conversationId: string) =>
    (await apiClient.get(`/conversations/${conversationId}/esquentar`)).data as EsquentarOpcoes,
  esquentar: async (conversationId: string, data: { acao: 'verdade' | 'desafio' | 'vontades' | 'responder' | 'recusar'; perguntaId?: string; vontades?: string[]; cartaoId?: string }) =>
    (await apiClient.post(`/conversations/${conversationId}/esquentar`, data)).data as any,

  /** Convite de encontro dentro da conversa. */
  encontros: async (conversationId: string) =>
    (await apiClient.get(`/conversations/${conversationId}/encontros`)).data as { liberado: boolean; hoje: string; encontros: Encontro[] },
  encontro: async (conversationId: string, data: { acao: 'propor' | 'sugerir' | 'aceitar' | 'recusar' | 'cancelar' | 'confirmar' | 'aconteceu'; encontroId?: string; dia?: string; hora?: string; lugar?: Lugar; sim?: boolean }) =>
    (await apiClient.post(`/conversations/${conversationId}/encontros`, data)).data as { ok: boolean; ganhou?: boolean; mensagem?: any },

  markMessageAsViewed: async (messageId: string) => {
    const response = await apiClient.post(`/messages/${messageId}/view`);
    return response.data;
  },

  markAsRead: async (conversationId: string) => {
    const response = await apiClient.post(`/conversations/${conversationId}/read`);
    return response.data;
  },

  markAsUnread: async (conversationId: string) => {
    const response = await apiClient.post(`/conversations/${conversationId}/unread`);
    return response.data;
  },

  deleteMessage: async (messageId: string, forEveryone: boolean) => {
    const response = await apiClient.delete(`/messages/${messageId}`, { data: { forEveryone } });
    return response.data;
  },

  reactToMessage: async (
    messageId: string,
    reaction: 'heart' | 'love' | 'wow' | 'devil' | 'fire' | 'splash'
  ) => {
    const response = await apiClient.post(`/messages/${messageId}/reaction`, { reaction });
    return response.data as { reaction: string | null };
  },
};

// Likes & Comments Service
export const interactionsService = {
  like: async (
    targetType: 'post' | 'photo' | 'user' | 'experience',
    targetId: string,
    reaction?: 'heart' | 'fire' | 'love' | 'wow' | 'devil' | 'splash'
  ) => {
    marcarEngajamento();
    const response = await apiClient.post('/likes', { targetType, targetId, reaction });
    return response.data;
  },

  unlike: async (targetType: 'post' | 'photo' | 'user' | 'experience', targetId: string) => {
    const response = await apiClient.delete('/likes', { data: { targetType, targetId } });
    return response.data;
  },

  getLikes: async (targetType: string, targetId: string) => {
    const response = await apiClient.get('/likes', { params: { targetType, targetId } });
    return response.data;
  },

  comment: async (targetType: string, targetId: string, content: string, parentCommentId?: string) => {
    marcarEngajamento(); // curtir/comentar/conversar = hora certa de convidar a instalar
    const response = await apiClient.post('/comments', { targetType, targetId, content, ...(parentCommentId ? { parentCommentId } : {}) });
    return response.data;
  },

  getComments: async (targetType: string, targetId: string) => {
    const response = await apiClient.get('/comments', { params: { targetType, targetId } });
    return response.data;
  },

  updateComment: async (commentId: string, content: string) => {
    const response = await apiClient.put(`/comments/${commentId}`, { content });
    return response.data;
  },

  deleteComment: async (commentId: string) => {
    const response = await apiClient.delete(`/comments/${commentId}`);
    return response.data;
  },
};

// Friends Service
export const friendsService = {
  getFriends: async () => {
    const response = await apiClient.get('/friends');
    return response.data;
  },

  sendRequest: async (userId: string) => {
    const response = await apiClient.post('/friends', { userId });
    return response.data;
  },

  respondToRequest: async (requestId: string, accept: boolean) => {
    const response = await apiClient.post(`/friends/${requestId}/respond`, { accept });
    return response.data;
  },

  removeFriend: async (userId: string) => {
    const response = await apiClient.delete(`/friends/${encodeURIComponent(userId)}`);
    return response.data;
  },
};

// Notifications Service
export const notificationsService = {
  getNotifications: async (opts?: { preview?: boolean }) => {
    const response = await apiClient.get('/notifications', { params: opts?.preview ? { preview: 1 } : undefined });
    return response.data;
  },
  // Contador do sino. Leve de propósito: roda a cada 20s para todo usuário
  // logado — nunca trocar de volta pela lista completa.
  getUnread: async (): Promise<{ count: number; hasUnreadMatch: boolean }> => {
    const response = await apiClient.get('/notifications/unread');
    return response.data;
  },

  markAsRead: async (notificationId: string) => {
    const response = await apiClient.patch(`/notifications/${notificationId}/read`);
    return response.data;
  },

  markAllAsRead: async () => {
    const response = await apiClient.post('/notifications/read-all');
    return response.data;
  },
};

export const pushService = {
  getPublicKey: async () => {
    const response = await apiClient.get('/push/public-key');
    return response.data as { publicKey: string };
  },

  subscribe: async (subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
  }) => {
    const response = await apiClient.post('/push/subscribe', subscription);
    return response.data;
  },

  unsubscribe: async (endpoint: string) => {
    const response = await apiClient.post('/push/unsubscribe', { endpoint });
    return response.data;
  },
};

export const usersService = {
  searchUsers: async (params: {
    page?: number;
    limit?: number;
    search?: string;
    city?: string;
    ageRange?: string;
    ageMin?: number;
    ageMax?: number;
    ageBoth?: boolean;
    genders?: string;
    radar?: string;
    sort?: string;
    availableOnly?: boolean;
    intention?: string;
    orientacao?: string;
  }) => {
    const response = await apiClient.get('/users', { params });
    return response.data as { users: any[]; hasMore: boolean; page: number };
  },

  getUser: async (userId: string) => {
    const response = await apiClient.get(`/users/${userId}`);
    return response.data;
  },

  /** Testes A/B do cadeado do perfil (20/12/2026): perfil grátis e tela nova. */
  amostraPerfil: async (userId: string): Promise<{ liberado: boolean; telaNova: boolean; nuncaAssinou: boolean; pagarDireto?: boolean; primeiraVez?: boolean; perfilGratisUsado?: string | null }> => {
    const response = await apiClient.post('/perfis/amostra', { userId });
    return response.data;
  },

  getFollows: async (
    userId: string,
    params: { type: 'followers' | 'following'; page?: number; limit?: number }
  ): Promise<{ users: Array<{ id: string; name: string; avatar: string | null; gender: string | null; city: string | null; state: string | null }>; hasMore: boolean }> => {
    const response = await apiClient.get(`/users/${encodeURIComponent(userId)}/follows`, { params });
    return response.data;
  },

  suggestUsers: async (q: string): Promise<{ users: Array<{ id: string; name: string; avatar: string | null; gender: string | null; city: string | null; state: string | null }> }> => {
    const response = await apiClient.get('/users/suggest', { params: { q } });
    return response.data;
  },

  getUserPhotos: async (userId: string, visibility: 'public' | 'private') => {
    const response = await apiClient.get(`/users/${userId}/photos`, { params: { visibility } });
    return response.data;
  },

  getPrivatePhotosAccess: async (userId: string) => {
    const response = await apiClient.get(`/users/${userId}/private-photos/access`);
    return response.data;
  },

  getTestimonials: async (userId: string, params?: { status?: 'all' | 'pending' | 'approved' | 'rejected' }) => {
    const response = await apiClient.get(`/users/${userId}/testimonials`, { params });
    return response.data;
  },

  getUserPosts: async (userId: string, params?: { page?: number; limit?: number; videosOnly?: boolean }) => {
    const response = await apiClient.get(`/users/${userId}/posts`, { params });
    return response.data as { posts: Array<{ id: string; content: string; createdAt: string; media: Array<{ id: string; url: string | null; mimeType: string | null }> }>; hasMore: boolean };
  },

  getSearchPreferences: async () => {
    const response = await apiClient.get('/users/search-preferences');
    return response.data as {
      profileTypes: string[];
      maxDistance: number | null;
      intentions: string[];
      availabilityFilter: 'any' | 'available' | null;
      ageMin?: number | null;
      ageMax?: number | null;
      ageBoth?: boolean;
      updatedAt: string;
    } | null;
  },

  salvarFaixaIdade: async (faixa: { ageMin: number | null; ageMax: number | null; ageBoth: boolean }) => {
    const response = await apiClient.put('/users/search-preferences/idade', faixa);
    return response.data as { success: boolean };
  },

  saveSearchPreferences: async (prefs: {
    profileTypes?: string[] | null;
    maxDistance?: number | null;
    intentions?: string[] | null;
    availabilityFilter?: 'any' | 'available' | null;
  }) => {
    const response = await apiClient.put('/users/search-preferences', prefs);
    return response.data as { success: boolean };
  },

  getBlockStatus: async (userId: string) => {
    const response = await apiClient.get(`/users/${userId}/block`);
    return response.data as { blocked: boolean; blockedByMe: boolean; blockedByThem: boolean };
  },

  blockUser: async (userId: string) => {
    const response = await apiClient.post(`/users/${userId}/block`);
    return response.data as { success: boolean; blocked: boolean };
  },

  unblockUser: async (userId: string) => {
    const response = await apiClient.delete(`/users/${userId}/block`);
    return response.data as { success: boolean; blocked: boolean };
  },

  /** Quem eu bloqueei (Configurações › Privacidade). */
  listarBloqueados: async () =>
    (await apiClient.get('/me/bloqueados')).data as Array<{ id: string; name: string; avatar: string | null; gender: string | null; bloqueadoEm: string }>,
};

export const privatePhotosService = {
  requestAccess: async (userId: string) => {
    const response = await apiClient.post('/private-photos/requests', { userId });
    return response.data;
  },

  getRequests: async (params?: { status?: 'all' | 'pending' | 'approved' | 'denied' }) => {
    const response = await apiClient.get('/private-photos/requests', { params });
    return response.data;
  },

  approveRequest: async (requestId: string) => {
    const response = await apiClient.post(`/private-photos/requests/${requestId}/approve`);
    return response.data;
  },

  denyRequest: async (requestId: string) => {
    const response = await apiClient.post(`/private-photos/requests/${requestId}/deny`);
    return response.data;
  },

  revokeRequest: async (requestId: string) => {
    const response = await apiClient.post(`/private-photos/requests/${requestId}/revoke`);
    return response.data;
  },
};

export const invitesService = {
  listMine: async () => {
    const response = await apiClient.get('/invites');
    return response.data;
  },

  create: async () => {
    const response = await apiClient.post('/invites');
    return response.data;
  },

  revoke: async (inviteId: string) => {
    const response = await apiClient.post(`/invites/${inviteId}/revoke`);
    return response.data;
  },

  approve: async (inviteId: string) => {
    const response = await apiClient.post(`/invites/${inviteId}/approve`);
    return response.data;
  },

  deny: async (inviteId: string) => {
    const response = await apiClient.post(`/invites/${inviteId}/deny`);
    return response.data;
  },

  getRewardProgress: async (): Promise<{
    validatedCount: number;
    nextTier: { count: number; days: number; rewardType: string; label: string } | null;
    tiers: { count: number; days: number; rewardType: string; label: string; reached: boolean; granted: boolean }[];
    rewards: { rewardType: string; validInvitesCount: number; premiumDaysGranted: number; grantedAt: string }[];
    badges: { badgeType: string; earnedAt: string }[];
    recentEntries: {
      id: string;
      validationStatus: string;
      validatedAt: string | null;
      failedReason: string | null;
      actionsBitmask: number;
      validationDeadline: string | null;
      createdAt: string;
      inviteeName: string | null;
      inviteeAvatar: string | null;
    }[];
  }> => {
    const response = await apiClient.get('/invites/reward-progress');
    return response.data;
  },
};

// ── Programa de Indicação (Promotores) ──────────────────────────────────────
export type PromoterProfile = { id: string; fullName: string; pixKey: string; whatsapp: string | null; contactEmail: string | null; status: string; activatedAt: string };
export type PromoterCommission = { id: string; subscriptionAmount: number; commissionAmount: number; status: string; period: string | null; paidAt: string | null; createdAt: string };
export type PromoterStats = { invitesSent: number; totalSignups: number; totalSubscriptions: number; totalCommissionCents: number; pendingCents: number; approvedCents: number; paidCents: number; minPayoutCents: number };
export type PromoterReferredStatus = 'subscriber' | 'trial' | 'expired' | 'deactivated' | 'banned';
export type PromoterReferredUser = { id: string; name: string; avatar: string | null; status: PromoterReferredStatus; joinedAt: string; licenseEndAt: string | null };

export type PromoterHistory = { month: string; commissionCents: number; subscriptions: number; signups: number };
export type PromoterAsset = { id: string; title: string; caption: string; destination: 'community' | 'casa'; createdAt: string; url: string; mimeType: string; processing: boolean; isNew: boolean; archivedAt?: string | null; usarEm?: string | null; usarAte?: string | null; quandoPostar?: string };
export type PromoterHoje = { cliquesHoje: number; cliques7d: number; cadastrosHoje: number; cadastros7d: number; vendasHoje: number; vendasMes: number };
export type PromoterFaixa = { vendasMes: number; vendasParaFaixaAlta: number; taxaAtual: number };
export type PromoterDesafio = {
  semana: string; terminaEm: string; premioCents: number; posicao: number | null; cadastros: number; faltamParaSubir: number; participantes: number;
  top: { cadastros: number; voce: boolean }[]; ultimoCampeao: { nome: string; cadastros: number; semana: string } | null;
};
export const promoterService = {
  assets: async (admin = false): Promise<{ assets: PromoterAsset[]; newCount: number }> => (await apiClient.get('/promoter/assets', { params: { view: admin ? 'admin' : 'promoter' } })).data,
  markAssetsSeen: async (ids: string[]) => (await apiClient.post('/promoter/assets/seen', { ids })).data,
  recordAssetsVisit: async () => (await apiClient.post('/promoter/assets/visit')).data,
  assetsEngagement: async (): Promise<{ ativos: number; unicos: number; ultimos7: number; retornaram: number; porDia: { dia: string; total: number }[] }> =>
    (await apiClient.get('/admin/promoter-assets/engagement')).data,
  publishAsset: async (data: { title: string; caption: string; mediaId: string; destination: 'community' | 'casa'; usarEm?: string; usarAte?: string }) => (await apiClient.post('/admin/promoter-assets', data)).data,
  updateAsset: async (id: string, data: Pick<PromoterAsset, 'title' | 'caption' | 'destination'> & { usarEm?: string; usarAte?: string }) =>
    (await apiClient.patch(`/admin/promoter-assets/${encodeURIComponent(id)}`, data)).data,
  publicAssetsLink: async (renovar = false): Promise<{ token: string }> =>
    (renovar ? await apiClient.post('/admin/promoter-assets/public-link/renew') : await apiClient.get('/admin/promoter-assets/public-link')).data,
  publicAssets: async (token: string): Promise<{ assets: Array<Pick<PromoterAsset, 'id' | 'title' | 'caption' | 'destination' | 'createdAt' | 'url' | 'mimeType' | 'quandoPostar'>> }> =>
    (await apiClient.get(`/public/materiais/${encodeURIComponent(token)}`)).data,
  restoreAsset: async (id: string) => (await apiClient.post(`/admin/promoter-assets/${encodeURIComponent(id)}/restore`)).data,
  removeAsset: async (id: string) => (await apiClient.delete(`/admin/promoter-assets/${encodeURIComponent(id)}`)).data,
  // Posição do próprio promotor no ranking do mês (sem expor os outros).
  minhaPosicao: async (): Promise<{ posicao: number | null; total: number; periodo: string }> => {
    const response = await apiClient.get('/promoter/ranking');
    return response.data;
  },
  // Embaixador Oficial escolhe mostrar ou esconder o selo público.
  visibilidadeEmbaixador: async (oculto: boolean) => {
    const response = await apiClient.put('/embaixador/visibilidade', { oculto });
    return response.data;
  },
  activate: async (data: { fullName: string; pixKey: string; whatsapp?: string; contactEmail?: string; acceptTerms: true }) => {
    const response = await apiClient.post('/promoter/activate', data);
    return response.data;
  },
  trocarPix: async (pixKey: string, senha: string) => {
    const response = await apiClient.put('/promoter/pix', { pixKey, senha });
    return response.data as { ok: boolean; pixKey: string };
  },
  leave: async () => {
    const response = await apiClient.post('/promoter/leave');
    return response.data as { ok: boolean };
  },
  getProfile: async (): Promise<{ promoter: PromoterProfile | null }> => {
    const response = await apiClient.get('/promoter/profile');
    return response.data;
  },
  getDashboard: async (): Promise<{ promoter: PromoterProfile; stats: PromoterStats; history: PromoterHistory[]; commissions: PromoterCommission[]; referredUsers: PromoterReferredUser[]; referredCounts: Record<string, number>; hoje?: PromoterHoje; faixa?: PromoterFaixa; desafio?: PromoterDesafio }> => {
    const response = await apiClient.get('/promoter/dashboard');
    return response.data;
  },
};

export type SupportMessage = { id: string; senderType: 'promoter' | 'admin'; isAi?: boolean; message: string; imageUrl?: string | null; readAt: string | null; createdAt: string };

export type RankingPromotor = {
  posicao: number; userId: string; nome: string; avatar: string | null;
  assinantes: number; receitaCents: number; comissaoCents: number;
  renovacaoPct: number | null; embaixadorDesde: string | null; nota: string | null; sugerido: boolean;
};

export type ContoAdmin = {
  id: string; titulo: string; trecho: string; createdAt: string; categoria: string | null;
  status: 'publicado' | 'em_revisao'; motivo: string | null; votos: number; leituras: number;
  audios?: Array<{ id: string; url: string; duracaoSeg: number; transcricao: string | null }>;
  autor: { id: string; nome: string; email: string };
};

export const adminContosService = {
  listar: async (params: { status?: string; categoria?: string; page?: number }): Promise<{
    contos: ContoAdmin[]; temMais: boolean;
    contagem: { revisao: number; semCategoria: number; total: number };
    categorias: Array<{ slug: string; nome: string }>;
  }> => {
    const response = await apiClient.get('/admin/contos', { params });
    return response.data;
  },
  atualizar: async (id: string, data: { categoria?: string; status?: 'publicado' | 'em_revisao' }) => {
    const response = await apiClient.patch(`/admin/contos/${encodeURIComponent(id)}`, data);
    return response.data;
  },
  remover: async (id: string) => {
    const response = await apiClient.delete(`/admin/contos/${encodeURIComponent(id)}`);
    return response.data;
  },
  varredura: async (): Promise<{ analisados: number; segurados: number }> => {
    const response = await apiClient.post('/admin/contos/varredura');
    return response.data;
  },
};

export type VisitantesRelatorio = {
  dias: number;
  funil: Array<{ etapa: string; pessoas: number; pct: number }>;
  perdas: { naoCadastraram: number; soUmaPagina: number; desistiramNoCadastro: number; pctDesistenciaNoCadastro: number };
  porOrigem: Array<{ chave: string; visitantes: number; cadastraram: number; pct: number }>;
  porAparelho: VisitantesRelatorio['porOrigem'];
  porDominio: VisitantesRelatorio['porOrigem'];
};

export type RegiaoPublica = {
  uf: string;
  cadastrados: number;
  novos30Dias: number;
  porTipo: Array<{ tipo: string; total: number }>;
};

export type PerfilEspiado = {
  nome: string;
  cidade: string | null;
  estado: string;
  tipo: string | null;
  foto: string | null;
};

export const espiarService = {
  perfis: async (uf: string, interesse?: string, pagina = 1): Promise<{ uf: string; pagina: number; temMais: boolean; perfis: PerfilEspiado[] }> => {
    const response = await apiClient.get('/public/espiar', { params: { uf, interesse, pagina } });
    // A foto já vem no caminho /api/public/..., servido pelo mesmo backend.
    return response.data;
  },
  regiao: async (uf: string, interesse?: string): Promise<RegiaoPublica> => {
    const response = await apiClient.get('/public/regiao', { params: { uf, interesse } });
    return response.data;
  },
};

/** Casais e mulheres que entraram na semana (página do Instagram). */
export const movimentoService = {
  semana: async (): Promise<{ casais: number; mulheres: number; lugar: string } | null> => {
    const response = await apiClient.get('/public/movimento');
    return response.data?.movimento ?? null;
  },
};

export const regiaoPublicaService = {
  porUf: async (uf: string, interesse?: string): Promise<RegiaoPublica> => {
    const response = await apiClient.get('/public/regiao', { params: { uf, interesse } });
    return response.data;
  },
};

// Marca a etapa alcançada no cadastro. Só o nome da etapa: nada digitado.
export const marcarPassoCadastro = (evento: string) => {
  void apiClient.post('/analytics/signup-step', { evento }).catch(() => {});
};

export type TesteEspiar = {
  dias: number;
  semBotao: { visitantes: number; cadastros: number; assinantes: number; pctCadastro: number };
  comBotao: TesteEspiar['semBotao'];
  abriramEspiar: number;
  diferencaPct: number;
  confiavel: boolean;
};

export type CadastroPassos = {
  dias: number;
  etapas: Array<{ etapa: string; pessoas: number; pct: number; perdeu: number }>;
  travas: Array<{ campo: string; pessoas: number; vezes: number }>;
};

export type UsoDoApp = {
  dias: number;
  visitas: { app: { visitas: number; pessoas: number }; navegador: { visitas: number; pessoas: number } };
  contas: {
    comApp: { total: number; assinantes: number; pctAssina: number };
    semApp: { total: number; assinantes: number; pctAssina: number };
  };
  porSistema: Array<{ sistema: string; pessoas: number; peloApp: number; pctApp: number }>;
};

export type RelatorioExclusoes = {
  dias: number;
  motivo: string | null;
  total: number;
  eramPremium: number;
  cardsPorEstado?: Array<{
    label: string; exclusoes: number; premium: number; novos: number; total: number;
    pctDoEstado: number; saidasPor100Novos: number | null; motivoTop: string; motivoTopQtd: number;
  }>;
  cardsPorMotivo?: Array<{
    motivo: string; exclusoes: number; premium: number; pctDoTotal: number;
    estadosTop: Array<{ uf: string; qtd: number }>;
  }>;
  mediaDeVidaEmDias: number | null;
  porMotivo: Array<{ motivo: string; total: number; pct: number }>;
  porDia: Array<{ dia: string; total: number }>;
  porGenero: Array<{ chave: string; total: number }>;
  porEstado: Array<{ chave: string; total: number }>;
  recentes: Array<{
    em: string; nome: string | null; email: string | null; motivo: string | null;
    motivoTexto: string | null; genero: string | null; cidade: string | null;
    estado: string | null; eraPremium: boolean; diasDeVida: number | null;
  }>;
};

export const adminDenunciasIaService = {
  triagem: async (): Promise<{ analisadas: number; graves: number }> => {
    const response = await apiClient.post('/admin/reports/triagem');
    return response.data;
  },
};

type PessoaQueCurtiu = { id: string; nome: string; avatar: string | null; tipo: string | null; cidade: string | null; estado: string | null };
export type CurtidaRecebida = {
  id: string; em: string; reacao: string | null; tipo: 'foto' | 'post';
  miniatura: string | null; postId: string | null; pessoa: PessoaQueCurtiu;
};
export type Fa = { pessoa: PessoaQueCurtiu; total: number };

// Quem curtiu minhas fotos e publicações, numa lista só (Premium).
export const curtidasRecebidasService = {
  listar: async (pagina = 1): Promise<{ pagina: number; temMais: boolean; curtidas: CurtidaRecebida[]; quemMaisCurtiu: Fa[] }> => {
    const response = await apiClient.get('/profile/curtidas-recebidas', { params: { pagina } });
    return response.data;
  },
};

export type RecadoDoMural = {
  id: string;
  conteudo: string;
  status: 'pendente' | 'aprovado' | 'recusado';
  criadoEm: string;
  autor: { id: string; nome: string; avatar: string | null; tipo: string | null; cidade: string | null; estado: string | null };
};

// Mural do perfil: recado público que só aparece depois que o dono aprova.
export const muralService = {
  listar: async (donoId: string): Promise<{ recados: RecadoDoMural[]; ehDono: boolean }> => {
    const response = await apiClient.get(`/users/${encodeURIComponent(donoId)}/mural`);
    return response.data;
  },
  escrever: async (donoId: string, conteudo: string) => {
    const response = await apiClient.post(`/users/${encodeURIComponent(donoId)}/mural`, { conteudo });
    return response.data;
  },
  decidir: async (id: string, acao: 'aprovar' | 'recusar') => {
    const response = await apiClient.patch(`/mural/${encodeURIComponent(id)}`, { acao });
    return response.data;
  },
  apagar: async (id: string) => {
    const response = await apiClient.delete(`/mural/${encodeURIComponent(id)}`);
    return response.data;
  },
};

// Capa do perfil: até 2 fotos públicas e a opção de aparecer borrada.
export const capaService = {
  salvar: async (dados: { mediaIds?: string[]; borrada?: boolean }): Promise<{
    capa: Array<{ mediaId: string; url: string }>; capaBorrada: boolean; capaEscolhida: boolean;
  }> => {
    const response = await apiClient.put('/profile/capa', dados);
    return response.data;
  },
};

export type MotivoNota = { id: string; rotulo: string };
export const notaDoAppService = {
  pendente: async (): Promise<{ perguntar: boolean; perguntarMotivo?: { id: string; nota: number }; motivos?: MotivoNota[] }> => {
    const response = await apiClient.get('/app-rating/pendente');
    return response.data;
  },
  enviar: async (nota: number, sugestao?: string, motivos?: string[]) => {
    const response = await apiClient.post('/app-rating', { nota, sugestao, motivos });
    return response.data;
  },
  /** Motivo da nota baixa dada antes sem explicação. Vazio = "agora não" (não pergunta mais). */
  motivo: async (id: string, motivos: string[], sugestao?: string) => {
    const response = await apiClient.post(`/app-rating/${encodeURIComponent(id)}/motivo`, { motivos, sugestao });
    return response.data;
  },
};

export type RelatorioNotas = {
  dias: number;
  total: number;
  media: number | null;
  nps: number | null;
  promotores: number;
  neutros: number;
  detratores: number;
  distribuicao: Array<{ nota: number; total: number }>;
  motivosDasBaixas: Array<MotivoNota & { total: number }>;
  baixasComMotivo: number;
  respostas: Array<{
    nota: number; sugestao: string | null; em: string; nome: string | null;
    local: string | null; tipo: string | null; assinante: boolean;
  }>;
};

export type ComentarioNota = { nota: number; sugestao: string | null; motivos: MotivoNota[]; em: string; nome: string | null; local: string | null; tipo: string | null; assinante: boolean };
export const adminNotasService = {
  relatorio: async (dias: number): Promise<RelatorioNotas> => {
    const response = await apiClient.get('/admin/analytics/notas', { params: { dias } });
    return response.data;
  },
  comentarios: async (p: { dias: number; faixa: string; pagina: number; busca?: string }): Promise<{ total: number; pagina: number; paginas: number; itens: ComentarioNota[] }> => {
    const response = await apiClient.get('/admin/analytics/notas/comentarios', { params: p });
    return response.data;
  },
};

export type RelatorioRitmo = {
  dias: number;
  porDiaDaSemana: Array<{ dia: string; aberturas: number; pessoas: number }>;
  serie: Array<{ dia: string; entraram: number; sairam: number; saldo: number; taxa: number }>;
  totais: { entraram: number; sairam: number; saldo: number; taxaDeSaida: number };
};

export const adminRitmoService = {
  relatorio: async (dias: number): Promise<RelatorioRitmo> => {
    const response = await apiClient.get('/admin/analytics/ritmo', { params: { dias } });
    return response.data;
  },
};

export type ResumoPedidos = {
  total: number; aceitos: number; excluidos: number; aguardando: number; ignorados: number;
  taxaAceite: number | null; medianaHorasAteAceitar: number | null;
};
export type RelatorioPedidos = {
  dias: number;
  geral: ResumoPedidos;
  comDestaque: ResumoPedidos;
  semDestaque: ResumoPedidos;
  destaque: { vendidos: number; tokensGastos: number; custoPorDestaque: number };
  porTipo: Array<ResumoPedidos & { tipo: string }>;
};

export const adminPedidosService = {
  relatorio: async (dias: number): Promise<RelatorioPedidos> => {
    const response = await apiClient.get('/admin/analytics/pedidos', { params: { dias } });
    return response.data;
  },
};

export type TipoAvisoTelegram = { id: string; rotulo: string; descricao: string };
export type ContatoAvisoTelegram = {
  id: string;
  nome: string;
  email: string;
  telegramConectado: boolean;
  avisos: string[];
  personalizado: boolean;
  extra?: boolean;
};

export type FinancaEstado = {
  uf: string;
  usuarios: number;
  assinantes: number;
  receitaCents: number;
  pagamentos: number;
  ganhaCents: number;
  ganhaNovosCents: number;
  ganhaRenovCents: number;
  ganhaPagamentos: number;
  perdidaCents: number;
  perdidos: number;
};
export type FinancasPorEstado = {
  dias: number;
  geradoEm: string;
  cartaoErro: string | null;
  totais: { assinantes: number; receitaCents: number; ganhaCents: number; perdidaCents: number; perdidos: number; semUsuarioCents: number; semUsuarioPagamentos: number };
  estados: FinancaEstado[];
};
export const financasEstadoService = {
  buscar: async (dias: number): Promise<FinancasPorEstado> => {
    const res = await apiClient.get('/admin/finance/estados', { params: { dias }, timeout: 45000 });
    return res.data;
  },
};

export type DesempenhoServidor = {
  horas: number;
  limites: { cpu: number; memoria: number; disco: number };
  recursos: Array<{ em: string; cpu: number; memoria: number; disco: number; cpuMax: number }>;
  respostas: Array<{ em: string; pedidos: number; mediaMs: number; p95Ms: number; maxMs: number; erros: number }>;
  rotasLentas: Array<{ rota: string; pedidos: number; mediaMs: number; maxMs: number; totalSeg: number }>;
};
export type ConsultasPesadas = {
  disponivel: boolean;
  desde: string | null;
  motivo?: string;
  consultas: Array<{ chamadas: number; mediaMs: number; maxMs: number; totalSeg: number; linhas: number; sql: string }>;
};
export const desempenhoService = {
  buscar: async (horas: 24 | 168): Promise<DesempenhoServidor> => (await apiClient.get('/admin/desempenho', { params: { horas } })).data,
  consultas: async (): Promise<ConsultasPesadas> => (await apiClient.get('/admin/desempenho/consultas')).data,
  zerarConsultas: async () => (await apiClient.post('/admin/desempenho/consultas/zerar')).data as { ok: boolean },
};

export type SituacaoVerificacao = {
  podeVerificar: boolean;
  /** Só mulher: verificar dá acesso grátis para sempre. Os outros ganham só o selo. */
  acessoVitalicio?: boolean;
  genero?: string | null;
  verificada: boolean;
  acessoAte: string | null;
  pedido: { codigo: string; status: 'aguardando_foto' | 'expirado' | 'em_analise' | 'aprovada' | 'recusada' | string; motivo: string | null; enviadoEm: string | null } | null;
};
export type PedidoVerificacao = {
  id: string;
  userId: string;
  nome: string;
  email: string | null;
  genero: string | null;
  eraHomem?: boolean;
  contaDesde: string | null;
  codigo: string;
  enviadoEm: string | null;
  motivo?: string | null;
  recusadaEm?: string | null;
  selfie: string | null;
  fotosDoPerfil: string[];
  fotosPrivadas?: string[];
  /** Dados do arquivo original da selfie (câmera, data, marcas de IA). Null em pedidos antigos. */
  dadosDaFoto?: DadosDaFoto | null;
  /** Quando o código foi gerado (para comparar com a data da foto). */
  codigoEm?: string | null;
};
export const verificacaoService = {
  situacao: async (): Promise<SituacaoVerificacao> => (await apiClient.get('/verificacao')).data,
  gerarCodigo: async (): Promise<{ codigo: string }> => (await apiClient.post('/verificacao/codigo')).data,
  enviar: async (mediaId: string, dadosDaFoto?: DadosDaFoto) => (await apiClient.post('/verificacao/enviar', { mediaId, dadosDaFoto })).data as { ok: boolean },
  listarPendentes: async (): Promise<{ pedidos: PedidoVerificacao[] }> => (await apiClient.get('/admin/verificacoes')).data,
  listarRecusadas: async (): Promise<{ pedidos: PedidoVerificacao[]; diasGuardada: number }> => (await apiClient.get('/admin/verificacoes/recusadas')).data,
  melhorarMotivo: async (rascunho: string, genero?: string | null): Promise<{ texto: string }> =>
    (await apiClient.post('/admin/verificacoes/melhorar-motivo', { rascunho, genero })).data,
  decidir: async (id: string, acao: 'aprovar' | 'recusar', motivo?: string) =>
    (await apiClient.post(`/admin/verificacoes/${id}/${acao}`, { motivo })).data as { ok: boolean },
};

export const TIPOS_DE_PERFIL =['Mulher', 'Homem', 'Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)', 'Transexual', 'Crossdresser (CD)', 'Travesti'] as const;

export type PedidoTrocaGenero = {
  id: string;
  userId: string;
  name: string;
  email: string | null;
  avatar: string | null;
  premium: boolean;
  userCreatedAt: string | null;
  currentGender: string | null;
  requestedGender: string;
  reason: string;
  createdAt: string;
  pedidosAnteriores?: number;
  suspeito?: boolean;
};

export const trocaGeneroService = {
  pedir: async (gender: string, reason: string) => {
    const response = await apiClient.post('/profile/gender-change-request', { gender, reason });
    return response.data as { ok: boolean };
  },
  situacao: async (): Promise<{ request: { requestedGender: string; status: string; createdAt: string; reviewedAt: string | null; reviewNote: string | null } | null }> => {
    const response = await apiClient.get('/profile/gender-change-request');
    return response.data;
  },
  /** Admin corrige o tipo do perfil na hora (fakes): perde o selo, prazo grátis nunca aumenta. */
  mudarPeloAdmin: async (userId: string, gender: string): Promise<{ ok: boolean; gender: string; perdeuVerificacao: boolean }> => {
    const response = await apiClient.post(`/admin/users/${encodeURIComponent(userId)}/gender`, { gender });
    return response.data;
  },
  listarPendentes: async (): Promise<{ requests: PedidoTrocaGenero[] }> => {
    const response = await apiClient.get('/admin/gender-change-requests');
    return response.data;
  },
  decidir: async (id: string, acao: 'approve' | 'reject', note?: string) => {
    const response = await apiClient.post(`/admin/gender-change-requests/${id}/${acao}`, { note });
    return response.data as { ok: boolean };
  },
};

export type CrescimentoLocal ={ label: string; novos: number; total: number; growth: number };
export type CidadesPorPeriodo = {
  de: string;
  ate: string;
  novosNoPeriodo: number;
  semCidade: number;
  semEstado: number;
  totalCidades: number;
  cidades: CrescimentoLocal[];
  estados: CrescimentoLocal[];
};

export const adminCidadesPeriodoService = {
  buscar: async (de: string, ate: string): Promise<CidadesPorPeriodo> => {
    const response = await apiClient.get('/admin/analytics/cidades-periodo', { params: { de, ate } });
    return response.data;
  },
};

export const adminTelegramService = {
  // Outro telefone ligado ao bot, sem conta de admin.
  adicionarTelefone: async (nome: string) => {
    const response = await apiClient.post('/admin/telegram-avisos/extras', { nome });
    return response.data as { id: string; url: string };
  },
  removerTelefone: async (id: string) => {
    const response = await apiClient.delete(`/admin/telegram-avisos/extras/${encodeURIComponent(id)}`);
    return response.data as { ok: boolean };
  },
  listar: async (): Promise<{ botConfigurado: boolean; tipos: TipoAvisoTelegram[]; contatos: ContatoAvisoTelegram[]; extras?: ContatoAvisoTelegram[] }> => {
    const response = await apiClient.get('/admin/telegram-avisos');
    return response.data;
  },
  salvar: async (userId: string, avisos: string[]) => {
    const response = await apiClient.put('/admin/telegram-avisos', { userId, avisos });
    return response.data as { ok: boolean; avisos: string[] };
  },
  testar: async (userId: string) => {
    const response = await apiClient.post('/admin/telegram-avisos/teste', { userId });
    return response.data as { ok: boolean };
  },
  gerarLink: async (userId: string) => {
    const response = await apiClient.post('/admin/telegram-avisos/link', { userId });
    return response.data as { url: string };
  },
  desconectar: async (userId: string) => {
    const response = await apiClient.post('/admin/telegram-avisos/desconectar', { userId });
    return response.data as { ok: boolean };
  },
};

export type MesDaBase = {
  mes: string; novos: number; saidas: number; base: number; parcial: boolean; novosAteODia: number;
  novosAssinantes: number; pagantes: number;
};
export type PaisDaBase = { pais: 'BR' | 'PT' | 'OUTROS'; nome: string; assinantesAtivos: number; meses: MesDaBase[] };
export type CrescimentoBase = {
  meses: MesDaBase[]; mesAtual: string; diaAtual: number;
  assinantesAtivos: number; assinantesDisponivel: boolean; paises: PaisDaBase[];
};

export const adminCrescimentoService = {
  relatorio: async (): Promise<CrescimentoBase> => {
    const response = await apiClient.get('/admin/analytics/crescimento-base');
    return response.data;
  },
};

export const adminExclusoesService = {
  relatorio: async (dias: number, motivo?: string): Promise<RelatorioExclusoes> => {
    const response = await apiClient.get('/admin/analytics/exclusoes', { params: { dias, motivo } });
    return response.data;
  },
};

export const adminVisitantesService = {
  usoDoApp: async (dias: number): Promise<UsoDoApp> => {
    const response = await apiClient.get('/admin/analytics/uso-do-app', { params: { dias } });
    return response.data;
  },
  testeEspiar: async (dias: number): Promise<TesteEspiar> => {
    const response = await apiClient.get('/admin/analytics/teste-espiar', { params: { dias } });
    return response.data;
  },
  cadastroPassos: async (dias: number): Promise<CadastroPassos> => {
    const response = await apiClient.get('/admin/analytics/cadastro-passos', { params: { dias } });
    return response.data;
  },
  relatorio: async (dias: number): Promise<VisitantesRelatorio> => {
    const response = await apiClient.get('/admin/analytics/visitantes', { params: { dias } });
    return response.data;
  },
  // Visitas (1ª tela da sessão) e cadastros por rede social; anúncio separado.
  redesSociais: async (dias: number): Promise<{ dias: number; linhas: Array<{ rotulo: string; rede: string; pago: boolean; visitas: number; cadastros: number }> }> => {
    const response = await apiClient.get('/admin/analytics/redes-sociais', { params: { dias } });
    return response.data;
  },
  // Origem gravada no próprio cadastro (desde 14/10/2026): 7, 30 ou 90 dias.
  cadastrosPorOrigem: async (dias: number): Promise<{ dias: number; canais: Array<{ canal: string; cadastros: number; pagantes: number; pctPagantes: number; mulheres: number; casais: number }> }> => {
    const response = await apiClient.get('/admin/analytics/cadastros-por-origem', { params: { dias } });
    return response.data;
  },
};

export const adminPromoterService = {
  ranking: async (periodo: 'mes' | '3meses' | 'total'): Promise<{ periodo: string; ranking: RankingPromotor[] }> => {
    const response = await apiClient.get('/admin/promoters/ranking', { params: { periodo } });
    return response.data;
  },
  condecorar: async (userId: string, nota?: string) => {
    const response = await apiClient.post(`/admin/promoters/${encodeURIComponent(userId)}/embaixador`, { nota });
    return response.data;
  },
  revogarEmbaixador: async (userId: string) => {
    const response = await apiClient.delete(`/admin/promoters/${encodeURIComponent(userId)}/embaixador`);
    return response.data;
  },
  listPromoters: async (): Promise<{ promoters: Array<{
    id: string; userId: string; fullName: string; pixKey: string; whatsapp: string | null; contactEmail: string | null;
    status: string; activatedAt: string; userName: string; userEmail: string; userAvatar: string | null;
    totalSubscriptions: number; pendingCents: number; approvedCents: number; paidCents: number;
  }>; minPayoutCents: number }> => {
    const response = await apiClient.get('/admin/promoters');
    return response.data;
  },
  listCommissions: async (status?: string) => {
    const response = await apiClient.get('/admin/promoter-commissions', { params: status ? { status } : {} });
    return response.data;
  },
  updateCommissionStatus: async (id: string, status: 'pending' | 'approved' | 'paid' | 'cancelled') => {
    const response = await apiClient.patch(`/admin/promoter-commissions/${id}`, { status });
    return response.data;
  },
  batchApprove: async (period: string) => {
    const response = await apiClient.post('/admin/promoter-commissions/batch-approve', { period });
    return response.data;
  },
  batchPay: async (data: { period?: string; promoterUserId?: string; valorCents?: number }): Promise<{ ok: boolean; paid: number; promotersPaid: number; receiptsSent: number; chatAvisos?: number; skippedBelowThreshold: number }> => {
    const response = await apiClient.post('/admin/promoter-commissions/batch-pay', data);
    return response.data;
  },
  listSupportChats: async (): Promise<{ chats: Array<{ userId: string; fullName: string; pixKey: string; isPromoter?: boolean; userEmail: string; userAvatar: string | null; lastMessage: string | null; lastMessageAt: string | null; unreadCount: number; humanRequested?: boolean; officialAmbassador?: boolean }> }> => {
    const response = await apiClient.get('/admin/promoter-support');
    return response.data;
  },
  getSupportMessages: async (userId: string): Promise<{ messages: SupportMessage[] }> => {
    const response = await apiClient.get(`/admin/promoter-support/${userId}`);
    return response.data;
  },
  getSupportAi: async (): Promise<{ enabled: boolean; instructions: string; apiKeyConfigured: boolean }> => {
    const response = await apiClient.get('/admin/support-ai');
    return response.data;
  },
  saveSupportAi: async (data: { enabled: boolean; instructions: string }) => {
    const response = await apiClient.put('/admin/support-ai', data);
    return response.data;
  },
  melhorarRespostaSuporte: async (userId: string, rascunho: string): Promise<{ texto: string }> =>
    (await apiClient.post(`/admin/promoter-support/${userId}/melhorar`, { rascunho })).data,
  sendSupportMessage: async (userId: string, message: string, imageUrl?: string) => {
    const response = await apiClient.post(`/admin/promoter-support/${userId}`, { message, imageUrl });
    return response.data;
  },
  sendMonthlySummary: async (period: string): Promise<{ sent: number; errors: number; skipped: number; total: number; period: string; dueDate: string }> => {
    const response = await apiClient.post('/admin/promoters/send-monthly-summary', { period }, { timeout: 10 * 60 * 1000 });
    return response.data;
  },
  sendIncentive: async (): Promise<{ sent: number; errors: number; skipped: number; total: number }> => {
    const response = await apiClient.post('/admin/promoters/send-incentive', {}, { timeout: 10 * 60 * 1000 });
    return response.data;
  },
  // Comunicado unico: dryRun devolve a previa sem enviar nada.
  previewRulesNotice: async (): Promise<{
    dryRun: true; total: number; jaReceberam: number; semEmail: number;
    promotores: Array<{ userId: string; nome: string; email: string | null; saldoCents: number; aprovadoCents: number; creditadoCents: number; jaRecebeu: boolean; textoNoApp: string }>;
  }> => {
    const response = await apiClient.post('/admin/promoters/send-rules-notice', { dryRun: true });
    return response.data;
  },
  sendRulesNotice: async (): Promise<{ enviados: number; erros: number; jaReceberam: number; semEmail: number; total: number }> => {
    const response = await apiClient.post('/admin/promoters/send-rules-notice', {}, { timeout: 10 * 60 * 1000 });
    return response.data;
  },
};

export const promoterSupportService = {
  // Cliente pede atendente humano: a IA sai da conversa e a equipe é avisada.
  requestHuman: async (): Promise<{ ok: boolean; jaEstavaComEquipe: boolean }> => {
    const response = await apiClient.post('/promoter/support/human');
    return response.data;
  },
  getMessages: async (): Promise<{ messages: SupportMessage[]; typing?: boolean; humanRequested?: boolean }> => {
    const response = await apiClient.get('/promoter/support');
    return response.data;
  },
  sendMessage: async (message: string, imageUrl?: string) => {
    const response = await apiClient.post('/promoter/support', { message, ...(imageUrl ? { imageUrl } : {}) });
    return response.data;
  },
  getUnreadCount: async (): Promise<{ count: number }> => {
    const response = await apiClient.get('/promoter/support/unread-count');
    return response.data;
  },
};

// Suporte geral (qualquer usuário) — mesmos endpoints, agora sem gate de promotor.
// Nome próprio para leitura clara fora do contexto de promotor (ex.: modal do PIX).
export const supportService = promoterSupportService;

export const testimonialsService = {
  create: async (profileUserId: string, content: string, mediaIds?: string[], encontroId?: string) => {
    const response = await apiClient.post('/testimonials', { profileUserId, content, ...(mediaIds?.length ? { mediaIds } : {}), ...(encontroId ? { encontroId } : {}) });
    return response.data;
  },
  respond: async (testimonialId: string, accept: boolean) => {
    const response = await apiClient.post(`/testimonials/${testimonialId}/respond`, { accept });
    return response.data;
  },
};

// Location Service
export const eventoPublicoService = {
  // Link para divulgar o evento fora do app (com o convite, se for promotor).
  link: async (eventId: string): Promise<{ url: string; promotor: boolean; podeSerPromotor: boolean }> => {
    const response = await apiClient.get(`/events/${encodeURIComponent(eventId)}/link-publico`);
    return response.data;
  },
};

export const locationService = {
  getCities: async (query?: string, limit: number = 20) => {
    const response = await apiClient.get('/cities', { params: { q: query, limit } });
    return response.data;
  },

  // Cadastros novos nos últimos 30 dias no estado e no país (aviso de crescimento).
  getCrescimento: async (): Promise<{
    uf: string | null; portugal: boolean; novosPais30d: number; altaPaisPct: number | null;
    novosEstado30d: number | null; altaEstadoPct: number | null;
  }> => {
    const response = await apiClient.get('/comunidade/crescimento');
    return response.data;
  },

  // Quanta gente ativa há na região (raio com mais gente que a própria cidade).
  getRegiao: async (): Promise<{ mostrar: boolean; raioKm?: number; naRegiao?: number }> => {
    const response = await apiClient.get('/location/regiao');
    return response.data;
  },

  getNearestCity: async (lat: number, lon: number) => {
    const response = await apiClient.get('/cities/nearest', { params: { lat, lon } });
    return response.data;
  },

  /** atualizarCidade só no botão de GPS do próprio Perfil: nas outras telas a cidade do cadastro não muda. */
  updateLocation: async (lat: number, lng: number, opcoes?: { atualizarCidade?: boolean }) => {
    const response = await apiClient.put('/location', { lat, lng, ...(opcoes?.atualizarCidade ? { atualizarCidade: true } : {}) });
    return response.data;
  },

  registerVisit: async (targetUserId: string) => {
    const response = await apiClient.post(`/users/${targetUserId}/visit`);
    return response.data;
  },
};

export const onboardingService = {
  getSuggestions: async (params: { lookingFor: string[]; city?: string; state?: string }) => {
    const response = await apiClient.get('/onboarding/suggestions', {
      params: {
        lookingFor: params.lookingFor.join(','),
        city: params.city,
        state: params.state,
      },
    });
    return response.data;
  },
};

// Subscriptions Service
export type OfertaAnual = { planId: string; precoCents: number; mensalCents: number; tokens: number };

export const subscriptionsService = {
  getPlans: async () => {
    const response = await apiClient.get('/subscriptions/plans');
    return response.data;
  },

  /** Plano anual para quem vai renovar no Pix; null para todos os outros. */
  getAnual: async (): Promise<OfertaAnual | null> => {
    const response = await apiClient.get('/subscriptions/anual');
    return response.data?.oferta ?? null;
  },

  getDiscount: async () => {
    const response = await apiClient.get('/subscriptions/discount');
    return response.data;
  },

  /** Formas de pagamento e em quais delas o gateway exige CPF/CNPJ do pagador. */
  getPaymentMethods: async (): Promise<Array<{
    method: 'PIX' | 'CREDIT_CARD' | 'BOLETO';
    gateway: string | null;
    documentRequired: boolean;
    nameRequired?: boolean;
  }>> => {
    const response = await apiClient.get('/subscriptions/payment-methods');
    return response.data;
  },

  getStatus: async () => {
    const response = await apiClient.get('/subscriptions/status');
    return response.data;
  },

  checkout: async (
    planId: string,
    billingType: 'PIX' | 'BOLETO' | 'CREDIT_CARD' = 'PIX',
    billingData?: {
      billingLegalName?: string;
      billingDocument?: string;
      billingPersonType?: 'PF' | 'PJ';
      pagePath?: string;
    }
  ) => {
    const response = await apiClient.post('/subscriptions/checkout', {
      planId,
      billingType,
      ...billingData,
    });
    return response.data;
  },

  cancel: async (reason?: string) => {
    const response = await apiClient.post('/subscriptions/cancel', { reason });
    return response.data;
  },
};

// Events Service
export const eventsService = {
  createEvent: async (data: any) => {
    const response = await apiClient.post('/events', data);
    return response.data;
  },

  getEvents: async (params?: { myEvents?: boolean; upcoming?: boolean; city?: string }) => {
    const response = await apiClient.get('/events', { params });
    return response.data;
  },

  /** Confirma presença e entra no chat do grupo do evento. 403 = premium. */
  attendEvent: async (eventId: string): Promise<{ ok: boolean; groupId: string; attendeesCount: number }> => {
    const response = await apiClient.post(`/events/${eventId}/attend`);
    return response.data;
  },

  /** Desconfirma presença. O organizador continua no grupo que ele criou. */
  leaveEvent: async (eventId: string): Promise<{ ok: boolean; attendeesCount: number }> => {
    const response = await apiClient.delete(`/events/${eventId}/attend`);
    return response.data;
  },

  /** Só quem criou: muda os dados do evento (avisa confirmados se mudar data/hora/local). */
  editarEvento: async (eventId: string, data: Record<string, unknown>): Promise<{ ok: boolean; event: any; avisados: number }> =>
    (await apiClient.patch(`/events/${eventId}`, data)).data,

  /** Só quem criou: cancela e apaga o evento (avisa quem confirmou). */
  excluirEvento: async (eventId: string): Promise<{ ok: boolean; avisados: number }> =>
    (await apiClient.delete(`/events/${eventId}`)).data,
};

// Admin Service
export const reportsService = {
  submit: async (data: {
    targetType: 'user' | 'post' | 'photo' | 'message' | 'story';
    targetId: string;
    targetName?: string;
    reason: string;
    details?: string;
  }) => {
    const response = await apiClient.post('/reports', data);
    return response.data;
  },
};

export type ConversionFunnel = {
  funnel: Array<{ stage: string; count: number }>;
  overallConversionPct: number;
  nonConverters: { total: number; neverEngaged: number; engagedNoPix: number; generatedPixNoPay: number };
  conversionByEngagement: {
    engaged: { total: number; converted: number; ratePct: number };
    notEngaged: { total: number; converted: number; ratePct: number };
  };
};

export type PixAbandoner = {
  id: string;
  name: string;
  email: string;
  city: string;
  state: string;
  attempts: number;
  lastGeneratedAt: string | null;
};

export type MissingStateUser = {
  id: string;
  name: string;
  email: string;
  city: string;
  suggestedState: string | null;
  ambiguous: boolean;
};

export type SubscriptionAnalytics = {
  product: { id: string; code: string; name: string };
  currency: string;
  generatedAt: string;
  summary: {
    activeSubscribers: number;
    payingCustomersAllTime: number;
    newLast12mo: number;
    churnedLast12mo: number;
    revenueLast12moCents: number;
    mrrCents: number;
    arpuCents: number;
    churnRatePct: number;
    retentionRatePct: number;
    projectedNext12moCents: number;
    netMonthlyGrowthPct: number;
  };
  monthly: Array<{ month: string; revenueCents: number; cardRevenueCents?: number; newCustomers: number; renewals: number; churned: number }>;
  /** Últimos 60 dias, dia no fuso de Brasília. Ausente em versões antigas do Hub. */
  daily?: Array<{ day: string; revenueCents: number; cardRevenueCents?: number; newCustomers: number; renewals: number; churned: number }>;
  projection: Array<{ month: string; projectedRevenueCents: number }>;
  /** Triais (teste grátis) que viraram assinatura; null se o extrato do Hub não respondeu. */
  triais?: {
    total: number; emAndamento: number; encerrados: number; convertidos: number; taxaPct: number;
    porDia: Record<string, number>; porMes: Record<string, number>;
  } | null;
  /** Cadastros de cada dia/mês e quantos DESSES já assinaram (em qualquer data). */
  cadastros?: {
    porDia: Record<string, { cadastros: number; assinaram: number }>;
    porMes: Record<string, { cadastros: number; assinaram: number }>;
  } | null;
  /** Compras de tokens pagas (centavos). Somam no faturamento, não em MRR/churn/ARPU. */
  tokens?: {
    total12mCents: number; compras12m: number; compradores12m: number;
    porDia: Record<string, number>; porMes: Record<string, number>;
  } | null;
};

export type MetodoPagamento = 'pix' | 'credit_card' | 'boleto';
export type FormasDePagamento = {
  desde: string | null;
  geradoEm: string;
  metodos: Array<{ metodo: MetodoPagamento; pagamentos: number; valorCents: number; clientes: number; renovacoes: number; primeiroPagamentoEm: string | null }>;
  mensal: Array<{ month: string } & Record<MetodoPagamento, { pagamentos: number; valorCents: number }>>;
  naoPagas: Array<{ metodo: MetodoPagamento; status: 'failed' | 'pending'; qtd: number }>;
  cartaoErro: string | null;
};

export const adminService = {
  // Analista IA: a pergunta vira tarefa no servidor; a tela consulta o resultado.
  perguntarAnalista: async (data: {
    pergunta: string;
    abaAtiva?: string;
    paineis: Array<{ nome: string; aba?: string; filtros?: unknown; dados: unknown; atualizadoEm?: string }>;
    historico: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<{ id: string }> => {
    const response = await apiClient.post('/admin/analista', data, { timeout: 30000 });
    return response.data;
  },
  resultadoAnalista: async (id: string): Promise<{ status: 'pendente' | 'pronto' | 'erro'; resposta?: string | null; modelo?: string | null; message?: string }> => {
    const response = await apiClient.get(`/admin/analista/${encodeURIComponent(id)}`);
    return response.data;
  },
  getPendingPhotos: async () => {
    const response = await apiClient.get('/admin/photos');
    return response.data;
  },

  approvePhoto: async (photoId: string) => {
    const response = await apiClient.put(`/admin/photos/${photoId}/approve`);
    return response.data;
  },

  rejectPhoto: async (photoId: string) => {
    const response = await apiClient.put(`/admin/photos/${photoId}/reject`);
    return response.data;
  },

  deletePhoto: async (photoId: string) => {
    const response = await apiClient.delete(`/admin/photos/${photoId}`);
    return response.data;
  },

  receitaPorCanal: async (params: { city?: string; state?: string; createdFrom?: string; createdTo?: string }): Promise<{ canais: Array<{ canal: string; receitaCents: number; pagantes: number }>; indisponivel?: boolean }> =>
    (await apiClient.get('/admin/finance/receita-por-canal', { params })).data,
  getUsers: async (params?: { page?: number; limit?: number; search?: string; city?: string; state?: string; createdFrom?: string; createdTo?: string; origem?: string; canal?: string; verificado?: string; situacao?: string }) => {
    const response = await apiClient.get('/admin/users', { params });
    return response.data;
  },

  banUser: async (userId: string) => {
    const response = await apiClient.put(`/admin/users/${userId}/ban`);
    return response.data;
  },

  unbanUser: async (userId: string) => {
    const response = await apiClient.put(`/admin/users/${userId}/unban`);
    return response.data;
  },

  deactivateUser: async (userId: string) => {
    const response = await apiClient.put(`/admin/users/${userId}/deactivate`);
    return response.data;
  },

  // Perfis de vitrine (seed/manada)
  getShowcaseProfiles: async (): Promise<{ profiles: Array<{ id: string; name: string; email: string | null; avatar: string | null; gender: string | null; city: string | null; state: string | null; postsCount: number; storiesTotal: number; storiesActive: number; mediaCount: number }> }> => {
    const response = await apiClient.get('/admin/showcase');
    return response.data;
  },
  setShowcase: async (userId: string, showcase: boolean) => {
    const response = await apiClient.put(`/admin/users/${userId}/showcase`, { showcase });
    return response.data;
  },
  runShowcaseRotation: async (): Promise<{ ok: boolean; profiles: number; storiesCreated: number; postsBumped: number }> => {
    const response = await apiClient.post('/admin/showcase/run-rotation');
    return response.data;
  },
  getNameChangeRequests: async (): Promise<{ requests: Array<{ id: string; userId: string; currentName: string | null; requestedName: string; reason: string | null; email: string | null; avatar: string | null; gender: string | null; createdAt: string }> }> => {
    const response = await apiClient.get('/admin/name-change-requests');
    return response.data;
  },
  approveNameChange: async (id: string) => {
    const response = await apiClient.post(`/admin/name-change-requests/${id}/approve`);
    return response.data;
  },
  rejectNameChange: async (id: string) => {
    const response = await apiClient.post(`/admin/name-change-requests/${id}/reject`);
    return response.data;
  },

  reactivateUser: async (userId: string) => {
    const response = await apiClient.put(`/admin/users/${userId}/reactivate`);
    return response.data;
  },

  getLogs: async () => {
    const response = await apiClient.get('/admin/logs');
    return response.data;
  },

  getFinanceSummary: async () => {
    const response = await apiClient.get('/admin/finance/summary');
    return response.data;
  },

  getSubscriptionAnalytics: async (): Promise<SubscriptionAnalytics> => {
    const response = await apiClient.get('/admin/finance/subscription-analytics');
    return response.data;
  },

  getFormasDePagamento: async (since?: string | null): Promise<FormasDePagamento> => {
    const response = await apiClient.get('/admin/finance/payment-methods', { params: since ? { since } : {}, timeout: 40000 });
    return response.data;
  },

  getPixAbandoners: async (): Promise<{ users: PixAbandoner[]; total: number }> => {
    const response = await apiClient.get('/admin/finance/pix-abandoners');
    return response.data;
  },

  getConversionFunnel: async (periodDays?: number): Promise<ConversionFunnel> => {
    const response = await apiClient.get('/admin/finance/conversion-funnel', {
      params: periodDays ? { periodDays } : {},
    });
    return response.data;
  },

  getUsersMissingState: async (): Promise<{
    users: MissingStateUser[];
    total: number;
    withSuggestion: number;
    ambiguous: number;
  }> => {
    const response = await apiClient.get('/admin/users/missing-state');
    return response.data;
  },

  autofillUserStates: async (): Promise<{ updated: number; remaining: number }> => {
    const response = await apiClient.post('/admin/users/autofill-states');
    return response.data;
  },

  applyUserStates: async (updates: Array<{ userId: string; state: string }>): Promise<{ updated: number; skipped: number }> => {
    const response = await apiClient.post('/admin/users/apply-states', { updates });
    return response.data;
  },

  getPixAbandonment: async (): Promise<{
    eligibleUsers: number;
    convertedUsers: number;
    abandonedUsers: number;
    abandonmentRate: number;
    totalGenerations: number;
    graceHours: number;
  }> => {
    const response = await apiClient.get('/admin/finance/pix-abandonment');
    return response.data;
  },

  getRevenueReport: async (): Promise<{
    currency: string;
    planPriceCents: number;
    payingUsers: number;
    currentMrrCents: number;
    arrCents: number;
    growthRate: number;
    novosPorMes: number;
    baseDaMedia: 'real' | 'estimado';
    cadastrosPorMes: Array<{ month: string; cadastros: number }>;
    diaDoMes: number;
    diasNoMes: number;
    projected12mCents: number;
    fimDoAno: string;
    projetadoFimDoAnoCents: number;
    receitaAteFimDoAnoCents: number;
    history: Array<{ month: string; mrrCents: number; payingUsers: number; estimated: boolean }>;
    projection: Array<{ month: string; mrrCents: number; payingUsers: number; real: boolean }>;
    historyIsEstimated: boolean;
  }> => {
    const response = await apiClient.get('/admin/finance/revenue-report');
    return response.data;
  },

  getSuggestions: async (status?: string) => {
    const response = await apiClient.get('/admin/suggestions', { params: status && status !== 'all' ? { status } : {} });
    return response.data;
  },

  replySuggestion: async (id: string, reply: string, status?: string) => {
    const response = await apiClient.put(`/admin/suggestions/${id}/reply`, { reply, ...(status ? { status } : {}) });
    return response.data;
  },

  getVisitAnalytics: async (limit = 120, cityUsersPeriodDays?: number, accessPeriodDays?: number) => {
    // Endpoint pesado (várias queries agregadas sobre site_visits) — o timeout
    // padrão de 10s (apiClient) já foi visto derrubando essa chamada em falso.
    // Passou dos 30 s: pergunta de novo. O servidor segue calculando e a nova
    // tentativa entra na mesma conta, em vez de começar outra.
    for (let tentativa = 1; ; tentativa++) {
      try {
        const response = await apiClient.get('/admin/analytics/visits', {
          params: {
            limit,
            ...(cityUsersPeriodDays ? { cityUsersPeriodDays } : {}),
            ...(accessPeriodDays ? { accessPeriodDays } : {}),
          },
          timeout: 30000,
        });
        return response.data;
      } catch (err) {
        const demorou = (err as { code?: string })?.code === 'ECONNABORTED';
        if (!demorou || tentativa >= 8) throw err;
      }
    }
  },

  getMenConversion: async (periodDays: number = 7): Promise<{
    periodDays: number;
    funnel: { homens: number; assinaram: number; conversaoPct: number | null; naoAssinaram: number; abriramCheckout: number; gerouPixNaoPagou: number; nuncaAbriuCheckout: number };
    retorno: { naoAssinantes: number; sumiram1aSessao: number; voltaram: number; churnPct: number | null };
    sinal: { semSinal: number; comSinal: number; convPctSemSinal: number | null; convPctComSinal: number | null };
    acao: { naoFezNada: number; explorouPouco: number; engajouNaoPagou: number };
    jornada: { base: number; etapas: Array<{ key: string; label: string; men: number }> };
    porPagina: Array<{ pagePath: string | null; geracoes: number; usuarios: number; convertidos: number; conversaoPct: number | null }>;
    porQueNaoAssinaram?: {
      total: number; assinaram: number; conversaoPct: number | null; naoAssinaram: number;
      etapas: Array<{ key: string; label: string; acao: string; qtd: number; pct: number | null }>;
      telasDoCadeado: Array<{ tela: string; qtd: number }>;
      lembretePix: { enviados: number; pagaramDepois: number };
    };
  }> => {
    const response = await apiClient.get('/admin/analytics/men-conversion', { params: { periodDays } });
    return response.data;
  },

  getSettings: async () => {
    const response = await apiClient.get('/admin/settings');
    return response.data;
  },

  getResourcesStatus: async () => {
    const response = await apiClient.get('/admin/resources-status');
    return response.data;
  },

  setSubscriptionsEnabled: async (enabled: boolean) => {
    const response = await apiClient.put('/admin/settings/subscriptions', { enabled });
    return response.data;
  },

  getReports: async (status: 'pending' | 'resolved' | 'descartadas' = 'pending') => {
    const response = await apiClient.get('/admin/reports', { params: { status } });
    return response.data;
  },

  reabrirReport: async (reportId: string) => {
    const response = await apiClient.put(`/admin/reports/${reportId}/reabrir`);
    return response.data;
  },

  resolveReport: async (reportId: string, action: 'ban' | 'warn' | 'remove_content' | 'dismiss' = 'dismiss', note?: string) => {
    const response = await apiClient.put(`/admin/reports/${reportId}/resolve`, { action, note });
    return response.data;
  },

  getReferralStats: async (): Promise<{
    statusCounts: Record<string, number>;
    tierStats: { rewardType: string; count: number; totalDays: number }[];
    topInviters: { userId: string; name: string; avatar: string | null; validatedCount: number }[];
    recentRewards: { id: string; inviterUserId: string; inviterName: string; inviterAvatar: string | null; rewardType: string; validInvitesCount: number; premiumDaysGranted: number; grantedAt: string }[];
    badgeCounts: Record<string, number>;
  }> => {
    const response = await apiClient.get('/admin/referral-stats');
    return response.data;
  },

  getReengagementUsers: async (params: { dateFrom?: string; dateTo?: string; search?: string; withPhoto?: boolean; emailSent?: boolean; page?: number }): Promise<{
    total: number;
    page: number;
    pages: number;
    users: Array<{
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
    }>;
  }> => {
    const response = await apiClient.get('/admin/reengagement/users', { params });
    return response.data;
  },

  getReengagementMetrics: async (): Promise<{
    totalEmailed: number;
    totalSends: number;
    successfulSends: number;
    failedSends: number;
    returnedCount: number;
    returnRate: number;
    recentBatches: Array<{ batchAt: string; total: number; sent: number; errors: number }>;
    byPeriod: {
      last7d:  { sent: number; errors: number };
      last30d: { sent: number; errors: number };
      last90d: { sent: number; errors: number };
    };
    byDay: Array<{ date: string; sent: number; errors: number }>;
  }> => {
    const response = await apiClient.get('/admin/reengagement/metrics');
    return response.data;
  },

  sendReengagementEmails: async (userIds: string[]): Promise<{
    sent: number;
    errors: number;
    skipped: number;
    results: Array<{ userId: string; email: string; status: 'sent' | 'skipped' | 'error'; error?: string }>;
  }> => {
    const response = await apiClient.post('/admin/reengagement/send', { userIds });
    return response.data;
  },

  sendReengagementEmailsAll: async (filters: {
    dateFrom?: string; dateTo?: string; search?: string; withPhoto?: boolean; emailSent?: boolean;
  }): Promise<{ started: boolean; total: number }> => {
    // O backend responde imediatamente e processa o envio em segundo plano.
    const response = await apiClient.post('/admin/reengagement/send-all', filters);
    return response.data;
  },

  sendWinbackCampaign: async (params: {
    inactiveDays?: number;
    limit?: number;
    resend?: boolean;
    dryRun?: boolean;
    nonSubscribersOnly?: boolean;
  }): Promise<{ sent: number; errors: number; skipped: number; total: number; dryRun?: boolean }> => {
    const response = await apiClient.post('/admin/winback/send-all', params, { timeout: 10 * 60 * 1000 });
    return response.data;
  },

  sendPromoterCampaign: async (params?: {
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    withPhoto?: boolean;
    emailSent?: boolean;
    userIds?: string[];
  }): Promise<{ sent?: number; errors?: number; skipped?: number; total: number; started?: boolean }> => {
    // "Todos" (sem userIds) processa em segundo plano e responde { started, total };
    // selecionados respondem síncrono com { sent, errors, skipped, total }.
    const response = await apiClient.post('/admin/reengagement/send-promoter-campaign', params ?? {});
    return response.data;
  },

  getMetrics: async (filters?: { city?: string; state?: string; gender?: string }) => {
    const response = await apiClient.get('/admin/metrics', { params: filters });
    return response.data as {
      filters: { city: string; state: string; gender: string };
      acquisition: {
        total: number; today: number; last7days: number; last30days: number;
        byDay: { date: string; count: number }[];
        byGender: { gender: string; count: number }[];
        byCity: { city: string; uf?: string; count: number }[];
        byState: { state: string; count: number }[];
        byOrigin: { origin: string; count: number }[];
        // O backend manda desde a origem por pagina de SEO; faltava no tipo.
        byPage?: { page: string; count: number }[];
      };
      activation: {
        addedPhoto: number; addedVideo: number; likedProfile: number;
        receivedLike: number; sentFirstMessage: number; visitedProfile: number; total: number;
      };
      retention: {
        activeToday: number; active7days: number; active30days: number;
        active2plusWeek: number; neverReturned: number;
        inactiveSince3days: number; inactiveSince7days: number;
        inactiveSince15days: number; inactiveSince30days: number;
      };
      revenue: {
        totalPaying: number; payingMen: number; trialCount: number;
        trialConverted: number; trialConversionRate: number;
      };
      deletions: {
        total: number; today: number; last7days: number; last30days: number;
        byDay: { date: string; count: number }[];
        sameDayAsSignup: number; werePaying: number; rateOfTotalPct: number;
        surveyed: number;
        byReason: { code: string; count: number }[];
        byGender: { gender: string; count: number }[];
        byState: { state: string; count: number }[];
        byCity: { city: string; uf: string; count: number }[];
        comments: {
          reasonCode: string | null; text: string;
          gender: string | null; city: string | null; state: string | null; createdAt: string;
        }[];
      };
    };
  },
};

export const missionsService = {
  getToday: async (): Promise<{
    missions: Array<{
      id: string;
      title: string;
      description: string;
      icon: string;
      target: number;
      progress: number;
      completed: boolean;
      reward: string;
      rewardIcon: string;
    }>;
    completedCount: number;
    totalCount: number;
    date: string;
  }> => {
    const response = await apiClient.get('/missions/today');
    return response.data;
  },
};

export const suggestionsService = {
  submit: async (data: { category: string; content: string }) => {
    const response = await apiClient.post('/suggestions', data);
    return response.data;
  },
  getMine: async () => {
    const response = await apiClient.get('/suggestions/mine');
    return response.data;
  },
};


export type StoryMine = {
  id: string; mediaUrl: string | null; mimeType: string;
  text?: string | null; background?: string | null;
  audience?: StoryAudience;
  createdAt: string; expiresAt: string;
  viewCount: number; commentCount: number; likeCount: number;
};

// 'favorites' num story do feed significa "voce esta nos favoritos de quem
// postou" — o backend so entrega o story restrito a quem pode ve-lo, entao o
// campo aqui serve so para desenhar a estrela verde.
export type StoryAudience = 'all' | 'favorites' | 'compatible';

export type StoryFavoriteCandidate = {
  id: string; name: string; avatar: string | null;
  city: string | null; state: string | null; isFavorite: boolean;
};

export type StoryFeedItem = {
  id: string; mediaUrl: string | null; mimeType: string;
  text?: string | null; background?: string | null;
  audience?: StoryAudience;
  createdAt: string; expiresAt: string; viewed: boolean;
  likeCount: number; likedByMe: boolean; myReaction?: string | null;
  reactions?: Array<{ type: string; count: number }>;
  author: {
    id: string; name: string; gender: string | null; avatar: string | null;
    age: number | null; partnerAge: number | null;
    city: string | null; state: string | null; bio: string | null;
    fetiches: string[]; intentions: string[];
    distanceKm: number | null;
    // Curtir perfil e o "seguir" deste app; alimenta o filtro da tela de Stories.
    likedByMe?: boolean;
    // Perfil fixado: os stories dele vem no topo da MINHA fileira. E preferencia
    // de leitura, privada — nao tem relacao com quem pode ver o que eu posto.
    pinnedByMe?: boolean;
  };
};

export const storiesService = {
  getMyStory: async () => {
    const res = await apiClient.get('/stories/me');
    return res.data as {
      story: null | StoryMine;
      stories?: StoryMine[];
    };
  },
  getFeed: async () => {
    const res = await apiClient.get('/stories');
    return res.data as { stories: StoryFeedItem[] };
  },
  create: async (
    mediaId: string,
    opts?: {
      text?: string;
      textOverlay?: { x: number; y: number; color: string; size: string };
      audience?: StoryAudience;
      // So vai quando a audiencia e 'favorites': o backend regrava a lista com
      // o que foi escolhido na hora de postar.
      favoriteIds?: string[];
      musica?: { id: string; inicio: number } | null;
    },
  ) => {
    const res = await apiClient.post('/stories', {
      mediaId,
      ...(opts?.musica ? { musica: opts.musica } : {}),
      ...(opts?.text ? { text: opts.text } : {}),
      ...(opts?.text && opts?.textOverlay ? { textOverlay: opts.textOverlay } : {}),
      ...(opts?.audience === 'favorites' ? { audience: 'favorites', favoriteIds: opts.favoriteIds ?? [] } : opts?.audience === 'compatible' ? { audience: 'compatible' } : {}),
    });
    return res.data as { id: string; expiresAt: string };
  },
  createText: async (
    text: string,
    background: string,
    opts?: { audience?: StoryAudience; favoriteIds?: string[]; musica?: { id: string; inicio: number } | null },
  ) => {
    const res = await apiClient.post('/stories', {
      text,
      background,
      ...(opts?.musica ? { musica: opts.musica } : {}),
      ...(opts?.audience === 'favorites' ? { audience: 'favorites', favoriteIds: opts.favoriteIds ?? [] } : opts?.audience === 'compatible' ? { audience: 'compatible' } : {}),
    });
    return res.data as { id: string; expiresAt: string };
  },
  musicas: async () => {
    const res = await apiClient.get('/stories/musicas');
    return res.data as { trecho: number; musicas: Array<{ id: string; titulo: string; url: string; duracao: number }> };
  },
  getFavorites: async () => {
    const res = await apiClient.get('/story-favorites');
    return res.data as { candidates: StoryFavoriteCandidate[]; favoriteIds: string[] };
  },
  setFavorites: async (favoriteIds: string[]) => {
    const res = await apiClient.put('/story-favorites', { favoriteIds });
    return res.data as { ok: boolean; favoriteIds: string[] };
  },
  // Quem me fixou. Fica junto de quem viu o story na tela de estatisticas:
  // quem viu e a visita de hoje, quem fixou e o publico que volta.
  getFans: async () => {
    const res = await apiClient.get('/story-fans');
    return res.data as { fans: Array<{ id: string; name: string; avatar: string | null; city: string | null; state: string | null; pinnedAt: string }> };
  },
  togglePin: async (userId: string) => {
    const res = await apiClient.post('/story-pins', { userId });
    return res.data as { pinned: boolean };
  },
  // "Não ver mais stories de Fulano" — o perfil não fica sabendo.
  ocultarAutor: async (userId: string) => {
    const res = await apiClient.post('/stories-ocultos', { userId });
    return res.data as { ok: boolean };
  },
  mostrarAutor: async (userId: string) => {
    const res = await apiClient.delete(`/stories-ocultos/${encodeURIComponent(userId)}`);
    return res.data as { ok: boolean };
  },
  listarOcultos: async () => {
    const res = await apiClient.get('/stories-ocultos');
    return res.data as { perfis: Array<{ id: string; name: string; avatar: string | null; hiddenAt: string }> };
  },
  remove: async (id: string) => {
    const res = await apiClient.delete(`/stories/${id}`);
    return res.data;
  },
  view: async (id: string) => {
    const res = await apiClient.post(`/stories/${id}/view`, {});
    return res.data;
  },
  getViewers: async (id: string) => {
    const res = await apiClient.get(`/stories/${id}/viewers`);
    return res.data as { viewers: Array<{ id: string; name: string; avatar: string | null; viewedAt: string; reaction: string | null; comment: string | null }> };
  },
  addComment: async (id: string, text: string) => {
    const res = await apiClient.post(`/stories/${id}/comments`, { text });
    return res.data;
  },
  getComments: async (id: string) => {
    const res = await apiClient.get(`/stories/${id}/comments`);
    return res.data as { comments: Array<{ id: string; text: string; createdAt: string; commenter: { id: string; name: string; avatar: string | null } }> };
  },
  like: async (id: string, reaction?: 'heart' | 'love' | 'wow' | 'devil' | 'fire' | 'splash' | 'hot') => {
    const res = await apiClient.post(`/stories/${id}/like`, reaction ? { reaction } : {});
    return res.data as { liked: boolean; likeCount: number; myReaction: string | null; reactions: Array<{ type: string; count: number }>; tokensRestantes?: number | null };
  },
};

export interface TokenSummary {
  points: number;
  total: number;
  freeDays: number;
  /** Até quando vale o acesso grátis (null = nenhum valendo agora). */
  freeUntil?: string | null;
  /** Já ganhou dias, mas todos já venceram. */
  freeDaysUsed?: boolean;
  pointsPerDay: number;
  nextDayProgress: number;
  boostUntil?: string | null;
  boostCost?: number;
  boostHours?: number;
  /** Ações que dão pontos para este perfil, com quantas já fez hoje. */
  comoGanhar?: Array<{ acao: string; texto: string; pontos: number; limite: number; hoje: number }>;
  history: Array<{ action: string; points: number; createdAt: string }>;
}

export interface TokenRankingEntry {
  position: number;
  id: string;
  name: string;
  avatar: string | null;
  gender: string | null;
  total: number;
  isMe: boolean;
}

export type PacoteTokens = { id: string; tokens: number; valorCents: number; rotulo: string; maisVendido: boolean; /** Só para quem é de Portugal. */ euroAprox?: number };

export type PerfilDisponivel = { id: string; name: string; avatar: string | null; gender?: string | null; city?: string | null; state?: string | null; distanceKm: number | null; disponivelAte: string; isOnline?: boolean };
export const usosTokensService = {
  disponiveisHoje: async (): Promise<{ perfis: PerfilDisponivel[]; meuDisponivelAte: string | null; custo: number; horas: number }> =>
    (await apiClient.get('/disponiveis-hoje')).data,
  ficarDisponivel: async (): Promise<{ ok: boolean; disponivelAte: string; jaAtivo?: boolean }> =>
    (await apiClient.post('/tokens/disponivel-hoje')).data,
  encerrarDisponivel: async () => (await apiClient.post('/tokens/disponivel-hoje/encerrar')).data,
  destacarStory: async (storyId: string): Promise<{ ok: boolean; destaqueAte: string; jaAtivo?: boolean }> =>
    (await apiClient.post(`/stories/${storyId}/destacar`)).data,
  destacarEvento: async (eventId: string): Promise<{ ok: boolean; destaqueAte: string; jaAtivo?: boolean }> =>
    (await apiClient.post(`/events/${eventId}/destacar`)).data,
  presentes: async (): Promise<{ presentes: Array<{ id: string; emoji: string; nome: string; tokens: number }> }> =>
    (await apiClient.get('/presentes-chat')).data,
  enviarPresente: async (conversationId: string, presente: string) =>
    (await apiClient.post(`/conversations/${conversationId}/presente`, { presente })).data as { ok: boolean; message: any; balance: number },
};

export const tokenService = {
  pacotes: async (): Promise<{ disponivel: boolean; pacotes: PacoteTokens[] }> => {
    const res = await apiClient.get('/tokens/pacotes');
    return res.data;
  },
  comprar: async (pacote: string, metodo: 'PIX' | 'CREDIT_CARD') => {
    const res = await apiClient.post('/tokens/comprar', { pacote, metodo });
    return res.data as { compraId: string; tokens: number; valorCents: number; checkout: { pixCode?: string | null; pixPayload?: string | null; pixQrCode?: string | null; checkoutUrl?: string | null } };
  },
  statusCompra: async (id: string) => {
    const res = await apiClient.get(`/tokens/compras/${encodeURIComponent(id)}`);
    return res.data as { id: string; tokens: number; valorCents: number; status: 'pendente' | 'paga'; pagoEm: string | null };
  },
  me: async (): Promise<TokenSummary> => {
    const res = await apiClient.get('/tokens/me');
    return res.data as TokenSummary;
  },
  ranking: async (type: 'homem' | 'mulher' | 'casal'): Promise<{ type: string; ranking: TokenRankingEntry[] }> => {
    const res = await apiClient.get('/tokens/ranking', { params: { type } });
    return res.data;
  },
  gift: async (toUserId: string, amount: number, message?: string): Promise<{ ok: boolean; balance: number; recipientName: string }> => {
    const res = await apiClient.post('/tokens/gift', { toUserId, amount, message: message?.trim() || undefined });
    return res.data;
  },
  boost: async (): Promise<{ ok: boolean; balance: number; boostUntil: string; boostHours: number }> => {
    const res = await apiClient.post('/tokens/boost', {});
    return res.data;
  },
};

export interface NearbyRadar {
  id: string;
  message: string;
  senderName: string;
  senderAvatar: string | null;
  city: string | null;
  state: string | null;
  distanceKm: number | null;
  createdAt: string;
  expiresAt: string;
}
export interface NearbyEvent {
  id: string;
  title: string;
  location: string;
  date: string;
  coverImage: string | null;
  createdBy: string;
  creatorAvatar: string | null;
}
export const nearbyActivityService = {
  get: async (): Promise<{ radars: NearbyRadar[]; events: NearbyEvent[] }> => {
    const res = await apiClient.get('/feed/nearby-activity');
    return res.data;
  },
};

// ── Grupos por evento ────────────────────────────────────────────────────────
export interface GroupSummary {
  groupId: string;
  eventId: string;
  title: string;
  image: string | null;
  date: string | null;
  location: string | null;
  isOrganizer: boolean;
  /** O evento já aconteceu: grupo só para leitura até ser apagado. */
  encerrado?: boolean;
  memberCount: number;
  expiresAt: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastSenderName?: string | null;
  /** Mensagens de outras pessoas desde a última vez que abri o grupo. */
  unreadCount?: number;
  silenciado?: boolean;
}
export type GroupRole = 'organizer' | 'moderator' | 'member';
export interface GroupMember {
  id: string;
  name: string;
  avatar: string | null;
  role?: GroupRole | string;
  isOrganizer: boolean;
  isModerator?: boolean;
  muted?: boolean;
}
export interface GroupMessageRef {
  id: string;
  senderName: string;
  content: string | null;
  hasMedia: boolean;
}
export interface GroupDetail {
  groupId: string;
  eventId: string;
  title: string;
  image: string | null;
  date: string | null;
  location: string | null;
  expiresAt: string;
  members: GroupMember[];
  myRole?: GroupRole | string;
  pinned?: GroupMessageRef | null;
  notificacoesSilenciadas?: boolean;
  /** O evento já aconteceu: grupo só para leitura até apagaEm. */
  encerrado?: boolean;
  apagaEm?: string | null;
}
export interface GroupMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string | null;
  content: string | null;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  createdAt: string;
  senderRole?: string | null;
  replyTo?: GroupMessageRef | null;
  isViewOnce?: boolean;
  viewedByMe?: boolean;
  /** Só vem para quem enviou: quantos membros já abriram a foto única. */
  viewsCount?: number;
}
export const groupsService = {
  getGroups: async (): Promise<GroupSummary[]> => {
    const res = await apiClient.get('/groups');
    return res.data;
  },
  getGroup: async (groupId: string): Promise<GroupDetail> => {
    const res = await apiClient.get(`/groups/${groupId}`);
    return res.data;
  },
  getMessages: async (groupId: string): Promise<GroupMessage[]> => {
    const res = await apiClient.get(`/groups/${groupId}/messages`);
    return res.data;
  },
  sendMessage: async (groupId: string, content?: string, mediaId?: string, replyToId?: string, isViewOnce?: boolean): Promise<{ id: string; createdAt: string }> => {
    const res = await apiClient.post(`/groups/${groupId}/messages`, { content, mediaId, ...(replyToId ? { replyToId } : {}), ...(isViewOnce ? { isViewOnce: true } : {}) });
    return res.data;
  },
  verFotoUnica: async (groupId: string, messageId: string): Promise<{ mediaUrl: string; mediaMimeType: string | null }> => {
    const res = await apiClient.post(`/groups/${groupId}/messages/${messageId}/view`);
    return res.data;
  },
  marcarLido: async (groupId: string): Promise<void> => {
    await apiClient.post(`/groups/${groupId}/read`);
  },
  silenciarNotificacoes: async (groupId: string, silenciar: boolean): Promise<void> => {
    await apiClient.post(`/groups/${groupId}/notificacoes`, { silenciar });
  },
  deleteMessage: async (groupId: string, messageId: string): Promise<void> => {
    await apiClient.delete(`/groups/${groupId}/messages/${messageId}`);
  },
  pin: async (groupId: string, messageId: string | null): Promise<{ pinned: GroupMessageRef | null }> => {
    const res = await apiClient.post(`/groups/${groupId}/pin`, { messageId });
    return res.data;
  },
  mute: async (groupId: string, userId: string, muted: boolean): Promise<void> => {
    await apiClient.post(`/groups/${groupId}/members/${userId}/mute`, { muted });
  },
  setRole: async (groupId: string, userId: string, role: 'moderator' | 'member'): Promise<void> => {
    await apiClient.post(`/groups/${groupId}/members/${userId}/role`, { role });
  },
  leave: async (groupId: string): Promise<void> => {
    await apiClient.post(`/groups/${groupId}/leave`);
  },
  removeMember: async (groupId: string, userId: string, ban = false): Promise<void> => {
    await apiClient.delete(`/groups/${groupId}/members/${userId}`, { params: ban ? { ban: 1 } : undefined });
  },
};
