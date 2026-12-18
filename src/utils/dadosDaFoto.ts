/**
 * Dados do arquivo da selfie de verificação, lidos no celular ANTES da
 * compressão (que apaga tudo). Não olha a imagem em si — só os bytes de
 * metadados: câmera que tirou, quando tirou, programa que editou e as marcas
 * que geradores de imagem por IA gravam (C2PA/IPTC "trainedAlgorithmicMedia",
 * nome do gerador). Serve de pista para a equipe; quem souber apagar os dados
 * passa sem marca, então nunca é prova sozinha.
 */
export type DadosDaFoto = {
  origem: 'camera' | 'galeria';
  tipo: string | null;
  nomeArquivo: string | null;
  tamanho: number;
  /** Quando o arquivo foi gravado no aparelho (ISO). */
  arquivoEm: string | null;
  marca: string | null;
  modelo: string | null;
  programa: string | null;
  /** Data da foto gravada pela câmera (EXIF), convertida para ISO. */
  tiradaEm: string | null;
  /** Credencial de conteúdo (C2PA). Câmeras novas também gravam: não é IA sozinha. */
  credencialC2pa: boolean;
  /** Marcas de imagem gerada por IA encontradas no arquivo. */
  marcasIa: string[];
};

const LIMITE_LEITURA = 16 * 1024 * 1024;

// Texto exato que os geradores e o padrão IPTC gravam nos metadados.
const MARCAS_IA: Array<[string, string]> = [
  ['trainedAlgorithmicMedia', 'IPTC: mídia gerada por IA'],
  ['compositeWithTrainedAlgorithmicMedia', 'IPTC: montagem com IA'],
  ['algorithmicMedia', 'IPTC: mídia gerada por algoritmo'],
  ['Made with Google AI', 'Google AI (Gemini)'],
  ['Google AI', 'Google AI (Gemini)'],
  ['Gemini', 'Gemini'],
  ['OpenAI', 'OpenAI (ChatGPT)'],
  ['ChatGPT', 'ChatGPT'],
  ['DALL-E', 'DALL·E'],
  ['DALL·E', 'DALL·E'],
  ['Midjourney', 'Midjourney'],
  ['Stable Diffusion', 'Stable Diffusion'],
  ['Firefly', 'Adobe Firefly'],
  ['Meta AI', 'Meta AI'],
  ['Grok', 'Grok'],
  ['Remini', 'Remini (melhora com IA)'],
];
// Nomes que os sites de IA dão ao arquivo baixado.
const NOMES_IA: Array<[RegExp, string]> = [
  [/chatgpt/i, 'ChatGPT'],
  [/gemini[_ -]?generated/i, 'Gemini'],
  [/dall[-_ ·]?e/i, 'DALL·E'],
  [/midjourney/i, 'Midjourney'],
  [/firefly/i, 'Adobe Firefly'],
  [/\bai[_ -]?generated|generated[_ -]?image/i, 'nome de imagem gerada'],
];

const texto = (s: string | null | undefined, max = 80) => {
  const t = String(s ?? '').replace(/\0+$/g, '').replace(/[\u0000-\u001f]/g, ' ').trim();
  return t ? t.slice(0, max) : null;
};

/** Procura a sequência ASCII nos bytes (latin1: 1 byte = 1 caractere). */
const contem = (bin: string, agulha: string) => bin.indexOf(agulha) !== -1;

type Tiff = { marca: string | null; modelo: string | null; programa: string | null; data: string | null; fuso: string | null };

