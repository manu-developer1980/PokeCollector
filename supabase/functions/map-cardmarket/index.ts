// Pobla cardmarket_product_map desde TCGdex, una expansión por llamada.
//
// Puente: TCGdex (gratis, sin clave) trae por carta
// pricing.cardmarket.idProduct y variants_detailed[].thirdParty.cardmarket
// (verificado 2027-01-01: base1 102/102, sv03.5 207/207, swshp 307/307).
// Lógica pura y reglas de confianza: ../_shared/cardmarketMapping.ts.
// Manual y pasos post-merge: README.md junto a este archivo y
// docs/eu-fase-a.md.
//
// Auth: mismo patrón que snapshot-cardmarket (verify_jwt=false +
// secreto interno). Se reutiliza SNAPSHOT_CRON_SECRET para no crear
// otro secreto: cabecera x-snapshot-secret con ese valor.
// Ningún secreto vive en el repo.
//
// Body: { "setId": "base1", "dryRun": false }
//   setId = id de expansión TCGdex (base1, sv03.5, swshp...).
//   dryRun=true calcula y devuelve conteos sin escribir nada.
// Idempotente: upsert por product_id; re-ejecutar una expansión
// actualiza el mapeo (p. ej. cuando TCGdex corrige un idProduct).

import { createServiceClient } from "../_shared/auth.ts";
import {
  dedupeMapRows,
  mapRowsForCard,
  type MapRow,
  type TcgdexCard,
} from "../_shared/cardmarketMapping.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const TCGDEX_BASE = "https://api.tcgdex.net/v2/en";
const CONCURRENCY = 8;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": "PokeCollector map-cardmarket (uso interno)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`TCGdex HTTP ${res.status} en ${url}`);
  return await res.json();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("SNAPSHOT_CRON_SECRET") ?? "";
  if (!secret) return json({ error: "SNAPSHOT_CRON_SECRET no configurado" }, 500);
  const given = req.headers.get("x-snapshot-secret") ?? "";
  if (!timingSafeEqual(given, secret)) return json({ error: "Unauthorized" }, 401);

  let setId = "";
  let dryRun = false;
  try {
    const body = await req.json();
    setId = String(body?.setId ?? "").trim();
    dryRun = body?.dryRun === true;
  } catch {
    return json({ error: "Body JSON inválido" }, 400);
  }
  if (!/^[\w.-]+$/.test(setId)) {
    return json({ error: "setId de TCGdex requerido (p. ej. base1)" }, 400);
  }

  try {
    const setData = await fetchJson(
      `${TCGDEX_BASE}/sets/${encodeURIComponent(setId)}`,
    ) as { cards?: Array<{ id: string }> };
    const briefCards = setData.cards ?? [];
    if (briefCards.length === 0) {
      return json({ error: `Expansión TCGdex sin cartas: ${setId}` }, 404);
    }

    const cards = await mapWithConcurrency(
      briefCards,
      CONCURRENCY,
      async (brief) =>
        await fetchJson(
          `${TCGDEX_BASE}/cards/${encodeURIComponent(brief.id)}`,
        ) as TcgdexCard,
    );

    const rows: MapRow[] = [];
    const unmapped: string[] = [];
    for (const card of cards) {
      const cardRows = mapRowsForCard(card, setId);
      if (cardRows.length === 0) unmapped.push(card.id);
      rows.push(...cardRows);
    }

    const dedupedRows = dedupeMapRows(rows);
    rows.length = 0;
    rows.push(...dedupedRows);
    const primary = rows.filter((r) => r.is_primary).length;
    const needsReview = rows.filter((r) => r.review_status === "needs_review");

    if (!dryRun && rows.length > 0) {
      const supabase = createServiceClient();
      const now = new Date().toISOString();
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map((r) => ({
          ...r,
          updated_at: now,
        }));
        const { error } = await supabase
          .from("cardmarket_product_map")
          .upsert(chunk, { onConflict: "product_id" });
        if (error) throw new Error(`cardmarket_product_map: ${error.message}`);
      }
    }

    return json({
      ok: true,
      setId,
      dryRun,
      cards: cards.length,
      mappedPrimary: primary,
      variantRows: rows.length - primary,
      totalRows: rows.length,
      unmapped: unmapped.length,
      unmappedExamples: unmapped.slice(0, 10),
      needsReview: needsReview.length,
      needsReviewExamples: needsReview.slice(0, 10).map((r) => ({
        tcgdex_id: r.tcgdex_id,
        product_id: r.product_id,
        notes: r.notes,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ ok: false, setId, error: message }, 500);
  }
});
