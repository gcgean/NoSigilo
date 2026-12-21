type CompressOptions = {
  maxDimension?: number;
  quality?: number;
  maxBytes?: number;
};

function clampNumber(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function getImageType(originalType: string) {
  if (originalType === 'image/png' || originalType === 'image/jpeg' || originalType === 'image/webp') {
    return 'image/webp';
  }
  return 'image/webp';
}

async function fileToImageBitmap(file: File) {
  if (typeof createImageBitmap === 'function') {
    return await createImageBitmap(file);
  }
  throw new Error('createImageBitmap is not available');
}

async function fileToHtmlImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Failed to load image'));
      image.src = objectUrl;
    });
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

type FonteDaImagem = { width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close?: () => void };

async function loadImageSource(file: File, semBitmap = false): Promise<FonteDaImagem> {
  try {
    if (semBitmap) throw new Error('usar <img>');
    const bitmap = await fileToImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close?.(),
    };
  } catch {
    const image = await fileToHtmlImage(file);
    return {
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      draw: (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h),
    };
  }
}

async function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob'));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

// Mensagem mostrada quando a foto não abre de jeito nenhum neste aparelho.
export const FOTO_NAO_ABRE =
  'Não conseguimos abrir essa foto neste celular. Tente outra foto, ou tire um print dela e envie o print.';

const TIPOS_ACEITOS_PELO_SERVIDOR = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Alguns Android (Samsung, Xiaomi) e o iPhone salvam fotos em HEIC/HEIF, que o Chrome não abre.
// Às vezes o seletor de arquivos nem informa o tipo, então olhamos também a extensão.
export function ehFotoHeic(file: File) {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

// Converte HEIC/HEIF em JPEG no próprio aparelho. A biblioteca só é baixada quando aparece uma foto assim.
export async function heicParaJpeg(file: File): Promise<File> {
  const { default: heic2any } = await import('heic2any');
  const convertido = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.85 });
  const blob = Array.isArray(convertido) ? convertido[0] : convertido;
  const nome = file.name.replace(/\.(heic|heif)$/i, '') + '.jpg';
  return new File([blob], nome, { type: 'image/jpeg', lastModified: Date.now() });
}

// Prepara a foto para envio: converte HEIC e comprime. Se o navegador não conseguir abrir a foto
// para comprimir, manda a original (o servidor comprime) em vez de travar o envio.
export async function compressImageFile(file: File, options?: CompressOptions): Promise<File> {
  let foto = file;
  if (ehFotoHeic(foto)) {
    try {
      foto = await heicParaJpeg(foto);
    } catch {
      throw new Error(FOTO_NAO_ABRE);
    }
  }
  try {
    return await comprimir(foto, options);
  } catch {
    if (TIPOS_ACEITOS_PELO_SERVIDOR.includes(foto.type)) return foto;
    throw new Error(FOTO_NAO_ABRE);
  }
}

async function comprimir(file: File, options?: CompressOptions): Promise<File> {
  const maxDimension = clampNumber(options?.maxDimension ?? 1280, 320, 4096);
  const quality = clampNumber(options?.quality ?? 0.8, 0.35, 0.95);
  const maxBytes = clampNumber(options?.maxBytes ?? 900 * 1024, 120 * 1024, 10 * 1024 * 1024);

  if (!file.type.startsWith('image/')) return file;
  if (file.size < 150 * 1024) return file;

  let imageSource = await loadImageSource(file);
  const srcW = imageSource.width;
  const srcH = imageSource.height;
  if (!srcW || !srcH) throw new Error('imagem sem tamanho');

  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return file;

  const desenhar = (fonte: FonteDaImagem) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    fonte.draw(ctx, targetW, targetH);
    fonte.close?.();
  };
  desenhar(imageSource);
  // Em alguns Android a foto não chega a ser desenhada (pouca memória, foto ainda baixando da
  // nuvem) e sobrava só o fundo branco: o post saía todo branco (18/12/2026). Tenta pelo outro
  // jeito de abrir a foto e, se ainda vier em branco, manda a original para o servidor comprimir.
  if (canvasEmBranco(canvas)) {
    imageSource = await loadImageSource(file, true);
    desenhar(imageSource);
    if (canvasEmBranco(canvas)) throw new Error('foto saiu em branco');
  }

  const outputType = getImageType(file.type);
  let nextQuality = quality;
  let blob = await canvasToBlob(canvas, outputType, nextQuality);

  while (blob.size > maxBytes && nextQuality > 0.4) {
    nextQuality = clampNumber(nextQuality - 0.08, 0.35, 0.95);
    blob = await canvasToBlob(canvas, outputType, nextQuality);
  }

  if (blob.size >= file.size && file.size <= maxBytes) return file;

  const name = file.name.replace(/\.(png|jpg|jpeg|webp)$/i, '.webp');
  return new File([blob], name, { type: blob.type, lastModified: Date.now() });
}

