export type MealPreference =
  | 'Cualquiera'
  | 'Desayuno'
  | 'Almuerzo / Cena'
  | 'Rápida'
  | 'Saludable';

export const MEAL_PREFERENCES: MealPreference[] = [
  'Cualquiera',
  'Desayuno',
  'Almuerzo / Cena',
  'Rápida',
  'Saludable',
];

export interface RecipeIngredientInput {
  nombre: string;
  categoria: string;
  cantidad: number;
  vencimiento: string | null;
  prioritario?: boolean;
}

export interface GeneratedRecipe {
  titulo: string;
  descripcion: string;
  tiempoMinutos: number;
  porciones: number;
  dificultad: 'Fácil' | 'Media' | 'Elaborada';
  ingredientesInventario: string[];
  ingredientesAdicionales: string[];
  pasos: string[];
  consejo?: string;
}

export interface GenerateRecipesResponse {
  recetas: GeneratedRecipe[];
}
