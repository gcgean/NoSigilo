import { useEffect, useState } from 'react';
import { usersService } from '@/services/api';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useToast } from '@/hooks/use-toast';

/**
 * Configurações › Privacidade › "Pessoas bloqueadas", com "Desbloquear".
 * Antes só dava para desbloquear pelo perfil da pessoa, que o próprio
 * bloqueio esconde da busca e do feed.
 */
export default function BloqueadosLista() {
  const { toast } = useToast();
  const [perfis, setPerfis] = useState<Array<{ id: string; name: string; avatar: string | null }> | null>(null);
  const [soltando, setSoltando] = useState<string | null>(null);

  useEffect(() => {
    usersService.listarBloqueados().then(setPerfis).catch(() => setPerfis([]));
  }, []);

  const desbloquear = async (id: string, nome: string) => {
    setSoltando(id);
    try {
      await usersService.unblockUser(id);
      setPerfis((p) => (p ?? []).filter((x) => x.id !== id));
      toast({ title: `${nome} foi desbloqueado(a)` });
    } catch {
      toast({ title: 'Não deu certo', description: 'Tente de novo.', variant: 'destructive' });
    } finally {
      setSoltando(null);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium">Pessoas bloqueadas</p>
        <p className="text-sm text-muted-foreground">
          Quem você bloqueou não vê seu perfil nem fala com você. Desbloqueando, tudo volta ao normal. A pessoa não fica sabendo.
        </p>
      </div>
      {perfis === null ? (
        <p className="text-sm text-muted-foreground">Carregando...</p>
      ) : perfis.length === 0 ? (
        <p className="text-sm text-muted-foreground">Você não bloqueou ninguém.</p>
      ) : (
        <ul className="space-y-2">
          {perfis.map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              {p.avatar ? (
                <img src={resolveServerUrl(p.avatar)} alt="" className="h-9 w-9 rounded-full object-cover" />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold">{p.name[0]?.toUpperCase() || 'U'}</span>
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
              <button
                type="button"
                disabled={soltando === p.id}
                onClick={() => void desbloquear(p.id, p.name)}
                className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-60"
              >
                {soltando === p.id ? '...' : 'Desbloquear'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
