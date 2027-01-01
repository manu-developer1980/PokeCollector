import { useEffect, useState } from "react";
import {
  fetchCardmarketPrices,
  type CardmarketHistoryPoint,
  type CardmarketPriceMap,
} from "@/lib/cardmarketPrices";

/** Precios Cardmarket EUR para una lista de cartas (degrada a {}). */
export function useCardmarketPrices(
  cardIds: string[],
  historyCardId?: string,
): { prices: CardmarketPriceMap; history: CardmarketHistoryPoint[] } {
  const [prices, setPrices] = useState<CardmarketPriceMap>({});
  const [history, setHistory] = useState<CardmarketHistoryPoint[]>([]);
  const key = `${cardIds.join(",")}|${historyCardId ?? ""}`;

  useEffect(() => {
    let cancelled = false;
    const ids = key.split("|")[0] ? key.split("|")[0].split(",") : [];
    if (ids.length === 0 && !historyCardId) {
      setPrices({});
      setHistory([]);
      return;
    }
    fetchCardmarketPrices(ids, historyCardId).then((result) => {
      if (cancelled) return;
      setPrices(result.prices);
      setHistory(result.history);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { prices, history };
}
