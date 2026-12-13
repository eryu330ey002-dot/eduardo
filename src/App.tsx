import {
  AlertCircle,
  AlertTriangle,
  Camera,
  ChefHat,
  ChevronDown,
  Download,
  Package,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AlertsPanel from './components/AlertsPanel';
import BarcodeScannerModal from './components/BarcodeScannerModal';
import OfflineIndicator from './components/OfflineIndicator';
import ProductCard from './components/ProductCard';
import ProductForm from './components/ProductForm';
import PWAInstallButton from './components/PWAInstallButton';
import RecipesPanel from './components/RecipesPanel';
import ShoppingList from './components/ShoppingList';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from './lib/supabaseClient';
import {
  NewProductInput,
  PRODUCT_CATEGORIES,
  Product,
  ProductCategory,
} from './types/product';
import { lookupLocalBarcode } from './utils/barcodeUtils';
import {
  FrequentProductItem,
  readFrequentProducts,
  recordFrequentProduct,
  removeFrequentProduct,
} from './utils/frequentProducts';
import { compressImageFile, exportProductsCsv } from './utils/productUtils';

const LOCAL_STORAGE_KEY = 'despensa_productos_v1';
const LOCAL_CLEAN_RESET_KEY = 'despensa_clean_start_v2';
const LOCAL_PHOTO_MAP_KEY = 'despensa_productos_fotos_v1';
const LOCAL_BARCODE_MAP_KEY = 'despensa_productos_barcodes_v1';
const HERO_BANNER_SRC = '/src/assets/images/pantry_hero_banner_1797100402568.jpg';

type ActiveTab = 'inventario' | 'alertas' | 'compras' | 'recetas';

function sanitizeProduct(raw: unknown): Product | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = Number(item.id);
  if (!Number.isFinite(id)) return null;

  const nombre =
    typeof item.nombre === 'string' && item.nombre.trim().length > 0
      ? item.nombre
      : 'Producto';
  const rawCat = item.categoria;
  const categoria: ProductCategory =
    typeof rawCat === 'string' &&
    (PRODUCT_CATEGORIES as readonly string[]).includes(rawCat)
      ? (rawCat as ProductCategory)
      : 'Otros';
  const rawQty = Number(item.cantidad);
  const cantidad = Number.isFinite(rawQty) ? Math.max(0, rawQty) : 0;
  const rawMin = Number(item.minimo);
  const minimo = Number.isFinite(rawMin) ? Math.max(0, rawMin) : 1;

  return {
    id,
    nombre,
    categoria,
    cantidad,
    minimo,
    vencimiento:
      typeof item.vencimiento === 'string' ? item.vencimiento : null,
    foto_url: typeof item.foto_url === 'string' ? item.foto_url : null,
    codigo_barras:
      typeof item.codigo_barras === 'string' ? item.codigo_barras : null,
    actualizado_en:
      typeof item.actualizado_en === 'string' ? item.actualizado_en : undefined,
  };
}

function readLocalProducts(): Product[] {
  try {
    const cleanStarted = window.localStorage.getItem(LOCAL_CLEAN_RESET_KEY);
    if (!cleanStarted) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, '[]');
      window.localStorage.removeItem(LOCAL_PHOTO_MAP_KEY);
      window.localStorage.setItem(LOCAL_CLEAN_RESET_KEY, '1');
      return [];
    }
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeProduct)
      .filter((item): item is Product => item !== null);
  } catch {
    return [];
  }
}

