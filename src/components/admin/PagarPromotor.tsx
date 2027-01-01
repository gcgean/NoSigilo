import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { lerChavePix, montarCodigoPix, NOME_DO_TIPO } from '@/utils/pixParaPagar';

export type PromotorAPagar = { userId: string; fullName: string; pixKey: string; whatsapp: string | null; approvedCents: number };

const reais = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Janela de pagamento de um promotor: QR Code com chave e valor prontos. Só
 * registra como pago quando o dono toca em "Já fiz o Pix". Depois oferece o
 * próximo da fila, em outro toque, para um clique duplo nunca pagar dois.
 */
export default function PagarPromotor({ promotor, proximo, onPago, onProximo, onFechar }: {
  promotor: PromotorAPagar;
  proximo: PromotorAPagar | null;
  /** Registra o pagamento; false = não registrou (a janela continua aberta). */
  onPago: (promotor: PromotorAPagar) => Promise<boolean>;
  onProximo: () => void;
  onFechar: () => void;
}) {
  const { toast } = useToast();
  const [situacao, setSituacao] = useState<'aberto' | 'registrando' | 'pago'>('aberto');
  const [outroTipo, setOutroTipo] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const registrando = useRef(false);

  const lida = lerChavePix(promotor.pixKey, promotor.whatsapp);
  const usada = lida && outroTipo && lida.alternativa ? lida.alternativa : lida;
  const codigo = usada ? montarCodigoPix({ chave: usada.chave, nome: promotor.fullName, centavos: promotor.approvedCents }) : null;

  useEffect(() => {
    let vale = true;
    setQr(null);
    if (codigo) void QRCode.toDataURL(codigo, { width: 480, margin: 2, errorCorrectionLevel: 'M' }).then((url) => { if (vale) setQr(url); }, () => undefined);
    return () => { vale = false; };
  }, [codigo]);

  const copiar = (texto: string, aviso: string) => {
    void navigator.clipboard.writeText(texto).then(
      () => toast({ title: aviso }),
      () => toast({ title: 'Não foi possível copiar', variant: 'destructive' }),
    );
  };

  const registrar = async () => {
    if (registrando.current) return;
    registrando.current = true;
    setSituacao('registrando');
    const deuCerto = await onPago(promotor).catch(() => false);
    registrando.current = false;
    setSituacao(deuCerto ? 'pago' : 'aberto');
  };

  return (
    <Dialog open onOpenChange={(aberta) => { if (!aberta && !registrando.current) onFechar(); }}>
      <DialogContent className="max-h-[95dvh] max-w-sm overflow-y-auto">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="break-words">{promotor.fullName}</DialogTitle>
          <DialogDescription className="text-2xl font-bold text-emerald-600">{reais(promotor.approvedCents)}</DialogDescription>
        </DialogHeader>

        {situacao === 'pago' ? (
          <div className="space-y-4">
            <p className="flex items-center gap-2 font-medium text-emerald-600"><CheckCircle2 className="h-5 w-5" /> Pagamento registrado</p>
            {proximo ? (
              <Button className="h-auto min-h-11 w-full gap-2 whitespace-normal" onClick={onProximo}>
                Próximo: {proximo.fullName}, {reais(proximo.approvedCents)} <ArrowRight className="h-4 w-4 shrink-0" />
              </Button>
            ) : <p className="text-sm text-muted-foreground">Não falta ninguém na fila.</p>}
            <Button variant="outline" className="h-11 w-full" onClick={onFechar}>Fechar</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {usada && codigo ? (
              <>
                <div className="mx-auto flex aspect-square w-full max-w-[240px] items-center justify-center rounded-xl bg-white p-1">
                  {qr ? <img src={qr} alt={`QR Code do Pix de ${reais(promotor.approvedCents)} para ${promotor.fullName}`} className="h-full w-full" /> : <Loader2 className="h-6 w-6 animate-spin text-neutral-400" />}
                </div>
                <p className="break-all text-center text-sm">{NOME_DO_TIPO[usada.tipo]}: <strong>{usada.chave}</strong></p>
                {lida?.alternativa && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> Esta chave pode ser CPF ou celular. Confira o nome no banco.</p>
                    <button type="button" onClick={() => setOutroTipo((v) => !v)} className="mt-1 min-h-9 pl-6 font-medium underline">
                      Usar como {NOME_DO_TIPO[outroTipo ? lida.tipo : lida.alternativa.tipo]}
                    </button>
                  </div>
                )}
                <Button variant="outline" className="h-11 w-full gap-2" onClick={() => copiar(codigo, 'Código Pix copiado')}><Copy className="h-4 w-4" /> Copiar código Pix</Button>
              </>
            ) : (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> Esta chave parece errada, por isso não gerei o QR Code.</p>
                <p className="break-all pl-6"><strong>{promotor.pixKey || 'Sem chave cadastrada'}</strong></p>
              </div>
            )}
            <Button className="h-11 w-full gap-2 bg-emerald-500 text-white hover:bg-emerald-600" onClick={() => void registrar()} disabled={situacao === 'registrando'}>
              {situacao === 'registrando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Já fiz o Pix
            </Button>
            <p className="text-center text-xs text-muted-foreground">Confira o nome no banco antes de confirmar.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
