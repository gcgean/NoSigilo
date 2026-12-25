// Uma janela automática por dia. Antes a pessoa abria o app e recebia até três, uma por
// cima da outra (fetiches, disponibilidade e reserva d'A Casa) antes de ver o Feed (25/12/2026).
//
// Fora da conta ficam as que o app precisa para funcionar (cidade, primeiros passos) e o
// convite "A Casa está aberta agora", que só vale naquela hora: ele abre, mas gasta a vez do dia.

type Janela = 'casa' | 'casa-ao-vivo' | 'disponibilidade' | 'perfil' | 'fim-de-semana' | 'radar';

const CHAVE = 'nosigilo:janela-do-dia';
const VEZ = 'nosigilo:casa-liberou-a-vez';
let memoria: string | null = null; // modo restrito: vale enquanto o app estiver aberto
let casaDecidiu = '';

const hoje = () => new Date().toDateString();

function dona(): string | null {
  let bruto = memoria;
  try { bruto = localStorage.getItem(CHAVE) ?? null; } catch { /* usa a memória */ }
  const [dia, nome] = (bruto ?? '').split('|');
  return dia === hoje() ? nome : null;
}

/** Pede a vez do dia. `false`: outra janela já apareceu hoje, esta fica para amanhã. */
export function abrirJanelaDoDia(nome: Janela): boolean {
  const atual = dona();
  if (atual && atual !== nome) return false;
  memoria = `${hoje()}|${nome}`;
  try { localStorage.setItem(CHAVE, memoria); } catch { /* fica na memória */ }
  return true;
}

/** Sexta e sábado (hora de Brasília) o convite d'A Casa tem a preferência. */
export function diaDeCasa(agora = new Date()): boolean {
  return ['Fri', 'Sat'].includes(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(agora));
}

/** O convite d'A Casa já abriu ou não vai abrir: quem esperava por ele pode seguir. */
export function casaLiberouAVez() {
  casaDecidiu = hoje();
  window.dispatchEvent(new CustomEvent(VEZ));
}

/** Chama `seguir` quando o convite d'A Casa decidir, ou depois de 10 s sem resposta. */
export function esperarACasa(seguir: () => void): () => void {
  if (!diaDeCasa() || casaDecidiu === hoje()) { seguir(); return () => undefined; }
  let feito = false;
  const ir = () => { if (feito) return; parar(); seguir(); };
  const t = window.setTimeout(ir, 10_000);
  const parar = () => { feito = true; window.clearTimeout(t); window.removeEventListener(VEZ, ir); };
  window.addEventListener(VEZ, ir);
  return parar;
}

/** Só para os testes: esquece o que foi decidido. */
export function esquecerJanelas() { memoria = null; casaDecidiu = ''; }

/** Falta o básico para o app combinar perfis. Fetiches são opcionais e ficam no perfil. */
export function faltaNoPerfil(user: { isAdmin?: boolean; birthDate?: string | null; lookingFor?: unknown[] | null } | null | undefined): boolean {
  return !!user && !user.isAdmin && (!user.birthDate || !user.lookingFor?.length);
}

const CHAVE_PERFIL = 'nosigilo:onboarding-done';
export const perguntaDoPerfilFeita = (userId: string) => { try { return localStorage.getItem(CHAVE_PERFIL) === userId; } catch { return false; } };
export const marcarPerguntaDoPerfil = (userId: string) => { try { localStorage.setItem(CHAVE_PERFIL, userId); } catch { /* ok */ } };

/** Sem cidade o app abre a tela que pede a cidade: nada por cima dela. */
export const temCidade = (user: { city?: string | null } | null | undefined) => String(user?.city ?? '').trim().length >= 3;
