import {
  Camera,
  Check,
  CheckCircle2,
  History,
  ImagePlus,
  Loader2,
  PlusCircle,
  ScanBarcode,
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
import { lookupLocalBarcode, saveLocalBarcode } from '../utils/barcodeUtils';
import { CATEGORY_STYLES } from '../utils/categoryStyles';
import { FrequentProductItem } from '../utils/frequentProducts';
import { compressImageFile } from '../utils/productUtils';
import BarcodeScannerModal from './BarcodeScannerModal';

interface ProductFormProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (product: NewProductInput) => Promise<boolean> | boolean;
  initialPhotoUrl?: string | null;
  initialBarcode?: string | null;
  frequentProducts?: FrequentProductItem[];
  onRemoveFrequent?: (nombre: string) => void;
}

interface RecognizedProductPayload {
  nombre?: string;
  categoria?: ProductCategory;
  cantidad?: number;
  minimo?: number;
  codigoBarras?: string;
  confianza?: string;
  error?: string;
}

interface BarcodeLookupPayload {
  found?: boolean;
  barcode?: string;
  nombre?: string;
  categoria?: ProductCategory;
}

export default function ProductForm({
  isOpen,
  onClose,
  onAdd,
  initialPhotoUrl = null,
  initialBarcode = null,
  frequentProducts = [],
  onRemoveFrequent,
}: ProductFormProps) {
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('Despensa');
  const [cantidad, setCantidad] = useState('1');
  const [minimo, setMinimo] = useState('1');
  const [codigoBarras, setCodigoBarras] = useState('');
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const lastAutoScannedRef = useRef<string | null>(null);
  const lastAutoBarcodeRef = useRef<string | null>(null);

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
      if (data.codigoBarras) {
        setCodigoBarras(data.codigoBarras);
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

  const runBarcodeLookup = useCallback(
    async (rawCode: string, fallbackImageDataUrl?: string) => {
      const clean = rawCode.replace(/\D/g, '').trim();
      setIsBarcodeScannerOpen(false);
      setPhotoError('');
      setScanNotice('');

      if (!clean && fallbackImageDataUrl) {
        setFotoUrl(fallbackImageDataUrl);
        await runRecognition(fallbackImageDataUrl);
        return;
      }

      if (!clean) return;

      setCodigoBarras(clean);
      const localMatch = lookupLocalBarcode(clean);
      if (localMatch) {
        setNombre(localMatch.nombre);
        setCategoria(localMatch.categoria);
        setMinimo(String(localMatch.minimo));
        setScanNotice(
          `Código ${clean} reconocido de tu historial: ${localMatch.nombre}.`
        );
        return;
      }

      setRecognizing(true);
      try {
        const res = await fetch('/api/lookup-barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode: clean }),
        });

        if (res.ok) {
          const data = (await res.json()) as BarcodeLookupPayload;
          if (data.found && data.nombre) {
            setNombre(data.nombre);
            if (data.categoria && PRODUCT_CATEGORIES.includes(data.categoria)) {
              setCategoria(data.categoria);
            }
            setScanNotice(`Código ${clean} encontrado: ${data.nombre}.`);
            setRecognizing(false);
            return;
          }
        }

        if (fallbackImageDataUrl) {
          setFotoUrl(fallbackImageDataUrl);
          setRecognizing(false);
          await runRecognition(fallbackImageDataUrl);
          return;
        }

        setScanNotice(
          `Código ${clean} leído. Escribe el nombre una vez para recordarlo automáticamente.`
        );
      } catch {
        setPhotoError(
          `No se pudo consultar el código ${clean}. Escribe el nombre para guardarlo en tu historial.`
        );
      } finally {
        setRecognizing(false);
      }
    },
    [runRecognition]
  );

  useEffect(() => {
    if (!isOpen) {
      lastAutoScannedRef.current = null;
      lastAutoBarcodeRef.current = null;
      setIsBarcodeScannerOpen(false);
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setCodigoBarras('');
      setFotoUrl(null);
      setPhotoError('');
      setScanNotice('');
      return;
    }

    if (initialBarcode && lastAutoBarcodeRef.current !== initialBarcode) {
      lastAutoBarcodeRef.current = initialBarcode;
      lastAutoScannedRef.current = initialPhotoUrl ?? null;
      setFotoUrl(initialPhotoUrl ?? null);
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      void runBarcodeLookup(initialBarcode, initialPhotoUrl ?? undefined);
    } else if (initialPhotoUrl && lastAutoScannedRef.current !== initialPhotoUrl) {
      lastAutoScannedRef.current = initialPhotoUrl;
      setFotoUrl(initialPhotoUrl);
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setCodigoBarras('');
      setPhotoError('');
      setScanNotice('');
      void runRecognition(initialPhotoUrl);
    }
  }, [isOpen, initialPhotoUrl, initialBarcode, runRecognition, runBarcodeLookup]);

  useEffect(() => {
    if (!isOpen || isBarcodeScannerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isBarcodeScannerOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError('');
    setScanNotice('');
    setProcessingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 1024, 0.85);
      setFotoUrl(compressed);
      setProcessingPhoto(false);
      await runRecognition(compressed);
    } catch (err) {
      setProcessingPhoto(false);
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    }
  };

  const applyFrequent = (item: FrequentProductItem) => {
    setNombre(item.nombre);
    setCategoria(item.categoria);
    setMinimo(String(Math.max(0, item.minimo)));
    setScanNotice(`Completado desde frecuentes: ${item.nombre}.`);
    setPhotoError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || saving || processingPhoto || recognizing) return;

    const cleanName = nombre.trim();
    const numericQty = Math.max(0, Number(cantidad) || 0);
    const numericMin = Math.max(0, Number(minimo) || 0);

    setSaving(true);
    const ok = await onAdd({
      nombre: cleanName,
      categoria,
      cantidad: numericQty,
      minimo: numericMin,
      vencimiento: null,
      foto_url: fotoUrl,
      codigo_barras: codigoBarras.trim() || null,
    });
    setSaving(false);

    if (ok !== false) {
      if (codigoBarras.trim()) {
        saveLocalBarcode(codigoBarras, {
          nombre: cleanName,
          categoria,
          minimo: numericMin,
        });
      }
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setCodigoBarras('');
      setFotoUrl(null);
      setPhotoError('');
      setScanNotice('');
      onClose();
    }
  };

  return (
    <>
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
            {frequentProducts.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <History className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Consumo frecuente</span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {frequentProducts.slice(0, 10).map((item) => {
                    const selected =
                      nombre.trim().toLowerCase() === item.nombre.trim().toLowerCase();
                    return (
                      <div
                        key={item.nombre}
                        className={`inline-flex items-center rounded-xl border transition-colors shrink-0 ${
                          selected
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => applyFrequent(item)}
                          className="inline-flex items-center gap-1.5 pl-3 pr-2 min-h-[38px] text-xs font-medium whitespace-nowrap"
                        >
                          {selected && (
                            <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          )}
                          <span>{item.nombre}</span>
                        </button>
                        {onRemoveFrequent && (
                          <button
                            type="button"
                            onClick={() => onRemoveFrequent(item.nombre)}
                            aria-label={`Quitar ${item.nombre} de frecuentes`}
                            className="pr-2 pl-0.5 min-h-[38px] text-slate-400 hover:text-red-700"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Foto o código de barras
                </span>
                {recognizing && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Identificando...</span>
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
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 transition-all"
                  >
                    <Camera className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>{processingPhoto ? 'Cargando...' : 'Foto'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsBarcodeScannerOpen(true)}
                    disabled={processingPhoto || recognizing}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 transition-all"
                  >
                    <ScanBarcode className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>Código</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={processingPhoto || recognizing}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-50 transition-all"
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
                        className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 active:scale-95 disabled:opacity-50 transition-all"
                      >
                        <ScanLine className="h-4 w-4" aria-hidden="true" />
                        <span>{recognizing ? 'Escaneando...' : 'Detectar'}</span>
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

              {codigoBarras && (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                  <span className="font-mono tabular-nums">
                    Código: {codigoBarras}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCodigoBarras('')}
                    className="text-xs font-medium text-slate-500 hover:text-red-700"
                  >
                    Quitar código
                  </button>
                </div>
              )}

              {recognizing && (
                <p className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  <span>Analizando la imagen con IA para completar los datos...</span>
                </p>
              )}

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
                    ? 'Identificando...'
                    : 'Guardar en inventario'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        onBarcodeDetected={(code, fallbackImage) =>
          void runBarcodeLookup(code, fallbackImage)
        }
      />
    </>
  );
}
