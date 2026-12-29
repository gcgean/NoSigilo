import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { SilhuetaDoTipo } from '@/components/AvatarDoTipo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { authService, profileService } from '@/services/api';
import type { FormaDoTipo } from '@/utils/tipoDoPerfil';

const TIPOS: Array<{ valor: string; rotulo: string; forma: FormaDoTipo }> = [
  { valor: 'Casal (Ele/Ela)', rotulo: 'Casal: homem e mulher', forma: 'fm' },
  { valor: 'Mulher', rotulo: 'Sou mulher', forma: 'f' },
  { valor: 'Homem', rotulo: 'Sou homem', forma: 'm' },
  { valor: 'Casal (Ele/Ele)', rotulo: 'Casal: dois homens', forma: 'mm' },
  { valor: 'Casal (Ela/Ela)', rotulo: 'Casal: duas mulheres', forma: 'ff' },
  { valor: 'Transexual', rotulo: 'Pessoa trans', forma: 'f' },
  { valor: 'Crossdresser (CD)', rotulo: 'Crossdresser', forma: 'f' },
  { valor: 'Travesti', rotulo: 'Travesti', forma: 'f' },
];

const semTipo = (gender?: string | null) => !String(gender ?? '').trim();

/**
 * Pede o tipo de perfil às contas antigas que entraram pelo Google sem escolher
 * (maio a julho de 2026, ~360). Aparece uma vez só: escolheu, acabou.
 *
 * O usuário guardado no aparelho pode estar velho e vir sem o tipo, então antes
 * de perguntar confirma com o servidor. Sem resposta, não pergunta.
 */
export default function TipoRequiredModal() {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const [confirmado, setConfirmado] = useState(false);
  const [escolha, setEscolha] = useState('');
  const [salvando, setSalvando] = useState(false);
  const falta = !!user?.id && semTipo(user.gender);

  useEffect(() => {
    setConfirmado(false);
    if (!falta) return;
    let cancelado = false;
    authService
      .getMe()
      .then((eu: { gender?: string | null; isShowcase?: boolean } | null) => {
        if (cancelado || !eu) return;
        if (!semTipo(eu.gender)) updateUser({ gender: String(eu.gender) });
        else if (!eu.isShowcase) setConfirmado(true);
      })
      .catch(() => { /* pergunta na próxima vez */ });
    return () => { cancelado = true; };
    // updateUser muda a cada render do contexto; a conferência é uma por conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, falta]);

  if (!falta || !confirmado) return null;

  const salvar = async () => {
    setSalvando(true);
    try {
      await profileService.updateProfile({ gender: escolha });
      updateUser({ gender: escolha });
      toast({ title: 'Pronto!', description: 'Seu perfil está completo.' });
    } catch (e: any) {
      toast({ title: 'Não foi possível salvar', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9991] flex items-end justify-center bg-black/80 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-tipo"
    >
      <div className="flex max-h-[100dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl border border-border bg-background p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:pb-5">
        <div>
          <h2 id="titulo-tipo" className="text-xl font-bold">Quem é você aqui?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Falta isso no seu perfil. Assim quem procura alguém como você te encontra.</p>
        </div>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="titulo-tipo">
          {TIPOS.map((t) => {
            const marcado = escolha === t.valor;
            return (
              <button
                key={t.valor}
                type="button"
                role="radio"
                aria-checked={marcado}
                onClick={() => setEscolha(t.valor)}
                className={cn(
                  'flex min-h-14 items-center gap-2.5 rounded-xl border-2 p-2 text-left',
                  marcado ? 'border-primary bg-primary/10' : 'border-border',
                )}
              >
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-neutral-950">
                  <SilhuetaDoTipo forma={t.forma} />
                </span>
                <span className="flex-1 text-sm font-semibold leading-tight">{t.rotulo}</span>
                {marcado && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
              </button>
            );
          })}
        </div>

        <Button className="h-12 w-full text-base font-semibold" disabled={!escolha || salvando} onClick={() => void salvar()}>
          {salvando ? 'Salvando...' : 'Confirmar'}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Escolha com calma: depois, só a equipe troca.</p>
      </div>
    </div>
  );
}
