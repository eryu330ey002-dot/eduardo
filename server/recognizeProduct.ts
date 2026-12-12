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
  vencimiento: string;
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: parsed.mimeType,
              data: parsed.data,
            },
          },
          {
            text:
              'Analiza esta foto de un producto de despensa, refrigerador, congelador o limpieza del hogar. ' +
              'Identifica el nombre del producto en español (incluye marca o peso/contenido si es visible, de forma concisa y natural). ' +
              'Clasifícalo exactamente en una de estas categorías: Despensa, Refrigerador, Congelador, Limpieza u Otros. ' +
              'Cuenta cuántas unidades o paquetes del mismo producto se ven claramente en la imagen (mínimo 1). ' +
              'Si la fecha de caducidad o vencimiento está impresa y es legible, devuélvela en formato YYYY-MM-DD; si no es legible, devuelve cadena vacía "".',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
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
            vencimiento: {
              type: Type.STRING,
              description:
                'Fecha de caducidad YYYY-MM-DD si es visible y legible, o "" si no.',
            },
            confianza: {
              type: Type.STRING,
              description: 'Nivel de confianza: alta, media o baja.',
            },
          },
          required: ['nombre', 'categoria', 'cantidad', 'minimo', 'vencimiento'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const result = JSON.parse(rawText) as {
      nombre?: string;
      categoria?: string;
      cantidad?: number;
      minimo?: number;
      vencimiento?: string;
      confianza?: string;
    };

    const validCategory = ALLOWED_CATEGORIES.includes(
      result.categoria as (typeof ALLOWED_CATEGORIES)[number]
    )
      ? (result.categoria as (typeof ALLOWED_CATEGORIES)[number])
      : 'Despensa';

    const validDate =
      typeof result.vencimiento === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(result.vencimiento)
        ? result.vencimiento
        : '';

    return {
      nombre: (result.nombre || 'Producto detectado').trim(),
      categoria: validCategory,
      cantidad: Math.max(1, Math.round(Number(result.cantidad) || 1)),
      minimo: Math.max(1, Math.round(Number(result.minimo) || 1)),
      vencimiento: validDate,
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
    if (message.includes('RESOURCE_EXHAUSTED')) {
      throw new RecognitionError(
        429,
        'Se alcanzó el límite temporal de solicitudes. Intenta de nuevo en unos momentos.'
      );
    }
    throw new RecognitionError(
      500,
      'No se pudo identificar el producto en la imagen. Intenta con otra foto más clara.'
    );
  }
}
