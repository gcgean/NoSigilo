import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import BrandLogo from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';

/** Lê "#t=…&ir=…" do botão "Entrar com um toque" dos e-mails. */
function lerEndereco() {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const ir = p.get('ir') || '/feed';
  return { token: p.get('t') || '', ir: /^\/(?![/\\])/.test(ir) ? ir : '/feed' };
}

export default function EntrarPorLink() {
  const { isAuthenticated, entrarPorLink } = useAuth();
  const navigate = useNavigate();
  const [dados] = useState(lerEndereco);
  const [estado, setEstado] = useState<'entrando' | 'invalido' | 'sem_rede'>('entrando');
  const comecou = useRef(false);

  const entrar = useCallback(async () => {
    setEstado('entrando');
    try {
      await entrarPorLink(dados.token);
      navigate(dados.ir, { replace: true });
    } catch (e) {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined;
      setEstado(status && status < 500 && status !== 429 ? 'invalido' : 'sem_rede');
    }
  }, [dados, entrarPorLink, navigate]);

  useEffect(() => {
    if (comecou.current) return;
    comecou.current = true;
    // Tira o código da barra de endereço e do histórico.
    window.history.replaceState(window.history.state, '', '/entrar');
    if (isAuthenticated) navigate(dados.ir, { replace: true });
    else if (!dados.token) setEstado('invalido');
    else void entrar();
  }, [dados, entrar, isAuthenticated, navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm text-center">
        <div className={`mb-6 flex justify-center ${estado === 'entrando' ? 'animate-pulse' : ''}`}>
          <BrandLogo size="lg" showText={false} />
        </div>
        {estado === 'entrando' && (
          <>
            <h1 className="mb-2 text-2xl font-bold">Entrando…</h1>
            <p className="text-muted-foreground">Só um instante.</p>
          </>
        )}
        {estado === 'invalido' && (
          <>
            <h1 className="mb-2 text-2xl font-bold">Este botão já foi usado ou venceu</h1>
            <p className="mb-6 text-muted-foreground">Ele vale uma vez só, por 3 dias. Entre com o Google ou com o seu e-mail e senha.</p>
            <Button asChild className="w-full py-6"><Link to="/login">Entrar na minha conta</Link></Button>
            <Link to="/forgot-password" className="mt-4 inline-block text-sm text-primary hover:underline">Esqueci a senha</Link>
          </>
        )}
        {estado === 'sem_rede' && (
          <>
            <h1 className="mb-2 text-2xl font-bold">Não deu para entrar agora</h1>
            <p className="mb-6 text-muted-foreground">Confira sua internet e tente de novo.</p>
            <Button className="w-full py-6" onClick={() => void entrar()}>Tentar de novo</Button>
          </>
        )}
      </div>
    </div>
  );
}
