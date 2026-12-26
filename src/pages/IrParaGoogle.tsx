import { useEffect } from 'react';
import { guardarDestinoPosCadastro } from '@/utils/destinoPosCadastro';

/** Primeira tela no Chrome de quem veio do navegador do Instagram: guarda o destino e segue para o Google. */
export default function IrParaGoogle() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    guardarDestinoPosCadastro(params.get('ir') ?? '');
    params.delete('ir');
    const q = params.toString();
    window.location.replace(`/api/auth/google${q ? `?${q}` : ''}`);
  }, []);
  return <main className="flex min-h-[100dvh] items-center justify-center bg-background px-6 text-center text-muted-foreground">Abrindo sua conta Google…</main>;
}
