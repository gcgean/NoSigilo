import { randomUUID } from 'node:crypto';
import type { Server as SocketIOServer } from 'socket.io';
import { queryAll, run, type DbHandle } from './db.js';

/**
 * Visitas ao perfil num aviso só (31/12/2026): quem acabava de chegar recebia
 * um aviso por visita, 15 em duas horas. Enquanto a pessoa não vê o aviso, as
 * visitas seguintes entram nele; depois de visto (ou de 24 h), começa outro.
 */
const JANELA_MS = 24 * 3_600_000;
const NOMES_GUARDADOS = 30;
type Pessoa = { id: string; name: string };

export function textoDaVisita(nomes: string[], total: number): string {
  if (total <= 1) return `${nomes[0]} visitou seu perfil.`;
  if (total === 2) return `${nomes[0]} e ${nomes[1]} visitaram seu perfil.`;
  return `${nomes[0]} e mais ${total - 1} pessoas visitaram seu perfil.`;
}

// Duas visitas no mesmo instante não podem ler o mesmo aviso e perder uma.
const fila = new Map<string, Promise<unknown>>();

export function avisarVisita(
  ctx: { db: DbHandle; io?: SocketIOServer },
  v: { userId: string; actorId: string; actorName: string; actorAvatar: string | null },
): Promise<void> {
  const vez = (fila.get(v.userId) ?? Promise.resolve()).catch(() => {}).then(() => gravar(ctx, v));
  fila.set(v.userId, vez);
  void vez.catch(() => {}).finally(() => { if (fila.get(v.userId) === vez) fila.delete(v.userId); });
  return vez;
}

async function gravar(
  { db, io }: { db: DbHandle; io?: SocketIOServer },
  v: { userId: string; actorId: string; actorName: string; actorAvatar: string | null },
) {
  const agora = new Date();
  const createdAt = agora.toISOString();
  const abertos = (await queryAll(
    db,
    "SELECT id, data_json FROM notifications WHERE user_id = ? AND type = 'profile.visited' AND is_read = 0 AND created_at > ? ORDER BY created_at DESC LIMIT 5",
    [v.userId, new Date(agora.getTime() - JANELA_MS).toISOString()],
  )) as Array<{ id: string; data_json: string | null }>;

  // Avisos sem a lista de pessoas (os antigos) ficam como estão.
  let aviso: { id: string; pessoas: Pessoa[]; total: number; desde: string } | null = null;
  for (const linha of abertos) {
    try {
      const d = JSON.parse(String(linha.data_json || '{}'));
      if (Array.isArray(d.pessoas) && Date.parse(d.desde) > agora.getTime() - JANELA_MS) {
        aviso = { id: String(linha.id), pessoas: d.pessoas, total: Number(d.total) || d.pessoas.length, desde: String(d.desde) };
        break;
      }
    } catch { /* aviso com dados ilegíveis: começa outro */ }
  }

  const jaEstava = !!aviso?.pessoas.some((p) => p.id === v.actorId);
  const pessoas = [{ id: v.actorId, name: v.actorName }, ...(aviso?.pessoas ?? []).filter((p) => p.id !== v.actorId)].slice(0, NOMES_GUARDADOS);
  const total = aviso ? aviso.total + (jaEstava ? 0 : 1) : 1;
  const data = { actorId: v.actorId, actorName: v.actorName, actorAvatar: v.actorAvatar, visitedAt: createdAt, pessoas, total, desde: aviso?.desde ?? createdAt };
  const title = 'Visitaram seu perfil';
  const description = textoDaVisita(pessoas.map((p) => p.name), total);
  const id = aviso?.id ?? randomUUID();

  if (aviso) {
    await run(db, 'UPDATE notifications SET description = ?, data_json = ?, created_at = ? WHERE id = ?', [description, JSON.stringify(data), createdAt, id]);
  } else {
    await run(
      db,
      "INSERT INTO notifications (id, user_id, type, title, description, data_json, is_read, created_at) VALUES (?, ?, 'profile.visited', ?, ?, ?, 0, ?)",
      [id, v.userId, title, description, JSON.stringify(data), createdAt],
    );
    // Só a primeira visita aparece na hora; as seguintes não abrem janelinha nem somam no sino.
    io?.to(`user:${v.userId}`).emit('notification.created', { id, type: 'profile.visited', title, description, data, isRead: false, createdAt });
  }
}
