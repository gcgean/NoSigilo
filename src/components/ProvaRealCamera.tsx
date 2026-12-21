import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { comoLiberarPermissao } from '@/utils/modoDeUso';

/**
 * "Pedir foto agora" (30/11/2026): a foto de prova é tirada AQUI, na câmera ao
 * vivo, sem opção de escolher da galeria — ninguém manda foto baixada da internet.
 * Camada fixa sem Radix Dialog: no celular o chat fica numa camada fixa z-60 e o
 * scroll-lock do Radix trava os toques (mesmo motivo das outras janelas do chat).
 */
export default function ProvaRealCamera({
  aberto,
  nomeDeQuemPediu,
  onFechar,
  onEnviar,
}: {
  aberto: boolean;
  nomeDeQuemPediu: string;
  onFechar: () => void;
  onEnviar: (foto: File) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [frente, setFrente] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [foto, setFoto] = useState<{ file: File; url: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [aoVivo, setAoVivo] = useState<MediaStream | null>(null);

  const pararCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setAoVivo(null);
  }, []);

  useEffect(() => {
    if (!aberto || foto) return;
    let cancelado = false;
    setErro(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErro('Este navegador não abre a câmera. Tente pelo Chrome ou Safari atualizado.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: frente ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((stream) => {
        if (cancelado) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        setAoVivo(stream);
      })
      .catch((e: any) => {
        if (cancelado) return;
        setErro(e?.name === 'NotAllowedError'
          ? `A câmera está bloqueada para o NoSigilo. ${comoLiberarPermissao('Câmera')}`
          : 'Não conseguimos abrir a câmera deste aparelho. Feche outros apps que usam a câmera e tente de novo.');
      });
    return () => { cancelado = true; pararCamera(); };
  }, [aberto, frente, foto, tentativa, pararCamera]);

  // Liga a câmera no <video> só quando os dois existem (o vídeo some enquanto há erro ou prévia).
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !aoVivo) return;
    v.srcObject = aoVivo;
    void v.play().catch(() => {});
  }, [aoVivo, erro, foto]);

  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  useEffect(() => {
    if (!aberto) { pararCamera(); setFoto(null); setEnviando(false); setErro(null); }
  }, [aberto, pararCamera]);

  const tirar = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // A prévia é espelhada (como selfie); a foto sai sem espelho, como a câmera do celular salva.
    ctx.drawImage(v, 0, 0);
    c.toBlob((blob) => {
      if (!blob) return;
      pararCamera();
      const file = new File([blob], `foto-agora-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setFoto({ file, url: URL.createObjectURL(blob) });
    }, 'image/jpeg', 0.88);
  };

  const enviar = async () => {
    if (!foto) return;
    setEnviando(true);
    try {
      await onEnviar(foto.file);
    } finally {
      setEnviando(false);
    }
  };

  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Tirar foto agora">
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0">
          <p className="text-sm font-semibold">📸 Foto agora para {nomeDeQuemPediu}</p>
          <p className="text-xs text-white/70">Tirada pela câmera, chega como visualização única.</p>
        </div>
        <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full text-white hover:bg-white/10" onClick={onFechar} aria-label="Fechar câmera">
          <X className="h-6 w-6" />
        </Button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {erro ? (
          <div className="max-w-sm px-6 text-center">
            <p className="text-sm leading-relaxed text-white/90">{erro}</p>
            <Button className="mt-5 h-12 rounded-full bg-gradient-primary px-6 text-white" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </Button>
          </div>
        ) : foto ? (
          <img src={foto.url} alt="Sua foto" className="max-h-full max-w-full object-contain" />
        ) : (
          <video ref={videoRef} playsInline muted autoPlay className={`max-h-full max-w-full object-contain ${frente ? '-scale-x-100' : ''}`} />
        )}
      </div>

      <div className="flex items-center justify-center gap-6 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        {foto ? (
          <>
            <Button variant="outline" className="h-12 rounded-full border-white/40 bg-transparent px-5 text-white hover:bg-white/10" onClick={() => setFoto(null)} disabled={enviando}>
              <RefreshCw className="mr-2 h-4 w-4" /> Tirar outra
            </Button>
            <Button className="h-12 rounded-full bg-gradient-primary px-6 text-white" onClick={() => void enviar()} disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar foto'}
            </Button>
          </>
        ) : !erro && (
          <>
            <span className="w-12" />
            <button type="button" onClick={tirar} aria-label="Tirar foto"
              className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white bg-white/20 transition active:scale-95">
              <Camera className="h-7 w-7" />
            </button>
            <Button variant="ghost" size="icon" className="h-12 w-12 rounded-full text-white hover:bg-white/10" onClick={() => setFrente((f) => !f)} aria-label="Trocar câmera">
              <SwitchCamera className="h-6 w-6" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
