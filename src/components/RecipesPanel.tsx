import {
  AlertCircle,
  Calendar,
  Check,
  ChefHat,
  Clock,
  Copy,
  Minus,
  Plus,
  PlusCircle,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Product } from '../types/product';
import {
  GeneratedRecipe,
  GenerateRecipesResponse,
  MEAL_PREFERENCES,
  MealPreference,
  PlannedRecipeEntry,
  RecipeIngredientInput,
  WEEK_DAYS,
  WeekDay,
} from '../types/recipe';
import ProductThumbnail from './ProductThumbnail';

const WEEKLY_PLAN_KEY = 'despensa_weekly_plan_v1';

interface RecipesPanelProps {
  products: Product[];
  onOpenAdd: () => void;
  onPreviewPhoto?: (product: Product) => void;
  onDeductIngredients: (
    deductions: Array<{ id: number; amount: number }>
  ) => Promise<void>;
  onAddMissingToShopping: (name: string) => Promise<boolean>;
}

interface CookModalRow {
  product: Product;
  selected: boolean;
  amount: number;
}

const STOPWORDS = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'con',
  'sin',
  'al',
  'en',
  'para',
  'por',
  'y',
  'o',
  'al',
  'gusto',
  'poco',
  'pizca',
  'taza',
  'tazas',
  'cucharada',
  'cucharadas',
  'cucharadita',
  'cucharaditas',
  'vaso',
  'pieza',
  'piezas',
  'unidad',
  'unidades',
  'lata',
  'paquete',
  'sobre',
  'kg',
  'gr',
  'g',
  'ml',
  'l',
  'lt',
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

function ingredientMatchesProduct(ingredientText: string, productName: string): boolean {
  const ingTokens = normalizeTokens(ingredientText);
  const prodTokens = normalizeTokens(productName);
  if (ingTokens.length === 0 || prodTokens.length === 0) return false;

  return ingTokens.some((it) =>
    prodTokens.some(
      (pt) => pt === it || (pt.length >= 4 && it.startsWith(pt)) || (it.length >= 4 && pt.startsWith(it))
    )
  );
}

function readWeeklyPlan(): PlannedRecipeEntry[] {
  try {
    const raw = window.localStorage.getItem(WEEKLY_PLAN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is PlannedRecipeEntry =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as PlannedRecipeEntry).id === 'string' &&
        Boolean((entry as PlannedRecipeEntry).recipe) &&
        typeof (entry as PlannedRecipeEntry).recipe.titulo === 'string' &&
        Array.isArray((entry as PlannedRecipeEntry).recipe.ingredientesInventario) &&
        Array.isArray((entry as PlannedRecipeEntry).recipe.ingredientesAdicionales) &&
        Array.isArray((entry as PlannedRecipeEntry).recipe.pasos)
    );
  } catch {
    return [];
  }
}

function writeWeeklyPlan(plan: PlannedRecipeEntry[]): void {
  try {
    window.localStorage.setItem(WEEKLY_PLAN_KEY, JSON.stringify(plan));
  } catch {
    // Ignore storage quota errors
  }
}

