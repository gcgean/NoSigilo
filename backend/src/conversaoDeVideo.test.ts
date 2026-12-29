import { describe, expect, it } from 'vitest';
import { argumentosDaConversao, avisoDeFilaParada, FilaDeVideo } from './conversaoDeVideo.js';

const tique = () => new Promise((r) => setTimeout(r, 0));

describe('conversão de vídeo', () => {
  it('limita os quadros por segundo e mantém a marca', () => {
    const a = argumentosDaConversao('a.mp4', 'b.mp4', 'drawtext=x');
    expect(a[a.indexOf('-fpsmax') + 1]).toBe('60');
    expect(a.indexOf('-fpsmax')).toBeGreaterThan(a.indexOf('-i')); // opção da saída
    expect(a[a.indexOf('-vf') + 1]).toBe("scale='min(1280,iw)':-2,drawtext=x");
    expect(a[a.length - 1]).toBe('b.mp4');
  });

  it('duas por vez, novo na frente do atrasado', async () => {
    const f = new FilaDeVideo(2);
    const ordem: string[] = [];
    const entrar = (n: string, atrasado = false) => void f.esperarVez(atrasado).then(() => ordem.push(n));
    entrar('velho1', true); entrar('velho2', true); entrar('velho3', true); entrar('novo1'); entrar('novo2');
    await tique();
    expect(ordem).toEqual(['velho1', 'velho2']);
    expect(f.estado()).toMatchObject({ comprimindo: 2, esperando: 3 });
    f.liberarVez(); await tique();
    f.liberarVez(); await tique();
    f.liberarVez(); await tique();
    expect(ordem).toEqual(['velho1', 'velho2', 'novo1', 'novo2', 'velho3']);
    f.liberarVez(); f.liberarVez();
    expect(f.estado()).toMatchObject({ comprimindo: 0, esperando: 0 });
  });

  it('avisa quando nada termina e para de avisar quando anda', async () => {
    let t = 0;
    const f = new FilaDeVideo(1, () => t);
    t = 5 * 3600_000; // fila vazia por horas não é fila parada
    await f.esperarVez();
    void f.esperarVez(true);
    expect(avisoDeFilaParada(f.estado())).toBeNull();
    t += 41 * 60_000;
    expect(avisoDeFilaParada(f.estado())).toContain('PARADA');
    f.liberarVez();
    expect(avisoDeFilaParada(f.estado())).toBeNull();
  });

  it('conta os cortes uma vez só', () => {
    const f = new FilaDeVideo(1);
    f.registrarCorte(); f.registrarCorte();
    expect(f.retirarCortes()).toBe(2);
    expect(f.retirarCortes()).toBe(0);
  });

  it('avisa quando um vídeo novo espera mais de uma hora, mas não pelos atrasados', async () => {
    let t = 0;
    const f = new FilaDeVideo(1, () => t);
    await f.esperarVez();
    void f.esperarVez(true); void f.esperarVez(true);
    t = 30 * 60_000; f.liberarVez();
    t = 61 * 60_000;
    expect(avisoDeFilaParada(f.estado())).toBeNull();
    void f.esperarVez();
    t = 90 * 60_000; f.liberarVez(); void f.esperarVez();
    t = 125 * 60_000; expect(avisoDeFilaParada(f.estado())).toBeNull();
    t = 151 * 60_000; expect(avisoDeFilaParada(f.estado())).not.toBeNull();
  });
});
