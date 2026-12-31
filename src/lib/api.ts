import axios, { AxiosInstance, AxiosResponse, AxiosRequestConfig } from "axios";
import type {
  PokemonCard,
  PokemonSet,
  PokemonType,
  PokemonRarity,
} from "@/types";
import type { PokemonCardSet } from "@/types/pokemon";

// Pokemon TCG API specific types
interface PokemonCardSearchParams {
  q?: string;
  page?: number;
  pageSize?: number;
  orderBy?: string;
  select?: string;
  // Término crudo de la caja de búsqueda (ver types/pokemon.ts, que es el
  // tipo que usan los componentes; este duplicado local debe ir alineado).
  searchTerm?: string;
}

interface PokemonCardSearchResponse {
  data: PokemonCard[];
  page: number;
  pageSize: number;
  count: number;
  totalCount: number;
}

interface PokemonSetSearchResponse {
  data: PokemonSet[];
  page: number;
  pageSize: number;
  count: number;
  totalCount: number;
}

interface PokemonTypeSearchResponse {
  data: PokemonType[];
  page: number;
  pageSize: number;
  count: number;
  totalCount: number;
}

interface PokemonRaritySearchResponse {
  data: PokemonRarity[];
  page: number;
  pageSize: number;
  count: number;
  totalCount: number;
}

import { PokemonCache } from "./cache";
import { normalizeCardId } from "./utils";
import { pokemonApiCircuitBreaker, CircuitState } from "./circuitBreaker";
import { mockDataService } from "./mockData";

