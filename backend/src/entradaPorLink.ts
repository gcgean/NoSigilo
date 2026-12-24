// "Entrar com um toque" (23/12/2026, pedido do dono). Até esse dia a sessão
// caía a cada 7 dias, e quem sumiu encontra a tela de senha ao voltar. O link do
// e-mail entra direto, com o mesmo poder que o "Esqueceu a senha?" já dá a quem
// tem acesso ao e-mail. Vale uma vez, vence em 3 dias, e fica de fora quem é
// admin ou usa verificação em duas etapas.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { queryOne, run, type DbHandle } from './db.js';

export const LINK_VALE_DIAS = 3;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export function podeEntrarPorLink(u: any): boolean {
  return !!u && Number(u.is_admin || 0) !== 1 && Number(u.two_factor_email || 0) !== 1
    && Number(u.is_banned || 0) !== 1 && Number(u.is_deactivated || 0) !== 1 && !u.deleted_at;
}

/** Só caminho interno: o link nunca leva para fora do site. */
export function caminhoInterno(caminho: string): string {
  return /^\/(?![/\\])[\w\-/?=&]*$/.test(caminho) ? caminho : '/feed';
}

/** Endereço do botão. Null para quem não pode entrar por link (recebe o endereço comum). */
export async function criarLinkDeEntrada(
  db: DbHandle,
  opcoes: { userId: string; campanha: string; siteUrl: string; caminho: string }
): Promise<string | null> {
  const u = await queryOne(db, 'SELECT is_admin, two_factor_email, is_banned, is_deactivated, deleted_at FROM users WHERE id = ?', [opcoes.userId]);
  if (!podeEntrarPorLink(u)) return null;
  const token = randomBytes(32).toString('base64url');
  const agora = Date.now();
  await run(
    db,
    'INSERT INTO login_links (id, user_id, token_hash, campanha, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    [randomUUID(), opcoes.userId, hash(token), opcoes.campanha, new Date(agora).toISOString(), new Date(agora + LINK_VALE_DIAS * 86_400_000).toISOString()]
  );
  // Depois do "#": essa parte não vai para o servidor nem para os registros de acesso.
  return `${opcoes.siteUrl.replace(/\/$/, '')}/entrar#t=${token}&ir=${encodeURIComponent(caminhoInterno(opcoes.caminho))}`;
}

/** Gasta o link e devolve a conta. Null = inválido, vencido, já usado ou conta que não pode. */
export async function usarLinkDeEntrada(db: DbHandle, token: string): Promise<any | null> {
  if (!TOKEN.test(token)) return null;
  const agora = new Date().toISOString();
  // O UPDATE com a condição garante uma vez só, mesmo com dois toques ao mesmo tempo.
  const usoId = randomUUID();
  await run(db, 'UPDATE login_links SET used_at = ?, uso_id = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?', [agora, usoId, hash(token), agora]);
  const link = await queryOne(db, 'SELECT user_id, created_at FROM login_links WHERE uso_id = ?', [usoId]);
  if (!link) return null;
  const conta = await queryOne(db, 'SELECT * FROM users WHERE id = ?', [String(link.user_id)]);
  if (!podeEntrarPorLink(conta)) return null;
  // Trocou a senha depois que o e-mail saiu: o link antigo não vale mais.
  if (conta.tokens_validos_desde && String(link.created_at) < String(conta.tokens_validos_desde)) return null;
  return conta;
}
