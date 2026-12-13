import { createClient, SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw: string | undefined): {
  url: string | null;
  error: string | null;
} {
  if (!raw) return { url: null, error: null };
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!trimmed) return { url: null, error: null };

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);

    // If user accidentally pasted their Supabase Dashboard URL, convert it to the API URL
    if (
      parsed.hostname === 'supabase.com' ||
      parsed.hostname === 'app.supabase.com'
    ) {
      const match = parsed.pathname.match(/^\/dashboard\/project\/([a-z0-9-]+)/i);
      if (match?.[1]) {
        return { url: `https://${match[1]}.supabase.co`, error: null };
      }
      return {
        url: null,
        error:
          'VITE_SUPABASE_URL apunta al panel web de Supabase, no a la Project URL de la API (debe terminar en .supabase.co).',
      };
    }

    // Strip any accidental path like /rest/v1 or trailing slash
    return { url: parsed.origin, error: null };
  } catch {
    return {
      url: null,
      error:
        'VITE_SUPABASE_URL no tiene un formato de enlace válido (ejemplo: https://tuproyecto.supabase.co).',
    };
  }
}

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawSupabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

const cleanAnonKey = rawSupabaseAnonKey
  ? rawSupabaseAnonKey.trim().replace(/^['"]|['"]$/g, '').trim()
  : '';

const normalized = normalizeSupabaseUrl(rawSupabaseUrl);

export const supabaseConfigError: string | null = normalized.error;

export const isSupabaseConfigured = Boolean(
  normalized.url && cleanAnonKey.length > 0
);

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && normalized.url
    ? createClient(normalized.url, cleanAnonKey)
    : null;
