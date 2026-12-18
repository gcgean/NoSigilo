import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Camera, Clock, Image as ImageIcon, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { profileService, verificacaoService, type SituacaoVerificacao } from '@/services/api';
import { lerDadosDaFoto, type DadosDaFoto } from '@/utils/dadosDaFoto';

const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

/**
 * Verificação de perfil de mulher: código + selfie segurando o código escrito
 * à mão. A equipe compara com as fotos do perfil e aprova (selo + acesso grátis
 * para sempre) ou recusa com motivo.
 */
export default function VerificacaoPerfil({ onMudou }: { onMudou?: () => void }) {
  const { toast } = useToast();
  const [sit, setSit] = useState<SituacaoVerificacao | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  // dados: câmera, data e marcas de IA do arquivo ORIGINAL (a compressão apaga), para a equipe.
  const [foto, setFoto] = useState<{ file: File; preview: string; dados: Promise<DadosDaFoto> } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  // Galeria: em celular com pouca memória, abrir a câmera pelo site faz o Android fechar o navegador
  // ("insuficiência de memória"). Tirando a selfie pela câmera do celular e escolhendo aqui, não acontece.
  const galeria = useRef<HTMLInputElement>(null);

  const carregar = () => verificacaoService.situacao().then((s) => {
    setSit(s);
    if (s.pedido?.status === 'aguardando_foto') setCodigo(s.pedido.codigo);
  }).catch(() => setSit(null));
  useEffect(() => { void carregar(); }, []);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.preview); }, [foto]);

  const comecar = async () => {
    setOcupado(true);
    try {
      setCodigo((await verificacaoService.gerarCodigo()).codigo);
    } catch (e: any) {
      toast({ title: 'Não foi possível começar', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  const enviar = async () => {
    if (!foto) return;
    setOcupado(true);
    try {
      // Privada: só o admin vê. Aprovada é apagada na hora; recusada, em até 7 dias.
      const dados = await foto.dados;
      const { id } = await profileService.uploadMedia(foto.file, { source: 'chat', isPrivate: true });
      await verificacaoService.enviar(id, dados);
      toast({ title: 'Foto enviada ✅', description: 'A equipe vai analisar e você recebe a resposta nas notificações.' });
      setFoto(null);
      setCodigo(null);
      await carregar();
      onMudou?.();
    } catch (e: any) {
      // Código vencido (vale 30 min): volta para o começo, com um código novo.
      if (e?.response?.data?.error === 'codigo_expirado') { setFoto(null); setCodigo(null); await carregar(); }
      toast({ title: 'Não foi possível enviar', description: e?.response?.data?.message || 'Tente de novo.', variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  if (!sit) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!sit.podeVerificar) return null;

  const mulher = !!sit.acessoVitalicio;
  const casal = String(sit.genero || '').toLowerCase().startsWith('casal');
  // O que a foto precisa mostrar para confirmar o TIPO do perfil — o rosto não
  // é obrigatório (decidido com o dono em 03/11/2026): basta o código e dar para
  // ver que é casal, mulher ou homem.
  const quemAparece = ({
    'Casal (Ele/Ela)': 'vocês dois — um homem e uma mulher',
    'Casal (Ele/Ele)': 'vocês dois — dois homens',
    'Casal (Ela/Ela)': 'vocês duas — duas mulheres',
    Mulher: 'que é uma mulher',
    Homem: 'que é um homem',
  } as Record<string, string>)[String(sit.genero || '')] ?? (sit.genero ? `que o perfil é de ${sit.genero}` : 'quem é você');

  if (sit.verificada) {
    return (
      <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 p-4 text-center">
        <BadgeCheck className="mx-auto mb-1 h-8 w-8 fill-sky-500 text-white" />
        <p className="font-semibold">Perfil verificado</p>
        <p className="text-sm text-muted-foreground">
          {mulher ? 'Você tem o selo de verificada e acesso grátis para sempre. 💖' : 'Seu perfil tem o selo de verificado: todo mundo vê que ele é real.'}
        </p>
      </div>
    );
  }

  if (sit.pedido?.status === 'em_analise') {
    return (
      <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-center">
        <Clock className="mx-auto mb-1 h-7 w-7 text-amber-500" />
        <p className="font-semibold">Verificação em análise</p>
        <p className="text-sm text-muted-foreground">Recebemos sua foto. Você recebe a resposta nas notificações.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-pink-400/40 bg-gradient-to-br from-pink-500/15 via-background to-fuchsia-500/10 p-4">
      <div>
        <p className="flex items-center gap-2 font-bold">
          <BadgeCheck className="h-5 w-5 fill-sky-500 text-white" />
          {mulher ? 'Verifique seu perfil e ganhe acesso grátis para sempre' : 'Verifique seu perfil e ganhe o selo de verificado'}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {mulher ? (
            <>
              Mulher verificada usa o NoSigilo de graça, sem prazo, e ganha o selo de <strong className="text-foreground">Verificada</strong> no perfil.
              {sit.acessoAte && !sit.acessoAte.startsWith('2099') && <> Seu acesso grátis atual vai até <strong className="text-foreground">{dataCurta(sit.acessoAte)}</strong>.</>}
            </>
          ) : (
            <>
              O selo <strong className="text-foreground">{casal ? 'Verificados' : 'Verificado'}</strong> aparece em destaque no seu perfil e mostra para todo mundo que
              {casal ? ' vocês são reais' : ' você é real'}. Perfil verificado recebe mais respostas.
            </>
          )}
        </p>
        {sit.pedido?.status === 'expirado' && !codigo && (
          <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
            O código anterior venceu (cada código vale 30 minutos). Toque abaixo para gerar um novo.
          </p>
        )}
        {sit.pedido?.status === 'recusada' && (
          <p className="mt-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
            Sua última foto não foi aprovada{sit.pedido.motivo ? `: ${sit.pedido.motivo}` : '.'} Pode tentar de novo.
          </p>
        )}
      </div>

      {!codigo ? (
        <Button className="w-full bg-gradient-primary" disabled={ocupado} onClick={() => void comecar()}>
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : sit.pedido?.status === 'recusada' ? 'Tentar de novo' : 'Quero verificar meu perfil'}
        </Button>
      ) : (
        <>
          <div className="rounded-xl bg-background/80 p-3 text-center">
            <p className="text-xs text-muted-foreground">Escreva este código num papel</p>
            <p className="font-mono text-4xl font-extrabold tracking-[0.3em] text-primary">{codigo}</p>
            <p className="mt-1 text-xs font-medium text-foreground">Vale por 30 minutos e é novo a cada tentativa: não use o papel de uma tentativa anterior.</p>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Escreva o código <strong className="text-foreground">à mão num papel</strong>. Não vale mostrar o código na tela do celular.</li>
            <li>
              {casal ? 'Tirem uma foto na hora segurando o papel' : 'Tire uma foto na hora segurando o papel'}, com o código bem legível.{' '}
              <strong className="text-foreground">Não precisa mostrar o rosto</strong> — pode ser só o corpo, de costas ou de máscara.
            </li>
            <li>Na foto precisa dar para ver <strong className="text-foreground">{quemAparece}</strong>: é isso que confirma o tipo do seu perfil.</li>
            <li>Envie aqui. Só a equipe vê essa foto: ela não aparece no perfil. Aprovada, é apagada na hora; recusada, fica guardada por até 7 dias para revisão e depois é apagada.</li>
          </ol>
          {[arquivo, galeria].map((ref, i) => (
            <input
              key={i}
              ref={ref}
              type="file"
              accept="image/*"
              {...(i === 0 ? { capture: 'user' as const } : {})}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setFoto({ file: f, preview: URL.createObjectURL(f), dados: lerDadosDaFoto(f, i === 0 ? 'camera' : 'galeria') });
                e.target.value = '';
              }}
            />
          ))}
          {foto ? (
            <div className="space-y-2">
              <img src={foto.preview} alt="Sua selfie" className="mx-auto max-h-64 rounded-xl object-contain" />
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" disabled={ocupado} onClick={() => galeria.current?.click()} className="gap-1.5"><RefreshCw className="h-4 w-4" /> Trocar foto</Button>
                <Button className="bg-gradient-primary" disabled={ocupado} onClick={() => void enviar()}>
                  {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enviar para análise'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <Button className="w-full gap-2 bg-gradient-primary" onClick={() => arquivo.current?.click()}>
                <Camera className="h-4 w-4" /> Tirar a foto com o código
              </Button>
              <Button variant="outline" className="w-full gap-2" onClick={() => galeria.current?.click()}>
                <ImageIcon className="h-4 w-4" /> Escolher a foto da galeria
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Se o site fechar ao abrir a câmera (aviso de pouca memória), tire a selfie com a câmera do celular e use “Escolher a foto da galeria”. O código continua o mesmo.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
