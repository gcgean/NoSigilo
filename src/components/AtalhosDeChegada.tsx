import { Link } from 'react-router-dom';
import { Flame, MapPin, MessageCircle } from 'lucide-react';

const ATALHOS = [
  { para: '/search', Icone: MapPin, rotulo: 'Gente perto' },
  { para: '/chat', Icone: MessageCircle, rotulo: 'Mensagens' },
  { para: '/casa', Icone: Flame, rotulo: "A Casa" },
];

/** Por onde começar, para quem acabou de chegar (31/12/2026: mulheres novas acharam o site confuso). */
export default function AtalhosDeChegada() {
  return (
    <nav aria-label="Por onde começar" className="mb-4 grid grid-cols-3 gap-2">
      {ATALHOS.map(({ para, Icone, rotulo }) => (
        <Link
          key={para}
          to={para}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card text-sm font-semibold transition active:scale-[0.98] hover:border-primary/40"
        >
          <Icone className="h-6 w-6 text-primary" />
          {rotulo}
        </Link>
      ))}
    </nav>
  );
}
