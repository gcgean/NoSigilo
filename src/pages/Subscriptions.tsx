import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Crown, Gift, QrCode, Star, Users, Zap, Radar, Video, Calendar, Lock, ExternalLink, RefreshCw, CheckCircle2, ArrowRight, CreditCard, FileText, Repeat } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { subscriptionsService, authService, invitesService, profileService, type OfertaAnual as Oferta } from '@/services/api';
import { marcarSaidaParaCartao } from '@/utils/saidaParaCartao';
import { registrarFunil } from '@/utils/funil';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { hasPremiumAccess } from '@/utils/premium';
import { cn } from '@/lib/utils';
import VerificacaoPerfil from '@/components/VerificacaoPerfil';
import { dataCurta, situacaoDoAcesso } from '@/utils/situacaoDoAcesso';
import EscolhaDoPagamento, { type MetodoDePagamento } from '@/components/EscolhaDoPagamento';
import OfertaAnual from '@/components/OfertaAnual';

type Plan = {
  id: string;
  code?: string;
  name: string;
  price: number;
  amount?: number;
  interval: string;
  intervalUnit?: string;
  intervalCount?: number;
  description?: string | null;
  perks?: string[];
  /** Só para quem é de Portugal: o valor em reais convertido, para referência. */
  euroAprox?: number;
};

type CheckoutPayload = {
  chargeId?: string | null;
  externalChargeId?: string | null;
  status?: string | null;
  checkoutUrl?: string | null;
  pixCode?: string | null;
  pixQrCode?: string | null;
  pixPayload?: string | null;
  boletoUrl?: string | null;
  amount?: number | null;
  currency?: string | null;
  dueDate?: string | null;
};

// Bônus do primeiro pagamento no cartão (TOKEN_RULES.pagou_cartao no servidor).
const TOKENS_CARTAO = 50;
// Bônus de cada pagamento, inclusive renovação (TOKEN_RULES.assinatura_paga no servidor).
const TOKENS_ASSINATURA = 30;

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

