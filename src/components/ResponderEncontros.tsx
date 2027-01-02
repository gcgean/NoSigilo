import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck, Lock, MapPin, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FotoAusente } from '@/components/AvatarDoTipo';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { planosService, type RespostaPlanos } from '@/services/api';
import { textoDistancia } from '@/utils/distancia';
import { O_QUE, juntar, nomeDoDia } from '@/utils/planos';
import { resolveServerUrl, urlMiniatura } from '@/utils/serverUrl';
import { getUserProfileHref } from '@/utils/userProfileNavigation';

/** Quantos por vez: o resto fica em /planos. */
const POR_VEZ = 5;

/**
 * Quem já marcou os Encontros responde ao abrir o app, uma foto por vez (26/12/2026: de 115
 * pessoas com alguém que combina, 90 ainda não tinham respondido e só 2 pares se formaram).
 * Usa a vez da janela do dia: quem chama é a DailyAvailabilityModal.
 */
export default function ResponderEncontros({ dados, onFechar }: { dados: RespostaPlanos; onFechar: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const todos = dados.perfis ?? [];
  const [fila] = useState(() => todos.slice(0, POR_VEZ));
  const [i, setI] = useState(0);
  const [topei, setTopei] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const casal = dados.tipo === 'casal';
  const p = fila[i];

  useEffect(() => { fecharRef.current?.focus(); }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);
  // A próxima foto já fica baixada: trocar de perfil não pisca.
  const fotoDe = (x?: { avatar: string | null }) => (x?.avatar ? urlMiniatura(resolveServerUrl(x.avatar), 720) : null);
  const proxima = fotoDe(fila[i + 1]);
  useEffect(() => { if (proxima) new Image().src = proxima; }, [proxima]);

  // Aberta pelo aviso, dentro dos Encontros: fechar já mostra a lista, e voltar do perfil reabre aqui.
  const nosEncontros = useLocation().pathname === '/planos';
  const ir = (destino: string) => { onFechar(); navigate(destino); };
  const verPerfil = (id: string) => { const destino = getUserProfileHref(id, user?.id, '/planos'); if (nosEncontros) navigate(destino); else ir(destino); };
  const responder = async (resposta: 'topo' | 'passo') => {
    setEnviando(true);
    try {
      const r = await planosService.responder(p.id, resposta);
      if (r.combinou && r.conversationId) {
        toast({ title: `${r.nome || p.name} também topou! 💞`, description: 'O chat está aberto. Combinem o dia e a hora.' });
        ir(`/chat?conversationId=${encodeURIComponent(r.conversationId)}`);
        return;
      }
      if (resposta === 'topo') setTopei((n) => n + 1);
    } catch (e: any) {
      // Saiu da lista enquanto a janela estava aberta: segue para o próximo.
      if (e?.response?.status !== 404) {
        toast({ title: 'Não deu certo', description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
        setEnviando(false);
        return;
      }
    }
    setEnviando(false);
    setI((n) => n + 1);
  };

  const foto = fotoDe(p);
  const restam = todos.length - fila.length;
  return createPortal(
    <div className="fixed inset-0 z-[9998] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="responder-titulo">
      <button type="button" className="absolute inset-0 bg-black/80" aria-label="Fechar" tabIndex={-1} onClick={onFechar} />
      <div className="relative flex max-h-[94svh] w-full max-w-md flex-col rounded-t-3xl bg-background pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center gap-2 py-2 pl-4 pr-2">
          <h2 id="responder-titulo" className="min-w-0 flex-1 text-lg font-bold leading-6">
            {!p ? 'Pronto' : casal ? 'Vocês topam sair?' : 'Você topa sair?'}
          </h2>
          {p && fila.length > 1 && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{i + 1} de {fila.length}</span>}
          <button ref={fecharRef} type="button" onClick={onFechar} aria-label="Fechar sem responder" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground"><X className="h-5 w-5" /></button>
        </div>
        {p ? (
          <>
            {/* Fala da lista, nunca de quem está na foto. */}
            {dados.alguemTopou && fila.length > 1 && <p className="shrink-0 px-4 pb-2.5 text-sm text-primary">Alguém desta lista já topou. {casal ? 'Respondam' : 'Responda'} para descobrir.</p>}
            <button type="button" onClick={() => verPerfil(p.id)} aria-label={`Ver o perfil ${p.name}`}
              className="relative block h-[52svh] max-h-[30rem] min-h-0 w-full shrink overflow-hidden bg-muted text-left">
              {foto ? <img key={p.id} src={foto} alt="" className="h-full w-full object-cover" />
                : <span className="flex h-full w-full items-center justify-center text-7xl"><FotoAusente name={p.name} gender={p.gender ?? undefined} /></span>}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 pt-14 text-white">
                <span className="flex items-center gap-1.5 text-xl font-bold"><span className="truncate">{p.name}</span>{p.isVerified && <BadgeCheck className="h-5 w-5 shrink-0 text-sky-400" aria-label="Verificado" />}</span>
                <span className="mt-0.5 flex items-center gap-1 text-sm"><MapPin className="h-3.5 w-3.5 shrink-0" />{textoDistancia(p.distanceKm, { cidade: p.estaraEm || dados.plano?.cidade || p.city }) || p.city}</span>
                <span className="mt-1 block text-sm font-semibold">
                  {juntar(p.emComum.dias.map((d, n) => (n ? nomeDoDia(d).toLowerCase() : nomeDoDia(d))))}: {juntar(p.emComum.oQue.map((o) => O_QUE.find((x) => x.id === o)!.curto.toLowerCase()))}
                </span>
              </span>
            </button>
            <div className="shrink-0 px-4 pt-3">
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <Button type="button" variant="outline" className="h-12 text-base" disabled={enviando} onClick={() => void responder('passo')}>Passar</Button>
                <Button type="button" className="h-12 bg-gradient-primary text-base" disabled={enviando} onClick={() => void responder('topo')}>{casal ? 'Topamos' : 'Topo'}</Button>
              </div>
              <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5 shrink-0" /> Seu nome só aparece se a pessoa topar também.</p>
            </div>
          </>
        ) : (
          <div className="px-4 pb-1">
            <p className="text-[15px] text-muted-foreground">
              {topei ? 'Se toparem também, o chat abre e a gente avisa.' : casal ? 'Vocês continuam na lista. Se aparecer alguém novo, a gente avisa.' : 'Você continua na lista. Se aparecer alguém novo, a gente avisa.'}
            </p>
            <Button type="button" className="mt-4 h-12 w-full bg-gradient-primary text-base" onClick={() => (restam > 0 && !nosEncontros ? ir('/planos') : onFechar())}>{restam > 0 ? `Ver mais ${restam}` : 'Fechar'}</Button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
