// Lectura acotada de precios Cardmarket EUR para el frontend.
//
// Las tablas de snapshots/mapeo son privadas (RLS sin políticas, solo
// service role): el navegador NO puede leer cardmarket_price_latest
// directamente y no debe poder volcarla. Esta función exige sesión,
// acepta como mucho 300 card_id por llamada y devuelve solo el precio
// de las cartas pedidas (principal mapeado + último snapshot) y, si se
// pide, el histórico de UNA carta desde price_snapshots.
//
// Body: { "cardIds": ["base1-4", ...], "historyCardId": "base1-4" }
// Respuesta: {
//   prices: { [cardId]: { productId, trend, low, avg, avg1, avg7,
//             avg30, trendHolo, lowHolo, snapshotDate, confidence,
//             variant, source: "cardmarket-guide" } },
//   history: [{ date, trend, low, avg }]  // solo si historyCardId
// }
// Carta sin mapeo o sin precio: simplemente no aparece en prices
// (el frontend degrada a «sin precio Cardmarket» / precio anterior).
// Precios EUR de referencia con fecha y fuente, nunca tasación.
// Atribución: datos de Cardmarket (https://www.cardmarket.com).

import { createServiceClient, getAuthenticatedUser } from "../_shared/auth.ts";
import { getCorsHeaders } from "../_shared/cors.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const MAX_CARD_IDS = 300;
const MAX_HISTORY_POINTS = 365;

function json(
  req: Request,
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

interface MapRow {
  product_id: number;
  card_id: string;
  variant: string | null;
  is_primary: boolean | null;
  confidence: number | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  const user = await getAuthenticatedUser(req);
  if (!user) return json(req, { error: "No autorizado" }, 401);

  let cardIds: string[] = [];
  let historyCardId: string | null = null;
  try {
    const body = await req.json();
    if (Array.isArray(body?.cardIds)) {
      cardIds = body.cardIds
        .filter((id: unknown): id is string => typeof id === "string")
        .map((id: string) => id.trim())
        .filter((id: string) => /^[\w.-]+$/.test(id));
    }
    if (typeof body?.historyCardId === "string" &&
        /^[\w.-]+$/.test(body.historyCardId)) {
      historyCardId = body.historyCardId;
    }
  } catch {
    return json(req, { error: "Body JSON inválido" }, 400);
  }

  cardIds = Array.from(new Set(cardIds)).slice(0, MAX_CARD_IDS);
  if (historyCardId && !cardIds.includes(historyCardId)) {
    cardIds.push(historyCardId);
  }
  if (cardIds.length === 0) return json(req, { prices: {}, history: [] });

  try {
    const supabase = createServiceClient();

    const { data: mapData, error: mapError } = await supabase
      .from("cardmarket_product_map")
      .select("product_id, card_id, variant, is_primary, confidence")
      .in("card_id", cardIds);
    if (mapError) throw new Error(mapError.message);

    // Por carta: principal primero; si no hay, mayor confianza.
    const bestByCard = new Map<string, MapRow>();
    for (const row of (mapData ?? []) as MapRow[]) {
      const current = bestByCard.get(row.card_id);
      const score = (r: MapRow) =>
        (r.is_primary ? 2 : 0) + (r.confidence ?? 0);
      if (!current || score(row) > score(current)) {
        bestByCard.set(row.card_id, row);
      }
    }

    const productIds = Array.from(bestByCard.values()).map((r) => r.product_id);
    const prices: Record<string, unknown> = {};
    if (productIds.length > 0) {
      const { data: priceData, error: priceError } = await supabase
        .from("cardmarket_price_latest")
        .select(
          "product_id, avg, low, trend, avg1, avg7, avg30, low_holo, trend_holo, snapshot_date",
        )
        .in("product_id", productIds);
      if (priceError) throw new Error(priceError.message);

      const priceByProduct = new Map(
        (priceData ?? []).map((p: { product_id: number }) => [p.product_id, p]),
      );
      for (const [cardId, mapRow] of bestByCard) {
        // deno-lint-ignore no-explicit-any
        const price = priceByProduct.get(mapRow.product_id) as any;
        if (!price) continue;
        prices[cardId] = {
          productId: mapRow.product_id,
          variant: mapRow.variant,
          confidence: mapRow.confidence,
          avg: price.avg,
          low: price.low,
          trend: price.trend,
          avg1: price.avg1,
          avg7: price.avg7,
          avg30: price.avg30,
          lowHolo: price.low_holo,
          trendHolo: price.trend_holo,
          snapshotDate: price.snapshot_date,
          currency: "EUR",
          source: "cardmarket-guide",
        };
      }
    }

    let history: Array<Record<string, unknown>> = [];
    if (historyCardId) {
      const mapRow = bestByCard.get(historyCardId);
      if (mapRow) {
        const { data: historyData, error: historyError } = await supabase
          .from("price_snapshots")
          .select("snapshot_date, trend, low, avg")
          .eq("product_id", mapRow.product_id)
          .order("snapshot_date", { ascending: true })
          .limit(MAX_HISTORY_POINTS);
        if (historyError) throw new Error(historyError.message);
        history = (historyData ?? []).map(
          (h: { snapshot_date: string; trend: number | null; low: number | null; avg: number | null }) => ({
            date: h.snapshot_date,
            trend: h.trend,
            low: h.low,
            avg: h.avg,
          }),
        );
      }
    }

    return json(req, { prices, history });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json(req, { error: message }, 500);
  }
});
