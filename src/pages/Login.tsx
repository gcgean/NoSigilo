import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, type ConfiguracaoTotp, type DesafioDoisFatores } from '@/contexts/AuthContext';
import QRCode from 'qrcode';
import { authService } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Lock, Eye, EyeOff, ArrowLeft, ShieldCheck, Smartphone, KeyRound, Copy } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getApiErrorInfo } from '@/utils/apiError';
import BrandLogo from '@/components/BrandLogo';
import { getLastAuthRoute } from '@/utils/sessionNavigation';
import { esquecerUltimoAcesso, guardarUltimoAcesso, lerUltimoAcesso, oferecerSalvarSenha } from '@/utils/ultimoAcesso';
import GoogleSignInButton from '@/components/GoogleSignInButton';

export default function Login() {
  // Como entrou da última vez neste aparelho: o e-mail já vem preenchido.
  const [ultimoAcesso] = useState(lerUltimoAcesso);
  const [lembrarEmail, setLembrarEmail] = useState(true);
  const [email, setEmail] = useState(ultimoAcesso?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login, confirmarLoginDoisFatores, confirmarLoginTotp, ativarTotpNoLogin, isAuthenticated } = useAuth();
  // Segundo passo: verificação em duas etapas pediu código neste aparelho.
  const [desafio, setDesafio] = useState<DesafioDoisFatores | null>(null);
  const [codigo, setCodigo] = useState('');
  const [confiar, setConfiar] = useState(true);
  const [reenviando, setReenviando] = useState(false);
  // Admin: aplicativo autenticador. Primeira vez = configurar (QR code) e
  // depois mostrar os códigos de recuperação antes de entrar.
  const [configTotp, setConfigTotp] = useState<ConfiguracaoTotp | null>(null);
  const [qrTotp, setQrTotp] = useState('');
  const [usarRecuperacao, setUsarRecuperacao] = useState(false);
  const [recuperacao, setRecuperacao] = useState<{ codes: string[]; entrar: () => { id: string; avatar?: string | null } } | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const [winbackStatus, setWinbackStatus] = useState<'ok' | 'expired' | 'invalid' | null>(null);

  useEffect(() => {
    const storedEmail = sessionStorage.getItem('nosigilo_login_email');
    if (storedEmail && typeof storedEmail === 'string') {
      setEmail(storedEmail);
    }
  }, []);

  useEffect(() => {
    if (!configTotp) { setQrTotp(''); return; }
    QRCode.toDataURL(configTotp.otpauthUrl, { margin: 1, width: 220 }).then(setQrTotp).catch(() => setQrTotp(''));
  }, [configTotp]);

  // Login pelo Google recusado: conta admin entra só com senha + autenticador.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('error') === 'admin_usa_senha') {
      toast({ title: 'Conta de administrador', description: 'Entre com e-mail e senha. O site vai pedir o código do aplicativo autenticador.', variant: 'destructive' });
    }
  }, [location.search, toast]);

  // Campanha win-back: usuário chegou pelo link de "30 dias grátis"
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const wb = params.get('winback');
    if (wb === 'ok' || wb === 'expired' || wb === 'invalid') {
      setWinbackStatus(wb);
      if (wb === 'ok') {
        toast({ title: '🎁 30 dias grátis ativados!', description: 'Entre na sua conta para aproveitar o acesso premium completo.' });
      } else {
        toast({
          title: wb === 'expired' ? 'Link expirado' : 'Link inválido',
          description: 'Entre na sua conta — você ainda pode assinar o Premium por apenas R$ 9,90/mês.',
          variant: 'destructive',
        });
      }
    }
  }, [location.search, toast]);

  if (isAuthenticated) {
    const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
    const target = from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : getLastAuthRoute('/feed');
    return <Navigate to={target} replace />;
  }

  const concluirEntrada = (loggedUser: { id: string; avatar?: string | null }) => {
    if (lembrarEmail) guardarUltimoAcesso({ metodo: 'senha', email: email.trim().toLowerCase() });
    else { esquecerUltimoAcesso(); sessionStorage.removeItem('nosigilo_login_email'); }
    void oferecerSalvarSenha(email.trim().toLowerCase(), password);
    const pendingReadyEmail = sessionStorage.getItem('nosigilo_first_access_ready');
    if (pendingReadyEmail && pendingReadyEmail === email) {
      localStorage.setItem(
        `nosigilo:first-access-flow:${loggedUser.id}`,
        JSON.stringify({ needsPhoto: !loggedUser?.avatar, needsPost: true, startedAt: new Date().toISOString() })
      );
      sessionStorage.removeItem('nosigilo_first_access_ready');
    }
    const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
    const target = from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : getLastAuthRoute('/feed');
    navigate(target, { replace: true });
  };

  const handleCodigo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desafio) return;
    setIsLoading(true);
    try {
      if (desafio.method === 'totp') {
        concluirEntrada(await confirmarLoginTotp(desafio.challengeId, codigo.trim()));
        return;
      }
      const resultado = await confirmarLoginDoisFatores(email, desafio.challengeId, codigo.trim(), confiar);
      if ('requiresTotpSetup' in resultado) {
        setDesafio(null);
        setCodigo('');
        setConfigTotp(resultado);
        return;
      }
      concluirEntrada(resultado);
    } catch (error) {
      const info = getApiErrorInfo(error, { title: 'Código não aceito', description: 'Confira o código e tente de novo.' });
      toast({ title: info.title, description: info.description, variant: 'destructive' });
      setCodigo('');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAtivarTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configTotp) return;
    setIsLoading(true);
    try {
      const r = await ativarTotpNoLogin(configTotp.setupToken, codigo.trim());
      setConfigTotp(null);
      setCodigo('');
      setRecuperacao({ codes: r.recoveryCodes, entrar: r.entrar });
    } catch (error) {
      const info = getApiErrorInfo(error, { title: 'Código não aceito', description: 'Confira o código no aplicativo e tente de novo.' });
      toast({ title: info.title, description: info.description, variant: 'destructive' });
      setCodigo('');
    } finally {
      setIsLoading(false);
    }
  };

  const copiarTexto = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: aviso });
    } catch {
      toast({ title: 'Não foi possível copiar', description: 'Selecione e copie à mão.', variant: 'destructive' });
    }
  };

  const reenviarCodigo = async () => {
    if (!desafio) return;
    setReenviando(true);
    try {
      const r = await authService.loginResend(desafio.challengeId);
      setDesafio({ ...desafio, challengeId: r.challengeId, previewCode: r.previewCode });
      setCodigo('');
      toast({ title: 'Código reenviado', description: `Confira o e-mail ${desafio.emailMasked}.` });
    } catch (error) {
      const info = getApiErrorInfo(error, { title: 'Não foi possível reenviar', description: 'Aguarde um minuto e tente de novo.' });
      toast({ title: info.title, description: info.description, variant: 'destructive' });
    } finally {
      setReenviando(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    try {
      const resultado = await login(email, password);
      if ('requires2fa' in resultado) {
        setDesafio(resultado);
        setCodigo('');
        setUsarRecuperacao(false);
        return;
      }
      concluirEntrada(resultado);
    } catch (error) {
      const info = getApiErrorInfo(error, { title: 'Erro ao entrar', description: 'Não foi possível entrar na sua conta.' });
      toast({
        title: info.title,
        description: info.description,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Left Side - Form */}
      <div className="flex-1 flex flex-col justify-center px-4 sm:px-6 lg:px-8 py-12">
        <div className="w-full max-w-md mx-auto">
          <Link to="/" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-8 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </Link>

          <div className="flex items-center gap-3 mb-8">
            <BrandLogo size="md" showText={false} />
            <div>
              <h1 className="text-2xl font-bold">Bem-vindo de volta</h1>
              <p className="text-muted-foreground">Entre na sua conta</p>
            </div>
          </div>

          {winbackStatus === 'ok' && (
            <div className="mb-6 rounded-2xl border-2 border-emerald-400/50 bg-emerald-50 p-4 text-center dark:bg-emerald-950/30">
              <p className="text-2xl font-extrabold text-emerald-600">🎁 30 dias grátis ativados!</p>
              <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                Entre na sua conta e aproveite o acesso premium completo. Depois, só <strong>R$ 9,90/mês</strong> — cancele quando quiser.
              </p>
            </div>
          )}

          {/* Google Sign-In */}
          <div className="mb-6 space-y-4">
            <GoogleSignInButton label="Entrar com Google" className={ultimoAcesso?.metodo === 'google' ? 'border-primary ring-1 ring-primary/50' : ''} />
            {ultimoAcesso?.metodo === 'google' && (
              <p className="text-center text-xs text-muted-foreground">Da última vez você entrou com o Google neste aparelho.</p>
            )}
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">ou entre com e-mail</span>
              <div className="h-px flex-1 bg-border" />
            </div>
          </div>

          {recuperacao ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-400/50 bg-emerald-50 p-4 dark:bg-emerald-950/30">
                <p className="flex items-center gap-2 font-semibold"><KeyRound className="h-5 w-5 text-emerald-600" /> Autenticador ativado</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Guarde estes códigos de recuperação num lugar seguro (fora do celular). Se perder o celular, cada um deles entra no lugar do código do aplicativo <strong>uma única vez</strong>. Eles não aparecem de novo.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/40 p-4 font-mono text-base">
                {recuperacao.codes.map((c) => <span key={c} className="text-center tracking-wider">{c}</span>)}
              </div>
              <Button type="button" variant="outline" className="w-full" onClick={() => void copiarTexto(recuperacao.codes.join('\n'), 'Códigos copiados')}>
                <Copy className="mr-2 h-4 w-4" /> Copiar os códigos
              </Button>
              <Button type="button" className="w-full" onClick={() => concluirEntrada(recuperacao.entrar())}>
                Já guardei, entrar
              </Button>
            </div>
          ) : configTotp ? (
            <form onSubmit={handleAtivarTotp} className="space-y-5">
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
                <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-5 w-5 text-primary" /> Ative o aplicativo autenticador</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Conta de administrador entra com senha e com o código de um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy ou 1Password). Abra o aplicativo, toque em adicionar e leia o QR code.
                </p>
              </div>
              <div className="flex flex-col items-center gap-3">
                {qrTotp
                  ? <img src={qrTotp} alt="QR code para o aplicativo autenticador" className="h-[220px] w-[220px] rounded-lg bg-white p-2" />
                  : <div className="h-[220px] w-[220px] animate-pulse rounded-lg bg-muted" />}
                <p className="text-center text-xs text-muted-foreground">Não consegue ler? Digite esta chave no aplicativo:</p>
                <button type="button" onClick={() => void copiarTexto(configTotp.secret, 'Chave copiada')} className="break-all rounded-lg border bg-muted/40 px-3 py-2 font-mono text-sm tracking-wider">
                  {configTotp.secret.replace(/(.{4})/g, '$1 ').trim()}
                </button>
              </div>
              <div className="space-y-2">
                <Label htmlFor="codigo-totp-novo">Código de 6 números que aparece no aplicativo</Label>
                <Input
                  id="codigo-totp-novo"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="h-12 text-center text-2xl tracking-[0.5em]"
                />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading || codigo.length !== 6}>
                {isLoading ? 'Conferindo…' : 'Ativar e continuar'}
              </Button>
              <button type="button" onClick={() => { setConfigTotp(null); setCodigo(''); }} className="text-sm text-muted-foreground hover:text-foreground">
                Voltar
              </button>
            </form>
          ) : desafio?.method === 'totp' ? (
            <form onSubmit={handleCodigo} className="space-y-5">
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
                <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-5 w-5 text-primary" /> Código do aplicativo autenticador</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {usarRecuperacao
                    ? 'Digite um dos códigos de recuperação que você guardou. Cada um vale uma vez.'
                    : 'Abra o aplicativo autenticador e digite o código de 6 números do NoSigilo.'}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="codigo-totp">{usarRecuperacao ? 'Código de recuperação' : 'Código'}</Label>
                <Input
                  id="codigo-totp"
                  inputMode={usarRecuperacao ? 'text' : 'numeric'}
                  autoComplete="one-time-code"
                  maxLength={usarRecuperacao ? 11 : 6}
                  placeholder={usarRecuperacao ? 'xxxxx-xxxxx' : '000000'}
                  value={codigo}
                  onChange={(e) => setCodigo(usarRecuperacao ? e.target.value.slice(0, 11) : e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="h-12 text-center text-2xl tracking-[0.3em]"
                  autoFocus
                />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading || (usarRecuperacao ? codigo.replace(/[^0-9a-f]/gi, '').length !== 10 : codigo.length !== 6)}>
                {isLoading ? 'Conferindo…' : 'Entrar'}
              </Button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={() => { setDesafio(null); setCodigo(''); }} className="text-muted-foreground hover:text-foreground">
                  Voltar
                </button>
                <button type="button" onClick={() => { setUsarRecuperacao(!usarRecuperacao); setCodigo(''); }} className="text-primary hover:underline">
                  {usarRecuperacao ? 'Usar o aplicativo' : 'Perdi o celular'}
                </button>
              </div>
            </form>
          ) : desafio ? (
            <form onSubmit={handleCodigo} className="space-y-5">
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
                <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-primary" /> Verificação em duas etapas</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Este aparelho ainda não é de confiança. Enviamos um código de 6 números para <strong>{desafio.emailMasked}</strong>. Ele vale por 10 minutos.
                </p>
                {desafio.previewCode && <p className="mt-2 text-xs text-muted-foreground">Código (ambiente de teste): {desafio.previewCode}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="codigo-2fa">Código</Label>
                <Input
                  id="codigo-2fa"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="h-12 text-center text-2xl tracking-[0.5em]"
                  autoFocus
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confiar} onChange={(e) => setConfiar(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                Confiar neste aparelho (não pedir o código de novo aqui)
              </label>
              <Button type="submit" className="w-full" disabled={isLoading || codigo.length !== 6}>
                {isLoading ? 'Conferindo…' : 'Entrar'}
              </Button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={() => { setDesafio(null); setCodigo(''); }} className="text-muted-foreground hover:text-foreground">
                  Voltar
                </button>
                <button type="button" onClick={() => void reenviarCodigo()} disabled={reenviando} className="text-primary hover:underline disabled:opacity-50">
                  {reenviando ? 'Reenviando…' : 'Reenviar código'}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Não recebeu? Confira a caixa de spam. Se perdeu o acesso a esse e-mail, fale com o suporte.
              </p>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEmail(v);
                    sessionStorage.setItem('nosigilo_login_email', v);
                  }}
                  className="pl-10"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  id="password"
                  name="password"
                  autoComplete="current-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <label className="flex min-h-8 cursor-pointer items-center gap-2 text-muted-foreground">
                <input type="checkbox" checked={lembrarEmail} onChange={(e) => setLembrarEmail(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                Lembrar meu e-mail
              </label>
              <Link
                to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}
                className="text-primary hover:underline"
              >
                Esqueceu a senha?
              </Link>
            </div>

            <Button 
              type="submit" 
              className="w-full bg-gradient-primary hover:opacity-90 shadow-glow py-6"
              disabled={isLoading}
            >
              {isLoading ? 'Entrando...' : 'Entrar'}
            </Button>

          </form>
          )}

          <p className="mt-8 text-center text-muted-foreground">
            Não tem uma conta?{' '}
            <Link to="/register" className="text-primary hover:underline font-medium">
              Criar conta
            </Link>
          </p>
        </div>
      </div>

      {/* Right Side - Visual */}
      <div className="hidden md:flex flex-1 bg-gradient-hero relative overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute top-1/3 left-1/4 w-96 h-96 bg-primary/30 rounded-full blur-3xl animate-float" />
          <div className="absolute bottom-1/4 right-1/3 w-72 h-72 bg-rose/20 rounded-full blur-3xl animate-float" style={{ animationDelay: '-3s' }} />
        </div>
        
        <div className="relative z-10 flex flex-col items-center justify-center p-12 text-center">
          <BrandLogo size="xl" className="mb-8 flex-col gap-5" textClassName="text-4xl" />
          <p className="text-xl text-muted-foreground max-w-md">
            Encontre conexões reais com pessoas que compartilham seus interesses.
          </p>
        </div>
      </div>
    </div>
  );
}
