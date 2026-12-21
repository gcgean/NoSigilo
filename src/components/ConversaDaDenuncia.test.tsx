// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ConversaDaDenuncia from './ConversaDaDenuncia';

vi.mock('@/utils/apiClient', () => ({
  default: {
    get: vi.fn(async (url: string) => ({
      data: url.endsWith('/conversas')
        ? { conversas: [{ id: 'c1', com: { id: 'b', nome: 'Pessoa B', genero: 'Homem' }, mensagens: 1, doDenunciado: 1, ultima: null, ehQuemDenunciou: true }] }
        : { conversa: 'c1', ehQuemDenunciou: true, denunciante: { id: 'b', nome: 'Pessoa B' }, denunciado: { id: 'a', nome: 'Pessoa A' }, mensagens: [{ id: 'm1', de: 'denunciado', texto: 'oi teste', em: '2026-12-18T07:47:00Z', apagada: false, viaRadar: false, midia: null }] },
    })),
  },
}));

function Tela() {
  const [id, setId] = useState<string | null>(null);
  return <><button onClick={() => setId('r1')}>abrir</button><ConversaDaDenuncia reportId={id} onFechar={() => setId(null)} /></>;
}
const abrirConversa = async () => {
  fireEvent.click(screen.getByText('abrir'));
  fireEvent.click(await screen.findByText('Pessoa B'));
  await screen.findByText('oi teste');
};

describe('conversa da denúncia: voltar como em aplicativo', () => {
  beforeEach(() => window.history.replaceState(null, ''));
  afterEach(cleanup);

  it('o gesto de voltar vai da conversa para a lista e da lista fecha a janela', async () => {
    render(<Tela />);
    await abrirConversa();
    act(() => window.history.back());
    await screen.findByText('Conversas do denunciado');
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('o X fecha tudo de uma vez, sem deixar passo sobrando no histórico', async () => {
    render(<Tela />);
    await abrirConversa();
    fireEvent.click(screen.getByText('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.history.state?.denuncia ?? 0).toBe(0);
  });
});
