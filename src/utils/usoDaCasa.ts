import apiClient from '@/utils/apiClient';

// Como a pessoa vê A Casa (11/12/2026, pedido do dono): visão do mapa (3D,
// planta, por dentro), escolha ao tocar na sala, tempo "por dentro" e o fundo
// 3D atrás do chat. Só mede: falha em silêncio e nunca segura a tela.
export type EventoUsoCasa =
  | 'mapa_abriu'      // detalhe: visão inicial + o que o aparelho aguenta (ex.: "3d|dentro_ok")
  | 'mapa_modo'       // detalhe: 3d | planta | dentro (trocou pelo botão)
  | 'sala_escolha'    // detalhe: chat | dentro | cancelou
  | 'dentro_saiu'     // detalhe: segundos que ficou por dentro
  | 'fundo3d'         // detalhe: ligou | desligou
  | 'casais_viu'      // cartão "Combinam com vocês"; detalhe: quantas pessoas
  | 'casais_chamou'   // detalhe: mesma_sala | outra_sala
  | 'casais_abriu'
  | 'casais_fechou';

const ultimos = new Map<string, number>();

export function registrarUsoCasa(evento: EventoUsoCasa, detalhe?: string | number | null) {
  try {
    const d = detalhe == null ? '' : String(detalhe).slice(0, 40);
    const chave = `${evento}|${d}`;
    const agora = Date.now();
    if (agora - (ultimos.get(chave) ?? 0) < 3000) return; // re-render conta uma vez
    ultimos.set(chave, agora);
    void apiClient.post('/casa/uso', { evento, detalhe: d || undefined }).catch(() => undefined);
  } catch {
    // medição nunca atrapalha
  }
}
