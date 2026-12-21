import { queryOne, type DbHandle } from './db.js';

// Pedido do dono (21/12/2026): quem pergunta do app recebe SEMPRE o vídeo na
// conversa, não só o endereço da página. A IA às vezes mandava só a página,
// então quem garante o vídeo é o código. O chat mostra estes endereços como
// player (src/components/VideosDoSuporte.tsx).
export type Celular = 'iphone' | 'android';
const VIDEO: Record<Celular, string> = {
  iphone: 'https://nosigilo.net/tutoriais/instalar-iphone.mp4',
  android: 'https://nosigilo.net/tutoriais/instalar-android.mp4',
};

const APP = '(?:app|apps|apo|apk|aplicativo|aplicativos|aplicaci[oó]n)(?![\\p{L}\\d])';
const PERGUNTA_DO_APP = new RegExp([
  '(?<![\\p{L}])instal(?:ar|o|a[cç][aã]o)(?![\\p{L}])',
  'play ?store|app ?store|loja de aplicativos?',
  `(?<![\\p{L}])(?:existe|tem|t[eê]m|h[aá]|baix\\p{L}*|download|cad[eê]|link)(?: +(?:o|um|algum|do|de|esse|seu)){0,2} +${APP}`,
].join('|'), 'iu');

export function perguntouDoApp(texto: string): boolean {
  return PERGUNTA_DO_APP.test(texto);
}

/** Celular citado no texto; null se nenhum ou se falou dos dois. */
export function celularNoTexto(texto: string): Celular | null {
  const iphone = /iphone|ipad|(?<![\p{L}])ios(?![\p{L}])|safari/iu.test(texto);
  const android = /android|samsung|motorola|xiaomi|redmi|realme|galaxy|(?<![\p{L}])moto(?![\p{L}])/iu.test(texto);
  if (iphone === android) return null;
  return iphone ? 'iphone' : 'android';
}

/** Pelo que a pessoa escreveu; senão, pelo aparelho do último acesso dela. */
export async function celularDaPessoa(db: DbHandle, userId: string, pergunta: string): Promise<Celular | null> {
  const dito = celularNoTexto(pergunta);
  if (dito) return dito;
  const v = (await queryOne(db, 'SELECT user_agent FROM site_visits WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId])) as any;
  const ua = String(v?.user_agent || '');
  if (/iPhone|iPad|iPod/.test(ua)) return 'iphone';
  return /Android/.test(ua) ? 'android' : null;
}

/** Onde a pessoa usa o NoSigilo: muda o caminho de permissões, instalar etc. */
export async function aparelhoDaPessoa(db: DbHandle, userId: string): Promise<string> {
  const v = (await queryOne(db, 'SELECT user_agent, display_mode FROM site_visits WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId])) as any;
  const ua = String(v?.user_agent || '');
  const celular = /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : '';
  if (!celular) return '';
  const navegador = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome/.test(ua) ? 'Chrome' : 'Safari';
  const onde = v?.display_mode === 'app' ? `pelo app instalado (sem barra de endereço; instalado pelo ${navegador})` : `pelo navegador ${navegador}`;
  return ` Aparelho desta pessoa no último acesso: ${celular}, ${onde}.`;
}

/** Acrescenta à resposta o vídeo que faltar. Sem saber o celular, vão os dois. */
export function comVideoDeInstalar(resposta: string, celular: Celular | null): string {
  if (resposta.includes('/tutoriais/instalar-')) return resposta;
  const linhas = celular
    ? [`🎬 Vídeo do passo a passo:\n${VIDEO[celular]}`]
    : [`🎬 Vídeo para iPhone:\n${VIDEO.iphone}`, `🎬 Vídeo para Android:\n${VIDEO.android}`];
  return `${resposta}\n\n${linhas.join('\n\n')}`;
}
