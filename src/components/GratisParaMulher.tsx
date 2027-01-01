import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import VerificacaoPerfil from '@/components/VerificacaoPerfil';

/** Mulher nunca paga: com o perfil verificado, o acesso é livre e sem prazo. */
export const naoPrecisaPagar = (user?: { gender?: string | null } | null) => String(user?.gender || '') === 'Mulher';

/**
 * Entra no lugar da oferta de assinatura quando quem está vendo é mulher. Até
 * 01/01/2027 a janela mostrava o preço e não dizia que para ela é grátis: 75
 * mulheres viram em 30 dias e 49 não se verificaram.
 */
export default function GratisParaMulher({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent overlayClassName="z-[80]" className="z-[80] max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl p-5">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="text-2xl">Para você, é grátis</DialogTitle>
          <DialogDescription className="text-base">Falta só verificar seu perfil com uma foto. Não precisa mostrar o rosto.</DialogDescription>
        </DialogHeader>
        <VerificacaoPerfil />
      </DialogContent>
    </Dialog>
  );
}
