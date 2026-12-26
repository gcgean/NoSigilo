import { describe, expect, it } from 'vitest';
import { sugestaoDeEncontro } from './planos';

const datas = { sexta: '2026-12-25', sabado: '2026-12-26', domingo: '2026-12-27' };
const s = (dias: any[], oQue: any[], hoje: string, horaAgora: number) => sugestaoDeEncontro({ dias, oQue, datas }, { hoje, horaAgora })?.texto ?? null;

describe('sugestão pronta de encontro', () => {
  it('primeiro dia em comum, com o lugar mais leve que os dois querem', () => {
    expect(s(['sabado', 'domingo'], ['conhecer', 'intimo'], '2026-12-26', 14)).toBe('Hoje, 20h, num barzinho');
    expect(s(['domingo'], ['conhecer'], '2026-12-26', 14)).toBe('Domingo, 20h, num barzinho');
    expect(s(['sabado'], ['casa', 'intimo'], '2026-12-25', 14)).toBe('Sábado, 22h, numa casa de swing');
    expect(s(['domingo'], ['intimo'], '2026-12-26', 14)).toBe('Domingo, 20h, num motel');
  });
  it('hoje só com folga; tarde demais vai para o próximo dia, e sem dia não sugere', () => {
    expect(s(['sabado', 'domingo'], ['conhecer'], '2026-12-26', 19.2)).toBe('Hoje, 22h, num barzinho');
    expect(s(['sabado', 'domingo'], ['conhecer'], '2026-12-26', 20.5)).toBe('Domingo, 20h, num barzinho');
    expect(s(['sabado'], ['conhecer'], '2026-12-26', 21)).toBeNull();
    expect(s(['sexta'], ['conhecer'], '2026-12-26', 10)).toBeNull();
  });
});
