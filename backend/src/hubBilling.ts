type HubConfig = {
  baseUrl: string;
  apiKey: string;
  adminEmail: string;
  adminPassword: string;
  productId: string;
};

export type HubResolveAccessResult = {
  customerId: string;
  productId: string;
  licenseId: string | null;
  accessStatus: 'trial' | 'licensed' | 'blocked' | 'no_license';
  trialStartedAt: string | null;
  trialEndAt: string | null;
  licenseEndAt: string | null;
  daysLeft: number | null;
  reason: string;
  features: Record<string, unknown> | null;
  canAccess: boolean;
  banner: string | null;
  /** Plano da licença atual (o Hub manda quando a licença é paga). */
  planCode?: string | null;
};

export type HubPlan = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  amount: number;
  currency: string;
  intervalUnit: string;
  intervalCount: number;
  status: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type HubCheckoutResult = {
  chargeId: string | null;
  externalChargeId: string | null;
  status: string | null;
  checkoutUrl: string | null;
  pixCode: string | null;
  pixQrCode: string | null;
  pixPayload: string | null;
  boletoUrl: string | null;
  amount: number | null;
  currency: string | null;
  dueDate: string | null;
};

export type HubRecurringCheckoutResult = {
  externalSubscriptionId: string | null;
  checkoutUrl: string | null;
  initPoint?: string | null;
  cycle?: string | null;
  nextDueDate: string | null;
};

type AdminTokenCache = {
  token: string;
  expiresAt: number;
};

let cachedAdminToken: AdminTokenCache | null = null;

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

function normalizeBaseUrl(baseUrl: string) {
  const trimmed = trimTrailingSlash(baseUrl.trim());
  if (/\/api\/v1$/i.test(trimmed)) return trimmed;
  if (/\/api$/i.test(trimmed)) return `${trimmed}/v1`;
  return `${trimmed}/api/v1`;
}

