import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Crown, Gift, Star, UserPlus, Users, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { invitesService } from '@/services/api';
import SubscribeModal from '@/components/SubscribeModal';
import InviteModal from '@/components/InviteModal';
import { registrarFunil } from '@/utils/funil';
import { useAuth } from '@/contexts/AuthContext';
import GratisParaMulher, { naoPrecisaPagar } from '@/components/GratisParaMulher';

interface Props {
  open: boolean;
  onClose: () => void;
  /**
   * De onde o paywall foi aberto. Com 'chat' explicamos o que continua grátis:
   * gente saía achando que "tudo é pago" sem saber que comentar e ver perfis
   * são livres, e quem acha que nada funciona não assina.
   */
  contexto?: 'chat' | 'stories' | 'videos';
}

// Steps 1→10d, 2→20d, 3→30d (each tier grants +10d, accumulates)
const INVITE_STEPS = [
  { invites: 1, totalDays: 10 },
  { invites: 2, totalDays: 20 },
  { invites: 3, totalDays: 30 },
];

export default function ReferralPaywallModal({ open, onClose, contexto }: Props) {
  const { user } = useAuth();
  const gratis = naoPrecisaPagar(user);
  const [validatedCount, setValidatedCount] = useState<number | null>(null);
  const [showSubscribeModal, setShowSubscribeModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  useEffect(() => {
    if (!open) return;
    registrarFunil('bloqueio_viu', contexto ?? null);
    if (gratis) return;
    invitesService
      .getRewardProgress()
      .then((data) => setValidatedCount(data.validatedCount))
      .catch(() => setValidatedCount(0));
  }, [open]);

  const handleGoPlans = () => {
    registrarFunil('bloqueio_ver_planos', contexto ?? null);
    onClose();
    setShowSubscribeModal(true);
  };

  const handleGoInvites = () => {
    registrarFunil('bloqueio_convidar', contexto ?? null);
    onClose();
    setShowInviteModal(true);
  };

  if (gratis) return <GratisParaMulher open={open} onClose={() => { registrarFunil('bloqueio_fechou', contexto ?? null); onClose(); }} />;

  const progress = validatedCount ?? 0;
  const target = 3;
  const pct = Math.min(100, Math.round((progress / target) * 100));
  const remaining = Math.max(0, target - progress);

  // Which step the user is currently on (0-based index)
  const currentStepIdx = INVITE_STEPS.findIndex((s) => progress < s.invites);
  const nextStep = currentStepIdx >= 0 ? INVITE_STEPS[currentStepIdx] : null;
  // Cada indicação validada já vale +10 dias: o que falta é até o PRÓXIMO prêmio,
  // não até a meta de 3 (dizia "faltam 3 para +10 dias", e 1 já bastava).
  const faltaProProximo = nextStep ? Math.max(1, nextStep.invites - progress) : 0;

  // Benefícios na ordem do que mais atrai; o motivo de ter aberto vem primeiro.
  const beneficios = [
    ...(contexto === 'videos' ? ['Vídeos ilimitados de casais e mulheres perto de você'] : []),
    ...(contexto === 'stories' ? ['Ver os stories de todo mundo, sem limite'] : []),
    'Conversar com quem quiser (mensagens ilimitadas)',
    ...(contexto === 'stories' ? [] : ['Ver os stories de todo mundo']),
    'Ver quem visitou seu perfil',
    'Radar "Estou Aqui" para achar quem está perto',
    'Fotos e vídeos exclusivos',
    'Criar e participar de eventos',
  ];

  return (
    <>
      <SubscribeModal open={showSubscribeModal} onClose={() => setShowSubscribeModal(false)} />
      <InviteModal open={showInviteModal} onClose={() => setShowInviteModal(false)} />
      <Dialog open={open} onOpenChange={(v) => { if (!v) { registrarFunil('bloqueio_fechou', contexto ?? null); onClose(); } }}>
        {/* Altura limitada à tela, rolando por dentro: no celular a janela era mais
            alta que a tela e o topo ficava cortado (tela de Eventos, 13/11/2026). */}
        <DialogContent overlayClassName="z-[80]" className="z-[80] max-h-[calc(100dvh-1.5rem)] max-w-md w-[calc(100%-1.5rem)] overflow-y-auto overscroll-contain p-0 rounded-2xl border-0 sm:w-full">
          <DialogTitle className="sr-only">NoSigilo Premium</DialogTitle>
          {/* Header gradient */}
          <div className="relative bg-primary px-6 pt-8 pb-10 text-white">
            <button
              onClick={() => { registrarFunil('bloqueio_fechou', contexto ?? null); onClose(); }}
              className="absolute top-3 right-3 rounded-full bg-white/20 p-1.5 text-white/80 hover:bg-white/30 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 mb-3">
              <Crown className="w-5 h-5 text-yellow-300" />
              <span className="text-sm font-semibold text-white/90 uppercase tracking-wide">NoSigilo Premium</span>
            </div>
            <h2 className="text-2xl font-bold mb-1">
              {contexto === 'chat' ? 'A conversa é para assinantes'
                : contexto === 'stories' ? 'Veja os stories de quem está perto'
                : contexto === 'videos' ? 'Você assistiu seus 5 vídeos grátis'
                : 'Libere tudo no NoSigilo'}
            </h2>
            <p className="text-white/80 text-sm">
              {contexto === 'stories'
                ? 'Os stories somem em 24h. Assine e veja agora, antes que saiam do ar.'
                : contexto === 'videos'
                ? 'Tem muito mais esperando por você. Assine e assista sem limite, além de tudo isso:'
                : 'Assine o Premium ou ganhe dias grátis indicando amigos.'}
            </p>
            {contexto === 'chat' && (
              <p className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-sm text-white">
                <strong>Continua grátis:</strong> ver o feed, curtir no Match, comentar e publicar.
                A assinatura libera o chat.
              </p>
            )}
          </div>

          {/* Cards */}
          <div className="px-5 -mt-5 space-y-3 pb-6">

            {/* ── Option A: Subscribe (DESTAQUE) ── */}
            <div className="relative rounded-2xl border-2 border-primary bg-card shadow-lg p-4 space-y-3">
              <div className="absolute -top-3 left-4 flex items-center gap-1 rounded-full bg-primary px-3 py-0.5 text-xs font-bold text-white shadow">
                <Zap className="w-3 h-3" />
                Acesso imediato
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  <Star className="w-5 h-5 text-yellow-500" />
                  <span className="font-bold text-base">Premium</span>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-extrabold">R$ 9,90</span>
                  <span className="text-xs text-muted-foreground">/mês</span>
                  <p className="text-[11px] font-medium text-emerald-600">menos de R$ 0,33 por dia</p>
                </div>
              </div>

              <ul className="space-y-1.5 text-sm">
                {beneficios.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="text-foreground">{f}</span>
                  </li>
                ))}
              </ul>

              <Button
                className="w-full py-5 gap-2 text-base font-bold bg-primary hover:opacity-90 shadow-glow"
                onClick={handleGoPlans}
              >
                <Crown className="w-5 h-5" />
                Quero o Premium — R$ 9,90/mês
              </Button>

              <p className="text-[11px] text-muted-foreground text-center">
                Pagamento seguro via PIX, cartão ou boleto. Cancele quando quiser, sem fidelidade.
              </p>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <div className="flex-1 border-t" />
              ou ganhe grátis
              <div className="flex-1 border-t" />
            </div>

            {/* ── Option B: Invite ── */}
            <div className="rounded-2xl border bg-card shadow-sm p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Gift className="w-5 h-5 text-emerald-500" />
                <span className="font-semibold">Indique amigos e ganhe dias grátis</span>
              </div>

              {progress < target ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Users className="w-3.5 h-3.5" />
                      {progress} de {target} validados
                    </span>
                    <span className="font-semibold text-foreground">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {nextStep && (
                    <p className="text-xs text-muted-foreground">
                      Falta{faltaProProximo > 1 ? 'm' : ''}{' '}
                      <span className="font-semibold text-foreground">{faltaProProximo}</span>{' '}
                      indicaç{faltaProProximo > 1 ? 'ões' : 'ão'} para ganhar{' '}
                      <span className="font-semibold text-emerald-600">+10 dias grátis</span>
                      {' '}(até {INVITE_STEPS[INVITE_STEPS.length - 1].totalDays} dias com {target})
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Você atingiu a meta! Acesse Convites para resgatar.
                </p>
              )}

              <Button
                variant="outline"
                className="w-full gap-2 border-emerald-400/40 text-emerald-600 hover:bg-emerald-500/10"
                onClick={handleGoInvites}
              >
                <UserPlus className="w-4 h-4" />
                {remaining > 0 ? 'Convidar amigos' : 'Ver meus convites'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
