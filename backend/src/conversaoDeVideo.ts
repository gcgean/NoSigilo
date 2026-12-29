/**
 * Conversão de vídeo: argumentos do ffmpeg, tempo máximo e a fila.
 *
 * 29/12/2026: arquivos que se dizem com 90.000 quadros por segundo faziam o
 * ffmpeg fabricar todos esses quadros. Um vídeo de 5 minutos rodou 19 horas sem
 * terminar; dois deles ocuparam as duas vagas e 574 vídeos ficaram presos por
 * três dias. Por isso: teto de quadros, tempo máximo e aviso de fila parada.
 */
export const QUADROS_POR_SEGUNDO_MAX = 60;
export const DURACAO_MAX_SEGUNDOS = 300;
/** Passou disso, para a conversão e fica o arquivo original. */
export const TEMPO_MAX_CONVERSAO_MS = 25 * 60_000;

export function argumentosDaConversao(entrada: string, saida: string, filtroDaMarca?: string): string[] {
  const escala = "scale='min(1280,iw)':-2";
  return [
    '-y',
    '-i', entrada,
    '-t', String(DURACAO_MAX_SEGUNDOS),
    '-vf', filtroDaMarca ? `${escala},${filtroDaMarca}` : escala,
    '-fpsmax', String(QUADROS_POR_SEGUNDO_MAX),
    '-c:v', 'libx264',
    '-preset', 'faster',
    // No máximo 2 núcleos por vídeo: sobra CPU para o site.
    '-threads', '2',
    '-crf', '24',
    '-maxrate', '2500k',
    '-bufsize', '5000k',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ac', '2',
    '-ar', '48000',
    saida,
  ];
}

type Espera = { seguir: () => void; desde: number };

/**
 * Poucas conversões por vez. Vídeo recém-enviado passa na frente dos atrasados
 * (retomados depois de um reinício), senão quem posta agora espera a fila toda.
 */
export class FilaDeVideo {
  private comprimindo = 0;
  private novos: Espera[] = [];
  private atrasados: Espera[] = [];
  private ultimoAndamento: number;
  private cortados = 0;

  constructor(private readonly emParalelo: number, private readonly agora: () => number = Date.now) {
    this.ultimoAndamento = agora();
  }

  async esperarVez(atrasado = false): Promise<void> {
    if (this.comprimindo < this.emParalelo) {
      // Fila estava vazia: o tempo parado antes disso não conta.
      if (this.comprimindo === 0) this.ultimoAndamento = this.agora();
      this.comprimindo++;
      return;
    }
    await new Promise<void>((seguir) => (atrasado ? this.atrasados : this.novos).push({ seguir, desde: this.agora() }));
  }

  /** Passa a vaga direto para o próximo (sem brecha para um terceiro entrar). */
  liberarVez(): void {
    this.ultimoAndamento = this.agora();
    const proximo = this.novos.shift() ?? this.atrasados.shift();
    if (proximo) proximo.seguir();
    else this.comprimindo = Math.max(0, this.comprimindo - 1);
  }

  /** Uma conversão passou do tempo máximo e foi parada. */
  registrarCorte(): void { this.cortados++; }

  /** Quantas foram paradas desde a última pergunta (para avisar uma vez só). */
  retirarCortes(): number {
    const n = this.cortados;
    this.cortados = 0;
    return n;
  }

  estado() {
    const t = this.agora();
    const esperando = this.novos.length + this.atrasados.length;
    return {
      comprimindo: this.comprimindo,
      esperando,
      /** Há quanto tempo nada termina, com gente esperando. */
      semAndamentoMs: esperando > 0 ? t - this.ultimoAndamento : 0,
      /** Espera do vídeo recém-enviado mais antigo. */
      esperaDoNovoMs: this.novos.length > 0 ? t - this.novos[0].desde : 0,
    };
  }
}

export const FILA_SEM_ANDAMENTO_MS = 40 * 60_000;
export const ESPERA_DO_NOVO_MS = 60 * 60_000;

/** Texto do aviso no Telegram quando a fila travou ou está lenta demais; null se está tudo bem. */
export function avisoDeFilaParada(e: ReturnType<FilaDeVideo['estado']>): string | null {
  const min = (ms: number) => Math.round(ms / 60_000);
  if (e.semAndamentoMs >= FILA_SEM_ANDAMENTO_MS) {
    return `🎬 Fila de vídeos PARADA: nenhum vídeo termina há ${min(e.semAndamentoMs)} minutos e ${e.esperando} estão esperando. As publicações com vídeo ficam escondidas até isso ser resolvido.`;
  }
  if (e.esperaDoNovoMs >= ESPERA_DO_NOVO_MS) {
    return `🎬 Fila de vídeos lenta: um vídeo enviado há ${min(e.esperaDoNovoMs)} minutos ainda não foi convertido (${e.esperando} na fila). A publicação só aparece quando terminar.`;
  }
  return null;
}
