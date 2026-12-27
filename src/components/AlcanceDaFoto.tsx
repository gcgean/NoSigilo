import { useEffect, useState } from 'react';
import { profileService, type AlcanceDaFoto as Alcance } from '@/services/api';

const n = (v: number) => v.toLocaleString('pt-BR');
const conta = (v: number, um: string, mais: string) => (v > 0 ? [`${n(v)} ${v === 1 ? um : mais}`] : []);
const PROCURADO: Record<string, string> = { Homem: 'homens', Mulher: 'mulheres' };

/** "27 casais e 6 mulheres" (ou homens, ou perfis, se for só o que tem). */
export function quemVeria(a: Alcance) {
  const principais = [...conta(a.casais, 'casal', 'casais'), ...conta(a.mulheres, 'mulher', 'mulheres')];
  const partes = principais.length ? principais : [...conta(a.homens, 'homem', 'homens'), ...(a.homens ? [] : conta(a.outros, 'perfil', 'perfis'))];
  return partes.join(' e ');
}

/** Motivo real para pôr a foto: quem, na região, curte o tipo de perfil da pessoa. Sem gente suficiente, só o texto comum. */
export default function AlcanceDaFoto({ genero }: { genero?: string | null }) {
  const [alcance, setAlcance] = useState<Alcance | null>(null);
  useEffect(() => {
    let vivo = true;
    profileService.alcanceDaFoto().then((a) => { if (vivo) setAlcance(a); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const quem = alcance ? quemVeria(alcance) : '';
  const tipo = String(genero || '').startsWith('Casal') ? 'casais' : PROCURADO[String(genero || '')] ?? 'perfis como o seu';
  return (
    <div className="space-y-1.5 text-center">
      {quem && alcance && (
        <p className="text-lg font-semibold leading-snug">
          <span className="text-primary">{quem}</span> {alcance.onde} curtem {tipo}
        </p>
      )}
      <p className="text-sm text-muted-foreground">Sem foto, você não aparece na Busca nem no Match.</p>
      <p className="text-sm font-medium">Não precisa mostrar o rosto.</p>
    </div>
  );
}
