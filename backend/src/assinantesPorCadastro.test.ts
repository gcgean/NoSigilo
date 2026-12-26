import { describe, expect, it } from 'vitest';
import { assinantesPorCadastro } from './assinantesPorCadastro.js';

describe('assinantes por leva de cadastros', () => {
  it('conta no dia do cadastro, pelo cliente ou pelo e-mail, uma vez por conta', () => {
    const r = assinantesPorCadastro([
      { criadoEm: '2026-12-01T02:00:00.000Z', hub: 'h1', email: 'a@x.com' }, // 30/11 23h em Brasília
      { criadoEm: '2026-12-01T12:00:00.000Z', hub: '', email: 'b@x.com' },
      { criadoEm: '2026-12-01T13:00:00.000Z', hub: '', email: '' },
      { criadoEm: '', hub: 'h1', email: '' },
    ], [
      { customerId: 'h1', email: 'a@x.com' }, { customerId: 'h1', email: 'a@x.com' },
      { customerId: null, email: 'B@x.com ' }, { customerId: null, email: null },
    ]);
    expect(r.porDia).toEqual({ '2026-11-30': { cadastros: 1, assinaram: 1 }, '2026-12-01': { cadastros: 2, assinaram: 1 } });
    expect(r.porMes).toEqual({ '2026-11': { cadastros: 1, assinaram: 1 }, '2026-12': { cadastros: 2, assinaram: 1 } });
  });
});
