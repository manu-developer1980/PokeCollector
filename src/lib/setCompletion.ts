import type { Collection } from "@/types/pokemon";
import type { CardmarketPriceMap } from "@/lib/cardmarketPrices";

export interface SetProgress {
  setId: string;
  setName: string;
  setSymbol?: string;
  ownedCount: number;
  totalCount: number;
  percentage: number;
  /** card_id poseídos del set (para calcular huecos). */
  ownedIds: string[];
  /** Cartas distintas poseídas por idioma de impresión. */
  ownedByLanguage: Record<string, number>;
}

interface CardSetInfo {
  id: string;
  name: string;
  total?: number;
  printedTotal?: number;
  images?: { symbol?: string; logo?: string };
}

// Agrupa las cartas de todas las colecciones por set y calcula el progreso
// (cartas distintas poseídas / total del set). El campo `set` de cada carta
// ya viene enriquecido desde la Pokemon TCG API al cargar la colección, así
// que esto no requiere ninguna llamada adicional.
export function computeSetProgress(collections: Collection[]): SetProgress[] {
  const bySet = new Map<
    string,
    {
      name: string;
      symbol?: string;
      total: number;
      owned: Set<string>;
      byLanguage: Map<string, Set<string>>;
    }
  >();

  for (const collection of collections) {
    for (const card of collection.cards || []) {
      const set = card.set as CardSetInfo | undefined;
      if (!set?.id) continue;

      if (!bySet.has(set.id)) {
        bySet.set(set.id, {
          name: set.name,
          symbol: set.images?.symbol,
          total: set.total ?? set.printedTotal ?? 0,
          owned: new Set(),
          byLanguage: new Map(),
        });
      }

      const entry = bySet.get(set.id)!;
      entry.owned.add(card.card_id);
      const language = card.language ?? "en";
      if (!entry.byLanguage.has(language)) {
        entry.byLanguage.set(language, new Set());
      }
      entry.byLanguage.get(language)!.add(card.card_id);
    }
  }

  return Array.from(bySet.entries())
    .map(([setId, data]) => ({
      setId,
      setName: data.name,
      setSymbol: data.symbol,
      ownedCount: data.owned.size,
      totalCount: data.total,
      percentage:
        data.total > 0 ? Math.round((data.owned.size / data.total) * 100) : 0,
      ownedIds: Array.from(data.owned),
      ownedByLanguage: Object.fromEntries(
        Array.from(data.byLanguage.entries()).map(([lang, ids]) => [
          lang,
          ids.size,
        ]),
      ),
    }))
    .sort((a, b) => b.percentage - a.percentage);
}

export interface MissingCost {
  missingCount: number;
  pricedCount: number;
  /** Suma low de los huecos con precio (estimación, ver UI). */
  totalLow: number;
  /** Suma trend de los huecos con precio (estimación, ver UI). */
  totalTrend: number;
  snapshotDate: string | null;
}

/**
 * Coste estimado de completar un set: suma low/trend Cardmarket de
 * los huecos con mapeo. Los huecos sin precio no suman (se cuentan
 * aparte para etiquetar la cobertura, nunca se inventa un precio).
 * La guía no da precio por idioma/estado: es estimación de referencia.
 */
export function computeMissingCost(
  missingCardIds: string[],
  prices: CardmarketPriceMap,
): MissingCost {
  let pricedCount = 0;
  let totalLow = 0;
  let totalTrend = 0;
  let snapshotDate: string | null = null;
  for (const cardId of missingCardIds) {
    const price = prices[cardId];
    if (!price) continue;
    const low = price.low ?? price.trend ?? price.avg;
    const trend = price.trend ?? price.avg30 ?? price.avg ?? price.low;
    if (low === null && trend === null) continue;
    pricedCount++;
    if (low !== null) totalLow += low;
    if (trend !== null) totalTrend += trend;
    if (!snapshotDate || price.snapshotDate > snapshotDate) {
      snapshotDate = price.snapshotDate;
    }
  }
  return {
    missingCount: missingCardIds.length,
    pricedCount,
    totalLow,
    totalTrend,
    snapshotDate,
  };
}
