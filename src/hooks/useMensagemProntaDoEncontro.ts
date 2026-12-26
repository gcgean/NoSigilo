import { useEffect, useRef, useState } from 'react';
import { mensagemDoEncontro, type EncontroDaMensagem } from '@/utils/planos';

type Mensagem = { conversationId: string; senderId: string; encontro?: EncontroDaMensagem | null };

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`; };

/**
 * Os dois toparam nos Encontros e ninguém escreveu ainda: a primeira mensagem já aparece
 * escrita no campo. Quem envia é sempre a pessoa. Uma vez por conversa; quem apagar o
 * texto não recebe de novo, e se o outro escrever antes o texto intocado sai do campo.
 * Devolve true enquanto o texto pronto está no campo.
 */
export function useMensagemProntaDoEncontro({ conversa, mensagens, carregando, podeConversar, texto, setTexto, souCasal, outroEhCasal }: {
  conversa: string | null; mensagens: Mensagem[]; carregando: boolean; podeConversar: boolean;
  texto: string; setTexto: (t: string) => void; souCasal: boolean; outroEhCasal: boolean;
}) {
  const jaSugeridas = useRef(new Set<string>());
  const [pronta, setPronta] = useState<{ conversa: string; texto: string } | null>(null);
  const ultima = mensagens[mensagens.length - 1];
  const encontro = !carregando && ultima && ultima.conversationId === conversa && ultima.encontro?.tipo === 'combinou' ? ultima.encontro : null;

  useEffect(() => {
    if (!conversa) return;
    if (encontro) {
      if (!podeConversar || texto || jaSugeridas.current.has(conversa)) return;
      const sugerida = mensagemDoEncontro(encontro, { hoje: hojeLocal(), souCasal, outroEhCasal });
      if (!sugerida) return;
      jaSugeridas.current.add(conversa);
      setPronta({ conversa, texto: sugerida });
      setTexto(sugerida);
    } else if (pronta?.conversa === conversa && !carregando && ultima?.conversationId === conversa) {
      if (texto === pronta.texto) setTexto('');
      setPronta(null);
    }
  }, [conversa, encontro, ultima, carregando, podeConversar, texto, setTexto, souCasal, outroEhCasal, pronta]);

  return !!encontro && pronta?.conversa === conversa && texto === pronta.texto;
}
