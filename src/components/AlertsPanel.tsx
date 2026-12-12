import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Minus,
  PlusCircle,
} from 'lucide-react';
import { useMemo } from 'react';
import { Product } from '../types/product';
import { formatExpiryText, getExpiryState } from '../utils/productUtils';
import ProductThumbnail from './ProductThumbnail';

interface AlertsPanelProps {
  products: Product[];
  onUpdateQty: (id: number, delta: number) => void;
  onPreviewPhoto?: (product: Product) => void;
}

export default function AlertsPanel({
  products,
  onUpdateQty,
  onPreviewPhoto,
}: AlertsPanelProps) {
  const { expired, expiringSoon, lowStock } = useMemo(() => {
    const exp: Product[] = [];
    const soon: Product[] = [];
    const low: Product[] = [];

    for (const item of products) {
      const state = getExpiryState(item.vencimiento);
      if (state === 'vencido' && item.cantidad > 0) exp.push(item);
      else if (state === 'por_vencer' && item.cantidad > 0) soon.push(item);
      if (item.cantidad <= item.minimo) low.push(item);
    }

    return { expired: exp, expiringSoon: soon, lowStock: low };
  }, [products]);

  const totalAlerts = expired.length + expiringSoon.length + lowStock.length;

  if (totalAlerts === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-xl font-bold text-slate-900">
          Sin alertas pendientes
        </h3>
        <p className="mt-1.5 text-sm text-slate-500 max-w-sm mx-auto">
          Tus productos están vigentes y por encima del stock mínimo configurado.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {expired.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1 text-sm font-bold text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Vencidos ({expired.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {expired.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-red-200 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ProductThumbnail
                    fotoUrl={item.foto_url}
                    nombre={item.nombre}
                    categoria={item.categoria}
                    onPreview={
                      item.foto_url && onPreviewPhoto
                        ? () => onPreviewPhoto(item)
                        : undefined
                    }
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {item.nombre}
                    </p>
                    <p className="mt-0.5 text-xs text-red-700 font-medium font-mono tabular-nums">
                      {formatExpiryText(item.vencimiento)} · {item.cantidad} en stock
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateQty(item.id, -item.cantidad)}
                  className="px-3.5 min-h-[44px] rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  Descartar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {expiringSoon.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1 text-sm font-bold text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Próximos a vencer ({expiringSoon.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {expiringSoon.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-amber-200 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ProductThumbnail
                    fotoUrl={item.foto_url}
                    nombre={item.nombre}
                    categoria={item.categoria}
                    onPreview={
                      item.foto_url && onPreviewPhoto
                        ? () => onPreviewPhoto(item)
                        : undefined
                    }
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {item.nombre}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-700 font-medium font-mono tabular-nums">
                      {formatExpiryText(item.vencimiento)} · Quedan {item.cantidad}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateQty(item.id, -1)}
                  className="inline-flex items-center gap-1 px-3.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Usar 1</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {lowStock.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1 text-sm font-bold text-slate-800">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>Stock bajo o agotado ({lowStock.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {lowStock.map((item) => {
              const suggested = Math.max(1, item.minimo - item.cantidad + 1);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumbnail
                      fotoUrl={item.foto_url}
                      nombre={item.nombre}
                      categoria={item.categoria}
                      onPreview={
                        item.foto_url && onPreviewPhoto
                          ? () => onPreviewPhoto(item)
                          : undefined
                      }
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.nombre}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        Actual: {item.cantidad} · Mínimo: {item.minimo}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.id, suggested)}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap shrink-0"
                  >
                    <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">+{suggested}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
