import {
  RecognitionError,
  recognizeProductFromDataUrl,
} from '../server/recognizeProduct.js';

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

  const body =
    typeof req.body === 'string'
      ? (JSON.parse(req.body) as { imageDataUrl?: string })
      : (req.body as { imageDataUrl?: string } | undefined);

  try {
    const result = await recognizeProductFromDataUrl(
      body?.imageDataUrl ?? '',
      process.env.GEMINI_API_KEY
    );
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof RecognitionError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: 'Error interno al analizar la imagen del producto.',
    });
  }
}