function writeLocalProducts(list: Product[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalPhotoMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PHOTO_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalPhotoForId(id: number, fotoUrl: string | null | undefined): void {
  try {
    const map = readLocalPhotoMap();
    if (fotoUrl) {
      map[String(id)] = fotoUrl;
    } else {
      delete map[String(id)];
    }
    window.localStorage.setItem(LOCAL_PHOTO_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalBarcodeMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_BARCODE_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalBarcodeForId(id: number, barcode: string | null | undefined): void {
  try {
    const map = readLocalBarcodeMap();
    const clean = typeof barcode === 'string' ? barcode.replace(/\D/g, '').trim() : '';
    if (clean.length >= 6) {
      map[String(id)] = clean;
    } else {
      delete map[String(id)];
    }
    window.localStorage.setItem(LOCAL_BARCODE_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeLookupName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)\s+(g|gr|kg|ml|l|lt|oz|pzas?)\b/gi, '$1$2')
    .replace(/\s+/g, ' ');
}

function readExistingLocalProductsOnly(): Product[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeProduct)
      .filter((item): item is Product => item !== null);
  } catch {
    return [];
  }
}

function isMissingColumnError(message: string, column: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes(column.toLowerCase()) && (lower.includes('column') || lower.includes('schema'));
}

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [localPendingSyncCount, setLocalPendingSyncCount] = useState(0);
  const [migratingLocalToCloud, setMigratingLocalToCloud] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('inventario');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ProductCategory>('Todas');
  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [scannedPhotoUrl, setScannedPhotoUrl] = useState<string | null>(null);
  const [scannedBarcode, setScannedBarcode] = useState<string | null>(null);
  const [isQuickBarcodeOpen, setIsQuickBarcodeOpen] = useState(false);
  const [highlightedProductId, setHighlightedProductId] = useState<number | null>(null);
  const [barcodeMatchNotice, setBarcodeMatchNotice] = useState<{
    id: number;
    nombre: string;
    barcode: string;
  } | null>(null);
  const [frequentProducts, setFrequentProducts] = useState<FrequentProductItem[]>(
    () => readFrequentProducts()
  );
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const quickScanInputRef = useRef<HTMLInputElement>(null);
  const clearedPhotoIdsRef = useRef<Set<number>>(new Set());
  const clearedBarcodeIdsRef = useRef<Set<number>>(new Set());

  const handleQuickScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 880, 0.82);
      setScannedBarcode(null);
      setScannedPhotoUrl(compressed);
      setIsAddSheetOpen(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo abrir la foto tomada.'
      );
    }
  };

  const mergeRemoteRows = useCallback((rows: unknown[]): Product[] => {
    const localPhotos = readLocalPhotoMap();
    const localBarcodes = readLocalBarcodeMap();
    return rows
      .map(sanitizeProduct)
      .filter((item): item is Product => item !== null)
      .map((item) => ({
        ...item,
        foto_url: item.foto_url ?? localPhotos[String(item.id)] ?? null,
        codigo_barras: item.codigo_barras ?? localBarcodes[String(item.id)] ?? null,
      }));
  }, []);

  const fetchProducts = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }

    if (!isSupabaseConfigured || !supabase) {
      setProducts(readLocalProducts());
      setLocalPendingSyncCount(0);
      if (!silent && supabaseConfigError) {
        setErrorMsg(supabaseConfigError);
      }
      if (!silent) setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('productos')
      .select('*')
      .order('id', { ascending: false });

    if (error) {
      if (!silent) {
        setErrorMsg('No se pudieron cargar los productos: ' + error.message);
      }
    } else {
      const merged = mergeRemoteRows(Array.isArray(data) ? data : []);
      setProducts(merged);
      if (merged.length === 0) {
        setLocalPendingSyncCount(readExistingLocalProductsOnly().length);
      } else {
        setLocalPendingSyncCount(0);
      }
    }
    if (!silent) setLoading(false);
  }, [mergeRemoteRows]);

  useEffect(() => {
    void fetchProducts(false);
  }, [fetchProducts]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    const client = supabase;
    const channel = client
      .channel('productos-house-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'productos' },
        (payload) => {
          const localPhotos = readLocalPhotoMap();
          const localBarcodes = readLocalBarcodeMap();

          if (payload.eventType === 'DELETE') {
            const deletedId = Number((payload.old as { id?: unknown } | null)?.id);
            if (Number.isFinite(deletedId)) {
              setProducts((prev) => prev.filter((item) => item.id !== deletedId));
            }
            return;
          }

          const rawNew =
            payload.new && typeof payload.new === 'object'
              ? (payload.new as Record<string, unknown>)
              : null;
          const sanitized = sanitizeProduct(payload.new);
          if (!sanitized) return;

          if (payload.eventType === 'INSERT') {
            const hydrated: Product = {
              ...sanitized,
              foto_url:
                sanitized.foto_url ?? localPhotos[String(sanitized.id)] ?? null,
              codigo_barras:
                sanitized.codigo_barras ??
                localBarcodes[String(sanitized.id)] ??
                null,
            };
            setLocalPendingSyncCount(0);
            setProducts((prev) => {
              if (prev.some((item) => item.id === hydrated.id)) {
                return prev.map((item) => (item.id === hydrated.id ? hydrated : item));
              }
              return [hydrated, ...prev];
            });
            return;
          }

          if (payload.eventType === 'UPDATE') {
            const hasValidRemotePhoto =
              typeof rawNew?.foto_url === 'string' &&
              rawNew.foto_url.trim().length > 0;
            const photoWasNullInPayload =
              Boolean(rawNew) &&
              'foto_url' in rawNew! &&
              rawNew!.foto_url === null;
            const photoExplicitlyCleared = clearedPhotoIdsRef.current.has(
              sanitized.id
            );

            const hasValidRemoteBarcode =
              typeof rawNew?.codigo_barras === 'string' &&
              rawNew.codigo_barras.trim().length > 0;
            const barcodeExplicitlyCleared = clearedBarcodeIdsRef.current.has(
              sanitized.id
            );

            let shouldVerifyRemotePhotoNull = false;

            setProducts((prev) =>
              prev.map((item) => {
                if (item.id !== sanitized.id) return item;

                let resolvedPhoto: string | null;
                if (hasValidRemotePhoto) {
                  resolvedPhoto = sanitized.foto_url ?? null;
                } else if (photoExplicitlyCleared) {
                  resolvedPhoto = null;
                } else {
                  resolvedPhoto =
                    item.foto_url ?? localPhotos[String(sanitized.id)] ?? null;
                  if (photoWasNullInPayload && item.foto_url) {
                    shouldVerifyRemotePhotoNull = true;
                  }
                }

                let resolvedBarcode: string | null;
                if (hasValidRemoteBarcode) {
                  resolvedBarcode = sanitized.codigo_barras ?? null;
                } else if (barcodeExplicitlyCleared) {
                  resolvedBarcode = null;
                } else {
                  resolvedBarcode =
                    item.codigo_barras ??
                    localBarcodes[String(sanitized.id)] ??
                    null;
                }

                return {
                  ...sanitized,
                  foto_url: resolvedPhoto,
                  codigo_barras: resolvedBarcode,
                };
              })
            );

            if (shouldVerifyRemotePhotoNull) {
              void client
                .from('productos')
                .select('foto_url')
                .eq('id', sanitized.id)
                .maybeSingle()
                .then(({ data: remoteRow, error: remoteErr }) => {
                  if (remoteErr || !remoteRow) return;
                  const truePhoto =
                    typeof remoteRow.foto_url === 'string' &&
                    remoteRow.foto_url.trim().length > 0
                      ? remoteRow.foto_url
                      : null;
                  if (truePhoto === null) {
                    const hasLocalFallback = Boolean(
                      readLocalPhotoMap()[String(sanitized.id)]
                    );
                    if (!hasLocalFallback) {
                      setProducts((curr) =>
                        curr.map((p) =>
                          p.id === sanitized.id ? { ...p, foto_url: null } : p
                        )
                      );
                    }
                  } else {
                    setProducts((curr) =>
                      curr.map((p) =>
                        p.id === sanitized.id ? { ...p, foto_url: truePhoto } : p
                      )
                    );
                  }
                });
            }
          }
        }
      )
      .subscribe();

    const handleResumeSync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void fetchProducts(true);
      }
    };
    const handleOnlineSync = () => {
      void fetchProducts(true);
    };

    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('online', handleOnlineSync);

    return () => {
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('online', handleOnlineSync);
      void client.removeChannel(channel);
    };
  }, [fetchProducts]);

  useEffect(() => {
    if (!previewProduct) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewProduct(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [previewProduct]);

  const insertProductInSupabase = async (
    newProduct: NewProductInput
  ): Promise<{ saved: Product | null; errorMessage?: string }> => {
    if (!supabase) return { saved: null, errorMessage: 'Supabase no configurado.' };

    const basePayload: Record<string, unknown> = {
      nombre: newProduct.nombre,
      categoria: newProduct.categoria,
      cantidad: newProduct.cantidad,
      minimo: newProduct.minimo,
      vencimiento: newProduct.vencimiento ?? null,
      foto_url: newProduct.foto_url ?? null,
      codigo_barras: newProduct.codigo_barras ?? null,
      actualizado_en: new Date().toISOString(),
    };

    const optionalCols = ['codigo_barras', 'foto_url', 'vencimiento', 'actualizado_en'];
    let currentPayload = { ...basePayload };

    for (let attempt = 0; attempt <= optionalCols.length; attempt++) {
      const { data, error } = await supabase
        .from('productos')
        .insert([currentPayload])
        .select();

      if (!error && data && data.length > 0) {
        const saved = sanitizeProduct(data[0]) ?? (data[0] as Product);
        if (newProduct.foto_url && !saved.foto_url) {
          saveLocalPhotoForId(saved.id, newProduct.foto_url);
        }
        if (newProduct.codigo_barras && !saved.codigo_barras) {
          saveLocalBarcodeForId(saved.id, newProduct.codigo_barras);
        }
        return {
          saved: {
            ...saved,
            foto_url: saved.foto_url ?? newProduct.foto_url ?? null,
            codigo_barras: saved.codigo_barras ?? newProduct.codigo_barras ?? null,
          },
        };
      }

      if (!error) {
        return { saved: null, errorMessage: 'No se recibió confirmación al guardar.' };
      }

      const missingCol = optionalCols.find(
        (col) => col in currentPayload && isMissingColumnError(error.message, col)
      );
      if (!missingCol) {
        return { saved: null, errorMessage: error.message };
      }
      const nextPayload = { ...currentPayload };
      delete nextPayload[missingCol];
      currentPayload = nextPayload;
    }

    return { saved: null, errorMessage: 'No se pudo guardar el producto en Supabase.' };
  };

  const updateProductInSupabase = async (
    id: number,
    payload: Record<string, unknown>
  ): Promise<{ errorMessage?: string }> => {
    if (!supabase) return { errorMessage: 'Supabase no configurado.' };

    const optionalCols = ['codigo_barras', 'foto_url', 'vencimiento', 'actualizado_en'];
    let currentPayload = { ...payload };

    for (let attempt = 0; attempt <= optionalCols.length; attempt++) {
      const { error } = await supabase
        .from('productos')
        .update(currentPayload)
        .eq('id', id);

      if (!error) {
        if (typeof payload.foto_url === 'string' || payload.foto_url === null) {
          if (!('foto_url' in currentPayload)) {
            saveLocalPhotoForId(id, payload.foto_url as string | null);
          }
        }
        if (typeof payload.codigo_barras === 'string' || payload.codigo_barras === null) {
          if (!('codigo_barras' in currentPayload)) {
            saveLocalBarcodeForId(id, payload.codigo_barras as string | null);
          }
        }
        return {};
      }

      const missingCol = optionalCols.find(
        (col) => col in currentPayload && isMissingColumnError(error.message, col)
      );
      if (!missingCol) {
        return { errorMessage: error.message };
      }
      const nextPayload = { ...currentPayload };
      delete nextPayload[missingCol];
      currentPayload = nextPayload;
    }

    return { errorMessage: 'No se pudo actualizar el producto en Supabase.' };
  };

  const migrateLocalProductsToCloud = async () => {
    if (!isSupabaseConfigured || !supabase || migratingLocalToCloud) return;
    const localItems = readExistingLocalProductsOnly();
    if (localItems.length === 0) {
      setLocalPendingSyncCount(0);
      return;
    }

    setMigratingLocalToCloud(true);
    setErrorMsg('');
    const uploaded: Product[] = [];

    for (const item of localItems) {
      const { saved, errorMessage } = await insertProductInSupabase({
        nombre: item.nombre,
        categoria: item.categoria,
        cantidad: item.cantidad,
        minimo: item.minimo,
        vencimiento: item.vencimiento ?? null,
        foto_url: item.foto_url ?? null,
        codigo_barras: item.codigo_barras ?? null,
      });
      if (errorMessage) {
        setErrorMsg('Error al subir productos a la nube: ' + errorMessage);
        setMigratingLocalToCloud(false);
        return;
      }
      if (saved) uploaded.push(saved);
    }

    setProducts(uploaded);
    setLocalPendingSyncCount(0);
    setMigratingLocalToCloud(false);
  };

  const addProduct = async (newProduct: NewProductInput): Promise<boolean> => {
    setErrorMsg('');

    if (!isSupabaseConfigured || !supabase) {
      const created: Product = {
        id: Date.now(),
        ...newProduct,
        codigo_barras: newProduct.codigo_barras ?? null,
        actualizado_en: new Date().toISOString(),
      };
      setProducts((prev) => {
        const next = [created, ...prev];
        writeLocalProducts(next);
        return next;
      });
      setFrequentProducts(
        recordFrequentProduct({
          nombre: newProduct.nombre,
          categoria: newProduct.categoria,
          minimo: newProduct.minimo,
        })
      );
      return true;
    }

    const { saved, errorMessage } = await insertProductInSupabase(newProduct);
    if (errorMessage || !saved) {
      setErrorMsg('Error al guardar: ' + (errorMessage || 'Error desconocido'));
      return false;
    }

    setLocalPendingSyncCount(0);
    setProducts((prev) => {
      if (prev.some((item) => item.id === saved.id)) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    setFrequentProducts(
      recordFrequentProduct({
        nombre: newProduct.nombre,
        categoria: newProduct.categoria,
        minimo: newProduct.minimo,
      })
    );
    return true;
  };

  const updateQuantity = async (id: number, delta: number) => {
    const current = products.find((p) => p.id === id);
    if (!current) return;

    const newQty = Math.max(0, current.cantidad + delta);
    const updatedAt = new Date().toISOString();

    if (delta > 0) {
      setFrequentProducts(
        recordFrequentProduct({
          nombre: current.nombre,
          categoria: current.categoria,
          minimo: current.minimo,
        })
      );
    }

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.id === id ? { ...p, cantidad: newQty, actualizado_en: updatedAt } : p
      );
      if (!isSupabaseConfigured) writeLocalProducts(next);
      return next;
    });

    if (!isSupabaseConfigured || !supabase) return;

    const { errorMessage: qtyErr } = await updateProductInSupabase(id, {
      cantidad: newQty,
      actualizado_en: updatedAt,
    });

    if (qtyErr) {
      setErrorMsg('Error al actualizar cantidad: ' + qtyErr);
      void fetchProducts(true);
    }
  };

  const addStockToExistingProduct = async (
    id: number,
    amountToAdd: number,
    fotoUrl?: string | null,
    codigoBarras?: string | null
  ): Promise<boolean> => {
    setErrorMsg('');
    const current = products.find((p) => p.id === id);
    if (!current) return false;

    const addAmount = Math.max(1, Math.round(Number(amountToAdd) || 0));
    const newQty = Math.max(0, current.cantidad + addAmount);
    const updatedAt = new Date().toISOString();
    const nextFoto = current.foto_url || fotoUrl || null;
    const nextBarcode = current.codigo_barras || codigoBarras || null;

    setFrequentProducts(
      recordFrequentProduct({
        nombre: current.nombre,
        categoria: current.categoria,
        minimo: current.minimo,
      })
    );

    if (!isSupabaseConfigured || !supabase) {
      setProducts((prev) => {
        const next = prev.map((p) =>
          p.id === id
            ? {
                ...p,
                cantidad: newQty,
                foto_url: nextFoto,
                codigo_barras: nextBarcode,
                actualizado_en: updatedAt,
              }
            : p
        );
        writeLocalProducts(next);
        return next;
      });
      return true;
    }

    const updatePayload: Record<string, unknown> = {
      cantidad: newQty,
      actualizado_en: updatedAt,
    };
    if (!current.foto_url && fotoUrl) {
      updatePayload.foto_url = fotoUrl;
    }
    if (!current.codigo_barras && codigoBarras) {
      updatePayload.codigo_barras = codigoBarras;
    }

    const { errorMessage } = await updateProductInSupabase(id, updatePayload);
    if (errorMessage) {
      setErrorMsg('Error al sumar al inventario: ' + errorMessage);
      return false;
    }

    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              cantidad: newQty,
              foto_url: nextFoto,
              codigo_barras: nextBarcode,
              actualizado_en: updatedAt,
            }
          : p
      )
    );
    return true;
  };

  const handleDeductIngredients = async (
    deductions: Array<{ id: number; amount: number }>
  ) => {
    for (const d of deductions) {
      if (d.amount > 0) {
        await updateQuantity(d.id, -d.amount);
      }
    }
  };

  const handleAddMissingToShopping = async (name: string): Promise<boolean> => {
    return addProduct({
      nombre: name,
      categoria: 'Despensa',
      cantidad: 0,
      minimo: 1,
      vencimiento: null,
    });
  };

  const updateProduct = async (
    id: number,
    updates: NewProductInput
  ): Promise<boolean> => {
    setErrorMsg('');
    const updatedAt = new Date().toISOString();

    if (!isSupabaseConfigured || !supabase) {
      setProducts((prev) => {
        const next = prev.map((p) =>
          p.id === id ? { ...p, ...updates, actualizado_en: updatedAt } : p
        );
        writeLocalProducts(next);
        return next;
      });
      return true;
    }

    if (updates.foto_url === null) {
      clearedPhotoIdsRef.current.add(id);
      saveLocalPhotoForId(id, null);
      window.setTimeout(() => {
        clearedPhotoIdsRef.current.delete(id);
      }, 6000);
    } else if (typeof updates.foto_url === 'string' && updates.foto_url) {
      clearedPhotoIdsRef.current.delete(id);
    }

    if (updates.codigo_barras === null) {
      clearedBarcodeIdsRef.current.add(id);
      saveLocalBarcodeForId(id, null);
      window.setTimeout(() => {
        clearedBarcodeIdsRef.current.delete(id);
      }, 6000);
    } else if (typeof updates.codigo_barras === 'string' && updates.codigo_barras) {
      clearedBarcodeIdsRef.current.delete(id);
    }

    const { errorMessage } = await updateProductInSupabase(id, {
      ...updates,
      actualizado_en: updatedAt,
    });

    if (errorMessage) {
      clearedPhotoIdsRef.current.delete(id);
      clearedBarcodeIdsRef.current.delete(id);
      setErrorMsg('Error al actualizar producto: ' + errorMessage);
      return false;
    }

    setProducts((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, ...updates, actualizado_en: updatedAt } : p
      )
    );
    return true;
  };

  const deleteProduct = async (id: number) => {
    setErrorMsg('');

    if (!isSupabaseConfigured || !supabase) {
      setProducts((prev) => {
        const next = prev.filter((p) => p.id !== id);
        writeLocalProducts(next);
        return next;
      });
      return;
    }

    const { error } = await supabase.from('productos').delete().eq('id', id);

    if (error) {
      setErrorMsg('Error al eliminar: ' + error.message);
      return;
    }

    saveLocalPhotoForId(id, null);
    saveLocalBarcodeForId(id, null);
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const clearAllProducts = async () => {
    setErrorMsg('');
    setClearingAll(true);

    if (!isSupabaseConfigured || !supabase) {
      writeLocalProducts([]);
      try {
        window.localStorage.removeItem(LOCAL_PHOTO_MAP_KEY);
        window.localStorage.removeItem(LOCAL_BARCODE_MAP_KEY);
      } catch {
        // Ignore storage errors
      }
      setProducts([]);
      setConfirmClearAll(false);
      setClearingAll(false);
      return;
    }

    const ids = products.map((p) => p.id);
    if (ids.length > 0) {
      const { error } = await supabase.from('productos').delete().in('id', ids);
      if (error) {
        setErrorMsg('Error al vaciar inventario: ' + error.message);
        setClearingAll(false);
        return;
      }
    }

    try {
      window.localStorage.removeItem(LOCAL_PHOTO_MAP_KEY);
      window.localStorage.removeItem(LOCAL_BARCODE_MAP_KEY);
    } catch {
      // Ignore storage errors
    }
    setProducts([]);
    setConfirmClearAll(false);
    setClearingAll(false);
  };

  const metrics = useMemo(() => {
    const lowStock = products.filter((p) => p.cantidad <= p.minimo).length;
    const outOfStock = products.filter((p) => p.cantidad <= 0).length;
    const optimal = Math.max(0, products.length - lowStock);
    const healthPct =
      products.length > 0 ? Math.round((optimal / products.length) * 100) : 100;

    return {
      total: products.length,
      optimal,
      lowStock,
      outOfStock,
      healthPct,
      totalAlerts: lowStock,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch = p.nombre
        .toLowerCase()
        .includes(search.trim().toLowerCase());
      const matchesCategory =
        categoryFilter === 'Todas' || p.categoria === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [products, search, categoryFilter]);

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (metrics.healthPct / 100) * ringCircumference;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 lg:pb-12">
      <header className="lg:sticky lg:top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('inventario')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Inventario de Casa
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('inventario')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'inventario'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Despensa ({metrics.total})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('alertas')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'alertas'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Alertas ({metrics.totalAlerts})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compras')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'compras'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Lista Súper ({metrics.lowStock})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('recetas')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'recetas'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Recetas IA
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => exportProductsCsv(filteredProducts)}
              disabled={products.length === 0}
              aria-label="Exportar inventario a CSV"
              className="lg:hidden flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-40"
            >
              <Download className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setIsQuickBarcodeOpen(true)}
              aria-label="Lector de códigos de barras"
              className="hidden lg:inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <ScanBarcode className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Lector</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScannedPhotoUrl(null);
                setScannedBarcode(null);
                setIsAddSheetOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 lg:px-4 h-10 rounded-xl bg-emerald-700 text-xs lg:text-sm font-semibold text-white hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="lg:hidden">Agregar</span>
              <span className="hidden lg:inline">Agregar producto</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchProducts(false)}
              className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reintentar</span>
            </button>
          </div>
        )}

        {isSupabaseConfigured && localPendingSyncCount > 0 && products.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <span>
              Tienes{' '}
              <strong className="font-semibold">{localPendingSyncCount}</strong>{' '}
              {localPendingSyncCount === 1
                ? 'producto guardado en este dispositivo'
                : 'productos guardados en este dispositivo'}
              . ¿Quieres subirlos a Supabase para compartirlos en tu casa?
            </span>
            <button
              type="button"
              disabled={migratingLocalToCloud}
              onClick={() => void migrateLocalProductsToCloud()}
              className="px-4 min-h-[38px] rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
            >
              {migratingLocalToCloud ? 'Subiendo...' : 'Subir a la nube'}
            </button>
          </div>
        )}

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7 relative rounded-3xl overflow-hidden bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 min-h-[190px] sm:min-h-[210px] flex items-end shadow-sm">
            {!heroImgFailed && (
              <img
                src={HERO_BANNER_SRC}
                alt="Despensa organizada con frascos de pasta, granos y hierbas frescas"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <div
              className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15"
              aria-hidden="true"
            />

            <div className="relative z-10 w-full p-5 sm:p-6 flex items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-emerald-200">
                  {isSupabaseConfigured ? 'Sincronizado en la nube' : 'Guardado en este dispositivo'}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                  Tu despensa al día
                </h1>
                <p className="text-xs sm:text-sm text-slate-200 font-mono tabular-nums">
                  {metrics.total} productos · {metrics.lowStock} por reponer
                </p>
              </div>

              <div className="flex flex-col items-center shrink-0 bg-slate-950/55 backdrop-blur-sm rounded-2xl px-3.5 py-2.5 border border-white/15">
                <div className="relative h-14 w-14 flex items-center justify-center">
                  <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
                    <circle
                      cx="28"
                      cy="28"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.2)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={ringRadius}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <span className="absolute font-mono text-xs font-bold tabular-nums text-white">
                    {metrics.healthPct}%
                  </span>
                </div>
                <span className="mt-0.5 text-[11px] font-medium text-slate-200">
                  Óptimo
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('inventario')}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 text-left shadow-xs hover:border-emerald-300 active:scale-[0.98] transition-all flex flex-col justify-between min-h-[92px]"
            >
              <span className="text-xs font-medium text-slate-500">En nivel óptimo</span>
              <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-700">
                {metrics.optimal}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('compras')}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 text-left shadow-xs hover:border-amber-300 active:scale-[0.98] transition-all flex flex-col justify-between min-h-[92px]"
            >
              <span className="text-xs font-medium text-slate-500">Por comprar</span>
              <span
                className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                  metrics.lowStock > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {metrics.lowStock}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alertas')}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 text-left shadow-xs hover:border-red-300 active:scale-[0.98] transition-all flex flex-col justify-between min-h-[92px]"
            >
              <span className="text-xs font-medium text-slate-500">Agotados</span>
              <span
                className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                  metrics.outOfStock > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {metrics.outOfStock}
              </span>
            </button>

            <button
              type="button"
              onClick={() => exportProductsCsv(filteredProducts)}
              disabled={products.length === 0}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 text-left shadow-xs hover:border-slate-300 active:scale-[0.98] disabled:opacity-50 transition-all flex flex-col justify-between min-h-[92px]"
            >
              <span className="text-xs font-medium text-slate-500">Respaldo</span>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Download className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Exportar CSV</span>
              </span>
            </button>
          </div>
        </section>

        {activeTab === 'inventario' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 sm:max-w-md">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Buscar en tu despensa..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (barcodeMatchNotice) setBarcodeMatchNotice(null);
                    if (highlightedProductId !== null) setHighlightedProductId(null);
                  }}
                  aria-label="Buscar producto"
                  className="w-full h-11 rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="relative flex-1 sm:flex-initial">
                  <select
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(e.target.value as 'Todas' | ProductCategory)
                    }
                    aria-label="Filtrar por categoría"
                    className="w-full sm:w-48 appearance-none h-11 rounded-2xl border border-slate-200 bg-white pl-3.5 pr-9 text-xs font-semibold text-slate-700 shadow-2xs focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 cursor-pointer"
                  >
                    <option value="Todas">Todas las categorías</option>
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => quickScanInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 h-11 rounded-2xl bg-emerald-700 text-xs font-semibold text-white shadow-xs hover:bg-emerald-800 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Foto</span>
                </button>
              </div>
            </div>

            {products.length > 0 && (
              <div className="flex items-center justify-end">
                {confirmClearAll ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2">
                    <span className="text-xs font-medium text-red-800">
                      ¿Eliminar todos los productos?
                    </span>
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => void clearAllProducts()}
                      className="px-3 min-h-[36px] rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {clearingAll ? 'Borrando...' : 'Sí, vaciar todo'}
                    </button>
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => setConfirmClearAll(false)}
                      className="px-3 min-h-[36px] rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Vaciar despensa</span>
                  </button>
                )}
              </div>
            )}

            {barcodeMatchNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
                <div className="flex items-center gap-2 min-w-0">
                  <ScanBarcode className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    Producto encontrado ({barcodeMatchNotice.barcode}):{' '}
                    <strong className="font-semibold">{barcodeMatchNotice.nombre}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setBarcodeMatchNotice(null);
                    setHighlightedProductId(null);
                  }}
                  className="font-semibold text-emerald-800 underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Ver todos
                </button>
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[1, 2, 3, 4].map((card) => (
                  <div
                    key={card}
                    className="bg-white border border-slate-200 rounded-2xl p-4 h-32 animate-pulse flex flex-col justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 rounded-xl bg-slate-200" />
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-36 rounded bg-slate-200" />
                        <div className="h-3 w-24 rounded bg-slate-100" />
                      </div>
                    </div>
                    <div className="h-9 w-28 ml-auto rounded-xl bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : filteredProducts.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    highlighted={highlightedProductId === product.id}
                    onUpdateQty={updateQuantity}
                    onUpdateProduct={updateProduct}
                    onDelete={deleteProduct}
                    onPreviewPhoto={setPreviewProduct}
                  />
                ))}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
                <p className="font-display text-base font-bold text-slate-900">
                  {products.length === 0
                    ? 'Aún no tienes productos en tu despensa'
                    : 'No encontramos productos con ese filtro'}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {products.length === 0
                    ? 'Toca "Agregar" para registrar tu primer artículo.'
                    : 'Prueba borrando la búsqueda o eligiendo otra categoría.'}
                </p>
                {products.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setIsAddSheetOpen(true)}
                    className="mt-5 inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Agregar producto</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCategoryFilter('Todas');
                    }}
                    className="mt-5 px-5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === 'alertas' && (
          <AlertsPanel
            products={products}
            onUpdateQty={updateQuantity}
            onPreviewPhoto={setPreviewProduct}
          />
        )}

        {activeTab === 'compras' && (
          <ShoppingList
            products={products}
            onRestock={updateQuantity}
            onPreviewPhoto={setPreviewProduct}
          />
        )}

        {activeTab === 'recetas' && (
          <RecipesPanel
            products={products}
            onOpenAdd={() => {
              setScannedPhotoUrl(null);
              setScannedBarcode(null);
              setIsAddSheetOpen(true);
            }}
            onPreviewPhoto={setPreviewProduct}
            onDeductIngredients={handleDeductIngredients}
            onAddMissingToShopping={handleAddMissingToShopping}
          />
        )}
      </main>

      <nav
        aria-label="Navegación inferior"
        className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => setActiveTab('inventario')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'inventario' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Package className="h-[22px] w-[22px]" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-tight mt-1">
              Despensa
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alertas')}
            className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'alertas' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <div className="relative">
              <AlertTriangle className="h-[22px] w-[22px]" aria-hidden="true" />
              {metrics.totalAlerts > 0 && (
                <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white font-mono text-[10px] font-bold tabular-nums flex items-center justify-center">
                  {metrics.totalAlerts}
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold tracking-tight mt-1">
              Alertas
            </span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setIsQuickBarcodeOpen(true)}
              aria-label="Lector de códigos de barras"
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm hover:bg-emerald-800 active:scale-95 transition-all"
            >
              <ScanBarcode className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('recetas')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'recetas' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <ChefHat className="h-[22px] w-[22px]" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-tight mt-1">
              Recetas
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('compras')}
            className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'compras' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <div className="relative">
              <ShoppingCart className="h-[22px] w-[22px]" aria-hidden="true" />
              {metrics.lowStock > 0 && (
                <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-700 text-white font-mono text-[10px] font-bold tabular-nums flex items-center justify-center">
                  {metrics.lowStock}
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold tracking-tight mt-1">
              Súper
            </span>
          </button>
        </div>
      </nav>

      <input
        ref={quickScanInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleQuickScanFile}
        className="hidden"
      />

      <ProductForm
        isOpen={isAddSheetOpen}
        onClose={() => {
          setIsAddSheetOpen(false);
          setScannedPhotoUrl(null);
          setScannedBarcode(null);
        }}
        onAdd={addProduct}
        onAddExistingStock={addStockToExistingProduct}
        existingProducts={products}
        initialPhotoUrl={scannedPhotoUrl}
        initialBarcode={scannedBarcode}
        frequentProducts={frequentProducts}
        onRemoveFrequent={(name) =>
          setFrequentProducts(removeFrequentProduct(name))
        }
      />

      <BarcodeScannerModal
        isOpen={isQuickBarcodeOpen}
        barcodeOnly
        title="Buscar producto por código"
        onClose={() => setIsQuickBarcodeOpen(false)}
        onBarcodeDetected={(code) => {
          setIsQuickBarcodeOpen(false);
          const clean = code.replace(/\D/g, '').trim();
          if (!clean) return;

          let found = products.find(
            (item) =>
              typeof item.codigo_barras === 'string' &&
              item.codigo_barras.replace(/\D/g, '').trim() === clean
          );

          if (!found) {
            const localCatalogMatch = lookupLocalBarcode(clean);
            if (localCatalogMatch) {
              const targetName = normalizeLookupName(localCatalogMatch.nombre);
              found = products.find(
                (item) => normalizeLookupName(item.nombre) === targetName
              );
            }
          }

          if (found) {
            setActiveTab('inventario');
            setCategoryFilter('Todas');
            setSearch(found.nombre);
            setHighlightedProductId(found.id);
            setBarcodeMatchNotice({
              id: found.id,
              nombre: found.nombre,
              barcode: clean,
            });
            window.setTimeout(() => {
              document
                .getElementById(`product-card-${found!.id}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 80);
            return;
          }

          setScannedPhotoUrl(null);
          setScannedBarcode(clean);
          setIsAddSheetOpen(true);
        }}
      />

      {previewProduct && previewProduct.foto_url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto de ${previewProduct.nombre}`}
          onClick={() => setPreviewProduct(null)}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-slate-900 truncate">
                  {previewProduct.nombre}
                </p>
                <p className="text-xs text-slate-500">
                  {previewProduct.categoria} · {previewProduct.cantidad} disponibles
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                aria-label="Cerrar vista previa"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-slate-100">
              <img
                src={previewProduct.foto_url}
                alt={previewProduct.nombre}
                referrerPolicy="no-referrer"
                className="w-full max-h-[65vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
