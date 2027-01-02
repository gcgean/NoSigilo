/**
 * "Planos do fim de semana" (24/12/2026, pedido do dono). De quinta a domingo a pessoa
 * diz quando, com quem, o quê e até onde; só aparece quem combina dos dois lados.
 * "Topamos" fica em segredo até ser dos dois. Regras aqui, rotas em app.ts.
 */
import { createHash } from 'node:crypto';

export const DIAS_DO_PLANO = ['sexta', 'sabado', 'domingo'] as const;
export const COM_QUEM = ['casal', 'mulher', 'homem', 'trans'] as const;
export const O_QUE = ['conhecer', 'casa', 'intimo'] as const;
export const RAIOS_KM = [25, 50, 100, 200] as const;
export const LUGARES = ['bar', 'cafe', 'casa', 'motel', 'combinar'] as const;
export type Dia = (typeof DIAS_DO_PLANO)[number];
export type ComQuem = (typeof COM_QUEM)[number];
export type OQue = (typeof O_QUE)[number];
export type Plano = { dias: Dia[]; comQuem: ComQuem[]; oQue: OQue[]; raioKm: number; /** Só em viagem. */ cidade: string | null; uf: string | null };

export const NOME_DO_DIA: Record<Dia, string> = { sexta: 'sexta', sabado: 'sábado', domingo: 'domingo' };
export const NOME_DO_QUE: Record<OQue, string> = { conhecer: 'um barzinho para se conhecer', casa: 'uma casa de swing', intimo: 'motel ou algo mais íntimo' };

export const fusoDe = (uf: unknown) => (String(uf || '').trim().toUpperCase() === 'PT' ? 'Europe/Lisbon' : 'America/Sao_Paulo');

/** Data, hora e dia da semana no relógio de lá. */
export function relogio(d: Date, fuso: string) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return { dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p('weekday')), hora: Number(p('hour')) % 24, minuto: Number(p('minute')), data: `${p('year')}-${p('month')}-${p('day')}` };
}

export const somarDiasNaData = (data: string, n: number) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Instante de "dia às hora" no relógio de lá. NaN quando a data não existe. */
export function instante(dia: string, hora: string, fuso: string): number {
  const comoUtc = Date.parse(`${dia}T${hora}:00Z`);
  if (Number.isNaN(comoUtc) || new Date(comoUtc).toISOString().slice(0, 10) !== dia) return NaN;
  const la = relogio(new Date(comoUtc), fuso);
  return comoUtc - (Date.parse(`${la.data}T${String(la.hora).padStart(2, '0')}:${String(la.minuto).padStart(2, '0')}:00Z`) - comoUtc);
}

/** Fim de semana aberto (quinta a domingo) e os dias que ainda dá para marcar; null de segunda a quarta. */
export function fimDeSemana(d: Date, fuso: string): { chave: string; dias: Dia[]; datas: Record<Dia, string> } | null {
  const { dow, data } = relogio(d, fuso);
  const ateSabado = ({ 4: 2, 5: 1, 6: 0, 0: -1 } as Record<number, number>)[dow];
  if (ateSabado === undefined) return null;
  const chave = somarDiasNaData(data, ateSabado);
  const datas = { sexta: somarDiasNaData(chave, -1), sabado: chave, domingo: somarDiasNaData(chave, 1) };
  return { chave, dias: DIAS_DO_PLANO.filter((x) => datas[x] >= data), datas };
}

export function tipoDoPerfil(genero: unknown): ComQuem | null {
  const g = String(genero || '').trim();
  if (g.startsWith('Casal')) return 'casal';
  if (g === 'Mulher') return 'mulher';
  if (g === 'Homem') return 'homem';
  return g ? 'trans' : null;
}

const so = <T extends string>(validos: readonly T[], valor: unknown): T[] => {
  const v = Array.isArray(valor) ? valor : [];
  return validos.filter((x) => v.includes(x));
};
export function lerPlano(linha: any): Plano {
  const j = (s: unknown) => { try { return JSON.parse(String(s || '[]')); } catch { return []; } };
  return { dias: so(DIAS_DO_PLANO, j(linha?.dias_json)), comQuem: so(COM_QUEM, j(linha?.com_quem_json)), oQue: so(O_QUE, j(linha?.o_que_json)), raioKm: Number(linha?.raio_km || 0), cidade: linha?.cidade ? String(linha.cidade) : null, uf: linha?.uf ? String(linha.uf) : null };
}

/**
 * O que os dois têm em comum, ou null. Vale só se cada um aceita o tipo do outro.
 * Distância: vale a de quem topa ir mais longe, que vai até o outro (26/12/2026; antes era a menor).
 */
export function combinar(
  a: Plano & { tipo: ComQuem | null }, b: Plano & { tipo: ComQuem | null }, km: number, abertos: readonly Dia[]
): { dias: Dia[]; oQue: OQue[] } | null {
  if (!a.tipo || !b.tipo || !a.comQuem.includes(b.tipo) || !b.comQuem.includes(a.tipo)) return null;
  if (!(km <= Math.max(a.raioKm, b.raioKm))) return null;
  const dias = a.dias.filter((d) => b.dias.includes(d) && abertos.includes(d));
  const oQue = a.oQue.filter((o) => b.oQue.includes(o));
  return dias.length && oQue.length ? { dias, oQue } : null;
}

