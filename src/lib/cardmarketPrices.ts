import { supabase } from "../../supabase/supabase";

// Precios Cardmarket EUR desde nuestros snapshots diarios (fase A).
// Las tablas son privadas (RLS, solo service role): el front lee a
// través de la Edge Function cardmarket-prices, acotada a las cartas
// pedidas. Sin función desplegada / sin mapeo / sin precio, esto
// devuelve {} y la UI degrada al precio anterior o a «sin precio».

export interface CardmarketPrice {
  productId: number;
  variant: string | null;
  confidence: number | null;
  avg: number | null;
  low: number | null;
  trend: number | null;
  avg1: number | null;
  avg7: number | null;
  avg30: number | null;
  lowHolo: number | null;
  trendHolo: number | null;
  snapshotDate: string;
  currency: "EUR";
  source: "cardmarket-guide";
}

export interface CardmarketHistoryPoint {
  date: string;
  trend: number | null;
  low: number | null;
  avg: number | null;
}

export type CardmarketPriceMap = Record<string, CardmarketPrice>;

export { formatEur, referencePrice } from "@/lib/priceFormat";

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { price: CardmarketPrice | null; at: number }>();

export async function fetchCardmarketPrices(
  cardIds: string[],
  historyCardId?: string,
): Promise<{ prices: CardmarketPriceMap; history: CardmarketHistoryPoint[] }> {
  const unique = Array.from(new Set(cardIds.filter(Boolean)));
  const now = Date.now();
  const prices: CardmarketPriceMap = {};
  const missing: string[] = [];

  for (const id of unique) {
    const hit = cache.get(id);
    if (hit && now - hit.at < CACHE_TTL_MS && id !== historyCardId) {
      if (hit.price) prices[id] = hit.price;
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0 && !historyCardId) {
    return { prices, history: [] };
  }

  try {
    const { data, error } = await supabase.functions.invoke("cardmarket-prices", {
      body: { cardIds: missing, historyCardId },
    });
    if (error) throw error;
    const fetched = (data?.prices ?? {}) as CardmarketPriceMap;
    for (const id of missing) {
      cache.set(id, { price: fetched[id] ?? null, at: now });
      if (fetched[id]) prices[id] = fetched[id];
    }
    return { prices, history: (data?.history ?? []) as CardmarketHistoryPoint[] };
  } catch {
    // Función aún no desplegada o sin sesión: degradar en silencio,
    // la UI ya sabe pintar sin precio Cardmarket nuevo.
    return { prices, history: [] };
  }
}