export default function RecipesPanel({
  products,
  onOpenAdd,
  onPreviewPhoto,
  onDeductIngredients,
  onAddMissingToShopping,
}: RecipesPanelProps) {
  const cookableProducts = useMemo(() => {
    return products
      .filter((p) => p.cantidad > 0 && p.categoria !== 'Limpieza')
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [products]);

  const [subView, setSubView] = useState<'generar' | 'semanal'>('generar');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [preference, setPreference] = useState<MealPreference>('Cualquiera');
  const [notes, setNotes] = useState('');
  const [recipes, setRecipes] = useState<GeneratedRecipe[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [weeklyPlan, setWeeklyPlan] = useState<PlannedRecipeEntry[]>(() =>
    readWeeklyPlan()
  );
  const [planningRecipeIdx, setPlanningRecipeIdx] = useState<number | null>(null);
  const [selectedPlanDay, setSelectedPlanDay] = useState<WeekDay>('Lunes');
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);
  const [addedMissingNames, setAddedMissingNames] = useState<string[]>([]);

  const [cookModalRecipe, setCookModalRecipe] = useState<GeneratedRecipe | null>(
    null
  );
  const [cookRows, setCookRows] = useState<CookModalRow[]>([]);
  const [showAllInCookModal, setShowAllInCookModal] = useState(false);
  const [deducting, setDeducting] = useState(false);
  const [cookSuccessNotice, setCookSuccessNotice] = useState('');

  useEffect(() => {
    writeWeeklyPlan(weeklyPlan);
  }, [weeklyPlan]);

  useEffect(() => {
    if (!cookModalRecipe) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deducting) setCookModalRecipe(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [cookModalRecipe, deducting]);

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

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const toIngredientInput = (p: Product): RecipeIngredientInput => ({
    nombre: p.nombre,
    categoria: p.categoria,
    cantidad: p.cantidad,
  });

  const handleGenerate = async () => {
    if (cookableProducts.length === 0) return;

    setLoading(true);
    setErrorMsg('');
    setCookSuccessNotice('');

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

      const rawBody = await response.text();
      let payload: Partial<GenerateRecipesResponse> & { error?: string } = {};
      try {
        payload = rawBody
          ? (JSON.parse(rawBody) as Partial<GenerateRecipesResponse> & { error?: string })
          : {};
      } catch {
        throw new Error(
          'El servidor tardó en responder. Intenta de nuevo en unos segundos.'
        );
      }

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
      setPlanningRecipeIdx(null);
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

  const handleCopyRecipe = async (recipe: GeneratedRecipe, key: string) => {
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
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const openCookModal = (recipe: GeneratedRecipe) => {
    const inStockFood = products.filter(
      (p) => p.cantidad > 0 && p.categoria !== 'Limpieza'
    );
    const matchedIds = new Set<number>();

    for (const ing of recipe.ingredientesInventario) {
      for (const prod of inStockFood) {
        if (ingredientMatchesProduct(ing, prod.nombre)) {
          matchedIds.add(prod.id);
        }
      }
    }

    const rows: CookModalRow[] = inStockFood.map((product) => ({
      product,
      selected: matchedIds.has(product.id),
      amount: 1,
    }));

    setShowAllInCookModal(matchedIds.size === 0);
    setCookRows(rows);
    setCookModalRecipe(recipe);
  };

  const toggleCookRow = (id: number) => {
    setCookRows((prev) =>
      prev.map((row) =>
        row.product.id === id ? { ...row, selected: !row.selected } : row
      )
    );
  };

  const adjustCookRowAmount = (id: number, delta: number) => {
    setCookRows((prev) =>
      prev.map((row) => {
        if (row.product.id !== id) return row;
        const nextAmount = Math.max(
          1,
          Math.min(row.product.cantidad, row.amount + delta)
        );
        return { ...row, amount: nextAmount, selected: true };
      })
    );
  };

  const handleConfirmCookDeduction = async () => {
    const deductions = cookRows
      .filter((row) => row.selected && row.amount > 0)
      .map((row) => ({ id: row.product.id, amount: row.amount }));

    if (deductions.length === 0) {
      setCookModalRecipe(null);
      return;
    }

    setDeducting(true);
    await onDeductIngredients(deductions);
    setDeducting(false);
    setCookSuccessNotice(
      `Se descontaron ${deductions.length} ${
        deductions.length === 1 ? 'ingrediente' : 'ingredientes'
      } de "${cookModalRecipe?.titulo ?? 'la receta'}".`
    );
    setCookModalRecipe(null);
  };

  const handleSaveToWeek = (recipe: GeneratedRecipe, day: WeekDay) => {
    const entry: PlannedRecipeEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      day,
      recipe,
      savedAt: new Date().toISOString(),
    };
    setWeeklyPlan((prev) => [...prev, entry]);
    setPlanningRecipeIdx(null);
    setCookSuccessNotice(`Receta agregada al plan del ${day}.`);
  };

  const handleMovePlanDay = (id: string, day: WeekDay) => {
    setWeeklyPlan((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, day } : entry))
    );
  };

  const handleRemoveFromWeek = (id: string) => {
    setWeeklyPlan((prev) => prev.filter((entry) => entry.id !== id));
  };

  const missingWeeklyIngredients = useMemo(() => {
    if (weeklyPlan.length === 0) return [];
    const seen = new Set<string>();
    const missing: string[] = [];

    for (const entry of weeklyPlan) {
      const candidates = [
        ...entry.recipe.ingredientesInventario,
        ...entry.recipe.ingredientesAdicionales,
      ];
      for (const rawIng of candidates) {
        const clean = rawIng.trim();
        const lower = clean.toLowerCase();
        if (!clean || lower === 'agua' || lower.startsWith('agua ')) continue;
        if (seen.has(lower)) continue;

        const hasInStock = products.some(
          (p) => p.cantidad > 0 && ingredientMatchesProduct(clean, p.nombre)
        );
        const alreadyInShopping = products.some(
          (p) =>
            p.cantidad <= p.minimo &&
            (ingredientMatchesProduct(clean, p.nombre) ||
              p.nombre.toLowerCase() === lower)
        );

        if (!hasInStock && !alreadyInShopping) {
          seen.add(lower);
          missing.push(clean);
        }
      }
    }

    return missing;
  }, [weeklyPlan, products]);

  const handleAddMissing = async (ingredientName: string) => {
    const ok = await onAddMissingToShopping(ingredientName);
    if (ok) {
      setAddedMissingNames((prev) => [...prev, ingredientName]);
    }
  };

  const visibleCookRows = useMemo(() => {
    if (showAllInCookModal) return cookRows;
    const selectedOnly = cookRows.filter((r) => r.selected);
    return selectedOnly.length > 0 ? selectedOnly : cookRows;
  }, [cookRows, showAllInCookModal]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-2xl"
          role="tablist"
          aria-label="Modo de recetas"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'generar'}
            onClick={() => setSubView('generar')}
            className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              subView === 'generar'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ChefHat className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Generar con IA</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'semanal'}
            onClick={() => setSubView('semanal')}
            className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              subView === 'semanal'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Plan semanal ({weeklyPlan.length})</span>
          </button>
        </div>

        {cookSuccessNotice && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{cookSuccessNotice}</span>
          </p>
        )}
      </div>

      {subView === 'generar' ? (
        cookableProducts.length === 0 ? (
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
        ) : (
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
                  {validSelectedIds.length < cookableProducts.length ? (
                    <button
                      type="button"
                      onClick={selectAll}
                      className="px-3 min-h-[36px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Todos
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="px-3 min-h-[36px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-2xl">
                {cookableProducts.map((item) => {
                  const isSelected = validSelectedIds.includes(item.id);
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

                  {recipes.map((recipe, idx) => {
                    const copyId = `gen-${idx}`;
                    const isPlanningThis = planningRecipeIdx === idx;
                    return (
                      <article
                        key={`${recipe.titulo}-${idx}`}
                        className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <h4 className="font-display text-lg sm:text-xl font-bold text-slate-900 text-balance">
                              {recipe.titulo}
                            </h4>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Clock
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-hidden="true"
                                />
                                {recipe.tiempoMinutos} min
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Users
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-hidden="true"
                                />
                                {recipe.porciones} porciones
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-medium text-slate-700">
                                {recipe.dificultad}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openCookModal(recipe)}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap"
                            >
                              <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ya la cociné</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPlanningRecipeIdx(isPlanningThis ? null : idx)
                              }
                              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 active:scale-95 transition-all whitespace-nowrap"
                            >
                              <Calendar className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                              <span>Planificar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleCopyRecipe(recipe, copyId)}
                              aria-label={`Copiar receta ${recipe.titulo}`}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 active:scale-95 transition-all whitespace-nowrap"
                            >
                              {copiedKey === copyId ? (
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
                        </div>

                        {isPlanningThis && (
                          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-emerald-900">
                              Guardar en plan semanal para el día:
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                value={selectedPlanDay}
                                onChange={(e) =>
                                  setSelectedPlanDay(e.target.value as WeekDay)
                                }
                                aria-label="Elegir día de la semana"
                                className="h-9 rounded-xl border border-emerald-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:outline-none"
                              >
                                {WEEK_DAYS.map((day) => (
                                  <option key={day} value={day}>
                                    {day}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveToWeek(recipe, selectedPlanDay)
                                }
                                className="px-3 h-9 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        )}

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
                                  <span
                                    className="text-emerald-700 font-bold"
                                    aria-hidden="true"
                                  >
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
                                    <span
                                      className="text-slate-400 font-bold"
                                      aria-hidden="true"
                                    >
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
                            <span className="font-semibold text-slate-800">
                              Consejo:{' '}
                            </span>
                            {recipe.consejo}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 space-y-3">
            {weeklyPlan.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <Calendar className="h-7 w-7" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-display text-xl font-bold text-slate-900">
                  Tu plan semanal está vacío
                </h3>
                <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
                  Genera recetas con IA y pulsa “Planificar” en tus favoritas para organizar las comidas de la semana.
                </p>
                <button
                  type="button"
                  onClick={() => setSubView('generar')}
                  className="mt-5 inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  <ChefHat className="h-4 w-4" aria-hidden="true" />
                  <span>Generar recetas</span>
                </button>
              </div>
            ) : (
              WEEK_DAYS.map((day) => {
                const dayEntries = weeklyPlan.filter((entry) => entry.day === day);
                if (dayEntries.length === 0) return null;

                return (
                  <div key={day} className="space-y-2.5">
                    <h3 className="px-1 font-display text-sm font-bold text-slate-800">
                      {day} ({dayEntries.length})
                    </h3>
                    {dayEntries.map((entry) => {
                      const isExpanded = expandedPlanId === entry.id;
                      const copyId = `plan-${entry.id}`;
                      return (
                        <article
                          key={entry.id}
                          className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedPlanId(isExpanded ? null : entry.id)
                                }
                                className="text-left font-display text-base font-bold text-slate-900 hover:text-emerald-800 transition-colors"
                              >
                                {entry.recipe.titulo}
                              </button>
                              <p className="text-xs text-slate-500 font-mono tabular-nums">
                                {entry.recipe.tiempoMinutos} min ·{' '}
                                {entry.recipe.porciones} porciones ·{' '}
                                <span className="font-sans">
                                  {entry.recipe.dificultad}
                                </span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <select
                                value={entry.day}
                                onChange={(e) =>
                                  handleMovePlanDay(entry.id, e.target.value as WeekDay)
                                }
                                aria-label={`Cambiar día para ${entry.recipe.titulo}`}
                                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
                              >
                                {WEEK_DAYS.map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => openCookModal(entry.recipe)}
                                className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                              >
                                <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Ya la cociné</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyRecipe(entry.recipe, copyId)
                                }
                                aria-label={`Copiar ${entry.recipe.titulo}`}
                                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                              >
                                {copiedKey === copyId ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRemoveFromWeek(entry.id)}
                                aria-label={`Quitar ${entry.recipe.titulo} del plan`}
                                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPlanId(isExpanded ? null : entry.id)
                              }
                              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                            >
                              {isExpanded ? 'Ocultar preparación' : 'Ver ingredientes y pasos'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="space-y-3 pt-2 border-t border-slate-100 text-sm text-slate-700">
                              <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-800">
                                  Ingredientes
                                </p>
                                <ul className="space-y-1 text-xs text-slate-600">
                                  {[
                                    ...entry.recipe.ingredientesInventario,
                                    ...entry.recipe.ingredientesAdicionales,
                                  ].map((ing, i) => (
                                    <li key={i}>· {ing}</li>
                                  ))}
                                </ul>
                              </div>
                              <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-800">
                                  Preparación
                                </p>
                                <ol className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                                  {entry.recipe.pasos.map((step, i) => (
                                    <li key={i}>
                                      <span className="font-mono font-bold text-emerald-700 mr-1.5">
                                        {i + 1}.
                                      </span>
                                      {step}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                );
              })
            )}
          </section>

          <aside className="lg:col-span-5 bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Faltantes para tu semana
                </h3>
              </div>
              {weeklyPlan.length > 0 && (
                <button
                  type="button"
                  onClick={() => setWeeklyPlan([])}
                  className="text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  Vaciar semana
                </button>
              )}
            </div>

            {weeklyPlan.length === 0 ? (
              <p className="text-xs text-slate-500">
                Cuando agregues recetas a tu semana, aquí verás automáticamente qué ingredientes te faltan en el inventario.
              </p>
            ) : missingWeeklyIngredients.length === 0 ? (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-3">
                Tienes todos los ingredientes necesarios en tu despensa o ya están en tu lista del súper.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl">
                {missingWeeklyIngredients.map((ing) => {
                  const alreadyAdded = addedMissingNames.includes(ing);
                  return (
                    <li
                      key={ing}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                    >
                      <span className="text-xs font-medium text-slate-800">
                        {ing}
                      </span>
                      <button
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => void handleAddMissing(ing)}
                        className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {alreadyAdded ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>En lista</span>
                          </>
                        ) : (
                          <>
                            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>A súper</span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      )}

      {cookModalRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cook-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deducting) {
              setCookModalRecipe(null);
            }
          }}
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-xl border border-slate-200 overflow-hidden max-h-[88vh] flex flex-col">
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full" aria-hidden="true" />
            </div>

            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <div className="min-w-0">
                <h3
                  id="cook-modal-title"
                  className="font-display text-base font-bold text-slate-900 truncate"
                >
                  Descontar del inventario
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  {cookModalRecipe.titulo}
                </p>
              </div>
              <button
                type="button"
                disabled={deducting}
                onClick={() => setCookModalRecipe(null)}
                aria-label="Cerrar confirmación"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Elige qué productos y cuántas unidades usaste:
                </p>
                {cookRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllInCookModal((v) => !v)}
                    className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    {showAllInCookModal ? 'Solo coincidencias' : 'Ver todos'}
                  </button>
                )}
              </div>

              {visibleCookRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No hay productos con stock disponible para descontar.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                  {visibleCookRows.map((row) => (
                    <div
                      key={row.product.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCookRow(row.product.id)}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            row.selected
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-slate-300 bg-white text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {row.product.nombre}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Disponible: {row.product.cantidad}
                          </p>
                        </div>
                      </button>

                      <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
                        <button
                          type="button"
                          disabled={!row.selected || row.amount <= 1}
                          onClick={() => adjustCookRowAmount(row.product.id, -1)}
                          aria-label={`Reducir descuento de ${row.product.nombre}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[26px] text-center font-mono text-xs font-bold tabular-nums text-slate-900">
                          {row.selected ? row.amount : 0}
                        </span>
                        <button
                          type="button"
                          disabled={row.amount >= row.product.cantidad}
                          onClick={() => adjustCookRowAmount(row.product.id, 1)}
                          aria-label={`Aumentar descuento de ${row.product.nombre}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 pt-3 border-t border-slate-100 flex items-center gap-2.5 pb-safe">
              <button
                type="button"
                disabled={deducting}
                onClick={() => setCookModalRecipe(null)}
                className="flex-1 h-11 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deducting}
                onClick={() => void handleConfirmCookDeduction()}
                className="flex-1 h-11 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {deducting ? 'Descontando...' : 'Confirmar descuento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
