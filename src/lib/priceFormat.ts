import type { CardmarketPrice } from "@/lib/cardmarketPrices";

/** Precio de referencia a mostrar: trend, con low/avg como respaldo. */
export function referencePrice(price?: CardmarketPrice | null): number | null {
  if (!price) return null;
  return price.trend ?? price.avg30 ?? price.avg ?? price.low ?? null;
}

export function formatEur(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)} €`;
}
