// Usado nos Stories e n'A Casa (sala e cabine).
export type RecuosDaTela = { baixo: number; topo: number; cobre: boolean };

/**
 * Ao abrir o teclado, o iOS também DESLOCA a área visível para baixo
 * (visualViewport.offsetTop) para mostrar o campo focado. Somar a altura
 * inteira do teclado no padding de baixo contava esse deslocamento duas vezes:
 * a caixa de resposta subia para fora da tela e sobrava só preto acima do
 * teclado (relato de 07/11/2026, responder story no iPhone). Agora o conteúdo
 * ocupa exatamente a faixa visível: em cima, o deslocamento; embaixo, o resto.
 */
/** Maior faixa que a barra do navegador cobre sem teclado aberto. */
const MAX_BARRA_SEM_TECLADO = 120;

export const digitandoAgora = () => {
  const el = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true;
};

/**
 * Conta pura dos recuos (23/11/2026). Dois casos davam uma faixa preta enorme
 * embaixo do story no Safari do iPhone:
 * - tela ampliada com pinça: o visualViewport encolhe pelo zoom, não por barra;
 * - medida velha de teclado (fechou sem o iOS avisar): sem campo focado, nada
 *   além da barra do Safari pode cobrir a tela.
 */
export function calcularRecuos(m: { innerHeight: number; vvHeight: number | null; vvOffsetTop: number; vvScale: number; digitando: boolean; piso: number }): RecuosDaTela {
  if (m.vvHeight === null || Math.abs(m.vvScale - 1) > 0.01) {
    return { baixo: m.piso, topo: 0, cobre: m.piso > 0 };
  }
  let coberto = Math.max(0, Math.round(m.innerHeight - m.vvHeight));
  if (!m.digitando) coberto = Math.min(coberto, MAX_BARRA_SEM_TECLADO);
  const topo = coberto > 0 ? Math.min(coberto, Math.max(0, Math.round(m.vvOffsetTop))) : 0;
  const baixo = coberto > 0 ? coberto - topo : m.piso;
  return { baixo, topo, cobre: coberto > 0 || m.piso > 0 };
}
