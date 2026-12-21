import { useCallback, useEffect, useState } from 'react';
import apiClient from '@/utils/apiClient';
import { resolveServerUrl } from '@/utils/serverUrl';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type Pessoa = { id: string; nome: string; avatar: string | null };
type Destaque = Pessoa & { categoria: string; titulo: string; votos: number };
type Dados = {
  aberta: boolean; podeVotar: boolean; motivo: string | null; tokens: number;
  candidatos: Record<'casal' | 'mulher' | 'homem', Pessoa[]>; meusVotos: Record<string, string>; destaques: Destaque[];
};
const CATEGORIAS = [['casal', '💑 Casal'], ['mulher', '💋 Mulher'], ['homem', '😈 Homem']] as const;

function Foto({ p, tamanho = 'h-12 w-12' }: { p: Pessoa; tamanho?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-full bg-secondary', tamanho)}>
      {p.avatar ? <img src={resolveServerUrl(p.avatar)} alt="" className="h-full w-full object-cover" />
        : <div className="flex h-full w-full items-center justify-center text-sm font-bold">{p.nome.charAt(0)}</div>}
    </div>
  );
}

/** Destaque da Semana d'A Casa (22/12/2026): vota no homem, na mulher e no casal da noite. */
export default function DestaqueDaCasa({ soCampeoes = false }: { soCampeoes?: boolean }) {
  const { toast } = useToast();
  const [dados, setDados] = useState<Dados | null>(null);
  const carregar = useCallback(async () => {
    try { setDados((await apiClient.get('/casa/destaque')).data); } catch { /* fica sem */ }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const votar = async (categoria: string, p: Pessoa) => {
    try {
      await apiClient.post('/casa/destaque', { categoria, candidato: p.id });
      setDados((d) => d ? { ...d, meusVotos: { ...d.meusVotos, [categoria]: p.id } } : d);
      toast({ title: `👑 Voto em ${p.nome}!`, description: 'Dá para trocar até a Casa fechar.', duration: 2_500 });
    } catch (e) { toast({ title: (e as any)?.response?.data?.message || 'Não foi possível votar agora.', variant: 'destructive' }); }
  };

  if (!dados) return null;
  const destaques = dados.destaques.length > 0 && (
    <div className="space-y-1.5">
      {dados.destaques.map((d) => (
        <div key={`${d.categoria}-${d.id}`} className="flex items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-2">
          <div className="relative"><Foto p={d} tamanho="h-10 w-10" /><span className="absolute -top-2 left-1/2 -translate-x-1/2 text-sm">👑</span></div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{d.nome}</p>
            <p className="text-[11px] text-muted-foreground">{d.titulo} · {d.votos} votos</p>
          </div>
        </div>
      ))}
    </div>
  );
  if (soCampeoes) return destaques ? <div className="mb-4"><p className="mb-2 font-semibold">👑 Destaques da semana</p>{destaques}</div> : null;

  return (
    <div className="space-y-3" data-testid="destaque-da-casa">
      <p className="text-xs text-muted-foreground">
        Vote no homem, na mulher e no casal mais gostosos da noite. Sexta e sábado somam: quem ganhar fica 7 dias com a coroa no perfil e leva {dados.tokens} tokens. Não vale votar em si mesmo 😏
      </p>
      {dados.motivo && <p className="rounded-xl bg-muted px-3 py-2 text-xs">{dados.motivo}</p>}
      {dados.aberta && CATEGORIAS.map(([cat, rotulo]) => (
        <div key={cat}>
          <p className="mb-1.5 text-sm font-semibold">{rotulo}</p>
          {dados.candidatos[cat].length === 0 ? <p className="text-xs text-muted-foreground">Ninguém dessa categoria na Casa agora.</p> : (
            <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
              {dados.candidatos[cat].map((p) => {
                const meu = dados.meusVotos[cat] === p.id;
                return (
                  <button key={p.id} type="button" disabled={!dados.podeVotar} onClick={() => void votar(cat, p)}
                    className={cn('flex w-16 shrink-0 flex-col items-center gap-1 rounded-xl p-1 transition disabled:opacity-60', meu && 'bg-amber-400/20 ring-2 ring-amber-400')}
                    aria-pressed={meu}>
                    <Foto p={p} />
                    <span className="w-full truncate text-center text-[10px]">{p.nome}</span>
                    {meu && <span className="-mt-1 text-[10px] font-bold text-amber-500">👑 seu voto</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {destaques && <div><p className="mb-1.5 text-sm font-semibold">Destaques desta semana</p>{destaques}</div>}
    </div>
  );
}
