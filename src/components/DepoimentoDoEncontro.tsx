import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { testimonialsService } from '@/services/api';
import { alternar } from '@/utils/planos';

const FRASES = ['Igual às fotos', 'Respeito do começo ao fim', 'Conversa ótima', 'Chegou na hora', 'Muita química', 'Já queremos repetir 🔥'];
const MAX = 1000;

/** Depois do "Aconteceu": vira recomendação no perfil do outro, se o outro aceitar. */
export default function DepoimentoDoEncontro({ encontroId, outroId, nome, onFechar }: { encontroId: string; outroId: string; nome: string; onFechar: () => void }) {
  const { toast } = useToast();
  const [frases, setFrases] = useState<string[]>([]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);
  const final = [frases.length ? `${frases.join('. ')}.` : '', texto.trim()].filter(Boolean).join(' ').slice(0, MAX);
  const enviar = async () => {
    setEnviando(true);
    try {
      await testimonialsService.create(outroId, final, undefined, encontroId);
      toast({ title: 'Depoimento enviado 🥂', description: `Aparece no perfil assim que ${nome} aceitar.` });
      onFechar();
    } catch (e: any) {
      toast({ title: 'Não deu para enviar', description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
      setEnviando(false);
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-labelledby="depoimento-titulo">
      <button type="button" className="absolute inset-0 bg-black/60" aria-label="Fechar" tabIndex={-1} onClick={onFechar} />
      <div className="relative flex max-h-[88svh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-8 duration-200 md:rounded-3xl">
        <div className="flex items-start gap-2">
          <h2 id="depoimento-titulo" className="min-w-0 flex-1 pt-2 text-lg font-bold leading-6">Que tal um depoimento para {nome}?</h2>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Fechar painel" onClick={onFechar}><X /></Button>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">Como foi? Toque no que combina ou escreva do seu jeito.</p>
        <div className="flex flex-wrap gap-2">
          {FRASES.map((f) => (
            <button key={f} type="button" aria-pressed={frases.includes(f)} onClick={() => setFrases((l) => alternar(l, f))}
              className={cn('min-h-11 rounded-full border px-4 text-sm transition-colors', frases.includes(f) ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:border-primary/50')}>{f}</button>
          ))}
        </div>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={MAX - 200} rows={3} aria-label="Escreva o seu depoimento" placeholder="Escreva mais, se quiser"
          className="mt-3 w-full resize-none rounded-xl border border-border bg-background p-3 text-base outline-none focus:border-primary" />
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{nome} vai saber que você confirmou o encontro e escolhe se o depoimento aparece no perfil. Não conte detalhes íntimos nem dados pessoais.</p>
        <Button type="button" className="mt-3 h-12 w-full shrink-0 bg-gradient-primary" disabled={final.length < 10 || enviando} onClick={() => void enviar()}>{enviando ? 'Enviando…' : 'Enviar depoimento'}</Button>
        <Button type="button" variant="ghost" className="mt-1 h-11 w-full shrink-0" onClick={onFechar}>Agora não</Button>
      </div>
    </div>,
    document.body,
  );
}