// Foto que ficou só com o fundo branco: todos os pontos de uma miniatura são branco puro.
export function canvasEmBranco(canvas: HTMLCanvasElement): boolean {
  try {
    const mini = document.createElement('canvas');
    mini.width = 32;
    mini.height = 32;
    const c = mini.getContext('2d');
    if (!c) return false;
    c.drawImage(canvas, 0, 0, 32, 32);
    return pixelsTodosBrancos(c.getImageData(0, 0, 32, 32).data);
  } catch {
    return false;
  }
}

export function pixelsTodosBrancos(dados: ArrayLike<number>): boolean {
  for (let i = 0; i < dados.length; i += 4) {
    if (dados[i] < 254 || dados[i + 1] < 254 || dados[i + 2] < 254) return false;
  }
  return dados.length > 0;
}

export const FOTO_NAO_LE =
  'Não conseguimos ler essa foto no seu celular. Se ela está só na nuvem (Google Fotos/iCloud), baixe para o aparelho e escolha de novo, ou tire um print dela e envie o print.';

/**
 * Copia os bytes da foto para a memória antes do envio. Se o celular não
 * consegue ler o arquivo (foto só na nuvem, acesso perdido), o navegador
 * mandava o envio e caía em "Network Error" sem chegar ao servidor.
 */
export async function fotoLidaNaMemoria(file: File): Promise<File> {
  let bytes: ArrayBuffer;
  try {
    bytes = typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : await lerComFileReader(file);
  } catch {
    // Foto ainda chegando da nuvem costuma abrir na segunda tentativa.
    try {
      await new Promise((r) => setTimeout(r, 600));
      bytes = await lerComFileReader(file);
    } catch {
      throw new Error(FOTO_NAO_LE);
    }
  }
  if (file.size > 0 && bytes.byteLength === 0) throw new Error(FOTO_NAO_LE);
  return new File([bytes], file.name, { type: file.type, lastModified: file.lastModified });
}

/** Acima disto o vídeo não é copiado, para não estourar a memória do celular. */
const COPIAR_VIDEO_ATE = 120 * 1024 * 1024;

/**
 * Chamar assim que a pessoa ESCOLHE o arquivo. No Android o acesso à foto ou ao
 * vídeo da galeria pode ser cortado entre a escolha e o "Publicar". Vídeo já era
 * copiado na escolha desde 07/11/2026; foto só era lida ao publicar e falhava
 * para quem demorava escrevendo o texto (caso FECTOR, 20/12/2026).
 */
export async function fixarNaMemoria(file: File): Promise<File> {
  if (file.type.startsWith('video/')) {
    if (file.size > COPIAR_VIDEO_ATE) return file;
    return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
  }
  if (file.type.startsWith('image/') || ehFotoHeic(file)) return fotoLidaNaMemoria(file);
  return file;
}

function lerComFileReader(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => (leitor.result instanceof ArrayBuffer ? resolve(leitor.result) : reject(new Error('sem bytes')));
    leitor.onerror = () => reject(leitor.error || new Error('leitura falhou'));
    leitor.readAsArrayBuffer(file);
  });
}
