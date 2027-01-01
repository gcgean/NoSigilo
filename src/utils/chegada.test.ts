import { describe, expect, it } from 'vitest';
import { acabouDeChegar, feedLimpoPara, primeiroDia } from './chegada';
import { getNotificationHref } from './notificationNavigation';

const agora = Date.parse('2026-12-31T15:00:00Z');
const ha = (h: number) => ({ createdAt: new Date(agora - h * 3_600_000).toISOString() });

describe('quem acabou de chegar', () => {
  it('Feed limpo por 3 dias; avisos do topo esperam 24 h', () => {
    expect([acabouDeChegar(ha(2), agora), primeiroDia(ha(2), agora)]).toEqual([true, true]);
    expect([acabouDeChegar(ha(30), agora), primeiroDia(ha(30), agora)]).toEqual([true, false]);
    expect(acabouDeChegar(ha(73), agora)).toBe(false);
  });
  it('o Feed limpo aparece no padrão e sai quando a pessoa escolhe aba ou distância', () => {
    expect(feedLimpoPara(ha(2), 'all', null, agora)).toBe(true);
    expect(feedLimpoPara(ha(2), 'favorites', null, agora)).toBe(false);
    expect(feedLimpoPara(ha(2), 'all', 25, agora)).toBe(false);
    expect(feedLimpoPara(ha(80), 'all', null, agora)).toBe(false);
  });
  it('sem a data de cadastro, vale a tela de sempre', () => {
    expect(acabouDeChegar({}, agora)).toBe(false);
    expect(acabouDeChegar(null, agora)).toBe(false);
  });
  it('aviso com várias visitas abre a lista; com uma só, o perfil', () => {
    const n = (pessoas: object[]) => ({ type: 'profile.visited', data: { actorId: 'a', pessoas } });
    expect(getNotificationHref(n([{ id: 'a' }, { id: 'b' }]))).toBe('/notifications');
    expect(getNotificationHref(n([{ id: 'a' }]))).toContain('/users/a');
  });
});
