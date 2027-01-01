const DIA_MS = 86_400_000;
type QuemChega = { createdAt?: string | null } | null | undefined;

/** Contas com menos de N dias. Sem a data (sessão antiga guardada no aparelho), vale a tela de sempre. */
function contaCom(user: QuemChega, dias: number, agoraMs: number) {
  const criada = Date.parse(String(user?.createdAt || ''));
  return Number.isFinite(criada) && agoraMs - criada < dias * DIA_MS;
}

/** Três primeiros dias: Feed só com stories, gente perto e publicações. */
export const acabouDeChegar = (user: QuemChega, agoraMs = Date.now()) => contaCom(user, 3, agoraMs);

/**
 * O Feed está limpo agora? Com outra aba ou uma distância escolhida, volta o Feed inteiro.
 * "Minha região" é o padrão de todo mundo: não conta como escolha.
 */
export const feedLimpoPara = (user: QuemChega, aba: string, raioKm: number | null, agoraMs = Date.now()) =>
  acabouDeChegar(user, agoraMs) && aba === 'all' && raioKm === null;

/** Primeiras 24 horas: nem os avisos do topo (instalar, notificações, verificação) entram no Feed. */
export const primeiroDia = (user: QuemChega, agoraMs = Date.now()) => contaCom(user, 1, agoraMs);
