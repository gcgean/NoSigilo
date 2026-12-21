import { Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const NotFound = () => {
  const location = useLocation();
  useDocumentTitle('Página não encontrada');

  useEffect(() => {
    console.error('404: rota inexistente:', location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-6">
      <div className="max-w-sm text-center">
        <h1 className="mb-2 text-2xl font-bold">Página não encontrada</h1>
        <p className="mb-6 text-muted-foreground">O endereço mudou ou não existe mais.</p>
        <Link
          to="/"
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Voltar para o início
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
