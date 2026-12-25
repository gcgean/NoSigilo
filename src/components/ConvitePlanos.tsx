import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarHeart, ChevronRight, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { planosService, type RespostaPlanos } from '@/services/api';

const CHAVE = 'nosigilo:planos-escondido:';

/**
 * A pergunta do fim de semana, em uma linha no topo do feed (de quinta a domingo).
 * Fechar esconde até o próximo fim de semana; encontro marcado ou pergunta pendente volta a aparecer.
 */
export default function ConvitePlanos({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  // Respondeu "Só online" ou "Não estou buscando": não insistimos.
  const naoQuerSair = user?.availabilityStatus === 'online_only' || user?.availabilityStatus === 'not_looking';
  const [d, setD] = useState<RespostaPlanos | null>(null);
  const [escondido, setEscondido] = useState<string | null>(() => localStorage.getItem(CHAVE + userId));
  useEffect(() => { let vivo = true; planosService.ver().then((r) => { if (vivo) setD(r); }).catch(() => { /* sem o cartão */ }); return () => { vivo = false; }; }, [userId]);
  if (!d?.liberado) return null;

  const pergunta = d.encontros?.find((e) => e.perguntar);
  const hoje = d.encontros?.find((e) => e.ehHoje);
  const fds = d.datas?.sabado ?? '';
  const as = `Às ${hoje?.hora.replace(':00', 'h').replace(':', 'h')}.`;
  const n = d.perfis?.length ?? 0; const pares = d.toparam?.length ?? 0;
  const casal = d.tipo === 'casal';
  let titulo = ''; let texto = ''; let destino = '/planos'; let fechavel = false;
  if (pergunta) { titulo = 'Deu certo o encontro?'; texto = 'Conte em segredo e ganhe o selo 🥂 Encontro real.'; }
  else if (hoje) { titulo = `Hoje tem encontro com ${hoje.nome}`; texto = hoje.euConfirmei ? `${as} Você já confirmou.` : `${as} Toque para confirmar.`; destino = `/chat?conversationId=${encodeURIComponent(hoje.conversationId)}`; }
  else if (!d.aberto || (!d.plano && escondido === fds)) return null;
  else {
    fechavel = !d.plano; // com plano marcado, este é o atalho para a lista
    if (!d.plano && naoQuerSair) return null;
    if (!d.plano) { titulo = casal ? 'Querem sair neste fim de semana?' : 'Quer sair neste fim de semana?'; texto = casal ? 'Marquem o dia e vejam quem quer o mesmo, na sua cidade ou na viagem.' : 'Marque o dia e veja quem quer o mesmo, na sua cidade ou na viagem.'; }
    else if (pares) { titulo = `${pares} ${pares === 1 ? 'perfil topou' : 'perfis toparam'} com você`; texto = 'Combinem o dia e a hora.'; }
    else if (n) { titulo = `${n} ${n === 1 ? 'perfil combina' : 'perfis combinam'} com ${casal ? 'vocês' : 'você'}`; texto = 'Veja quem quer sair neste fim de semana.'; }
    else { titulo = casal ? 'Vocês estão na lista de encontros' : 'Você está na lista de encontros'; texto = 'Quem combinar aparece aqui. Toque para ver ou mudar os dias.'; }
  }
  return (
    <div className="mb-4 flex items-center rounded-2xl border border-primary/30 bg-primary/5">
      <button type="button" onClick={() => navigate(destino)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 p-3 text-left">
        {pergunta ? <span className="text-2xl" aria-hidden="true">🥂</span> : <CalendarHeart className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />}
        <span className="min-w-0 flex-1"><b className="block leading-5">{titulo}</b><span className="mt-0.5 block text-sm leading-5 text-muted-foreground">{texto}</span></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-primary" />
      </button>
      {fechavel && <button type="button" aria-label="Esconder neste fim de semana" onClick={() => { localStorage.setItem(CHAVE + userId, fds); setEscondido(fds); }} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground"><X className="h-4 w-4" /></button>}
    </div>
  );
}
