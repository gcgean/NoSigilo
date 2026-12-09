import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { consumirSaidaParaCartao } from '@/utils/saidaParaCartao';

/**
 * Voltou da página do cartão sem pagar (seta do navegador): oferece o Pix na
 * hora. Quem já está com acesso liberado ou é de Portugal não vê.
 */
export default function OfertaPixAposCartao() {
  const { user } = useAuth();
  const location = useLocation();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    const conferir = () => {
      if (!user) return;
      // A /bem-vindo já trata quem volta pelo botão do Stripe.
      if (window.location.pathname.startsWith('/bem-vindo')) return;
      if (!consumirSaidaParaCartao()) return;
      if (String(user.hubAccessStatus || '').toLowerCase() === 'licensed' || user.dePortugal) return;
      setAberto(true);
    };
    conferir();
    // Voltar pela seta pode restaurar a página do cache sem montar de novo.
    const aoMostrar = (e: PageTransitionEvent) => { if (e.persisted) conferir(); };
    window.addEventListener('pageshow', aoMostrar);
    return () => window.removeEventListener('pageshow', aoMostrar);
  }, [user, location.pathname]);

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Não deu certo no cartão? 💜</DialogTitle>
          <DialogDescription>
            Assine com <strong className="text-foreground">Pix</strong>: é aprovado na hora e o seu acesso libera na mesma hora.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Button
            className="h-11 gap-2 bg-gradient-primary font-bold hover:opacity-90"
            // Carrega de novo: a tela de planos lê o ?metodo só ao abrir.
            onClick={() => { setAberto(false); window.location.href = '/subscriptions?metodo=pix'; }}
          >
            <QrCode className="h-5 w-5" /> Assinar com Pix
          </Button>
          <Button variant="ghost" onClick={() => setAberto(false)}>Agora não</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
