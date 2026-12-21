/** Rótulo do dia entre as mensagens do chat: "Hoje", "Ontem", "segunda-feira", "14/12" ou "14/12/2025". */
export function diaDaConversa(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const meiaNoite = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((meiaNoite(agora) - meiaNoite(d)) / 86_400_000);
  if (dias <= 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  if (dias < 7) return d.toLocaleDateString('pt-BR', { weekday: 'long' });
  const outroAno = d.getFullYear() !== agora.getFullYear();
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(outroAno ? { year: 'numeric' as const } : {}) });
}
