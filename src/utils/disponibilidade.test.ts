import { describe, expect, it } from 'vitest';
import { quandoPerguntar } from './disponibilidade';

const quinta = new Date(2026, 11, 24, 10); const domingo = new Date(2026, 11, 27, 10); const terca = new Date(2026, 11, 22, 10);
const base = { status: null, planosLiberados: true, caminho: '/feed', agora: quinta, perguntadoEm: null, domingoVistoEm: null };

describe('pergunta de disponibilidade', () => {
  it('de quinta a domingo pergunta mesmo a quem já respondeu semana ou mês, uma vez por dia', () => {
    for (const status of [null, 'now', 'week', 'month']) expect(quandoPerguntar({ ...base, status })).toBe('planos');
    expect(quandoPerguntar({ ...base, perguntadoEm: quinta.toDateString() })).toBe('nao');
    expect(quandoPerguntar({ ...base, perguntadoEm: terca.toDateString() })).toBe('planos');
  });
  it('de segunda a quarta, ou sem os planos, só pergunta a quem está sem resposta', () => {
    expect(quandoPerguntar({ ...base, agora: terca })).toBe('sim');
    expect(quandoPerguntar({ ...base, agora: terca, status: 'week' })).toBe('nao');
    expect(quandoPerguntar({ ...base, planosLiberados: false, status: 'week' })).toBe('nao');
  });
  it('não insiste com quem não quer sair nem abre por cima dos planos', () => {
    expect(quandoPerguntar({ ...base, status: 'online_only' })).toBe('nao');
    expect(quandoPerguntar({ ...base, status: 'not_looking' })).toBe('nao');
    expect(quandoPerguntar({ ...base, caminho: '/planos' })).toBe('nao');
  });
  it('no domingo espera a janela "Como foi o seu fim de semana?"', () => {
    expect(quandoPerguntar({ ...base, agora: domingo })).toBe('nao');
    expect(quandoPerguntar({ ...base, agora: domingo, domingoVistoEm: domingo.toDateString() })).toBe('planos');
  });
});
