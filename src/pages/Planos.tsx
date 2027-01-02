import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, CalendarHeart, ChevronRight, Loader2, Lock, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CitySearch } from '@/components/CitySearch';
import { FotoAusente } from '@/components/AvatarDoTipo';
import { UserAvatar } from '@/components/UserAvatar';
import ResponderEncontros from '@/components/ResponderEncontros';
import { PerguntaAconteceu } from '@/components/Encontro';
import DepoimentoDoEncontro from '@/components/DepoimentoDoEncontro';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { cn } from '@/lib/utils';
import { chatService, planosService, type PerfilDoPlano, type RespostaPlanos } from '@/services/api';
import { textoDistancia } from '@/utils/distancia';
import { COM_QUEM, DIAS, O_QUE, RAIOS, alternar, comQuemDoPerfil, diaMes, juntar, lugarDe, nomeDoDia, type Plano } from '@/utils/planos';
import { resolveServerUrl, urlMiniatura } from '@/utils/serverUrl';
import { getUserProfileHref } from '@/utils/userProfileNavigation';

const VAZIO: Plano = { dias: [], comQuem: [], oQue: [], raioKm: 50 };

export default function Planos() {
  useDocumentTitle('Encontros do fim de semana');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Veio do aviso: abre direto nas fotos para responder. Fechou, aparece a lista atualizada.
  const querResponder = params.get('responder') === '1';
  const { toast } = useToast();
  const [dados, setDados] = useState<RespostaPlanos | null>(null);
  const [erro, setErro] = useState(false);
  const [rascunho, setRascunho] = useState<Plano | null>(null);
  // Texto digitado na busca de cidade; null = não vai viajar.
  const [viagem, setViagem] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [depor, setDepor] = useState<{ encontroId: string; outroId: string; nome: string } | null>(null);

  const carregar = useCallback(async () => {
    try { setDados(await planosService.ver()); setErro(false); } catch { setErro(true); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar, querResponder]);
  const pararDeResponder = useCallback(() => setParams({}, { replace: true }), [setParams]);

  const falhou = (e: any) => toast({ title: 'Não deu certo', description: e?.response?.data?.message || 'Tente de novo em instantes.', variant: 'destructive' });
  const salvar = async () => {
    if (!rascunho) return;
    setOcupado('salvar');
    try { await planosService.salvar(rascunho); setRascunho(null); await carregar(); window.scrollTo({ top: 0 }); } catch (e) { falhou(e); } finally { setOcupado(null); }
  };
  const irMaisLonge = async (raioKm: number) => {
    const p = dados?.plano;
    if (!p) return;
    setOcupado('longe');
    try { await planosService.salvar({ ...p, raioKm, dias: p.dias.filter((d) => (dados.dias || []).includes(d)) }); await carregar(); } catch (e) { falhou(e); } finally { setOcupado(null); }
  };
  const desistir = async () => {
    setOcupado('desistir');
    try { await planosService.apagar(); setRascunho(null); await carregar(); } catch (e) { falhou(e); } finally { setOcupado(null); }
  };
  const responder = async (p: PerfilDoPlano, resposta: 'topo' | 'passo') => {
    setOcupado(p.id);
    try {
      const r = await planosService.responder(p.id, resposta);
      if (r.combinou && r.conversationId) {
        // Direto para a conversa: a primeira mensagem já aparece escrita no campo.
        toast({ title: `${r.nome || p.name} também topou! 💞`, description: 'O chat está aberto. Combinem o dia e a hora.' });
        navigate(`/chat?conversationId=${encodeURIComponent(r.conversationId)}`);
      }
      else {
        setDados((d) => (d ? { ...d, perfis: (d.perfis || []).filter((x) => x.id !== p.id), respondidos: [{ ...p, minhaResposta: resposta }, ...(d.respondidos || []).filter((x) => x.id !== p.id)] } : d));
        if (resposta === 'topo') toast({ title: 'Guardado em segredo 🤫', description: `${p.name} pode receber um aviso de que alguém topou, sem o seu nome. Se topar também, o chat abre.` });
      }
    } catch (e: any) { falhou(e); if (e?.response?.status === 404) void carregar(); } finally { setOcupado(null); }
  };
  const contarSeAconteceu = async (e: { conversationId: string; id: string; outroId: string; nome: string }, sim: boolean) => {
    setOcupado(e.id);
    try {
      const r = await chatService.encontro(e.conversationId, { acao: 'aconteceu', encontroId: e.id, sim });
      toast({ title: r.ganhou ? '🥂 Você ganhou o selo Encontro real!' : 'Resposta guardada em segredo' });
      if (sim) setDepor({ encontroId: e.id, outroId: e.outroId, nome: e.nome });
      await carregar();
    } catch (erroDaResposta) { falhou(erroDaResposta); } finally { setOcupado(null); }
  };

  const casca = (filho: React.ReactNode) => <div className="mx-auto w-full max-w-2xl space-y-4 pb-6">{filho}{depor && <DepoimentoDoEncontro {...depor} onFechar={() => setDepor(null)} />}
    {querResponder && !rascunho && dados?.aberto && dados.plano && !!dados.perfis?.length && <ResponderEncontros dados={dados} onFechar={pararDeResponder} />}</div>;
  if (!dados) {
    return casca(erro
      ? <div className="py-16 text-center"><p className="mb-3">Não consegui abrir os encontros.</p><Button onClick={() => void carregar()}>Tentar de novo</Button></div>
      : <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Carregando" /></div>);
  }

  const titulo = (
    <header>
      <h1 className="flex items-center gap-2 text-2xl font-bold"><CalendarHeart className="h-6 w-6 shrink-0 text-primary" /> Encontros do fim de semana</h1>
      <p className="mt-1 text-sm text-muted-foreground">Diga o que você quer e veja só quem quer o mesmo, perto de você.</p>
    </header>
  );
  if (!dados.liberado) return casca(<>{titulo}<Aviso texto="Os encontros do fim de semana ainda não chegaram à sua região. Enquanto isso, use o Radar para avisar que quer sair." botao="Abrir o Radar" onClick={() => navigate('/radar')} /></>);

  const marcados = (dados.encontros || []).filter((e) => !e.passou);
  const perguntas = (dados.encontros || []).filter((e) => e.perguntar);
  const encontros = (
    <>
      {perguntas.map((e) => (
        <section key={e.id} className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <p className="mb-2 text-sm text-muted-foreground">Com {e.nome}, {e.quando}</p>
          <PerguntaAconteceu ocupado={ocupado === e.id} onResponder={(sim) => void contarSeAconteceu(e, sim)} />
        </section>
      ))}
      {marcados.map((e) => (
        <button key={e.id} type="button" onClick={() => navigate(`/chat?conversationId=${encodeURIComponent(e.conversationId)}`)}
          className="flex w-full items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-left">
          <span className="text-2xl" aria-hidden="true">{lugarDe(e.lugar).emoji}</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate">Encontro com {e.nome}</b>
            <span className="block text-sm text-muted-foreground first-letter:uppercase">{e.quando}{e.ehHoje && !e.euConfirmei ? '. Falta você confirmar.' : ''}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </>
  );

  if (!dados.aberto) return casca(<>{titulo}{encontros}<Aviso texto="Os encontros abrem toda quinta-feira e vão até domingo. Volte na quinta para marcar os seus dias." /></>);

  const abertos = dados.dias || [];
  if (rascunho || !dados.plano) {
    // Veio de "Disponível hoje": o dia já chega marcado.
    const hoje = params.get('dia') === 'hoje' ? abertos.filter((d) => dados.datas?.[d] === new Date().toLocaleDateString('sv-SE')) : [];
    const r = rascunho ?? { ...VAZIO, dias: hoje, comQuem: comQuemDoPerfil(user?.lookingFor) };
    const mudar = (x: Partial<Plano>) => setRascunho({ ...r, ...x });
    const casal = dados.tipo === 'casal';
    const viajando = viagem !== null || !dados.temLocal;
    const pronto = (!viajando || !!r.cidade) && r.dias.length > 0 && r.comQuem.length > 0 && r.oQue.length > 0;
    return casca(
      <>
        {titulo}{encontros}
        <div className="space-y-5 rounded-2xl border border-border bg-card p-4">
          <Pergunta titulo="Quando?">
            <div className="grid grid-cols-3 gap-2">
              {DIAS.filter((d) => abertos.includes(d.id)).map((d) => (
                <Opcao key={d.id} ativa={r.dias.includes(d.id)} onClick={() => mudar({ dias: alternar(r.dias, d.id) })} className="flex-col justify-center gap-0 text-center">
                  <span>{d.nome}</span><span className="text-xs font-normal text-muted-foreground">{diaMes(dados.datas?.[d.id])}</span>
                </Opcao>
              ))}
            </div>
          </Pergunta>
          <Pergunta titulo={casal ? 'Onde vocês vão estar?' : 'Onde você vai estar?'}>
            {dados.temLocal && (
              <div className="grid grid-cols-2 gap-2">
                <Opcao ativa={!viajando} onClick={() => { setViagem(null); mudar({ cidade: null, uf: null }); }}><span aria-hidden="true">📍</span> <span className="min-w-0 break-words">{dados.minhaCidade || 'Minha cidade'}</span></Opcao>
                <Opcao ativa={viajando} onClick={() => { if (!viajando) { setViagem(''); mudar({}); } }}><span aria-hidden="true">✈️</span> {casal ? 'Vamos viajar' : 'Vou viajar'}</Opcao>
              </div>
            )}
            {viajando && (
              <div className={cn('space-y-1', dados.temLocal && 'mt-2')}>
                <CitySearch value={viagem ?? ''} onChange={(v) => { setViagem(v); if (r.cidade) mudar({ cidade: null, uf: null }); }}
                  onSelect={(cidade, uf) => { setViagem(`${cidade}, ${uf}`); mudar({ cidade, uf }); }} />
                {!r.cidade && <p className="text-xs text-muted-foreground">Digite e escolha a cidade na lista.</p>}
              </div>
            )}
          </Pergunta>
          <Pergunta titulo="Com quem?" dica="Só estes perfis veem que você quer sair.">
            <div className="grid grid-cols-2 gap-2">
              {COM_QUEM.map((c) => <Opcao key={c.id} ativa={r.comQuem.includes(c.id)} onClick={() => mudar({ comQuem: alternar(r.comQuem, c.id) })}><span aria-hidden="true">{c.emoji}</span> {c.nome}</Opcao>)}
            </div>
          </Pergunta>
          <Pergunta titulo="Fazer o quê?">
            <div className="grid gap-2">
              {O_QUE.map((o) => <Opcao key={o.id} ativa={r.oQue.includes(o.id)} onClick={() => mudar({ oQue: alternar(r.oQue, o.id) })}><span aria-hidden="true">{o.emoji}</span> {o.nome}</Opcao>)}
            </div>
          </Pergunta>
          <Pergunta titulo="Até onde?">
            <div className="grid grid-cols-4 gap-2">
              {RAIOS.map((km) => <Opcao key={km} ativa={r.raioKm === km} onClick={() => mudar({ raioKm: km })} className="justify-center px-1">{km} km</Opcao>)}
            </div>
          </Pergunta>
          <div>
            <Button type="button" className="h-12 w-full bg-gradient-primary text-base" disabled={!pronto || ocupado === 'salvar'} onClick={() => void salvar()}>
              {ocupado === 'salvar' ? 'Procurando…' : r.cidade ? `Ver quem combina em ${r.cidade}` : 'Ver quem combina'}
            </Button>
            {!pronto && <p className="mt-2 text-center text-xs text-muted-foreground">Marque pelo menos uma opção em cada pergunta.</p>}
            {dados.plano && (
              <div className="mt-2 flex justify-center gap-2">
                <Button type="button" variant="ghost" onClick={() => { setRascunho(null); setViagem(null); }}>Voltar</Button>
                <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={!!ocupado} onClick={() => void desistir()}>Sair da lista</Button>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  const p = dados.plano;
  const perfis = dados.perfis || []; const toparam = dados.toparam || [];
  const esperando = (dados.respondidos || []).filter((x) => x.minhaResposta === 'topo'); const passei = (dados.respondidos || []).filter((x) => x.minhaResposta === 'passo');
  const topo = dados.tipo === 'casal' ? 'Topamos' : 'Topo';
  const linhaDe = (x: PerfilDoPlano, botao: string, resposta: 'topo' | 'passo') => (
    <div key={x.id} className="flex min-h-16 items-center gap-2 rounded-2xl border border-border bg-card p-3">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => navigate(getUserProfileHref(x.id, user?.id, '/planos'))} aria-label={`Ver o perfil ${x.name}`}>
        <UserAvatar user={x} className="h-11 w-11" /><b className="min-w-0 truncate">{x.name}</b>
      </button>
      <Button type="button" variant="outline" className="h-11 shrink-0" disabled={!!ocupado} onClick={() => void responder(x, resposta)}>{botao}</Button>
    </div>
  );
  return casca(
    <>
      {titulo}
      {encontros}
      <section className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">Seus dias: {juntar(p.dias.map((d) => nomeDoDia(d).toLowerCase()))}</p>
          <p className="text-muted-foreground">{juntar(p.oQue.map((o, i) => { const c = O_QUE.find((x) => x.id === o)!.curto; return i ? c.toLowerCase() : c; }))}, com {juntar(p.comQuem.map((c) => COM_QUEM.find((x) => x.id === c)!.nome.toLowerCase()))}, {p.cidade ? `em ${p.cidade} e até ${p.raioKm} km de lá` : `até ${p.raioKm} km`}</p>
        </div>
        <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => { setViagem(p.cidade ? `${p.cidade}, ${p.uf}` : null); setRascunho({ ...p, dias: p.dias.filter((d) => abertos.includes(d)) }); }}>Mudar</Button>
      </section>

      {toparam.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">Toparam com você</h2>
          <div className="grid gap-2">
            {toparam.map((x) => (
              <button key={x.id} type="button" onClick={() => navigate(`/chat?conversationId=${encodeURIComponent(x.conversationId!)}`)} className="flex min-h-16 items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-left">
                <UserAvatar user={x} className="h-12 w-12" />
                <span className="min-w-0 flex-1"><b className="block truncate">{x.name}</b><span className="block text-sm text-muted-foreground">{juntar(x.emComum.dias.map((d, i) => (i ? nomeDoDia(d).toLowerCase() : nomeDoDia(d))))}</span></span>
                <span className="shrink-0 text-sm font-semibold text-primary">Abrir chat</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {dados.alguemTopou && (
        <section className="rounded-2xl border border-primary/40 bg-primary/10 p-4">
          <p className="font-bold">🤫 Alguém topou com você</p>
          <p className="mt-1 text-sm text-muted-foreground">{perfis.length ? `Pode ser um destes perfis${passei.length ? ' ou alguém que você passou' : ''}. Responda para descobrir.` : 'Pode ser alguém que você passou. Reveja no fim da página.'}</p>
        </section>
      )}

      <section>
        <h2 className="font-bold">{perfis.length ? `${perfis.length} ${perfis.length === 1 ? 'perfil combina' : 'perfis combinam'} com você` : 'Ninguém novo por enquanto'}</h2>
        {perfis.length > 0
          ? <p className="mb-3 mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5 shrink-0" /> Seu "{topo}" não mostra o seu nome. A pessoa só sabe que foi você se topar também.</p>
          : <p className="mt-1 text-sm text-muted-foreground">Você continua na lista. Se alguém topar junto com você, chega um aviso.{!dados.sugestao && (dados.respondidos || []).length === 0 ? ' Aumentar a distância ou marcar mais dias também ajuda.' : ''}</p>}
        {!perfis.length && dados.sugestao && (
          <div className="mt-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
            <p className="font-semibold">{dados.sugestao.quantos === 1 ? 'Tem 1 perfil que quer o mesmo' : `Tem ${dados.sugestao.quantos} perfis que querem o mesmo`} a até {dados.sugestao.raioKm} km</p>
            <Button type="button" className="mt-3 h-12 w-full bg-gradient-primary text-base" disabled={!!ocupado} onClick={() => void irMaisLonge(dados.sugestao!.raioKm)}>{ocupado === 'longe' ? 'Procurando…' : `Ver até ${dados.sugestao.raioKm} km`}</Button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {perfis.map((x) => {
            const foto = x.avatar ? urlMiniatura(resolveServerUrl(x.avatar), 480) : null;
            return (
              <article key={x.id} className="overflow-hidden rounded-2xl border border-border bg-card">
                <button type="button" onClick={() => navigate(getUserProfileHref(x.id, user?.id, '/planos'))} className="relative block aspect-[4/3] w-full bg-muted" aria-label={`Ver o perfil ${x.name}`}>
                  {foto ? <img src={foto} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-6xl"><FotoAusente name={x.name} gender={x.gender ?? undefined} /></span>}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10 text-left text-white">
                    <span className="flex items-center gap-1 font-bold"><span className="truncate">{x.name}</span>{x.isVerified && <BadgeCheck className="h-4 w-4 shrink-0 text-sky-400" aria-label="Verificado" />}{x.badges?.includes('encontro_real') && <span title="Encontro real" aria-label="Selo Encontro real">🥂</span>}</span>
                    <span className="flex items-center gap-1 text-xs opacity-90"><MapPin className="h-3 w-3 shrink-0" />{textoDistancia(x.distanceKm, { cidade: x.estaraEm || p.cidade || x.city }) || x.city}{x.estaraEm && x.estaraEm !== x.city ? ` · vem de ${x.city}` : ''}{x.vemAteVoce ? ' · topa ir até você' : ''}</span>
                  </span>
                </button>
                <div className="space-y-3 p-3">
                  <p className="flex flex-wrap gap-1.5 text-xs">
                    {x.emComum.dias.map((d) => <span key={d} className="rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary">{nomeDoDia(d)}</span>)}
                    {x.emComum.oQue.map((o) => { const q = O_QUE.find((y) => y.id === o)!; return <span key={o} className="rounded-full bg-muted px-2.5 py-1">{q.emoji} {q.curto}</span>; })}
                  </p>
                  <div className="grid grid-cols-[1fr_2fr] gap-2">
                    <Button type="button" variant="outline" className="h-11" disabled={!!ocupado} onClick={() => void responder(x, 'passo')}>Passar</Button>
                    <Button type="button" className="h-11 bg-gradient-primary" disabled={!!ocupado} onClick={() => void responder(x, 'topo')}>{ocupado === x.id ? 'Um instante…' : topo}</Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {esperando.length > 0 && (
        <section>
          <h2 className="font-bold">🤫 {dados.tipo === 'casal' ? 'Vocês já toparam' : 'Você já topou'}</h2>
          <p className="mb-2 mt-1 text-sm text-muted-foreground">Seu nome não aparece. O chat abre se a pessoa topar também.</p>
          <div className="grid gap-2">{esperando.map((x) => linhaDe(x, 'Desfazer', 'passo'))}</div>
        </section>
      )}
      {passei.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-muted-foreground">Rever quem passei ({passei.length})</summary>
          <div className="grid gap-2">{passei.map((x) => linhaDe(x, topo, 'topo'))}</div>
        </details>
      )}
    </>
  );
}

function Pergunta({ titulo, dica, children }: { titulo: string; dica?: string; children: React.ReactNode }) {
  return <fieldset><legend className="mb-2 font-semibold">{titulo}{dica && <span className="block text-xs font-normal text-muted-foreground">{dica}</span>}</legend>{children}</fieldset>;
}
function Opcao({ ativa, onClick, className, children }: { ativa: boolean; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={ativa} onClick={onClick}
      className={cn('flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-left text-[15px] transition-colors', ativa ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:border-primary/50', className)}>
      {children}
    </button>
  );
}
function Aviso({ texto, botao, onClick }: { texto: string; botao?: string; onClick?: () => void }) {
  return <div className="rounded-2xl border border-border bg-card p-6 text-center"><p className="text-sm text-muted-foreground">{texto}</p>{botao && <Button type="button" className="mt-4 h-11" onClick={onClick}>{botao}</Button>}</div>;
}
