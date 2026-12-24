import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { X, QrCode, Copy, RefreshCw, Crown, CheckCircle2, LifeBuoy, CreditCard, FileText, Repeat } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SupportChatDialog from '@/components/SupportChatDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { subscriptionsService, authService } from '@/services/api';
import { marcarSaidaParaCartao } from '@/utils/saidaParaCartao';
import { registrarFunil } from '@/utils/funil';
import { useAuth } from '@/contexts/AuthContext';
import EscolhaDoPagamento, { type MetodoDePagamento } from '@/components/EscolhaDoPagamento';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type Plan = {
  id: string;
  name: string;
  price: number;
  interval: string;
  intervalCount?: number;
  description?: string | null;
  /** Só para quem é de Portugal: o valor em reais convertido, para referência. */
  euroAprox?: number;
};

type CheckoutPayload = {
  status?: string | null;
  checkoutUrl?: string | null;
  pixCode?: string | null;
  pixQrCode?: string | null;
  pixPayload?: string | null;
  boletoUrl?: string | null;
};

function normalizePixQrCode(value?: string | null) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (/^data:image\//i.test(raw)) return raw.replace(/\s+/g, '');
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^<svg[\s\S]*<\/svg>$/i.test(raw)) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
  const compact = raw.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=]+$/.test(compact)) return `data:image/png;base64,${compact}`;
  return raw;
}

// Agrupa perfis de usuário (/users/:id) numa única "página", senão cada
// perfil visitado vira um bucket distinto e dilui o sinal de qual TELA
// converte mais.
function normalizePagePath(pathname: string) {
  if (/^\/users\/[^/]+$/.test(pathname)) return '/users/:id';
  return pathname;
}

function getErrorMessage(error: any) {
  const data = error?.response?.data;
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.error === 'string') return data.error;
  if (typeof error?.message === 'string') return error.message;
  return 'Tente novamente em instantes.';
}

type Props = { open: boolean; onClose: () => void };

