import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Sparkles, ArrowRight, QrCode, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { authService, subscriptionsService } from '@/services/api';
import { limparSaidaParaCartao } from '@/utils/saidaParaCartao';
import { registrarFunil } from '@/utils/funil';

// Tela de volta do pagamento (destino do returnUrl do checkout).
//
// 08/12/2026: o Stripe manda para cá também quem DESISTIU (cancel_url) e quem
// teve o cartão recusado e voltou; o LivePix manda antes de o Pix cair. A tela
// dizia "Pagamento confirmado" para todos — a pessoa achava que tinha pago e
// depois aparecia bloqueada ("o Pix não funciona"). Agora só agradece quando o
// acesso está de fato liberado; senão espera um pouco (o pagamento pode estar
// caindo) e, se não cair, oferece o Pix, que é aprovado na hora.
const ESPERA_MS = 30_000;

// /subscriptions/status consulta o Hub e já grava o acesso (o /auth/me só lê o banco).
const liberado = (st: any) => String(st?.accessStatus || '').toLowerCase() === 'licensed';

export default function Welcome() {
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const [ready, setReady] = useState(false);
  const [estado, setEstado] = useState<'conferindo' | 'pago' | 'nao_caiu'>('conferindo');

  // Ao voltar do pagamento, recarrega a página UMA vez (guardado por ?refreshed=1)
  // para que todo o app reflita o novo status Premium; só então confere o acesso.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('refreshed') !== '1') {
      params.set('refreshed', '1');
      window.location.replace(`${window.location.pathname}?${params.toString()}`);
      return;
    }
    setReady(true);
    // Esta tela já oferece o Pix a quem voltou sem pagar.
    limparSaidaParaCartao();
    let active = true;
    const inicio = Date.now();
    const conferir = async () => {
      try {
        const st = await subscriptionsService.getStatus();
        if (!active) return;
        if (liberado(st)) {
          const me = await authService.getMe().catch(() => null);
          if (active && me) updateUser(me);
          if (active) { setEstado('pago'); registrarFunil('pagou', 'volta'); }
          return;
        }
      } catch {
        // rede instável: tenta de novo até o fim da espera
      }
      if (!active) return;
      if (Date.now() - inicio >= ESPERA_MS) { setEstado('nao_caiu'); registrarFunil('volta_sem_pagamento'); return; }
      setTimeout(() => void conferir(), 3000);
    };
    void conferir();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstName = String(user?.name || '').trim().split(' ')[0] || '';

  if (!ready || estado === 'conferindo') {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
        {ready && <p className="text-sm text-muted-foreground">Conferindo o seu pagamento…</p>}
      </div>
    );
  }

  if (estado === 'nao_caiu') {
    return (
      <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-background px-6 py-12 text-center">
        <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-6 animate-fade-in">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-amber-500/15">
            <Clock className="h-10 w-10 text-amber-500" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-foreground">O pagamento ainda não caiu</h1>
            <p className="text-base text-muted-foreground">
              Se você pagou com Pix agora, pode levar um minutinho: o acesso libera sozinho.
            </p>
            <p className="text-base text-muted-foreground">
              Se o cartão foi recusado ou você saiu antes de terminar, assine com <strong className="text-foreground/90">Pix</strong>: é aprovado na hora.
            </p>
          </div>
          <Button
            onClick={() => navigate('/subscriptions?metodo=pix')}
            className="h-12 w-full gap-2 bg-gradient-primary text-base font-bold hover:opacity-90"
          >
            <QrCode className="h-5 w-5" /> Assinar com Pix
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()} className="h-11 w-full">
            Já paguei, conferir de novo
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-background px-6 py-12 text-center">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/15 via-transparent to-transparent" />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-6 animate-fade-in">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-primary shadow-glow">
          <Crown className="h-10 w-10 text-white" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Pagamento confirmado
          </span>
          <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
            Obrigado{firstName ? `, ${firstName}` : ''}! 🎉
          </h1>
          <p className="text-base text-muted-foreground">
            Seu acesso Premium está ativo. Bem-vindo(a) à{' '}
            <strong className="text-foreground/90">comunidade liberal que mais cresce no Brasil</strong>.
          </p>
        </div>

        <div className="w-full rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm text-muted-foreground">
          Agora é só aproveitar: radar, vídeos, eventos e todos os perfis liberados. Sem fidelidade — cancele quando quiser.
        </div>

        <Button
          onClick={() => navigate('/feed')}
          className="h-12 w-full gap-2 bg-gradient-primary text-base font-bold hover:opacity-90"
        >
          Ir para o Feed <ArrowRight className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
}
