// Catálogo de cartas: Supabase (TCGdex sincronizado) con fallback
// temporal a pokemontcg.io.
//
// Rutas: GET /functions/v1/pokemon/cards | /cards/:id | /sets |
//        /types | /rarities   (mismo contrato de siempre)
// Sin logs de cabeceras ni de la API key. Caché vía Cache-Control.
//
// pokemontcg.io cierra claves el 2027-03-01. El catálogo propio
// (catalog_cards/catalog_sets, sync-catalog) es la fuente principal;
// el proxy legacy solo queda como red mientras se puebla y se apaga
// solo en la fecha de cierre. Interruptor por secreto de Edge
// Functions CATALOG_SOURCE:
//   auto (defecto)  catálogo si está poblado; legacy si está vacío
//                   o falla, solo antes del 2027-03-01
//   tcgdex          solo catálogo, nunca legacy (rollback inverso)
//   legacy          solo pokemontcg.io (rollback de emergencia,
//                   inútil tras el cierre de claves)

import { createServiceClient } from "../_shared/auth.ts";
import {
  normalizeSearchText,
  parseCatalogQuery,
  setRowToLegacy,
  type Json,
} from "../_shared/tcgdexCatalog.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const API_BASE = "https://api.pokemontcg.io/v2";
const LEGACY_CUTOFF = Date.parse("2027-03-01T00:00:00Z");
const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "http://localhost:5174",
  "https://poke-collector.netlify.app",
  "https://pokecollector.netlify.app",
]);

