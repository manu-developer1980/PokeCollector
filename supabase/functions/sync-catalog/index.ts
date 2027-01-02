// Sincroniza el catálogo propio desde TCGdex (EN + ES fusionados).
//
// pokemontcg.io cierra claves el 2027-03-01: la búsqueda pasa a leer
// de catalog_cards/catalog_sets en Supabase y ninguna API externa
// queda en el camino crítico. Lógica de fusión:
// ../_shared/tcgdexCatalog.ts. Manual: README.md junto a este archivo
// y docs/migracion-tcgdex.md.
//
// Auth: mismo patrón que snapshot-cardmarket/map-cardmarket
// (verify_jwt=false + secreto interno SNAPSHOT_CRON_SECRET en
// cabecera x-snapshot-secret). Ningún secreto vive en el repo.
//
// Body:
//   { "setId": "base1", "dryRun": false }   una expansión TCGdex
//   { "mode": "stalest", "batchSize": 12 }  las más antiguas en
//                                           rotación (cron diario)
// Idempotente: upsert por tcgdex_id; re-ejecutar actualiza. Una carta
// sin registro ES (404 en /es) no es error: entra solo con EN.

import { createServiceClient } from "../_shared/auth.ts";
import {
  catalogSetRow,
  mergeCatalogCard,
  type CatalogCardRow,
  type Json,
} from "../_shared/tcgdexCatalog.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const TCGDEX_BASE = "https://api.tcgdex.net/v2";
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

