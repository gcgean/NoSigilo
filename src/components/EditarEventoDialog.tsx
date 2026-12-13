import { useEffect, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { eventsService } from '@/services/api';

export interface EventoEditavel {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  location: string;
  maxAttendees: number;
  attendees: number;
  perfisPermitidos?: string[];
}

interface Props {
  evento: EventoEditavel | null;
  grupos: Array<{ value: string; label: string; icon: string }>;
  onClose: () => void;
  onSalvo: (id: string, evento: any) => void;
  onExcluido: (id: string) => void;
}

/**
 * Editar ou excluir um evento que a pessoa criou (13/12/2026, pedido no
 * suporte: "quero excluir um evento e não achei a opção").
 */
export default function EditarEventoDialog({ evento, grupos, onClose, onSalvo, onExcluido }: Props) {
  const { toast } = useToast();
  const [form, setForm] = useState<EventoEditavel | null>(evento);
  const [salvando, setSalvando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    setForm(evento);
    setConfirmarExclusao(false);
  }, [evento]);

  if (!form) return null;
  const set = (campo: Partial<EventoEditavel>) => setForm((f) => (f ? { ...f, ...campo } : f));
  const perfis = form.perfisPermitidos ?? [];

  const salvar = async () => {
    setSalvando(true);
    try {
      const r = await eventsService.editarEvento(form.id, {
        title: form.title,
        description: form.description,
        date: form.date,
        time: form.time,
        location: form.location,
        maxAttendees: Number(form.maxAttendees) || 50,
        perfisPermitidos: perfis,
      });
      onSalvo(form.id, r.event);
      toast({
        title: 'Evento atualizado',
        description: r.avisados > 0 ? `Avisamos ${r.avisados} pessoa(s) que confirmaram presença.` : undefined,
      });
      onClose();
    } catch (e: any) {
      toast({ title: 'Não deu para salvar', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async () => {
    setExcluindo(true);
    try {
      const r = await eventsService.excluirEvento(form.id);
      onExcluido(form.id);
      toast({
        title: 'Evento excluído',
        description: r.avisados > 0 ? `Avisamos ${r.avisados} pessoa(s) que confirmaram presença.` : undefined,
      });
      onClose();
    } catch (e: any) {
      toast({ title: 'Não deu para excluir', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <Dialog open={!!evento} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Editar evento</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ev-titulo">Nome do evento</Label>
            <Input id="ev-titulo" value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-desc">Descrição</Label>
            <Textarea id="ev-desc" rows={4} value={form.description} maxLength={3000} onChange={(e) => set({ description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ev-data">Data</Label>
              <Input id="ev-data" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ev-hora">Horário</Label>
              <Input id="ev-hora" type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-local">Local</Label>
            <Input id="ev-local" value={form.location} maxLength={200} onChange={(e) => set({ location: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-max">Limite de participantes</Label>
            <Input id="ev-max" type="number" min={Math.max(1, form.attendees)} value={form.maxAttendees} onChange={(e) => set({ maxAttendees: Number(e.target.value) })} />
            {form.attendees > 0 && <p className="text-xs text-muted-foreground">{form.attendees} já confirmaram.</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Quem pode participar</Label>
            <div className="flex flex-wrap gap-2">
              {grupos.map((g) => {
                const marcado = perfis.includes(g.value);
                return (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => set({ perfisPermitidos: marcado ? perfis.filter((x) => x !== g.value) : [...perfis, g.value] })}
                    className={`rounded-full border px-3 py-1.5 text-sm ${marcado ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}
                  >
                    {g.icon} {g.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Nenhum marcado = todos podem participar.</p>
          </div>

          <Button className="w-full bg-gradient-primary hover:opacity-90" disabled={salvando || excluindo} onClick={() => void salvar()}>
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar alterações'}
          </Button>

          <div className="border-t border-border/50 pt-4">
            {!confirmarExclusao ? (
              <Button variant="outline" className="w-full gap-2 border-destructive/40 text-destructive hover:bg-destructive/10" disabled={salvando || excluindo} onClick={() => setConfirmarExclusao(true)}>
                <Trash2 className="h-4 w-4" /> Excluir evento
              </Button>
            ) : (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm">
                  Excluir de vez? O grupo do evento também é apagado
                  {form.attendees > 0 ? ` e as ${form.attendees} pessoa(s) que confirmaram recebem um aviso de cancelamento` : ''}. Não dá para desfazer.
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" disabled={excluindo} onClick={() => setConfirmarExclusao(false)}>Voltar</Button>
                  <Button variant="destructive" className="flex-1" disabled={excluindo} onClick={() => void excluir()}>
                    {excluindo ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sim, excluir'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
