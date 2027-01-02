import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { calcularRecuos, digitandoAgora } from '@/utils/recuosDaTela';

/** Menos que isso é barra do navegador aparecendo ou sumindo, não teclado. */
const MINIMO_DO_TECLADO = 150;

/**
 * Teclado do celular numa tela cheia (`fixed inset-0`). No iPhone ele cobre a tela
 * sem encolhê-la, e o campo de escrever da cabine ficava escondido atrás dele
 * (print de 01/01/2027). No Android a própria tela encolhe: lá só `aberto` muda.
 *
 * `estilo` é o recuo para pôr na tela cheia com o teclado aberto (undefined = use o normal).
 */
export function useTeclado(): { aberto: boolean; estilo: CSSProperties | undefined } {
  const [t, setT] = useState({ aberto: false, baixo: 0, topo: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let timer = 0, alturaCheia = window.innerHeight, largura = window.innerWidth;
    const medir = () => {
      if (window.innerWidth !== largura) { largura = window.innerWidth; alturaCheia = 0; } // girou o aparelho
      alturaCheia = Math.max(alturaCheia, window.innerHeight);
      const r = calcularRecuos({
        innerHeight: window.innerHeight, vvHeight: vv.height, vvOffsetTop: vv.offsetTop, vvScale: vv.scale,
        digitando: digitandoAgora(), piso: 0,
      });
      const aberto = digitandoAgora() && vv.scale <= 1.05 && alturaCheia - vv.height > MINIMO_DO_TECLADO;
      const novo = aberto ? { aberto, baixo: r.baixo, topo: r.topo } : { aberto, baixo: 0, topo: 0 };
      setT((a) => (a.aberto === novo.aberto && a.baixo === novo.baixo && a.topo === novo.topo ? a : novo));
    };
    // Ao mudar o foco, mede só depois da animação: medir na hora mexeria a tela
    // debaixo do dedo e o toque em Enviar se perderia.
    const aoFoco = () => { window.clearTimeout(timer); timer = window.setTimeout(medir, 400); };
    medir();
    vv.addEventListener('resize', medir);
    vv.addEventListener('scroll', medir);
    window.addEventListener('resize', medir);
    document.addEventListener('focusin', aoFoco);
    document.addEventListener('focusout', aoFoco);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener('resize', medir);
      vv.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
      document.removeEventListener('focusin', aoFoco);
      document.removeEventListener('focusout', aoFoco);
    };
  }, []);
  return {
    aberto: t.aberto,
    estilo: t.aberto ? { paddingTop: `calc(env(safe-area-inset-top, 0px) + ${t.topo}px)`, paddingBottom: t.baixo } : undefined,
  };
}
