import { useEffect, useState } from 'react';
import apiClient from '@/utils/apiClient';
import { Button } from '@/components/ui/button';

/**
 * Aviso d'A Casa na tela de excluir conta (08/12/2026, pedido do dono): antes de
 * ir embora, a pessoa fica sabendo que existe a festa online e o que ela é.
 * Mostra o tema da próxima noite e quantos já reservaram, quando houver.
 */
export function ConhecaACasa({ onConhecer }: { onConhecer: () => void }) {
  const [info, setInfo] = useState<{ aberta: boolean; reservas: number; proximoTema?: { nome: string } | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    apiClient.get('/casa/publico').then((r) => { if (vivo) setInfo(r.data); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);

  return (
    <div className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-3">
      <p className="text-sm font-semibold">🔥 Antes de ir: já conhece A Casa?</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        É a festa liberal <b className="text-foreground">online e ao vivo</b> do NoSigilo, toda <b className="text-foreground">sexta (22h à 1h) e sábado (22h às 2h)</b>, horário de Brasília.
        Tem salas de casais, mulheres e solteiros, brincadeiras quentes e cabine a dois. Você entra de qualquer cidade, com apelido, então não depende de ter gente perto.
      </p>
      {info?.aberta ? (
        <p className="mt-1.5 text-xs font-semibold text-emerald-500">● Aberta agora!</p>
      ) : info?.proximoTema?.nome ? (
        <p className="mt-1.5 text-xs font-medium text-foreground">
          Próxima noite: {info.proximoTema.nome}{info.reservas >= 20 ? ` · ${info.reservas} reservas` : ''}
        </p>
      ) : null}
      <Button type="button" size="sm" onClick={onConhecer} className="mt-2 bg-fuchsia-600 text-white hover:bg-fuchsia-700">
        {info?.aberta ? "Entrar n'A Casa" : 'Conhecer A Casa'}
      </Button>
    </div>
  );
}
