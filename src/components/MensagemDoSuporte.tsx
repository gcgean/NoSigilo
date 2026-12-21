import { separarLinks, videosNoTexto } from '@/utils/linksDoSuporte';

/** Texto do chat de suporte: endereço nosso vira link e o vídeo de instalar toca ali mesmo. */
export default function MensagemDoSuporte({ texto }: { texto: string }) {
  const videos = videosNoTexto(texto);
  return (
    <>
      <p className="whitespace-pre-wrap break-words">
        {separarLinks(texto).map((parte, i) => parte.href
          ? <a key={i} href={parte.href} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">{videos.some((v) => parte.href?.endsWith(v.src)) ? 'Abrir em tela cheia' : parte.texto}</a>
          : <span key={i}>{parte.texto}</span>)}
      </p>
      {videos.map((v) => (
        <video key={v.src} src={v.src} poster={v.capa} controls playsInline preload="none"
          className="mt-2 aspect-[9/16] max-h-80 rounded-lg bg-black" />
      ))}
    </>
  );
}
