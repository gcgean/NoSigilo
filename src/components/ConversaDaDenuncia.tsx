import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import apiClient from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { cn } from '@/lib/utils';

type Mensagem = { id: string; de: 'denunciante' | 'denunciado'; texto: string; em: string; apagada: boolean; viaRadar: boolean; midia: { url: string; tipo: 'foto' | 'video'; unica: boolean } | null };
type Conversa = { conversa: string | null; ehQuemDenunciou?: boolean; denunciante: { id: string; nome: string }; denunciado: { id: string; nome: string }; mensagens: Mensagem[] };
type ItemDaLista = { id: string; com: { id: string; nome: string; genero: string | null }; mensagens: number; doDenunciado: number; ultima: string | null; ehQuemDenunciou: boolean };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Voltar como em aplicativo: o gesto do iPhone e o botão do Android andam no
// histórico. Nível 1 = lista aberta, 2 = conversa aberta, 0 = janela fechada.
const nivelNoHistorico = () => Number(window.history.state?.denuncia ?? 0);
const marcarNivel = (nivel: number) => {
  const estado = { ...window.history.state, denuncia: nivel };
  if (nivelNoHistorico() >= nivel) window.history.replaceState(estado, '');
  else window.history.pushState(estado, '');
};

/**
 * Admin: as conversas do denunciado. Primeiro a lista de com quem ele falou (quem
 * denunciou aparece no topo); tocar abre a conversa. Cada conversa aberta fica
 * registrada no servidor.
 */
