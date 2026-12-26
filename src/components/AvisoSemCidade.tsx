import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { locationService } from '@/services/api';
import { mensagemDeFalhaDoGps, pegarPosicaoDoAparelho } from '@/utils/posicaoDoAparelho';

// Cerca de 11% dos perfis (dez/2026) não têm cidade: para eles "perto de você",
// a Busca por proximidade e o feed da região não funcionam. Aviso no feed (não
// janela), com um toque no GPS. Dispensado, volta depois de 3 dias.
const CHAVE = 'nosigilo:aviso-sem-cidade';
const VOLTA_EM_MS = 3 * 24 * 60 * 60 * 1000;

export function precisaAvisoSemCidade(user: { city?: string | null } | null | undefined): boolean {
  if (!user || String(user.city || '').trim()) return false;
  const dispensou = Number(localStorage.getItem(CHAVE) || 0);
  return !dispensou || Date.now() - dispensou > VOLTA_EM_MS;
}

export default function AvisoSemCidade({ onFim }: { onFim: () => void }) {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const [buscando, setBuscando] = useState(false);

  const usarGps = async () => {
    setBuscando(true);
    try {
      const pos = await pegarPosicaoDoAparelho();
      const lat = Number(pos.coords.latitude);
      const lng = Number(pos.coords.longitude);
      await locationService.updateLocation(lat, lng, { atualizarCidade: true });
      let city = user?.city || '';
      let state = user?.state || '';
      try {
        const perto = await locationService.getNearestCity(lat, lng);
        if (perto?.name) city = String(perto.name);
        if (perto?.state) state = String(perto.state);
      } catch {}
      updateUser({ city: city || null, state: state || null });
      toast({ title: 'Pronto!', description: city ? `Agora você vê quem está perto de ${city}.` : 'Localização atualizada.' });
      onFim();
    } catch (e: unknown) {
      toast({ ...mensagemDeFalhaDoGps(e), variant: 'destructive' });
    } finally {
      setBuscando(false);
    }
  };

  return (
    <Card className="relative mb-3 flex items-center gap-2.5 overflow-hidden border-primary/20 bg-card px-3 py-2.5 sm:mb-4">
      <MapPin className="h-4 w-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
        Sua cidade não está no perfil. Ative a localização para ver quem está perto de você.
      </p>
      <button
        type="button"
        disabled={buscando}
        onClick={() => void usarGps()}
        className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-60"
      >
        {buscando ? '…' : 'Ativar'}
      </button>
      <button
        type="button"
        aria-label="Dispensar aviso de cidade"
        className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => { localStorage.setItem(CHAVE, String(Date.now())); onFim(); }}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </Card>
  );
}
