// Lembra como a pessoa entrou da última vez, para o login ficar pronto.
// A senha NUNCA é guardada aqui: quem guarda é o cofre do celular/navegador
// (Google, iCloud…), protegido pela digital ou pelo bloqueio do aparelho.
const CHAVE = 'nosigilo:ultimo-acesso';

export type UltimoAcesso = { metodo: 'senha' | 'google'; email?: string };

export function lerUltimoAcesso(): UltimoAcesso | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (v?.metodo !== 'senha' && v?.metodo !== 'google') return null;
    return { metodo: v.metodo, ...(typeof v.email === 'string' && v.email ? { email: v.email } : {}) };
  } catch {
    return null;
  }
}

export function guardarUltimoAcesso(acesso: UltimoAcesso): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(acesso)); } catch { /* sem armazenamento */ }
}

export function esquecerUltimoAcesso(): void {
  try { localStorage.removeItem(CHAVE); } catch { /* ignora */ }
}

/** Oferece salvar a senha no cofre do aparelho (Android/Chrome). O iPhone oferece sozinho pelo formulário. */
export async function oferecerSalvarSenha(email: string, senha: string): Promise<void> {
  try {
    const Credencial = (window as any).PasswordCredential;
    if (!Credencial || !email || !senha) return;
    await navigator.credentials.store(new Credencial({ id: email, password: senha, name: email }));
  } catch { /* a pessoa recusou ou o aparelho não suporta */ }
}
