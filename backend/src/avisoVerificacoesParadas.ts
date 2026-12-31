// Aviso diário no Telegram quando há pedido de verificação de perfil parado
// (30/12/2026). Cada pedido já avisa a equipe na hora em que chega, mas nada
// lembrava dos que ficavam na fila: em 30/12 metade dos analisados tinha
// esperado mais de 41 horas. Sem pedido parado, não manda nada.
import { queryOne, type DbHandle } from './db.js';

export const HORA_DO_AVISO = 10; // Brasília
export const HORAS_PARADO = 24;
const HORA_MS = 3_600_000;

export function textoVerificacoesParadas(f: { parados: number; naFila: number; maisAntigoHoras: number }): string | null {
  if (f.parados < 1) return null;
  const dias = Math.floor(f.maisAntigoHoras / 24);
  const espera = dias >= 2 ? `${dias} dias` : `${Math.floor(f.maisAntigoHoras)} horas`;
  const um = f.parados === 1;
  const outros = f.naFila - f.parados;
  return `⏳ <b>${f.parados} ${um ? 'pedido' : 'pedidos'} de verificação esperando há mais de ${HORAS_PARADO} horas</b>\n\n` +
    `${um ? 'Está na fila' : 'O mais antigo está na fila'} há ${espera}.` +
    (outros > 0 ? ` Há mais ${outros} ${outros === 1 ? 'recente' : 'recentes'}.` : '') +
    '\n\nAnalise em Admin › Usuários.';
}

/** Conta a mesma fila que aparece em Admin › Usuários. */
export async function filaDeVerificacoes(db: DbHandle, agora: number) {
  const r = (await queryOne(
    db,
    `SELECT COUNT(*) AS na_fila,
            SUM(CASE WHEN v.enviado_em <= ? THEN 1 ELSE 0 END) AS parados,
            MIN(v.enviado_em) AS mais_antigo
       FROM verificacoes_perfil v
       JOIN users u ON u.id = v.user_id
      WHERE v.status = 'em_analise'`,
    [new Date(agora - HORAS_PARADO * HORA_MS).toISOString()]
  )) as any;
  const desde = r?.mais_antigo ? Date.parse(String(r.mais_antigo)) : agora;
  return { naFila: Number(r?.na_fila || 0), parados: Number(r?.parados || 0), maisAntigoHoras: (agora - desde) / HORA_MS };
}

/** Uma vez por dia, às 10h de Brasília. O dia fica guardado: reiniciar não repete o aviso. */
export async function avisarVerificacoesParadas(d: {
  db: DbHandle;
  agora: number;
  lerUltimoDia: () => Promise<string | null | undefined>;
  gravarUltimoDia: (dia: string) => Promise<unknown>;
  enviar: (texto: string) => Promise<unknown>;
}): Promise<boolean> {
  const brt = new Date(d.agora - 3 * HORA_MS);
  const dia = brt.toISOString().slice(0, 10);
  if (brt.getUTCHours() !== HORA_DO_AVISO || (await d.lerUltimoDia()) === dia) return false;
  const texto = textoVerificacoesParadas(await filaDeVerificacoes(d.db, d.agora));
  await d.gravarUltimoDia(dia);
  if (!texto) return false;
  await d.enviar(texto);
  return true;
}
