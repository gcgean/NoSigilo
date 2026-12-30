import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import SaibaMais from '@/components/SaibaMais';

type Props = {
  /** Tipos que não encontram o perfil. Vazio = todos veem. */
  oculto: string[];
  options: { value: string; label: string }[];
  casal: boolean;
  onChange: (oculto: string[]) => void;
};

/**
 * "Quem pode ver nosso perfil" (29/12/2026): casais pediam para não ser achados
 * por homens sozinhos; o filtro que existia só barrava a mensagem. Na tela a
 * pessoa marca quem VÊ; no servidor fica guardado quem NÃO vê.
 */
export default function QuemPodeVerPerfil({ oculto, options, casal, onChange }: Props) {
  const [aberto, setAberto] = useState(oculto.length > 0);
  const vezes = casal
    ? { titulo: 'Quem pode ver nosso perfil', acham: 'acham vocês', de: 'Quem vocês curtirem ou chamarem no chat passa a ver.', seu: 'o perfil, as fotos, os vídeos, os posts e os stories de vocês' }
    : { titulo: 'Quem pode ver meu perfil', acham: 'acham você', de: 'Quem você curtir ou chamar no chat passa a ver.', seu: 'seu perfil, suas fotos, seus vídeos, posts e stories' };
  const veem = options.filter((o) => !oculto.includes(o.value)).length;
  return <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
    <div className="flex items-start justify-between gap-4">
      <div><h3 className="font-semibold">{vezes.titulo}</h3><p className="mt-1 text-sm text-muted-foreground">{aberto ? 'Só os tipos marcados.' : 'Desligado: todos veem.'}</p></div>
      <Switch aria-label={vezes.titulo} checked={aberto} onCheckedChange={(on) => { setAberto(on); if (!on) onChange([]); }} />
    </div>
    {aberto ? <div className="grid gap-2 sm:grid-cols-2">{options.map((o) => {
      const ve = !oculto.includes(o.value);
      return <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-background p-3 text-sm">
        <Checkbox checked={ve} disabled={ve && veem === 1} onCheckedChange={(on) => onChange(on ? oculto.filter((v) => v !== o.value) : [...oculto, o.value])} />
        <span className={ve ? '' : 'text-muted-foreground line-through'}>{o.label}</span>
      </label>;
    })}</div> : null}
    <SaibaMais resumo={vezes.de}>
      Os tipos desmarcados não {vezes.acham} na busca, no Match, no feed, nos vídeos, nos stories nem no Radar, e não abrem {vezes.seu}. Ninguém é avisado. N’A Casa, quem está na mesma sala continua se vendo.
    </SaibaMais>
  </div>;
}
