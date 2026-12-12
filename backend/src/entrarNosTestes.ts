// Só para os testes: entra com e-mail e senha e devolve o token, passando pelos
// mesmos passos que a tela de login. Conta comum recebe o token direto; admin
// confirma o código do e-mail (o previewCode que o servidor devolve fora de
// produção) e configura o aplicativo autenticador, como na primeira vez real.
import request from 'supertest';
import type express from 'express';
import { codigoDoPasso, passoAtual } from './totp.js';

export async function entrarNosTestes(app: express.Express, email: string, password: string): Promise<string> {
  const login = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
  if (login.body.token) return String(login.body.token);
  if (!login.body.requires2fa || login.body.method === 'totp') {
    throw new Error(`login de teste inesperado: ${JSON.stringify(login.body)}`);
  }
  const passo2 = await request(app).post('/api/auth/login/2fa')
    .send({ challengeId: login.body.challengeId, code: login.body.previewCode }).expect(200);
  if (passo2.body.token) return String(passo2.body.token);
  const ativar = await request(app).post('/api/auth/login/totp-setup')
    .send({ setupToken: passo2.body.setupToken, code: codigoDoPasso(String(passo2.body.secret), passoAtual()) }).expect(200);
  return String(ativar.body.token);
}
