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

export type WeekDay =
  | 'Lunes'
  | 'Martes'
  | 'Miércoles'
  | 'Jueves'
  | 'Viernes'
  | 'Sábado'
  | 'Domingo';

export const WEEK_DAYS: WeekDay[] = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

export interface RecipeIngredientInput {
  nombre: string;
  categoria: string;
  cantidad: number;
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

export interface PlannedRecipeEntry {
  id: string;
  day: WeekDay;
  recipe: GeneratedRecipe;
  savedAt: string;
}

export interface GenerateRecipesResponse {
  recetas: GeneratedRecipe[];
}
