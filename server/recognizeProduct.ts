import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const ALLOWED_CATEGORIES = [
  'Despensa',
  'Refrigerador',
  'Congelador',
  'Limpieza',
  'Otros',
] as const;

export interface RecognizedProductResult {
  nombre: string;
  categoria: (typeof ALLOWED_CATEGORIES)[number];
  cantidad: number;
  minimo: number;
  codigoBarras?: string;
  confianza: string;
}

export class RecognitionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    data: match[2],
  };
}

function isRetryableGeminiError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    message.includes('UNAVAILABLE') ||
    message.includes('503')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function recognizeProductFromDataUrl(
  imageDataUrl: string,
  apiKey: string | undefined
): Promise<RecognizedProductResult> {
  if (!apiKey) {
    throw new RecognitionError(
      500,
      'No se encontró GEMINI_API_KEY en el servidor. Agrégala en Settings > Secrets (AI Studio) o Settings > Environment Variables (Vercel) y haz Redeploy.'
    );
  }

  if (!imageDataUrl || typeof imageDataUrl !== 'string') {
    throw new RecognitionError(400, 'Se requiere una imagen válida.');
  }

  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) {
    throw new RecognitionError(400, 'Formato de imagen no compatible.');
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const contents = {
      parts: [
        {
          inlineData: {
            mimeType: parsed.mimeType,
            data: parsed.data,
          },
        },
        {
          text:
            'Analiza cuidadosamente esta imagen de un producto de supermercado, despensa, refrigerador, congelador o limpieza del hogar. ' +
            'Lee todas las etiquetas, marca, tipo de producto, sabor/variedad y peso o volumen impresos en el empaque. ' +
            'Devuelve el nombre del producto en español de forma clara y natural (por ejemplo: "Leche entera Lala 1L" o "Arroz SOS 1kg"). ' +
            'Clasifícalo exactamente en una de estas categorías: Despensa, Refrigerador, Congelador, Limpieza u Otros. ' +
            'Cuenta cuántas unidades o paquetes del mismo producto aparecen en la imagen (mínimo 1). ' +
            'Si aparece un código de barras legible con sus números (EAN/UPC), devuélvelo en codigoBarras; si no es legible, devuelve "".',
        },
      ],
    };

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        nombre: {
          type: Type.STRING,
          description: 'Nombre del producto en español, claro y conciso.',
        },
        categoria: {
          type: Type.STRING,
          description:
            'Una de: Despensa, Refrigerador, Congelador, Limpieza, Otros.',
        },
        cantidad: {
          type: Type.INTEGER,
          description: 'Cantidad de unidades visibles del producto (mínimo 1).',
        },
        minimo: {
          type: Type.INTEGER,
          description: 'Stock mínimo sugerido (1 o 2).',
        },
        codigoBarras: {
          type: Type.STRING,
          description:
            'Dígitos del código de barras si es visible y legible en la foto, o "" si no.',
        },
        confianza: {
          type: Type.STRING,
          description: 'Nivel de confianza: alta, media o baja.',
        },
      },
      required: ['nombre', 'categoria', 'cantidad', 'minimo'],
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
        await sleep(attempt.delayMs);
      }
      try {
        response = await ai.models.generateContent({
          model: attempt.model,
          contents,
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
        if (isRetryableGeminiError(err) || msg.includes('NOT_FOUND')) {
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
    const result = JSON.parse(cleanedJson || '{}') as {
      nombre?: string;
      categoria?: string;
      cantidad?: number;
      minimo?: number;
      codigoBarras?: string;
      confianza?: string;
    };

    const validCategory = ALLOWED_CATEGORIES.includes(
      result.categoria as (typeof ALLOWED_CATEGORIES)[number]
    )
      ? (result.categoria as (typeof ALLOWED_CATEGORIES)[number])
      : 'Despensa';

    const cleanBarcode =
      typeof result.codigoBarras === 'string'
        ? result.codigoBarras.replace(/\D/g, '')
        : '';

    return {
      nombre: (result.nombre || 'Producto detectado').trim(),
      categoria: validCategory,
      cantidad: Math.max(1, Math.round(Number(result.cantidad) || 1)),
      minimo: Math.max(1, Math.round(Number(result.minimo) || 1)),
      codigoBarras: cleanBarcode.length >= 6 ? cleanBarcode : undefined,
      confianza: result.confianza || 'media',
    };
  } catch (err: unknown) {
    if (err instanceof RecognitionError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error en reconocimiento de producto:', message);

    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
      throw new RecognitionError(
        403,
        'Clave de Gemini inválida o sin permisos. Verifica GEMINI_API_KEY.'
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw new RecognitionError(
        429,
        'Se alcanzó el límite temporal de la IA. Puedes escribir el nombre o usar Código de barras para guardarlo de inmediato, o reintentar en unos segundos.'
      );
    }
    throw new RecognitionError(
      500,
      'No se pudo identificar el producto en la imagen. Intenta con otra foto más clara.'
    );
  }
}
