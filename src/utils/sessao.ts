// Sessão que não cai sozinha.
//
// Antes o token valia 7 dias contados do login e nada o renovava: até quem
// usava o site todo dia era deslogado uma vez por semana, e quem não lembrava
// a senha não voltava. Agora o servidor dá um prazo longo e o app renova
// quando abre ou volta para a frente (o PWA passa dias sem recarregar).
import apiClient from '@/utils/apiClient';

const DIA_S = 24 * 60 * 60;

type DadosDoToken = { iat?: number; exp?: number; admin?: boolean };

export function lerToken(token: string | null): DadosDoToken | null {
  try {
    const parte = String(token || '').split('.')[1];
    if (!parte) return null;
    const b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='))) as DadosDoToken;
  } catch {
    return null;
  }
}

/** Admin fica de fora: a conta dele volta a pedir o autenticador a cada 7 dias. */
export function precisaRenovar(token: string | null, agoraMs = Date.now()): boolean {
  const d = lerToken(token);
  if (!d?.iat || !d.exp || d.admin) return false;
  const agora = agoraMs / 1000;
  if (agora >= d.exp) return false;
  const prazoAntigo = d.exp - d.iat < 30 * DIA_S; // token de 7 dias: troca já na primeira abertura
  return prazoAntigo || agora - d.iat > DIA_S;
}

let renovando = false;

export async function renovarSessao(): Promise<void> {
  if (renovando) return;
  const token = localStorage.getItem('token');
  if (!precisaRenovar(token)) return;
  renovando = true;
  try {
    const { data } = await apiClient.post('/auth/refresh');
    // Só troca se a pessoa não saiu nem entrou em outra conta enquanto isso.
    if (data?.token && localStorage.getItem('token') === token) localStorage.setItem('token', String(data.token));
  } catch {
    /* sem rede: o token atual continua valendo e tentamos na próxima abertura */
  } finally {
    renovando = false;
  }
}

/** App instalado: pede ao aparelho para não apagar os dados do site quando faltar espaço. */
export function protegerDadosDoApp(): void {
  try {
    const instalado = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    if (instalado) void navigator.storage?.persist?.().catch(() => undefined);
  } catch { /* aparelho sem suporte */ }
}
