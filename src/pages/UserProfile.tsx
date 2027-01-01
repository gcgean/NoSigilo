import { useEffect, useMemo, useRef, useState } from 'react';
import NomePerfil from '@/components/NomePerfil';
import { textoDistancia } from '@/utils/distancia';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Lock, MapPin, Image as ImageIcon, Plus, Star, Flag, Heart, MessageCircle, Send, X, ChevronLeft, ChevronRight, Play, Video, Ban, ShieldOff, Maximize2, UserRound, BookOpen, Target, Flame, Gift, Zap, Link2, ExternalLink, MessageSquareQuote, Trash2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { adminService, feedService, usersService, privatePhotosService, chatService, testimonialsService, interactionsService, locationService, experienceService, profileService, matchService, subscriptionsService } from '@/services/api';
import ReportDialog from '@/components/ReportDialog';
import GiftTokensModal from '@/components/GiftTokensModal';
import { INTENTION_OPTIONS } from '@/pages/Search';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { calculateAge } from '@/utils/age';
import { buildProfileAgeLabel } from '@/utils/profileAgeLabel';
import { useAuth } from '@/contexts/AuthContext';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { UserAvatar } from '@/components/UserAvatar';
import { PHOTO_REACTIONS, type PhotoReaction } from '@/lib/reactions';
import UserBadges from '@/components/UserBadges';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Sparkles } from 'lucide-react';
import { resolveServerUrl } from '@/utils/serverUrl';
import { formatProfileIdentityLine } from '@/utils/profileIdentity';
import { formatStatCount } from '@/utils/statCount';
import PostContent from '@/components/PostContent';
import ProfilePostCard, { type PostDoPerfil } from '@/components/ProfilePostCard';
import FollowListDialog, { type TipoDeLista } from '@/components/FollowListDialog';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { hasPremiumAccess } from '@/utils/premium';
import { naoPrecisaPagar } from '@/components/GratisParaMulher';
import VerificacaoPerfil from '@/components/VerificacaoPerfil';
import ReferralPaywallModal from '@/components/ReferralPaywallModal';
import SeloAtividade, { faixaDeAtividade } from '@/components/SeloAtividade';
import { registrarFunil } from '@/utils/funil';
import EscolhaDoPagamento from '@/components/EscolhaDoPagamento';
import CapaDoPerfil from '@/components/CapaDoPerfil';
import MuralDoPerfil from '@/components/MuralDoPerfil';
import {
  COMMENT_ACTION_BUTTON_BASE,
  COMMENT_ACTION_DELETE_CLASS,
  COMMENT_ACTION_EDIT_CLASS,
  COMMENT_CANCEL_BUTTON_CLASS,
  COMMENT_EMOJI_CHIP_CLASS,
  COMMENT_INLINE_INPUT_CLASS,
  COMMENT_QUICK_EMOJIS,
  COMMENT_SAVE_BUTTON_CLASS,
} from '@/components/comments/commentStyles';
import SeloVerificado from '@/components/SeloVerificado';
import BandeiraPortugal from '@/components/BandeiraPortugal';
import TextoComLinks from '@/components/TextoComLinks';

type Photo = { id: string; url: string; isPrivate: boolean; isMain: boolean; createdAt?: string };
type Testimonial = { encontroReal?: boolean; id: string; content: string; status: string; createdAt: string; media?: Array<{ id: string; url: string; mimeType: string }>; author: { id: string; name: string; avatar?: string | null; gender?: string | null; city?: string | null; state?: string | null } };
type PhotoComment = { id: string; content: string; createdAt: string; user?: { id?: string; name?: string; avatar?: string | null } };
const FULLSCREEN_VIDEO_SWIPE_THRESHOLD_PX = 36;
const FULLSCREEN_VIDEO_SWIPE_VERTICAL_DOMINANCE = 1.15;

function resolveMediaUrl(url: string) {
  if (!url) return url;
  return resolveServerUrl(url);
}

/** Lixeira do admin sobre foto ou vídeo do perfil de outra pessoa. Dois toques:
 *  o primeiro arma ("Confirmar"), o segundo remove. Sem window.confirm, que
 *  navegador de app bloqueia em silêncio. */
function BotaoRemoverAdmin({ onRemover }: { onRemover: () => Promise<void> }) {
  const { toast } = useToast();
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      aria-label="Remover (admin)"
      disabled={ocupado}
      className={`absolute left-2 top-2 z-20 flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold text-white ${confirmando ? 'bg-red-600' : 'bg-black/65 hover:bg-red-600'}`}
      onClick={async (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!confirmando) {
          setConfirmando(true);
          setTimeout(() => setConfirmando(false), 4000);
          return;
        }
        setOcupado(true);
        try {
          await onRemover();
          toast({ title: 'Conteúdo removido' });
        } catch {
          toast({ title: 'Não deu para remover', description: 'Tente de novo.', variant: 'destructive' });
        } finally {
          setOcupado(false);
          setConfirmando(false);
        }
      }}
    >
      <Trash2 className="h-4 w-4" />
      {confirmando ? 'Confirmar' : null}
    </button>
  );
}

