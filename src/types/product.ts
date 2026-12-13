export type ProductCategory =
  | 'Despensa'
  | 'Refrigerador'
  | 'Congelador'
  | 'Limpieza'
  | 'Otros';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Despensa',
  'Refrigerador',
  'Congelador',
  'Limpieza',
  'Otros',
];

export interface Product {
  id: number;
  nombre: string;
  categoria: ProductCategory;
  cantidad: number;
  minimo: number;
  vencimiento?: string | null;
  foto_url?: string | null;
  codigo_barras?: string | null;
  actualizado_en?: string;
}

export interface NewProductInput {
  nombre: string;
  categoria: ProductCategory;
  cantidad: number;
  minimo: number;
  vencimiento?: string | null;
  foto_url?: string | null;
  codigo_barras?: string | null;
}
