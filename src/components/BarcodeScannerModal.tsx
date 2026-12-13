import { Camera, Loader2, ScanBarcode, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  createNativeBarcodeDetector,
  isNativeBarcodeDetectorSupported,
} from '../utils/barcodeUtils';
import { compressImageFile } from '../utils/productUtils';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeDetected: (barcode: string, fallbackImageDataUrl?: string) => void;
  barcodeOnly?: boolean;
  title?: string;
}

export default function BarcodeScannerModal({
  isOpen,
  onClose,
  onBarcodeDetected,
  barcodeOnly = false,
  title = 'Escanear código de barras',
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedOnceRef = useRef(false);
  const onBarcodeDetectedRef = useRef(onBarcodeDetected);
  const onCloseRef = useRef(onClose);
  const barcodeOnlyRef = useRef(barcodeOnly);

  onBarcodeDetectedRef.current = onBarcodeDetected;
  onCloseRef.current = onClose;
  barcodeOnlyRef.current = barcodeOnly;

  const nativeSupported = isNativeBarcodeDetectorSupported();

  const stopCamera = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      detectedOnceRef.current = false;
      setManualCode('');
      setCameraError('');
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKey);

    let cancelled = false;

    const startLiveScanner = async () => {
      if (!nativeSupported || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      const detector = createNativeBarcodeDetector();
      if (!detector) return;

      setStartingCamera(true);
      setCameraError('');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraActive(true);
        }

        const scanLoop = async () => {
          if (cancelled || detectedOnceRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2) {
            try {
              const barcodes = await detector.detect(video);
              const found = barcodes.find(
                (b) => typeof b.rawValue === 'string' && b.rawValue.trim().length >= 6
              );
              if (found?.rawValue) {
                detectedOnceRef.current = true;
                const clean = found.rawValue.replace(/\D/g, '') || found.rawValue.trim();
                let frameDataUrl: string | undefined;
                try {
                  if (video.videoWidth > 0 && video.videoHeight > 0) {
                    const maxDim = 960;
                    let w = video.videoWidth;
                    let h = video.videoHeight;
                    if (w > maxDim || h > maxDim) {
                      if (w >= h) {
                        h = Math.round((h * maxDim) / w);
                        w = maxDim;
                      } else {
                        w = Math.round((w * maxDim) / h);
                        h = maxDim;
                      }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                      ctx.drawImage(video, 0, 0, w, h);
                      frameDataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    }
                  }
                } catch {
                  // Ignore frame capture errors
                }
                stopCamera();
                onBarcodeDetectedRef.current(
                  clean,
                  barcodeOnlyRef.current ? undefined : frameDataUrl
                );
                return;
              }
            } catch {
              // Ignore transient frame detection errors
            }
          }
          rafRef.current = window.requestAnimationFrame(() => {
            void scanLoop();
          });
        };

        rafRef.current = window.requestAnimationFrame(() => {
          void scanLoop();
        });
      } catch {
        setCameraError(
          'No se pudo abrir la cámara en vivo. Puedes tomar una foto del código o escribir los números manualmente.'
        );
      } finally {
        if (!cancelled) setStartingCamera(false);
      }
    };

    void startLiveScanner();

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKey);
      stopCamera();
    };
  }, [isOpen, nativeSupported]);

  if (!isOpen) return null;

  const handlePhotoFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessingPhoto(true);
    setCameraError('');
    try {
      const compressed = await compressImageFile(file, 960, 0.85);
      const detector = createNativeBarcodeDetector();

      if (detector) {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
          img.src = compressed;
        });
        const detected = await detector.detect(img);
        const code = detected.find(
          (b) => typeof b.rawValue === 'string' && b.rawValue.trim().length >= 6
        )?.rawValue;
        if (code) {
          stopCamera();
          onBarcodeDetected(
            code.replace(/\D/g, '') || code.trim(),
            barcodeOnly ? undefined : compressed
          );
          setProcessingPhoto(false);
          return;
        }
      }

      if (barcodeOnly) {
        setCameraError(
          'No se pudieron leer los dígitos del código de barras. Enfoca más cerca o escríbelo abajo.'
        );
        return;
      }

      stopCamera();
      onBarcodeDetected('', compressed);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.replace(/\D/g, '').trim();
    if (clean.length < 6) {
      setCameraError('Ingresa al menos 6 dígitos del código de barras.');
      return;
    }
    stopCamera();
    onBarcodeDetected(clean);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2
              id="barcode-scanner-title"
              className="font-display text-base font-bold text-slate-900"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escáner"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {nativeSupported ? (
            <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {cameraActive && (
                <div
                  className="pointer-events-none absolute inset-6 border-2 border-emerald-400/80 rounded-2xl"
                  aria-hidden="true"
                />
              )}
              {startingCamera && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-white text-xs">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                  <span>Abriendo cámara...</span>
                </div>
              )}
              {!cameraActive && !startingCamera && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-slate-300 text-xs">
                  <ScanBarcode className="h-8 w-8 text-emerald-400" aria-hidden="true" />
                  <span>Usa una foto o escribe el código debajo</span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Tu navegador no permite lectura en vivo del código; puedes tomarle una foto o escribir los números del código de barras abajo.
            </div>
          )}

          {cameraError && (
            <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {cameraError}
            </p>
          )}

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoFallback}
            className="hidden"
          />

          <button
            type="button"
            disabled={processingPhoto}
            onClick={() => photoInputRef.current?.click()}
            className="w-full h-11 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {processingPhoto ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" aria-hidden="true" />
                <span>Leyendo foto...</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Tomar foto al código de barras</span>
              </>
            )}
          </button>

          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              placeholder="O escribe el código (ej. 7501055300075)"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              aria-label="Código de barras manual"
              className="flex-1 h-11 rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 h-11 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap shrink-0"
            >
              Buscar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
