import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TempoEspiando from './TempoEspiando';

describe('Tempo de quem espia', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('conta até zero, avisa uma vez e recomeça se o servidor der mais tempo', () => {
    vi.useFakeTimers();
    const onAcabou = vi.fn();
    const { container, rerender } = render(<TempoEspiando restaMs={65_000} onAcabou={onAcabou} />);
    expect(container.textContent).toContain('1:05');
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(container.textContent).toContain('1:00');
    act(() => { vi.advanceTimersByTime(70_000); });
    expect(onAcabou).toHaveBeenCalledTimes(1);
    rerender(<TempoEspiando restaMs={12_000} onAcabou={onAcabou} />);
    expect(container.textContent).toContain('0:12');
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(onAcabou).toHaveBeenCalledTimes(2);
  });
});
