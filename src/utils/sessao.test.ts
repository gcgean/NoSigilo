import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
vi.mock('@/utils/apiClient', () => ({ default: { post: (...a: unknown[]) => post(...a) } }));
import { precisaRenovar, renovarSessao } from './sessao';
import { esquecerUltimoAcesso, guardarUltimoAcesso, lerUltimoAcesso } from './ultimoAcesso';

const DIA = 86400;
const agora = () => Math.floor(Date.now() / 1000);
const token = (iat: number, dias: number, extra = {}) => `x.${btoa(JSON.stringify({ sub: 'u', iat, exp: iat + dias * DIA, ...extra }))}.y`;

describe('sessão que não cai sozinha', () => {
  beforeEach(() => { localStorage.clear(); post.mockReset(); });

  it('troca o token antigo de 7 dias na hora e o novo uma vez por dia', () => {
    expect(precisaRenovar(token(agora() - 60, 7))).toBe(true);
    expect(precisaRenovar(token(agora() - 60, 180))).toBe(false);
    expect(precisaRenovar(token(agora() - 2 * DIA, 180))).toBe(true);
  });

  it('não renova admin, vencido nem lixo', () => {
    expect(precisaRenovar(token(agora() - 2 * DIA, 7, { admin: true }))).toBe(false);
    expect(precisaRenovar(token(agora() - 8 * DIA, 7))).toBe(false);
    expect(precisaRenovar('mock-token')).toBe(false);
    expect(precisaRenovar(null)).toBe(false);
  });

  it('guarda o token novo; falha de rede não desloga', async () => {
    const velho = token(agora() - 60, 7);
    localStorage.setItem('token', velho);
    post.mockRejectedValueOnce(new Error('rede'));
    await renovarSessao();
    expect(localStorage.getItem('token')).toBe(velho);
    post.mockResolvedValueOnce({ data: { token: 'novo' } });
    await renovarSessao();
    expect(localStorage.getItem('token')).toBe('novo');
  });

  it('quem saiu durante a renovação continua fora', async () => {
    localStorage.setItem('token', token(agora() - 60, 7));
    post.mockImplementationOnce(async () => { localStorage.removeItem('token'); return { data: { token: 'novo' } }; });
    await renovarSessao();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('lembra o último acesso sem nunca guardar senha', () => {
    guardarUltimoAcesso({ metodo: 'senha', email: 'a@b.com' });
    expect(lerUltimoAcesso()).toEqual({ metodo: 'senha', email: 'a@b.com' });
    esquecerUltimoAcesso();
    expect(lerUltimoAcesso()).toBeNull();
  });
});