export default function SubscribeModal({ open, onClose }: Props) {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const pixRef = useRef<HTMLDivElement>(null);
  const preCheckoutLicenseRef = useRef<string | null>(null);

  const [supportOpen, setSupportOpen] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [isLoadingPlans, setIsLoadingPlans] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [billingLegalName, setBillingLegalName] = useState('');
  const [billingDocument, setBillingDocument] = useState('');
  const [billingMethod, setBillingMethod] = useState<MetodoDePagamento | null>(null);
  const [checkoutBillingType, setCheckoutBillingType] = useState<MetodoDePagamento>('PIX');
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutPayload | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Código de erro do último checkout falho (ex.: 'hub_customer_already_linked'),
  // para exibir uma ação específica além do toast — que some sozinho.
  const [checkoutErrorCode, setCheckoutErrorCode] = useState<string | null>(null);
  // Boleto é o único que exige documento em qualquer gateway (é do título
  // bancário). O resto depende da rota, que o servidor informa.
  const [metodosComDocumento, setMetodosComDocumento] = useState<Array<'PIX' | 'CREDIT_CARD' | 'BOLETO'>>(['BOLETO']);
  // Mesma lógica para o nome: só aparece onde o gateway pede.
  const [metodosComNome, setMetodosComNome] = useState<Array<'PIX' | 'CREDIT_CARD' | 'BOLETO'>>(['BOLETO']);

  const isPaid = String(checkout?.status || '').toLowerCase() === 'paid';
  const isPending = String(checkout?.status || '').toLowerCase() === 'pending';
  const pixCode = checkout?.pixCode || checkout?.pixPayload || '';
  const qrSrc = normalizePixQrCode(checkout?.pixQrCode);
  // Gateways de checkout hospedado (ex.: LivePix) não retornam PIX inline — só uma
  // URL para onde o cliente é redirecionado para concluir o pagamento.
  const checkoutUrl = String(checkout?.checkoutUrl || '').trim();
  const boletoDirectUrl = String(checkout?.boletoUrl || '').trim();
  const hasInlinePix = !!(pixCode || qrSrc);
  const useHostedCheckout = !hasInlinePix && !boletoDirectUrl && !!checkoutUrl;
  const hostedCheckoutLabel = checkoutBillingType === 'BOLETO' ? 'Gerar boleto' : 'Pagar agora';

  // Preço mensal de destaque — menor preço por mês entre os planos (fallback 9,90).
  const monthlyPrices = plans.map((p) => p.price / Math.max(1, p.intervalCount || 1)).filter((v) => v > 0);
  const headlinePrice = monthlyPrices.length ? Math.min(...monthlyPrices) : 9.9;
  const headlinePriceLabel = headlinePrice.toFixed(2).replace('.', ',');

  // Load plans when modal opens
  useEffect(() => {
    if (!open) return;
    registrarFunil('planos_abriu', 'modal');
    setIsLoadingPlans(true);
    setCheckout(null);
    setBillingMethod(null);
    subscriptionsService.getPlans()
      .then((data: any) => {
        const all: Plan[] = Array.isArray(data) ? data : [];
        const paid = all.filter((p) => p.price > 0);
        setPlans(paid);
        const rec = paid.find((p) => (p.intervalCount || 1) >= 12) || paid[0];
        if (rec) setSelectedPlanId(rec.id);
      })
      .catch(() => setPlans([]))
      .finally(() => setIsLoadingPlans(false));
  }, [open]);

  // Quais formas de pagamento exigem CPF/CNPJ. Quem decide é o gateway que vai
  // processar, e só o Hub sabe a rota — por isso vem do servidor em vez de ser
  // fixo aqui. Enquanto não responde, o padrão é não pedir (exceto boleto).
  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    subscriptionsService.getPaymentMethods()
      .then((metodos) => {
        if (cancelado || !Array.isArray(metodos)) return;
        setMetodosComDocumento(
          metodos.filter((m) => m.documentRequired).map((m) => m.method)
        );
        setMetodosComNome(
          metodos.filter((m) => m.nameRequired ?? m.documentRequired).map((m) => m.method)
        );
      })
      .catch(() => { /* mantém o padrão */ });
    return () => { cancelado = true; };
  }, [open]);

  // Scroll to PIX after generating
  useEffect(() => {
    if (checkout) setTimeout(() => pixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
  }, [!!checkout]);

  // Poll while pending
  useEffect(() => {
    if (!isPending) return;
    const id = window.setInterval(() => void refreshStatus(true), 5000);
    return () => window.clearInterval(id);
  }, [isPending]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const refreshStatus = async (silent = false) => {
    setIsRefreshing(true);
    try {
      const status = await subscriptionsService.getStatus();
      const me = await authService.getMe();
      updateUser(me);

      const newLicenseEnd = status?.licenseEndAt || me?.hubLicenseEndAt || null;
      const preLicense = preCheckoutLicenseRef.current;
      const licenseExtended = !!newLicenseEnd && (!preLicense || new Date(newLicenseEnd) > new Date(preLicense));

      const normalizedStatus = String(status?.accessStatus || me?.hubAccessStatus || '').toLowerCase();
      const isLicensed = normalizedStatus === 'licensed' || status?.canAccess === true;
      const hasNewPayment = isLicensed && licenseExtended;

      if (hasNewPayment) {
        preCheckoutLicenseRef.current = newLicenseEnd;
        registrarFunil('pagou', 'modal');
        setCheckout((prev) => prev ? { ...prev, status: 'paid' } : prev);
        if (!silent) toast({ title: '🎉 Pagamento confirmado!', description: 'Sua assinatura foi ativada.' });
      } else if (!silent) {
        toast({ title: 'Pagamento ainda pendente', description: 'Aguardando confirmação do banco.' });
      }
    } catch {
      if (!silent) toast({ title: 'Falha ao verificar', variant: 'destructive' });
    } finally {
      setIsRefreshing(false);
    }
  };

  // Só pede CPF/CNPJ onde o gateway que vai processar realmente exige (Asaas em
  // tudo, Mercado Pago no PIX, boleto sempre). Hoje o PIX sai pela LivePix e o
  // cartão pela Stripe, que não coletam documento — pedir ali só barrava quem
  // não tem CPF, ou seja, toda a América Latina fora do Brasil. Sem documento, o
  // Hub gera um sintético a partir do e-mail.
  const documentoObrigatorio = !!billingMethod && metodosComDocumento.includes(billingMethod);
  const nomeObrigatorio = !!billingMethod && metodosComNome.includes(billingMethod);

  const handleCheckout = async (metodo: MetodoDePagamento | null = billingMethod) => {
    if (!selectedPlanId || !metodo || isCheckingOut) return;
    if (metodosComNome.includes(metodo) && !billingLegalName.trim()) {
      toast({ title: 'Preencha seu nome completo', variant: 'destructive' });
      return;
    }
    if (metodosComDocumento.includes(metodo) && !billingDocument.trim()) {
      toast({ title: 'Esta forma de pagamento exige CPF ou CNPJ', variant: 'destructive' });
      return;
    }
    setIsCheckingOut(true);
    registrarFunil('cobranca_pediu', metodo);
    setCheckout(null);
    setCheckoutErrorCode(null);
    setCheckoutBillingType(metodo);
    preCheckoutLicenseRef.current = user?.hubLicenseEndAt ?? null;
    try {
      const result = await subscriptionsService.checkout(selectedPlanId, metodo, {
        // Sem nome digitado, o servidor usa o do perfil.
        billingLegalName: billingLegalName.trim() || undefined,
        // Vazio vira ausente: o backend só sobrescreve o documento salvo quando
        // vem algum, e mandar "" apagaria o CPF de quem já tinha informado.
        billingDocument: billingDocument.trim() || undefined,
        billingPersonType: 'PF',
        pagePath: normalizePagePath(location.pathname),
      });
      if (result?.checkout) { setCheckout(result.checkout); registrarFunil('cobranca_gerou', metodo); }
      // Cartão: vai direto para a página segura do Stripe, na mesma aba (o
      // Stripe devolve em /bem-vindo). Antes parava numa caixa com "Pagar
      // agora" que abria outra aba — bloqueada no app instalado e no navegador
      // do Instagram, a pessoa ficava sem onde digitar o cartão (suporte, 03/11/2026).
      const urlDoCartao = metodo === 'CREDIT_CARD' ? String(result?.checkout?.checkoutUrl || '').trim() : '';
      if (urlDoCartao) {
        toast({ title: 'Abrindo a página segura do cartão…', description: 'Digite os dados do cartão lá para ativar a assinatura.' });
        registrarFunil('cartao_abriu');
        marcarSaidaParaCartao();
        window.location.href = urlDoCartao;
        return;
      }
      const me = await authService.getMe();
      updateUser(me);
      const messages: Record<MetodoDePagamento, string> = {
        PIX: 'PIX gerado! Escaneie o QR Code ou copie o código.',
        CREDIT_CARD: 'Clique em "Pagar agora" para cadastrar o cartão e ativar a recorrência.',
        BOLETO: 'Boleto gerado! Abra o link para visualizar e pagar.',
      };
      toast({ title: 'Cobrança gerada!', description: messages[metodo] });
    } catch (error: any) {
      const code = error?.response?.data?.error;
      registrarFunil('cobranca_erro', `${metodo}:${typeof code === 'string' ? code : 'falha'}`);
      if (typeof code === 'string') setCheckoutErrorCode(code);
      const titles: Record<MetodoDePagamento, string> = {
        PIX: 'Falha ao gerar PIX',
        CREDIT_CARD: 'Falha ao iniciar assinatura no cartão',
        BOLETO: 'Falha ao gerar boleto',
      };
      toast({ title: titles[metodo], description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setIsCheckingOut(false);
    }
  };

  /** Escolheu a forma: se não falta nada, já abre o pagamento; senão mostra o que preencher. */
  const escolherMetodo = (metodo: MetodoDePagamento) => {
    setBillingMethod(metodo);
    registrarFunil('metodo_escolheu', metodo);
    const falta = (metodosComNome.includes(metodo) && !billingLegalName.trim()) || (metodosComDocumento.includes(metodo) && !billingDocument.trim());
    if (falta || !selectedPlanId || plans.length !== 1) return;
    void handleCheckout(metodo);
  };

  const selectedPlanName = plans.find((p) => p.id === selectedPlanId)?.name;
  const supportInitialMessage = selectedPlanName
    ? `Tentei assinar o plano "${selectedPlanName}" e recebi a mensagem: "CPF/CNPJ já vinculado a outro cadastro". Pode me ajudar a resolver?`
    : 'Tentei assinar e recebi a mensagem: "CPF/CNPJ já vinculado a outro cadastro". Pode me ajudar a resolver?';

  // Fechou a tela de planos: registra em que ponto parou.
  const fechar = () => {
    registrarFunil('planos_fechou', isPaid ? 'pago' : checkout ? `com_cobranca:${checkoutBillingType}` : `sem_cobranca:${billingMethod}`);
    onClose();
  };

  const copyPix = async () => {
    registrarFunil('pix_copiou', 'modal');
    await navigator.clipboard.writeText(pixCode);
    toast({ title: '✅ PIX copiado!', description: 'Cole no app do seu banco para pagar.' });
  };

  const handlePremiumActivated = () => {
    onClose();
    navigate('/feed');
  };

  if (!open) return null;

  return (
    <>
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={fechar} />

      {/* Modal */}
      <div className="relative z-10 w-full sm:max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-background shadow-2xl overflow-hidden">
        {/* Gradient strip */}
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-rose-500 via-primary to-violet-500" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 shrink-0 border-b border-border/50">
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-gold" />
            <span className="font-bold text-base">Assine o Premium</span>
          </div>
          <button
            type="button"
            onClick={fechar}
            className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">

          {/* Loading */}
          {isLoadingPlans && (
            <div className="flex justify-center py-12">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          )}

          {/* No plans */}
          {!isLoadingPlans && plans.length === 0 && (
            <p className="text-center text-muted-foreground py-8 text-sm">Nenhum plano disponível no momento.</p>
          )}

          {!isLoadingPlans && plans.length > 0 && (
            <>
              {/* PIX result */}
              {checkout && (
                <div ref={pixRef}>
                  {isPaid ? (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                      <CheckCircle2 className="w-16 h-16 text-emerald-500" />
                      <div>
                        <h2 className="text-xl font-bold text-emerald-700">Pagamento confirmado! 🎉</h2>
                        <p className="text-sm text-muted-foreground mt-1">Sua assinatura está sendo ativada.</p>
                      </div>
                      <Button onClick={handlePremiumActivated} className="gap-2 bg-emerald-600 hover:bg-emerald-700 w-full">
                        <RefreshCw className="w-4 h-4" /> Ativar minha conta
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 p-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-gradient-primary text-xs">
                          {checkoutBillingType === 'CREDIT_CARD' ? 'Assinatura no cartão' : checkoutBillingType === 'BOLETO' ? 'Boleto gerado' : 'Pix gerado'}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {checkoutBillingType === 'CREDIT_CARD' ? 'Cobrança automática todo mês' : 'Aprovação imediata após pagamento'}
                        </span>
                      </div>

                      {/* QR Code */}
                      {qrSrc && (
                        <div className="flex justify-center">
                          <img src={qrSrc} alt="QR Code PIX" className="w-48 h-48 rounded-xl border bg-white object-contain p-2" />
                        </div>
                      )}

                      {/* PIX code */}
                      {pixCode && (
                        <div className="rounded-xl border bg-background p-3 text-xs break-all leading-relaxed max-h-20 overflow-y-auto text-muted-foreground">
                          {pixCode}
                        </div>
                      )}

                      {/* Actions */}
                      <div className="grid gap-2">
                        {useHostedCheckout && (
                          <Button
                            onClick={() => { window.location.href = checkoutUrl; }}
                            className="w-full gap-2 h-12 text-base font-bold bg-gradient-to-r from-emerald-500 to-green-600 text-white hover:opacity-90 shadow-lg shadow-emerald-500/30"
                          >
                            {checkoutBillingType === 'CREDIT_CARD' ? <CreditCard className="w-5 h-5" /> : <QrCode className="w-5 h-5" />} {checkoutBillingType === 'CREDIT_CARD' ? 'Digitar dados do cartão' : hostedCheckoutLabel}
                          </Button>
                        )}
                        {boletoDirectUrl && (
                          <a
                            href={boletoDirectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-2 w-full h-12 rounded-md text-base font-bold bg-gradient-to-r from-emerald-500 to-green-600 text-white hover:opacity-90 shadow-lg shadow-emerald-500/30"
                          >
                            <FileText className="w-5 h-5" /> Abrir boleto
                          </a>
                        )}
                        {pixCode && (
                          <Button onClick={copyPix} className="w-full gap-2 bg-gradient-to-r from-rose-500 via-primary to-violet-500 hover:opacity-90 font-bold">
                            <Copy className="w-4 h-4" /> Copiar código PIX
                          </Button>
                        )}
                        <Button variant="outline" onClick={() => void refreshStatus()} disabled={isRefreshing} className="w-full gap-2">
                          <RefreshCw className={cn('w-4 h-4', isRefreshing && 'animate-spin')} />
                          {isRefreshing ? 'Verificando...' : checkoutBillingType === 'CREDIT_CARD' ? 'Verificar status' : 'Já paguei — verificar'}
                        </Button>
                        <Button variant="ghost" onClick={() => setSupportOpen(true)} className="w-full gap-2 text-muted-foreground hover:text-foreground">
                          <LifeBuoy className="w-4 h-4" />
                          Falar com o suporte
                        </Button>
                      </div>

                      <p className="text-xs text-muted-foreground text-center">
                        {checkoutBillingType === 'CREDIT_CARD'
                          ? 'Toque em "Digitar dados do cartão" para abrir a página segura do cartão. A cobrança passa a ser automática todo mês.'
                          : boletoDirectUrl
                            ? 'Clique em "Abrir boleto" para visualizar, imprimir ou copiar o código de barras.'
                            : useHostedCheckout
                              ? `Você será levado para uma página segura para concluir o pagamento. Depois volte aqui e clique em "Verificar status".`
                              : 'Abra o app do banco → Pix → Pagar → Cole o código ou escaneie o QR'}
                      </p>

                      <Button type="button" variant="outline" className="h-12 w-full gap-2 border-primary/50 font-bold" disabled={isCheckingOut}
                        onClick={() => escolherMetodo(checkoutBillingType === 'PIX' ? 'CREDIT_CARD' : 'PIX')}>
                        {checkoutBillingType === 'PIX' ? <CreditCard className="h-5 w-5" /> : <QrCode className="h-5 w-5" />}
                        {checkoutBillingType === 'PIX' ? 'Prefiro pagar com cartão' : 'Prefiro pagar com Pix'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => { setCheckout(null); setBillingMethod(null); }}
                        className="min-h-11 w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Ver todas as formas de pagamento
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Checkout form */}
              {!checkout && (
                <>
                  {/* Destaque de preço — "custa somente R$ 9,90" */}
                  <button type="button" onClick={() => document.getElementById('sb-formas')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="block w-full rounded-2xl border-2 border-gold/40 bg-gradient-to-r from-gold/15 via-primary/5 to-violet-500/10 px-4 py-3 text-center transition-transform active:scale-[0.98]">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Acesso completo por apenas
                    </span>
                    <span className="block mt-0.5 text-3xl font-extrabold text-foreground">
                      R$ {headlinePriceLabel}
                      <span className="text-sm font-medium text-muted-foreground">/mês</span>
                    </span>
                    <span className="block mt-0.5 text-xs font-medium text-primary">
                      Menos que um lanche — cancele quando quiser.
                    </span>
                  </button>

                  {/* Plan selector */}
                  {plans.length > 1 ? (
                    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(plans.length, 3)}, 1fr)` }}>
                      {plans.map((plan) => {
                        const isRec = (plan.intervalCount || 1) >= 12;
                        const sel = selectedPlanId === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => { setSelectedPlanId(plan.id); registrarFunil('plano_escolheu', `${plan.intervalCount || 1}m`); }}
                            className={cn(
                              'relative rounded-2xl border-2 p-3 text-left transition-all',
                              sel ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50 bg-background'
                            )}
                          >
                            {isRec && (
                              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-rose-500 to-primary px-2 py-0.5 text-[9px] font-bold text-white whitespace-nowrap">
                                Melhor valor
                              </span>
                            )}
                            <p className="font-semibold text-xs">{plan.name}</p>
                            <p className="text-xl font-bold mt-0.5">
                              R$ {plan.price.toFixed(2).replace('.', ',')}
                              {plan.euroAprox ? <span className="block text-xs font-normal text-muted-foreground">≈ €{plan.euroAprox.toFixed(2).replace('.', ',')}</span> : null}
                            </p>
                            <p className="text-[10px] text-muted-foreground">/{plan.interval}</p>
                          </button>
                        );
                      })}
                    </div>
                  ) : plans.length === 1 && (
                    <div className="flex items-center justify-between rounded-2xl border-2 border-primary bg-primary/10 px-4 py-3">
                      <div>
                        <p className="font-semibold text-sm">{plans[0].name}</p>
                        <p className="text-xs text-muted-foreground">{plans[0].description || 'Acesso premium completo'}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold">R$ {plans[0].price.toFixed(2).replace('.', ',')}</p>
                        <p className="text-xs text-muted-foreground">/{plans[0].interval}</p>
                        {plans[0].euroAprox ? <span className="block text-xs font-normal text-muted-foreground">≈ €{plans[0].euroAprox.toFixed(2).replace('.', ',')}</span> : null}
                      </div>
                    </div>
                  )}

                  <div id="sb-formas">
                    <EscolhaDoPagamento escolhido={billingMethod} gerando={isCheckingOut} semBoleto={user?.dePortugal} onEscolher={escolherMetodo} />
                  </div>
                  {billingMethod === 'CREDIT_CARD' && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Repeat className="w-3.5 h-3.5" /> Cartão salvo com cobrança automática mensal — cancele quando quiser.
                    </p>
                  )}

                  {/* Billing fields */}
                  <div className="space-y-3">
                    {nomeObrigatorio && (
                      <div className="space-y-1.5">
                        <Label htmlFor="sb-name">Nome completo</Label>
                        <Input
                          id="sb-name"
                          placeholder="Como no documento"
                          value={billingLegalName}
                          onChange={(e) => setBillingLegalName(e.target.value)}
                          autoComplete="name"
                        />
                      </div>
                    )}
                    {documentoObrigatorio && (
                      <div className="space-y-1.5">
                        <Label htmlFor="sb-doc">CPF ou CNPJ</Label>
                        <Input
                          id="sb-doc"
                          placeholder="000.000.000-00"
                          value={billingDocument}
                          onChange={(e) => setBillingDocument(e.target.value)}
                          inputMode="numeric"
                        />
                        <p className="text-xs text-muted-foreground">
                          Exigido pelo banco nesta forma de pagamento.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* CPF já vinculado a outra conta — ação persistente além do toast,
                      que some sozinho e não dá ao usuário um próximo passo. */}
                  {checkoutErrorCode === 'hub_customer_already_linked' && (
                    <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 space-y-2.5">
                      <p className="text-sm font-medium text-destructive">
                        Este CPF/CNPJ já está vinculado a outro cadastro no NoSigilo.
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Se você já tem uma conta com esse documento, nossa equipe pode verificar e liberar o pagamento.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setSupportOpen(true)}
                      >
                        <LifeBuoy className="w-4 h-4" />
                        Falar com o suporte
                      </Button>
                    </div>
                  )}

                  {/* Só depois de escolher: confirma o plano, os dados que faltam ou tenta de novo. */}
                  {billingMethod && (<>
                  <Button
                    className="w-full py-6 text-base font-bold bg-gradient-to-r from-rose-500 via-primary to-violet-500 hover:opacity-90 gap-2"
                    disabled={
                      isCheckingOut ||
                      !selectedPlanId ||
                      (nomeObrigatorio && !billingLegalName.trim()) ||
                      (documentoObrigatorio && !billingDocument.trim())
                    }
                    onClick={() => void handleCheckout()}
                  >
                    {isCheckingOut ? (
                      <><RefreshCw className="w-5 h-5 animate-spin" /> Gerando...</>
                    ) : billingMethod === 'CREDIT_CARD' ? (
                      <><CreditCard className="w-5 h-5" /> Assinar com cartão</>
                    ) : billingMethod === 'BOLETO' ? (
                      <><FileText className="w-5 h-5" /> Gerar boleto</>
                    ) : (
                      <><QrCode className="w-5 h-5" /> Gerar PIX agora</>
                    )}
                  </Button>

                  <p className="text-xs text-muted-foreground text-center">
                    {billingMethod === 'CREDIT_CARD'
                      ? 'Cobrança automática e recorrente no cartão'
                      : billingMethod === 'BOLETO'
                        ? 'Pagamento seguro via Boleto'
                        : 'Pagamento seguro via PIX • Aprovação imediata'}
                  </p>
                  </>)}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
    <SupportChatDialog
      open={supportOpen}
      onClose={() => setSupportOpen(false)}
      initialMessage={checkoutErrorCode === 'hub_customer_already_linked' ? supportInitialMessage : undefined}
    />
    </>
  );
}
