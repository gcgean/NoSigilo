import { useEffect, useRef, useState } from 'react';

/**
 * Relógio de quem espia sem assinar (27/12/2026): 5 minutos por noite, contados pelo servidor.
 * Chegou a zero, avisa uma vez; se o servidor devolver mais tempo, recomeça dali.
 */
export default function TempoEspiando({ restaMs, onAcabou }: { restaMs: number; onAcabou: () => void }) {
  const [resta, setResta] = useState(restaMs);
  const acabou = useRef(onAcabou);
  acabou.current = onAcabou;
  useEffect(() => {
    const fim = Date.now() + restaMs;
    setResta(restaMs);
    const t = window.setInterval(() => {
      const falta = Math.max(0, fim - Date.now());
      setResta(falta);
      if (falta === 0) { window.clearInterval(t); acabou.current(); }
    }, 1000);
    return () => window.clearInterval(t);
  }, [restaMs]);
  const s = Math.ceil(resta / 1000);
  return <>👀 Espiando por mais <span className="font-semibold tabular-nums text-white/80">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>. Ninguém vê você aqui.</>;
}
