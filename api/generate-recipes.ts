import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: () => void;
}

interface RecipeInventoryItem {
  nombre: string;
  categoria: string;
  cantidad: number;
}

interface RequestPayload {
  selectedItems?: RecipeInventoryItem[];
  allAvailableItems?: RecipeInventoryItem[];
  preference?: string;
  notes?: string;
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Método no permitido. Usa POST.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    res.status(500).json({
      error:
        'No se encontró GEMINI_API_KEY en el servidor. Agrégala en Vercel (Settings > Environment Variables) y vuelve a desplegar (Redeploy).',
    });
    return;
  }

  let body: RequestPayload | undefined;
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as RequestPayload)
        : (req.body as RequestPayload | undefined);
  } catch {
    res.status(400).json({ error: 'Solicitud JSON inválida.' });
    return;
  }

  const selected = Array.isArray(body?.selectedItems) ? body.selectedItems : [];
  const available = Array.isArray(body?.allAvailableItems)
    ? body.allAvailableItems
    : [];

  if (selected.length === 0 && available.length === 0) {
    res.status(400).json({
      error:
        'Agrega o selecciona al menos un alimento en tu inventario para generar recetas.',
    });
    return;
  }

  const formatList = (items: RecipeInventoryItem[]) =>
    items
      .slice(0, 45)
      .map(
        (item) => `- ${item.nombre} (${item.categoria}, cantidad: ${item.cantidad})`
      )
      .join('\n');

  const hasExplicitSelection = selected.length > 0;
  const preference = (body?.preference || 'Cualquiera').trim();
  const notes = (body?.notes || '').trim().slice(0, 220);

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
      'INVENTARIO COMPLETO DISPONIBLE (elige las mejores combinaciones):',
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

    const responseSchema = {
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
                description:
                  'Ingredientes tomados del inventario del usuario con su medida.',
              },
              ingredientesAdicionales: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Condimentos o básicos opcionales no listados en el inventario.',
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
    };

    const attempts: Array<{
      model: string;
      delayMs: number;
      useThinkingLow: boolean;
    }> = [
      { model: 'gemini-4-hydrogen', delayMs: 0, useThinkingLow: true },
      { model: 'gemini-3.5-flash-lite', delayMs: 0, useThinkingLow: false },
      { model: 'gemini-4-hydrogen', delayMs: 2200, useThinkingLow: true },
      { model: 'gemini-3.5-flash-lite', delayMs: 3800, useThinkingLow: false },
    ];

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null =
      null;
    let lastError: unknown = null;

    for (const attempt of attempts) {
      if (attempt.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
      }
      try {
        response = await ai.models.generateContent({
          model: attempt.model,
          contents: promptParts.join('\n\n'),
          config: {
            ...(attempt.useThinkingLow
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('503') ||
          msg.includes('NOT_FOUND')
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!response) {
      throw lastError ?? new Error('No se pudo obtener respuesta de Gemini.');
    }

    const rawText = (response.text ?? '{}').trim();
    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson || '{}') as {
      recetas?: Array<{
        titulo?: string;
        descripcion?: string;
        tiempoMinutos?: number;
        porciones?: number;
        dificultad?: string;
        ingredientesInventario?: string[];
        ingredientesAdicionales?: string[];
        pasos?: string[];
        consejo?: string;
      }>;
    };

    const allowedDifficulties = ['Fácil', 'Media', 'Elaborada'] as const;
    const recetas = (parsed.recetas ?? [])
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
      res.status(500).json({
        error:
          'No se pudieron generar recetas válidas con los ingredientes actuales. Intenta de nuevo.',
      });
      return;
    }

    res.status(200).json({ recetas });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error al generar recetas:', message);

    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
      res.status(403).json({
        error: 'Clave de Gemini inválida o sin permisos. Verifica GEMINI_API_KEY.',
      });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error:
          'Se alcanzó el límite temporal de solicitudes. Intenta de nuevo en unos momentos.',
      });
      return;
    }
    res.status(500).json({
      error: 'No se pudieron generar recetas en este momento. Intenta nuevamente.',
    });
  }
}
