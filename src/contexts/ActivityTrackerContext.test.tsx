import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const registrar = vi.fn().mockResolvedValue({ streak: 1, maxStreak: 1, streakRegistered: false, alreadyDoneToday: true, streakBroken: false });
vi.mock('@/services/api', () => ({ feedService: { registerActivity: (a: string) => registrar(a) } }));

import { ActivityTrackerProvider, useActivityTracker } from './ActivityTrackerContext';

let agir: () => void = () => {};
function Botao() { const { registerActivity } = useActivityTracker(); agir = () => registerActivity('like'); return null; }

describe('primeira interação do dia', () => {
  afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); });
  it('conta uma vez por dia, e de novo depois da meia-noite com o app aberto', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 23, 50) });
    render(<ActivityTrackerProvider><Botao /></ActivityTrackerProvider>);
    await act(async () => { agir(); });
    await act(async () => { agir(); });
    expect(registrar).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(2026, 11, 27, 0, 5));
    await act(async () => { agir(); });
    expect(registrar).toHaveBeenCalledTimes(2);
  });
});
