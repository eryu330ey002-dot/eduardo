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

type AllowedCategory =
  | 'Despensa'
  | 'Refrigerador'
  | 'Congelador'
  | 'Limpieza'
  | 'Otros';

function inferCategory(categoriesTags: string[] = [], text = ''): AllowedCategory {
  const joined = `${categoriesTags.join(' ')} ${text}`.toLowerCase();
  if (/frozen|congelad|helado|ice-cream|nuggets/.test(joined)) {
    return 'Congelador';
  }
  if (
    /refriger|dairy|milk|leche|yogur|cheese|queso|butter|mantequilla|jamon|ham|meat|carne|pollo|poultry|fish|pescado|juice|jugo/.test(
      joined
    )
  ) {
    return 'Refrigerador';
  }
  if (/clean|detergent|soap|jabon|cloro|bleach|limpieza|lavavajillas/.test(joined)) {
    return 'Limpieza';
  }
  return 'Despensa';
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

  let body: { barcode?: string } | undefined;
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as { barcode?: string })
        : (req.body as { barcode?: string } | undefined);
  } catch {
    res.status(400).json({ error: 'Solicitud JSON inválida.' });
    return;
  }

  const barcode = (body?.barcode || '').replace(/\D/g, '').trim();
  if (barcode.length < 6 || barcode.length > 18) {
    res.status(400).json({ error: 'Código de barras inválido.' });
    return;
  }

  try {
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
        barcode
      )}.json?fields=product_name,product_name_es,generic_name,generic_name_es,brands,quantity,categories_tags`,
      {
        headers: { 'User-Agent': 'AlacenaPWA/1.0' },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      res.status(200).json({ found: false, barcode });
      return;
    }

    const data = (await response.json()) as {
      status?: number;
      product?: {
        product_name_es?: string;
        product_name?: string;
        generic_name_es?: string;
        generic_name?: string;
        brands?: string;
        quantity?: string;
        categories_tags?: string[];
      };
    };

    if (data.status !== 1 || !data.product) {
      res.status(200).json({ found: false, barcode });
      return;
    }

    const p = data.product;
    const baseName =
      p.product_name_es ||
      p.product_name ||
      p.generic_name_es ||
      p.generic_name ||
      '';

    if (!baseName.trim()) {
      res.status(200).json({ found: false, barcode });
      return;
    }

    const brandPart =
      p.brands &&
      !baseName.toLowerCase().includes(p.brands.split(',')[0].trim().toLowerCase())
        ? ` ${p.brands.split(',')[0].trim()}`
        : '';
    const qtyPart =
      p.quantity && !baseName.toLowerCase().includes(p.quantity.toLowerCase())
        ? ` ${p.quantity.trim()}`
        : '';

    const nombre = `${baseName.trim()}${brandPart}${qtyPart}`.trim();
    const categoria = inferCategory(p.categories_tags, nombre);

    res.status(200).json({
      found: true,
      barcode,
      nombre,
      categoria,
      source: 'openfoodfacts',
    });
  } catch {
    res.status(200).json({ found: false, barcode });
  }
}
