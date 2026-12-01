import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { trocaGeneroService } from '@/services/api';

const TIPOS = ['Homem', 'Mulher', 'Casal (Ele/Ela)', 'Casal (Ele/Ele)', 'Casal (Ela/Ela)', 'Transexual', 'Crossdresser (CD)', 'Travesti'];

/**
 * Admin: muda o tipo do perfil na hora (ex.: homem cadastrado como mulher).
 * Usado em Usuários, Denúncias e Verificações. A pessoa perde o selo de
 * verificada e o prazo grátis nunca aumenta (regra no servidor).
 */
export default function MudarTipoDoPerfil({ userId, nome, generoAtual, onMudou, className }: {
  userId: string;
  nome: string;
  generoAtual?: string | null;
  onMudou?: (novo: string) => void;
  className?: string;
}) {
  const { toast } = useToast();
  const [ocupado, setOcupado] = useState(false);

  const mudar = async (novo: string) => {
    if (!novo || novo === generoAtual) return;
    const de = generoAtual ? ` de "${generoAtual}"` : '';
    if (!window.confirm(`Mudar o tipo de ${nome}${de} para "${novo}"?\n\nSe estiver verificada, perde o selo. O tempo grátis não aumenta. A pessoa recebe um aviso.`)) return;
    setOcupado(true);
    try {
      const r = await trocaGeneroService.mudarPeloAdmin(userId, novo);
      toast({ title: `${nome} agora é "${novo}"`, description: r.perdeuVerificacao ? 'Perdeu o selo de verificada.' : 'A pessoa foi avisada nas notificações.' });
      onMudou?.(novo);
    } catch (e: any) {
      toast({ title: 'Não deu para mudar o tipo', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <label className={cn('inline-flex items-center gap-1 rounded-md border border-sky-500/50 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-300', className)} title="Corrigir o tipo do perfil (contra fakes)">
      {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span aria-hidden>⚧</span>}
      <select
        aria-label={`Mudar o tipo do perfil de ${nome}`}
        className="cursor-pointer bg-transparent outline-none"
        value=""
        disabled={ocupado}
        onChange={(e) => void mudar(e.target.value)}
      >
        <option value="">Mudar tipo…</option>
        {TIPOS.filter((t) => t !== generoAtual).map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
    </label>
  );
}