// Rate limit aproximado por IP e instancia (suficiente para validación).
const hits = new Map<string, { count: number; reset: number }>();
function rateLimited(ip: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count++;
  return entry.count > limit;
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://poke-collector.netlify.app",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200, cacheSeconds = 0): Response {
  const headers: Record<string, string> = {
    ...corsHeaders(req),
    "Content-Type": "application/json",
  };
  if (cacheSeconds > 0) {
    headers["Cache-Control"] = `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function catalogSource(): "auto" | "tcgdex" | "legacy" {
  const value = (Deno.env.get("CATALOG_SOURCE") ?? "auto").toLowerCase();
  return value === "tcgdex" || value === "legacy" ? value : "auto";
}

function legacyAllowed(): boolean {
  return catalogSource() !== "tcgdex" && Date.now() < LEGACY_CUTOFF;
}

// ---------------------------------------------------------------------
// Catálogo propio (Supabase)
// ---------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
async function catalogCount(supabase: any): Promise<number> {
  const { count, error } = await supabase
    .from("catalog_cards")
    .select("tcgdex_id", { count: "exact", head: true });
  if (error) throw new Error(`catalog_cards count: ${error.message}`);
  return count ?? 0;
}

const TYPE_ES_TO_EN: Record<string, string> = {
  incolora: "Colorless", oscura: "Darkness", dragon: "Dragon",
  hada: "Fairy", lucha: "Fighting", fuego: "Fire", planta: "Grass",
  rayo: "Lightning", metalica: "Metal", psiquica: "Psychic",
  psiquico: "Psychic", agua: "Water",
};

function canonicalType(value: string): string {
  const normalized = normalizeSearchText(value);
  return TYPE_ES_TO_EN[normalized] ??
    normalized.replace(/\b\w/g, (c) => c.toUpperCase());
}


// Búsqueda afinada (migración 20270102180000): prefijo de palabra
// sobre nombre EN/ES + alias, exacto primero y Pocket fuera de la
// búsqueda general. La RPC hace ranking + filtros + paginación en
// una consulta; el fallback de abajo solo cubre el hueco si la
// función se despliega antes que la migración.
async function catalogSearch(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  params: URLSearchParams,
): Promise<Json> {
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const pageSize = Math.min(250, Math.max(1, Number(params.get("pageSize") ?? 20) || 20));
  const parsed = parseCatalogQuery(params.get("q") ?? "");
  const setParam = params.get("set");
  if (setParam && setParam !== "all") parsed.setId = setParam;
  const rarityParam = params.get("rarity");
  if (rarityParam && rarityParam !== "all") parsed.rarity = rarityParam;

  const { data, error } = await supabase.rpc("search_catalog_cards", {
    p_name: parsed.name ? normalizeSearchText(parsed.name) : null,
    p_types: parsed.types.map(canonicalType),
    p_set_id: parsed.setId ?? null,
    p_rarity: parsed.rarity ?? null,
    p_supertype: parsed.supertype
      ? (normalizeSearchText(parsed.supertype) === "pokemon" ? "Pokémon" : parsed.supertype)
      : null,
    p_subtype: parsed.subtype
      ? parsed.subtype.replace(/^stage([12])$/i, "Stage $1")
      : null,
    p_id: parsed.id ?? null,
    p_order_by: params.get("orderBy") ?? "name",
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) {
    // Migración aún sin aplicar: búsqueda anterior, sin ranking.
    const fallback = await catalogSearchFallback(supabase, params);
    return { ...fallback, source: "tcgdex-catalog-fallback" };
  }
  const cards = (data ?? []).map((row: { payload: Json }) => row.payload);
  return {
    data: cards,
    page,
    pageSize,
    count: cards.length,
    totalCount: Number(data?.[0]?.total_count ?? cards.length),
    source: "tcgdex-catalog",
  };
}

async function catalogSearchFallback(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  params: URLSearchParams,
): Promise<Json> {
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const pageSize = Math.min(250, Math.max(1, Number(params.get("pageSize") ?? 20) || 20));
  const orderBy = params.get("orderBy") ?? "name";

  // La query Lucene del front + parámetros sueltos set/rarity.
  const parsed = parseCatalogQuery(params.get("q") ?? "");
  const setParam = params.get("set");
  if (setParam && setParam !== "all") parsed.setId = setParam;
  const rarityParam = params.get("rarity");
  if (rarityParam && rarityParam !== "all") parsed.rarity = rarityParam;

  let query = supabase
    .from("catalog_cards")
    .select("payload", { count: "exact" });

  if (parsed.id) {
    query = query.or(
      `card_id.eq.${parsed.id},legacy_card_id.eq.${parsed.id},tcgdex_id.eq.${parsed.id}`,
    );
  }
  if (parsed.name) {
    // Cada palabra debe aparecer en search_text (nombre EN/ES, alias
    // e ids normalizados): «Poción», «bola veloz» y «Pikachu» igual.
    for (const word of normalizeSearchText(parsed.name).split(" ").filter(Boolean)) {
      query = query.ilike("search_text", `%${word}%`);
    }
  }
  for (const type of parsed.types) {
    query = query.contains("types", [canonicalType(type)]);
  }
  if (parsed.setId) {
    query = query.or(`set_id.eq.${parsed.setId},tcgdex_set_id.eq.${parsed.setId}`);
  }
  if (parsed.rarity) query = query.ilike("rarity", parsed.rarity);
  if (parsed.supertype) {
    const supertype = normalizeSearchText(parsed.supertype) === "pokemon"
      ? "Pokémon"
      : parsed.supertype;
    query = query.ilike("supertype", supertype);
  }
  if (parsed.subtype) {
    const subtype = parsed.subtype.replace(/^stage([12])$/i, "Stage $1");
    query = query.contains("subtypes", [subtype]);
  }

  const descending = orderBy.startsWith("-");
  const field = orderBy.replace(/^-/, "");
  if (field === "number") {
    query = query.order("number_sort", { ascending: !descending, nullsFirst: false }).order("number", { ascending: !descending });
  } else if (field === "set.releaseDate") {
    query = query.order("synced_at", { ascending: !descending });
  } else {
    query = query.order("name_en", { ascending: !descending });
  }
  query = query.order("tcgdex_id", { ascending: true });

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw new Error(`catalog_cards search: ${error.message}`);
  const cards = (data ?? []).map((row: { payload: Json }) => row.payload);
  return {
    data: cards,
    page,
    pageSize,
    count: cards.length,
    totalCount: count ?? cards.length,
    source: "tcgdex-catalog",
  };
}

async function catalogCardById(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  id: string,
): Promise<Json | null> {
  const { data, error } = await supabase
    .from("catalog_cards")
    .select("payload")
    .or(`card_id.eq.${id},legacy_card_id.eq.${id},tcgdex_id.eq.${id}`)
    .limit(1);
  if (error) throw new Error(`catalog_cards detail: ${error.message}`);
  return data?.[0]?.payload ?? null;
}

async function catalogSets(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  language: string,
): Promise<Json> {
  const { data, error } = await supabase
    .from("catalog_sets")
    .select("*")
    .order("release_date", { ascending: false, nullsFirst: false });
  if (error) throw new Error(`catalog_sets: ${error.message}`);
  const sets = (data ?? []).map((row: Json) => setRowToLegacy(row, language));
  return { data: sets, count: sets.length, source: "tcgdex-catalog" };
}

async function catalogNames(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  view: "catalog_types" | "catalog_rarities",
): Promise<Json> {
  const { data, error } = await supabase.from(view).select("name").order("name");
  if (error) throw new Error(`${view}: ${error.message}`);
  const names = (data ?? []).map((row: { name: string }) => row.name);
  return { data: names, count: names.length, source: "tcgdex-catalog" };
}

// ---------------------------------------------------------------------
// Legacy pokemontcg.io (red temporal hasta el 2027-03-01)
// ---------------------------------------------------------------------

async function fetchUpstream(path: string): Promise<unknown> {
  const apiKey = Deno.env.get("POKEMON_TCG_API_KEY") ?? "";
  const headers: Record<string, string> = apiKey ? { "X-Api-Key": apiKey } : {};
  let lastError: unknown;
  // pokemontcg.io devuelve 500/502/503 intermitentes (verificado 2026-12-30
  // en directo, también con queries ligeras): reintentar más y con más aire.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        headers,
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        const err = new Error(`upstream ${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } catch (err) {
      // Un 4xx del upstream (query Lucene inválida) no se arregla reintentando.
      const status = (err as { status?: number })?.status;
      if (status && status >= 400 && status < 500) throw err;
      lastError = err;
      if (attempt < 4) await new Promise((r) => setTimeout(r, 700 * 2 ** attempt));
    }
  }
  throw lastError;
}

