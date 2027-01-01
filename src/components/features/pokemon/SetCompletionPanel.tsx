import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell, ChevronDown, ChevronUp, Download } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAuth } from "../../../../supabase/auth";
import type { Collection, PokemonCard } from "@/types/pokemon";
import {
  computeMissingCost,
  computeSetProgress,
  type SetProgress,
} from "@/lib/setCompletion";
import { searchCards } from "@/lib/api";
import { fetchCardmarketPrices } from "@/lib/cardmarketPrices";
import { formatEur, referencePrice } from "@/lib/priceFormat";
import { downloadTextFile, wantsToCardmarketCsv } from "@/lib/euExport";
import { createPriceAlert } from "@/lib/priceAlerts";

interface SetCompletionPanelProps {
  collections: Collection[];
  hasPriceAlerts?: boolean;
}

interface SetDetail {
  missing: PokemonCard[];
  totalLow: number;
  totalTrend: number;
  pricedCount: number;
  snapshotDate: string | null;
  prices: Awaited<ReturnType<typeof fetchCardmarketPrices>>["prices"];
}

/**
 * Progreso por set + coste estimado de completar (huecos, suma
 * low/trend Cardmarket EUR con cobertura de mapeo etiquetada),
 * exportación wants de huecos y alerta de bajada por hueco.
 * Los huecos se cargan bajo demanda por set para no pedir todo el
 * catálogo al abrir la pestaña.
 */
export default function SetCompletionPanel({
  collections,
  hasPriceAlerts = false,
}: SetCompletionPanelProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const setsProgress = computeSetProgress(collections);
  const [openSetId, setOpenSetId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, SetDetail>>({});
  const [loadingSetId, setLoadingSetId] = useState<string | null>(null);

  if (setsProgress.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        {t("setCompletion.empty")}
      </div>
    );
  }

  const loadDetail = async (set: SetProgress) => {
    if (openSetId === set.setId) {
      setOpenSetId(null);
      return;
    }
    setOpenSetId(set.setId);
    if (details[set.setId]) return;
    setLoadingSetId(set.setId);
    try {
      const owned = new Set(set.ownedIds);
      const all: PokemonCard[] = [];
      let page = 1;
      let totalCount = Infinity;
      while (all.length < totalCount && page <= 4) {
        const result = await searchCards({
          q: `set.id:${set.setId}`,
          page,
          pageSize: 250,
          orderBy: "number",
        } as Parameters<typeof searchCards>[0]);
        all.push(...(result.data as PokemonCard[]));
        totalCount = result.totalCount;
        if (result.data.length === 0) break;
        page++;
      }
      const missing = all.filter((card) => !owned.has(card.id));
      const { prices } = await fetchCardmarketPrices(missing.map((c) => c.id));
      const cost = computeMissingCost(missing.map((c) => c.id), prices);
      setDetails((prev) => ({
        ...prev,
        [set.setId]: {
          missing,
          totalLow: cost.totalLow,
          totalTrend: cost.totalTrend,
          pricedCount: cost.pricedCount,
          snapshotDate: cost.snapshotDate,
          prices,
        },
      }));
    } catch {
      toast({ description: t("eu.setLoadError"), variant: "destructive" });
      setOpenSetId(null);
    } finally {
      setLoadingSetId(null);
    }
  };

  const exportWants = (set: SetProgress, detail: SetDetail) => {
    const result = wantsToCardmarketCsv(
      detail.missing.map((card) => ({
        cardId: card.id,
        name: card.name,
        setName: set.setName,
        number: card.number,
        quantity: 1,
        language: "es",
      })),
      detail.prices,
    );
    downloadTextFile(`wants-${set.setId}-cardmarket.csv`, result.csv);
    toast({
      description: t("eu.wantsExported", {
        included: result.included,
        skipped: result.skippedNoMapping,
      }),
    });
  };

  const createGapAlert = async (card: PokemonCard, detail: SetDetail) => {
    if (!user) return;
    const current = referencePrice(detail.prices[card.id]);
    const target = current !== null ? Math.max(0.01, current * 0.9) : 1;
    try {
      await createPriceAlert(card, Number(target.toFixed(2)), user.id);
      toast({ description: t("priceAlerts.createSuccess") });
    } catch {
      toast({ description: t("priceAlerts.createError"), variant: "destructive" });
    }
  };

  return (
    <div className="space-y-3">
      {setsProgress.map((set) => {
        const detail = details[set.setId];
        const isOpen = openSetId === set.setId;
        const topMissing = detail
          ? [...detail.missing]
              .sort(
                (a, b) =>
                  (referencePrice(detail.prices[b.id]) ?? 0) -
                  (referencePrice(detail.prices[a.id]) ?? 0),
              )
              .slice(0, 10)
          : [];
        return (
          <Card key={set.setId}>
            <CardContent className="py-4">
              <div className="flex items-center gap-4">
                {set.setSymbol && (
                  <img
                    src={set.setSymbol}
                    alt=""
                    className="h-8 w-8 object-contain shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <span className="font-medium truncate">{set.setName}</span>
                    <span className="text-sm text-muted-foreground shrink-0">
                      {set.ownedCount}/{set.totalCount} ({set.percentage}%)
                    </span>
                  </div>
                  <Progress value={set.percentage} />
                  {Object.keys(set.ownedByLanguage).length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("eu.ownedByLanguage")}:{" "}
                      {Object.entries(set.ownedByLanguage)
                        .map(([lang, count]) => `${lang.toUpperCase()} ${count}`)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => loadDetail(set)}
                  disabled={loadingSetId === set.setId}
                >
                  {loadingSetId === set.setId
                    ? t("common.loading")
                    : t("eu.missingCostButton")}
                  {isOpen ? (
                    <ChevronUp className="ml-1 h-4 w-4" />
                  ) : (
                    <ChevronDown className="ml-1 h-4 w-4" />
                  )}
                </Button>
              </div>

              {isOpen && detail && (
                <div className="mt-4 space-y-3 border-t pt-3">
                  {detail.missing.length === 0 ? (
                    <p className="text-sm text-emerald-700">{t("eu.setComplete")}</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                        <span>
                          {t("eu.missingCount", { count: detail.missing.length })}
                        </span>
                        <span>
                          {t("eu.costLow")}:{" "}
                          <strong>{formatEur(detail.totalLow)}</strong>
                        </span>
                        <span>
                          {t("eu.costTrend")}:{" "}
                          <strong>{formatEur(detail.totalTrend)}</strong>
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("eu.costEstimateNote", {
                          priced: detail.pricedCount,
                          total: detail.missing.length,
                          date: detail.snapshotDate ?? "—",
                        })}
                      </p>
                      <div className="space-y-1">
                        {topMissing.map((card) => (
                          <div
                            key={card.id}
                            className="flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="truncate">
                              {card.name} · {card.number}
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              <span className="text-muted-foreground">
                                {formatEur(referencePrice(detail.prices[card.id]))}
                              </span>
                              {hasPriceAlerts && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => createGapAlert(card, detail)}
                                  title={t("priceAlerts.notifyButton")}
                                >
                                  <Bell className="h-4 w-4" />
                                </Button>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => exportWants(set, detail)}
                      >
                        <Download className="mr-1 h-4 w-4" />
                        {t("eu.exportWants")}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
