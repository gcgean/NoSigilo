/**
 * O local do evento cita a cidade ou o estado de quem vê? Compara palavra inteira:
 * por pedaço de texto, "maceio" contém "ce" e o evento de Maceió aparecia para
 * todo mundo do Ceará (25/12/2026). Os dois lados já vêm sem acento e minúsculos.
 */
export function localCitaTermo(localNorm: string, termoNorm: string): boolean {
  const termo = termoNorm.trim();
  if (!termo) return false;
  const escapado = termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escapado}($|[^a-z0-9])`).test(localNorm);
}
