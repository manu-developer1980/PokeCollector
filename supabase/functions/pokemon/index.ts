// Proxy de la Pokémon TCG API (migración desde Render, 2026-12-30).
// Rutas: GET /functions/v1/pokemon/cards | /cards/:id | /sets | /types | /rarities
// Sin logs de cabeceras ni de la API key. Caché vía Cache-Control.

const API_BASE = "https://api.pokemontcg.io/v2";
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

  try {
    if (route === "cards") {
      if (rateLimited(`search:${ip}`, 30, 60 * 1000)) {
        return json(req, { error: "Too many searches" }, 429);
      }
      const p = url.searchParams;
      const queryParts: string[] = [];
      const q = p.get("q")?.trim();
      if (q) queryParts.push(q.includes(":") ? normalizeQuery(q) : `name:*${q}*`);
      const set = p.get("set");
      if (set && set !== "all") queryParts.push(`set.id:"${set}"`);
      const rarity = p.get("rarity");
      if (rarity && rarity !== "all") queryParts.push(`rarity:"${rarity}"`);
      const params = new URLSearchParams();
      if (queryParts.length) params.set("q", queryParts.join(" AND "));
      for (const key of ["page", "pageSize", "orderBy"]) {
        const v = p.get(key);
        if (v) params.set(key, v);
      }
      const upstreamPath = `/cards?${params}`;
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

    if (route.startsWith("cards/")) {
      const id = decodeURIComponent(route.slice("cards/".length));
      if (!/^[\w.-]+$/.test(id)) return json(req, { error: "Invalid id" }, 400);
      const data = await fetchUpstream(`/cards/${id}`);
      return json(req, data, 200, 3600);
    }

    if (route === "sets") {
      const data = await fetchUpstream(`/sets?orderBy=-releaseDate`) as { data: any[] };
      const sets = data.data.map((s: any) => ({
        id: s.id, name: s.name, series: s.series, printedTotal: s.printedTotal,
        releaseDate: s.releaseDate, images: s.images,
        symbol: s.images?.symbol ?? null, logo: s.images?.logo ?? null,
      }));
      return json(req, { data: sets, count: sets.length }, 200, 1800);
    }

    if (route === "types" || route === "rarities") {
      const data = await fetchUpstream(`/${route}`);
      return json(req, data, 200, 3600);
    }

    return json(req, { error: "Not found" }, 404);
  } catch (_err) {
    return json(req, { error: "Pokémon TCG API unavailable" }, 502);
  }
});
