import { useTranslation } from "react-i18next";
import { useCardmarketPrices } from "@/hooks/useCardmarketPrices";
import { formatEur, referencePrice } from "@/lib/priceFormat";
import type { PokemonCard } from "@/types/pokemon";

interface CardmarketPricePanelProps {
  card: PokemonCard;
}

/**
 * Precio Cardmarket EUR (snapshot diario propio) con fecha y fuente,
 * histórico básico si hay snapshots, y degradación honesta: sin mapeo
 * se enseña el precio que traía pokemontcg.io o nada, nunca un número
 * inventado. Precio de referencia, no tasación; la guía pública no da
 * precio por idioma ni estado.
 */
export default function CardmarketPricePanel({ card }: CardmarketPricePanelProps) {
  const { t } = useTranslation();
  const { prices, history } = useCardmarketPrices([card.id], card.id);
  const price = prices[card.id];
  const fallback = card.cardmarket?.prices;

  if (!price && !fallback?.trendPrice && !fallback?.averageSellPrice) {
    return null;
  }

  const trendPoints = history.filter(
    (point): point is typeof point & { trend: number } =>
      typeof point.trend === "number",
  );
  const showHistory = trendPoints.length >= 2;
  const sparkline = (() => {
    if (!showHistory) return "";
    const values = trendPoints.map((p) => p.trend);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return trendPoints
      .map((point, i) => {
        const x = (i / (trendPoints.length - 1)) * 100;
        const y = 28 - ((point.trend - min) / range) * 24;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  })();

  return (
    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-medium">{t("eu.priceTitle")}</h3>
        <span className="text-lg font-bold text-emerald-700">
          {formatEur(
            price
              ? referencePrice(price)
              : fallback?.trendPrice ?? fallback?.averageSellPrice,
          )}
        </span>
      </div>

      {price ? (
        <>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
            <span>{t("eu.trend")}: {formatEur(price.trend)}</span>
            <span>{t("eu.low")}: {formatEur(price.low)}</span>
            <span>{t("eu.avg30")}: {formatEur(price.avg30)}</span>
            {price.trendHolo !== null && (
              <span>{t("eu.trendHolo")}: {formatEur(price.trendHolo)}</span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {t("eu.priceSource", { date: price.snapshotDate })}
            {price.confidence !== null && price.confidence < 0.9
              ? ` · ${t("eu.lowConfidence")}`
              : ""}
          </p>
          {showHistory ? (
            <div className="mt-2">
              <svg
                viewBox="0 0 100 32"
                className="h-8 w-full"
                preserveAspectRatio="none"
                aria-label={t("eu.historyTitle")}
              >
                <polyline
                  points={sparkline}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="text-emerald-600"
                />
              </svg>
              <p className="text-xs text-gray-500">
                {t("eu.historyRange", {
                  from: trendPoints[0].date,
                  to: trendPoints[trendPoints.length - 1].date,
                  count: trendPoints.length,
                })}
              </p>
            </div>
          ) : (
            <p className="mt-1 text-xs text-gray-500">{t("eu.historyEmpty")}</p>
          )}
        </>
      ) : (
        <p className="mt-1 text-xs text-gray-500">
          {t("eu.priceFallback", {
            date: card.cardmarket?.updatedAt?.slice(0, 10) ?? "",
          })}
        </p>
      )}
      <p className="mt-1 text-xs text-gray-500">{t("eu.priceDisclaimer")}</p>
    </div>
  );
}
