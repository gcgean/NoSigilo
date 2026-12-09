import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, Clock, Lock, MapPin, Users } from 'lucide-react';
import apiClient from '@/utils/apiClient';
import { authService } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { guardarDestinoPosCadastro } from '@/utils/destinoPosCadastro';
import { resolveServerUrl } from '@/utils/serverUrl';
import { Button } from '@/components/ui/button';
import BrandLogo from '@/components/BrandLogo';

/**
 * Página pública do evento (/e/:id), para quem criou divulgar fora do app.
 * "Quero ir" leva ao cadastro e, depois, direto ao evento. ?invite=<token>
 * (link de promotor) vai junto para o cadastro e liga a pessoa ao promotor.
 * Sem a descrição do evento: texto quente em link público é o que as redes
 * sociais bloqueiam.
 */
type Publico = {
  id: string; titulo: string; data: string | null; hora: string | null; local: string | null;
  localReservado: boolean; imagem: string | null; criador: string; confirmados: number;
  limite: number | null; encerrado: boolean;
};

function dataPorExtenso(data: string | null) {
  if (!data) return null;
  const d = new Date(`${data}T12:00:00`);
  if (Number.isNaN(d.getTime())) return data;
  const txt = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

export default function EventoPublico() {
  const { id = '' } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [ev, setEv] = useState<Publico | null>(null);
  const [erro, setErro] = useState(false);
  const convite = params.get('invite')?.trim() || '';
  const destino = `/events?evento=${id}`;

  // Visita pelo link do promotor conta no painel dele.
  useEffect(() => { if (convite) void authService.registrarVisitaDoConvite(convite); }, [convite]);

  // Já tem conta e está logado: vai direto ao evento no app.
  useEffect(() => { if (isAuthenticated && id) navigate(destino, { replace: true }); }, [isAuthenticated, id, destino, navigate]);

  useEffect(() => {
    apiClient.get(`/events/public/${encodeURIComponent(id)}`)
      .then((r) => { setEv(r.data); document.title = `${r.data.titulo} | Evento no NoSigilo`; })
      .catch(() => setErro(true));
  }, [id]);

  const quero = () => {
    guardarDestinoPosCadastro(destino);
    navigate(convite ? `/register?invite=${encodeURIComponent(convite)}` : '/register');
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-950 via-fuchsia-950 to-zinc-950 px-4 py-8 text-white">
      <div className="mx-auto max-w-lg space-y-6">
        <div className="flex justify-center"><BrandLogo /></div>
        <p className="text-center text-xs font-semibold uppercase tracking-[0.25em] text-fuchsia-300">Evento da comunidade · só para maiores de 18</p>

        {erro ? (
          <div className="rounded-3xl border border-white/15 bg-white/5 p-6 text-center">
            <h1 className="text-2xl font-bold">Evento não encontrado</h1>
            <p className="mt-2 text-white/75">Ele pode ter sido removido. Na comunidade tem eventos novos toda semana.</p>
            <Button onClick={quero} className="mt-5 h-12 w-full bg-gradient-primary text-base font-bold">Ver eventos perto de mim</Button>
          </div>
        ) : !ev ? (
          <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" /></div>
        ) : (
          <>
            <div className="overflow-hidden rounded-3xl border border-white/15 bg-white/5">
              {ev.imagem && <img src={resolveServerUrl(ev.imagem)} alt="" className="max-h-[420px] w-full object-cover" />}
              <div className="space-y-3 p-5">
                <h1 className="text-3xl font-black leading-tight">{ev.titulo}</h1>
                {ev.criador && <p className="text-sm text-white/70">Organizado por <b className="text-white">{ev.criador}</b></p>}
                <div className="space-y-2 text-base">
                  {ev.data && <p className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-fuchsia-300" /> {dataPorExtenso(ev.data)}</p>}
                  {ev.hora && <p className="flex items-center gap-2"><Clock className="h-5 w-5 text-fuchsia-300" /> {ev.hora}</p>}
                  {ev.local && <p className="flex items-center gap-2"><MapPin className="h-5 w-5 text-fuchsia-300" /> {ev.local}</p>}
                  {ev.localReservado && <p className="flex items-center gap-2 text-sm text-white/70"><Lock className="h-4 w-4" /> Local exato só para quem confirmar presença</p>}
                  {ev.confirmados > 0 && (
                    <p className="flex items-center gap-2"><Users className="h-5 w-5 text-fuchsia-300" /> {ev.confirmados} {ev.confirmados === 1 ? 'pessoa confirmada' : 'pessoas confirmadas'}{ev.limite ? ` de ${ev.limite} vagas` : ''}</p>
                  )}
                </div>
              </div>
            </div>

            {ev.encerrado ? (
              <div className="rounded-3xl border border-white/15 bg-white/5 p-5 text-center">
                <p className="font-semibold">Este evento já aconteceu.</p>
                <p className="mt-1 text-sm text-white/75">Tem eventos novos toda semana na comunidade, perto de você.</p>
                <Button onClick={quero} className="mt-4 h-12 w-full bg-gradient-primary text-base font-bold">Ver próximos eventos</Button>
              </div>
            ) : (
              <div className="space-y-3 text-center">
                <Button onClick={quero} className="h-14 w-full bg-gradient-primary text-lg font-bold">Quero ir 🔥</Button>
                <p className="text-sm text-white/75">Crie sua conta grátis em 1 minuto, com apelido. Ninguém sabe que é você.</p>
              </div>
            )}

            <div className="rounded-3xl border border-white/15 bg-white/5 p-5 text-sm text-white/80">
              <p className="font-semibold text-white">O que é o NoSigilo?</p>
              <p className="mt-1">A comunidade liberal que mais cresce no Brasil: casais, mulheres e solteiros perto de você, chat privado, eventos e festas, com discrição total.</p>
            </div>
          </>
        )}

        <p className="text-center text-sm text-white/70">
          Já tem conta? <Link to="/login" state={{ from: { pathname: '/events', search: `?evento=${id}` } }} className="font-semibold text-fuchsia-300 underline">Entrar</Link>
        </p>
      </div>
    </div>
  );
}
