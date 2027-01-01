import { expect, it } from 'vitest';
import { textoParaNotaBaixa } from './respostaDaNota.js';

it('um texto por motivo, sem perguntar o que a pessoa já contou', () => {
  expect(textoParaNotaBaixa({ motivos: ['poucos_perto', 'sem_resposta'], comentou: false, genero: 'Homem' })).toContain('boas fotos');
  const outro = textoParaNotaBaixa({ motivos: ['outro'], comentou: false, genero: 'Homem' });
  expect(outro).toContain('O que aconteceu?');
  const contou = textoParaNotaBaixa({ motivos: ['outro'], comentou: true, genero: 'Homem' });
  expect(contou).not.toContain('O que aconteceu?');
  expect(contou).toContain('vai ler o que você escreveu');
  expect(textoParaNotaBaixa({ motivos: [], comentou: true, genero: null })).toContain('vai ler o que você escreveu');
});

it('só mulher fica sabendo que mulher não paga', () => {
  const motivos = ['erro', 'dificil', 'preco', 'perfis_falsos', 'sem_resposta', 'poucos_perto', 'muitos_homens', 'outro'];
  for (const genero of ['Homem', 'Casal (Ele/Ela)', 'Travesti', null]) for (const m of motivos) for (const comentou of [true, false]) {
    expect(textoParaNotaBaixa({ motivos: [m], comentou, genero })).not.toMatch(/para mulher|não precisa pagar/i);
  }
  const ela = textoParaNotaBaixa({ motivos: ['preco'], comentou: false, genero: 'Mulher' });
  expect(ela).toContain('não precisa pagar');
  expect(ela).not.toContain('10 dias');
});
