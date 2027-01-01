import { useRef, useState } from 'react';
import { Check, Copy, Loader2, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Copia também no navegador de dentro do Instagram e afins, onde o clipboard moderno falha. */
async function copiarTexto(texto: string, visivel: HTMLElement | null) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const selecao = window.getSelection();
    if (!visivel || !selecao) return false;
    try {
      selecao.selectAllChildren(visivel);
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      selecao.removeAllRanges();
    }
  }
}

type Props = {
  codigo: string;
  /** Imagem do QR code, já pronta para o src. */
  qr?: string | null;
  onCopiar?: () => void;
  /** O que acontece sozinho quando o pagamento cai. */
  aoCair?: string;
};

/**
 * O Pix pronto para pagar, igual em todas as telas (01/01/2027). Quase todo
 * mundo está no celular, e ninguém escaneia a tela do próprio celular: copiar
 * o código vem primeiro, com o passo a passo junto. O QR code fica a um toque
 * no celular e aberto no computador.
 */
export default function PixParaPagar({ codigo, qr, onCopiar, aoCair = 'seu acesso libera sozinho' }: Props) {
  const [estado, setEstado] = useState<'inicio' | 'copiado' | 'falhou'>('inicio');
  const [verQr, setVerQr] = useState(false);
  const textoDoCodigo = useRef<HTMLParagraphElement>(null);
  const copiado = estado === 'copiado';

  const copiar = async () => {
    onCopiar?.();
    setEstado((await copiarTexto(codigo, textoDoCodigo.current)) ? 'copiado' : 'falhou');
  };

  const passos = [
    'Copie o código Pix',
    'Abra o app do seu banco e escolha Pix Copia e Cola',
    `Cole, confirme e pronto: ${aoCair}`,
  ];

  return (
    <div className="space-y-4 text-left">
      {codigo && (
        <>
          <Button
            type="button"
            onClick={() => void copiar()}
            className={cn('h-14 w-full gap-2 rounded-xl text-base font-bold text-white', copiado ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-gradient-primary hover:opacity-90')}
          >
            {copiado ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
            {copiado ? 'Código copiado!' : 'Copiar código Pix'}
          </Button>
          <p role="status" className={cn('text-center text-sm font-semibold', estado === 'inicio' && 'sr-only')}>
            {copiado ? 'Agora abra o app do seu banco e cole.' : estado === 'falhou' ? 'Não deu para copiar. Segure o dedo no código abaixo e copie.' : ''}
          </p>

          <ol className="space-y-2.5">
            {passos.map((passo, i) => {
              const feito = copiado && i === 0;
              return (
                <li key={passo} className="flex items-center gap-3 text-sm">
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold', feito ? 'bg-emerald-600 text-white' : 'bg-primary/15 text-foreground')}>
                    {feito ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className={cn(copiado && i === 1 && 'font-bold')}>{passo}</span>
                </li>
              );
            })}
          </ol>

          <p ref={textoDoCodigo} className={cn('select-all rounded-lg border bg-background px-3 py-2 font-mono text-xs text-muted-foreground', estado === 'falhou' ? 'break-all' : 'truncate')}>
            {codigo}
          </p>
        </>
      )}

      {qr && (
        <div className="text-center">
          {codigo && !verQr && (
            <Button type="button" variant="ghost" onClick={() => setVerQr(true)} className="h-11 w-full gap-2 text-sm text-muted-foreground md:hidden">
              <QrCode className="h-4 w-4" /> Pagar com outro aparelho? Ver QR code
            </Button>
          )}
          <div className={cn('space-y-2', codigo && !verQr && 'hidden md:block')}>
            <p className="text-sm text-muted-foreground">{codigo ? 'Ou aponte a câmera de outro aparelho:' : 'Aponte a câmera no app do seu banco:'}</p>
            <img src={qr} alt="QR Code do Pix" className="mx-auto h-48 w-48 rounded-xl border bg-white object-contain p-2" />
          </div>
        </div>
      )}

      <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> Esperando o pagamento. Esta tela avisa quando cair.
      </p>
    </div>
  );
}
