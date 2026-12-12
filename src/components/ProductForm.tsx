import {
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  PlusCircle,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  NewProductInput,
  PRODUCT_CATEGORIES,
  ProductCategory,
} from '../types/product';
import { CATEGORY_STYLES } from '../utils/categoryStyles';
import { compressImageFile } from '../utils/productUtils';

interface ProductFormProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (product: NewProductInput) => Promise<boolean> | boolean;
  initialPhotoUrl?: string | null;
}

interface RecognizedProductPayload {
  nombre?: string;
  categoria?: ProductCategory;
  cantidad?: number;
  minimo?: number;
  vencimiento?: string;
  confianza?: string;
  error?: string;
}

export default function ProductForm({
  isOpen,
  onClose,
  onAdd,
  initialPhotoUrl = null,
}: ProductFormProps) {
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('Despensa');
  const [cantidad, setCantidad] = useState('1');
  const [minimo, setMinimo] = useState('1');
  const [vencimiento, setVencimiento] = useState('');
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [saving, setSaving] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const lastAutoScannedRef = useRef<string | null>(null);

  const runRecognition = useCallback(async (dataUrl: string) => {
    setRecognizing(true);
    setPhotoError('');
    setScanNotice('');

    try {
      const res = await fetch('/api/recognize-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });

      const data = (await res.json()) as RecognizedProductPayload;
      if (!res.ok) {
        throw new Error(
          data.error || 'No se pudo identificar el producto en la foto.'
        );
      }

      if (data.nombre) setNombre(data.nombre);
      if (data.categoria && PRODUCT_CATEGORIES.includes(data.categoria)) {
        setCategoria(data.categoria);
      }
      if (typeof data.cantidad === 'number' && data.cantidad >= 1) {
        setCantidad(String(data.cantidad));
      }
      if (typeof data.minimo === 'number' && data.minimo >= 1) {
        setMinimo(String(data.minimo));
      }
      if (data.vencimiento) {
        setVencimiento(data.vencimiento);
      }

      setScanNotice(
        `Producto detectado: ${data.nombre || 'Listo'}. Verifica los datos antes de guardar.`
      );
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'No se pudo reconocer el producto. Puedes escribirlo manualmente.'
      );
    } finally {
      setRecognizing(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      lastAutoScannedRef.current = null;
      return;
    }

    if (initialPhotoUrl && lastAutoScannedRef.current !== initialPhotoUrl) {
      lastAutoScannedRef.current = initialPhotoUrl;
      setFotoUrl(initialPhotoUrl);
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setVencimiento('');
      setPhotoError('');
      setScanNotice('');
      void runRecognition(initialPhotoUrl);
    }
  }, [isOpen, initialPhotoUrl, runRecognition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError('');
    setScanNotice('');
    setProcessingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 720, 0.82);
      setFotoUrl(compressed);
      setProcessingPhoto(false);
      if (!nombre.trim()) {
        await runRecognition(compressed);
      }
    } catch (err) {
      setProcessingPhoto(false);
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || saving || processingPhoto || recognizing) return;

    setSaving(true);
    const ok = await onAdd({
      nombre: nombre.trim(),
      categoria,
      cantidad: Math.max(0, Number(cantidad) || 0),
      minimo: Math.max(0, Number(minimo) || 0),
      vencimiento: vencimiento || null,
      foto_url: fotoUrl,
    });
    setSaving(false);

    if (ok !== false) {
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setVencimiento('');
      setFotoUrl(null);
      setPhotoError('');
      setScanNotice('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-product-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between px-6 py-3.5 sm:py-4 border-b border-slate-100">
          <h2
            id="add-product-sheet-title"
            className="font-display text-lg font-bold text-slate-900"
          >
            Agregar producto
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Foto y reconocimiento automático
              </span>
              {recognizing && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Identificando producto...</span>
                </span>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="flex items-center gap-3.5">
              {fotoUrl ? (
                <div className="relative h-20 w-20 shrink-0 rounded-2xl overflow-hidden border border-slate-200 bg-white">
                  <img
                    src={fotoUrl}
                    alt="Vista previa del producto"
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-slate-400">
                  <Camera className="h-6 w-6" aria-hidden="true" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={processingPhoto || recognizing}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 transition-all"
                >
                  <Camera className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>{processingPhoto ? 'Cargando...' : 'Tomar foto'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={processingPhoto || recognizing}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 transition-all"
                >
                  <ImagePlus className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span>Galería</span>
                </button>

                {fotoUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => void runRecognition(fotoUrl)}
                      disabled={recognizing || processingPhoto}
                      className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 active:scale-95 disabled:opacity-50 transition-all"
                    >
                      <ScanLine className="h-4 w-4" aria-hidden="true" />
                      <span>{recognizing ? 'Escaneando...' : 'Detectar datos'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFotoUrl(null);
                        setScanNotice('');
                        setPhotoError('');
                      }}
                      aria-label="Quitar foto"
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {scanNotice && (
              <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{scanNotice}</span>
              </p>
            )}

            {photoError && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {photoError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="sheet-product-nombre"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              Nombre del producto
            </label>
            <input
              id="sheet-product-nombre"
              type="text"
              placeholder="Ej: Fideos Espagueti 400g"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              className="w-full h-12 rounded-xl border border-slate-300 bg-white px-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 mb-2">
              Categoría
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRODUCT_CATEGORIES.map((cat) => {
                const style = CATEGORY_STYLES[cat];
                const Icon = style.icon;
                const active = categoria === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoria(cat)}
                    className={`flex items-center gap-2 px-3 min-h-[44px] rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? style.activeBtn
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sheet-product-cantidad"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Cantidad actual
              </label>
              <input
                id="sheet-product-cantidad"
                type="number"
                min="0"
                inputMode="numeric"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="w-full h-12 rounded-xl border border-slate-300 bg-white px-4 font-mono text-base sm:text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="sheet-product-minimo"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Stock mínimo
              </label>
              <input
                id="sheet-product-minimo"
                type="number"
                min="0"
                inputMode="numeric"
                value={minimo}
                onChange={(e) => setMinimo(e.target.value)}
                className="w-full h-12 rounded-xl border border-slate-300 bg-white px-4 font-mono text-base sm:text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sheet-product-vencimiento"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              Fecha de vencimiento (opcional)
            </label>
            <input
              id="sheet-product-vencimiento"
              type="date"
              value={vencimiento}
              onChange={(e) => setVencimiento(e.target.value)}
              className="w-full h-12 rounded-xl border border-slate-300 bg-white px-4 font-mono text-base sm:text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>

          <div className="pt-2 pb-safe">
            <button
              type="submit"
              disabled={saving || processingPhoto || recognizing}
              className="w-full h-12 rounded-xl bg-emerald-700 text-sm font-semibold text-white flex items-center justify-center gap-2 shadow-sm hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60 transition-all"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>
                {saving
                  ? 'Guardando...'
                  : recognizing
                  ? 'Analizando foto...'
                  : 'Guardar en inventario'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
