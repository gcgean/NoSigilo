import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PixParaPagar from './PixParaPagar';

const clipboard = (writeText: () => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
afterEach(() => { delete (document as any).execCommand; });

it('copiar vem antes do QR code, e depois de copiar a tela manda abrir o banco', async () => {
  const escrever = vi.fn(async () => undefined);
  const aoCopiar = vi.fn();
  clipboard(escrever);
  render(<PixParaPagar codigo="PIX-1" qr="data:image/png;base64,AA" onCopiar={aoCopiar} />);
  const botao = screen.getByRole('button', { name: 'Copiar código Pix' });
  expect(botao.compareDocumentPosition(screen.getByAltText('QR Code do Pix')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(botao);
  await screen.findByText('Agora abra o app do seu banco e cole.');
  expect(escrever).toHaveBeenCalledWith('PIX-1');
  expect(aoCopiar).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: /Ver QR code/ }));
  expect(screen.queryByRole('button', { name: /Ver QR code/ })).toBeNull();
});

it('navegador sem clipboard: copia pelo jeito antigo; se nem assim der, avisa em vez de dizer que copiou', async () => {
  clipboard(async () => { throw new Error('bloqueado'); });
  (document as any).execCommand = vi.fn(() => true);
  render(<PixParaPagar codigo="PIX-2" />);
  fireEvent.click(screen.getByRole('button', { name: 'Copiar código Pix' }));
  await screen.findByText('Código copiado!');
  (document as any).execCommand = vi.fn(() => false);
  fireEvent.click(screen.getByRole('button', { name: 'Código copiado!' }));
  await screen.findByText(/Não deu para copiar/);
});