async function fetchJson(url: string): Promise<Json> {
  const res = await fetch(url, {
    headers: { "User-Agent": "PokeCollector sync-catalog (uso interno)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const err = new Error(`TCGdex HTTP ${res.status} en ${url}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return await res.json();
}

/** ES puede no existir (set/carta sin localizar): 404 -> null. */
async function fetchJsonOrNull(url: string): Promise<Json | null> {
  try {
    return await fetchJson(url);
  } catch (err) {
    if ((err as { status?: number })?.status === 404) return null;
    throw err;
  }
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
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

interface SetSyncResult {
  setId: string;
  cards: number;
  missingEs: number;
  withImageEs: number;
  dryRun: boolean;
}

async function syncSet(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  setId: string,
  dryRun: boolean,
): Promise<SetSyncResult> {
  const startedAt = new Date().toISOString();
  let runId: number | null = null;
  if (!dryRun) {
    const { data, error } = await supabase
      .from("catalog_sync_runs")
      .insert({ tcgdex_set_id: setId, status: "running", started_at: startedAt })
      .select("id")
      .single();
    if (error) throw new Error(`catalog_sync_runs: ${error.message}`);
    runId = data.id;
  }

  try {
    const [setEn, setEs] = await Promise.all([
      fetchJson(`${TCGDEX_BASE}/en/sets/${encodeURIComponent(setId)}`),
      fetchJsonOrNull(`${TCGDEX_BASE}/es/sets/${encodeURIComponent(setId)}`),
    ]);
    const briefCards: Array<{ id: string }> = setEn.cards ?? [];
    // Hay expansiones TCGdex vacías (wp, jumbo, sp, rc medidos
    // 2027-01-02): se registran con 0 cartas para que la rotación
    // stalest no las reintente cada día ocupando lote.

    const merged = await mapWithConcurrency(briefCards, CONCURRENCY, async (brief) => {
      const [en, es] = await Promise.all([
        fetchJson(`${TCGDEX_BASE}/en/cards/${encodeURIComponent(brief.id)}`),
        fetchJsonOrNull(`${TCGDEX_BASE}/es/cards/${encodeURIComponent(brief.id)}`),
      ]);
      return mergeCatalogCard(en, es, setEn, setEs, startedAt);
    });

    const rows: CatalogCardRow[] = merged.map((m) => m.row);
    const missingEs = merged.filter((m) => m.missingEs).length;
    const withImageEs = rows.filter((r) => r.image_es).length;

    if (!dryRun) {
      const { error: setError } = await supabase
        .from("catalog_sets")
        .upsert(catalogSetRow(setEn, setEs, rows.length, startedAt), {
          onConflict: "tcgdex_set_id",
        });
      if (setError) throw new Error(`catalog_sets: ${setError.message}`);

      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase
          .from("catalog_cards")
          .upsert(rows.slice(i, i + 500), { onConflict: "tcgdex_id" });
        if (error) throw new Error(`catalog_cards: ${error.message}`);
      }

      // Cartas que TCGdex ya no lista en la expansión: fuera del
      // catálogo (la colección del usuario guarda snapshot propio y
      // el mapeo Cardmarket no depende de esta tabla).
      const currentIds = new Set(rows.map((r) => r.tcgdex_id));
      const { data: existing, error: listError } = await supabase
        .from("catalog_cards")
        .select("tcgdex_id")
        .eq("tcgdex_set_id", setId);
      if (listError) throw new Error(`catalog_cards list: ${listError.message}`);
      const stale = (existing ?? [])
        .map((r: { tcgdex_id: string }) => r.tcgdex_id)
        .filter((id: string) => !currentIds.has(id));
      if (stale.length > 0) {
        const { error } = await supabase
          .from("catalog_cards")
          .delete()
          .in("tcgdex_id", stale);
        if (error) throw new Error(`catalog_cards delete: ${error.message}`);
      }

      await supabase
        .from("catalog_sync_runs")
        .update({
          status: "success",
          cards: rows.length,
          missing_es: missingEs,
          with_image_es: withImageEs,
          finished_at: new Date().toISOString(),
        })
        .eq("id", runId);
    }

    return { setId, cards: rows.length, missingEs, withImageEs, dryRun };
  } catch (err) {
    if (!dryRun && runId !== null) {
      await supabase
        .from("catalog_sync_runs")
        .update({
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
          finished_at: new Date().toISOString(),
        })
        .eq("id", runId);
    }
    throw err;
  }
}

/**
 * Expansiones a refrescar: primero las que nunca se sincronizaron
 * (lista TCGdex menos catalog_sets), después las más antiguas.
 */
async function stalestSets(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  batchSize: number,
): Promise<string[]> {
  const [allSets, { data: known, error }] = await Promise.all([
    fetchJson(`${TCGDEX_BASE}/en/sets`) as Promise<Array<{ id: string }>>,
    supabase.from("catalog_sets").select("tcgdex_set_id, synced_at"),
  ]);
  if (error) throw new Error(`catalog_sets: ${error.message}`);
  const syncedAt = new Map<string, string>(
    (known ?? []).map((r: { tcgdex_set_id: string; synced_at: string }) => [
      r.tcgdex_set_id,
      r.synced_at,
    ]),
  );
  return allSets
    .map((s) => s.id)
    .sort((a, b) => {
      const ta = syncedAt.get(a);
      const tb = syncedAt.get(b);
      if (!ta && !tb) return 0;
      if (!ta) return -1;
      if (!tb) return 1;
      return ta < tb ? -1 : 1;
    })
    .slice(0, batchSize);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("SNAPSHOT_CRON_SECRET") ?? "";
  if (!secret) return json({ error: "SNAPSHOT_CRON_SECRET no configurado" }, 500);
  const given = req.headers.get("x-snapshot-secret") ?? "";
  if (!timingSafeEqual(given, secret)) return json({ error: "Unauthorized" }, 401);

  let setId = "";
  let mode = "";
  let batchSize = 12;
  let dryRun = false;
  try {
    const body = await req.json();
    setId = String(body?.setId ?? "").trim();
    mode = String(body?.mode ?? "").trim();
    batchSize = Math.min(40, Math.max(1, Number(body?.batchSize ?? 12) || 12));
    dryRun = body?.dryRun === true;
  } catch {
    return json({ error: "Body JSON inválido" }, 400);
  }

  const supabase = createServiceClient();
  try {
    if (mode === "stalest") {
      const sets = await stalestSets(supabase, batchSize);
      const results: SetSyncResult[] = [];
      const failures: Array<{ setId: string; error: string }> = [];
      for (const id of sets) {
        try {
          results.push(await syncSet(supabase, id, dryRun));
        } catch (err) {
          failures.push({
            setId: id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      return json({
        ok: failures.length === 0,
        mode,
        dryRun,
        synced: results,
        failures,
      }, failures.length === 0 ? 200 : 207);
    }

    if (!/^[\w.-]+$/.test(setId)) {
      return json({ error: "setId de TCGdex requerido (p. ej. base1) o mode=stalest" }, 400);
    }
    const result = await syncSet(supabase, setId, dryRun);
    return json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ ok: false, setId, error: message }, 500);
  }
});