function PhotoItem({
  photos,
  initialIndex,
  currentUserId,
}: {
  photos: Photo[];
  initialIndex: number;
  currentUserId?: string | null;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [likesCount, setLikesCount] = useState(0);
  const [likedByMe, setLikedByMe] = useState(false);
  const [myReaction, setMyReaction] = useState<PhotoReaction | null>(null);
  const [reactionCounts, setReactionCounts] = useState<Record<PhotoReaction, number>>({
    heart: 0,
    fire: 0,
    love: 0,
    wow: 0,
    devil: 0,
    splash: 0,
  });
  const [comments, setComments] = useState<PhotoComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');
  const [isLoadingInteractions, setIsLoadingInteractions] = useState(false);
  const [isSendingComment, setIsSendingComment] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const currentPhoto = photos[currentIndex] ?? photos[0];
  const currentPhotoId = String(currentPhoto?.id || '');
  const currentPhotoUrl = String(currentPhoto?.url || '');
  const hasGalleryNavigation = photos.length > 1;

  const goPrev = () => {
    if (photos.length <= 1) return;
    setCurrentIndex((prev) => (prev <= 0 ? photos.length - 1 : prev - 1));
  };

  const goNext = () => {
    if (photos.length <= 1) return;
    setCurrentIndex((prev) => (prev >= photos.length - 1 ? 0 : prev + 1));
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    const startY = touchStartYRef.current;
    const touch = e.changedTouches?.[0];
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (startX === null || startY === null || !touch) return;

    const deltaX = touch.clientX - startX;
    const deltaY = touch.clientY - startY;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;

    if (deltaX < 0) {
      goNext();
    } else {
      goPrev();
    }
  };

  const loadInteractions = async () => {
    if (!currentPhotoId) return;
    setIsLoadingInteractions(true);
    try {
      const [likes, commentsList] = await Promise.all([
        interactionsService.getLikes('photo', currentPhotoId),
        interactionsService.getComments('photo', currentPhotoId),
      ]);
      const likesArray = Array.isArray(likes) ? likes : [];
      const commentsArray = Array.isArray(commentsList) ? commentsList : [];
      setLikesCount(likesArray.length);
      setLikedByMe(likesArray.some((l: any) => String(l?.user?.id || '') === String(currentUserId || '')));
      const counts: Record<PhotoReaction, number> = { heart: 0, fire: 0, love: 0, wow: 0, devil: 0, splash: 0 };
      let mine: PhotoReaction | null = null;
      for (const like of likesArray) {
        const reaction = (String(like?.reaction || 'heart') as PhotoReaction);
        if (Object.prototype.hasOwnProperty.call(counts, reaction)) counts[reaction] += 1;
        if (String(like?.user?.id || '') === String(currentUserId || '') && Object.prototype.hasOwnProperty.call(counts, reaction)) {
          mine = reaction;
        }
      }
      setReactionCounts(counts);
      setMyReaction(mine);
      setComments(commentsArray);
    } catch {
      toast({ title: 'Falha ao carregar interações da foto', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsLoadingInteractions(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setCommentDraft('');
    void loadInteractions();
  }, [open, currentPhotoId, currentUserId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, photos.length]);

  const toggleLike = async () => {
    if (!currentPhotoId) return;
    const nextLiked = !likedByMe;
    setLikedByMe(nextLiked);
    setLikesCount((prev) => Math.max(0, prev + (nextLiked ? 1 : -1)));
    try {
      if (nextLiked) {
        await interactionsService.like('photo', currentPhotoId);
      } else {
        await interactionsService.unlike('photo', currentPhotoId);
      }
    } catch {
      setLikedByMe(!nextLiked);
      setLikesCount((prev) => Math.max(0, prev + (nextLiked ? -1 : 1)));
      toast({ title: 'Falha ao curtir foto', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const reactToPhoto = async (reaction: PhotoReaction) => {
    if (!currentPhotoId) return;
    if (myReaction === reaction) {
      try {
        await interactionsService.unlike('photo', currentPhotoId);
        await loadInteractions();
      } catch {
        toast({ title: 'Falha ao remover reação', description: 'Tente novamente.', variant: 'destructive' });
      }
      return;
    }
    try {
      await interactionsService.like('photo', currentPhotoId, reaction);
      await loadInteractions();
    } catch {
      toast({ title: 'Falha ao reagir', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const sendComment = async () => {
    if (!currentPhotoId) return;
    const content = commentDraft.trim();
    if (!content) return;
    setIsSendingComment(true);
    try {
      await interactionsService.comment('photo', currentPhotoId, content);
      setCommentDraft('');
      await loadInteractions();
    } catch {
      toast({ title: 'Falha ao comentar', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsSendingComment(false);
    }
  };

  const startEditingComment = (comment: PhotoComment) => {
    setEditingCommentId(comment.id);
    setEditCommentDraft(comment.content || '');
  };

  const cancelEditingComment = () => {
    setEditingCommentId(null);
    setEditCommentDraft('');
  };

  const saveEditedComment = async (commentId: string) => {
    const content = editCommentDraft.trim();
    if (!content) return;
    try {
      await interactionsService.updateComment(commentId, content);
      setEditingCommentId(null);
      setEditCommentDraft('');
      await loadInteractions();
    } catch {
      toast({ title: 'Falha ao editar comentário', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const removeComment = async (commentId: string) => {
    try {
      await interactionsService.deleteComment(commentId);
      await loadInteractions();
    } catch {
      toast({ title: 'Falha ao excluir comentário', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className="relative aspect-square rounded-xl overflow-hidden cursor-zoom-in" onClick={() => setCurrentIndex(initialIndex)}>
          <img
            src={resolveMediaUrl(currentPhotoUrl)}
            alt=""
            className="h-full w-full bg-black object-cover transition-transform hover:scale-105"
          />
        </div>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(96dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] max-w-[96vw] overflow-y-auto border-white/10 bg-black/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] shadow-2xl sm:p-3 [&>button.absolute]:hidden">
        {/* Fechar sempre à vista (30/12/2026): "bg-black/92" não existe no Tailwind 3 e deixava a janela
            transparente; o X de 36 px sumia no escuro, embaixo da barra do relógio do iPhone, e rolava junto. */}
        <DialogTitle className="sr-only">Foto ampliada</DialogTitle>
        <div className="pointer-events-none sticky top-0 z-[60] -mb-12 flex h-12 justify-end">
          <button
            type="button"
            className="pointer-events-auto flex h-11 items-center gap-1 rounded-full bg-black/80 px-3 text-sm font-semibold text-white shadow-lg ring-1 ring-white/60"
            onClick={() => setOpen(false)}
            aria-label="Fechar foto"
          >
            <X className="h-4 w-4" /> Fechar
          </button>
        </div>
        {hasGalleryNavigation ? (
          <>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute left-3 top-1/2 z-[60] h-10 w-10 -translate-y-1/2 rounded-full border border-white/20 bg-black/70 text-white hover:bg-black/85"
              onClick={goPrev}
              aria-label="Foto anterior"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute right-3 top-1/2 z-[60] h-10 w-10 -translate-y-1/2 rounded-full border border-white/20 bg-black/70 text-white hover:bg-black/85"
              onClick={goNext}
              aria-label="Próxima foto"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </>
        ) : null}
        <div className="mx-auto w-full max-w-3xl">
          <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            <img
              src={resolveMediaUrl(currentPhotoUrl)}
              alt=""
              className="block max-h-[70dvh] w-full rounded-xl object-contain"
            />
          </div>
          {hasGalleryNavigation ? (
            <div className="mt-2 text-center text-xs text-white/75">
              Foto {currentIndex + 1} de {photos.length}
            </div>
          ) : null}
          <div className="mt-3 rounded-xl border border-white/10 bg-black/50 p-3 text-white">
            <div className="mb-3 flex items-center gap-4">
              <button
                type="button"
                className={cn('flex items-center gap-2 text-sm transition-colors', likedByMe ? 'text-primary' : 'text-white/85')}
                onClick={() => void toggleLike()}
              >
                <Heart className={cn('h-4 w-4', likedByMe && 'fill-current')} />
                {likesCount}
              </button>
              <div className="flex items-center gap-2 text-sm text-white/85">
                <MessageCircle className="h-4 w-4" />
                {comments.length}
              </div>
              {isLoadingInteractions ? <span className="text-xs text-white/60">Atualizando...</span> : null}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              {PHOTO_REACTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void reactToPhoto(item.id)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs transition-colors',
                    myReaction === item.id ? 'border-primary bg-primary/25 text-white' : 'border-white/15 bg-white/5 text-white/90'
                  )}
                >
                  <span className="mr-1">{item.emoji}</span>
                  <span>{reactionCounts[item.id] || 0}</span>
                </button>
              ))}
            </div>

            <div className="mb-3 max-h-40 space-y-2 overflow-y-auto pr-1">
              {comments.length === 0 ? <p className="text-sm text-white/70">Sem comentários ainda.</p> : null}
              {comments.map((c) => (
                <div key={c.id} className="rounded-lg bg-white/5 p-2">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-white">{String(c.user?.name || 'Usuário')}</p>
                    {String(c.user?.id || '') === String(currentUserId || '') ? (
                      <div className="ml-auto flex items-center gap-2">
                        <button
                          type="button"
                          className={`${COMMENT_ACTION_BUTTON_BASE} ${COMMENT_ACTION_EDIT_CLASS}`}
                          onClick={() => startEditingComment(c)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className={`${COMMENT_ACTION_BUTTON_BASE} ${COMMENT_ACTION_DELETE_CLASS}`}
                          onClick={() => void removeComment(c.id)}
                        >
                          Excluir
                        </button>
                      </div>
                    ) : null}
                  </div>
                  {editingCommentId === c.id ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Input
                        value={editCommentDraft}
                        onChange={(e) => setEditCommentDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEditedComment(c.id);
                        }}
                        className={COMMENT_INLINE_INPUT_CLASS}
                      />
                      <Button
                        type="button"
                        size="sm"
                        className={COMMENT_SAVE_BUTTON_CLASS}
                        onClick={() => void saveEditedComment(c.id)}
                        disabled={!editCommentDraft.trim()}
                      >
                        Salvar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className={COMMENT_CANCEL_BUTTON_CLASS}
                        onClick={cancelEditingComment}
                      >
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-white/85">{c.content}</p>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void sendComment();
                  }}
                  placeholder="Comentar foto..."
                  className="border-white/15 bg-white/5 text-white placeholder:text-white/50"
                />
                <Button
                  type="button"
                  size="icon"
                  className="bg-gradient-primary hover:opacity-90"
                  disabled={isSendingComment || !commentDraft.trim()}
                  onClick={() => void sendComment()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {COMMENT_QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={`photo-emoji-${emoji}`}
                    type="button"
                    onClick={() => setCommentDraft((prev) => `${prev}${emoji}`)}
                    className={COMMENT_EMOJI_CHIP_CLASS}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Cadeado do perfil, versão do teste A/B (20/12/2026): no lugar da lista
 * genérica de vantagens, o que AQUELE perfil tem. As fotos saem borradas do
 * servidor (/api/public/amostra-foto), nunca o arquivo original.
 */
function TemNestePerfil({ profile }: { profile: any }) {
  const fotos = Number(profile?.publicPhotosCount || 0) + Number(profile?.privatePhotosCount || 0);
  const videos = Number(profile?.videosCount || 0);
  const miniaturas: string[] = Array.isArray(profile?.amostraFotos) ? profile.amostraFotos.slice(0, 3) : [];
  const atividade = faixaDeAtividade(profile?.lastSeenAt, profile?.isOnline);
  const itens = [
    fotos > 0 ? { icon: ImageIcon, texto: `${fotos} ${fotos === 1 ? 'foto' : 'fotos'} no perfil` } : null,
    videos > 0 ? { icon: Video, texto: `${videos} ${videos === 1 ? 'vídeo' : 'vídeos'}` } : null,
    atividade.tom === 'online' || atividade.tom === 'hoje' ? { icon: Flame, texto: atividade.tom === 'online' ? 'Online agora' : 'Entrou hoje' } : null,
    { icon: MessageCircle, texto: 'Conversar no chat sem limite' },
  ].filter(Boolean) as Array<{ icon: typeof ImageIcon; texto: string }>;
  return (
    <div className="mt-4" data-testid="cadeado-tela-nova">
      {miniaturas.length > 0 && (
        <div className="mb-4 grid grid-cols-3 gap-2">
          {miniaturas.map((id) => (
            <div key={id} className="relative aspect-square overflow-hidden rounded-xl bg-muted">
              <img src={resolveServerUrl(`/api/public/amostra-foto/${id}`)} alt="" className="h-full w-full object-cover" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
              <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                <Lock className="h-5 w-5 text-white/90" />
              </span>
            </div>
          ))}
        </div>
      )}
      <ul className="space-y-2.5">
        {itens.map((b) => (
          <li key={b.texto} className="flex items-center gap-2.5 text-sm">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <b.icon className="h-4 w-4 text-primary" />
            </span>
            <span>{b.texto}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UserProfile() {
  const { userId } = useParams();
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'posts' | 'public' | 'private' | 'testimonials' | 'videos' | 'experiences' | 'mural'>('posts');
  const [profile, setProfile] = useState<any | null>(null);
  const [publicPhotos, setPublicPhotos] = useState<Photo[]>([]);
  const [privatePhotos, setPrivatePhotos] = useState<Photo[]>([]);
  const [access, setAccess] = useState<{ status: string; requestId?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingPrivate, setIsLoadingPrivate] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isStartingChat, setIsStartingChat] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  // Guarda de onde veio o paywall, para o texto explicar o que é grátis.
  const [paywallMotivo, setPaywallMotivo] = useState<'chat' | undefined>(undefined);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [isLoadingTestimonials, setIsLoadingTestimonials] = useState(false);
  const [userVideos, setUserVideos] = useState<Array<{ id: string; postId: string; url: string; content: string; createdAt: string }>>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  // Postagens do próprio perfil (só as dele), como a aba "Principal" da
  // referência. Reaproveita /api/users/:id/posts, que já existia para vídeos.
  const [userPosts, setUserPosts] = useState<PostDoPerfil[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(false);
  const [listaDeFollow, setListaDeFollow] = useState<TipoDeLista | null>(null);
  const [userExperiences, setUserExperiences] = useState<Array<{ id: string; title: string; description: string; createdAt: string; likesCount: number; commentsCount: number; likedByMe: boolean }>>([]);
  const [isLoadingExperiences, setIsLoadingExperiences] = useState(false);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const [maximizedVideoIndex, setMaximizedVideoIndex] = useState<number | null>(null);
  const maximizedTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  // Curtir/comentar vídeo — mesmo alvo (post) usado no Feed/Reels para vídeos.
  const [videoLikesCount, setVideoLikesCount] = useState(0);
  const [videoLikedByMe, setVideoLikedByMe] = useState(false);
  const [videoComments, setVideoComments] = useState<PhotoComment[]>([]);
  const [videoCommentDraft, setVideoCommentDraft] = useState('');
  const [editingVideoCommentId, setEditingVideoCommentId] = useState<string | null>(null);
  const [editVideoCommentDraft, setEditVideoCommentDraft] = useState('');
  const [isLoadingVideoInteractions, setIsLoadingVideoInteractions] = useState(false);
  const [isSendingVideoComment, setIsSendingVideoComment] = useState(false);
  const [testimonialDraft, setTestimonialDraft] = useState('');
  const [isSendingTestimonial, setIsSendingTestimonial] = useState(false);
  const [testimonialPhotos, setTestimonialPhotos] = useState<File[]>([]);
  const [testimonialPhotoPreview, setTestimonialPhotoPreview] = useState<string[]>([]);
  const [testimonialPhotoIndex, setTestimonialPhotoIndex] = useState<Record<string, number>>({});
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [showGiftModal, setShowGiftModal] = useState(false);
  const [blockStatus, setBlockStatus] = useState<{ blocked: boolean; blockedByMe: boolean; blockedByThem: boolean } | null>(null);
  const [isBlockLoading, setIsBlockLoading] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  // Admin: banir direto do perfil (sem ir ao painel).
  const [confirmarBan, setConfirmarBan] = useState(false);
  const [banindo, setBanindo] = useState(false);
  const [banidoAqui, setBanidoAqui] = useState(false);
  const lastRegisteredVisitRef = useRef<string | null>(null);

  // Profile like
  const [profileLiked, setProfileLiked] = useState(false);
  const [profileIsFriend, setProfileIsFriend] = useState(false);
  const [isLikingProfile, setIsLikingProfile] = useState(false);
  // Deixar de seguir pede dois toques: o primeiro só arma a confirmação.
  const [confirmandoDeixarDeSeguir, setConfirmandoDeixarDeSeguir] = useState(false);

  const isSelf = !!me?.id && !!userId && me.id === userId;
  // Admin modera pelo próprio perfil: lixeira em fotos, vídeos e publicações.
  const moderando = !!me?.isAdmin && !isSelf;

  // A aba nomeia o perfil aberto, em vez do título genérico da home.
  useDocumentTitle(profile?.name ? `${profile.name}` : 'Perfil');

  const premiumAccess = hasPremiumAccess(me);

  // Testes A/B do cadeado (20/12/2026, backend /api/perfis/amostra): metade dos
  // homens novos vê o primeiro perfil inteiro de graça; outra metade (sorteio
  // independente) vê no cadeado o que o perfil tem, no lugar da lista genérica.
  type AmostraPerfil = { liberado: boolean; telaNova: boolean; nuncaAssinou: boolean; pagarDireto?: boolean; primeiraVez?: boolean; perfilGratisUsado?: string | null };
  const [amostra, setAmostra] = useState<AmostraPerfil | null>(null);
  const perfilId = profile?.id ? String(profile.id) : '';
  useEffect(() => {
    setAmostra(null);
    if (isSelf || premiumAccess || !perfilId) return;
    let cancelado = false;
    usersService
      .amostraPerfil(perfilId)
      .then((r) => { if (!cancelado) setAmostra(r); })
      .catch(() => { if (!cancelado) setAmostra({ liberado: false, telaNova: false, nuncaAssinou: false }); });
    return () => { cancelado = true; };
  }, [isSelf, premiumAccess, perfilId]);
  // Perfil liberado no teste: vê tudo; conversar e curtir continuam pedindo assinatura.
  const perfilAberto = premiumAccess || !!amostra?.liberado;
  const mostrandoCadeado = !isSelf && !premiumAccess && !!amostra && !amostra.liberado;
  useEffect(() => {
    if (mostrandoCadeado) registrarFunil('bloqueio_viu', `perfil_${amostra?.telaNova ? 'A' : 'B'}`);
  }, [mostrandoCadeado, perfilId]); // eslint-disable-line react-hooks/exhaustive-deps

  type PlanoResumo = { id?: string; price?: number; intervalCount?: number };
  // Preço mensal de destaque para o paywall — mesma regra da tela de
  // Assinaturas (menor preço por mês entre os planos pagos).
  const [precoMensal, setPrecoMensal] = useState<number | null>(null);
  // Plano de 1 mês, para o teste "pagar direto no cadeado": a cobrança sai dele,
  // nunca de um plano longo que o "R$/mês" esconderia.
  const [planoMensal, setPlanoMensal] = useState<{ id: string; preco: number } | null>(null);
  useEffect(() => {
    if (isSelf || premiumAccess) return;
    let cancelado = false;
    subscriptionsService
      .getPlans()
      .then((r: { plans?: PlanoResumo[] } | PlanoResumo[]) => {
        if (cancelado) return;
        const lista: PlanoResumo[] = Array.isArray(r) ? r : (r?.plans ?? []);
        const mensais = lista
          .filter((pl) => Number(pl?.price) > 0)
          .map((pl) => Number(pl.price) / Math.max(1, Number(pl.intervalCount) || 1))
          .filter((v) => v > 0);
        if (mensais.length) setPrecoMensal(Math.min(...mensais));
        const umMes = lista
          .filter((pl) => Number(pl?.price) > 0 && (Number(pl.intervalCount) || 1) === 1 && pl.id)
          .sort((a, b) => Number(a.price) - Number(b.price))[0];
        if (umMes) setPlanoMensal({ id: String(umMes.id), preco: Number(umMes.price) });
      })
      .catch(() => undefined);
    return () => { cancelado = true; };
  }, [isSelf, premiumAccess]);


  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const tab = sp.get('tab');
    if (tab === 'public' || tab === 'private' || tab === 'testimonials' || tab === 'videos') setActiveTab(tab);
  }, [location.search]);

  useEffect(() => {
    if (location.hash !== '#testimonials') return;
    setActiveTab('testimonials');
    window.setTimeout(() => {
      const el = document.getElementById('testimonials');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }, [location.hash]);

  useEffect(() => {
    if (!userId) return;
    if (isSelf) {
      navigate('/profile', { replace: true });
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    void (async () => {
      try {
        const [userResult, blockResult] = await Promise.allSettled([
          usersService.getUser(userId),
          usersService.getBlockStatus(userId),
        ]);

        if (cancelled) return;

        // Handle blocked scenario — API returns 403 with error 'blocked'
        if (userResult.status === 'rejected') {
          const err = userResult.reason as any;
          if (err?.response?.status === 403 && err?.response?.data?.error === 'blocked') {
            const bStatus = blockResult.status === 'fulfilled' ? blockResult.value : { blocked: true, blockedByMe: false, blockedByThem: true };
            setBlockStatus(bStatus);
          }
          setProfile(null);
          setPublicPhotos([]);
          setAccess({ status: 'none' });
          return;
        }

        const user = userResult.value;
        setProfile(user);
        if (blockResult.status === 'fulfilled') setBlockStatus(blockResult.value);

        const [photosResult, accessResult] = await Promise.allSettled([
          usersService.getUserPhotos(userId, 'public'),
          usersService.getPrivatePhotosAccess(userId),
        ]);

        if (cancelled) return;

        setPublicPhotos(
          photosResult.status === 'fulfilled' && Array.isArray(photosResult.value)
            ? photosResult.value
            : []
        );
        setAccess(
          accessResult.status === 'fulfilled' && accessResult.value
            ? accessResult.value
            : { status: 'none' }
        );

        if (lastRegisteredVisitRef.current !== userId) {
          lastRegisteredVisitRef.current = userId;
          void locationService.registerVisit(userId).catch(() => {});
        }

        // Load like / friendship status (non-blocking)
        void matchService.getLikeStatus(userId).then((s) => {
          if (cancelled) return;
          setProfileLiked(s.liked);
          setProfileIsFriend(s.isFriend);
        }).catch(() => {});
      } catch {
        if (cancelled) return;
        setProfile(null);
        setPublicPhotos([]);
        setAccess({ status: 'none' });
      } finally {
        if (cancelled) return;
        setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, isSelf, navigate]);

  useEffect(() => {
    if (!userId) return;
    if (activeTab !== 'private') return;
    if (!access) return;
    if (access.status !== 'approved') return;
    let cancelled = false;
    setIsLoadingPrivate(true);
    usersService
      .getUserPhotos(userId, 'private')
      .then((photos) => {
        if (cancelled) return;
        setPrivatePhotos(Array.isArray(photos) ? photos : []);
      })
      .catch(() => {
        if (cancelled) return;
        setPrivatePhotos([]);
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoadingPrivate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, access, userId]);

  useEffect(() => {
    if (!userId) return;
    if (activeTab !== 'testimonials') return;
    let cancelled = false;
    setIsLoadingTestimonials(true);
    usersService
      .getTestimonials(userId)
      .then((list) => {
        if (cancelled) return;
        setTestimonials(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (cancelled) return;
        setTestimonials([]);
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoadingTestimonials(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, userId]);

  useEffect(() => {
    if (!userId) return;
    if (activeTab !== 'videos') return;
    let cancelled = false;
    setIsLoadingVideos(true);
    usersService
      .getUserPosts(userId, { videosOnly: true, limit: 30 })
      .then((data) => {
        if (cancelled) return;
        const posts = Array.isArray(data?.posts) ? data.posts : [];
        const videos = posts.flatMap((post) =>
          (post.media || [])
            .filter((m) => String(m.mimeType || '').startsWith('video/') && m.url)
            .map((m) => ({
              id: String(m.id),
              postId: String(post.id),
              url: resolveMediaUrl(m.url || ''),
              content: String(post.content || ''),
              createdAt: String(post.createdAt || ''),
            }))
        );
        setUserVideos(videos);
      })
      .catch(() => {
        if (cancelled) return;
        setUserVideos([]);
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoadingVideos(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, userId]);

  useEffect(() => {
    if (!userId) return;
    if (activeTab !== 'posts') return;
    let cancelled = false;
    setIsLoadingPosts(true);
    usersService
      .getUserPosts(userId, { limit: 30 })
      .then((data) => {
        if (cancelled) return;
        setUserPosts(Array.isArray(data?.posts) ? data.posts : []);
      })
      .catch(() => {
        if (cancelled) return;
        setUserPosts([]);
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoadingPosts(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, userId]);

  // Carrega curtidas/comentários ao abrir o vídeo maximizado (mesmo alvo do Feed/Reels).
  useEffect(() => {
    if (maximizedVideoIndex === null) return;
    const postId = userVideos[maximizedVideoIndex]?.postId;
    setVideoCommentDraft('');
    setEditingVideoCommentId(null);
    if (postId) void loadVideoInteractions(postId);
  }, [maximizedVideoIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!userId) return;
    if (activeTab !== 'experiences') return;
    if (userExperiences.length > 0) return;
    setIsLoadingExperiences(true);
    experienceService
      .getByUser(userId)
      .then((data) => setUserExperiences(Array.isArray(data) ? data : []))
      .catch(() => setUserExperiences([]))
      .finally(() => setIsLoadingExperiences(false));
  }, [activeTab, userId]);

  const ageLabel = useMemo(() => buildProfileAgeLabel(profile), [profile]);
  const sexualOptionsLabel = useMemo(() => {
    if (!Array.isArray(profile?.lookingFor)) return '';
    return profile.lookingFor.filter((x: unknown) => typeof x === 'string' && x.trim()).join(' • ');
  }, [profile?.lookingFor]);
  const cityLine = useMemo(() => [profile?.city, profile?.state].filter(Boolean).join(', ') || '—', [profile?.city, profile?.state]);
  const distanceLabel = useMemo(
    () => textoDistancia(profile?.distanceKm, { cidade: profile?.city, deVoce: true }) ?? '',
    [profile?.distanceKm, profile?.city]
  );
  const avatarUrl = useMemo(() => resolveMediaUrl(profile?.avatar || ''), [profile?.avatar]);

  const isNewProfile = useMemo(() => {
    if (!profile?.createdAt) return false;
    const created = new Date(profile.createdAt).getTime();
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return created > weekAgo;
  }, [profile?.createdAt]);

  const requestAccess = async () => {
    if (!userId) return;
    setIsRequesting(true);
    try {
      const res = await privatePhotosService.requestAccess(userId);
      setAccess({ status: String(res?.status || 'pending'), requestId: res?.id ? String(res.id) : undefined });
      toast({ title: 'Solicitação enviada', description: 'Aguarde a autorização do usuário.' });
    } catch {
      toast({ title: 'Falha ao solicitar', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsRequesting(false);
    }
  };
  
  const startChat = async () => {
    if (!premiumAccess) {
      setPaywallMotivo('chat');
      setPaywallOpen(true);
      return;
    }
    if (!userId) return;
    setIsStartingChat(true);
    try {
      const res = await chatService.createConversation(userId);
      const conversationId = res?.id ? String(res.id) : '';
      if (!conversationId) throw new Error('Falha ao iniciar conversa');
      navigate('/chat', { state: { conversationId } });
    } catch (err: any) {
      toast({ title: 'Não foi possível iniciar o chat', description: err?.response?.data?.message || 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsStartingChat(false);
    }
  };

  const handleLikeProfile = async () => {
    if (!userId) return;
    if (!premiumAccess) { setPaywallOpen(true); return; }
    if (isLikingProfile) return;
    setIsLikingProfile(true);
    try {
      const res = await matchService.like(userId);
      setProfileLiked(true);
      if (res?.mutual) {
        setProfileIsFriend(true);
        const convId = res.conversationId as string | undefined;
        toast({
          title: 'É um match!',
          description: `Você e ${profile?.name ?? 'esse usuário'} se curtiram mutuamente. Agora vocês são amigos!`,
          action: (
            <ToastAction
              altText="Abrir chat"
              onClick={() => {
                if (convId) navigate(`/chat?conversationId=${encodeURIComponent(convId)}`);
                else navigate('/chat');
              }}
            >
              Abrir chat
            </ToastAction>
          ),
        });
      } else {
        toast({ title: 'Curtida enviada!', description: `${profile?.name ?? 'Esse usuário'} foi notificado(a).` });
      }
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setPaywallOpen(true);
      } else {
        toast({ title: 'Não foi possível curtir', description: 'Tente novamente.', variant: 'destructive' });
      }
    } finally {
      setIsLikingProfile(false);
    }
  };

  // Curtir o perfil é o "seguir" do app; antes não havia como desfazer (o
  // botão travava em "Curtido ✓"). Desfaz só a curtida: amizade e conversa
  // que já existem continuam.
  const handleDeixarDeSeguir = async () => {
    if (!userId || isLikingProfile) return;
    if (!confirmandoDeixarDeSeguir) {
      setConfirmandoDeixarDeSeguir(true);
      window.setTimeout(() => setConfirmandoDeixarDeSeguir(false), 4000);
      return;
    }
    setConfirmandoDeixarDeSeguir(false);
    setIsLikingProfile(true);
    try {
      await interactionsService.unlike('user', userId);
      setProfileLiked(false);
      toast({ title: 'Você deixou de seguir', description: `${profile?.name ?? 'Esse perfil'} não foi avisado(a).` });
    } catch {
      toast({ title: 'Não foi possível deixar de seguir', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsLikingProfile(false);
    }
  };

  const handleBlock = async () => {
    if (!userId) return;
    setIsBlockLoading(true);
    try {
      await usersService.blockUser(userId);
      setBlockStatus({ blocked: true, blockedByMe: true, blockedByThem: false });
      toast({ title: 'Usuário bloqueado', description: 'Ele não poderá mais ver seu perfil ou enviar mensagens.' });
      setShowBlockConfirm(false);
    } catch {
      toast({ title: 'Falha ao bloquear', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsBlockLoading(false);
    }
  };

  const handleUnblock = async () => {
    if (!userId) return;
    setIsBlockLoading(true);
    try {
      await usersService.unblockUser(userId);
      setBlockStatus({ blocked: false, blockedByMe: false, blockedByThem: false });
      toast({ title: 'Usuário desbloqueado', description: 'O bloqueio foi removido.' });
    } catch {
      toast({ title: 'Falha ao desbloquear', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsBlockLoading(false);
    }
  };

  const sendTestimonial = async () => {
    if (!userId) return;
    const content = testimonialDraft.trim();
    if (content.length < 10) {
      toast({ title: 'Recomendação muito curta', description: 'Escreva pelo menos 10 caracteres.', variant: 'destructive' });
      return;
    }
    setIsSendingTestimonial(true);
    try {
      const mediaIds: string[] = [];
      for (const file of testimonialPhotos) {
        const uploaded = await profileService.uploadMedia(file, { source: 'post' });
        if (uploaded?.id) mediaIds.push(String(uploaded.id));
      }
      await testimonialsService.create(userId, content, mediaIds);
      setTestimonialDraft('');
      setTestimonialPhotos([]);
      setTestimonialPhotoPreview([]);
      toast({ title: 'Recomendação enviada', description: 'Avisamos o perfil. Ela aparece publicamente assim que ele aceitar.' });
    } catch {
      toast({ title: 'Não foi possível enviar a recomendação', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsSendingTestimonial(false);
    }
  };

  const closeMaximizedVideo = () => {
    setMaximizedVideoIndex(null);
  };

  const openMaximizedVideoAt = (index: number) => {
    if (index < 0 || index >= userVideos.length) return;
    setMaximizedVideoIndex(index);
  };

  const goToNextMaximizedVideo = () => {
    if (maximizedVideoIndex === null || userVideos.length <= 1) return;
    setMaximizedVideoIndex((prev) => {
      if (prev === null) return prev;
      return prev >= userVideos.length - 1 ? 0 : prev + 1;
    });
  };

  const goToPrevMaximizedVideo = () => {
    if (maximizedVideoIndex === null || userVideos.length <= 1) return;
    setMaximizedVideoIndex((prev) => {
      if (prev === null) return prev;
      return prev <= 0 ? userVideos.length - 1 : prev - 1;
    });
  };

  const handleMaximizedTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    maximizedTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleMaximizedTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = maximizedTouchStartRef.current;
    maximizedTouchStartRef.current = null;
    const touch = e.changedTouches?.[0];
    if (!start || !touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaY) < FULLSCREEN_VIDEO_SWIPE_THRESHOLD_PX) return;
    if (Math.abs(deltaY) <= Math.abs(deltaX) * FULLSCREEN_VIDEO_SWIPE_VERTICAL_DOMINANCE) return;
    if (deltaY < 0) {
      goToNextMaximizedVideo();
    } else {
      goToPrevMaximizedVideo();
    }
  };

  const loadVideoInteractions = async (postId: string) => {
    if (!postId) return;
    setIsLoadingVideoInteractions(true);
    try {
      const [likes, commentsList] = await Promise.all([
        interactionsService.getLikes('post', postId),
        interactionsService.getComments('post', postId),
      ]);
      const likesArray = Array.isArray(likes) ? likes : [];
      const commentsArray = Array.isArray(commentsList) ? commentsList : [];
      setVideoLikesCount(likesArray.length);
      setVideoLikedByMe(likesArray.some((l: any) => String(l?.user?.id || '') === String(me?.id || '')));
      setVideoComments(commentsArray);
    } catch {
      toast({ title: 'Falha ao carregar interações do vídeo', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsLoadingVideoInteractions(false);
    }
  };

  const toggleVideoLike = async (postId: string) => {
    if (!postId) return;
    const nextLiked = !videoLikedByMe;
    setVideoLikedByMe(nextLiked);
    setVideoLikesCount((prev) => Math.max(0, prev + (nextLiked ? 1 : -1)));
    try {
      if (nextLiked) {
        await interactionsService.like('post', postId);
      } else {
        await interactionsService.unlike('post', postId);
      }
    } catch {
      setVideoLikedByMe(!nextLiked);
      setVideoLikesCount((prev) => Math.max(0, prev + (nextLiked ? -1 : 1)));
      toast({ title: 'Falha ao curtir vídeo', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const sendVideoComment = async (postId: string) => {
    if (!postId) return;
    const content = videoCommentDraft.trim();
    if (!content) return;
    setIsSendingVideoComment(true);
    try {
      await interactionsService.comment('post', postId, content);
      setVideoCommentDraft('');
      await loadVideoInteractions(postId);
    } catch {
      toast({ title: 'Falha ao comentar', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setIsSendingVideoComment(false);
    }
  };

  const startEditingVideoComment = (comment: PhotoComment) => {
    setEditingVideoCommentId(comment.id);
    setEditVideoCommentDraft(comment.content || '');
  };

  const cancelEditingVideoComment = () => {
    setEditingVideoCommentId(null);
    setEditVideoCommentDraft('');
  };

  const saveEditedVideoComment = async (commentId: string, postId: string) => {
    const content = editVideoCommentDraft.trim();
    if (!content) return;
    try {
      await interactionsService.updateComment(commentId, content);
      setEditingVideoCommentId(null);
      setEditVideoCommentDraft('');
      await loadVideoInteractions(postId);
    } catch {
      toast({ title: 'Falha ao editar comentário', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const removeVideoComment = async (commentId: string, postId: string) => {
    try {
      await interactionsService.deleteComment(commentId);
      await loadVideoInteractions(postId);
    } catch {
      toast({ title: 'Falha ao excluir comentário', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  const maximizedVideo =
    maximizedVideoIndex !== null && maximizedVideoIndex >= 0 && maximizedVideoIndex < userVideos.length
      ? userVideos[maximizedVideoIndex]
      : null;

  if (isLoading) {
    return <div className="max-w-2xl mx-auto w-full min-w-0 overflow-x-hidden text-sm text-muted-foreground">Carregando...</div>;
  }

  if (!profile) {
    // Blocked by them OR we blocked them — show appropriate message
    if (blockStatus?.blockedByThem) {
      return (
        <div className="max-w-2xl lg:max-w-4xl mx-auto w-full min-w-0 overflow-x-hidden flex flex-col items-center justify-center gap-4 py-16 text-center px-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
            <Ban className="w-8 h-8 text-destructive" />
          </div>
          <h2 className="text-lg font-semibold">Perfil indisponível</h2>
          <p className="text-muted-foreground text-sm max-w-xs">
            Você não pode visualizar este perfil pois foi bloqueado(a) por este usuário, ou bloqueou este usuário.
          </p>
          {blockStatus?.blockedByMe && (
            <Button
              variant="outline"
              size="sm"
              disabled={isBlockLoading}
              onClick={() => void handleUnblock()}
            >
              <ShieldOff className="w-4 h-4 mr-1.5" />
              {isBlockLoading ? 'Desbloqueando...' : 'Desbloquear'}
            </Button>
          )}
        </div>
      );
    }
    if (blockStatus?.blockedByMe) {
      return (
        <div className="max-w-2xl lg:max-w-4xl mx-auto w-full min-w-0 overflow-x-hidden flex flex-col items-center justify-center gap-4 py-16 text-center px-4">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <Ban className="w-8 h-8 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-semibold">Usuário bloqueado</h2>
          <p className="text-muted-foreground text-sm max-w-xs">
            Você bloqueou este usuário. Desbloqueie para ver o perfil.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={isBlockLoading}
            onClick={() => void handleUnblock()}
          >
            <ShieldOff className="w-4 h-4 mr-1.5" />
            {isBlockLoading ? 'Desbloqueando...' : 'Desbloquear'}
          </Button>
        </div>
      );
    }
    return <div className="max-w-2xl mx-auto w-full min-w-0 overflow-x-hidden text-sm text-muted-foreground">Perfil não encontrado.</div>;
  }

  const publicPhotosCount = Number(profile?.publicPhotosCount ?? publicPhotos.length ?? 0);
  const privatePhotosCount = Number(
    profile?.privatePhotosCount ?? (access?.status === 'approved' ? privatePhotos.length : 0)
  );
  const testimonialsCount = Number(
    profile?.testimonialsCount ??
      testimonials.filter((t) => String(t.status) === 'approved').length ??
      0
  );
  const videosCount = Number(profile?.videosCount ?? userVideos.length ?? 0);
  const profileVisitsCount = Number(profile?.profileVisitsCount ?? 0);
  // Seguidores = quem curtiu este perfil; seguindo = quem este perfil curtiu.
  const followersCount = Number(profile?.followersCount ?? 0);
  const followingCount = Number(profile?.followingCount ?? 0);

  // Enquanto confere o teste, não pisca o cadeado para quem vai ver o perfil.
  if (!isSelf && !premiumAccess && !amostra) {
    return <div className="max-w-2xl mx-auto w-full min-w-0 overflow-x-hidden py-16 text-center text-sm text-muted-foreground">Carregando…</div>;
  }

  if (!isSelf && !perfilAberto) {
    const nome = String(profile?.name || '').trim();
    const local = [profile?.city, profile?.state].filter(Boolean).join('/');
    const precoLabel = precoMensal !== null ? precoMensal.toFixed(2).replace('.', ',') : null;
    const beneficios = [
      { icon: UserRound, texto: 'Ver o perfil completo de quem te interessa' },
      { icon: ImageIcon, texto: 'Abrir as fotos e vídeos publicados' },
      { icon: MessageCircle, texto: 'Conversar no chat sem limite' },
      { icon: Heart, texto: 'Usar o Match e descobrir quem te curtiu' },
    ];

    return (
      <div className="mx-auto w-full min-w-0 max-w-2xl overflow-x-hidden">
        {/* Quem está do outro lado — é o motivo de assinar, então aparece
            primeiro, com a foto embaçada (a curiosidade é o gancho). */}
        <div className="glass overflow-hidden rounded-2xl">
          <div className="relative flex flex-col items-center gap-3 px-5 pb-6 pt-8 text-center">
            <div className="relative">
              <div className="pointer-events-none select-none blur-md">
                <UserAvatar user={profile} className="h-24 w-24" indicatorClassName="hidden" />
              </div>
              <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-background bg-gradient-primary shadow-glow">
                <Lock className="h-4 w-4 text-white" />
              </span>
            </div>

            <div>
              <p className="text-xl font-bold">{nome || 'Este perfil'}</p>
              {local || profile?.gender ? (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {[profile?.gender, local].filter(Boolean).join(' · ')}
                </p>
              ) : null}
            </div>

            {/* Prova de que o perfil é ativo — números reais, não promessa. */}
            {(followersCount > 0 || profileVisitsCount > 0) && (
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                {profileVisitsCount > 0 ? (
                  <span><strong className="text-foreground">{formatStatCount(profileVisitsCount)}</strong> visualizações</span>
                ) : null}
                {followersCount > 0 ? (
                  <span><strong className="text-foreground">{formatStatCount(followersCount)}</strong> seguidores</span>
                ) : null}
              </div>
            )}
          </div>

          {naoPrecisaPagar(me) ? (
            <div className="space-y-3 border-t px-5 py-5">
              <h1 className="text-lg font-bold">Veja {nome ? `o perfil de ${nome}` : 'este perfil'} de graça</h1>
              <VerificacaoPerfil />
            </div>
          ) : (
          <div className="border-t px-5 py-5">
            <h1 className="text-lg font-bold">
              Assine para ver {nome ? `o perfil de ${nome}` : 'este perfil'}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {amostra?.perfilGratisUsado
                ? `Você já viu o perfil de ${amostra.perfilGratisUsado} de graça. Com o Premium você vê ${nome ? `o de ${nome}` : 'este'} e o de todo mundo, e conversa sem limite.`
                : amostra?.nuncaAssinou
                  ? `Você acabou de chegar. Com o Premium você vê o perfil completo${nome ? ` de ${nome}` : ''}, as fotos e conversa sem limite.`
                  : 'Seu acesso está inativo. Com o Premium você volta a navegar pela comunidade inteira.'}
            </p>

            {amostra?.telaNova ? (
              <TemNestePerfil profile={profile} />
            ) : (
            <ul className="mt-4 space-y-2.5">
              {beneficios.map((b) => (
                <li key={b.texto} className="flex items-center gap-2.5 text-sm">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <b.icon className="h-4 w-4 text-primary" />
                  </span>
                  <span>{b.texto}</span>
                </li>
              ))}
            </ul>
            )}

            {amostra?.pagarDireto && planoMensal ? (
              <div className="mt-5">
                <p className="mb-3 text-center text-sm text-muted-foreground">
                  Premium por <span className="font-bold text-foreground">R$ {planoMensal.preco.toFixed(2).replace('.', ',')}</span> por mês
                </p>
                <EscolhaDoPagamento
                  escolhido={null}
                  gerando={false}
                  semBoleto
                  onEscolher={(metodo) => {
                    registrarFunil('bloqueio_ver_planos', 'pagar_direto');
                    navigate(`/subscriptions?plano=${encodeURIComponent(planoMensal.id)}&metodo=${metodo === 'CREDIT_CARD' ? 'cartao' : 'pix'}&pagar=1`);
                  }}
                />
                <button type="button" onClick={() => { registrarFunil('bloqueio_ver_planos', `perfil_${amostra?.telaNova ? 'A' : 'B'}`); navigate('/subscriptions'); }}
                  className="mt-2 min-h-11 w-full text-sm text-muted-foreground hover:underline">
                  Ver outros planos
                </button>
              </div>
            ) : (
            <Button
              className="mt-5 h-12 w-full gap-2 bg-gradient-primary text-base font-semibold shadow-glow hover:opacity-90"
              onClick={() => { registrarFunil('bloqueio_ver_planos', `perfil_${amostra?.telaNova ? 'A' : 'B'}`); navigate('/subscriptions'); }}
            >
              {precoLabel ? `Assinar por R$ ${precoLabel}/mês` : 'Ver planos'}
            </Button>
            )}

            <button
              type="button"
              onClick={() => setPaywallOpen(true)}
              className="mt-3 w-full py-2.5 text-sm font-medium text-brand-pink hover:underline"
            >
              Ou ganhe dias grátis indicando amigos
            </button>

            <p className="mt-3 text-center text-xs text-muted-foreground">
              Cancele quando quiser, sem fidelidade.
            </p>
          </div>
          )}
        </div>

        <ReferralPaywallModal open={paywallOpen} contexto={paywallMotivo} onClose={() => { setPaywallOpen(false); setPaywallMotivo(undefined); }} />
      </div>
    );
  }

  return (
    <div className="max-w-2xl lg:max-w-4xl mx-auto w-full min-w-0 overflow-x-hidden">
      <div className="glass rounded-2xl p-6 mb-6">
        {/* Teste A/B: o primeiro perfil sai de graça para o homem novo. */}
        {!isSelf && !premiumAccess && amostra?.liberado && (
          <div className="-mx-6 -mt-6 mb-6 flex flex-col gap-2 rounded-t-2xl bg-gradient-primary px-5 py-3 text-white sm:flex-row sm:items-center sm:justify-between" data-testid="perfil-gratis">
            <p className="text-sm font-medium">Este perfil é por nossa conta: veja tudo. Para conversar e ver os outros, assine.</p>
            <Button size="sm" variant="secondary" className="shrink-0" onClick={() => { registrarFunil('bloqueio_ver_planos', 'perfil_gratis'); navigate('/subscriptions'); }}>
              Assinar
            </Button>
          </div>
        )}
        {/* Capa: duas fotos públicas lado a lado, com o avatar sobreposto. */}
        <div className="-mx-6 -mt-6">
          <CapaDoPerfil
            fotos={Array.isArray((profile as any)?.capa) ? (profile as any).capa : []}
            borrada={!!(profile as any)?.capaBorrada}
            ehDono={isSelf}
            onEditar={() => navigate('/profile?editarCapa=1')}
          />
        </div>
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 min-w-0">
          <div className="relative -mt-16 sm:-mt-20 shrink-0">
            <UserAvatar 
              user={profile} 
              className="w-32 h-32 sm:w-40 sm:h-40 border-4 border-white shadow-xl" 
              indicatorClassName="h-6 w-6 ring-4 ring-white bottom-2 right-2"
            />
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="mb-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="max-w-full break-words text-2xl font-bold leading-tight sm:text-3xl">{profile?.name}</h1>
              {profile?.isVerified && <SeloVerificado genero={(profile as any)?.gender} />}
              {profile?.isPremium && <Badge className="bg-gold/15 text-gold-text border border-gold/30">Premium</Badge>}
              {(profile as any)?.boosted && (
                <Badge className="gap-1 border border-amber-400/40 bg-amber-400/15 text-amber-500">
                  <Zap className="w-3 h-3" /> Em destaque
                </Badge>
              )}
              {(profile as any)?.disponivelHoje && (
                <Badge className="gap-1 border border-orange-500/40 bg-orange-500/15 text-orange-500">🔥 Disponível hoje</Badge>
              )}
              {(profile as any)?.casaDestaque && (
                <Badge className="gap-1 border border-amber-400/50 bg-card text-amber-500" data-testid="destaque-da-casa">
                  👑 {({ casal: 'Casal', mulher: 'Mulher', homem: 'Homem' } as Record<string, string>)[(profile as any).casaDestaque.categoria] ?? 'Destaque'} da Semana n'A Casa
                </Badge>
              )}
              {(profile as any)?.topMonth && (
                <Badge className="gap-1 border border-amber-400/40 bg-amber-400/15 text-amber-500">
                  {['🥇', '🥈', '🥉'][(((profile as any).topMonth.position as number) || 1) - 1] || '🏆'} Top do Mês
                </Badge>
              )}
              {isNewProfile && (
                <Badge variant="secondary" className="bg-blue-500/20 text-blue-400 border-blue-500/30">
                  Perfil Novo
                </Badge>
              )}
              {profile?.officialAmbassador && (
                <Badge className="gap-1 border border-amber-400/50 bg-card font-semibold text-amber-600 dark:text-amber-400">
                  👑 Embaixador Oficial
                </Badge>
              )}
              {profile?.ambassadorBadges?.includes('ambassador_elite') && (
                <Badge className="bg-purple-500/15 text-purple-500 border border-purple-500/30 gap-1">
                  🏅 Embaixador(a) Elite
                </Badge>
              )}
              {!profile?.ambassadorBadges?.includes('ambassador_elite') && profile?.ambassadorBadges?.includes('ambassador_gold') && (
                <Badge className="bg-yellow-500/15 text-yellow-600 border border-yellow-500/30 gap-1">
                  🥇 Embaixador(a) Gold
                </Badge>
              )}
              {!profile?.ambassadorBadges?.includes('ambassador_gold') && !profile?.ambassadorBadges?.includes('ambassador_elite') && profile?.ambassadorBadges?.includes('ambassador') && (
                <Badge className="bg-emerald-500/15 text-emerald-600 border border-emerald-500/30 gap-1">
                  🤝 Embaixador(a)
                </Badge>
              )}
            </div>

            {/* Achievement badges */}
            {(profile?.badges ?? []).filter(b =>
              !['verified','premium','ambassador','ambassador_gold','ambassador_elite','official_ambassador'].includes(b)
            ).length > 0 && (
              <div className="mb-3 flex justify-center sm:justify-start">
                <UserBadges
                  badges={(profile?.badges ?? []).filter(b =>
                    !['verified','premium','ambassador','ambassador_gold','ambassador_elite','official_ambassador'].includes(b)
                  )}
                  size="md"
                />
              </div>
            )}

            <div className="flex flex-col gap-1 text-muted-foreground mb-4">
              <div className="flex items-center justify-center sm:justify-start gap-1">
                <MapPin className="w-4 h-4" />
                <span>{cityLine}<BandeiraPortugal state={profile?.state} /></span>
              </div>
              {distanceLabel ? (
                <div className="flex items-center justify-center sm:justify-start gap-1 text-xs font-medium text-brand-pink">
                  <span>{distanceLabel}</span>
                </div>
              ) : null}
              <div className="flex items-center justify-center sm:justify-start gap-3 text-sm">
                <span>{profile?.gender || '—'}</span>
                {ageLabel ? (
                  <>
                    <span className="w-1 h-1 rounded-full bg-muted-foreground/30" />
                    <span>{ageLabel}</span>
                  </>
                ) : null}
              {profile?.sexualOrientation ? (
                <>
                  <span className="w-1 h-1 rounded-full bg-muted-foreground/30" />
                  <span>{profile.sexualOrientation}</span>
                </>
              ) : null}
            </div>
              {sexualOptionsLabel ? (
                <div className="text-xs">
                  <span className="font-medium">Opções sexuais:</span> {sexualOptionsLabel}
                </div>
              ) : null}
              {/* Quando esta pessoa apareceu por último: quem escreve para um
                  perfil sumido há meses não recebe resposta e culpa o site. */}
              <div className="flex justify-center sm:justify-start">
                <SeloAtividade lastSeenAt={(profile as any)?.lastSeenAt} isOnline={profile?.isOnline} />
              </div>
              {(profile as any)?.availabilityStatus && (profile as any).availabilityStatus !== 'not_looking' && (() => {
                const s = (profile as any).availabilityStatus as string;
                const map: Record<string, { label: string; cls: string; emoji: string }> = {
                  now:         { label: 'Disponível hoje', cls: 'text-emerald-500', emoji: '⚡' },
                  week:        { label: 'Esta semana',      cls: 'text-orange-500',  emoji: '⚡' },
                  month:       { label: 'Este mês',         cls: 'text-violet-500',  emoji: '📅' },
                  online_only: { label: 'Só online',        cls: 'text-sky-500',     emoji: '💬' },
                };
                const m = map[s];
                if (!m) return null;
                return (
                  <div className={`text-xs font-semibold flex items-center justify-center sm:justify-start gap-1 ${m.cls}`}>
                    <span>{m.emoji}</span>
                    {m.label}
                  </div>
                );
              })()}
            </div>

            {(profile as any)?.bioLink ? (
              <a
                href={String((profile as any).bioLink)}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="mb-4 inline-flex max-w-full items-start gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-semibold text-brand-pink transition-colors hover:bg-primary/10"
              >
                <Link2 className="mt-0.5 h-4 w-4 shrink-0" />
                {/* Link longo (instagram.com/...?igsh=...) quebra para a linha de
                    baixo: sem isso alargava a página e cortava o perfil no celular. */}
                <span className="min-w-0 break-all text-left">{String((profile as any).bioLink).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span>
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
              </a>
            ) : null}

            {profile?.bio ? (
              <div className="mb-4 rounded-xl border border-primary/25 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3.5">
                <p className="mb-1 text-[12px] font-bold uppercase tracking-[0.06em] text-brand-pink">
                  {isSelf ? 'Sua descrição do perfil' : 'Leia nossa descrição antes de chamar no chat'}
                </p>
                <p className="text-[15px] leading-relaxed text-brand-pink [overflow-wrap:anywhere]"><TextoComLinks texto={profile.bio} /></p>
              </div>
            ) : null}

            {/* Visualizações, seguindo, seguidores e recomendações — os mesmos
                quatro números do próprio perfil, para dar a quem visita a
                mesma leitura de reputação. */}
            <div className="mb-4 grid grid-cols-4 gap-1 rounded-xl border bg-background/70 px-2 py-3 text-center">
              <div>
                <p className="text-base font-bold leading-none sm:text-lg">{formatStatCount(profileVisitsCount)}</p>
                <p className="mt-1 text-xs text-muted-foreground">visualizações</p>
              </div>
              <button type="button" onClick={() => setListaDeFollow('following')} className="transition-opacity hover:opacity-80">
                <p className="text-base font-bold leading-none sm:text-lg">{formatStatCount(followingCount)}</p>
                <p className="mt-1 text-xs text-muted-foreground hover:underline">seguindo</p>
              </button>
              <button type="button" onClick={() => setListaDeFollow('followers')} className="transition-opacity hover:opacity-80">
                <p className="text-base font-bold leading-none sm:text-lg">{formatStatCount(followersCount)}</p>
                <p className="mt-1 text-xs text-muted-foreground hover:underline">seguidores</p>
              </button>
              <button type="button" onClick={() => setActiveTab('testimonials')} className="transition-opacity hover:opacity-80">
                <p className="text-base font-bold leading-none sm:text-lg">{formatStatCount(testimonialsCount)}</p>
                <p className="mt-1 text-xs text-muted-foreground hover:underline">recomendações</p>
              </button>
            </div>
            
            <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
              <Button
                className="bg-gradient-primary hover:opacity-90"
                onClick={() => void startChat()}
                disabled={isStartingChat || String(profile?.allowMessages || 'everyone') === 'nobody'}
              >
                {String(profile?.allowMessages || 'everyone') === 'nobody' ? 'Mensagens desativadas' : isStartingChat ? 'Abrindo...' : 'Mandar mensagem'}
              </Button>

              {/* Atalho para o mural: abre a aba já com o campo de escrever. */}
              {!isSelf && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setActiveTab('mural');
                    window.setTimeout(() => document.getElementById('abas-do-perfil')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
                  }}
                >
                  <MessageSquareQuote className="h-4 w-4" />
                  Postar no mural
                </Button>
              )}

              {/* Like profile button */}
              <Button
                variant={profileLiked ? 'default' : 'outline'}
                size="sm"
                disabled={isLikingProfile}
                onClick={() => void (profileLiked ? handleDeixarDeSeguir() : handleLikeProfile())}
                title={profileLiked ? 'Toque para deixar de seguir' : undefined}
                className={cn(
                  'gap-1.5 transition-all',
                  profileLiked && confirmandoDeixarDeSeguir
                    ? 'bg-red-600 text-white border-red-600 hover:bg-red-600 hover:text-white'
                    : profileLiked
                    ? 'bg-pink-500/20 text-pink-500 border-pink-400/40 hover:bg-pink-500/20 hover:text-pink-500'
                    : 'border-pink-400/40 text-pink-500 hover:bg-pink-500/10 hover:border-pink-400/60'
                )}
              >
                <Heart className={cn('w-3.5 h-3.5', profileLiked && 'fill-current')} />
                {profileLiked && confirmandoDeixarDeSeguir
                  ? 'Toque de novo para deixar de seguir'
                  : profileLiked && profileIsFriend
                  ? 'Amigos ✓'
                  : profileLiked
                  ? 'Curtido ✓'
                  : isLikingProfile
                  ? 'Curtindo...'
                  : 'Curtir perfil'}
              </Button>

              {/* Presentear tokens */}
              {!isSelf && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 border-amber-400/40 text-amber-500 hover:bg-amber-400/10 hover:border-amber-400/60 hover:text-amber-500"
                  onClick={() => setShowGiftModal(true)}
                >
                  <Gift className="w-3.5 h-3.5" />
                  Presentear
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive gap-1"
                onClick={() => setShowReportDialog(true)}
              >
                <Flag className="w-3.5 h-3.5" />
                Denunciar
              </Button>
              {blockStatus?.blockedByMe ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 text-muted-foreground"
                  disabled={isBlockLoading}
                  onClick={() => void handleUnblock()}
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  {isBlockLoading ? 'Desbloqueando...' : 'Desbloquear'}
                </Button>
              ) : (
                <>
                  {showBlockConfirm ? (
                    <div className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-xs">
                      <span className="text-destructive font-medium">Bloquear usuário?</span>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-6 px-2 text-xs"
                        disabled={isBlockLoading}
                        onClick={() => void handleBlock()}
                      >
                        {isBlockLoading ? '...' : 'Sim'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        onClick={() => setShowBlockConfirm(false)}
                      >
                        Não
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-destructive/70 border-destructive/20 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40"
                      onClick={() => setShowBlockConfirm(true)}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Bloquear
                    </Button>
                  )}
                </>
              )}
              {moderando && profile?.id && (
                banidoAqui ? (
                  <Button variant="outline" size="sm" className="gap-1" disabled={banindo}
                    onClick={async () => {
                      setBanindo(true);
                      try { await adminService.unbanUser(String(profile.id)); setBanidoAqui(false); toast({ title: `${profile.name} foi desbanido(a)` }); }
                      catch { toast({ title: 'Não foi possível desbanir', variant: 'destructive' }); }
                      finally { setBanindo(false); }
                    }}>
                    <ShieldOff className="w-3.5 h-3.5" /> {banindo ? '...' : 'Desbanir'}
                  </Button>
                ) : confirmarBan ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs">
                    <span className="font-medium text-destructive">Banir {profile.name}? A conta perde o acesso.</span>
                    <Button size="sm" variant="destructive" className="h-6 px-2 text-xs" disabled={banindo}
                      onClick={async () => {
                        setBanindo(true);
                        try { await adminService.banUser(String(profile.id)); setBanidoAqui(true); setConfirmarBan(false); toast({ title: `${profile.name} foi banido(a)` }); }
                        catch { toast({ title: 'Não foi possível banir', variant: 'destructive' }); }
                        finally { setBanindo(false); }
                      }}>
                      {banindo ? '...' : 'Banir'}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setConfirmarBan(false)}>Não</Button>
                  </div>
                ) : (
                  <Button variant="destructive" size="sm" className="gap-1" onClick={() => setConfirmarBan(true)} title="Só admin vê">
                    <Ban className="w-3.5 h-3.5" /> Banir (admin)
                  </Button>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      <ReportDialog
        isOpen={showReportDialog}
        onClose={() => setShowReportDialog(false)}
        targetType="user"
        targetId={String(userId)}
        targetName={String(profile?.name || '')}
      />

      <GiftTokensModal
        open={showGiftModal}
        onClose={() => setShowGiftModal(false)}
        recipientId={String(userId)}
        recipientName={String(profile?.name || '')}
      />

      <Tabs id="abas-do-perfil" value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
        <TabsList className="w-full mb-4 flex flex-wrap gap-1 h-auto p-1">
          <TabsTrigger value="posts" className="flex-1 gap-1.5 text-xs sm:text-sm">
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Postagens</span>
          </TabsTrigger>
          <TabsTrigger value="public" className="flex-1 gap-1.5 text-xs sm:text-sm">
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Fotos ({publicPhotosCount})</span>
          </TabsTrigger>
          {(isSelf || privatePhotosCount > 0) && (
            <TabsTrigger value="private" className="flex-1 gap-1.5 text-xs sm:text-sm">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Privadas {privatePhotosCount > 0 ? `(${privatePhotosCount})` : ''}</span>
            </TabsTrigger>
          )}
          {(isSelf || videosCount > 0) && (
            <TabsTrigger value="videos" className="flex-1 gap-1.5 text-xs sm:text-sm">
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Vídeos {videosCount > 0 ? `(${activeTab === 'videos' ? userVideos.length : videosCount})` : ''}</span>
            </TabsTrigger>
          )}
          {/* Antes a aba só existia com testimonialsCount > 0, o que tornava
              impossível ser o PRIMEIRO a recomendar alguém: todo perfil começa
              com zero, então nunca havia onde escrever. Agora sempre aparece. */}
          <TabsTrigger value="mural" className="flex-1 gap-1.5 text-xs sm:text-sm">
            <MessageSquareQuote className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Mural</span>
          </TabsTrigger>
          <TabsTrigger value="testimonials" className="flex-1 gap-1.5 text-xs sm:text-sm">
            <Star className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Recomendações {testimonialsCount > 0 ? `(${testimonialsCount})` : ''}</span>
          </TabsTrigger>
          <TabsTrigger value="experiences" className="flex-1 gap-1.5 text-xs sm:text-sm">
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Experiências {userExperiences.length > 0 ? `(${userExperiences.length})` : ''}</span>
          </TabsTrigger>
          {(() => {
            const intentions: string[] = Array.isArray((profile as any)?.intentions) ? (profile as any).intentions : [];
            return intentions.length > 0 || isSelf ? (
              <TabsTrigger value="objetivos" className="flex-1 gap-1.5 text-xs sm:text-sm">
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Objetivos</span>
              </TabsTrigger>
            ) : null;
          })()}
          {(() => {
            const fetiches: string[] = Array.isArray((profile as any)?.fetiches) ? (profile as any).fetiches : [];
            return fetiches.length > 0 || isSelf ? (
              <TabsTrigger value="fetiches" className="flex-1 gap-1.5 text-xs sm:text-sm">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Fetiches</span>
              </TabsTrigger>
            ) : null;
          })()}
        </TabsList>

        <TabsContent value="public">
          <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
            {publicPhotos.map((photo, index) => (
              <div key={photo.id} className="relative">
                <PhotoItem photos={publicPhotos} initialIndex={index} currentUserId={me?.id} />
                {moderando && (
                  <BotaoRemoverAdmin onRemover={async () => {
                    await profileService.deleteMedia(String(photo.id));
                    setPublicPhotos((atual) => atual.filter((p) => p.id !== photo.id));
                  }} />
                )}
              </div>
            ))}
            {publicPhotos.length === 0 && <div className="col-span-3 text-sm text-muted-foreground">Sem fotos públicas.</div>}
          </div>
        </TabsContent>

        <TabsContent value="posts">
          {isLoadingPosts ? (
            <div className="py-4 text-sm text-muted-foreground">Carregando postagens...</div>
          ) : userPosts.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <ImageIcon className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {isSelf ? 'Você ainda não publicou nada.' : 'Nenhuma postagem ainda.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {userPosts.map((post) => (
                <ProfilePostCard
                  key={post.id}
                  post={post}
                  viewerId={me?.id}
                  dataLabel={format(new Date(post.createdAt), "d 'de' MMM", { locale: ptBR })}
                  podeInteragir
                  podeRemover={moderando}
                  onRemovido={(id) => setUserPosts((atual) => atual.filter((p) => p.id !== id))}
                  onPrecisaAssinar={() => setPaywallOpen(true)}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="private">
          {access?.status === 'approved' ? (
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
              {isLoadingPrivate && <div className="col-span-3 text-sm text-muted-foreground">Carregando...</div>}
              {!isLoadingPrivate &&
                privatePhotos.map((photo, index) => (
                  <div key={photo.id} className="relative">
                    <PhotoItem photos={privatePhotos} initialIndex={index} currentUserId={me?.id} />
                    {moderando && (
                      <BotaoRemoverAdmin onRemover={async () => {
                        await profileService.deleteMedia(String(photo.id));
                        setPrivatePhotos((atual) => atual.filter((p) => p.id !== photo.id));
                      }} />
                    )}
                  </div>
                ))}
              {!isLoadingPrivate && privatePhotos.length === 0 && <div className="col-span-3 text-sm text-muted-foreground">Sem fotos privadas.</div>}
            </div>
          ) : (
            <div className="glass rounded-xl p-8 text-center">
              <Lock className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="font-semibold mb-2">Fotos Privadas</h3>
              <p className="text-muted-foreground text-sm mb-4">
                {access?.status === 'pending'
                  ? 'Sua solicitação já foi enviada. Aguarde a aprovação.'
                  : 'Para ver as fotos privadas, solicite permissão ao usuário.'}
              </p>
              <Button className="bg-gradient-primary hover:opacity-90 gap-2" disabled={isRequesting || access?.status === 'pending'} onClick={() => void requestAccess()}>
                <Plus className="w-4 h-4" />
                {access?.status === 'pending' ? 'Solicitação enviada' : 'Solicitar acesso'}
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="videos">
          {isLoadingVideos ? (
            <div className="text-sm text-muted-foreground py-4">Carregando vídeos...</div>
          ) : userVideos.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <Video className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground text-sm">Nenhum vídeo publicado ainda.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {userVideos.map((video, index) => (
                <div
                  key={video.id}
                  className="relative aspect-[9/16] rounded-xl overflow-hidden bg-black cursor-pointer group"
                  onClick={() => setPlayingVideoId(playingVideoId === video.id ? null : video.id)}
                >
                  {moderando && (
                    <BotaoRemoverAdmin onRemover={async () => {
                      // O vídeo é uma publicação: sai a publicação inteira.
                      await feedService.deletePost(video.postId);
                      setUserVideos((atual) => atual.filter((v) => v.postId !== video.postId));
                    }} />
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="absolute right-2 top-2 z-20 h-8 w-8 rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/80"
                    aria-label="Maximizar vídeo"
                    onClick={(e) => {
                      e.stopPropagation();
                      openMaximizedVideoAt(index);
                    }}
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                  <video
                    src={video.url}
                    className="h-full w-full bg-black object-contain sm:object-cover"
                    playsInline
                    muted
                    loop
                    preload="metadata"
                    ref={(el) => {
                      if (!el) return;
                      if (playingVideoId === video.id) {
                        void el.play().catch(() => {});
                      } else {
                        el.pause();
                        el.currentTime = 0;
                      }
                    }}
                  />
                  {/* Overlay gradient */}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  {/* Play icon when paused */}
                  {playingVideoId !== video.id && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm group-hover:bg-black/70 transition">
                        <Play className="h-6 w-6 translate-x-0.5 text-white" />
                      </div>
                    </div>
                  )}
                  {/* Caption */}
                  {video.content ? (
                    <p className="absolute bottom-2 left-2 right-2 line-clamp-2 text-xs text-white/90 leading-4">
                      {video.content}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="mural">
          <MuralDoPerfil
            donoId={String(userId || '')}
            donoNome={profile?.name}
            podeEscrever={!isSelf}
            onPrecisaAssinar={() => { setPaywallMotivo('chat'); setPaywallOpen(true); }}
          />
        </TabsContent>

        <TabsContent value="testimonials">
          {/* Composer */}
          {!isSelf && (
            <div className="glass rounded-xl p-4 mb-4">
              <div className="flex gap-3">
                <Avatar className="w-9 h-9 shrink-0">
                  <AvatarImage src={me?.avatar ? resolveServerUrl(me.avatar) : undefined} />
                  <AvatarFallback>{String(me?.name || 'U')[0]}</AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-semibold">Recomendar {profile?.name || 'este perfil'}</p>
                  <Textarea
                    value={testimonialDraft}
                    onChange={(e) => setTestimonialDraft(e.target.value)}
                    placeholder="Conte como foi conhecer esse perfil: é de confiança? Como foi a experiência? (pode pôr fotos)"
                    rows={3}
                    className="resize-none"
                  />
                  {/* Photo previews */}
                  {testimonialPhotoPreview.length > 0 && (
                    <div className="flex gap-2 flex-wrap">
                      {testimonialPhotoPreview.map((src, i) => (
                        <div key={i} className="relative w-20 h-20">
                          <img src={src} className="w-20 h-20 rounded-lg object-cover" />
                          <button
                            type="button"
                            className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white text-xs"
                            onClick={() => {
                              setTestimonialPhotos((p) => p.filter((_, idx) => idx !== i));
                              setTestimonialPhotoPreview((p) => p.filter((_, idx) => idx !== i));
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <label className="cursor-pointer flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
                      <ImageIcon className="w-4 h-4" />
                      <span>Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []).slice(0, 5 - testimonialPhotos.length);
                          setTestimonialPhotos((p) => [...p, ...files].slice(0, 5));
                          files.forEach((f) => {
                            const reader = new FileReader();
                            reader.onload = (ev) => setTestimonialPhotoPreview((p) => [...p, ev.target?.result as string]);
                            reader.readAsDataURL(f);
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <Button size="sm" className="bg-gradient-primary hover:opacity-90" disabled={isSendingTestimonial || testimonialDraft.trim().length < 10} onClick={() => void sendTestimonial()}>
                      {isSendingTestimonial ? 'Enviando...' : 'Enviar'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* List */}
          <div id="testimonials" className="space-y-3">
            {isLoadingTestimonials && <div className="text-sm text-muted-foreground">Carregando...</div>}
            {!isLoadingTestimonials && testimonials.filter((t) => String(t.status) === 'approved').length === 0 && (
              <div className="glass rounded-xl p-6 text-center">
                <Star className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                {isSelf ? (
                  <p className="text-sm text-muted-foreground">
                    Você ainda não tem recomendações. Quem já te conheceu pode escrever uma
                    pelo seu perfil — você aprova antes de aparecer.
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-foreground">
                      Seja o primeiro a recomendar {profile?.name || 'este perfil'}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Conte como foi a sua experiência. A recomendação só aparece
                      depois que a pessoa aceitar.
                    </p>
                  </>
                )}
              </div>
            )}
            {!isLoadingTestimonials &&
              testimonials
                .filter((t) => String(t.status) === 'approved')
                .map((t) => {
                  const photos = t.media?.filter((m) => m.mimeType.startsWith('image/')) ?? [];
                  const photoIdx = testimonialPhotoIndex[t.id] ?? 0;
                  return (
                    <div key={t.id} className="rounded-2xl border bg-card p-4">
                      {/* Header */}
                      <div className="flex items-start gap-3">
                        <Avatar className="w-10 h-10 shrink-0">
                          <AvatarImage src={t.author.avatar ? resolveServerUrl(t.author.avatar) : undefined} />
                          <AvatarFallback>{String(t.author.name || 'U')[0]}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <NomePerfil id={t.author.id} nome={t.author.name} className="font-semibold text-sm" />
                            {formatProfileIdentityLine(t.author) ? (
                              <span className="text-xs text-muted-foreground">{formatProfileIdentityLine(t.author)}<BandeiraPortugal state={t.author?.state} /></span>
                            ) : null}
                            <span className="text-xs text-muted-foreground ml-auto whitespace-nowrap">
                              {format(new Date(t.createdAt), "d 'de' MMM", { locale: ptBR })}
                            </span>
                          </div>
                          {/* Text */}
                          {t.encontroReal && <span className="mt-1 inline-flex rounded-full bg-pink-500/15 px-2 py-0.5 text-xs font-semibold text-pink-500">🥂 Encontro real</span>}
                          <p className="mt-1.5 text-sm leading-6 whitespace-pre-wrap">{t.content}</p>
                        </div>
                      </div>
                      {/* Photos carousel */}
                      {photos.length > 0 && (
                        <div className="relative mt-3 overflow-hidden rounded-xl">
                          <img
                            src={resolveServerUrl(photos[photoIdx].url)}
                            className="w-full max-h-72 object-cover rounded-xl"
                          />
                          {photos.length > 1 && (
                            <>
                              <span className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
                                {photoIdx + 1}/{photos.length}
                              </span>
                              <button
                                type="button"
                                className="absolute left-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white"
                                onClick={() => setTestimonialPhotoIndex((p) => ({ ...p, [t.id]: (photoIdx - 1 + photos.length) % photos.length }))}
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white"
                                onClick={() => setTestimonialPhotoIndex((p) => ({ ...p, [t.id]: (photoIdx + 1) % photos.length }))}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
          </div>
        </TabsContent>

        <TabsContent value="experiences">
          {isLoadingExperiences ? (
            <p className="text-sm text-muted-foreground">Carregando experiências...</p>
          ) : userExperiences.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
              <BookOpen className="w-10 h-10 opacity-40" />
              <p className="text-sm">Nenhuma experiência compartilhada ainda.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {userExperiences.map((exp) => (
                <div key={exp.id} className="rounded-xl border bg-card p-4 space-y-2">
                  <h3 className="font-bold text-base">{exp.title}</h3>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-6">{exp.description}</p>
                  <div className="flex items-center gap-4 pt-1 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1"><Heart className="w-4 h-4" /> {exp.likesCount}</span>
                    <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> {exp.commentsCount}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="objetivos">
          {(() => {
            const intentions: string[] = Array.isArray((profile as any)?.intentions) ? (profile as any).intentions : [];
            if (intentions.length === 0) return (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
                <Target className="w-10 h-10 opacity-40" />
                <p className="text-sm">Nenhum objetivo definido ainda.</p>
                {isSelf && <a href="/settings" className="text-xs text-brand-pink underline">Definir em Configurações</a>}
              </div>
            );
            return (
              <div className="glass rounded-xl p-5">
                <div className="flex flex-wrap gap-2">
                  {intentions.map((val) => {
                    const opt = INTENTION_OPTIONS.find((o) => o.value === val);
                    return (
                      <span key={val} className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-sm font-medium text-brand-pink">
                        {opt ? `${opt.emoji} ${opt.label}` : val}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </TabsContent>

        <TabsContent value="fetiches">
          {(() => {
            const fetiches: string[] = Array.isArray((profile as any)?.fetiches) ? (profile as any).fetiches : [];
            if (fetiches.length === 0) return (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
                <Flame className="w-10 h-10 opacity-40" />
                <p className="text-sm">Nenhum fetiche definido ainda.</p>
                {isSelf && <a href="/settings" className="text-xs text-brand-pink underline">Definir em Configurações</a>}
              </div>
            );
            return (
              <div className="glass rounded-xl p-5">
                <div className="flex flex-wrap gap-2">
                  {fetiches.map((f) => (
                    <span key={f} className="inline-flex items-center rounded-full border border-border bg-muted/60 px-3 py-1.5 text-sm font-medium text-foreground">
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
        </TabsContent>

      </Tabs>

      <Dialog
        open={maximizedVideoIndex !== null}
        onOpenChange={(open) => {
          if (!open) closeMaximizedVideo();
        }}
      >
        <DialogContent className="h-[100dvh] w-screen max-w-none rounded-none border-0 bg-black p-0 sm:h-[96dvh] sm:max-w-[96vw] sm:rounded-xl sm:border sm:border-white/15">
          <DialogTitle className="sr-only">Vídeo em tela cheia</DialogTitle>
          <div className="relative flex h-full w-full flex-col">
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute right-3 top-3 z-[70] h-10 w-10 rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/80"
              aria-label="Fechar vídeo"
              onClick={closeMaximizedVideo}
            >
              <X className="h-4 w-4" />
            </Button>
            {userVideos.length > 1 ? (
              <>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="absolute left-3 top-1/2 z-[70] h-10 w-10 -translate-y-1/2 rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/80"
                  aria-label="Vídeo anterior"
                  onClick={goToPrevMaximizedVideo}
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="absolute right-3 top-1/2 z-[70] h-10 w-10 -translate-y-1/2 rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/80"
                  aria-label="Próximo vídeo"
                  onClick={goToNextMaximizedVideo}
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </>
            ) : null}
            {maximizedVideo ? (
              <>
                <div
                  className="relative flex min-h-0 flex-1 items-center justify-center bg-black"
                  onTouchStart={handleMaximizedTouchStart}
                  onTouchEnd={handleMaximizedTouchEnd}
                >
                  <video
                    src={maximizedVideo.url || ''}
                    className="max-h-full max-w-full bg-black object-contain"
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                  />
                  {userVideos.length > 1 && maximizedVideoIndex !== null ? (
                    <div className="absolute top-4 left-1/2 z-[65] -translate-x-1/2 rounded-full border border-white/20 bg-black/55 px-3 py-1 text-xs text-white/90">
                      {maximizedVideoIndex + 1}/{userVideos.length}
                    </div>
                  ) : null}
                </div>

                {/* Curtir / comentar — mesmo alvo (post) usado no Feed/Reels para vídeos */}
                <div className="max-h-[42dvh] shrink-0 overflow-y-auto border-t border-white/10 bg-black/90 p-3 text-white">
                  {maximizedVideo.content ? (
                    <p className="mb-2 line-clamp-3 text-sm text-white/90">{maximizedVideo.content}</p>
                  ) : null}
                  <div className="mb-3 flex items-center gap-4">
                    <button
                      type="button"
                      className={cn('flex items-center gap-2 text-sm transition-colors', videoLikedByMe ? 'text-primary' : 'text-white/85')}
                      onClick={() => void toggleVideoLike(maximizedVideo.postId)}
                    >
                      <Heart className={cn('h-4 w-4', videoLikedByMe && 'fill-current')} />
                      {videoLikesCount}
                    </button>
                    <div className="flex items-center gap-2 text-sm text-white/85">
                      <MessageCircle className="h-4 w-4" />
                      {videoComments.length}
                    </div>
                    {isLoadingVideoInteractions ? <span className="text-xs text-white/60">Atualizando...</span> : null}
                  </div>

                  <div className="mb-3 space-y-2">
                    {videoComments.length === 0 ? <p className="text-sm text-white/70">Sem comentários ainda.</p> : null}
                    {videoComments.map((c) => (
                      <div key={c.id} className="rounded-lg bg-white/5 p-2">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-white">{String(c.user?.name || 'Usuário')}</p>
                          {String(c.user?.id || '') === String(me?.id || '') ? (
                            <div className="ml-auto flex items-center gap-2">
                              <button
                                type="button"
                                className={`${COMMENT_ACTION_BUTTON_BASE} ${COMMENT_ACTION_EDIT_CLASS}`}
                                onClick={() => startEditingVideoComment(c)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                className={`${COMMENT_ACTION_BUTTON_BASE} ${COMMENT_ACTION_DELETE_CLASS}`}
                                onClick={() => void removeVideoComment(c.id, maximizedVideo.postId)}
                              >
                                Excluir
                              </button>
                            </div>
                          ) : null}
                        </div>
                        {editingVideoCommentId === c.id ? (
                          <div className="mt-2 flex items-center gap-2">
                            <Input
                              value={editVideoCommentDraft}
                              onChange={(e) => setEditVideoCommentDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEditedVideoComment(c.id, maximizedVideo.postId);
                              }}
                              className={COMMENT_INLINE_INPUT_CLASS}
                            />
                            <Button
                              type="button"
                              size="sm"
                              className={COMMENT_SAVE_BUTTON_CLASS}
                              onClick={() => void saveEditedVideoComment(c.id, maximizedVideo.postId)}
                              disabled={!editVideoCommentDraft.trim()}
                            >
                              Salvar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className={COMMENT_CANCEL_BUTTON_CLASS}
                              onClick={cancelEditingVideoComment}
                            >
                              Cancelar
                            </Button>
                          </div>
                        ) : (
                          <p className="text-sm text-white/85">{c.content}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <Input
                        value={videoCommentDraft}
                        onChange={(e) => setVideoCommentDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void sendVideoComment(maximizedVideo.postId);
                        }}
                        placeholder="Comentar vídeo..."
                        className="border-white/15 bg-white/5 text-white placeholder:text-white/50"
                      />
                      <Button
                        type="button"
                        size="icon"
                        className="bg-gradient-primary hover:opacity-90"
                        disabled={isSendingVideoComment || !videoCommentDraft.trim()}
                        onClick={() => void sendVideoComment(maximizedVideo.postId)}
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COMMENT_QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={`video-emoji-${emoji}`}
                          type="button"
                          onClick={() => setVideoCommentDraft((prev) => `${prev}${emoji}`)}
                          className={COMMENT_EMOJI_CHIP_CLASS}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <ReferralPaywallModal open={paywallOpen} contexto={paywallMotivo} onClose={() => { setPaywallOpen(false); setPaywallMotivo(undefined); }} />

      {userId ? (
        <FollowListDialog
          userId={String(userId)}
          tipo={listaDeFollow}
          onClose={() => setListaDeFollow(null)}
          viewerId={me?.id}
        />
      ) : null}
    </div>
  );
}
