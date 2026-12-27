import { queryAll, type DbHandle } from './db.js';

// Contagens reais para dois lugares (26/12/2026): a página do link do Instagram (/vem),
// por estado, e o pedido de foto do primeiro acesso, por região. Nunca sai nome nem foto.

const DO_ESTADO: Record<string, string> = {
  AC: 'do Acre', AL: 'de Alagoas', AP: 'do Amapá', AM: 'do Amazonas', BA: 'da Bahia', CE: 'do Ceará', DF: 'do Distrito Federal',
  ES: 'do Espírito Santo', GO: 'de Goiás', MA: 'do Maranhão', MT: 'de Mato Grosso', MS: 'de Mato Grosso do Sul', MG: 'de Minas Gerais',
  PA: 'do Pará', PB: 'da Paraíba', PR: 'do Paraná', PE: 'de Pernambuco', PI: 'do Piauí', RJ: 'do Rio de Janeiro', RN: 'do Rio Grande do Norte',
  RS: 'do Rio Grande do Sul', RO: 'de Rondônia', RR: 'de Roraima', SC: 'de Santa Catarina', SP: 'de São Paulo', SE: 'de Sergipe', TO: 'do Tocantins',
};
const MIN_CASAIS = 20;
const MIN_MULHERES = 10;
const VIVOS = 'deleted_at IS NULL AND is_banned = 0 AND COALESCE(is_deactivated, 0) = 0 AND COALESCE(is_showcase, 0) = 0';
const ehCasal = (g: unknown) => String(g || '').startsWith('Casal');

export type Movimento = { casais: number; mulheres: number; lugar: string };

/** Quem entrou no site em 7 dias. Estado com pouca gente mostra o Brasil; número pequeno não aparece. */
export function escolherMovimento(linhas: Array<{ uf: string; gender: string; c: number }>, uf: string): Movimento | null {
  const soma = (filtro: (l: { uf: string }) => boolean) => {
    const r = { casais: 0, mulheres: 0 };
    for (const l of linhas) {
      if (!filtro(l)) continue;
      if (ehCasal(l.gender)) r.casais += l.c; else if (l.gender === 'Mulher') r.mulheres += l.c;
    }
    return { casais: r.casais, mulheres: r.mulheres >= MIN_MULHERES ? r.mulheres : 0 };
  };
  if (DO_ESTADO[uf]) {
    const estado = soma((l) => l.uf === uf);
    if (estado.casais >= MIN_CASAIS) return { ...estado, lugar: DO_ESTADO[uf] };
  }
  const brasil = soma((l) => !!DO_ESTADO[l.uf]);
  return brasil.casais >= MIN_CASAIS ? { ...brasil, lugar: 'do Brasil' } : null;
}

let guardado: { em: number; linhas: Array<{ uf: string; gender: string; c: number }> } | null = null;
export async function movimentoDaSemana(db: DbHandle, uf: string, agora = Date.now()) {
  if (!guardado || agora - guardado.em > 15 * 60_000) {
    const linhas = (await queryAll(db,
      `SELECT UPPER(TRIM(COALESCE(state, ''))) AS uf, gender, COUNT(*) AS c FROM users
        WHERE ${VIVOS} AND last_seen_at >= ? AND (gender LIKE 'Casal%' OR gender = 'Mulher')
        GROUP BY UPPER(TRIM(COALESCE(state, ''))), gender`,
      [new Date(agora - 7 * 86_400_000).toISOString()])) as any[];
    guardado = { em: agora, linhas: linhas.map((l) => ({ uf: String(l.uf), gender: String(l.gender), c: Number(l.c) })) };
  }
  return escolherMovimento(guardado.linhas, uf);
}

export type Alcance = { casais: number; mulheres: number; homens: number; outros: number; onde: string };

/** Ativos no último mês que curtem o tipo de perfil da pessoa, até 50 km (ou no estado). Só preferência declarada. */
export async function alcanceDaFoto(
  db: DbHandle,
  eu: { id: string; gender: string; city: string; state: string; lat: number | null; lon: number | null; lookingFor: string[] },
  distancia: (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => number,
  combina: (procura: string[], genero: string) => boolean,
  agora = Date.now(),
): Promise<Alcance | null> {
  const uf = eu.state.trim().toUpperCase();
  const temPonto = eu.lat != null && eu.lon != null;
  if (!temPonto && !uf) return null;
  const linhas = (await queryAll(db,
    `SELECT gender, UPPER(TRIM(COALESCE(state, ''))) AS uf, lat, lon, looking_for_json FROM users
      WHERE ${VIVOS} AND id <> ? AND last_seen_at >= ? AND (UPPER(TRIM(COALESCE(state, ''))) = ?${temPonto ? ' OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)' : ''})`,
    [eu.id, new Date(agora - 30 * 86_400_000).toISOString(), uf, ...(temPonto ? [eu.lat! - 0.6, eu.lat! + 0.6, eu.lon! - 0.7, eu.lon! + 0.7] : [])])) as any[];
  const interessados = linhas.filter((l) => {
    let procura: unknown = [];
    try { procura = JSON.parse(String(l.looking_for_json || '[]')); } catch { return false; }
    return Array.isArray(procura) && procura.length > 0 && combina(procura.map(String), eu.gender) && combina(eu.lookingFor, String(l.gender || ''));
  });
  const contar = (lista: any[], onde: string): Alcance => {
    const casais = lista.filter((l) => ehCasal(l.gender)).length;
    const mulheres = lista.filter((l) => l.gender === 'Mulher').length;
    const homens = lista.filter((l) => l.gender === 'Homem').length;
    return { casais, mulheres, homens, outros: lista.length - casais - mulheres - homens, onde };
  };
  const perto = temPonto ? interessados.filter((l) => l.lat != null && l.lon != null
    && distancia({ lat: eu.lat!, lon: eu.lon! }, { lat: Number(l.lat), lon: Number(l.lon) }) <= 50) : [];
  if (perto.length >= 5) return contar(perto, eu.city.trim() ? `de ${eu.city.trim()} e região` : 'da sua região');
  const doEstado = uf ? interessados.filter((l) => l.uf === uf) : [];
  return doEstado.length >= 5 ? contar(doEstado, DO_ESTADO[uf] ?? 'do seu estado') : null;
}
