/**
 * Verificação de perfil: validade do código e os dados do arquivo da selfie
 * (câmera, data, marcas de IA) que o celular lê antes de comprimir. O
 * servidor só guarda o que veio, limpo e com tamanho limitado: é pista para a
 * equipe, não prova (dá para apagar os dados de um arquivo).
 */

/** Cada código vale isso: foto pronta de antes não serve com o código novo. */
export const CODIGO_VERIFICACAO_MIN = 30;

export function codigoVerificacaoVencido(criadoEm: string, agora = Date.now()): boolean {
  const t = Date.parse(criadoEm);
  if (!Number.isFinite(t)) return false;
  return agora - t > CODIGO_VERIFICACAO_MIN * 60_000;
}

export type DadosDaFotoGuardados = {
  origem: 'camera' | 'galeria' | null;
  tipo: string | null;
  nomeArquivo: string | null;
  tamanho: number | null;
  arquivoEm: string | null;
  marca: string | null;
  modelo: string | null;
  programa: string | null;
  tiradaEm: string | null;
  credencialC2pa: boolean;
  marcasIa: string[];
};

const txt = (v: unknown, max: number) => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return t ? t.slice(0, max) : null;
};
const iso = (v: unknown) => {
  if (typeof v !== 'string' || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/** Aceita só os campos conhecidos; qualquer coisa estranha vira null. */
export function limparDadosDaFoto(bruto: unknown): DadosDaFotoGuardados | null {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const b = bruto as Record<string, unknown>;
  const tamanho = Number(b.tamanho);
  return {
    origem: b.origem === 'camera' || b.origem === 'galeria' ? b.origem : null,
    tipo: txt(b.tipo, 40),
    nomeArquivo: txt(b.nomeArquivo, 120),
    tamanho: Number.isFinite(tamanho) && tamanho >= 0 ? Math.round(tamanho) : null,
    arquivoEm: iso(b.arquivoEm),
    marca: txt(b.marca, 60),
    modelo: txt(b.modelo, 80),
    programa: txt(b.programa, 80),
    tiradaEm: iso(b.tiradaEm),
    credencialC2pa: b.credencialC2pa === true,
    marcasIa: Array.isArray(b.marcasIa) ? b.marcasIa.map((m) => txt(m, 80)).filter((m): m is string => !!m).slice(0, 8) : [],
  };
}