// El front construye name:"Pikachu*" (comodín dentro de comillas) y
// pokemontcg.io rechaza esa query Lucene (error determinista, verificado
// 2026-12-30: name:"Pikachu*" → 502; name:Pikachu* → 213 cartas).
// Normaliza campo:"término*" → campo:término* si es una palabra, y
// campo:"término" (sin comodín) si lleva espacios, p. ej. "Mr. Mime*".
function normalizeQuery(q: string): string {
  return q.replace(/(\w+(?:\.\w+)?):"([^"]*)\*"/g, (_m, field, term) =>
    /\s/.test(term) ? `${field}:"${term}"` : `${field}:${term}*`
  );
}

async function legacySearch(req: Request, params: URLSearchParams): Promise<Response> {
  const queryParts: string[] = [];
  const q = params.get("q")?.trim();
  if (q) queryParts.push(q.includes(":") ? normalizeQuery(q) : `name:*${q}*`);
  const set = params.get("set");
  if (set && set !== "all") queryParts.push(`set.id:"${set}"`);
  const rarity = params.get("rarity");
  if (rarity && rarity !== "all") queryParts.push(`rarity:"${rarity}"`);
  const upstream = new URLSearchParams();
  if (queryParts.length) upstream.set("q", queryParts.join(" AND "));
  for (const key of ["page", "pageSize", "orderBy"]) {
    const v = params.get(key);
    if (v) upstream.set(key, v);
  }
  const upstreamPath = `/cards?${upstream}`;
  // Caché stale en el edge: si pokemontcg.io cae, servir la última
  // respuesta buena de esta misma query antes que un 502 (que el front
  // convierte en «No cards found»).
  const cacheKey = new Request(`https://cache.pokecollector${upstreamPath}`);
  let cache: Cache | null = null;
  try { cache = await caches.open("pokemon-cards"); } catch { cache = null; }
  try {
    const data = await fetchUpstream(upstreamPath);
    if (cache) {
      const stored = new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" },
      });
      await cache.put(cacheKey, stored).catch(() => {});
    }
    return json(req, data, 200, 600);
  } catch (err) {
    const stale = cache ? await cache.match(cacheKey).catch(() => undefined) : undefined;
    if (stale) return json(req, await stale.json(), 200, 60);
    throw err;
  }
}

