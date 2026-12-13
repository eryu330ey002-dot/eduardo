import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  ImagePlus,
  Minus,
  Pencil,
  Plus,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import {
  NewProductInput,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
} from '../types/product';
import { saveLocalBarcode } from '../utils/barcodeUtils';
import { compressImageFile } from '../utils/productUtils';
import BarcodeScannerModal from './BarcodeScannerModal';
import ProductThumbnail from './ProductThumbnail';

interface ProductCardProps {
  product: Product;
  onUpdateQty: (id: number, delta: number) => void;
  onUpdateProduct?: (id: number, updates: NewProductInput) => Promise<boolean> | boolean;
  onDelete: (id: number) => void;
  onPreviewPhoto?: (product: Product) => void;
  highlighted?: boolean;
}

export default function ProductCard({
  product,
  onUpdateQty,
  onUpdateProduct,
  onDelete,
  onPreviewPhoto,
  highlighted = false,
}: ProductCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nombre, setNombre] = useState(product.nombre);
  const [categoria, setCategoria] = useState<ProductCategory>(product.categoria);
  const [minimo, setMinimo] = useState(String(product.minimo));
  const [fotoUrl, setFotoUrl] = useState<string | null>(product.foto_url ?? null);
  const [codigoBarras, setCodigoBarras] = useState(product.codigo_barras ?? '');
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const isEmpty = product.cantidad <= 0;
  const isLowStock = product.cantidad <= product.minimo;

  const handleEditPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    setProcessingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 880, 0.82);
      setFotoUrl(compressed);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!nombre.trim() || !onUpdateProduct || processingPhoto) return;
    const cleanName = nombre.trim();
    const cleanMin = Math.max(0, Number(minimo) || 0);
    const cleanBarcode = codigoBarras.replace(/\D/g, '').trim();

    const ok = await onUpdateProduct(product.id, {
      nombre: cleanName,
      categoria,
      cantidad: product.cantidad,
      minimo: cleanMin,
      foto_url: fotoUrl,
      codigo_barras: cleanBarcode || null,
    });
    if (ok !== false) {
      if (cleanBarcode) {
        saveLocalBarcode(cleanBarcode, {
          nombre: cleanName,
          categoria,
          minimo: cleanMin,
        });
      }
      setEditing(false);
    }
  };

  const openEdit = () => {
    setNombre(product.nombre);
    setCategoria(product.categoria);
    setMinimo(String(product.minimo));
    setFotoUrl(product.foto_url ?? null);
    setCodigoBarras(product.codigo_barras ?? '');
    setIsBarcodeScannerOpen(false);
    setPhotoError('');
    setConfirmDelete(false);
    setEditing(true);
  };

  if (editing) {
    return (
      <>
        <div
          id={`product-card-${product.id}`}
          className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-xs space-y-3"
        >
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleEditPhoto}
          className="hidden"
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          onChange={handleEditPhoto}
          className="hidden"
        />

        <div className="flex items-center gap-3">
          <ProductThumbnail
            fotoUrl={fotoUrl}
            nombre={nombre || product.nombre}
            categoria={categoria}
            size="lg"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              disabled={processingPhoto}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Camera className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>{processingPhoto ? 'Procesando...' : 'Foto'}</span>
            </button>
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              disabled={processingPhoto}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ImagePlus className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Galería</span>
            </button>
            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              disabled={processingPhoto}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ScanBarcode className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Código</span>
            </button>
            {fotoUrl && (
              <button
                type="button"
                onClick={() => setFotoUrl(null)}
                className="px-2.5 min-h-[40px] rounded-xl text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Quitar
              </button>
            )}
          </div>
        </div>
        {codigoBarras && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <span className="font-mono tabular-nums">Código: {codigoBarras}</span>
            <button
              type="button"
              onClick={() => setCodigoBarras('')}
              className="text-xs font-medium text-slate-500 hover:text-red-700"
            >
              Desvincular
            </button>
          </div>
        )}
        {photoError && (
          <p className="text-xs font-medium text-red-700">{photoError}</p>
        )}

        <div className="space-y-2.5">
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            aria-label="Editar nombre"
            className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as ProductCategory)}
              aria-label="Editar categoría"
              className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              value={minimo}
              onChange={(e) => setMinimo(e.target.value)}
              aria-label="Editar stock mínimo"
              placeholder="Mínimo"
              className="h-11 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Cancelar</span>
          </button>
          <button
            type="button"
            onClick={handleSaveEdit}
            disabled={processingPhoto}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>Guardar</span>
          </button>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        barcodeOnly
        title="Vincular código de barras"
        onClose={() => setIsBarcodeScannerOpen(false)}
        onBarcodeDetected={(code) => {
          setIsBarcodeScannerOpen(false);
          const clean = code.replace(/\D/g, '').trim();
          if (clean) setCodigoBarras(clean);
        }}
      />
      </>
    );
  }

  return (
    <article
      id={`product-card-${product.id}`}
      className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3.5 transition-all hover:shadow-sm ${
        highlighted
          ? 'border-emerald-600 ring-2 ring-emerald-500/35'
          : 'border-slate-200/90'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <ProductThumbnail
            fotoUrl={product.foto_url}
            nombre={product.nombre}
            categoria={product.categoria}
            size="lg"
            onPreview={
              product.foto_url && onPreviewPhoto
                ? () => onPreviewPhoto(product)
                : undefined
            }
          />

          <div className="min-w-0">
            <h4 className="text-base font-semibold text-slate-900 leading-snug break-words">
              {product.nombre}
            </h4>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span>{product.categoria}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Mín. {product.minimo}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center shrink-0">
          {onUpdateProduct && !confirmDelete && (
            <button
              type="button"
              onClick={openEdit}
              aria-label={`Editar ${product.nombre}`}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDelete(product.id)}
                className="px-3 min-h-[44px] rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700 active:scale-95 transition-all whitespace-nowrap"
              >
                Eliminar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                aria-label="Cancelar eliminación"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Eliminar ${product.nombre}`}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          {isLowStock ? (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                isEmpty ? 'text-red-700' : 'text-amber-700'
              }`}
            >
              {isEmpty ? (
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{isEmpty ? 'Agotado' : 'Stock bajo'}</span>
            </span>
          ) : (
            <span className="text-xs font-medium text-emerald-700">En nivel óptimo</span>
          )}
        </div>

        <div className="inline-flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => onUpdateQty(product.id, -1)}
            disabled={product.cantidad <= 0}
            aria-label={`Restar unidad de ${product.nombre}`}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-50 active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition-all"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-base font-bold tabular-nums text-slate-900">
            {product.cantidad}
          </span>
          <button
            type="button"
            onClick={() => onUpdateQty(product.id, 1)}
            aria-label={`Sumar unidad de ${product.nombre}`}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-50 active:scale-95 transition-all"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
