// Textos e tipos dos "Planos do fim de semana". As chaves são as mesmas de backend/src/planosFds.ts.
export type Dia = 'sexta' | 'sabado' | 'domingo';
export type ComQuem = 'casal' | 'mulher' | 'homem' | 'trans';
export type OQue = 'conhecer' | 'casa' | 'intimo';
export type Lugar = 'bar' | 'cafe' | 'casa' | 'motel' | 'combinar';
export type Plano = { dias: Dia[]; comQuem: ComQuem[]; oQue: OQue[]; raioKm: number; /** Só em viagem; null = a cidade do perfil. */ cidade?: string | null; uf?: string | null };

export type Encontro = {
  id: string; mensagemId: string; criei: boolean; dia: string; hora: string; lugar: Lugar; quando: string;
  status: 'proposto' | 'aceito' | 'recusado' | 'trocado' | 'cancelado' | 'vencido';
  ehHoje: boolean; passou: boolean; euConfirmei: boolean; outroConfirmou: boolean; perguntar: boolean; real: boolean;
  outroId: string; /** Disse que aconteceu e ainda não escreveu o depoimento. */ podeDepor: boolean;
};
export type EncontroDaMensagem = { tipo: 'convite' } | { tipo: 'combinou'; dias: Dia[]; oQue: OQue[]; datas: Partial<Record<Dia, string>>; cidade?: string | null };

export const DIAS: { id: Dia; nome: string }[] = [{ id: 'sexta', nome: 'Sexta' }, { id: 'sabado', nome: 'Sábado' }, { id: 'domingo', nome: 'Domingo' }];
export const COM_QUEM: { id: ComQuem; nome: string; emoji: string }[] = [
  { id: 'casal', nome: 'Casal', emoji: '👫' }, { id: 'mulher', nome: 'Mulher', emoji: '👩' },
  { id: 'homem', nome: 'Homem', emoji: '👨' }, { id: 'trans', nome: 'Trans, CD ou travesti', emoji: '🌈' },
];
export const O_QUE: { id: OQue; nome: string; curto: string; emoji: string }[] = [
  { id: 'conhecer', nome: 'Um barzinho para se conhecer', curto: 'Barzinho', emoji: '🍸' },
  { id: 'casa', nome: 'Ir a uma casa de swing', curto: 'Casa de swing', emoji: '🪩' },
  { id: 'intimo', nome: 'Motel ou algo mais íntimo', curto: 'Motel ou íntimo', emoji: '🏩' },
];
/** Tipos de perfil que a pessoa diz curtir no cadastro, no formato dos planos. */
export const comQuemDoPerfil = (procura: string[] | null | undefined): ComQuem[] => {
  const tipos = new Set((procura || []).map((g) => (g.startsWith('Casal') ? 'casal' : g === 'Mulher' ? 'mulher' : g === 'Homem' ? 'homem' : 'trans')));
  return COM_QUEM.map((c) => c.id).filter((id) => tipos.has(id));
};
export const RAIOS = [25, 50, 100, 200];
export const LUGARES: { id: Lugar; nome: string; emoji: string }[] = [
  { id: 'bar', nome: 'Bar ou restaurante', emoji: '🍸' }, { id: 'cafe', nome: 'Café', emoji: '☕' },
  { id: 'casa', nome: 'Casa de swing', emoji: '🪩' }, { id: 'motel', nome: 'Motel', emoji: '🏩' },
  { id: 'combinar', nome: 'A gente combina', emoji: '💬' },
];
export const lugarDe = (id: string) => LUGARES.find((l) => l.id === id) ?? LUGARES[LUGARES.length - 1];
export const nomeDoDia = (d: Dia) => DIAS.find((x) => x.id === d)?.nome ?? d;
export const diaMes = (data?: string) => (data ? data.split('-').reverse().slice(0, 2).join('/') : '');
/** O menu só mostra "Planos" onde já foi liberado (vale o que o servidor disse por último). */
const CHAVE_LIBERADO = 'nosigilo:planos-liberado';
export const planosNoMenu = () => { try { return localStorage.getItem(CHAVE_LIBERADO) === '1'; } catch { return false; } };
/** Ainda não perguntou ao servidor (1ª vez neste aparelho) ou ele liberou: vale a pena consultar. */
export const planosPodemEstarAbertos = () => { try { return localStorage.getItem(CHAVE_LIBERADO) !== '0'; } catch { return true; } };
export const guardarLiberacao = (sim: boolean) => { try { localStorage.setItem(CHAVE_LIBERADO, sim ? '1' : '0'); } catch { /* sem armazenamento */ } };
/** Junta "a, b e c". */
export const juntar = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} e ${x[x.length - 1]}`);
/** Primeira mensagem depois que os dois toparam, já com os dias que ainda não passaram. */
export function mensagemDoEncontro(c: { dias: Dia[]; datas: Partial<Record<Dia, string>> }, { hoje, souCasal, outroEhCasal }: { hoje: string; souCasal: boolean; outroEhCasal: boolean }) {
  const dias = c.dias.filter((d) => (c.datas[d] ?? '') >= hoje);
  if (!dias.length) return null;
  const nome = (d: Dia) => (c.datas[d] === hoje ? 'hoje' : nomeDoDia(d).toLowerCase());
  const oi = `Oi! ${souCasal ? 'Adoramos' : 'Adorei'} que ${outroEhCasal ? 'vocês toparam' : 'você topou'} 😊`;
  const voces = outroEhCasal ? 'vocês' : 'você';
  if (dias.length > 1) return `${oi} Fica melhor para ${voces} ${dias.slice(0, -1).map(nome).join(', ')} ou ${nome(dias[dias.length - 1])}?`;
  const [d] = dias;
  return `${oi} Que horas fica bom para ${voces} ${nome(d) === 'hoje' ? 'hoje' : `${d === 'sexta' ? 'na' : 'no'} ${nome(d)}`}?`;
}
/**
 * Encontro quase marcado: o primeiro dia em comum que ainda dá, com hora e lugar pelo que os dois querem.
 * Hoje só entra com 2 h de folga e até as 22h; null = não sobrou dia, a pessoa escolhe no painel.
 */
export function sugestaoDeEncontro(c: { dias: Dia[]; oQue: OQue[]; datas: Partial<Record<Dia, string>> }, { hoje, horaAgora }: { hoje: string; horaAgora: number }): { dia: string; hora: string; lugar: Lugar; texto: string } | null {
  const [lugar, onde] = c.oQue.includes('conhecer') ? ['bar', 'num barzinho'] as const : c.oQue.includes('casa') ? ['casa', 'numa casa de swing'] as const : ['motel', 'num motel'] as const;
  for (const d of c.dias) {
    const dia = c.datas[d];
    if (!dia || dia < hoje) continue;
    let h = lugar === 'casa' && d !== 'domingo' ? 22 : 20;
    if (dia === hoje) h = Math.max(h, Math.ceil(horaAgora) + 2);
    if (h > 22) continue;
    return { dia, hora: `${h}:00`, lugar, texto: `${dia === hoje ? 'Hoje' : nomeDoDia(d)}, ${h}h, ${onde}` };
  }
  return null;
}
export const alternar = <T,>(lista: T[], item: T) => (lista.includes(item) ? lista.filter((x) => x !== item) : [...lista, item]);
export const somarDias = (data: string, n: number) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
