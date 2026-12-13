import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  PlusCircle,
} from 'lucide-react';
import { useMemo } from 'react';
import { Product } from '../types/product';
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
  const { outOfStock, lowStock } = useMemo(() => {
    const empty: Product[] = [];
    const low: Product[] = [];

    for (const item of products) {
      if (item.cantidad <= 0) {
        empty.push(item);
      } else if (item.cantidad <= item.minimo) {
        low.push(item);
      }
    }

    return { outOfStock: empty, lowStock: low };
  }, [products]);

  const totalAlerts = outOfStock.length + lowStock.length;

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
          Todos tus productos están por encima del stock mínimo configurado.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {outOfStock.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1 text-sm font-bold text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Agotados ({outOfStock.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {outOfStock.map((item) => {
              const suggested = Math.max(1, item.minimo + 1);
              return (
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
                        {item.categoria} · 0 disponibles · Mín. {item.minimo}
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

      {lowStock.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1 text-sm font-bold text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Stock bajo ({lowStock.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {lowStock.map((item) => {
              const suggested = Math.max(1, item.minimo - item.cantidad + 1);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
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
