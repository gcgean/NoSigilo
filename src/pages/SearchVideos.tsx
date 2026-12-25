import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useCallback, useEffect, useRef, useState } from 'react';
import NomePerfil from '@/components/NomePerfil';
import { useNavigate } from 'react-router-dom';
import { Clapperboard, SlidersHorizontal, Heart, Play, X, Search, Clock, MessageCircle, Flame, Eye, Sparkles, Check, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { videoSearchService, videosVistosService } from '@/services/api';
import { resolveServerUrl } from '@/utils/serverUrl';
import { hasPremiumAccess } from '@/utils/premium';
import { useProfileGate } from '@/contexts/ProfileGateContext';
import ReferralPaywallModal from '@/components/ReferralPaywallModal';
import MobileState from '@/components/MobileState';
import { cn } from '@/lib/utils';
import { readVideoFilters, writeVideoFilters } from '@/lib/videoFilters';
import { carregarTemasVideo, type TemaVideo } from '@/components/TemasVideo';
import { readSeenVideoIds, addSeenVideoId } from '@/lib/videoSeen';

const genderOptions = [
  { value: 'Mulher',            label: 'Mulher solteira' },
  { value: 'Homem',             label: 'Homem solteiro' },
  { value: 'Casal (Ele/Ela)',   label: 'Casal (Ele/Ela)' },
  { value: 'Casal (Ele/Ele)',   label: 'Casal (Ele/Ele)' },
  { value: 'Casal (Ela/Ela)',   label: 'Casal (Ela/Ela)' },
  { value: 'Transexual',        label: 'Pessoa trans' },
  { value: 'Crossdresser (CD)', label: 'Crossdresser (CD)' },
  { value: 'Travesti',          label: 'Travesti' },
];

const distanceOptions = [
  { value: 'all', label: 'Qualquer distância' },
  { value: '10',  label: 'Até 10 km' },
  { value: '25',  label: 'Até 25 km' },
  { value: '50',  label: 'Até 50 km' },
  { value: '100', label: 'Até 100 km' },
  { value: '250', label: 'Até 250 km' },
];

type SortOption = 'random' | 'recent' | 'liked' | 'commented' | 'alta';

type VideoItem = {
  mediaId: string;
  postId: string;
  videoUrl: string;
  content: string;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  distanceKm: number | null;
  author: {
    id: string;
    name: string;
    avatar: string | null;
    gender: string | null;
    city: string | null;
    state: string | null;
  };
};

const sortOptions: { value: SortOption; label: string; icon: React.ElementType }[] = [
  // "Para você": os vídeos que as pessoas mais assistem, curtem e comentam,
  // ajustados ao gosto de quem vê (backend/src/videosParaVoce.ts).
  // "Em alta": os mais vistos entre os postados nos últimos 30 dias.
  { value: 'alta',      label: 'Em alta',        icon: TrendingUp },
  { value: 'recent',    label: 'Novos',          icon: Clock },
  { value: 'random',    label: 'Para você',      icon: Sparkles },
  { value: 'liked',     label: 'Mais curtidos',  icon: Flame },
  { value: 'commented', label: 'Mais comentados',icon: MessageCircle },
];

const colecoes = [
  ['vistos', 'Vistos', Eye],
  ['curtidos', 'Curti', Heart],
  ['comentados', 'Comentei', MessageCircle],
] as const;

const PAGE_SIZE = 24;

/** 45700 → "45,7K", 1200000 → "1,2M" (como nas galerias de vídeo). */
export function numeroCurto(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  if (n >= 1_000) return `${(n / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}K`;
  return String(n);
}

/** 75.4 → "1:15". */
export function duracaoCurta(seg: number): string {
  const t = Math.max(0, Math.round(seg));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

// ─── VideoCard com lazy-load + canvas thumbnail ───────────────────────────────
function VideoCard({
  item,
  premiumAccess,
  seen,
  onClick,
}: {
  seen?: boolean;
  item: VideoItem;
  premiumAccess: boolean;
  onClick: () => void;
}) {
  const cardRef    = useRef<HTMLButtonElement>(null);
  const videoRef   = useRef<HTMLVideoElement>(null);
  const canvasRef  = useRef<HTMLCanvasElement>(null);

  const [shouldLoad,  setShouldLoad]  = useState(false); // lazy: src só definido quando perto
  const [thumbDone,   setThumbDone]   = useState(false); // canvas com 1º frame capturado
  const [isHovering,  setIsHovering]  = useState(false); // hover desktop
  const [duracao,     setDuracao]     = useState<number | null>(null); // segundos, lido dos metadados

  // 1. IntersectionObserver — carrega o src só quando o card chega perto do viewport
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setShouldLoad(true); obs.disconnect(); } },
      { rootMargin: '400px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 2. Captura o 1º frame no canvas assim que o vídeo sofreu seek
  const captureFrame = useCallback(() => {
    const vid    = videoRef.current;
    const canvas = canvasRef.current;
    if (!vid || !canvas || thumbDone) return;
    canvas.width  = vid.videoWidth  || 360;
    canvas.height = vid.videoHeight || 640;
    canvas.getContext('2d')?.drawImage(vid, 0, 0, canvas.width, canvas.height);
    setThumbDone(true);
  }, [thumbDone]);

  // 3. Quando metadados chegam, faz seek para 0.1 s para garantir que um frame está disponível
  const handleLoadedMetadata = useCallback(() => {
    const vid = videoRef.current;
    if (vid && Number.isFinite(vid.duration) && vid.duration > 0) setDuracao(vid.duration);
    if (vid && !thumbDone) vid.currentTime = 0.1;
  }, [thumbDone]);

  // 4. Hover (desktop / premium): toca o vídeo; ao sair volta ao canvas
  const handleMouseEnter = () => {
    if (!premiumAccess) return;
    setIsHovering(true);
    const vid = videoRef.current;
    if (vid) { vid.currentTime = 0; void vid.play().catch(() => {}); }
  };
  const handleMouseLeave = () => {
    setIsHovering(false);
    const vid = videoRef.current;
    if (vid) { vid.pause(); vid.currentTime = 0; }
  };

  return (
    <button
      ref={cardRef}
      type="button"
      className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-muted text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Skeleton enquanto o thumb não está pronto */}
      {!thumbDone && (
        <div className="absolute inset-0 animate-pulse bg-neutral-800" />
      )}

      {/* Canvas — exibido como thumbnail estático (não consome banda extra) */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full transition-opacity duration-200"
        style={{
          objectFit: 'cover',
          opacity: thumbDone && !isHovering ? 1 : 0,
          pointerEvents: 'none',
        }}
      />

      {/* Elemento de vídeo — carregado apenas quando próximo ao viewport */}
      {shouldLoad && (
        <video
          ref={videoRef}
          src={resolveServerUrl(item.videoUrl)}
          className="h-full w-full object-cover transition-opacity duration-200"
          style={{ opacity: isHovering || !thumbDone ? 1 : 0 }}
          muted
          playsInline
          preload="metadata"
          loop
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          onLoadedMetadata={handleLoadedMetadata}
          onSeeked={captureFrame}
          onContextMenu={(e) => e.preventDefault()}
        />
      )}

      {/* Gradient overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

      {/* Visualizações e duração no topo, como nas galerias de vídeo */}
      <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
        <div className="flex items-center gap-1.5">
          <span className="flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm" title={`${item.viewsCount} visualizações`}>
            <Eye className="h-3 w-3" /> {numeroCurto(item.viewsCount)}
          </span>
          {duracao !== null && (
            <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">{duracaoCurta(duracao)}</span>
          )}
        </div>
        {seen && (
          <span className="flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur-sm">
            <Check className="h-3 w-3" /> Visto
          </span>
        )}
      </div>

      {/* Badge premium */}
      {!premiumAccess && (
        <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 backdrop-blur-sm">
          <Play className="h-3 w-3 text-primary" />
          <span className="text-[10px] font-semibold text-white">Premium</span>
        </div>
      )}

      {/* Play icon no hover */}
      {!isHovering && (
        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm">
            <Play className={cn('h-5 w-5', premiumAccess ? 'fill-white' : 'text-primary')} />
          </div>
        </div>
      )}

      {/* Info bottom */}
      <div className="absolute bottom-0 left-0 right-0 p-2.5">
        <div className="flex items-center gap-1.5 mb-1">
          {item.author.avatar ? (
            <img
              src={resolveServerUrl(item.author.avatar)}
              alt={item.author.name}
              className="h-6 w-6 rounded-full object-cover ring-1 ring-white/30"
              loading="lazy"
            />
          ) : (
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-[10px] font-bold text-white ring-1 ring-white/30">
              {item.author.name.charAt(0).toUpperCase()}
            </div>
          )}
          <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white">
            <NomePerfil id={item.author.id} nome={item.author.name} dentroDeBotao />
          </p>
        </div>

        {/* Prévia da descrição do vídeo — discreta, 1 linha */}
        {item.content?.trim() && (
          <p className="mb-1 line-clamp-1 text-[10px] leading-snug text-white/75">
            {item.content}
          </p>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          {item.likesCount > 0 && (
            <Badge className="gap-0.5 bg-black/50 px-1.5 py-0 text-[10px] font-medium text-white/90 backdrop-blur-sm border-0">
              <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
              {item.likesCount}
            </Badge>
          )}
          {item.commentsCount > 0 && (
            <Badge className="gap-0.5 bg-black/50 px-1.5 py-0 text-[10px] font-medium text-white/90 backdrop-blur-sm border-0">
              <MessageCircle className="h-2.5 w-2.5 text-sky-300" />
              {item.commentsCount}
            </Badge>
          )}
        </div>
      </div>
    </button>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────
const PAGE_SIZE_CONST = PAGE_SIZE;

export default function SearchVideos() {
  useDocumentTitle('Vídeos');
  const navigate = useNavigate();
  const { user } = useAuth();
  const premiumAccess = hasPremiumAccess(user);
  const { requireFields } = useProfileGate();
  const [paywallOpen, setPaywallOpen] = useState(false);

  // Último filtro escolhido fica salvo no dispositivo (localStorage).
  const [savedFilters] = useState(() => readVideoFilters());
  const [cityFilter,     setCityFilter]     = useState(savedFilters.city);
  // 'prefs' = só os tipos de perfil que o usuário curte (padrão); 'all' = todos; ou um gênero específico
  const [genderFilter,   setGenderFilter]   = useState(savedFilters.gender);
  const [distanceFilter, setDistanceFilter] = useState(savedFilters.distance);
  const [sortFilter,     setSortFilter]     = useState<SortOption>(savedFilters.sort);
  const [showFilters,    setShowFilters]    = useState(false);
  const [onlyUnseen,     setOnlyUnseen]     = useState(savedFilters.onlyUnseen);
  const [temaFilter,     setTemaFilter]     = useState(savedFilters.tema === 'sem' ? '' : savedFilters.tema);
  const [temasVideo,     setTemasVideo]     = useState<TemaVideo[]>([]);
  const [todosTemas,     setTodosTemas]     = useState(false); // fechado: só os 8 temas com mais vídeos
  // Contador fresco a cada visita (o cache do módulo serve ao envio, não à busca).
  useEffect(() => { carregarTemasVideo(true).then(setTemasVideo).catch(() => {}); }, []);
  const [seenIds,        setSeenIds]        = useState<Set<string>>(() => readSeenVideoIds(user?.id));
  // Coleções da pessoa: vídeos que ela já viu, curtiu ou comentou. Não são
  // filtros sobre o que a busca carregou (ela vem em ordem aleatória e quase
  // nunca traria esses vídeos) — cada uma busca a sua lista no servidor.
  // "Vistos" vem da lista guardada no aparelho; curtidos e comentados, do banco.
  const [colecao,        setColecao]        = useState<'vistos' | 'curtidos' | 'comentados' | null>(null);
  const soVistos = colecao !== null;
  const [vistos,         setVistos]         = useState<VideoItem[]>([]);
  const [carregandoVistos, setCarregandoVistos] = useState(false);
  const [erroVistos,     setErroVistos]     = useState<string | null>(null);

  useEffect(() => {
    if (!colecao) return;
    let cancelado = false;
    setErroVistos(null);
    let pedido: ReturnType<typeof videosVistosService.buscar>;
    if (colecao === 'vistos') {
      // Mais recente primeiro: a lista local cresce no fim.
      const ids = Array.from(readSeenVideoIds(user?.id)).reverse();
      if (ids.length === 0) { setVistos([]); return; }
      pedido = videosVistosService.buscar(ids);
    } else {
      pedido = videosVistosService.minhas(colecao);
    }
    setCarregandoVistos(true);
    pedido
      .then((r) => { if (!cancelado) setVistos(Array.isArray(r?.videos) ? (r.videos as VideoItem[]) : []); })
      .catch(() => { if (!cancelado) setErroVistos('Não foi possível carregar seus vídeos vistos.'); })
      .finally(() => { if (!cancelado) setCarregandoVistos(false); });
    return () => { cancelado = true; };
  }, [colecao, user?.id]);

  // Persiste os filtros sempre que mudarem.
  useEffect(() => {
    writeVideoFilters({ gender: genderFilter, city: cityFilter, distance: distanceFilter, sort: sortFilter, onlyUnseen, tema: temaFilter });
  }, [genderFilter, cityFilter, distanceFilter, sortFilter, onlyUnseen, temaFilter]);

  const [videos,         setVideos]         = useState<VideoItem[]>([]);
  const [page,           setPage]           = useState(1);
  const [hasMore,        setHasMore]        = useState(false);
  const [isLoading,      setIsLoading]      = useState(false);
  const [isLoadingMore,  setIsLoadingMore]  = useState(false);
  const [fetchError,     setFetchError]     = useState<string | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const buildParams = useCallback((p: number) => ({
    page:           p,
    limit:          PAGE_SIZE_CONST,
    gender:         (genderFilter !== 'all' && genderFilter !== 'prefs') ? genderFilter : undefined,
    all:            genderFilter === 'all' ? true : undefined,
    city:           cityFilter.trim() || undefined,
    maxDistanceKm:  distanceFilter !== 'all' ? Number(distanceFilter) : undefined,
    sort:           sortFilter !== 'recent' ? sortFilter : undefined,
    tema:           temaFilter || undefined,
  }), [genderFilter, cityFilter, distanceFilter, sortFilter, temaFilter]);

  const fetchFirstPage = useCallback(async () => {
    setIsLoading(true);
    setVideos([]);
    setPage(1);
    setHasMore(false);
    setFetchError(null);
    try {
      const data = await videoSearchService.search(buildParams(1));
      // Normalise response — backend may return `items` or `data` instead of `videos`
      const list = Array.isArray(data?.videos)
        ? data.videos
        : Array.isArray((data as any)?.items)
          ? (data as any).items
          : Array.isArray((data as any)?.data)
            ? (data as any).data
            : [];
      console.info('[SearchVideos] fetched', list.length, 'videos', buildParams(1));
      setVideos(list);
      setHasMore(data?.hasMore ?? false);
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.message || err?.message || 'Erro desconhecido';
      console.error('[SearchVideos] fetch error', status, msg, err);
      // Mensagem amigável para o usuário — o detalhe técnico fica só no console.
      setFetchError('Não foi possível carregar os vídeos agora. Tente novamente em instantes.');
      setVideos([]);
      setHasMore(false);
    } finally {
      setIsLoading(false);
    }
  }, [buildParams]);

  const fetchNextPage = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const data = await videoSearchService.search(buildParams(nextPage));
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.mediaId));
        return [...prev, ...data.videos.filter((v) => !seen.has(v.mediaId))];
      });
      setHasMore(data.hasMore);
      setPage(nextPage);
    } catch { /* ignore */ } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, page, buildParams]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { void fetchFirstPage(); }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [fetchFirstPage]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    // Só começa a observar depois da primeira página carregada
    if (isLoading || videos.length === 0) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasMore && !isLoadingMore) {
        void fetchNextPage();
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [fetchNextPage, hasMore, isLoadingMore, isLoading, videos.length]);

  const handleVideoClick = async (item: VideoItem) => {
    if (!premiumAccess) { setPaywallOpen(true); return; }
    const ok = await requireFields(['photo', 'birthDate']);
    if (!ok) return;
    // Mark as seen
    addSeenVideoId(item.mediaId, user?.id);
    setSeenIds((prev) => { const next = new Set(prev); next.add(item.mediaId); return next; });
    // Salva no sessionStorage para o Reels: o item clicado (renderiza na hora)
    // e a fila completa de vídeos que o usuário estava vendo, para ele conseguir
    // deslizar por TODOS — não só o clicado.
    const toReel = (v: VideoItem) => ({
      id: v.mediaId,
      postId: v.postId,
      url: resolveServerUrl(v.videoUrl),
      author: v.author,
      content: v.content,
      createdAt: v.createdAt,
      likesCount: v.likesCount,
      commentsCount: v.commentsCount,
      viewsCount: v.viewsCount,
      likedByMe: false,
    });
    try {
      sessionStorage.setItem('nosigilo:target-reel', JSON.stringify(toReel(item)));
      sessionStorage.setItem('nosigilo:reel-queue', JSON.stringify(videos.map(toReel)));
    } catch { /* ignora falha de storage */ }
    navigate(`/reels?reelId=${encodeURIComponent(item.mediaId)}`);
  };

  const limparFiltros = () => {
    setCityFilter('');
    setGenderFilter('prefs');
    setDistanceFilter('all');
    setSortFilter('random');
    setOnlyUnseen(true);
    setColecao(null);
  };

  // O que está diferente do normal aparece numa linha só, e um toque desfaz.
  const ativos = [
    colecao && { rotulo: colecoes.find(([v]) => v === colecao)![1], tirar: () => setColecao(null) },
    !colecao && sortFilter !== 'random' && { rotulo: sortOptions.find((o) => o.value === sortFilter)?.label ?? '', tirar: () => setSortFilter('random') },
    !colecao && genderFilter !== 'prefs' && { rotulo: genderFilter === 'all' ? 'Todos os perfis' : genderOptions.find((g) => g.value === genderFilter)?.label ?? genderFilter, tirar: () => setGenderFilter('prefs') },
    !colecao && cityFilter.trim() !== '' && { rotulo: cityFilter.trim(), tirar: () => setCityFilter('') },
    !colecao && distanceFilter !== 'all' && { rotulo: `Até ${distanceFilter} km`, tirar: () => setDistanceFilter('all') },
  ].filter(Boolean) as Array<{ rotulo: string; tirar: () => void }>;

  const opcao = (ativo: boolean) => cn(
    'flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-sm transition-colors',
    ativo ? 'bg-primary font-bold text-primary-foreground' : 'border border-border bg-card font-medium text-foreground hover:border-primary/50'
  );
  const verAtual = colecao ?? (onlyUnseen ? 'naovistos' : 'todos');

  return (
    <div className="container mx-auto max-w-5xl px-3 py-3 sm:px-4 sm:py-6">
      <h1 className="sr-only">Vídeos por tema</h1>

      {/* Uma linha só: os temas deslizam e o botão de filtro fica parado. O vídeo vem logo abaixo. */}
      <div className="mb-3 flex items-start gap-2">
        <div className="-ml-3 flex min-w-0 flex-1 gap-2 overflow-x-auto pl-3 [scrollbar-width:none] sm:ml-0 sm:flex-wrap sm:overflow-visible sm:pl-0" data-testid="temas-destaque">
          {(() => {
            // Temas com vídeo primeiro; os vazios ficam no fim, apagados.
            const ordenados = [...temasVideo].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
            const visiveis = todosTemas ? ordenados : ordenados.filter((t, i) => i < 8 || t.slug === temaFilter);
            return [{ slug: '', nome: 'Todos', total: null as number | null }, ...visiveis];
          })().map((t) => {
            const ativo = temaFilter === t.slug;
            return (
              <button
                key={t.slug || 'todos'}
                type="button"
                aria-pressed={ativo}
                onClick={() => { setTemaFilter(t.slug); setColecao(null); }}
                className={cn(
                  'flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm transition-colors',
                  ativo
                    ? 'bg-fuchsia-600 font-bold text-white'
                    : 'border border-border bg-card font-medium text-foreground hover:border-fuchsia-500/60',
                  t.total === 0 && !ativo && 'opacity-45'
                )}
              >
                {t.nome}
                {t.total !== null && <span className={cn('text-xs', ativo ? 'text-white/80' : 'text-muted-foreground')}>{numeroCurto(t.total)}</span>}
              </button>
            );
          })}
          {temasVideo.length > 8 && (
            <button
              type="button"
              onClick={() => setTodosTemas((v) => !v)}
              className="flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold text-fuchsia-600 hover:underline dark:text-fuchsia-400"
            >
              {todosTemas ? 'Menos temas' : `+ ${temasVideo.length - 8} temas`}
            </button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={ativos.length > 0 ? `Filtros (${ativos.length} em uso)` : 'Filtros'}
          className={cn('relative h-11 w-11 shrink-0 rounded-full', ativos.length > 0 && 'border-primary text-primary')}
          onClick={() => setShowFilters(true)}
        >
          <SlidersHorizontal className="h-5 w-5" />
          {ativos.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {ativos.length}
            </span>
          )}
        </Button>
      </div>

      {ativos.length > 0 && (
        <div className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {ativos.map((a) => (
            <button key={a.rotulo} type="button" onClick={a.tirar} aria-label={`Tirar o filtro ${a.rotulo}`} className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-primary/15 px-3 text-sm font-semibold text-primary">
              {a.rotulo} <X className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}

      {/* Filtros: painel que sobe de baixo, como nos aplicativos. */}
      <Sheet open={showFilters} onOpenChange={setShowFilters}>
        <SheetContent side="bottom" aria-describedby={undefined} className="mx-auto flex max-h-[85dvh] max-w-lg flex-col gap-0 rounded-t-3xl p-0">
          <SheetTitle className="px-5 pb-2 pt-5 text-left text-lg">Filtros</SheetTitle>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-3">
            <section>
              <p className="mb-2 text-sm font-semibold">Mostrar</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={verAtual === 'naovistos'} className={opcao(verAtual === 'naovistos')} onClick={() => { setOnlyUnseen(true); setColecao(null); }}>Não vistos</button>
                <button type="button" aria-pressed={verAtual === 'todos'} className={opcao(verAtual === 'todos')} onClick={() => { setOnlyUnseen(false); setColecao(null); }}>Todos</button>
                {colecoes.map(([valor, rotulo, Icone]) => (
                  <button key={valor} type="button" aria-pressed={verAtual === valor} className={opcao(verAtual === valor)} onClick={() => setColecao(valor)}>
                    <Icone className="h-4 w-4" /> {rotulo}
                  </button>
                ))}
              </div>
            </section>
            {/* Vistos, Curti e Comentei são listas prontas: ordem, perfil e lugar não valem nelas. */}
            {!colecao && (
              <>
                <section>
                  <p className="mb-2 text-sm font-semibold">Ordem</p>
                  <div className="flex flex-wrap gap-2">
                    {sortOptions.map(({ value, label, icon: Icon }) => (
                      <button key={value} type="button" aria-pressed={sortFilter === value} className={opcao(sortFilter === value)} onClick={() => setSortFilter(value)}>
                        <Icon className="h-4 w-4" /> {label}
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <p className="mb-2 text-sm font-semibold">Quem publicou</p>
                  <Select value={genderFilter} onValueChange={setGenderFilter}>
                    <SelectTrigger className="h-11" aria-label="Quem publicou"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="prefs">Perfis que eu curto</SelectItem>
                      <SelectItem value="all">Todos os perfis</SelectItem>
                      {genderOptions.map((g) => (
                        <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </section>
                <section>
                  <p className="mb-2 text-sm font-semibold">Onde</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      {/* 16px: com menos que isso o iPhone dá zoom ao tocar no campo. */}
                      <Input placeholder="Cidade ou estado" aria-label="Cidade ou estado" value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="h-11 pl-9 text-base" />
                    </div>
                    <Select value={distanceFilter} onValueChange={setDistanceFilter}>
                      <SelectTrigger className="h-11" aria-label="Distância"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {distanceOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </section>
              </>
            )}
          </div>
          <div className="flex gap-2 border-t border-border px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            <Button type="button" variant="ghost" className="h-12" onClick={limparFiltros}>Limpar</Button>
            <Button type="button" className="h-12 flex-1 bg-gradient-primary text-base font-bold" onClick={() => setShowFilters(false)}>Ver vídeos</Button>
          </div>
        </SheetContent>
      </Sheet>

      {soVistos && (
        <div>
          {carregandoVistos ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : erroVistos ? (
            <MobileState icon={Clapperboard} title="Erro ao carregar" description={erroVistos} />
          ) : vistos.length === 0 ? (
            <MobileState
              icon={colecao === 'curtidos' ? Heart : colecao === 'comentados' ? MessageCircle : Eye}
              title={
                colecao === 'curtidos' ? 'Você ainda não curtiu nenhum vídeo'
                  : colecao === 'comentados' ? 'Você ainda não comentou em nenhum vídeo'
                  : 'Nenhum vídeo visto ainda'
              }
              description={
                colecao === 'vistos'
                  ? 'Os vídeos que você assistir aparecem aqui. A lista fica guardada neste aparelho.'
                  : 'Quando você curtir ou comentar um vídeo, ele aparece aqui.'
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {vistos.map((item) => (
                  <VideoCard
                    key={item.mediaId}
                    item={item}
                    premiumAccess={premiumAccess}
                    seen={seenIds.has(item.mediaId)}
                    onClick={() => void handleVideoClick(item)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {!soVistos && (<>
      {/* Loading skeleton */}
      {isLoading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      )}

      {/* Error state */}
      {!isLoading && fetchError && (
        <div className="flex flex-col items-center gap-3">
          <MobileState
            icon={Clapperboard}
            title="Erro ao carregar vídeos"
            description={fetchError}
          />
          <Button variant="outline" size="sm" onClick={() => void fetchFirstPage()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !fetchError && videos.length === 0 && (
        <div className="flex flex-col items-center gap-3">
          <MobileState
            icon={Clapperboard}
            title="Nenhum vídeo encontrado"
            description={
              sortFilter === 'random'
                ? 'Escolha outro tema ou veja os mais novos.'
                : 'Tente ajustar os filtros ou remover a cidade para ver mais resultados.'
            }
          />
          {sortFilter !== 'recent' && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setSortFilter('recent')}>
              <Clock className="h-4 w-4" /> Ver vídeos recentes
            </Button>
          )}
        </div>
      )}

      {/* Video grid */}
      {!isLoading && videos.length > 0 && (() => {
        const displayVideos = onlyUnseen ? videos.filter((v) => !seenIds.has(v.mediaId)) : videos;
        return (
          <>
            {displayVideos.length === 0 ? (
              <div className="flex flex-col items-center gap-3">
                <MobileState icon={Eye} title="Você já viu todos os vídeos!" className="w-full" />
                <Button className="h-11" onClick={() => setOnlyUnseen(false)}>Ver todos de novo</Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {displayVideos.map((item) => (
                  <VideoCard
                    key={item.mediaId}
                    item={item}
                    premiumAccess={premiumAccess}
                    seen={seenIds.has(item.mediaId)}
                    onClick={() => void handleVideoClick(item)}
                  />
                ))}
              </div>
            )}
          </>
        );
      })()}

      {/* Infinite scroll sentinel */}
      <div ref={sentinelRef} className="h-4" />

      {isLoadingMore && (
        <div className="flex justify-center py-6">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      )}
      </>)}

      <ReferralPaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} />
    </div>
  );
}
