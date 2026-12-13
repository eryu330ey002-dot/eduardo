const ALLOWED_CATEGORIES = [
  'Despensa',
  'Refrigerador',
  'Congelador',
  'Limpieza',
  'Otros',
] as const;

export type AllowedCategory = (typeof ALLOWED_CATEGORIES)[number];

export interface BarcodeLookupResult {
  found: boolean;
  barcode: string;
  nombre?: string;
  categoria?: AllowedCategory;
  source?: 'openfoodfacts';
}

function inferCategory(categoriesTags: string[] = [], text = ''): AllowedCategory {
  const joined = `${categoriesTags.join(' ')} ${text}`.toLowerCase();
  if (
    /frozen|congelad|helado|ice-cream|nuggets|pizza-congelada/.test(joined)
  ) {
    return 'Congelador';
  }
  if (
    /refriger|dairy|milk|leche|yogur|cheese|queso|butter|mantequilla|jamon|ham|meat|carne|pollo|poultry|fish|pescado|juice|jugo|bebida-fria/.test(
      joined
    )
  ) {
    return 'Refrigerador';
  }
  if (
    /clean|detergent|soap|jabon|cloro|bleach|limpieza|lavavajillas|suavizante/.test(
      joined
    )
  ) {
    return 'Limpieza';
  }
  return 'Despensa';
}

export async function lookupBarcodeOnline(
  rawBarcode: string
): Promise<BarcodeLookupResult> {
  const barcode = rawBarcode.replace(/\D/g, '').trim();
  if (barcode.length < 6 || barcode.length > 18) {
    return { found: false, barcode };
  }

  try {
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
        barcode
      )}.json?fields=product_name,product_name_es,generic_name,generic_name_es,brands,quantity,categories_tags`,
      {
        headers: {
          'User-Agent': 'AlacenaPWA/1.0',
        },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      return { found: false, barcode };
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
      return { found: false, barcode };
    }

    const p = data.product;
    const baseName =
      p.product_name_es ||
      p.product_name ||
      p.generic_name_es ||
      p.generic_name ||
      '';

    if (!baseName.trim()) {
      return { found: false, barcode };
    }

    const brandPart =
      p.brands && !baseName.toLowerCase().includes(p.brands.split(',')[0].trim().toLowerCase())
        ? ` ${p.brands.split(',')[0].trim()}`
        : '';
    const qtyPart =
      p.quantity && !baseName.toLowerCase().includes(p.quantity.toLowerCase())
        ? ` ${p.quantity.trim()}`
        : '';

    const fullName = `${baseName.trim()}${brandPart}${qtyPart}`.trim();
    const categoria = inferCategory(p.categories_tags, fullName);

    return {
      found: true,
      barcode,
      nombre: fullName,
      categoria,
      source: 'openfoodfacts',
    };
  } catch {
    return { found: false, barcode };
  }
}
