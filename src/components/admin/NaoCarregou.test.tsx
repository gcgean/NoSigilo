import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import NaoCarregou, { numeroDoPainel } from './NaoCarregou';

describe('dado do painel que não chegou', () => {
  it('nunca mostra zero de mentira', () => {
    expect(numeroDoPainel(false, true, 0)).toBe('…');
    expect(numeroDoPainel(false, false, 'R$ 0')).toBe('—');
    expect(numeroDoPainel(true, false, 0)).toBe('0'); // zero de verdade continua zero
  });

  it('diz o que faltou e tenta de novo', () => {
    const tentar = vi.fn();
    const { rerender } = render(<NaoCarregou oQue="Finanças" onTentar={tentar} />);
    expect(screen.getByRole('alert').textContent).toContain('Finanças: não carregou.');
    fireEvent.click(screen.getByRole('button'));
    expect(tentar).toHaveBeenCalledTimes(1);
    rerender(<NaoCarregou oQue="Finanças" onTentar={tentar} tentando />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });
});