/** Quantos a janela de responder mostra por vez (POR_VEZ em ResponderEncontros.tsx). */
export const JANELA_DE_RESPOSTA = 5;
/**
 * Quem já topou entra nos 5 primeiros (01/01/2027: 18 de 21 casais não respondiam e o "topo"
 * ficava no fim da lista). Para não entregar quem é, no máximo 3 deles, misturados com outros
 * sorteados, numa ordem que não segue distância; sem ninguém topando a mistura é a mesma.
 */
export function ordenarParaResponder<T>(lista: T[], id: (x: T) => string, toparam: ReadonlySet<string>, semente: string): T[] {
  if (lista.length <= JANELA_DE_RESPOSTA) return lista;
  // Um sorteio escolhe, outro põe em ordem: com um só, quem topou ficava sempre no fim.
  const sorteados = (l: T[], vez: string) => l.map((x) => ({ x, n: createHash('sha1').update(`${vez}:${semente}:${id(x)}`).digest('hex') }))
    .sort((a, b) => (a.n < b.n ? -1 : 1)).map(({ x }) => x);
  const janela = new Set(lista.filter((x) => toparam.has(id(x))).slice(0, 3));
  janela.add(lista[0]); // o mais perto (ou verificado) nunca sai da frente
  for (const x of sorteados(lista, 'escolha')) { if (janela.size >= JANELA_DE_RESPOSTA) break; janela.add(x); }
  return [...sorteados([...janela], 'ordem'), ...lista.filter((x) => !janela.has(x))];
}

/** system_settings 'planos_fds': 'todos', 'UF:SP,RJ' ou 'desligado' (padrão). */
export function planosLiberados(chave: unknown, uf: unknown): boolean {
  const v = String(chave || 'desligado').trim();
  if (v === 'todos') return true;
  if (!v.toUpperCase().startsWith('UF:')) return false;
  const minha = String(uf || '').trim().toUpperCase();
  return !!minha && v.slice(3).toUpperCase().split(',').map((x) => x.trim()).includes(minha);
}

export const e = (itens: string[]) => (itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);
export const textoDoCombinou = (c: { dias: Dia[]; oQue: OQue[] }, cidade?: string | null) =>
  `💞 Vocês toparam se encontrar: ${e(c.dias.map((d) => NOME_DO_DIA[d]))}, ${e(c.oQue.map((o) => NOME_DO_QUE[o]))}${cidade ? `, em ${cidade}` : ''}.`;

export function combinouParaTela(tipo: unknown, json: unknown) {
  if (tipo === 'convite') return { tipo: 'convite' as const };
  if (tipo !== 'combinou') return null;
  let c: any = {};
  try { c = JSON.parse(String(json || '{}')); } catch { /* mostra só o texto */ }
  return { tipo: 'combinou' as const, dias: so(DIAS_DO_PLANO, c.dias), oQue: so(O_QUE, c.oQue), datas: (c.datas ?? {}) as Partial<Record<Dia, string>>, cidade: c.cidade ? String(c.cidade) : null };
}

// ─── Convite de encontro ───
export const HORAS_PARA_PERGUNTAR = 3;
export const DIAS_PARA_RESPONDER = 7;
export function quandoTexto(dia: string, hora: string) {
  const [, m, d] = dia.split('-');
  const nome = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(`${dia}T12:00:00Z`).getUTCDay()];
  return `${nome}, ${d}/${m}, às ${hora.replace(/^0/, '').replace(':00', 'h').replace(':', 'h')}`;
}
/** Nunca devolve a resposta do outro em "aconteceu?": só o resultado quando os dois disseram sim. */
export function encontroParaTela(r: any, eu: string, agora: number, fuso: string) {
  const criei = String(r.criado_por) === eu;
  const inicio = Date.parse(String(r.inicio_em));
  const sim = (v: unknown) => (v == null ? null : Number(v) === 1);
  const aceito = r.status === 'aceito';
  return {
    id: String(r.id), mensagemId: String(r.message_id), criei, dia: String(r.dia), hora: String(r.hora), lugar: String(r.lugar),
    status: r.status === 'proposto' && inicio < agora ? 'vencido' : String(r.status),
    quando: quandoTexto(String(r.dia), String(r.hora)),
    ehHoje: aceito && inicio > agora && relogio(new Date(agora), fuso).data === String(r.dia),
    passou: inicio < agora,
    euConfirmei: sim(criei ? r.de_pe_criador : r.de_pe_outro) === true,
    outroConfirmou: sim(criei ? r.de_pe_outro : r.de_pe_criador) === true,
    perguntar: aceito && agora > inicio + HORAS_PARA_PERGUNTAR * 3_600_000 && agora < inicio + DIAS_PARA_RESPONDER * 86_400_000 && sim(criei ? r.aconteceu_criador : r.aconteceu_outro) === null,
    real: !!r.contado_em,
    outroId: criei ? String(r.outro_id) : String(r.criado_por),
    podeDepor: sim(criei ? r.aconteceu_criador : r.aconteceu_outro) === true && !r.ja_depus,
  };
}