export default function ConversaDaDenuncia({ reportId, onFechar }: { reportId: string | null; onFechar: () => void }) {
  const [lista, setLista] = useState<ItemDaLista[] | null>(null);
  const [aberta, setAberta] = useState<Conversa | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!reportId) return;
    setLista(null);
    setAberta(null);
    setErro('');
    apiClient.get(`/admin/reports/${encodeURIComponent(reportId)}/conversas`)
      .then((r) => setLista(r.data.conversas ?? []))
      .catch(() => setErro('Não foi possível carregar as conversas.'));
  }, [reportId]);

  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  useEffect(() => {
    if (!reportId) return;
    marcarNivel(1);
    const aoVoltar = () => {
      const nivel = nivelNoHistorico();
      if (nivel < 2) setAberta(null);
      if (nivel < 1) fecharRef.current();
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, [reportId]);

  // Fechar e voltar pela tela também passam pelo histórico, para não sobrar passo.
  const fechar = () => { const n = nivelNoHistorico(); if (n > 0) window.history.go(-n); else onFechar(); };
  const voltarParaLista = () => { if (nivelNoHistorico() >= 2) window.history.back(); else setAberta(null); };

  const abrir = (conversaId: string) => {
    if (!reportId) return;
    setCarregando(true);
    setErro('');
    apiClient.get(`/admin/reports/${encodeURIComponent(reportId)}/conversa`, { params: { conversa: conversaId } })
      .then((r) => { if (nivelNoHistorico() < 1) return; setAberta(r.data); marcarNivel(2); })
      .catch(() => setErro('Não foi possível abrir a conversa.'))
      .finally(() => setCarregando(false));
  };

  return (
    <Dialog open={!!reportId} onOpenChange={(v) => { if (!v) fechar(); }}>
      {/* No celular ocupa a tela inteira (dvh: desconta a barra do navegador; safe-area: recorte e barrinha do iPhone) e o X ganha área de toque de 44px. */}
      <DialogContent className="flex max-w-lg flex-col max-sm:h-[100dvh] max-sm:max-h-screen max-sm:gap-3 max-sm:border-0 max-sm:p-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pt-[calc(0.25rem+env(safe-area-inset-top))] sm:max-h-[85vh] max-sm:[&>button:last-child]:right-1 max-sm:[&>button:last-child]:top-[calc(0.25rem+env(safe-area-inset-top))] max-sm:[&>button:last-child]:flex max-sm:[&>button:last-child]:h-11 max-sm:[&>button:last-child]:w-11 max-sm:[&>button:last-child]:items-center max-sm:[&>button:last-child]:justify-center">
        {aberta ? (
          <>
            <div className="flex items-center gap-1 pr-8 max-sm:-ml-3 max-sm:min-h-11">
              <button type="button" onClick={voltarParaLista} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted sm:h-8 sm:w-8" aria-label="Voltar para a lista">
                <ArrowLeft className="h-5 w-5 sm:h-4 sm:w-4" />
              </button>
              <DialogTitle className="line-clamp-2 min-w-0 break-words text-base leading-tight sm:text-lg sm:leading-tight">{aberta.denunciado.nome} × {aberta.denunciante.nome}</DialogTitle>
            </div>
            <DialogDescription>
              <b className="text-rose-600">{aberta.denunciado.nome}</b> é o denunciado
              {aberta.ehQuemDenunciou ? <> · <b className="text-sky-600">{aberta.denunciante.nome}</b> fez a denúncia</> : null}. Esta leitura fica registrada.
            </DialogDescription>
            {aberta.mensagens.length === 0 && <p className="text-sm text-muted-foreground">Conversa sem mensagens.</p>}
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1">
              {aberta.mensagens.map((m, i) => (
                <div key={m.id} className={cn('flex', m.de === 'denunciado' ? 'justify-start' : 'justify-end')}>
                  <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-[15px] leading-snug sm:max-w-[80%] sm:text-sm', m.de === 'denunciado' ? 'rounded-tl-sm bg-rose-500/10' : 'rounded-tr-sm bg-sky-500/10')}>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      {aberta.mensagens[i - 1]?.de !== m.de ? `${m.de === 'denunciado' ? aberta.denunciado.nome : aberta.denunciante.nome} · ` : ''}{quando(m.em)}{m.viaRadar ? ' · via radar' : ''}{m.apagada ? ' · apagada' : ''}
                    </p>
                    {m.midia && (
                      <a href={resolveServerUrl(m.midia.url)} target="_blank" rel="noopener noreferrer" className="block py-2 text-sm font-medium text-primary underline sm:py-0 sm:text-xs">
                        {m.midia.tipo === 'video' ? '🎥 vídeo' : '📸 foto'}{m.midia.unica ? ' (visualização única)' : ''}: abrir
                      </a>
                    )}
                    {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
                  </div>
                </div>
              ))}
              <div ref={fim} />
            </div>
            {aberta.mensagens.length > 10 && (
              <button type="button" onClick={() => fim.current?.scrollIntoView({ block: 'end' })}
                className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium hover:bg-muted sm:h-9">
                <ArrowDown className="h-4 w-4" /> Ir para a última mensagem
              </button>
            )}
          </>
        ) : (
          <>
            <DialogTitle className="pr-8 max-sm:flex max-sm:min-h-11 max-sm:items-center">Conversas do denunciado</DialogTitle>
            <DialogDescription>Com quem ele falou no chat. Toque para ler; cada conversa aberta fica registrada.</DialogDescription>
            {lista === null && !erro && <p className="text-sm text-muted-foreground">Carregando…</p>}
            {lista && lista.length === 0 && <p className="text-sm text-muted-foreground">Esse perfil não tem conversas com mensagens.</p>}
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
              {lista?.map((c) => (
                <button key={c.id} type="button" disabled={carregando} onClick={() => abrir(c.id)}
                  className={cn('flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left text-sm hover:bg-muted/60', c.ehQuemDenunciou && 'border-sky-500/50 bg-sky-500/5')}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.com.nome}</span>
                    {c.ehQuemDenunciou && <span className="block text-xs font-semibold text-sky-600">fez a denúncia</span>}
                    <span className="block truncate text-xs text-muted-foreground">{c.com.genero ?? ''}{c.ultima ? ` · última em ${quando(c.ultima)}` : ''}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
                    {c.mensagens} msg<br />{c.doDenunciado} dele
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        {erro && <p className="text-sm text-destructive">{erro}</p>}
      </DialogContent>
    </Dialog>
  );
}
