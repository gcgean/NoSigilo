import { cpus } from 'node:os';

/** Tempo acumulado dos núcleos desde que a máquina ligou. */
export type LeituraDeCpu = { ocioso: number; total: number };

export const lerCpu = (): LeituraDeCpu => cpus().reduce((acc, c) => {
  const t = c.times;
  return { ocioso: acc.ocioso + t.idle, total: acc.total + t.user + t.nice + t.sys + t.idle + t.irq };
}, { ocioso: 0, total: 0 });

/** Uso médio (0 a 100) entre duas leituras: quanto maior o intervalo, mais fiel. */
export function usoEntre(antes: LeituraDeCpu, depois: LeituraDeCpu): number {
  const total = depois.total - antes.total;
  return total > 0 ? Math.max(0, Math.min(100, (1 - (depois.ocioso - antes.ocioso) / total) * 100)) : 0;
}
