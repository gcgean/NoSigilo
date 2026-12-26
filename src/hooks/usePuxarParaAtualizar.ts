import { useEffect, useRef, useState } from 'react';

// Puxar para baixo no topo da página e soltar recarrega, como num aplicativo.
// O puxar nativo do navegador está desligado (`overscroll-behavior-y: none` em
// index.css), então quem tentava o gesto no feed não via nada acontecer.

const LIMITE_PX = 64; // quanto o indicador precisa descer para valer ao soltar
const MAXIMO_PX = 96;
const RESISTENCIA = 0.5; // o indicador desce metade do que o dedo anda

export function usePuxarParaAtualizar(aoAtualizar: () => Promise<unknown> | void, ativo = true) {
  const [distancia, setDistancia] = useState(0);
  const [atualizando, setAtualizando] = useState(false);
  const aoAtualizarRef = useRef(aoAtualizar);
  aoAtualizarRef.current = aoAtualizar;
  const atualizandoRef = useRef(false);

  useEffect(() => {
    if (!ativo) return;
    let inicio: { x: number; y: number } | null = null;
    let puxando = false;
    let atual = 0;

    const cancelar = () => {
      inicio = null;
      puxando = false;
      atual = 0;
      setDistancia(0);
    };

    const onStart = (e: TouchEvent) => {
      if (atualizandoRef.current || e.touches.length !== 1 || window.scrollY > 0) return;
      // Com uma janela aberta (Radix trava a rolagem do body), o gesto é dela.
      if (document.body.hasAttribute('data-scroll-locked')) return;
      const alvo = e.target as Element | null;
      // Janelas, carrosséis e campos de texto têm o próprio gesto.
      if (alvo?.closest?.('[role="dialog"],[data-sem-puxar],input,textarea,[contenteditable="true"]')) return;
      inicio = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      puxando = false;
    };

    const onMove = (e: TouchEvent) => {
      if (!inicio) return;
      if (window.scrollY > 0) { cancelar(); return; }
      const dx = e.touches[0].clientX - inicio.x;
      const dy = e.touches[0].clientY - inicio.y;
      if (!puxando) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > dy) { inicio = null; return; } // gesto de lado
        if (dy < 8) { if (dy < -8) inicio = null; return; }
        puxando = true;
      }
      atual = Math.max(0, Math.min(MAXIMO_PX, (dy - 8) * RESISTENCIA));
      setDistancia(atual);
    };

    const onEnd = () => {
      const valeu = puxando && atual >= LIMITE_PX;
      cancelar();
      if (!valeu) return;
      atualizandoRef.current = true;
      setAtualizando(true);
      Promise.resolve()
        .then(() => aoAtualizarRef.current())
        .catch(() => {})
        .finally(() => {
          atualizandoRef.current = false;
          setAtualizando(false);
        });
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', cancelar);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', cancelar);
    };
  }, [ativo]);

  return { distancia, atualizando, pronto: distancia >= LIMITE_PX };
}
