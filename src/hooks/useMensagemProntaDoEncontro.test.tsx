import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMensagemProntaDoEncontro } from './useMensagemProntaDoEncontro';
import { mensagemDoEncontro } from '@/utils/planos';

const datas = { sabado: '2999-01-05', domingo: '2999-01-06' };
const combinou = { conversationId: 'c1', senderId: 'a', encontro: { tipo: 'combinou' as const, dias: ['sabado' as const], oQue: [], datas } };
const usar = (inicial: object = {}, textoInicial = '') => renderHook((p: any) => {
  const [texto, setTexto] = useState(textoInicial);
  const pronta = useMensagemProntaDoEncontro({ conversa: 'c1', mensagens: [combinou], carregando: false, podeConversar: true, souCasal: true, outroEhCasal: false, ...p, texto, setTexto });
  return { texto, setTexto, pronta };
}, { initialProps: inicial });

describe('mensagem pronta quando os dois topam', () => {
  it('texto conforme quem escreve, quem lê e os dias que restam', () => {
    const c = { dias: ['sexta', 'sabado', 'domingo'] as any, datas: { sexta: '2026-12-25', sabado: '2026-12-26', domingo: '2026-12-27' } };
    expect(mensagemDoEncontro(c, { hoje: '2026-12-26', souCasal: true, outroEhCasal: true })).toBe('Oi! Adoramos que vocês toparam 😊 Fica melhor para vocês hoje ou domingo?');
    expect(mensagemDoEncontro(c, { hoje: '2026-12-27', souCasal: false, outroEhCasal: false })).toBe('Oi! Adorei que você topou 😊 Que horas fica bom para você hoje?');
    expect(mensagemDoEncontro({ ...c, dias: ['sexta'] }, { hoje: '2026-12-24', souCasal: false, outroEhCasal: true })).toContain('para vocês na sexta?');
    expect(mensagemDoEncontro(c, { hoje: '2026-12-28', souCasal: false, outroEhCasal: true })).toBeNull();
  });
  it('escreve no campo uma vez; quem apaga não recebe de novo', () => {
    const { result } = usar();
    expect(result.current.texto).toBe('Oi! Adoramos que você topou 😊 Que horas fica bom para você no sábado?');
    expect(result.current.pronta).toBe(true);
    act(() => result.current.setTexto(''));
    expect(result.current.texto).toBe('');
    expect(result.current.pronta).toBe(false);
  });
  it('se o outro escrever antes, o texto intocado sai; o que a pessoa mudou fica', () => {
    const chegou = { mensagens: [combinou, { conversationId: 'c1', senderId: 'b' }] };
    const a = usar(); a.rerender(chegou);
    expect(a.result.current.texto).toBe('');
    const b = usar(); act(() => b.result.current.setTexto('Oi, que tal às 20h?')); b.rerender(chegou);
    expect(b.result.current.texto).toBe('Oi, que tal às 20h?');
  });
  it('não mexe em rascunho, em outra conversa, enquanto carrega nem para quem não pode escrever', () => {
    expect(usar({}, 'meu rascunho').result.current.texto).toBe('meu rascunho');
    expect(usar({ conversa: 'c2' }).result.current.texto).toBe('');
    expect(usar({ carregando: true }).result.current.texto).toBe('');
    expect(usar({ podeConversar: false }).result.current.texto).toBe('');
  });
});
