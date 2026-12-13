import { ProductCategory } from '../types/product';

const FREQUENT_PRODUCTS_KEY = 'despensa_frequent_v1';
const MAX_FREQUENT_ITEMS = 24;

export interface FrequentProductItem {
  nombre: string;
  categoria: ProductCategory;
  minimo: number;
  uses: number;
  lastUsedAt: string;
}

export function readFrequentProducts(): FrequentProductItem[] {
  try {
    const raw = window.localStorage.getItem(FREQUENT_PRODUCTS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item): item is FrequentProductItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as FrequentProductItem).nombre === 'string' &&
        (item as FrequentProductItem).nombre.trim().length > 0
    );
  } catch {
    return [];
  }
}

export function recordFrequentProduct(entry: {
  nombre: string;
  categoria: ProductCategory;
  minimo: number;
}): FrequentProductItem[] {
  const cleanName = entry.nombre.trim();
  if (!cleanName) return readFrequentProducts();

  const existing = readFrequentProducts();
  const normalized = cleanName.toLowerCase();
  const idx = existing.findIndex(
    (item) => item.nombre.trim().toLowerCase() === normalized
  );

  const now = new Date().toISOString();
  let updated: FrequentProductItem[];

  if (idx >= 0) {
    updated = existing.map((item, i) =>
      i === idx
        ? {
            nombre: cleanName,
            categoria: entry.categoria,
            minimo: Math.max(0, entry.minimo),
            uses: item.uses + 1,
            lastUsedAt: now,
          }
        : item
    );
  } else {
    updated = [
      {
        nombre: cleanName,
        categoria: entry.categoria,
        minimo: Math.max(0, entry.minimo),
        uses: 1,
        lastUsedAt: now,
      },
      ...existing,
    ];
  }

  updated.sort((a, b) => {
    if (b.uses !== a.uses) return b.uses - a.uses;
    return b.lastUsedAt.localeCompare(a.lastUsedAt);
  });

  const trimmed = updated.slice(0, MAX_FREQUENT_ITEMS);
  try {
    window.localStorage.setItem(FREQUENT_PRODUCTS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  return trimmed;
}

export function removeFrequentProduct(nombre: string): FrequentProductItem[] {
  const normalized = nombre.trim().toLowerCase();
  const filtered = readFrequentProducts().filter(
    (item) => item.nombre.trim().toLowerCase() !== normalized
  );
  try {
    window.localStorage.setItem(FREQUENT_PRODUCTS_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage quota errors
  }
  return filtered;
}
