import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, ShieldCheck, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { authService } from '@/services/api';
import { getApiErrorInfo } from '@/utils/apiError';
import BrandLogo from '@/components/BrandLogo';

function useQueryEmail() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const email = params.get('email');
  return email && email.trim().length > 0 ? email.trim() : '';
}

export default function ForgotPassword() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const queryEmail = useQueryEmail();

  useEffect(() => {
    const storedEmail = sessionStorage.getItem('nosigilo_login_email') || '';
    const initial = queryEmail || storedEmail;
    if (initial) setEmail(initial);
  }, [queryEmail]);

  const submitRequestCode = async () => {
    setIsLoading(true);
    try {
      sessionStorage.setItem('nosigilo_login_email', email);
      const response = await authService.requestPasswordResetCode(email);
      setStep('confirm');
      toast({
        title: 'Código enviado',
        description: response?.previewCode
          ? `Código de desenvolvimento: ${response.previewCode}`
          : 'Enviamos um código para o seu e-mail. Digite-o abaixo para trocar a senha.',
      });
    } catch (error) {
      const info = getApiErrorInfo(error, {
        title: 'Não foi possível enviar o código',
        description: 'Tente novamente em instantes.',
      });
      toast({
        title: info.title,
        description: info.description,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitRequestCode();
  };

  const handleResendCode = async () => {
    await submitRequestCode();
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({
        title: 'As senhas não conferem',
        description: 'Digite a mesma senha nos dois campos.',
        variant: 'destructive',
      });
      return;
    }
    setIsLoading(true);
    try {
      await authService.confirmPasswordReset({ email, code, newPassword });
      toast({
        title: 'Senha atualizada',
        description: 'Agora você já pode entrar com a nova senha.',
      });
      navigate(`/login?email=${encodeURIComponent(email)}`);
    } catch (error) {
      const info = getApiErrorInfo(error, {
        title: 'Não foi possível trocar a senha',
        description: 'Confira o código e tente novamente.',
      });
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
      <div className="flex-1 flex flex-col justify-center px-4 sm:px-6 lg:px-8 py-12">
        <div className="w-full max-w-md mx-auto">
          <Link to="/login" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-8 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </Link>

          <div className="flex items-center gap-3 mb-8">
            <BrandLogo size="md" showText={false} />
            <div>
              <h1 className="text-2xl font-bold">Recuperar senha</h1>
              <p className="text-muted-foreground">
                {step === 'request' ? 'Receba um código por e-mail para trocar sua senha' : 'Digite o código e escolha sua nova senha'}
              </p>
            </div>
          </div>

          {step === 'request' ? (
            <form onSubmit={handleRequestCode} className="space-y-6">
              <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4 text-sm text-muted-foreground">
                O sistema envia um código de 6 dígitos para o seu e-mail. Depois você digita esse código aqui e define a nova senha.
              </div>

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

              <Button type="submit" className="w-full bg-gradient-primary hover:opacity-90 shadow-glow py-6" disabled={isLoading}>
                {isLoading ? 'Enviando código...' : 'Enviar código'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleConfirmReset} className="space-y-6">
              {/* Diz ao cofre de senhas do aparelho de qual conta é a senha nova. */}
              <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
              <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4 text-sm text-muted-foreground space-y-2">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  Código enviado para {email}
                </div>
                <p>Digite o código recebido e escolha a nova senha da conta.</p>
                <button type="button" className="text-primary hover:underline" onClick={() => setStep('request')}>
                  Alterar e-mail
                </button>
              </div>

              <div className="space-y-2">
                <Label htmlFor="code">Código</Label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="code"
                    type="text"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="pl-10 tracking-[0.35em]"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="newPassword">Nova senha</Label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="newPassword"
                    name="new-password"
                    autoComplete="new-password"
                    type="password"
                    placeholder="Nova senha"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar nova senha</Label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="confirmPassword"
                    autoComplete="new-password"
                    type="password"
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button type="button" variant="outline" className="py-6" onClick={handleResendCode} disabled={isLoading}>
                  Reenviar código
                </Button>
                <Button type="submit" className="bg-gradient-primary hover:opacity-90 shadow-glow py-6" disabled={isLoading}>
                  {isLoading ? 'Salvando...' : 'Trocar senha'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
