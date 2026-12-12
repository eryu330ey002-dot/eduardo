import {
  Box,
  Droplets,
  Package,
  Refrigerator,
  Snowflake,
  type LucideIcon,
} from 'lucide-react';
import { NewProductInput, ProductCategory } from '../types/product';

export interface CategoryStyle {
  icon: LucideIcon;
  tileBg: string;
  tileText: string;
  activeBtn: string;
}

export const CATEGORY_STYLES: Record<ProductCategory, CategoryStyle> = {
  Despensa: {
    icon: Package,
    tileBg: 'bg-emerald-50',
    tileText: 'text-emerald-700',
    activeBtn: 'border-emerald-600 bg-emerald-50 text-emerald-900',
  },
  Refrigerador: {
    icon: Refrigerator,
    tileBg: 'bg-sky-50',
    tileText: 'text-sky-700',
    activeBtn: 'border-sky-600 bg-sky-50 text-sky-900',
  },
  Congelador: {
    icon: Snowflake,
    tileBg: 'bg-indigo-50',
    tileText: 'text-indigo-700',
    activeBtn: 'border-indigo-600 bg-indigo-50 text-indigo-900',
  },
  Limpieza: {
    icon: Droplets,
    tileBg: 'bg-teal-50',
    tileText: 'text-teal-700',
    activeBtn: 'border-teal-600 bg-teal-50 text-teal-900',
  },
  Otros: {
    icon: Box,
    tileBg: 'bg-amber-50',
    tileText: 'text-amber-700',
    activeBtn: 'border-amber-600 bg-amber-50 text-amber-900',
  },
};

export interface ProductCardActions {
  onUpdateQty: (id: number, delta: number) => void;
  onUpdateProduct?: (id: number, updates: NewProductInput) => Promise<boolean> | boolean;
  onDelete: (id: number) => void;
}
