import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface RecipeInventoryItem {
  nombre: string;
  categoria: string;
  cantidad: number;
  vencimiento: string | null;
  prioritario?: boolean;
}

export interface GeneratedRecipeResult {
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

export class RecipeGenerationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function generateRecipesFromInventory(
  params: {
    selectedItems: RecipeInventoryItem[];
    allAvailableItems: RecipeInventoryItem[];
    preference?: string;
    notes?: string;
  },
  apiKey: string | undefined
): Promise<{ recetas: GeneratedRecipeResult[] }> {
  if (!apiKey) {
    throw new RecipeGenerationError(
      500,
      'No se encontró GEMINI_API_KEY en el servidor. Agrégala en Settings > Secrets (AI Studio) o Settings > Environment Variables (Vercel) y haz Redeploy.'
    );
  }

  const selected = Array.isArray(params.selectedItems) ? params.selectedItems : [];
  const available = Array.isArray(params.allAvailableItems)
    ? params.allAvailableItems
    : [];

  if (selected.length === 0 && available.length === 0) {
    throw new RecipeGenerationError(
      400,
      'Agrega o selecciona al menos un alimento en tu inventario para generar recetas.'
    );
  }

  const formatList = (items: RecipeInventoryItem[]) =>
    items
      .slice(0, 45)
      .map((item) => {
        const exp = item.vencimiento ? `, vence: ${item.vencimiento}` : '';
        const prio = item.prioritario ? ' [PRIORIDAD POR VENCIMIENTO]' : '';
        return `- ${item.nombre} (${item.categoria}, cantidad: ${item.cantidad}${exp})${prio}`;
      })
      .join('\n');

  const hasExplicitSelection = selected.length > 0;
  const preference = (params.preference || 'Cualquiera').trim();
  const notes = (params.notes || '').trim().slice(0, 220);

  const promptParts: string[] = [
    'Eres un chef práctico de cocina casera en español. Tu objetivo es crear 3 recetas reales, sabrosas, claras y fáciles de preparar usando el inventario disponible en casa.',
    `Preferencia de comida: ${preference}.`,
  ];

  if (notes) {
    promptParts.push(`Indicaciones adicionales del usuario: ${notes}`);
  }

  if (hasExplicitSelection) {
    promptParts.push(
      'INGREDIENTES SELECCIONADOS POR EL USUARIO (deben ser los protagonistas de las recetas):',
      formatList(selected)
    );
    if (available.length > 0) {
      promptParts.push(
        'OTROS INGREDIENTES DISPONIBLES EN EL INVENTARIO (puedes combinarlos si enriquecen la receta):',
        formatList(available)
      );
    }
  } else {
    promptParts.push(
      'INVENTARIO COMPLETO DISPONIBLE (elige las mejores combinaciones y da prioridad a los marcados por vencimiento próximo):',
      formatList(available)
    );
  }

  promptParts.push(
    'Reglas importantes:',
    '1. No incluyas productos de limpieza ni artículos no comestibles.',
    '2. En "ingredientesInventario" lista únicamente ingredientes que provienen del inventario proporcionado (con cantidades aproximadas útiles).',
    '3. En "ingredientesAdicionales" lista solo básicos de cocina o complementos mínimos que no estén en el inventario (por ejemplo: sal, pimienta, aceite, agua).',
    '4. Los pasos deben ser concretos, ordenados y claros para cocinar en casa.',
    '5. Toda la respuesta debe estar en español natural.'
  );

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptParts.join('\n\n'),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recetas: {
              type: Type.ARRAY,
              description: 'Lista de 3 recetas prácticas adaptadas al inventario.',
              items: {
                type: Type.OBJECT,
                properties: {
                  titulo: {
                    type: Type.STRING,
                    description: 'Nombre apetitoso y claro de la receta.',
                  },
                  descripcion: {
                    type: Type.STRING,
                    description: 'Breve descripción de 1 o 2 frases del plato.',
                  },
                  tiempoMinutos: {
                    type: Type.INTEGER,
                    description: 'Tiempo total estimado en minutos.',
                  },
                  porciones: {
                    type: Type.INTEGER,
                    description: 'Número de porciones sugeridas.',
                  },
                  dificultad: {
                    type: Type.STRING,
                    description: 'Exactamente una de: Fácil, Media, Elaborada.',
                  },
                  ingredientesInventario: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Ingredientes tomados del inventario del usuario con su medida.',
                  },
                  ingredientesAdicionales: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Condimentos o básicos opcionales no listados en el inventario.',
                  },
                  pasos: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Pasos claros y ordenados para preparar la receta.',
                  },
                  consejo: {
                    type: Type.STRING,
                    description: 'Un consejo breve de aprovechamiento o variación opcional.',
                  },
                },
                required: [
                  'titulo',
                  'descripcion',
                  'tiempoMinutos',
                  'porciones',
                  'dificultad',
                  'ingredientesInventario',
                  'ingredientesAdicionales',
                  'pasos',
                ],
              },
            },
          },
          required: ['recetas'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      recetas?: Array<Partial<GeneratedRecipeResult>>;
    };

    const allowedDifficulties = ['Fácil', 'Media', 'Elaborada'] as const;
    const recetas: GeneratedRecipeResult[] = (parsed.recetas ?? [])
      .filter((r) => Boolean(r && r.titulo && Array.isArray(r.pasos)))
      .slice(0, 4)
      .map((r) => {
        const diff = allowedDifficulties.includes(
          r.dificultad as (typeof allowedDifficulties)[number]
        )
          ? (r.dificultad as (typeof allowedDifficulties)[number])
          : 'Fácil';
        return {
          titulo: String(r.titulo || 'Receta sugerida').trim(),
          descripcion: String(r.descripcion || '').trim(),
          tiempoMinutos: Math.max(5, Math.round(Number(r.tiempoMinutos) || 20)),
          porciones: Math.max(1, Math.round(Number(r.porciones) || 2)),
          dificultad: diff,
          ingredientesInventario: Array.isArray(r.ingredientesInventario)
            ? r.ingredientesInventario.map((s) => String(s).trim()).filter(Boolean)
            : [],
          ingredientesAdicionales: Array.isArray(r.ingredientesAdicionales)
            ? r.ingredientesAdicionales.map((s) => String(s).trim()).filter(Boolean)
            : [],
          pasos: Array.isArray(r.pasos)
            ? r.pasos.map((s) => String(s).trim()).filter(Boolean)
            : [],
          consejo: r.consejo ? String(r.consejo).trim() : undefined,
        };
      });

    if (recetas.length === 0) {
      throw new RecipeGenerationError(
        500,
        'No se pudieron generar recetas válidas con los ingredientes actuales. Intenta de nuevo.'
      );
    }

    return { recetas };
  } catch (err: unknown) {
    if (err instanceof RecipeGenerationError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error al generar recetas:', message);

    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
      throw new RecipeGenerationError(
        403,
        'Clave de Gemini inválida o sin permisos. Verifica GEMINI_API_KEY.'
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED')) {
      throw new RecipeGenerationError(
        429,
        'Se alcanzó el límite temporal de solicitudes. Intenta de nuevo en unos momentos.'
      );
    }
    throw new RecipeGenerationError(
      500,
      'No se pudieron generar recetas en este momento. Intenta nuevamente.'
    );
  }
}
