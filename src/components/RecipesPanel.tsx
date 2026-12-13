import {
  AlertCircle,
  Check,
  ChefHat,
  Clock,
  Copy,
  Plus,
  RefreshCw,
  Users,
  Utensils,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Product } from '../types/product';
import {
  GeneratedRecipe,
  GenerateRecipesResponse,
  MEAL_PREFERENCES,
  MealPreference,
  RecipeIngredientInput,
} from '../types/recipe';
import { formatExpiryText, getExpiryState } from '../utils/productUtils';
import ProductThumbnail from './ProductThumbnail';

interface RecipesPanelProps {
  products: Product[];
  onOpenAdd: () => void;
  onPreviewPhoto?: (product: Product) => void;
}

export default function RecipesPanel({
  products,
  onOpenAdd,
  onPreviewPhoto,
}: RecipesPanelProps) {
  const cookableProducts = useMemo(() => {
    return products
      .filter((p) => p.cantidad > 0 && p.categoria !== 'Limpieza')
      .sort((a, b) => {
        const stateA = getExpiryState(a.vencimiento);
        const stateB = getExpiryState(b.vencimiento);
        const weight = (s: ReturnType<typeof getExpiryState>) =>
          s === 'por_vencer' ? 0 : s === 'vencido' ? 1 : 2;
        const diff = weight(stateA) - weight(stateB);
        if (diff !== 0) return diff;
        return a.nombre.localeCompare(b.nombre, 'es');
      });
  }, [products]);

  const expiringSoonIds = useMemo(
    () =>
      cookableProducts
        .filter((p) => getExpiryState(p.vencimiento) === 'por_vencer')
        .map((p) => p.id),
    [cookableProducts]
  );

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [preference, setPreference] = useState<MealPreference>('Cualquiera');
  const [notes, setNotes] = useState('');
  const [recipes, setRecipes] = useState<GeneratedRecipe[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const validSelectedIds = useMemo(() => {
    const availableSet = new Set(cookableProducts.map((p) => p.id));
    return selectedIds.filter((id) => availableSet.has(id));
  }, [cookableProducts, selectedIds]);

  const toggleProduct = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    setSelectedIds(cookableProducts.map((p) => p.id));
  };

  const selectExpiring = () => {
    setSelectedIds(expiringSoonIds);
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const toIngredientInput = (p: Product): RecipeIngredientInput => ({
    nombre: p.nombre,
    categoria: p.categoria,
    cantidad: p.cantidad,
    vencimiento: p.vencimiento,
    prioritario: getExpiryState(p.vencimiento) === 'por_vencer',
  });

  const handleGenerate = async () => {
    if (cookableProducts.length === 0) return;

    setLoading(true);
    setErrorMsg('');

    const selectedSet = new Set(validSelectedIds);
    const selectedItems = cookableProducts
      .filter((p) => selectedSet.has(p.id))
      .map(toIngredientInput);
    const allAvailableItems = cookableProducts.map(toIngredientInput);

    try {
      const response = await fetch('/api/generate-recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedItems,
          allAvailableItems,
          preference,
          notes: notes.trim(),
        }),
      });

      const payload = (await response.json()) as Partial<GenerateRecipesResponse> & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || 'No se pudieron generar recetas en este momento.'
        );
      }

      if (!Array.isArray(payload.recetas) || payload.recetas.length === 0) {
        throw new Error(
          'No se recibieron recetas válidas. Intenta seleccionando otros productos.'
        );
      }

      setRecipes(payload.recetas);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error de conexión al generar recetas.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyRecipe = async (recipe: GeneratedRecipe, idx: number) => {
    const lines = [
      recipe.titulo,
      recipe.descripcion,
      `${recipe.tiempoMinutos} min · ${recipe.porciones} porciones · ${recipe.dificultad}`,
      '',
      'De tu inventario:',
      ...recipe.ingredientesInventario.map((item) => `- ${item}`),
    ];

    if (recipe.ingredientesAdicionales.length > 0) {
      lines.push(
        '',
        'Básicos o adicionales:',
        ...recipe.ingredientesAdicionales.map((item) => `- ${item}`)
      );
    }

    lines.push(
      '',
      'Preparación:',
      ...recipe.pasos.map((step, stepIdx) => `${stepIdx + 1}. ${step}`)
    );

    if (recipe.consejo) {
      lines.push('', `Consejo: ${recipe.consejo}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedIndex(idx);
      window.setTimeout(() => {
        setCopiedIndex((prev) => (prev === idx ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  if (cookableProducts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
          <ChefHat className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
          Sin ingredientes disponibles para cocinar
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          Registra alimentos con stock disponible en tu despensa, refrigerador o congelador para que la IA cree recetas con ellos.
        </p>
        <button
          type="button"
          onClick={onOpenAdd}
          className="mt-5 inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 active:scale-[0.98] transition-all"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Agregar producto</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-5 bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Ingredientes de tu despensa
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              {validSelectedIds.length > 0
                ? `${validSelectedIds.length} seleccionados de ${cookableProducts.length}`
                : `${cookableProducts.length} disponibles · selección opcional`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {expiringSoonIds.length > 0 && (
              <button
                type="button"
                onClick={selectExpiring}
                className="px-2.5 min-h-[36px] rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
              >
                Por vencer
              </button>
            )}
            {validSelectedIds.length < cookableProducts.length ? (
              <button
                type="button"
                onClick={selectAll}
                className="px-2.5 min-h-[36px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Todos
              </button>
            ) : (
              <button
                type="button"
                onClick={clearSelection}
                className="px-2.5 min-h-[36px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-2xl">
          {cookableProducts.map((item) => {
            const isSelected = validSelectedIds.includes(item.id);
            const expiryState = getExpiryState(item.vencimiento);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleProduct(item.id)}
                aria-pressed={isSelected}
                className={`w-full px-3.5 py-2.5 min-h-[56px] flex items-center justify-between gap-3 text-left transition-colors ${
                  isSelected ? 'bg-emerald-50/75' : 'bg-white hover:bg-slate-50'
                }`}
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
                    <p className="text-xs text-slate-500 truncate">
                      {item.categoria} ·{' '}
                      <span className="font-mono tabular-nums">
                        {item.cantidad} disp.
                      </span>
                      {expiryState === 'por_vencer' && (
                        <>
                          {' · '}
                          <span className="font-medium text-amber-700">
                            {formatExpiryText(item.vencimiento)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 bg-white text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-700">
            Tipo de comida
          </span>
          <div className="flex flex-wrap gap-1.5">
            {MEAL_PREFERENCES.map((pref) => {
              const active = preference === pref;
              return (
                <button
                  key={pref}
                  type="button"
                  onClick={() => setPreference(pref)}
                  className={`px-3 min-h-[38px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pref}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="recipe-notes"
            className="block text-xs font-semibold text-slate-700"
          >
            Preferencia o restricción (opcional)
          </label>
          <input
            id="recipe-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. sin horno, para 2 personas, algo ligero..."
            maxLength={140}
            className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          />
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="w-full h-12 rounded-2xl bg-emerald-700 text-sm font-semibold text-white shadow-xs hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60 transition-all flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Creando recetas...</span>
              </>
            ) : (
              <>
                <ChefHat className="h-4 w-4" aria-hidden="true" />
                <span>
                  {validSelectedIds.length > 0
                    ? `Generar con ${validSelectedIds.length} seleccionados`
                    : 'Generar con todo el inventario'}
                </span>
              </>
            )}
          </button>

          {validSelectedIds.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={clearSelection}
              className="w-full min-h-[40px] rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Usar todo el inventario sin filtro
            </button>
          )}
        </div>
      </section>

      <section className="lg:col-span-7 space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="bg-white border border-slate-200 rounded-3xl p-6 space-y-3 animate-pulse"
              >
                <div className="h-5 w-52 rounded bg-slate-200" />
                <div className="h-3.5 w-full rounded bg-slate-100" />
                <div className="h-3.5 w-3/4 rounded bg-slate-100" />
                <div className="pt-2 space-y-2">
                  <div className="h-3 w-40 rounded bg-slate-200" />
                  <div className="h-3 w-64 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : recipes.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-8 sm:p-10 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Utensils className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-xl font-bold text-slate-900 text-balance">
              ¿Qué cocinamos hoy con tu despensa?
            </h3>
            <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
              Marca los productos que quieres aprovechar o deja la selección vacía para que la IA elija las mejores combinaciones de tu inventario.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 px-1">
              <h3 className="font-display text-base font-bold text-slate-900">
                Recetas sugeridas ({recipes.length})
              </h3>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition-all whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Otras ideas</span>
              </button>
            </div>

            {recipes.map((recipe, idx) => (
              <article
                key={`${recipe.titulo}-${idx}`}
                className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <h4 className="font-display text-lg sm:text-xl font-bold text-slate-900 text-balance">
                      {recipe.titulo}
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        {recipe.tiempoMinutos} min
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        {recipe.porciones} porciones
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans font-medium text-slate-700">
                        {recipe.dificultad}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyRecipe(recipe, idx)}
                    aria-label={`Copiar receta ${recipe.titulo}`}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 active:scale-95 transition-all shrink-0 whitespace-nowrap"
                  >
                    {copiedIndex === idx ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Copiada</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>

                {recipe.descripcion && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {recipe.descripcion}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-2">
                    <h5 className="text-xs font-bold text-emerald-800">
                      De tu inventario
                    </h5>
                    <ul className="space-y-1.5 text-sm text-slate-700">
                      {recipe.ingredientesInventario.map((ing, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-emerald-700 font-bold" aria-hidden="true">
                            ·
                          </span>
                          <span>{ing}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {recipe.ingredientesAdicionales.length > 0 && (
                    <div className="space-y-2">
                      <h5 className="text-xs font-bold text-slate-600">
                        Básicos o adicionales
                      </h5>
                      <ul className="space-y-1.5 text-sm text-slate-600">
                        {recipe.ingredientesAdicionales.map((ing, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-slate-400 font-bold" aria-hidden="true">
                              ·
                            </span>
                            <span>{ing}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <h5 className="text-xs font-bold text-slate-800">
                    Preparación paso a paso
                  </h5>
                  <ol className="space-y-2 text-sm text-slate-700 leading-relaxed">
                    {recipe.pasos.map((paso, stepIndex) => (
                      <li key={stepIndex} className="flex items-start gap-2.5">
                        <span className="font-mono text-xs font-bold tabular-nums text-emerald-700 mt-0.5 shrink-0">
                          {String(stepIndex + 1).padStart(2, '0')}.
                        </span>
                        <span>{paso}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {recipe.consejo && (
                  <p className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Consejo: </span>
                    {recipe.consejo}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