// Backend en Supabase Edge Functions (antes Render): /functions/v1/pokemon/*
const API_BASE =
  import.meta.env.VITE_API_BASE ||
  `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

// Request deduplication map with proper typing
const pendingRequests = new Map<string, Promise<any>>();

// Rate limiting class with TypeScript
class RateLimiter {
  private requests: number[] = [];
  private readonly maxRequests: number = 100; // Max requests per minute
  private readonly timeWindow: number = 60 * 1000; // 1 minute

  canMakeRequest(): boolean {
    const now = Date.now();
    // Remove old requests outside the time window
    this.requests = this.requests.filter(
      (time) => now - time < this.timeWindow
    );

    if (this.requests.length >= this.maxRequests) {
      return false;
    }

    this.requests.push(now);
    return true;
  }

  getWaitTime(): number {
    if (this.requests.length === 0) return 0;
    const oldestRequest = Math.min(...this.requests);
    return Math.max(0, this.timeWindow - (Date.now() - oldestRequest));
  }
}

const rateLimiter = new RateLimiter();

// Enhanced axios configuration interface
interface RetryConfig extends AxiosRequestConfig {
  retry?: number;
  retryCount?: number;
  retryDelay?: number;
}

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE,
  timeout: 60000, // La API de pokemontcg.io puede tardar; sin cold start de Render
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Enhanced retry interceptor with exponential backoff and jitter
api.interceptors.response.use(undefined, async (err) => {
  const config = err.config as RetryConfig;
  if (!config || !config.retry) {
    return Promise.reject(err);
  }

  // Don't retry 404 errors (Not Found) - they are definitive errors
  if (err.response?.status === 404) {
    return Promise.reject(err);
  }

  // Don't retry 400-499 errors (client errors)
  if (err.response?.status >= 400 && err.response?.status < 500) {
    return Promise.reject(err);
  }

  config.retryCount = config.retryCount || 0;

  if (config.retryCount >= config.retry) {
    return Promise.reject(err);
  }

  config.retryCount += 1;

  // Exponential backoff with jitter - reduced for better performance
  const baseDelay = config.retryDelay || 1000; // Reduced from 2000 to 1000
  const exponentialDelay = baseDelay * Math.pow(2, config.retryCount - 1);
  const jitter = Math.random() * 1000; // Reduced from 2000 to 1000
  const delay = Math.min(exponentialDelay + jitter, 30000); // Reduced from 60000 to 30000

  await new Promise((resolve) => setTimeout(resolve, delay));

  return api(config);
});

// Request interceptor for rate limiting
api.interceptors.request.use(async (config) => {
  // Check rate limit
  if (!rateLimiter.canMakeRequest()) {
    const waitTime = rateLimiter.getWaitTime();
    if (waitTime > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }
  }

  return config;
});

// Default config for requests with proper typing
const defaultConfig: RetryConfig = {
  retry: 2, // Reduced from 3 to 2 for better performance
  retryDelay: 1000, // Reduced from 2000 to 1000 for faster responses
};

// Helper function for request deduplication with proper typing
function deduplicateRequest<T>(
  key: string,
  requestFn: () => Promise<T>
): Promise<T> {
  if (pendingRequests.has(key)) {
    return pendingRequests.get(key)!;
  }

  const promise = requestFn().finally(() => {
    pendingRequests.delete(key);
  });

  pendingRequests.set(key, promise);
  return promise;
}

export async function getRarities(): Promise<string[]> {
  const cacheKey = "rarities";
  const cached = PokemonCache.get<string[]>(cacheKey);

  if (cached) {
    return cached;
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      // Call backend instead of external API
      const { data }: AxiosResponse<{ data: string[] }> = await api.get(
        "/pokemon/rarities",
        defaultConfig
      );

      if (!data || !Array.isArray(data.data)) {
        console.warn("Unexpected rarities data format:", data);
        return [];
      }

      PokemonCache.set(cacheKey, data.data);
      return data.data;
    } catch (error) {
      console.error("Error fetching rarities:", error);
      // Use mock data as fallback
      console.warn("🔄 APIs unavailable, using mock data for rarities");
      return mockDataService.getRarities();
    }
  });
}

export async function searchCards(
  params: PokemonCardSearchParams
): Promise<PokemonCardSearchResponse> {
  console.log('🔍 searchCards called with params:', params);
  console.log('🔧 Circuit breaker stats:', pokemonApiCircuitBreaker.getStats());

  // Query normalizada ANTES de la clave de caché: la búsqueda automática
  // del dashboard (sin orderBy, con campos heredados name/types/q) y el
  // botón Buscar (orderBy=name, q construido) pedían la misma búsqueda con
  // claves y URLs distintas, y la automática podía pintar un cero falso
  // que el botón corregía al instante (QA ronda 4, 2026-12-31). Con la
  // misma query normalizada comparten caché, deduplicación y respuesta.
  const p0 = params as any;
  const structured0: string[] = [];
  if (params.searchTerm?.trim()) {
    structured0.push(`name:"${params.searchTerm.trim()}*"`);
  }
  if (p0.type && p0.type !== "all") structured0.push(`types:${p0.type}`);
  if (p0.set && p0.set !== "all") structured0.push(`set.id:${p0.set}`);
  if (p0.rarity && p0.rarity !== "all") {
    structured0.push(`rarity:"${p0.rarity}"`);
  }
  if (p0.supertype && p0.supertype !== "all") {
    structured0.push(`supertype:"${p0.supertype}"`);
  }
  if (p0.subtype && p0.subtype !== "all") {
    structured0.push(`subtype:"${p0.subtype}"`);
  }
  const normalizedQuery =
    structured0.length > 0 ? structured0.join(" ") : params.q || "";
  const normalizedParams = {
    q: normalizedQuery,
    page: params.page || 1,
    pageSize: params.pageSize || 20,
    orderBy: params.orderBy || "name",
  };
  const cacheKey = PokemonCache.getSearchKey(normalizedParams);
  // Solo caché fresca: PokemonCache.get() servía búsquedas de hasta 24 h
  // aunque setSearchResult marca stale a los ~21 min, y un resultado viejo
  // pisaba búsquedas repetidas (QA ronda 3, 2026-12-31).
  const cachedEntry =
    PokemonCache.getStale<PokemonCardSearchResponse>(cacheKey);
  if (cachedEntry && !cachedEntry.isStale && cachedEntry.data.data.length > 0) {
    console.log('📦 Using cached data for search');
    return cachedEntry.data;
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      console.log('🚀 Attempting API call through circuit breaker');
      // Try with circuit breaker
      const fetchOnce = async (cacheBust: boolean) => {
        console.log('📡 Making API request to /pokemon/cards with query:', normalizedQuery);
        const {
          data,
        }: AxiosResponse<{
          data: PokemonCard[];
          page: number;
          pageSize: number;
          count: number;
          totalCount: number;
        }> = await api.get("/pokemon/cards", {
          ...defaultConfig,
          params: {
            q: normalizedQuery || undefined,
            page: normalizedParams.page,
            pageSize: normalizedParams.pageSize,
            orderBy: normalizedParams.orderBy,
            // Solo en el reintento: evita que la caché HTTP del navegador
            // (Cache-Control 600 s de la Edge Function) devuelva el mismo
            // vacío; la función ignora parámetros desconocidos.
            ...(cacheBust ? { _retry: 1 } : {}),
          },
        });
        console.log('✅ API request successful, received data:', data);
        return data;
      };
      let data = await pokemonApiCircuitBreaker.execute(() => fetchOnce(false));
      // pokemontcg.io/edge devuelven a veces 200 vacío intermitente para
      // queries con resultado (Pikachu+Base Set: 0 automático, 1 al pulsar
      // Buscar; QA ronda 4). Un único reintento con aire antes de pintar
      // cero; un cero legítimo solo paga una segunda llamada.
      if (!data.data || data.data.length === 0) {
        await new Promise((r) => setTimeout(r, 800));
        data = await pokemonApiCircuitBreaker.execute(() => fetchOnce(true));
      }

      const response: PokemonCardSearchResponse = {
        data: data.data || [],
        page: data.page || 1,
        pageSize: data.pageSize || 20,
        count: data.count || 0,
        totalCount: data.totalCount || 0,
      };

      // No cachear resultados vacíos: un falso cero por caída del upstream
      // quedaba fijado 30 min aunque la API se recuperara (QA 2026-12-31).
      if (response.data.length > 0) {
        PokemonCache.setSearchResult(cacheKey, response);
      }
      return response;
    } catch (error) {
      console.error("❌ Error searching cards:", error);
      console.error("❌ Error details:", {
        message: error instanceof Error ? error.message : 'Unknown error',
        status: (error as any)?.response?.status,
        statusText: (error as any)?.response?.statusText,
        url: (error as any)?.config?.url,
        baseURL: (error as any)?.config?.baseURL
      });

      // Try to get stale data from cache as fallback
      const staleData =
        PokemonCache.getStale<PokemonCardSearchResponse>(cacheKey);
      // Nunca servir un vacío stale como respuesta: era otra vía del cero
      // falso sin botón Reintentar.
      if (staleData && staleData.data.data.length > 0) {
        console.warn("⚠️ Using stale data as fallback for search");
        return staleData.data;
      }

      // Propagar el error: devolver mock/vacío hacía que una caída de
      // pokemontcg.io pareciera «no hay cartas» (Pikachu, QA 2026-12-31).
      // La UI debe mostrar estado de error con reintento, distinto de 0 resultados.
      throw error;
    }
  });
}

export async function getSets(
  language: string = "en"
): Promise<PokemonCardSet[]> {
  const cacheKey = `pokemon:sets:${language}`;
  const cachedData = PokemonCache.get<PokemonCardSet[]>(cacheKey);

  if (cachedData) {
    return cachedData;
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      // Call backend instead of external API
      const { data }: AxiosResponse<{ data: PokemonCardSet[] }> = await api.get(
        "/pokemon/sets",
        {
          ...defaultConfig,
          params: { lang: language },
        }
      );
      const sets = data.data || [];
      PokemonCache.set(cacheKey, sets);
      return sets;
    } catch (error) {
      console.error("Error fetching sets:", error);
      // Use mock data as fallback
      console.warn("🔄 APIs unavailable, using mock data for sets");
      return mockDataService.getSets();
    }
  });
}

export async function getTypes(): Promise<string[]> {
  const cacheKey = "pokemon:types";
  const cachedData = PokemonCache.get<string[]>(cacheKey);

  if (cachedData) {
    return cachedData;
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      // Call backend instead of external API
      const { data }: AxiosResponse<{ data: string[] }> = await api.get(
        "/pokemon/types",
        defaultConfig
      );
      const types = data.data || [];
      PokemonCache.set(cacheKey, types);
      return types;
    } catch (error) {
      console.error("Error fetching types:", error);
      // Use mock data as fallback
      console.warn("🔄 APIs unavailable, using mock data for types");
      return mockDataService.getTypes();
    }
  });
}

// Batch API call for filter data with proper typing
export async function getFilterData(): Promise<{
  sets: PokemonCardSet[];
  types: string[];
  rarities: string[];
}> {
  const cacheKey = "filter-data";
  const cached = PokemonCache.get<{
    sets: PokemonCardSet[];
    types: string[];
    rarities: string[];
  }>(cacheKey);

  if (cached) {
    return cached;
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      // Use Promise.allSettled to handle partial failures gracefully
      const [setsResult, typesResult, raritiesResult] =
        await Promise.allSettled([getSets(), getTypes(), getRarities()]);

      const result = {
        sets: setsResult.status === "fulfilled" ? setsResult.value : [],
        types: typesResult.status === "fulfilled" ? typesResult.value : [],
        rarities:
          raritiesResult.status === "fulfilled" ? raritiesResult.value : [],
      };

      // Cache the combined result
      PokemonCache.set(cacheKey, result);
      return result;
    } catch (error) {
      console.error("Error fetching filter data:", error);
      return {
        sets: [],
        types: [],
        rarities: [],
      };
    }
  });
}

// Cache for not found cards to avoid repeated requests
const notFoundCardsCache = new Set<string>();

// List of known problematic card IDs that should never be queried
// Note: Keep IDs exactly as they appear in the API (case-sensitive)
const knownProblematicCardIds = new Set([
  // Cards that cause 404 errors even with correct normalization
  "xyp-XY62",
  "xyp-XY63",
  "xyp-XY64",
]);

// Function to create a placeholder card when not found
function createPlaceholderCard(id: string): PokemonCard {
  return {
    id: id, // Keep original ID with case
    name: "Card Unavailable",
    number: "N/A",
    set: {
      name: "Unknown Set",
      printedTotal: 0,
    } as any,
    supertype: "Unknown",
    subtypes: [],
    types: [],
    images: {
      small: "/images/card-placeholder.svg",
      large: "/images/card-placeholder.svg",
    },
    rarity: "Unknown",
  } as any;
}

export async function getCardById(id: string): Promise<PokemonCard | null> {
  if (!id) return null;

  const normalizedId = normalizeCardId(id);

  // Check if card is known as problematic or already attempted and not found
  if (
    knownProblematicCardIds.has(normalizedId) ||
    notFoundCardsCache.has(normalizedId)
  ) {
    // Create a placeholder instead of returning null
    return createPlaceholderCard(normalizedId);
  }

  const cacheKey = PokemonCache.getCardKey(normalizedId);
  const cachedCard = PokemonCache.get<PokemonCard>(cacheKey);

  if (cachedCard && cachedCard.name !== "Card Unavailable") {
    return cachedCard;
  }
  if (cachedCard) {
    // Placeholder cacheado por una versión anterior: descartarlo y
    // volver a pedir la carta de verdad.
    PokemonCache.remove(cacheKey);
  }

  return deduplicateRequest(cacheKey, async () => {
    try {
      console.log(`🔍 Attempting to fetch card with ID: ${normalizedId}`);
      // Try with circuit breaker
      const data = await pokemonApiCircuitBreaker.execute(async () => {
        console.log(`📡 Making API request to: /pokemon/cards/${normalizedId}`);
        const { data }: AxiosResponse<{ data: PokemonCard }> = await api.get(
          `/pokemon/cards/${normalizedId}`,
          defaultConfig
        );
        console.log(`✅ API request successful for card: ${normalizedId}`);
        return data;
      });

      if (!data || !data.data) {
        // Placeholder sin cachear: la próxima visita reintenta el fetch.
        return createPlaceholderCard(normalizedId);
      }

      // Check if it's an unavailable card (placeholder)
      if (data.data.name === "Card Unavailable") {
        // Create a more complete card object to avoid UI errors
        const placeholderCard: PokemonCard = {
          ...data.data,
          id: normalizedId,
          number: "N/A",
          set: {
            name: "Unknown Set",
            printedTotal: 0,
          } as any,
          // Add minimum properties needed for UI
          supertype: "Unknown",
          subtypes: [],
          types: [],
          images: {
            small: "/images/card-placeholder.svg",
            large: "/images/card-placeholder.svg",
          },
          rarity: "Unknown",
        };

        return placeholderCard;
      }

      PokemonCache.set(cacheKey, data.data, 600000); // 10 minutes stale time
      return data.data;
    } catch (error: any) {
      console.error(`Error fetching card ${normalizedId}:`, error);
      console.error(`❌ Error details:`, {
        message: error instanceof Error ? error.message : 'Unknown error',
        status: (error as any)?.response?.status,
        statusText: (error as any)?.response?.statusText,
        url: (error as any)?.config?.url
      });

      // Try to get stale data from cache as fallback
      const staleData = PokemonCache.getStale<PokemonCard>(cacheKey);
      if (staleData && staleData.data.name !== "Card Unavailable") {
        console.warn(`Using stale data as fallback for card ${normalizedId}`);
        return staleData.data;
      }

      // If it's a 404, the backend doesn't have individual card endpoints
      // Try to get the card from search results as fallback
      if (error.response && error.response.status === 404) {
        console.log(`🔄 Backend doesn't support individual card endpoint, trying search fallback for: ${normalizedId}`);
        try {
          const searchResult = await searchCards({ q: `id:${normalizedId}`, pageSize: 1 });
          if (searchResult.data && searchResult.data.length > 0) {
            const foundCard = searchResult.data[0];
            console.log(`✅ Found card via search fallback: ${foundCard.name}`);
            // Cache the found card
            PokemonCache.set(cacheKey, foundCard, 3600000); // 1 hour cache
            return foundCard;
          }
        } catch (searchError) {
          console.error(`❌ Search fallback also failed:`, searchError);
        }
        
        // Sin cachear el placeholder ni marcar not-found en sesión: un
        // 404 transitorio no debe condenar la carta (QA 2026-12-31).
        return createPlaceholderCard(normalizedId);
      }

      if (process.env.NODE_ENV !== "production") {
        console.error(
          `Failed to fetch card details for ${normalizedId}:`,
          error
        );
      }

      // Error no-404 (p. ej. 502 del upstream): propagarlo para que la UI
      // muestre error con reintento en vez de una carta placeholder cacheada
      // 10 min que parecía «detalle no disponible» (QA 2026-12-31).
      throw error;
    }
  });
}