function getCheckoutErrorMessage(error: any) {
  const data = error?.response?.data;
  if (typeof data === 'string' && data.trim()) {
    const raw = data.trim();
    if (/<!DOCTYPE html/i.test(raw) || /<html[\s>]/i.test(raw)) {
      if (/502/i.test(raw) || /bad gateway/i.test(raw)) return 'O servidor retornou 502 Bad Gateway ao iniciar a assinatura.';
      return 'O servidor retornou uma resposta inesperada ao iniciar a assinatura.';
    }
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  if (typeof data?.message === 'string' && data.message.trim()) return data.message;
  if (typeof data?.error === 'string' && data.error.trim()) return data.error;
  if (typeof error?.message === 'string' && error.message.trim()) return error.message;
  return 'Tente novamente em instantes.';
}

const premiumBenefits = [
  { icon: Radar, title: 'Radar Premium', desc: 'Avise quem está na cidade e receba alertas compatíveis' },
  { icon: Video, title: 'Vídeos', desc: 'Assista e publique vídeos com mais liberdade' },
  { icon: Calendar, title: 'Eventos', desc: 'Crie eventos e alcance mais pessoas' },
  { icon: Lock, title: 'Privacidade+', desc: 'Mais controle, mais alcance e recursos exclusivos' },
] as const;

/** Veio d'A Casa: o título diz o que a assinatura abre (27/12/2026). */
const TITULO_DA_CASA: Record<string, string> = { suruba: 'Assine para entrar na Suruba', espiada: 'Assine e continue na festa' };

export default function Subscriptions() {
  useDocumentTitle('Planos');
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const pixCardRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const [plans, setPlans] = useState<Plan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<CheckoutPayload | null>(null);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [subscriptionsEnabled, setSubscriptionsEnabled] = useState<boolean | null>(null);
  const [referralValidated, setReferralValidated] = useState<number | null>(null);
  const [hubBanner, setHubBanner] = useState<string | null>(user?.hubBanner ?? null);
  const [hubSubscriptionId, setHubSubscriptionId] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const preCheckoutLicenseRef = useRef<string | null>(null);

  // Billing form (inline, no dialog)
  const [billingLegalName, setBillingLegalName] = useState('');
  const [billingDocument, setBillingDocument] = useState('');
  // Ninguém vem marcado: a pessoa escolhe (24/12/2026). ?metodo=pix é de quem já
  // tocou em "Pagar com Pix" num aviso ou depois de o cartão não passar.
  const [billingMethod, setBillingMethod] = useState<MetodoDePagamento | null>(
    () => {
      const m = new URLSearchParams(window.location.search).get('metodo');
      return m === 'pix' ? 'PIX' : m === 'cartao' ? 'CREDIT_CARD' : null;
    });
  // ?pagar=1&plano=<id> vem do cadeado do perfil (teste de 27/12/2026): a pessoa já
  // escolheu Pix ou cartão lá, então a cobrança abre sozinha quando os planos chegam.
  const pagarAoAbrirRef = useRef(new URLSearchParams(window.location.search).get('pagar') === '1');
  const motivoDaCasa = new URLSearchParams(window.location.search).get('motivo') || '';
  const planoDaUrl = useRef(new URLSearchParams(window.location.search).get('plano'));
  const [checkoutBillingType, setCheckoutBillingType] = useState<MetodoDePagamento>('PIX');
  // Plano anual: só vem para quem está renovando no Pix (30/12/2026).
  const [anual, setAnual] = useState<Oferta | null>(null);
  const [cobrancaAnual, setCobrancaAnual] = useState(false);
  useEffect(() => {
    let vivo = true;
    // Sem resposta, a tela fica só com o mensal.
    subscriptionsService.getAnual().then((o) => { if (vivo) setAnual(o); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);
  // Boleto é o único que exige documento em qualquer gateway (é do título
  // bancário). O resto depende da rota, que o servidor informa.
  const [metodosComDocumento, setMetodosComDocumento] = useState<Array<'PIX' | 'CREDIT_CARD' | 'BOLETO'>>(['BOLETO']);
  // Mesma lógica para o nome: só aparece onde o gateway pede.
  const [metodosComNome, setMetodosComNome] = useState<Array<'PIX' | 'CREDIT_CARD' | 'BOLETO'>>(['BOLETO']);

  const isPaid = String(checkoutResult?.status || '').toLowerCase() === 'paid';
  const isPending = String(checkoutResult?.status || '').toLowerCase() === 'pending';
  const qrImageSrc = normalizePixQrCode(checkoutResult?.pixQrCode);
  const hasPixCode = !!(checkoutResult?.pixCode || checkoutResult?.pixPayload);
  const pixCodeValue = checkoutResult?.pixCode || checkoutResult?.pixPayload || '';
  // Gateways de checkout hospedado (ex.: LivePix) não retornam PIX inline — só a URL
  // para onde o cliente é redirecionado. Nesses casos exibimos o botão "Pagar agora"
  // em vez do QR/código.
  const hostedCheckoutUrl = String(checkoutResult?.checkoutUrl || '').trim();
  // Alguns gateways (ex.: Asaas) devolvem o boleto pronto direto num link, sem
  // precisar de checkout hospedado.
  const boletoDirectUrl = String(checkoutResult?.boletoUrl || '').trim();
  const useHostedCheckout = !hasPixCode && !qrImageSrc && !boletoDirectUrl && !!hostedCheckoutUrl;
  const hostedCheckoutLabel = checkoutBillingType === 'BOLETO' ? 'Gerar boleto' : checkoutBillingType === 'CREDIT_CARD' ? 'Digitar dados do cartão' : 'Pagar agora';

  // Load plans and status
  useEffect(() => {
    registrarFunil('planos_abriu', 'pagina');
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      try {
        const [plansData, statusData, methodsData] = await Promise.allSettled([
          subscriptionsService.getPlans(),
          subscriptionsService.getStatus(),
          // Quem exige CPF/CNPJ é o gateway que vai processar, e só o Hub sabe a
          // rota — por isso vem do servidor em vez de ser fixo aqui. Se falhar,
          // fica o padrão (só boleto).
          subscriptionsService.getPaymentMethods(),
        ]);
        if (cancelled) return;

        if (methodsData.status === 'fulfilled' && Array.isArray(methodsData.value)) {
          setMetodosComDocumento(
            methodsData.value.filter((m) => m.documentRequired).map((m) => m.method)
          );
          setMetodosComNome(
            methodsData.value.filter((m) => m.nameRequired ?? m.documentRequired).map((m) => m.method)
          );
        }

        if (plansData.status === 'fulfilled') {
          const allPlans = Array.isArray(plansData.value) ? plansData.value : [];
          setPlans(allPlans);
          // Auto-select recommended plan (longest interval or first paid)
          const paid = allPlans.filter((p) => p.price > 0);
          const recommended = paid.find((p) => (p.intervalCount || 1) >= 12) || paid[0];
          const daUrl = planoDaUrl.current ? paid.find((p) => p.id === planoDaUrl.current) : undefined;
          if (!daUrl) pagarAoAbrirRef.current = false; // plano sumiu: mostra a tela normal
          if (daUrl || recommended) setSelectedPlanId((daUrl || recommended)!.id);
        }

        if (statusData.status === 'fulfilled') {
          const status = statusData.value;
          setHubBanner(status?.banner ?? null);
          setHubSubscriptionId(status?.subscriptionId ?? null);
          if (typeof status?.subscriptionsEnabled === 'boolean') {
            setSubscriptionsEnabled(status.subscriptionsEnabled);
            updateUser({ subscriptionsEnabled: status.subscriptionsEnabled });
          } else {
            setSubscriptionsEnabled(true);
          }
          const me = await authService.getMe();
          if (!cancelled) updateUser(me);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  // Referral progress
  useEffect(() => {
    invitesService.getRewardProgress()
      .then((d) => setReferralValidated(d.validatedCount))
      .catch(() => setReferralValidated(0));
  }, []);

  // Poll payment status every 5s while pending
  useEffect(() => {
    if (!isPending) return;
    const id = window.setInterval(() => void refreshPaymentStatus(true), 5000);
    return () => window.clearInterval(id);
  }, [isPending]);

  // Re-check on tab focus while pending
  useEffect(() => {
    if (!isPending) return;
    const handler = () => { if (document.visibilityState === 'visible') void refreshPaymentStatus(true); };
    window.addEventListener('focus', handler);
    document.addEventListener('visibilitychange', handler);
    return () => { window.removeEventListener('focus', handler); document.removeEventListener('visibilitychange', handler); };
  }, [isPending]);

  // Scroll to PIX card after checkout
  useEffect(() => {
    if (checkoutResult) {
      setTimeout(() => pixCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    }
  }, [!!checkoutResult]);

  const refreshPaymentStatus = async (silent = false) => {
    try {
      setIsRefreshingStatus(true);
      const status = await subscriptionsService.getStatus();
      setHubBanner(status?.banner ?? null);
      setHubSubscriptionId(status?.subscriptionId ?? null);
      const me = await authService.getMe();
      updateUser(me);

      const newLicenseEnd = status?.licenseEndAt || me?.hubLicenseEndAt || null;
      const preLicense = preCheckoutLicenseRef.current;
      const licenseExtended = !!newLicenseEnd && (!preLicense || new Date(newLicenseEnd) > new Date(preLicense));

      const normalizedAccessStatus = String(status?.accessStatus || me?.hubAccessStatus || '').toLowerCase();
      const isLicensed = normalizedAccessStatus === 'licensed' || status?.canAccess === true;
      const hasNewPayment = isLicensed && licenseExtended;

      if (hasNewPayment) {
        preCheckoutLicenseRef.current = newLicenseEnd;
        registrarFunil('pagou', 'pagina');
        setCheckoutResult((prev) => prev ? { ...prev, status: 'paid' } : prev);
        if (!silent) toast({ title: 'Pagamento confirmado!', description: 'Sua assinatura foi ativada com sucesso.' });
      } else if (!silent) {
        toast({ title: 'Pagamento ainda pendente', description: 'Ainda não recebemos a confirmação. Tente novamente.' });
      }
    } catch {
      if (!silent) toast({ title: 'Falha ao atualizar status', variant: 'destructive' });
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const handleCancelSubscription = async () => {
    setIsCanceling(true);
    try {
      await subscriptionsService.cancel();
      setShowCancelConfirm(false);
      setHubSubscriptionId(null);
      toast({
        title: 'Assinatura cancelada',
        description: 'A cobrança automática no cartão foi encerrada. Seu acesso Premium continua até o fim do período já pago.',
      });
    } catch (error: any) {
      toast({ title: 'Falha ao cancelar assinatura', description: getCheckoutErrorMessage(error), variant: 'destructive' });
    } finally {
      setIsCanceling(false);
    }
  };

  // Só pede CPF/CNPJ onde o gateway que vai processar realmente exige (Asaas em
  // tudo, Mercado Pago no PIX, boleto sempre). Hoje o PIX sai pela LivePix e o
  // cartão pela Stripe, que não coletam documento — pedir ali só barrava quem
  // não tem CPF, ou seja, toda a América Latina fora do Brasil.
  const documentoObrigatorio = !!billingMethod && metodosComDocumento.includes(billingMethod);
  const nomeObrigatorio = !!billingMethod && metodosComNome.includes(billingMethod);

  const handleCheckout = async (metodo: MetodoDePagamento | null = billingMethod, doAnual = false) => {
    const planoId = doAnual ? anual?.planId : selectedPlanId;
    if (!planoId || !metodo || isCheckingOut) return;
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
    setCheckoutResult(null);
    setCheckoutBillingType(metodo);
    setCobrancaAnual(doAnual);
    preCheckoutLicenseRef.current = user?.hubLicenseEndAt ?? null;
    try {
      const result = await subscriptionsService.checkout(planoId, metodo, {
        // Sem nome digitado, o servidor usa o do perfil.
        billingLegalName: billingLegalName.trim() || undefined,
        // Vazio vira ausente: o backend só sobrescreve o documento salvo quando
        // vem algum, e mandar "" apagaria o CPF de quem já tinha informado.
        billingDocument: billingDocument.trim() || undefined,
        billingPersonType: 'PF',
      });
      if (result?.checkout) { setCheckoutResult(result.checkout); registrarFunil('cobranca_gerou', metodo); }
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
      registrarFunil('cobranca_erro', `${metodo}:${String(error?.response?.data?.error || 'falha')}`);
      if (error?.response?.data?.error === 'subscriptions_disabled') updateUser({ subscriptionsEnabled: false });
      const titles: Record<MetodoDePagamento, string> = {
        PIX: 'Falha ao gerar PIX',
        CREDIT_CARD: 'Falha ao iniciar assinatura no cartão',
        BOLETO: 'Falha ao gerar boleto',
      };
      toast({ title: titles[metodo], description: getCheckoutErrorMessage(error), variant: 'destructive' });
    } finally {
      setIsCheckingOut(false);
    }
  };

  /** Escolheu a forma: se não falta nada, já abre o pagamento; senão mostra o que preencher. */
  const escolherMetodo = (metodo: MetodoDePagamento) => {
    setBillingMethod(metodo);
    registrarFunil('metodo_escolheu', metodo);
    const falta = (metodosComNome.includes(metodo) && !billingLegalName.trim()) || (metodosComDocumento.includes(metodo) && !billingDocument.trim());
    // Com mais de um plano, a pessoa confere o plano antes de cobrar.
    if (falta || !selectedPlanId || plans.filter((p) => p.price > 0).length !== 1) return;
    void handleCheckout(metodo);
  };
  useEffect(() => {
    if (!pagarAoAbrirRef.current || isLoading || !selectedPlanId || !billingMethod || checkoutResult) return;
    pagarAoAbrirRef.current = false;
    registrarFunil('metodo_escolheu', billingMethod);
    const falta = (metodosComNome.includes(billingMethod) && !billingLegalName.trim()) || (metodosComDocumento.includes(billingMethod) && !billingDocument.trim());
    // Falta um dado que o banco exige: leva direto ao campo, sem cobrar ainda.
    if (falta) { window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); return; }
    void handleCheckout(billingMethod);
  }, [isLoading, selectedPlanId, billingMethod]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Anual: é só no Pix, então um toque já gera a cobrança (se o banco não pedir dados). */
  const levarAnual = () => {
    const falta = (metodosComNome.includes('PIX') && !billingLegalName.trim()) || (metodosComDocumento.includes('PIX') && !billingDocument.trim());
    if (falta) { setBillingMethod('PIX'); formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    void handleCheckout('PIX', true);
  };

  /** Tocar no preço leva à escolha entre Pix e cartão. */
  const pagarPeloPreco = () =>
    (checkoutResult ? pixCardRef : formRef).current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const copyPix = async () => {
    registrarFunil('pix_copiou', 'pagina');
    await navigator.clipboard.writeText(pixCodeValue);
    toast({ title: 'PIX copiado!', description: 'Cole o código no app do seu banco para pagar.' });
  };

  const selectedPlan = plans.find((p) => p.id === selectedPlanId);
  const paidPlans = plans.filter((p) => p.price > 0);

  // Preço mensal de destaque — menor preço por mês entre os planos (fallback 9,90).
  const monthlyPrices = paidPlans
    .map((p) => p.price / Math.max(1, p.intervalCount || 1))
    .filter((v) => v > 0);
  // O que o usuário está perdendo AGORA, com os números reais dele. É o
  // argumento mais forte e o único que não depende de promessa.
  const [meusNumeros, setMeusNumeros] = useState<{ visits: number; followers: number } | null>(null);
  useEffect(() => {
    let cancelado = false;
    profileService
      .getStats()
      .then((d: { visits?: number; followers?: number }) => {
        if (cancelado) return;
        setMeusNumeros({ visits: Number(d?.visits ?? 0), followers: Number(d?.followers ?? 0) });
      })
      .catch(() => undefined);
    return () => { cancelado = true; };
  }, []);

  const headlinePrice = monthlyPrices.length ? Math.min(...monthlyPrices) : 9.9;
  const headlinePriceLabel = headlinePrice.toFixed(2).replace('.', ',');

  // Preço de lançamento: o valor de hoje é promocional e vai SUBIR para
  // `futurePrice` (definido pelo admin). O texto fala do futuro — "depois
  // passa a" — e não de um preço anterior que nunca foi cobrado.
  const planoDoDestaque = paidPlans.find(
    (p) => p.price / Math.max(1, p.intervalCount || 1) === headlinePrice
  ) as (typeof paidPlans)[number] & { futurePrice?: number | null };
  const precoFuturo = Number(planoDoDestaque?.futurePrice ?? 0);
  const ehLancamento = precoFuturo > headlinePrice;
  const precoFuturoLabel = precoFuturo.toFixed(2).replace('.', ',');
  const economiaPercent = ehLancamento ? Math.round((1 - headlinePrice / precoFuturo) * 100) : 0;

  // Custo por dia — mesmo preço, enquadramento menor. Conta real, não promessa.
  const porDia = headlinePrice / 30;
  const porDiaLabel = porDia.toFixed(2).replace('.', ',');
  // Portugal: o valor em euro ao lado, só como referência (a cobrança é em real).
  const euroDoDestaque = (planoDoDestaque as { euroAprox?: number } | undefined)?.euroAprox;

  // Premium ATIVO = pago e ainda não vencido. Um assinante vencido (is_premium=1
  // mas licença expirada) deixa de ser "ativo" → mostra "Regularize", não "Você já é Premium".
  const isPremiumActive = !!user?.isPremium && hasPremiumAccess(user);
  // Até quando o acesso vale (dias grátis ou assinatura) e se a assinatura venceu.
  const situacao = situacaoDoAcesso(user as any);

  // Mulher: tudo liberado, sem assinatura (desde 11/10/2026).
  if (String(user?.gender || '') === 'Mulher') {
    return (
      <div className="mx-auto w-full max-w-md space-y-4 pb-10 pt-6 text-center">
        <Badge className="bg-gradient-primary gap-1"><Crown className="h-3 w-3" /> Premium liberado</Badge>
        <h1 className="text-2xl font-bold">Para você, é grátis</h1>
        <p className="text-muted-foreground">
          No NoSigilo, mulher verificada tem todo o acesso Premium liberado, sem assinatura e sem prazo:
          mensagens, radar, vídeos, eventos e grupos.
        </p>
        <div className="text-left"><VerificacaoPerfil /></div>
        <Button className="w-full bg-gradient-primary" onClick={() => window.location.assign('/feed')}>Ir para o feed</Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto w-full space-y-6 pb-10">

      {/* Header */}
      <div className="text-center space-y-2 pt-2">
        <Badge className="bg-gradient-primary gap-1">
          <Crown className="w-3 h-3" /> Premium
        </Badge>
        <h1 className="text-2xl font-bold">
          {isPremiumActive ? 'Renove seu NoSigilo Premium' : TITULO_DA_CASA[motivoDaCasa] ?? 'Assine o NoSigilo Premium'}
        </h1>
        <p className="text-sm text-muted-foreground">Converse, veja os vídeos e use o Radar</p>
      </div>

      {/* Destaque de preço — "custa somente R$ 9,90" */}
      {!isLoading && subscriptionsEnabled === true && (
        <button type="button" onClick={pagarPeloPreco} className="block w-full rounded-2xl border-2 border-gold/40 bg-card px-5 py-4 text-center transition-transform active:scale-[0.98]">
          {ehLancamento ? (
            <span className="mb-1.5 inline-block rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
              Desconto de {economiaPercent}%
            </span>
          ) : null}

          <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Acesso completo por apenas
          </span>

          <span className="block mt-0.5 text-4xl font-extrabold text-foreground">
            R$ {headlinePriceLabel}
            <span className="text-base font-medium text-muted-foreground">/mês</span>
          </span>
          {euroDoDestaque ? (
            <span className="block text-sm font-semibold text-muted-foreground">
              ≈ €{euroDoDestaque.toFixed(2).replace('.', ',')} por mês · cobrado em reais no cartão
            </span>
          ) : null}

          {ehLancamento ? (
            <span className="block mt-1.5 text-sm font-semibold text-foreground">
              O valor vai passar a{' '}
              <span className="text-muted-foreground line-through">R$ {precoFuturoLabel}</span>
              {' '}— aproveite enquanto está com desconto.
            </span>
          ) : null}

          <span className="block mt-1 text-sm font-medium text-brand-pink">
            Dá R$ {porDiaLabel} por dia — cancele quando quiser, sem fidelidade.
          </span>
          <span className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-white">
            {isPremiumActive ? 'Renovar agora' : 'Assinar agora'}
          </span>
        </button>
      )}

      {!isLoading && subscriptionsEnabled === true && anual && !checkoutResult && (
        <OfertaAnual oferta={anual} gerando={isCheckingOut && cobrancaAnual} onEscolher={levarAnual} />
      )}

      {/* Perda concreta: quantas pessoas já demonstraram interesse e o usuário
          não consegue ver. Só aparece se os números forem reais e > 0. */}
      {!isLoading && !isPremiumActive && subscriptionsEnabled === true && meusNumeros
        && (meusNumeros.visits > 0 || meusNumeros.followers > 0) && (
        <div className="mt-3 rounded-2xl border border-primary/25 bg-primary/5 px-5 py-4">
          <p className="text-sm font-semibold text-foreground">
            {meusNumeros.visits > 0 && meusNumeros.followers > 0
              ? `${meusNumeros.visits} ${meusNumeros.visits === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil e ${meusNumeros.followers} ${meusNumeros.followers === 1 ? 'te curtiu' : 'te curtiram'}.`
              : meusNumeros.visits > 0
                ? `${meusNumeros.visits} ${meusNumeros.visits === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil.`
                : `${meusNumeros.followers} ${meusNumeros.followers === 1 ? 'pessoa te curtiu' : 'pessoas te curtiram'}.`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Você ainda não pode ver quem são. Assine e comece a conversar com elas hoje.
          </p>
        </div>
      )}

      {/* Quem não está com a assinatura paga em dia: até quando pode usar e se
          a assinatura venceu (antes a página não dizia nada disso). */}
      {!isLoading && !isPremiumActive && situacao && (
        <Card className={cn('p-4', situacao.tipo === 'vencido' ? 'border-destructive/40 bg-destructive/5' : 'border-emerald-500/30 bg-emerald-500/5')}>
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Seu acesso</p>
          {situacao.tipo === 'vencido' ? (
            <p className="mt-1 text-base font-bold text-destructive">
              Vencido desde {situacao.ate ? dataCurta(situacao.ate) : '—'}. Assine abaixo para voltar a usar tudo.
            </p>
          ) : (
            <p className="mt-1 text-base">
              <b>Premium liberado até {situacao.ate ? dataCurta(situacao.ate) : '—'}</b>
              {' '}({situacao.dias === 1 ? 'falta 1 dia' : `faltam ${situacao.dias} dias`})
              {situacao.tipo === 'gratis' ? ' — são dias grátis (do cadastro ou ganhos com convites, pontos e prêmios).' : '.'}
            </p>
          )}
          {situacao.assinaturaVencidaEm && situacao.tipo !== 'vencido' && (
            <p className="mt-1 text-sm text-muted-foreground">
              Sua assinatura paga venceu em {dataCurta(situacao.assinaturaVencidaEm)}. Para continuar depois dos dias grátis, assine abaixo.
            </p>
          )}
        </Card>
      )}

      {/* Status premium ativo — pode renovar/estender mesmo já sendo Premium */}
      {!isLoading && isPremiumActive && (
        <Card className="border-gold/40 bg-gold/10 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gold/20 text-2xl">👑</div>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Você já é Premium!</p>
              <p className="text-xs text-muted-foreground">
                {user?.hubLicenseEndAt
                  ? <>Ativo até <strong>{new Date(user.hubLicenseEndAt).toLocaleDateString('pt-BR')}</strong>. Renove a qualquer momento para estender.</>
                  : 'Aproveite todos os recursos. Você pode renovar quando quiser.'}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate('/feed')} className="shrink-0 gap-1">
              Feed <ArrowRight className="w-4 h-4" />
            </Button>
          </div>

          {hubSubscriptionId && !showCancelConfirm && (
            <button
              type="button"
              onClick={() => setShowCancelConfirm(true)}
              className="mt-3 text-xs text-muted-foreground underline underline-offset-2 hover:text-destructive"
            >
              Cancelar cobrança automática no cartão
            </button>
          )}

          {hubSubscriptionId && showCancelConfirm && (
            <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 space-y-2">
              <p className="text-xs text-foreground">
                Isso encerra a cobrança automática mensal no seu cartão. Você continua Premium até o fim do período já pago.
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleCancelSubscription}
                  disabled={isCanceling}
                  className="flex-1"
                >
                  {isCanceling ? 'Cancelando…' : 'Confirmar cancelamento'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowCancelConfirm(false)} disabled={isCanceling}>
                  Voltar
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Banner */}
      {hubBanner && (
        <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">{hubBanner}</div>
      )}

      {isLoading && (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )}

      {!isLoading && subscriptionsEnabled === false && (
        <Card className="border-emerald-300/60 bg-emerald-50/80 p-6 text-center">
          <Badge className="mb-3 bg-emerald-600 text-white">Acesso livre</Badge>
          <p className="text-sm text-emerald-700">As assinaturas estão desativadas no momento. Todos têm acesso premium gratuito.</p>
        </Card>
      )}

      {!isLoading && subscriptionsEnabled === true && (
        <>
          {/* ── PIX Card (shown after generating) ────────────────────────── */}
          {checkoutResult && (
            <div ref={pixCardRef} className="scroll-mt-20">
              <Card className={cn(
                'p-5 border-2',
                isPaid ? 'border-emerald-400/60 bg-emerald-50/60' : 'border-primary/30 bg-primary/5'
              )}>
                {isPaid ? (
                  <div className="flex flex-col items-center gap-3 py-4 text-center">
                    <CheckCircle2 className="w-16 h-16 text-emerald-500" />
                    <div>
                      <h2 className="text-xl font-bold text-emerald-700">Pagamento confirmado!</h2>
                      <p className="text-sm text-muted-foreground mt-1">Sua assinatura está sendo ativada. Atualize a página em instantes.</p>
                    </div>
                    <Button onClick={() => void refreshPaymentStatus()} disabled={isRefreshingStatus} className="gap-2 bg-emerald-600 hover:bg-emerald-700">
                      <RefreshCw className={cn('w-4 h-4', isRefreshingStatus && 'animate-spin')} />
                      Ativar minha conta
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 mb-4">
                      <Badge className="bg-gradient-primary">
                        {checkoutBillingType === 'CREDIT_CARD' ? 'Assinatura no cartão' : checkoutBillingType === 'BOLETO' ? 'Pague com Boleto' : 'Pague com PIX'}
                      </Badge>
                      <span className="text-sm text-muted-foreground">
                        {checkoutBillingType === 'CREDIT_CARD' ? 'Cobrança automática todo mês' : 'Aprovação em segundos'}
                      </span>
                    </div>

                    {cobrancaAnual && anual && (
                      <p className="mb-3 text-base font-bold">12 meses de Premium · R$ {(anual.precoCents / 100).toFixed(2).replace('.', ',')}</p>
                    )}
                    <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                      {/* Left: code + buttons */}
                      <div className="space-y-3">
                        {hasPixCode && (
                          <div className="rounded-xl border bg-background p-3 text-xs break-all leading-relaxed max-h-28 overflow-y-auto">
                            {pixCodeValue}
                          </div>
                        )}
                        {useHostedCheckout && (
                          <Button
                            onClick={() => { window.location.href = hostedCheckoutUrl; }}
                            className="w-full gap-2 h-12 text-base font-bold bg-emerald-600 text-white hover:opacity-90 shadow-lg shadow-emerald-500/30"
                          >
                            <ExternalLink className="w-5 h-5" /> {hostedCheckoutLabel}
                          </Button>
                        )}
                        {boletoDirectUrl && (
                          <a
                            href={boletoDirectUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-center gap-2 w-full h-12 rounded-md text-base font-bold bg-emerald-600 text-white hover:opacity-90 shadow-lg shadow-emerald-500/30"
                          >
                            <FileText className="w-5 h-5" /> Abrir boleto
                          </a>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {hasPixCode && (
                            <Button onClick={copyPix} className="gap-2 bg-gradient-primary flex-1 sm:flex-none">
                              <Copy className="w-4 h-4" /> Copiar código PIX
                            </Button>
                          )}
                          <Button variant="outline" onClick={() => void refreshPaymentStatus()} disabled={isRefreshingStatus} className="gap-2 flex-1 sm:flex-none">
                            <RefreshCw className={cn('w-4 h-4', isRefreshingStatus && 'animate-spin')} />
                            {isRefreshingStatus ? 'Verificando...' : checkoutBillingType === 'CREDIT_CARD' ? 'Verificar status' : 'Já paguei'}
                          </Button>
                        </div>
                        {!useHostedCheckout && !boletoDirectUrl && checkoutResult.checkoutUrl && (
                          <a href={checkoutResult.checkoutUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-brand-pink hover:underline">
                            <ExternalLink className="w-3 h-3" /> Abrir página de checkout
                          </a>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {checkoutBillingType === 'CREDIT_CARD'
                            ? `Clique em "${hostedCheckoutLabel}" para cadastrar o cartão. A partir daí a cobrança é automática todo mês, sem precisar gerar nada de novo.`
                            : boletoDirectUrl
                              ? 'Clique em "Abrir boleto" para visualizar, imprimir ou copiar o código de barras.'
                              : useHostedCheckout
                                ? `Clique em "${hostedCheckoutLabel}" para abrir a página segura de pagamento. Depois volte aqui e clique em "Já paguei".`
                                : 'Abra o app do seu banco → Pix → Pagar → Cole o código ou escaneie o QR Code.'}
                        </p>
                      </div>

                      {/* Right: QR Code — oculto no checkout hospedado (sem QR inline) */}
                      {!useHostedCheckout && !boletoDirectUrl && (
                        <div className="flex items-center justify-center sm:justify-end">
                          {qrImageSrc ? (
                            <img src={qrImageSrc} alt="QR Code PIX" className="w-40 h-40 rounded-xl border bg-white object-contain p-1" />
                          ) : (
                            <div className="w-40 h-40 rounded-xl border bg-background flex flex-col items-center justify-center gap-2 text-muted-foreground">
                              <QrCode className="w-10 h-10" />
                              <span className="text-xs text-center">QR indisponível</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}

          {/* ── Checkout form ────────────────────────────────────────────── */}
          {!checkoutResult && (
            <Card ref={formRef} className="scroll-mt-20 p-6 border-2 border-primary/20 space-y-5">
              <div className="space-y-1">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Crown className="w-5 h-5 text-gold" /> Assine o Premium
                </h2>
                <p className="text-sm text-muted-foreground">Escolha a forma de pagamento para continuar.</p>
              </div>

              <EscolhaDoPagamento escolhido={billingMethod} gerando={isCheckingOut} semBoleto={user?.dePortugal} tokensNoCartao={TOKENS_CARTAO} onEscolher={escolherMetodo} />
              {billingMethod === 'CREDIT_CARD' && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Repeat className="w-3.5 h-3.5" /> Cartão salvo com cobrança automática mensal — cancele quando quiser.
                </p>
              )}
              <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium">
                Ganhe <strong>{TOKENS_ASSINATURA} tokens</strong> a cada pagamento: agora e em toda renovação.
              </p>
              {billingMethod === 'CREDIT_CARD' ? (
                <p className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-300">
                  Pagando no cartão você ganha <strong>{TOKENS_CARTAO} tokens</strong> no primeiro pagamento — e nunca mais precisa lembrar de renovar.
                </p>
              ) : billingMethod === 'PIX' ? (
                <button
                  type="button"
                  onClick={() => escolherMetodo('CREDIT_CARD')}
                  className="w-full rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-left text-xs text-violet-300"
                >
                  O Pix não renova sozinho: todo mês você precisa pagar de novo. No cartão renova automático e você ganha <strong>{TOKENS_CARTAO} tokens</strong>. <span className="underline">Trocar para cartão</span>
                </button>
              ) : null}

              {/* Plan selector */}
              {paidPlans.length > 1 && (
                <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${paidPlans.length}, 1fr)` }}>
                  {paidPlans.map((plan) => {
                    const isRec = (plan.intervalCount || 1) >= 12;
                    const sel = selectedPlanId === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={cn(
                          'relative rounded-2xl border-2 p-4 text-left transition-all',
                          sel ? 'border-primary bg-primary/10 shadow-glow' : 'border-border hover:border-primary/50 bg-background'
                        )}
                      >
                        {isRec && (
                          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                            Melhor valor
                          </span>
                        )}
                        <p className="font-semibold text-sm">{plan.name}</p>
                        <p className="text-2xl font-bold mt-1">
                          R$ {plan.price.toFixed(2).replace('.', ',')}
                          <span className="text-xs font-normal text-muted-foreground">/{plan.interval}</span>
                          {plan.euroAprox ? <span className="block text-xs font-normal text-muted-foreground">≈ €{plan.euroAprox.toFixed(2).replace('.', ',')}</span> : null}
                        </p>
                        {sel && <div className="absolute top-3 right-3 h-2 w-2 rounded-full bg-primary" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Single plan display */}
              {paidPlans.length === 1 && selectedPlan && (
                <div className="flex items-center justify-between rounded-2xl border-2 border-primary bg-primary/10 px-5 py-4">
                  <div>
                    <p className="font-semibold">{selectedPlan.name}</p>
                    <p className="text-xs text-muted-foreground">{selectedPlan.description || 'Acesso premium completo'}</p>
                  </div>
                  <div className="text-right">
                    <p className="whitespace-nowrap text-2xl font-bold">R$ {selectedPlan.price.toFixed(2).replace('.', ',')}</p>
                    <p className="text-xs text-muted-foreground">/{selectedPlan.interval}</p>
                    {selectedPlan.euroAprox ? <span className="block text-xs font-normal text-muted-foreground">≈ €{selectedPlan.euroAprox.toFixed(2).replace('.', ',')}</span> : null}
                  </div>
                </div>
              )}

              {/* Billing fields */}
              <div className="grid sm:grid-cols-2 gap-4">
                {nomeObrigatorio && (
                  <div className="space-y-1.5">
                    <Label htmlFor="billingLegalName">Nome completo</Label>
                    <Input
                      id="billingLegalName"
                      placeholder="Como no documento"
                      value={billingLegalName}
                      onChange={(e) => setBillingLegalName(e.target.value)}
                    />
                  </div>
                )}
                {documentoObrigatorio && (
                  <div className="space-y-1.5">
                    <Label htmlFor="billingDocument">CPF ou CNPJ</Label>
                    <Input
                      id="billingDocument"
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

              {/* Só depois de escolher: confirma o plano, os dados que faltam ou tenta de novo. */}
              {billingMethod && (
              <Button
                className="w-full py-6 text-base font-bold bg-primary hover:opacity-90 shadow-glow gap-2"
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
              )}
            </Card>
          )}

          {/* A cobrança aberta nunca prende: a outra forma fica à mão. */}
          {checkoutResult && !isPaid && (
            <div className="space-y-2">
              {cobrancaAnual && (
                <Button variant="outline" className="h-12 w-full gap-2 border-primary/50 text-base font-bold" disabled={isCheckingOut} onClick={() => escolherMetodo('PIX')}>
                  <QrCode className="h-5 w-5" /> Prefiro 1 mês por R$ {headlinePriceLabel}
                </Button>
              )}
              <Button variant="outline" className="h-12 w-full gap-2 border-primary/50 text-base font-bold" disabled={isCheckingOut}
                onClick={() => escolherMetodo(checkoutBillingType === 'PIX' ? 'CREDIT_CARD' : 'PIX')}>
                {isCheckingOut ? <RefreshCw className="h-5 w-5 animate-spin" /> : checkoutBillingType === 'PIX' ? <CreditCard className="h-5 w-5" /> : <QrCode className="h-5 w-5" />}
                {checkoutBillingType === 'PIX' ? 'Prefiro pagar com cartão' : 'Prefiro pagar com Pix'}
              </Button>
              <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => { setCheckoutResult(null); setBillingMethod(null); }}>
                Ver todas as formas de pagamento
              </Button>
            </div>
          )}

          {/* Benefits */}
          <div className="grid grid-cols-2 gap-3">
            {premiumBenefits.map((b) => (
              <div key={b.title} className="flex items-start gap-3 rounded-2xl border bg-card p-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <b.icon className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm">{b.title}</p>
                  <p className="text-xs text-muted-foreground leading-snug">{b.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Referral alternative */}
          {referralValidated !== null && (
            <div className="rounded-2xl border border-emerald-400/30 bg-card p-4 flex items-center gap-4">
              <Gift className="w-8 h-8 text-emerald-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm">Prefere de graça? Convide 3 amigos</p>
                <p className="text-xs text-muted-foreground">
                  {referralValidated >= 3 ? 'Meta atingida! Resgate seu prêmio.' : `${referralValidated}/3 validados — faltam ${3 - referralValidated}`}
                </p>
              </div>
              <Button variant="outline" size="sm" className="shrink-0 border-emerald-400/40 text-emerald-600 hover:bg-emerald-500/10" onClick={() => navigate('/invites')}>
                <Users className="w-3.5 h-3.5 mr-1" />
                {referralValidated >= 3 ? 'Resgatar' : 'Convidar'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
