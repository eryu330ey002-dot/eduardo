import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  History,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  PlusCircle,
  ScanBarcode,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NewProductInput,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
} from '../types/product';
import {
  createNativeBarcodeDetector,
  lookupLocalBarcode,
  saveLocalBarcode,
} from '../utils/barcodeUtils';
import { CATEGORY_STYLES } from '../utils/categoryStyles';
import { FrequentProductItem } from '../utils/frequentProducts';
import { compressImageFile } from '../utils/productUtils';
import BarcodeScannerModal from './BarcodeScannerModal';
import ProductThumbnail from './ProductThumbnail';

interface ProductFormProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (product: NewProductInput) => Promise<boolean> | boolean;
  onAddExistingStock?: (
    id: number,
    amountToAdd: number,
    fotoUrl?: string | null,
    codigoBarras?: string | null
  ) => Promise<boolean> | boolean;
  existingProducts?: Product[];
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

function normalizeProductName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)\s+(g|gr|kg|ml|l|lt|oz|pzas?)\b/gi, '$1$2')
    .replace(/\s+/g, ' ');
}

export default function ProductForm({
  isOpen,
  onClose,
  onAdd,
  onAddExistingStock,
  existingProducts = [],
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
  const [addExistingQty, setAddExistingQty] = useState('1');
  const [forceCreateNew, setForceCreateNew] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const lastAutoScannedRef = useRef<string | null>(null);
  const lastAutoBarcodeRef = useRef<string | null>(null);

  const matchedExistingProduct = useMemo(() => {
    if (existingProducts.length === 0) return null;

    const cleanName = normalizeProductName(nombre);
    if (cleanName.length > 0) {
      const byName = existingProducts.find(
        (item) => normalizeProductName(item.nombre) === cleanName
      );
      if (byName) return byName;
    }

    const cleanBarcode = codigoBarras.replace(/\D/g, '').trim();
    if (cleanBarcode.length >= 6) {
      const byCode = existingProducts.find(
        (item) =>
          typeof item.codigo_barras === 'string' &&
          item.codigo_barras.replace(/\D/g, '').trim() === cleanBarcode
      );
      if (byCode) return byCode;

      const localEntry = lookupLocalBarcode(cleanBarcode);
      if (localEntry) {
        const mappedName = normalizeProductName(localEntry.nombre);
        const byMappedName = existingProducts.find(
          (item) => normalizeProductName(item.nombre) === mappedName
        );
        if (byMappedName) return byMappedName;
      }
    }

    return null;
  }, [existingProducts, nombre, codigoBarras]);

  const isAddingToExisting = Boolean(
    matchedExistingProduct && !forceCreateNew && onAddExistingStock
  );

  const numericAddQty = Math.max(1, Math.round(Number(addExistingQty) || 0) || 1);

  const tryMatchBarcodeLocallyOrOnline = useCallback(
    async (
      clean: string
    ): Promise<{
      nombre: string;
      categoria: ProductCategory;
      minimo: number;
      fotoUrl?: string | null;
      source: 'inventory' | 'local' | 'openfoodfacts';
    } | null> => {
      const existingByCode = existingProducts.find(
        (item) =>
          typeof item.codigo_barras === 'string' &&
          item.codigo_barras.replace(/\D/g, '').trim() === clean
      );
      if (existingByCode) {
        return {
          nombre: existingByCode.nombre,
          categoria: existingByCode.categoria,
          minimo: existingByCode.minimo,
          fotoUrl: existingByCode.foto_url ?? null,
          source: 'inventory',
        };
      }

      const localMatch = lookupLocalBarcode(clean);
      if (localMatch) {
        const matchedProd = existingProducts.find(
          (item) =>
            normalizeProductName(item.nombre) ===
            normalizeProductName(localMatch.nombre)
        );
        return {
          nombre: matchedProd ? matchedProd.nombre : localMatch.nombre,
          categoria: matchedProd ? matchedProd.categoria : localMatch.categoria,
          minimo: matchedProd ? matchedProd.minimo : localMatch.minimo,
          fotoUrl: matchedProd?.foto_url ?? null,
          source: 'local',
        };
      }

      try {
        const res = await fetch('/api/lookup-barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode: clean }),
        });
        const raw = await res.text();
        if (res.ok && raw) {
          const online = JSON.parse(raw) as {
            found?: boolean;
            nombre?: string;
            categoria?: ProductCategory;
          };
          if (online.found && online.nombre) {
            const matchedProd = existingProducts.find(
              (item) =>
                normalizeProductName(item.nombre) ===
                normalizeProductName(online.nombre!)
            );
            const validCat =
              online.categoria && PRODUCT_CATEGORIES.includes(online.categoria)
                ? online.categoria
                : 'Despensa';
            return {
              nombre: matchedProd ? matchedProd.nombre : online.nombre,
              categoria: matchedProd ? matchedProd.categoria : validCat,
              minimo: matchedProd ? matchedProd.minimo : 1,
              fotoUrl: matchedProd?.foto_url ?? null,
              source: 'openfoodfacts',
            };
          }
        }
      } catch {
        // Ignore online barcode lookup failures
      }

      return null;
    },
    [existingProducts]
  );

  const detectBarcodeFromDataUrl = useCallback(
    async (dataUrl: string): Promise<string | null> => {
      const detector = createNativeBarcodeDetector();
      if (!detector) return null;
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
          img.src = dataUrl;
        });
        const detected = await detector.detect(img);
        const raw = detected.find(
          (b) => typeof b.rawValue === 'string' && b.rawValue.trim().length >= 6
        )?.rawValue;
        const clean = raw ? raw.replace(/\D/g, '').trim() : '';
        return clean.length >= 6 ? clean : null;
      } catch {
        return null;
      }
    },
    []
  );

  const runRecognition = useCallback(
    async (dataUrl: string, skipBarcodeShortcut = false) => {
      setRecognizing(true);
      setPhotoError('');
      setScanNotice('');

      try {
        if (!skipBarcodeShortcut) {
          const detectedCode = await detectBarcodeFromDataUrl(dataUrl);
          if (detectedCode) {
            if (!codigoBarras.trim()) {
              setCodigoBarras(detectedCode);
            }
            const freeMatch = await tryMatchBarcodeLocallyOrOnline(detectedCode);
            if (freeMatch) {
              setForceCreateNew(false);
              setNombre(freeMatch.nombre);
              setCategoria(freeMatch.categoria);
              setMinimo(String(Math.max(1, freeMatch.minimo)));
              setAddExistingQty('1');
              setScanNotice(
                `Producto identificado por código (${detectedCode}): ${freeMatch.nombre}.`
              );
              return;
            }
          }
        }

        const res = await fetch('/api/recognize-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageDataUrl: dataUrl }),
        });

        const rawText = await res.text();
        let data: RecognizedProductPayload = {};
        try {
          data = rawText ? (JSON.parse(rawText) as RecognizedProductPayload) : {};
        } catch {
          throw new Error(
            'No se pudo analizar la foto en este momento. La imagen quedó guardada: puedes escribir o ajustar el nombre manualmente.'
          );
        }

        if (!res.ok) {
          throw new Error(
            data.error || 'No se pudo identificar el producto en la foto.'
          );
        }

        setForceCreateNew(false);
        if (data.nombre) setNombre(data.nombre);
        if (data.categoria && PRODUCT_CATEGORIES.includes(data.categoria)) {
          setCategoria(data.categoria);
        }
        if (typeof data.cantidad === 'number' && data.cantidad >= 1) {
          setCantidad(String(data.cantidad));
          setAddExistingQty(String(data.cantidad));
        } else {
          setAddExistingQty('1');
        }
        if (typeof data.minimo === 'number' && data.minimo >= 1) {
          setMinimo(String(data.minimo));
        }
        if (data.codigoBarras && !codigoBarras.trim()) {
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
    },
    [codigoBarras, detectBarcodeFromDataUrl, tryMatchBarcodeLocallyOrOnline]
  );

  const runBarcodeLookup = useCallback(
    async (rawCode: string, fallbackImageDataUrl?: string) => {
      const clean = rawCode.replace(/\D/g, '').trim();
      setIsBarcodeScannerOpen(false);
      setPhotoError('');
      setScanNotice('');

      if (!clean && fallbackImageDataUrl && !fotoUrl && !nombre.trim()) {
        setFotoUrl(fallbackImageDataUrl);
        await runRecognition(fallbackImageDataUrl, true);
        return;
      }

      if (!clean) return;

      setCodigoBarras(clean);
      setForceCreateNew(false);

      // Si ya hay descripción o foto cargada en el formulario, SOLO vinculamos el código
      // para no sobrescribir ni entrar en conflicto con la imagen/descripción actual.
      if (nombre.trim().length > 0 || fotoUrl !== null) {
        setScanNotice(
          `Código ${clean} leído y vinculado. Se guardará asociado a este producto y su imagen.`
        );
        return;
      }

      setAddExistingQty('1');
      setRecognizing(true);
      const match = await tryMatchBarcodeLocallyOrOnline(clean);
      setRecognizing(false);

      if (match) {
        setNombre(match.nombre);
        setCategoria(match.categoria);
        setMinimo(String(match.minimo));
        if (match.fotoUrl) {
          setFotoUrl(match.fotoUrl);
        }
        setScanNotice(
          match.source === 'inventory'
            ? `Código ${clean} coincide con "${match.nombre}" de tu inventario.`
            : match.source === 'local'
            ? `Código ${clean} reconocido de tu historial: ${match.nombre}.`
            : `Código ${clean} encontrado: ${match.nombre}.`
        );
        return;
      }

      setScanNotice(
        `Código ${clean} leído. Toma una foto del producto para completar su descripción e imagen, o escríbela abajo.`
      );
    },
    [fotoUrl, nombre, runRecognition, tryMatchBarcodeLocallyOrOnline]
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
      setAddExistingQty('1');
      setForceCreateNew(false);
      return;
    }

    if (initialBarcode && lastAutoBarcodeRef.current !== initialBarcode) {
      lastAutoBarcodeRef.current = initialBarcode;
      lastAutoScannedRef.current = initialPhotoUrl ?? null;
      setFotoUrl(initialPhotoUrl ?? null);
      setNombre('');
      setCantidad('1');
      setMinimo('1');
      setAddExistingQty('1');
      setForceCreateNew(false);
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
      setAddExistingQty('1');
      setForceCreateNew(false);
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
      const compressed = await compressImageFile(file, 768, 0.8);
      setFotoUrl(compressed);
      setProcessingPhoto(false);

      // Si el usuario ya ingresó o seleccionó una descripción, solo adjuntamos la foto sin entrar en conflicto;
      // si aún no hay descripción, la IA identifica automáticamente el producto desde la foto.
      if (nombre.trim().length > 0) {
        setScanNotice(
          'Foto agregada. Si quieres que la IA actualice la descripción desde la imagen, toca Detectar.'
        );
      } else {
        await runRecognition(compressed);
      }
    } catch (err) {
      setProcessingPhoto(false);
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    }
  };

  const applyFrequent = (item: FrequentProductItem) => {
    setForceCreateNew(false);
    setAddExistingQty('1');
    setNombre(item.nombre);
    setCategoria(item.categoria);
    setMinimo(String(Math.max(0, item.minimo)));
    setScanNotice(`Completado desde frecuentes: ${item.nombre}.`);
    setPhotoError('');
  };

  const resetAndClose = () => {
    setNombre('');
    setCantidad('1');
    setMinimo('1');
    setCodigoBarras('');
    setFotoUrl(null);
    setPhotoError('');
    setScanNotice('');
    setAddExistingQty('1');
    setForceCreateNew(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || processingPhoto || recognizing) return;

    if (isAddingToExisting && matchedExistingProduct && onAddExistingStock) {
      const qtyToAdd = Math.max(1, Math.round(Number(addExistingQty) || 0));
      setSaving(true);
      const ok = await onAddExistingStock(
        matchedExistingProduct.id,
        qtyToAdd,
        fotoUrl,
        codigoBarras.trim() || null
      );
      setSaving(false);

      if (ok !== false) {
        if (codigoBarras.trim()) {
          saveLocalBarcode(codigoBarras, {
            nombre: matchedExistingProduct.nombre,
            categoria: matchedExistingProduct.categoria,
            minimo: matchedExistingProduct.minimo,
          });
        }
        resetAndClose();
      }
      return;
    }

    if (!nombre.trim()) return;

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
      resetAndClose();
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
              {isAddingToExisting ? 'Sumar a producto existente' : 'Agregar producto'}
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
                        onClick={() => void runRecognition(fotoUrl, true)}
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

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="sheet-product-nombre"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Nombre o descripción del producto
                </label>
                <input
                  id="sheet-product-nombre"
                  type="text"
                  placeholder="Ej: Fideos Espagueti 400g"
                  value={nombre}
                  onChange={(e) => {
                    setNombre(e.target.value);
                    setForceCreateNew(false);
                  }}
                  required={!isAddingToExisting}
                  className="w-full h-12 rounded-xl border border-slate-300 bg-white px-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              {isAddingToExisting && matchedExistingProduct && (
                <div
                  role="status"
                  className="rounded-2xl border border-amber-300 bg-amber-50/85 p-4 space-y-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle
                      className="h-5 w-5 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">
                        Este producto ya existe en tu inventario
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        ¿Cuántas unidades deseas agregar al stock actual?
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-amber-200/80 bg-white px-3 py-2.5">
                    <ProductThumbnail
                      fotoUrl={matchedExistingProduct.foto_url || fotoUrl}
                      nombre={matchedExistingProduct.nombre}
                      categoria={matchedExistingProduct.categoria}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {matchedExistingProduct.nombre}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {matchedExistingProduct.categoria} · Stock actual:{' '}
                        <span className="font-bold text-slate-800">
                          {matchedExistingProduct.cantidad}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="sheet-add-existing-qty"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Cantidad a agregar
                      </label>
                      <p className="text-xs font-mono tabular-nums text-emerald-800 font-semibold">
                        Nuevo total:{' '}
                        {matchedExistingProduct.cantidad + numericAddQty}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-1.5 bg-white border border-amber-200 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() =>
                          setAddExistingQty(String(Math.max(1, numericAddQty - 1)))
                        }
                        disabled={numericAddQty <= 1}
                        aria-label="Restar unidad a agregar"
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 transition-colors"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <input
                        id="sheet-add-existing-qty"
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={addExistingQty}
                        onChange={(e) => setAddExistingQty(e.target.value)}
                        aria-label="Cantidad a agregar"
                        className="w-16 h-10 rounded-lg border border-slate-200 bg-white text-center font-mono text-base font-bold tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAddExistingQty(String(numericAddQty + 1))
                        }
                        aria-label="Sumar unidad a agregar"
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end pt-0.5">
                    <button
                      type="button"
                      onClick={() => setForceCreateNew(true)}
                      className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
                    >
                      Registrar como producto separado
                    </button>
                  </div>
                </div>
              )}

              {matchedExistingProduct && forceCreateNew && onAddExistingStock && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="truncate">
                    Ya existe “{matchedExistingProduct.nombre}” (stock:{' '}
                    {matchedExistingProduct.cantidad}).
                  </span>
                  <button
                    type="button"
                    onClick={() => setForceCreateNew(false)}
                    className="font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Sumar al existente
                  </button>
                </div>
              )}
            </div>

            {!isAddingToExisting && (
              <>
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
              </>
            )}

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
                    : isAddingToExisting
                    ? `Agregar +${numericAddQty} al inventario`
                    : 'Guardar en inventario'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        barcodeOnly
        title="Leer código de barras"
        onClose={() => setIsBarcodeScannerOpen(false)}
        onBarcodeDetected={(code) => void runBarcodeLookup(code)}
      />
    </>
  );
}