// Function to clean cache periodically
setInterval(() => {
  PokemonCache.clearOldItems();
}, 60 * 60 * 1000); // Clean every hour

// Función para limpiar todo el cache (útil para debugging)
export function clearAllCache(): void {
  console.log('🧹 Clearing all cache');
  PokemonCache.clearOldItems();
  // También limpiar localStorage completamente para datos de Pokemon
  Object.keys(localStorage).forEach(key => {
    if (key.startsWith('pokemon_cache_')) { // cubre v1 y v2
      localStorage.removeItem(key);
    }
  });
}

// Función para resetear el circuit breaker (útil para debugging)
export function resetCircuitBreaker(): void {
  console.log('🔄 Resetting circuit breaker manually');
  pokemonApiCircuitBreaker.reset();
}

// Función para obtener el estado del circuit breaker
export function getCircuitBreakerStats() {
  return pokemonApiCircuitBreaker.getStats();
}

// Función para forzar una nueva búsqueda sin cache
export async function forceSearchCards(params: PokemonCardSearchParams): Promise<PokemonCardSearchResponse> {
  console.log('🔄 Forcing new search without cache');
  
  // Limpiar cache específico de esta búsqueda
  const cacheKey = PokemonCache.getSearchKey(params);
  localStorage.removeItem(cacheKey);
  
  // Hacer la petición directamente sin usar cache
  try {
    const data = await pokemonApiCircuitBreaker.execute(async () => {
      let queryString = params.q || "";

      if ((params as any).set && (params as any).set !== "all" && !queryString.includes("set.id:")) {
        const setFilter = `set.id:${(params as any).set}`;
        queryString = queryString ? `${queryString} ${setFilter}` : setFilter;
      }

      if ((params as any).rarity && (params as any).rarity !== "all" && !queryString.includes("rarity:")) {
        const rarityFilter = `rarity:"${(params as any).rarity}"`;
        queryString = queryString ? `${queryString} ${rarityFilter}` : rarityFilter;
      }

      const { data } = await api.get("/pokemon/cards", {
        ...defaultConfig,
        params: {
          q: queryString || undefined,
          page: params.page,
          pageSize: params.pageSize,
          orderBy: params.orderBy,
        },
      });
      return data;
    });

    const response: PokemonCardSearchResponse = {
      data: data.data || [],
      page: data.page || 1,
      pageSize: data.pageSize || 20,
      count: data.count || 0,
      totalCount: data.totalCount || 0,
    };

    console.log('✅ Forced search successful, got real data:', response);
    return response;
  } catch (error) {
    console.error('❌ Forced search failed:', error);
    throw error;
  }
}

// Función para debugging - forzar reset completo
export function forceResetApiState(): void {
  console.log('🔄 Forcing complete API state reset');
  clearAllCache();
  resetCircuitBreaker();
  console.log('✅ API state reset complete');
}

// Exponer funciones globalmente para debugging en desarrollo
if (import.meta.env.DEV) {
  (window as any).pokemonApi = {
    clearCache: clearAllCache,
    resetCircuitBreaker,
    getCircuitBreakerStats,
    forceReset: forceResetApiState,
    searchCards: forceSearchCards
  };
}
