import { CheckCircle2, PlusCircle, ShoppingCart } from 'lucide-react';
import { Product } from '../types/product';
import ProductThumbnail from './ProductThumbnail';

interface ShoppingListProps {
  products: Product[];
  onRestock: (id: number, delta: number) => void;
  onPreviewPhoto?: (product: Product) => void;
}

export default function ShoppingList({
  products,
  onRestock,
  onPreviewPhoto,
}: ShoppingListProps) {
  const neededProducts = products.filter((p) => p.cantidad <= p.minimo);

  const handleRestockAll = async () => {
    for (const item of neededProducts) {
      const suggested = Math.max(1, item.minimo - item.cantidad + 1);
      await onRestock(item.id, suggested);
    }
  };

  if (neededProducts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-xl font-bold text-slate-900">
          Nada pendiente por comprar
        </h3>
        <p className="mt-1.5 text-sm text-slate-500 max-w-sm mx-auto">
          Todo está por encima de tu stock mínimo. No necesitas comprar nada hoy.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-slate-900">
            Lista para el súper ({neededProducts.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={handleRestockAll}
          className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] transition-all whitespace-nowrap"
        >
          <PlusCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Comprar todo sugerido</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {neededProducts.map((item) => {
          const suggested = Math.max(1, item.minimo - item.cantidad + 1);

          return (
            <div
              key={item.id}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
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
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.categoria} ·{' '}
                    <span className="font-mono tabular-nums">
                      Actual: {item.cantidad}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">Mín: {item.minimo}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRestock(item.id, suggested)}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap shrink-0"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono tabular-nums">+{suggested}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
