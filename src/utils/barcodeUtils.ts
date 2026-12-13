import { ProductCategory } from '../types/product';

const BARCODE_CATALOG_KEY = 'despensa_barcodes_v1';

export interface SavedBarcodeEntry {
  nombre: string;
  categoria: ProductCategory;
  minimo: number;
  updatedAt: string;
}

interface DetectedBarcodeLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | ImageBitmap
  ) => Promise<DetectedBarcodeLike[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: {
      new (options?: { formats?: string[] }): BarcodeDetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}

export function isNativeBarcodeDetectorSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function';
}

export function createNativeBarcodeDetector(): BarcodeDetectorLike | null {
  if (!isNativeBarcodeDetectorSupported() || !window.BarcodeDetector) return null;
  try {
    return new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
    });
  } catch {
    try {
      return new window.BarcodeDetector();
    } catch {
      return null;
    }
  }
}

export function readBarcodeCatalog(): Record<string, SavedBarcodeEntry> {
  try {
    const raw = window.localStorage.getItem(BARCODE_CATALOG_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedBarcodeEntry>) : {};
  } catch {
    return {};
  }
}

export function lookupLocalBarcode(barcode: string): SavedBarcodeEntry | null {
  const clean = barcode.replace(/\D/g, '').trim();
  if (!clean) return null;
  const map = readBarcodeCatalog();
  return map[clean] ?? null;
}

export function saveLocalBarcode(
  barcode: string | null | undefined,
  entry: { nombre: string; categoria: ProductCategory; minimo: number }
): void {
  if (!barcode) return;
  const clean = barcode.replace(/\D/g, '').trim();
  if (clean.length < 6) return;
  try {
    const map = readBarcodeCatalog();
    map[clean] = {
      nombre: entry.nombre.trim(),
      categoria: entry.categoria,
      minimo: Math.max(0, entry.minimo),
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(BARCODE_CATALOG_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}
