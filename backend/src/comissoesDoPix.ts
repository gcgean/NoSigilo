/**
 * Quais comissões aprovadas estão dentro do Pix enviado: das mais antigas para
 * as mais novas, até fechar o valor exato. null = o valor não fecha.
 */
export function comissoesDoPix<T extends { id?: unknown; commission_amount?: unknown; created_at?: unknown }>(aprovadas: T[], valorCents: number): T[] | null {
  const ordem = [...aprovadas].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id || '').localeCompare(String(b.id || '')));
  const dentro: T[] = [];
  let soma = 0;
  for (const c of ordem) {
    if (soma >= valorCents) break;
    soma += Number(c.commission_amount || 0);
    dentro.push(c);
  }
  return soma === valorCents && dentro.length > 0 ? dentro : null;
}
