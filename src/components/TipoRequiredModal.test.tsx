import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getMe = vi.fn();
const updateProfile = vi.fn();
const updateUser = vi.fn();
let user: any;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, updateUser }) }));
vi.mock('@/services/api', () => ({ authService: { getMe: () => getMe() }, profileService: { updateProfile: (d: any) => updateProfile(d) } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

import TipoRequiredModal from './TipoRequiredModal';

describe('TipoRequiredModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    user = { id: 'u1' };
    updateProfile.mockResolvedValue({});
  });

  it('pede o tipo e só salva depois de confirmar', async () => {
    getMe.mockResolvedValue({ gender: null });
    render(<TipoRequiredModal />);
    const confirmar = await screen.findByRole('button', { name: 'Confirmar' });
    expect(confirmar).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Sou homem' }));
    expect(updateProfile).not.toHaveBeenCalled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ gender: 'Homem' }));
    expect(updateProfile).toHaveBeenCalledWith({ gender: 'Homem' });
  });

  it('não pergunta a quem já tem tipo, nem consulta o servidor', () => {
    user = { id: 'u1', gender: 'Mulher' };
    const { container } = render(<TipoRequiredModal />);
    expect(container).toBeEmptyDOMElement();
    expect(getMe).not.toHaveBeenCalled();
  });

  it('dado velho no aparelho: usa o tipo do servidor sem perguntar', async () => {
    getMe.mockResolvedValue({ gender: 'Mulher' });
    render(<TipoRequiredModal />);
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ gender: 'Mulher' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('servidor fora do ar ou perfil vitrine: não trava ninguém', async () => {
    getMe.mockRejectedValueOnce(new Error('x'));
    const { unmount } = render(<TipoRequiredModal />);
    await waitFor(() => expect(getMe).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    getMe.mockResolvedValue({ gender: null, isShowcase: true });
    render(<TipoRequiredModal />);
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
