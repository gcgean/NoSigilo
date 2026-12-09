import { useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { adminService } from '@/services/api';

type Descartada = {
  id: string;
  reporterName: string;
  targetType: string;
  targetName: string | null;
  reason: string;
  details: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

const MOTIVOS: Record<string, string> = {
  fake: 'Perfil falso',
  spam: 'Spam',
  harassment: 'Assédio',
  inappropriate: 'Conteúdo inapropriado',
  underage: 'Menor de idade',
  scam: 'Golpe',
  other: 'Outro',
};

const TIPOS: Record<string, string> = { user: 'Perfil', post: 'Post', story: 'Story', photo: 'Foto', message: 'Mensagem' };

const quando = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/**
 * As denúncias fechadas com "Descartar" (as 100 mais recentes), com o botão para
 * devolver à fila de pendentes. As que puniram alguém não aparecem aqui.
 */
export default function AdminDenunciasDescartadas({ onReaberta }: { onReaberta: () => void }) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [lista, setLista] = useState<Descartada[] | null>(null);
  const [busca, setBusca] = useState('');
  const [reabrindo, setReabrindo] = useState<string | null>(null);

  const carregar = async () => {
    setCarregando(true);
    try {
      const dados = await adminService.getReports('descartadas');
      setLista(Array.isArray(dados) ? dados.map((d: any) => ({
        id: String(d.id),
        reporterName: String(d.reporterName || 'Usuário'),
        targetType: String(d.targetType || 'user'),
        targetName: d.targetName ? String(d.targetName) : null,
        reason: String(d.reason || ''),
        details: d.details ? String(d.details) : null,
        createdAt: String(d.createdAt || ''),
        resolvedAt: d.resolvedAt ? String(d.resolvedAt) : null,
      })) : []);
    } catch {
      toast({ title: 'Não foi possível carregar as descartadas', variant: 'destructive' });
    } finally {
      setCarregando(false);
    }
  };

  const alternar = () => {
    const abrir = !aberto;
    setAberto(abrir);
    if (abrir && lista === null) void carregar();
  };

  const reabrir = async (id: string) => {
    setReabrindo(id);
    try {
      await adminService.reabrirReport(id);
      setLista((prev) => (prev ? prev.filter((d) => d.id !== id) : prev));
      toast({ title: 'Denúncia de volta à fila', description: 'Ela está de novo em Denúncias pendentes.' });
      onReaberta();
    } catch {
      toast({ title: 'Não foi possível reabrir', variant: 'destructive' });
    } finally {
      setReabrindo(null);
    }
  };

  const termo = busca.trim().toLowerCase();
  const filtrada = (lista ?? []).filter((d) => !termo
    || (d.targetName || '').toLowerCase().includes(termo)
    || d.reporterName.toLowerCase().includes(termo)
    || (d.details || '').toLowerCase().includes(termo));

  return (
    <div className="mt-6 border-t pt-4">
      <button type="button" onClick={alternar} className="flex w-full items-center justify-between text-sm font-semibold text-muted-foreground hover:text-foreground">
        <span>🗂️ Denúncias descartadas</span>
        {aberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {aberto && (
        <div className="mt-3 space-y-3">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por denunciado, quem denunciou ou texto"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          {carregando ? (
            <div className="py-6 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></div>
          ) : filtrada.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma denúncia descartada{termo ? ' com essa busca' : ''}.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">As {lista?.length ?? 0} mais recentes, da última descartada para trás.</p>
              {filtrada.map((d) => (
                <div key={d.id} className="flex items-start justify-between gap-3 rounded-lg border bg-secondary/10 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs">{TIPOS[d.targetType] || d.targetType}</Badge>
                      <Badge variant="outline" className="text-xs">{MOTIVOS[d.reason] || d.reason}</Badge>
                      <span className="text-sm font-medium">{d.targetName || 'Sem nome'}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Denunciado por {d.reporterName} em {quando(d.createdAt)} · descartada em {quando(d.resolvedAt)}
                    </p>
                    {d.details && <p className="text-sm italic text-muted-foreground">"{d.details}"</p>}
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0 gap-1" disabled={reabrindo === d.id} onClick={() => void reabrir(d.id)}>
                    {reabrindo === d.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />}
                    Voltar para denúncias
                  </Button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
