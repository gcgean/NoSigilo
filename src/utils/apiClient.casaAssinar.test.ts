import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import apiClient, { EVENTO_CASA_ASSINAR } from './apiClient';
import { toast } from '@/hooks/use-toast';

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

const responder = (error: string) => {
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError('403', 'ERR', config, null, { status: 403, data: { error }, statusText: '', headers: {}, config });
  };
};

describe("precisa assinar n'A Casa", () => {
  const original = apiClient.defaults.adapter;
  const abrir = vi.fn();
  beforeEach(() => { vi.clearAllMocks(); window.addEventListener(EVENTO_CASA_ASSINAR, abrir); });
  afterEach(() => { apiClient.defaults.adapter = original; window.removeEventListener(EVENTO_CASA_ASSINAR, abrir); });

  it('pede a tela de oferta em vez de só avisar', async () => {
    responder('premium_required');
    await expect(apiClient.post('/casa/salao/drink', {})).rejects.toBeTruthy();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it('outro motivo de recusa não abre a oferta', async () => {
    responder('calado');
    await expect(apiClient.post('/casa/salao/mensagem', {})).rejects.toBeTruthy();
    expect(abrir).not.toHaveBeenCalled();
  });

  it("fora d'A Casa continua com o aviso de sempre", async () => {
    responder('premium_required');
    await expect(apiClient.get('/profile/visits')).rejects.toBeTruthy();
    expect(abrir).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