/** Lê o bloco TIFF do EXIF (JPEG, HEIC e WebP guardam o mesmo formato). */
function lerTiff(v: DataView, ini: number): Tiff | null {
  if (ini + 8 > v.byteLength) return null;
  const ordem = v.getUint16(ini);
  const le = ordem === 0x4949;
  if (!le && ordem !== 0x4d4d) return null;
  const u16 = (o: number) => v.getUint16(ini + o, le);
  const u32 = (o: number) => v.getUint32(ini + o, le);
  if (u16(2) !== 42) return null;
  const ascii = (o: number, n: number) => {
    let s = '';
    for (let i = 0; i < n && ini + o + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(ini + o + i));
    return s;
  };
  const out: Tiff = { marca: null, modelo: null, programa: null, data: null, fuso: null };
  const lerIfd = (pos: number, exif: boolean) => {
    if (pos <= 0 || ini + pos + 2 > v.byteLength) return;
    const n = u16(pos);
    if (n > 500) return;
    for (let k = 0; k < n; k++) {
      const e = pos + 2 + k * 12;
      if (ini + e + 12 > v.byteLength) return;
      const tag = u16(e);
      const tipo = u16(e + 2);
      const qtd = u32(e + 4);
      const valor = () => (tipo === 2 ? (qtd <= 4 ? ascii(e + 8, qtd) : ascii(u32(e + 8), Math.min(qtd, 200))) : null);
      if (!exif) {
        if (tag === 0x010f) out.marca = texto(valor());
        else if (tag === 0x0110) out.modelo = texto(valor());
        else if (tag === 0x0131) out.programa = texto(valor());
        else if (tag === 0x0132 && !out.data) out.data = texto(valor(), 25);
        else if (tag === 0x8769) lerIfd(u32(e + 8), true);
      } else if (tag === 0x9003) out.data = texto(valor(), 25);
      else if (tag === 0x9011) out.fuso = texto(valor(), 10);
    }
  };
  lerIfd(u32(4), false);
  return out;
}

/** "2026:12:15 01:36:12" (+ "-03:00") → ISO. Sem fuso, usa o do aparelho. */
export function dataExifParaIso(data: string | null, fuso: string | null): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(data || ''));
  if (!m) return null;
  const [, a, me, d, h, mi, s] = m;
  if (a === '0000') return null;
  const f = /^[+-]\d{2}:\d{2}$/.test(String(fuso || '')) ? String(fuso) : '';
  const t = f ? Date.parse(`${a}-${me}-${d}T${h}:${mi}:${s}${f}`) : new Date(+a, +me - 1, +d, +h, +mi, +s).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Acha o EXIF: depois de "Exif\0\0" (JPEG/HEIC) ou no chunk "EXIF" do WebP. */
function acharTiff(v: DataView, bin: string): Tiff | null {
  let i = bin.indexOf('Exif\0\0');
  while (i !== -1) {
    const t = lerTiff(v, i + 6);
    if (t) return t;
    i = bin.indexOf('Exif\0\0', i + 1);
  }
  const w = bin.indexOf('EXIF');
  if (w !== -1 && bin.startsWith('RIFF')) return lerTiff(v, w + 8);
  return null;
}

export function analisarBytes(buf: ArrayBuffer, info: { origem: 'camera' | 'galeria'; tipo?: string; nome?: string; tamanho?: number; modificadoEm?: number }): DadosDaFoto {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  const tiff = acharTiff(new DataView(buf), bin);
  const marcas = new Set<string>();
  for (const [agulha, rotulo] of MARCAS_IA) if (contem(bin, agulha)) marcas.add(rotulo);
  for (const [re, rotulo] of NOMES_IA) if (re.test(String(info.nome || ''))) marcas.add(`nome do arquivo: ${rotulo}`);
  const programa = tiff?.programa ?? null;
  if (programa && /(chatgpt|openai|gemini|midjourney|firefly|dall|stable diffusion|remini)/i.test(programa)) marcas.add(`programa: ${programa}`);
  return {
    origem: info.origem,
    tipo: texto(info.tipo, 40),
    nomeArquivo: texto(info.nome, 120),
    tamanho: Number(info.tamanho || bytes.length),
    arquivoEm: info.modificadoEm && Number.isFinite(info.modificadoEm) ? new Date(info.modificadoEm).toISOString() : null,
    marca: tiff?.marca ?? null,
    modelo: tiff?.modelo ?? null,
    programa,
    tiradaEm: dataExifParaIso(tiff?.data ?? null, tiff?.fuso ?? null),
    credencialC2pa: contem(bin, 'c2pa') || contem(bin, 'jumb'),
    marcasIa: [...marcas].slice(0, 8),
  };
}

/** Lê o arquivo original escolhido. Nunca falha: sem leitura, volta o básico. */
export async function lerDadosDaFoto(file: File, origem: 'camera' | 'galeria'): Promise<DadosDaFoto> {
  const info = { origem, tipo: file.type, nome: file.name, tamanho: file.size, modificadoEm: file.lastModified };
  try {
    const buf = await file.slice(0, LIMITE_LEITURA).arrayBuffer();
    return analisarBytes(buf, info);
  } catch {
    return { origem, tipo: texto(file.type, 40), nomeArquivo: texto(file.name, 120), tamanho: file.size, arquivoEm: null, marca: null, modelo: null, programa: null, tiradaEm: null, credencialC2pa: false, marcasIa: [] };
  }
}
