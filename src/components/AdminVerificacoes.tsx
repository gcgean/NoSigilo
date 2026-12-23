import { useEffect, useState } from 'react';
import { BadgeCheck, ChevronLeft, ChevronRight, Loader2, Lock, Sparkles, X } from 'lucide-react';
import MudarTipoDoPerfil from '@/components/MudarTipoDoPerfil';
import PerfilNaCasa from '@/components/PerfilNaCasa';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { resolveServerUrl } from '@/utils/serverUrl';
import { verificacaoService, type PedidoVerificacao } from '@/services/api';

// Motivos mais comuns, para preencher com um toque (dá para editar depois).
const MOTIVOS_PRONTOS = [
  'O código não aparece na foto ou não dá para ler.',
  'O número no papel é diferente do código pedido. O código muda a cada tentativa.',
  'O código precisa estar escrito à mão num papel. Não vale mostrar o código na tela do celular.',
  'Na foto não dá para ver que o perfil é do tipo indicado (casal, mulher ou homem). Não precisa mostrar o rosto.',
  'A pessoa da selfie não aparece nas fotos do perfil.',
  'Perfil de casal: as duas pessoas precisam aparecer na foto com o código (o rosto não é obrigatório).',
  'O perfil não tem fotos suficientes para comparar com a selfie.',
];

// Selo do tipo de perfil bem visível (homem, mulher, casal), para conferir com a selfie de cara.
const seloDoTipo = (genero: string | null) => {
  const g = String(genero || '').toLowerCase();
  if (g.startsWith('casal')) return { texto: `💑 ${genero}`, cor: 'bg-fuchsia-600 text-white' };
  if (g.startsWith('mulher')) return { texto: '👩 Mulher', cor: 'bg-pink-500 text-white' };
  if (g.startsWith('homem')) return { texto: '👨 Homem', cor: 'bg-sky-600 text-white' };
  return { texto: genero || 'Sem tipo', cor: 'bg-muted text-foreground' };
};
// Recusas de um toque (o motivo vai para a notificação da pessoa).
const RECUSA_CASAL = 'Perfil de casal: as duas pessoas precisam aparecer juntas na selfie segurando o código. Mande uma nova foto com vocês dois.';
const RECUSA_ILEGIVEL = 'O papel com o código não aparece ou não dá para ler na foto. Tente de novo com letra grande, caneta escura e boa luz, com o papel inteiro na foto.';
const RECUSA_CODIGO_DIFERENTE = 'O número no papel é diferente do código pedido. O código muda a cada tentativa: escreva num papel novo o número que aparecer agora na tela.';

// Código na tela do celular em vez do papel (é o que imagem feita por IA costuma imitar).
const RECUSA_TELA = 'O código precisa estar escrito à mão num papel, segurado por você na foto. Não vale mostrar o código na tela do celular. Gere um código novo e tire a foto na hora.';

// Só aparece quando o arquivo traz a marca que os geradores de imagem gravam.
const RECUSA_IA = 'O arquivo da foto traz a marca de imagem criada ou editada por inteligência artificial, e por isso não serve para confirmar. Gere um código novo e tire a foto na hora, com a câmera do celular, sem filtro nem edição.';