// ---------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== "GET") return json(req, { error: "Method not allowed" }, 405);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip, 100, 15 * 60 * 1000)) {
    return json(req, { error: "Too many requests" }, 429);
  }

  const url = new URL(req.url);
  const parts = url.pathname.split("/").filter(Boolean);
  const route = parts.slice(parts.indexOf("pokemon") + 1).join("/");
  const source = catalogSource();

  try {
    if (route === "cards") {
      if (rateLimited(`search:${ip}`, 30, 60 * 1000)) {
        return json(req, { error: "Too many searches" }, 429);
      }
      if (source !== "legacy") {
        try {
          const supabase = createServiceClient();
          if (await catalogCount(supabase) > 0) {
            return json(req, await catalogSearch(supabase, url.searchParams), 200, 300);
          }
          if (!legacyAllowed()) {
            return json(req, { error: "Catalog not populated yet" }, 503);
          }
        } catch (err) {
          if (!legacyAllowed()) throw err;
          // Catálogo aún sin migración/poblar: red legacy temporal.
        }
      }
      return await legacySearch(req, url.searchParams);
    }

    if (route.startsWith("cards/")) {
      const id = decodeURIComponent(route.slice("cards/".length));
      if (!/^[\w.-]+$/.test(id)) return json(req, { error: "Invalid id" }, 400);
      if (source !== "legacy") {
        try {
          const supabase = createServiceClient();
          const card = await catalogCardById(supabase, id);
          if (card) return json(req, { data: card, source: "tcgdex-catalog" }, 200, 3600);
          if (!legacyAllowed()) return json(req, { error: "Card not found" }, 404);
        } catch (err) {
          if (!legacyAllowed()) throw err;
        }
      }
      const data = await fetchUpstream(`/cards/${id}`);
      return json(req, data, 200, 3600);
    }

    if (route === "sets") {
      if (source !== "legacy") {
        try {
          const supabase = createServiceClient();
          const sets = await catalogSets(supabase, url.searchParams.get("lang") ?? "en");
          if (sets.count > 0) return json(req, sets, 200, 1800);
          if (!legacyAllowed()) return json(req, sets, 200, 60);
        } catch (err) {
          if (!legacyAllowed()) throw err;
        }
      }
      const data = await fetchUpstream(`/sets?orderBy=-releaseDate`) as { data: Json[] };
      const sets = data.data.map((s: Json) => ({
        id: s.id, name: s.name, series: s.series, printedTotal: s.printedTotal,
        releaseDate: s.releaseDate, images: s.images,
        symbol: s.images?.symbol ?? null, logo: s.images?.logo ?? null,
      }));
      return json(req, { data: sets, count: sets.length }, 200, 1800);
    }

    if (route === "types" || route === "rarities") {
      if (source !== "legacy") {
        try {
          const supabase = createServiceClient();
          const names = await catalogNames(
            supabase,
            route === "types" ? "catalog_types" : "catalog_rarities",
          );
          if (names.count > 0) return json(req, names, 200, 3600);
          if (!legacyAllowed()) return json(req, names, 200, 60);
        } catch (err) {
          if (!legacyAllowed()) throw err;
        }
      }
      const data = await fetchUpstream(`/${route}`);
      return json(req, data, 200, 3600);
    }

    return json(req, { error: "Not found" }, 404);
  } catch (_err) {
    return json(req, {
      error: legacyAllowed()
        ? "Pokémon TCG API unavailable"
        : "Catalog unavailable",
    }, 502);
  }
});
