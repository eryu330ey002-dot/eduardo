import { Product } from '../types/product';

export type ExpiryState = 'vigente' | 'por_vencer' | 'vencido' | 'sin_fecha';

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDaysUntilExpiry(vencimiento: string | null): number | null {
  if (!vencimiento) return null;
  const parts = vencimiento.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getExpiryState(vencimiento: string | null): ExpiryState {
  const days = getDaysUntilExpiry(vencimiento);
  if (days === null) return 'sin_fecha';
  if (days < 0) return 'vencido';
  if (days <= 7) return 'por_vencer';
  return 'vigente';
}

export function formatExpiryText(vencimiento: string | null): string {
  const days = getDaysUntilExpiry(vencimiento);
  if (days === null) return '';
  if (days < 0) {
    const abs = Math.abs(days);
    return abs === 1 ? 'Venció ayer' : `Venció hace ${abs} días`;
  }
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  if (days <= 7) return `Vence en ${days} días`;
  const parts = vencimiento!.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return `Vence: ${new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d)}`;
}

export function createLocalSeedProducts(): Product[] {
  const now = new Date().toISOString();
  return [
    {
      id: 101,
      nombre: 'Fideos Espagueti 400g',
      categoria: 'Despensa',
      cantidad: 1,
      minimo: 2,
      vencimiento: offsetDate(160),
      actualizado_en: now,
    },
    {
      id: 102,
      nombre: 'Leche entera 1L',
      categoria: 'Refrigerador',
      cantidad: 2,
      minimo: 1,
      vencimiento: offsetDate(4),
      actualizado_en: now,
    },
    {
      id: 103,
      nombre: 'Arroz blanco 1kg',
      categoria: 'Despensa',
      cantidad: 3,
      minimo: 1,
      vencimiento: offsetDate(220),
      actualizado_en: now,
    },
    {
      id: 104,
      nombre: 'Pechuga de pollo',
      categoria: 'Congelador',
      cantidad: 2,
      minimo: 1,
      vencimiento: offsetDate(45),
      actualizado_en: now,
    },
    {
      id: 105,
      nombre: 'Detergente líquido para trastes',
      categoria: 'Limpieza',
      cantidad: 0,
      minimo: 1,
      vencimiento: null,
      actualizado_en: now,
    },
    {
      id: 106,
      nombre: 'Yogur natural',
      categoria: 'Refrigerador',
      cantidad: 1,
      minimo: 2,
      vencimiento: offsetDate(-1),
      actualizado_en: now,
    },
    {
      id: 107,
      nombre: 'Aceite vegetal 1L',
      categoria: 'Despensa',
      cantidad: 2,
      minimo: 1,
      vencimiento: offsetDate(110),
      actualizado_en: now,
    },
    {
      id: 108,
      nombre: 'Papel aluminio',
      categoria: 'Otros',
      cantidad: 1,
      minimo: 1,
      vencimiento: null,
      actualizado_en: now,
    },
  ];
}

export function exportProductsCsv(products: Product[]): void {
  const headers = ['ID', 'Nombre', 'Categoría', 'Cantidad', 'Stock mínimo', 'Vencimiento'];
  const escape = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const rows = products.map((p) =>
    [p.id, p.nombre, p.categoria, p.cantidad, p.minimo, p.vencimiento ?? '']
      .map(escape)
      .join(',')
  );
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `inventario-casa-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function compressImageFile(
  file: File,
  maxDimension = 520,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('El archivo seleccionado no es una imagen válida.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