function buildUrl(config: HubConfig, pathname: string, params?: Record<string, string | number | boolean | undefined | null>) {
  const url = new URL(`${normalizeBaseUrl(config.baseUrl)}${pathname}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseErrorResponse(response: Response) {
  const text = await response.text();
  try {
    const data = JSON.parse(text);
    return data?.message || data?.error || text || `Hub Billing error ${response.status}`;
  } catch {
    return text || `Hub Billing error ${response.status}`;
  }
}

async function requestJson<T>(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  if (!response.ok) {
    const message = await parseErrorResponse(response);
    throw new Error(message);
  }
  return (await response.json()) as T;
}

function sanitizeDocument(document?: string | null) {
  const digits = String(document || '').replace(/\D/g, '');
  return digits || undefined;
}

export function isHubBillingEnabled(config: Partial<HubConfig>) {
  return !!(config.baseUrl && config.apiKey && config.adminEmail && config.adminPassword && config.productId);
}

async function getAdminToken(config: HubConfig) {
  const now = Date.now();
  if (cachedAdminToken && cachedAdminToken.expiresAt > now) {
    return cachedAdminToken.token;
  }

  const payload = await requestJson<{ accessToken?: string; token?: string }>(
    buildUrl(config, '/auth/login'),
    {
      method: 'POST',
      // A chave de integração vai junto: no Hub ela vale como segundo fator e
      // dispensa o código por e-mail do login de admin (16/11/2026).
      headers: { 'Content-Type': 'application/json', 'X-API-Key': config.apiKey },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    }
  );
  const token = payload.accessToken || payload.token;
  if (!token) {
    throw new Error('Hub Billing nao retornou accessToken');
  }
  cachedAdminToken = { token, expiresAt: now + 10 * 60 * 1000 };
  return token;
}

function apiKeyHeaders(config: HubConfig) {
  return {
    'X-API-Key': config.apiKey,
    'Content-Type': 'application/json',
  };
}

async function adminHeaders(config: HubConfig) {
  const token = await getAdminToken(config);
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function resolveHubAccess(
  config: HubConfig,
  data: { email: string; name: string; document?: string | null; personType?: 'PF' | 'PJ' | null }
) {
  return requestJson<HubResolveAccessResult>(buildUrl(config, '/access/resolve'), {
    method: 'POST',
    headers: apiKeyHeaders(config),
    body: JSON.stringify({
      document: sanitizeDocument(data.document),
      personType: data.personType || undefined,
      productId: config.productId,
      name: data.name,
      email: data.email,
    }),
  });
}

export async function getHubAccessStatus(config: HubConfig, customerId: string) {
  return requestJson<HubResolveAccessResult>(
    buildUrl(config, '/access/status', { customerId, productId: config.productId }),
    { method: 'GET', headers: { 'X-API-Key': config.apiKey } }
  );
}

export async function listHubPlans(config: HubConfig) {
  return requestJson<HubPlan[]>(
    buildUrl(config, `/access/products/${config.productId}/plans`, { includeArchived: false }),
    { method: 'GET', headers: { 'X-API-Key': config.apiKey } }
  );
}

export type HubPaymentMethod = {
  method: 'PIX' | 'CREDIT_CARD' | 'BOLETO';
  gateway: string;
  documentRequired: boolean;
  // Hub antigo não manda: nesse caso vale o mesmo que documentRequired.
  nameRequired?: boolean;
};

/**
 * Quais formas de pagamento o produto aceita e em quais delas o gateway que vai
 * processar exige CPF/CNPJ do pagador. É o Hub quem sabe a rota (ela muda por
 * produto e por método), então a tela não pode chutar: pedir documento onde não
 * é preciso impede de vender para quem não tem CPF.
 */
export async function listHubPaymentMethods(config: HubConfig) {
  return requestJson<HubPaymentMethod[]>(
    buildUrl(config, `/access/products/${config.productId}/payment-methods`),
    { method: 'GET', headers: { 'X-API-Key': config.apiKey } }
  );
}

export async function upsertHubCustomer(
  config: HubConfig,
  data: {
    email: string;
    legalName: string;
    document?: string | null;
    personType?: 'PF' | 'PJ' | null;
    phone?: string | null;
    addressZip?: string | null;
    addressStreet?: string | null;
    addressNumber?: string | null;
    addressDistrict?: string | null;
    addressCity?: string | null;
    addressState?: string | null;
  }
) {
  return requestJson<{ exists: boolean; source: string; customerId: string }>(
    buildUrl(config, '/access/customers/upsert'),
    {
      method: 'POST',
      headers: {
        ...apiKeyHeaders(config),
        'Idempotency-Key': `nosigilo:${data.email.toLowerCase()}:${config.productId}`,
      },
      body: JSON.stringify({
        personType: data.personType || 'PF',
        document: sanitizeDocument(data.document),
        legalName: data.legalName,
        email: data.email,
        phone: data.phone || undefined,
        addressZip: data.addressZip || undefined,
        addressStreet: data.addressStreet || undefined,
        addressNumber: data.addressNumber || undefined,
        addressDistrict: data.addressDistrict || undefined,
        addressCity: data.addressCity || undefined,
        addressState: data.addressState || undefined,
      }),
    }
  );
}

export async function getHubSubscriptionAnalytics(config: HubConfig) {
  return requestJson<unknown>(
    buildUrl(config, '/admin/subscription-analytics', { productId: config.productId }),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

// Pagamentos confirmados por forma de pagamento (Pix, cartão, boleto).
export async function getHubPaymentMethods(config: HubConfig, since?: string | null) {
  return requestJson<unknown>(
    buildUrl(config, '/admin/payment-methods', { productId: config.productId, ...(since ? { since } : {}) }),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

// Pagamentos confirmados, um por linha (id do cliente no Hub e/ou e-mail).
export type HubLedgerItem = { metodo: string; customerId: string | null; email: string | null; valorCents: number; pagoEm: string };
export async function getHubPaymentsLedger(config: HubConfig) {
  return requestJson<{ itens: HubLedgerItem[]; cartaoErro: string | null; geradoEm: string }>(
    buildUrl(config, '/admin/payments-ledger', { productId: config.productId }),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

export type HubFalhaPagamento = {
  tipo: 'cartao_recusado' | 'renovacao_recusada' | 'cartao_desistiu' | 'pix_nao_pago' | string;
  em: string;
  email: string | null;
  customerId: string | null;
  valorCents: number;
  detalhe: string | null;
};

/** Pagamentos não aprovados no intervalo (cartão recusado, desistência, Pix não pago). */
export async function getHubPaymentFailures(config: HubConfig, since: string, until?: string) {
  return requestJson<{ desde: string; ate: string; totais: Record<string, number>; itens: HubFalhaPagamento[] }>(
    buildUrl(config, '/admin/payment-failures', { productId: config.productId, since, ...(until ? { until } : {}) }),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

export type HubDailySummary = {
  date: string; // 'YYYY-MM-DD', dia coberto pelo resumo
  newSubscribers: number; // clientes cujo PRIMEIRO pagamento foi nesse dia
  revenueTodayCents: number; // total pago nesse dia
  revenueMonthToDateCents: number; // acumulado do mes (1º dia do mes ate esse dia, inclusive)
};

export async function getHubDailySummary(config: HubConfig, date: string) {
  return requestJson<HubDailySummary>(
    buildUrl(config, '/admin/daily-summary', { productId: config.productId, date }),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

export async function createHubOrder(
  config: HubConfig,
  data: { customerId: string; planId: string; contractedAmount: number }
) {
  return requestJson<{ id?: string; orderId?: string }>(buildUrl(config, '/orders'), {
    method: 'POST',
    headers: await adminHeaders(config),
    body: JSON.stringify({
      customerId: data.customerId,
      productId: config.productId,
      planId: data.planId,
      contractedAmount: data.contractedAmount,
    }),
  });
}

export async function createHubSubscription(
  config: HubConfig,
  data: { customerId: string; planId: string; contractedAmount: number }
) {
  return requestJson<{ id?: string; subscriptionId?: string }>(buildUrl(config, '/subscriptions'), {
    method: 'POST',
    headers: await adminHeaders(config),
    body: JSON.stringify({
      customerId: data.customerId,
      productId: config.productId,
      planId: data.planId,
      contractedAmount: data.contractedAmount,
    }),
  });
}

export async function createHubRecurringCheckout(
  config: HubConfig,
  data: { subscriptionId: string; returnUrl?: string | null }
) {
  // Cria checkout de cartão com cobrança recorrente nativa do gateway (Stripe
  // Subscriptions): o cliente cadastra o cartão uma vez e o próprio gateway
  // cobra automaticamente todo ciclo, sem precisar gerar um novo link.
  return requestJson<HubRecurringCheckoutResult>(buildUrl(config, `/subscriptions/${data.subscriptionId}/recurring-checkout`), {
    method: 'POST',
    headers: await adminHeaders(config),
    body: JSON.stringify({
      ...(data.returnUrl ? { returnUrl: data.returnUrl } : {}),
    }),
  });
}

export async function getHubSubscriptionsByCustomer(config: HubConfig, customerId: string) {
  return requestJson<Array<{ id: string; productId: string; status: string }>>(
    buildUrl(config, `/subscriptions/customer/${customerId}`),
    { method: 'GET', headers: await adminHeaders(config) }
  );
}

export async function cancelHubSubscription(
  config: HubConfig,
  data: { subscriptionId: string; reason: string }
) {
  return requestJson<unknown>(buildUrl(config, `/subscriptions/${data.subscriptionId}/cancel`), {
    method: 'PATCH',
    headers: await adminHeaders(config),
    body: JSON.stringify({ reason: data.reason, immediate: false }),
  });
}

export async function createHubCheckout(
  config: HubConfig,
  data: {
    orderId: string;
    billingType?: 'PIX' | 'BOLETO' | 'CREDIT_CARD';
    payerName?: string | null;
    payerDocument?: string | null;
    returnUrl?: string | null;
  }
) {
  // The deployed Hub checkout currently rejects payerName/payerDocument.
  // Send only the billing type and let the Hub resolve payer data server-side.
  // returnUrl controla para onde o cliente volta após pagar em gateways de
  // checkout hospedado (ex: LivePix) — precisa apontar para o próprio NoSigilo.
  return requestJson<HubCheckoutResult>(buildUrl(config, `/orders/${data.orderId}/checkout`), {
    method: 'POST',
    headers: await adminHeaders(config),
    body: JSON.stringify({
      billingType: data.billingType || 'PIX',
      ...(data.returnUrl ? { returnUrl: data.returnUrl } : {}),
    }),
  });
}
