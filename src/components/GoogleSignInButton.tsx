import type React from 'react';
import { useState } from 'react';
import { abrirNoChrome, presoEmAppNoAndroid } from '@/utils/abrirNoChrome';
import { destinoGuardado } from '@/utils/destinoPosCadastro';
import { lePrimeiroToque } from '@/utils/primeiroToque';
import { leOrigem } from '@/utils/origemCadastro';
import { VERSAO_POLITICA } from '@/pages/Privacy';
import { marcarPassoCadastro } from '@/services/api';

interface GoogleSignInButtonProps {
  label?: string;
  gender?: string;
  name?: string;
  city?: string;
  state?: string;
  className?: string;
  // Texto de aceite (cadastro). Com ele, o clique também registra a versão aceita.
  aceite?: React.ReactNode;
  // O aceite aparece em outro lugar da tela: o clique registra a versão do mesmo jeito.
  registrarAceite?: boolean;
  // O caminho principal da tela: botão branco, grande, que chama mais atenção que o resto.
  destaque?: boolean;
  // Código do link de convite: sem ele, quem convidou não ganha nada pelo cadastro no Google.
  convite?: string;
}

export default function GoogleSignInButton({
  label = 'Continuar com Google',
  gender,
  name,
  city,
  state,
  className = '',
  aceite,
  registrarAceite = false,
  destaque = false,
  convite,
}: GoogleSignInButtonProps) {
  const [abrindoChrome, setAbrindoChrome] = useState(false);
  const handleClick = () => {
    if (destaque) marcarPassoCadastro('google_clicou');
    const params = new URLSearchParams();
    if (gender) params.set('gender', gender);
    if (name)   params.set('name', name);
    if (city)   params.set('city', city);
    if (state)  params.set('state', state);
    if (convite) params.set('convite', convite);
    // O cadastro por Google sai do app e volta pelo callback do backend, entao
    // a origem tem de viajar junto na ida — quando a conta e criada, la no
    // callback, o navegador ainda nem voltou para o app. Sem isto, todo cadastro
    // pelo caminho mais rapido da tela contava como "cadastro direto".
    const origem = leOrigem();
    if (origem) params.set('origem', origem);
    if (aceite || registrarAceite) params.set('termos', VERSAO_POLITICA);
    // De onde a pessoa veio na 1ª visita (o cadastro pelo Google sai do app).
    const toque = lePrimeiroToque();
    if (toque) params.set('pt', JSON.stringify(toque).slice(0, 400));
    const query = params.toString();
    const deSempre = `/api/auth/google${query ? `?${query}` : ''}`;
    if (presoEmAppNoAndroid()) {
      const destino = destinoGuardado();
      if (destino) params.set('ir', destino);
      setAbrindoChrome(true);
      abrirNoChrome(`/ir-google?${params}`, deSempre);
      return;
    }
    window.location.href = deSempre;
  };

  const botao = (
    <button
      type="button"
      onClick={handleClick}
      className={destaque
        ? `flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-base font-bold text-zinc-900 ring-2 ring-primary/70 transition-all hover:bg-zinc-100 active:scale-[0.98] ${className}`
        : `flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm font-medium transition-all hover:bg-secondary/60 hover:border-primary/30 active:scale-[0.98] ${className}`}
    >
      {/* Google G logo */}
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          fill="#4285F4"
        />
        <path
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          fill="#34A853"
        />
        <path
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
          fill="#FBBC05"
        />
        <path
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          fill="#EA4335"
        />
      </svg>
      {label}
    </button>
  );
  const aviso = abrindoChrome && <p role="status" className="text-center text-xs text-muted-foreground">Abrindo o Chrome, onde sua conta Google já está. Continue por lá.</p>;
  if (!aceite) return <>{botao}{aviso}</>;
  return (
    <div className="space-y-2">
      {botao}
      {aviso}
      {aceite}
    </div>
  );
}