const duracao = (min: number) => {
  const m = Math.abs(min);
  if (m < 1) return 'menos de 1 min';
  if (m < 60) return `${Math.round(m)} min`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} dias`;
};

/**
 * O que o arquivo original da selfie diz (lido no celular antes de comprimir):
 * câmera, quando foi tirada em relação ao código, programa e marcas de IA.
 * É pista: quem souber apaga esses dados. Sem dados não prova nada sozinho.
 */
function DadosDaFotoDoPedido({ p }: { p: PedidoVerificacao }) {
  const d = p.dadosDaFoto;
  const base = 'rounded-full px-2.5 py-0.5 text-xs font-semibold';
  const vermelho = `${base} bg-red-600 text-white`;
  const amarelo = `${base} border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300`;
  const neutro = `${base} border border-border bg-muted/50 text-foreground`;
  if (!d) return <p className="mt-2 text-[11px] text-muted-foreground">Sem dados do arquivo (pedido enviado antes da atualização de 17/12 ou por versão antiga do app).</p>;
  const codigoEm = p.codigoEm ? Date.parse(p.codigoEm) : NaN;
  const depois = (iso: string | null) => (iso && Number.isFinite(codigoEm) ? (Date.parse(iso) - codigoEm) / 60000 : null);
  const tirada = depois(d.tiradaEm);
  const salvo = depois(d.arquivoEm);
  const aparelho = [d.marca, d.modelo && d.marca && d.modelo.toLowerCase().startsWith(d.marca.toLowerCase()) ? d.modelo.slice(d.marca.length).trim() : d.modelo].filter(Boolean).join(' ');
  const semCamera = !d.marca && !d.modelo && !d.tiradaEm;
  return (
    <div className="mt-2 rounded-lg border border-dashed p-2">
      <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">Dados do arquivo da foto</p>
      <div className="flex flex-wrap gap-1.5">
        {d.marcasIa.length > 0 && <span className={vermelho}>🚨 Marca de imagem feita por IA: {d.marcasIa.join(', ')}</span>}
        {tirada !== null && tirada < -2 && <span className={vermelho}>⏱️ Foto tirada {duracao(tirada)} ANTES do código</span>}
        {semCamera && <span className={amarelo}>🚩 Sem dados de câmera (print, imagem baixada ou gerada)</span>}
        {tirada === null && salvo !== null && salvo < -2 && <span className={amarelo}>📁 Arquivo é de {duracao(salvo)} antes do código</span>}
        <span className={d.origem === 'camera' ? neutro : amarelo}>{d.origem === 'camera' ? '📷 Tirada pela câmera do app' : '🖼️ Escolhida da galeria'}</span>
        {aparelho && <span className={neutro}>📱 {aparelho}</span>}
        {tirada !== null && tirada >= -2 && <span className={neutro}>⏱️ Tirada {duracao(tirada)} depois do código</span>}
        {d.programa && <span className={neutro}>🛠️ {d.programa}</span>}
        {d.credencialC2pa && d.marcasIa.length === 0 && <span className={neutro} title="Credencial de conteúdo: câmeras novas também gravam">🔏 Credencial C2PA</span>}
      </div>
      {d.nomeArquivo && <p className="mt-1 truncate text-[11px] text-muted-foreground" title={d.nomeArquivo}>Arquivo: {d.nomeArquivo}{d.tipo ? ` · ${d.tipo}` : ''}</p>}
    </div>
  );
}

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/**
 * Admin › Usuários: pedidos de verificação. Compare a selfie (com o código
 * escrito à mão) com as fotos do perfil. Aprovar dá selo + acesso vitalício.
 */
export default function AdminVerificacoes() {
  const { toast } = useToast();
  const [pedidos, setPedidos] = useState<PedidoVerificacao[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  // Foto ampliada: navega entre a selfie e as fotos do perfil; a selfie fica no canto para comparar.
  const [ampliada, setAmpliada] = useState<{ fotos: string[]; i: number; selfie: string | null } | null>(null);
  const [perfilAberto, setPerfilAberto] = useState<string | null>(null);
  const ampliar = (p: PedidoVerificacao, url: string) => {
    const fotos = [p.selfie, ...p.fotosDoPerfil, ...(p.fotosPrivadas ?? [])].filter(Boolean).map((f) => resolveServerUrl(f as string));
    setAmpliada({ fotos, i: Math.max(0, fotos.indexOf(resolveServerUrl(url))), selfie: p.selfie ? resolveServerUrl(p.selfie) : null });
  };
  useEffect(() => {
    if (!ampliada) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAmpliada(null);
      if (e.key === 'ArrowRight') setAmpliada((a) => a && { ...a, i: (a.i + 1) % a.fotos.length });
      if (e.key === 'ArrowLeft') setAmpliada((a) => a && { ...a, i: (a.i - 1 + a.fotos.length) % a.fotos.length });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ampliada]);
  const [melhorando, setMelhorando] = useState(false);

  const melhorarComIa = async (p: PedidoVerificacao) => {
    if (!motivo.trim()) return;
    setMelhorando(true);
    try {
      setMotivo((await verificacaoService.melhorarMotivo(motivo.trim(), p.genero)).texto);
    } catch (e: any) {
      toast({ title: 'A IA não conseguiu agora', description: e?.response?.data?.message || 'Tente de novo ou envie como está.', variant: 'destructive' });
    } finally {
      setMelhorando(false);
    }
  };

  // Recusadas com a selfie ainda guardada: é aqui que se revê uma contestação.
  const [recusadas, setRecusadas] = useState<PedidoVerificacao[]>([]);
  const [diasGuardada, setDiasGuardada] = useState(7);
  const [verRecusadas, setVerRecusadas] = useState(false);
  const carregar = () => {
    verificacaoService.listarRecusadas().then((d) => { setRecusadas(d.pedidos); setDiasGuardada(d.diasGuardada); }).catch(() => {});
    return verificacaoService.listarPendentes().then((d) => setPedidos(d.pedidos)).catch(() => {});
  };
  useEffect(() => { void carregar(); }, []);

  const decidir = async (p: PedidoVerificacao, acao: 'aprovar' | 'recusar', motivoPronto?: string) => {
    setOcupado(p.id);
    try {
      await verificacaoService.decidir(p.id, acao, acao === 'recusar' ? motivoPronto ?? (motivo.trim() || undefined) : undefined);
      toast({ title: acao === 'aprovar' ? `${p.nome} verificada ✔` : 'Verificação recusada', description: 'A pessoa foi avisada nas notificações.' });
      setRecusando(null);
      setMotivo('');
      await carregar();
    } catch (e: any) {
      toast({ title: 'Não foi possível concluir', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setOcupado(null);
    }
  };

  if (pedidos.length === 0 && recusadas.length === 0) return null;

  return (
    <div className="glass mb-4 rounded-xl p-6">
      <h3 className="mb-1 flex items-center gap-2 font-semibold"><BadgeCheck className="h-5 w-5 fill-sky-500 text-white" /> Pedidos de verificação ({pedidos.length})</h3>
      <p className="mb-4 text-xs text-muted-foreground">
        A foto precisa mostrar o papel com o código escrito à mão e deixar claro o tipo do perfil (casal: os dois; mulher; homem), batendo com as fotos do perfil. O rosto não é obrigatório. Aprovar dá o selo de verificada e acesso grátis para sempre.
      </p>
      <div className="space-y-3">
        {pedidos.map((p) => (
          <div key={p.id} className="rounded-xl border p-3">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-semibold">
                  <button type="button" onClick={() => setPerfilAberto(p.userId)} className="hover:text-primary hover:underline">{p.nome}</button>
                  <a href={`/users/${p.userId}`} target="_blank" rel="noopener noreferrer" className="ml-1 text-xs text-muted-foreground hover:text-primary" title="Abrir o perfil completo em outra aba">↗</a>
                  <span className={`ml-2 rounded-full px-2.5 py-0.5 align-middle text-xs font-bold ${seloDoTipo(p.genero).cor}`}>{seloDoTipo(p.genero).texto}</span>
                </p>
                <p className="text-xs text-muted-foreground">{p.email || 'sem e-mail'} · conta de {dataHora(p.contaDesde)} · enviou em {dataHora(p.enviadoEm)}</p>
              </div>
              <p className="rounded-lg bg-primary/10 px-2 py-1 font-mono text-sm font-bold text-primary">Código: {p.codigo}</p>
            </div>
            {p.eraHomem && (
              <p className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
                ⚠️ Esta conta era de <strong>Homem</strong> e trocou de tipo depois. Aprovar dá acesso grátis para sempre se for mulher: confira bem se a selfie é de quem diz ser.
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <div>
                <p className="mb-1 text-[11px] font-semibold text-muted-foreground">Selfie com o código</p>
                {p.selfie ? (
                  <button type="button" onClick={() => ampliar(p, p.selfie!)}>
                    <img src={resolveServerUrl(p.selfie)} alt="Selfie" className="h-48 w-36 rounded-lg object-cover ring-2 ring-primary" />
                  </button>
                ) : <p className="text-xs">sem foto</p>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="mb-1 text-[11px] font-semibold text-muted-foreground">Fotos do perfil</p>
                <div className="flex flex-wrap gap-2">
                  {p.fotosDoPerfil.length === 0 && (p.fotosPrivadas ?? []).length === 0 && <p className="text-xs text-muted-foreground">Nenhuma foto no perfil.</p>}
                  {p.fotosDoPerfil.map((f) => (
                    <button key={f} type="button" onClick={() => ampliar(p, f)}>
                      <img src={resolveServerUrl(f)} alt="" className="h-24 w-20 rounded-lg object-cover" />
                    </button>
                  ))}
                  {(p.fotosPrivadas ?? []).map((f) => (
                    <button key={f} type="button" onClick={() => ampliar(p, f)} className="relative" title="Foto privada (só a equipe vê aqui)">
                      <img src={resolveServerUrl(f)} alt="" className="h-24 w-20 rounded-lg object-cover ring-1 ring-amber-500/60" />
                      <span className="absolute left-1 top-1 rounded bg-black/60 p-0.5"><Lock className="h-3 w-3 text-amber-300" /></span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <DadosDaFotoDoPedido p={p} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={ocupado === p.id}
                onClick={() => { if (!p.dadosDaFoto?.marcasIa?.length || window.confirm(`Atenção: a foto de ${p.nome} tem marca de imagem feita por IA (${p.dadosDaFoto.marcasIa.join(', ')}). Aprovar mesmo assim?`)) void decidir(p, 'aprovar'); }}>
                {ocupado === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Aprovar verificação'}
              </Button>
              <Button size="sm" variant="outline" disabled={ocupado === p.id} onClick={() => { setRecusando(recusando === p.id ? null : p.id); setMotivo(''); }}>Recusar</Button>
              {String(p.genero || '').toLowerCase().startsWith('casal') && (
                <Button size="sm" variant="outline" className="border-fuchsia-500/60 text-fuchsia-700 dark:text-fuchsia-300" disabled={ocupado === p.id}
                  onClick={() => { if (window.confirm(`Recusar ${p.nome}: a selfie não mostra o casal?`)) void decidir(p, 'recusar', RECUSA_CASAL); }}>
                  💑 Recusar: não é o casal na foto
                </Button>
              )}
              <Button size="sm" variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-300" disabled={ocupado === p.id}
                onClick={() => { if (window.confirm(`Recusar ${p.nome}: o código não aparece ou não dá para ler?`)) void decidir(p, 'recusar', RECUSA_ILEGIVEL); }}>
                📝 Recusar: sem código ou ilegível
              </Button>
              <Button size="sm" variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-300" disabled={ocupado === p.id}
                onClick={() => { if (window.confirm(`Recusar ${p.nome}: o número no papel não é ${p.codigo}?`)) void decidir(p, 'recusar', RECUSA_CODIGO_DIFERENTE); }}>
                🔢 Recusar: código diferente
              </Button>
              <Button size="sm" variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-300" disabled={ocupado === p.id}
                onClick={() => { if (window.confirm(`Recusar ${p.nome}: o código aparece na tela do celular, não num papel?`)) void decidir(p, 'recusar', RECUSA_TELA); }}>
                📱 Recusar: código na tela, não no papel
              </Button>
              {!!p.dadosDaFoto?.marcasIa?.length && (
                <Button size="sm" variant="outline" className="border-destructive/60 text-destructive" disabled={ocupado === p.id}
                  onClick={() => { if (window.confirm(`Recusar ${p.nome}: a foto tem marca de imagem feita por IA?`)) void decidir(p, 'recusar', RECUSA_IA); }}>
                  🤖 Recusar: foto feita por IA
                </Button>
              )}
              {/* Fake (ex.: homem cadastrado como mulher): corrige o tipo e o pedido continua aqui com o tipo novo. */}
              <MudarTipoDoPerfil userId={p.userId} nome={p.nome} generoAtual={p.genero} onMudou={() => void carregar()} />
            </div>
            {recusando === p.id && (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {MOTIVOS_PRONTOS.map((m) => (
                    <button key={m} type="button" onClick={() => setMotivo(m)}
                      className="rounded-full border border-border px-2.5 py-1 text-left text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                      {m}
                    </button>
                  ))}
                </div>
                <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (a pessoa vê na notificação). Escolha um acima ou escreva do seu jeito." maxLength={300} rows={3} disabled={melhorando} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={melhorando || !motivo.trim()} onClick={() => void melhorarComIa(p)}>
                    {melhorando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}
                    Melhorar com IA
                  </Button>
                  <Button size="sm" variant="destructive" disabled={ocupado === p.id || melhorando} onClick={() => void decidir(p, 'recusar')}>Confirmar recusa</Button>
                  <span className="text-[11px] text-muted-foreground">{motivo.length}/300</span>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {recusadas.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <button type="button" onClick={() => setVerRecusadas((v) => !v)} className="text-sm font-semibold hover:text-primary">
            {verRecusadas ? '▾' : '▸'} Recusadas para rever ({recusadas.length})
          </button>
          <p className="text-xs text-muted-foreground">A selfie recusada fica guardada por {diasGuardada} dias e depois é apagada. Use quando a pessoa contestar a recusa.</p>
          {verRecusadas && (
            <div className="mt-2 space-y-2">
              {recusadas.map((p) => (
                <div key={p.id} className="flex flex-wrap items-start gap-3 rounded-xl border p-3">
                  {p.selfie && (
                    <button type="button" onClick={() => ampliar(p, p.selfie!)} title="Ampliar e comparar com o perfil">
                      <img src={resolveServerUrl(p.selfie)} alt="Selfie" className="h-24 w-20 rounded-lg object-cover" />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      <button type="button" onClick={() => setPerfilAberto(p.userId)} className="hover:text-primary hover:underline">{p.nome}</button>
                      <span className={`ml-2 rounded-full px-2.5 py-0.5 align-middle text-xs font-bold ${seloDoTipo(p.genero).cor}`}>{seloDoTipo(p.genero).texto}</span>
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-primary">Código pedido: {p.codigo}</p>
                    <p className="text-xs text-muted-foreground">Recusada em {dataHora(p.recusadaEm ?? null)}: {p.motivo || 'sem motivo informado'}</p>
                  </div>
                  <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={ocupado === p.id}
                    onClick={() => { if (window.confirm(`Aprovar a verificação de ${p.nome}? A recusa será desfeita e a selfie apagada.`)) void decidir(p, 'aprovar'); }}>
                    {ocupado === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Aprovar mesmo assim'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {ampliada && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4" onClick={() => setAmpliada(null)}>
          {/* Tocar na foto também volta ao normal. */}
          <img src={ampliada.fotos[ampliada.i]} alt="" className="max-h-full max-w-full cursor-zoom-out object-contain" />
          <button type="button" onClick={() => setAmpliada(null)} className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" aria-label="Voltar"><X className="h-6 w-6" /></button>
          {ampliada.fotos.length > 1 && (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); setAmpliada((a) => a && { ...a, i: (a.i - 1 + a.fotos.length) % a.fotos.length }); }}
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white hover:bg-white/25" aria-label="Foto anterior"><ChevronLeft className="h-7 w-7" /></button>
              <button type="button" onClick={(e) => { e.stopPropagation(); setAmpliada((a) => a && { ...a, i: (a.i + 1) % a.fotos.length }); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white hover:bg-white/25" aria-label="Próxima foto"><ChevronRight className="h-7 w-7" /></button>
              <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
                {ampliada.i + 1} de {ampliada.fotos.length}{ampliada.fotos[ampliada.i] === ampliada.selfie ? ' · selfie com o código' : ''}
              </p>
            </>
          )}
          {/* Selfie no canto para comparar com a foto do perfil aberta. */}
          {ampliada.selfie && ampliada.fotos[ampliada.i] !== ampliada.selfie && (
            <div className="absolute bottom-4 right-4 rounded-lg bg-black/60 p-1 text-center" onClick={(e) => e.stopPropagation()}>
              <img src={ampliada.selfie} alt="Selfie" className="h-40 w-28 rounded object-cover ring-2 ring-primary" />
              <p className="mt-0.5 text-[10px] text-white/80">selfie</p>
            </div>
          )}
        </div>
      )}
      <PerfilNaCasa userId={perfilAberto} onFechar={() => setPerfilAberto(null)} />
    </div>
  );
}
