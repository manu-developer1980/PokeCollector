import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Download, Upload } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { supabase } from "../../../../supabase/supabase";
import type { Collection, PokemonCard } from "@/types/pokemon";
import { fetchCardmarketPrices } from "@/lib/cardmarketPrices";
import {
  collectionToCsv,
  downloadTextFile,
  wantsToCardmarketCsv,
  wishlistToCsv,
  type ExportCardRow,
} from "@/lib/euExport";
import {
  collectrMatchScore,
  collectrSearchQuery,
  parseCollectrCsv,
  type CollectrRow,
} from "@/lib/collectrImport";
import { searchCards } from "@/lib/api";

interface EuToolsPanelProps {
  collections: Collection[];
  wishlistCards: PokemonCard[];
  userId?: string;
  onImported?: () => void;
}

interface ResolvedImport {
  row: CollectrRow;
  card: PokemonCard | null;
  score: number;
}

/**
 * Herramientas europeas: exportar colección/deseos a CSV, wants list
 * en esquema Cardmarket e importar un CSV de Collectr con vista
 * previa (nada se inserta sin confirmar; lo no resuelto se lista).
 */
export default function EuToolsPanel({
  collections,
  wishlistCards,
  userId,
  onImported,
}: EuToolsPanelProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    resolved: ResolvedImport[];
    skippedCount: number;
    isCollectr: boolean;
  } | null>(null);

  const collectionRows = (): ExportCardRow[] =>
    collections.flatMap((collection) =>
      (collection.cards ?? []).map((card) => ({
        cardId: card.card_id,
        name: card.name ?? card.card_id,
        setName: card.set?.name ?? card.set_name ?? "",
        number: card.number ?? card.card_id.split("-").pop() ?? "",
        quantity: card.quantity ?? 1,
        condition: card.condition,
        language: card.language ?? "en",
        isFoil: card.is_foil,
        isFirstEdition: card.is_first_edition,
        notes: card.notes,
        collectionName: collection.name,
      })),
    );

  const wishlistRows = (): ExportCardRow[] =>
    wishlistCards.map((card) => ({
      cardId: card.id,
      name: card.name,
      setName: card.set?.name ?? "",
      number: card.number ?? "",
      quantity: 1,
      language: card.language ?? "es",
    }));

  const exportCollection = async () => {
    const rows = collectionRows();
    const { prices } = await fetchCardmarketPrices(rows.map((r) => r.cardId));
    downloadTextFile("coleccion-pokecollector.csv", collectionToCsv(rows, prices));
  };

  const exportWishlist = async () => {
    const rows = wishlistRows();
    const { prices } = await fetchCardmarketPrices(rows.map((r) => r.cardId));
    downloadTextFile("deseos-pokecollector.csv", wishlistToCsv(rows, prices));
  };

  const exportWants = async () => {
    const rows = wishlistRows();
    const { prices } = await fetchCardmarketPrices(rows.map((r) => r.cardId));
    const result = wantsToCardmarketCsv(rows, prices);
    downloadTextFile("wants-cardmarket.csv", result.csv);
    toast({
      description: t("eu.wantsExported", {
        included: result.included,
        skipped: result.skippedNoMapping,
      }),
    });
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setPreview(null);
    try {
      const text = await file.text();
      const parsed = parseCollectrCsv(text);
      const resolved: ResolvedImport[] = [];
      // Resolución secuencial y acotada: nombre+número contra el
      // catálogo, puntuando coincidencia de set. Sin adivinar: por
      // debajo de 4 puntos la fila queda sin resolver en la previa.
      for (const row of parsed.rows.slice(0, 500)) {
        try {
          const result = await searchCards({
            q: collectrSearchQuery(row),
            page: 1,
            pageSize: 20,
            orderBy: "name",
          } as Parameters<typeof searchCards>[0]);
          let best: PokemonCard | null = null;
          let bestScore = 0;
          for (const candidate of result.data as PokemonCard[]) {
            const score = collectrMatchScore(row, candidate);
            if (score > bestScore) {
              bestScore = score;
              best = candidate;
            }
          }
          resolved.push({
            row,
            card: bestScore >= 4 ? best : null,
            score: bestScore,
          });
        } catch {
          resolved.push({ row, card: null, score: 0 });
        }
      }
      setPreview({
        resolved,
        skippedCount: parsed.skipped.length,
        isCollectr: parsed.isCollectr,
      });
    } catch {
      toast({ description: t("eu.importError"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!preview || !userId) return;
    const targetCollection =
      collections.find((c) => c.is_default) ?? collections[0];
    if (!targetCollection) {
      toast({ description: t("eu.importNoCollection"), variant: "destructive" });
      return;
    }
    setBusy(true);
    let imported = 0;
    let failed = 0;
    try {
      for (const { row, card } of preview.resolved) {
        if (!card) continue;
        try {
          if (row.watchlist) {
            const wishlistRow: Record<string, unknown> = {
              user_id: userId,
              card_id: card.id,
              name: card.name,
              set_name: card.set?.name ?? row.setName,
              image_url: card.images?.small ?? null,
              language: row.language,
              date_added: new Date().toISOString(),
            };
            let { error } = await (supabase as any)
              .from("wishlist_cards")
              .insert(wishlistRow);
            if (error) {
              // Migración de idioma aún sin aplicar: reintentar sin él.
              delete wishlistRow.language;
              ({ error } = await (supabase as any)
                .from("wishlist_cards")
                .insert(wishlistRow));
            }
            if (error) throw error;
          } else {
            const { data: existing } = await supabase
              .from("collection_cards")
              .select("id, quantity")
              .eq("collection_id", targetCollection.id)
              .eq("card_id", card.id)
              .maybeSingle();
            if (existing) {
              const { error } = await supabase
                .from("collection_cards")
                .update({ quantity: (existing.quantity ?? 1) + row.quantity })
                .eq("id", existing.id);
              if (error) throw error;
            } else {
              const insertRow: Record<string, unknown> = {
                collection_id: targetCollection.id,
                card_id: card.id,
                quantity: row.quantity,
                condition: row.condition,
                is_foil: row.isFoil,
                is_first_edition: row.isFirstEdition,
                language: row.language,
                name: card.name,
                set_name: card.set?.name ?? row.setName,
                image_url: card.images?.small ?? null,
                notes: row.variance ? `Collectr: ${row.variance}` : null,
              };
              let { error } = await (supabase as any)
                .from("collection_cards")
                .insert(insertRow);
              if (error) {
                delete insertRow.language;
                ({ error } = await (supabase as any)
                  .from("collection_cards")
                  .insert(insertRow));
              }
              if (error) throw error;
            }
          }
          imported++;
        } catch {
          failed++;
        }
      }
      toast({
        description: t("eu.importDone", { imported, failed }),
        variant: failed > 0 ? "destructive" : undefined,
      });
      setPreview(null);
      onImported?.();
    } finally {
      setBusy(false);
    }
  };

  const resolvedCount = preview?.resolved.filter((r) => r.card).length ?? 0;
  const unresolved = preview?.resolved.filter((r) => !r.card) ?? [];

  return (
    <div className="mb-6 rounded-md border p-4">
      <h3 className="font-medium">{t("eu.toolsTitle")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("eu.toolsDescription")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={exportCollection} disabled={busy}>
          <Download className="mr-1 h-4 w-4" /> {t("eu.exportCollection")}
        </Button>
        <Button size="sm" variant="outline" onClick={exportWishlist} disabled={busy}>
          <Download className="mr-1 h-4 w-4" /> {t("eu.exportWishlist")}
        </Button>
        <Button size="sm" variant="outline" onClick={exportWants} disabled={busy}>
          <Download className="mr-1 h-4 w-4" /> {t("eu.exportWants")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
        >
          <Upload className="mr-1 h-4 w-4" /> {t("eu.importCollectr")}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
            event.target.value = "";
          }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("eu.wantsNote")}</p>

      {busy && <p className="mt-3 text-sm">{t("common.loading")}</p>}

      {preview && (
        <div className="mt-4 space-y-2 border-t pt-3 text-sm">
          <p>
            {t("eu.importPreview", {
              resolved: resolvedCount,
              unresolved: unresolved.length,
              skipped: preview.skippedCount,
            })}
          </p>
          {!preview.isCollectr && (
            <p className="text-amber-700">{t("eu.importNotCollectr")}</p>
          )}
          {unresolved.length > 0 && (
            <ul className="max-h-40 list-disc overflow-auto pl-5 text-muted-foreground">
              {unresolved.slice(0, 30).map(({ row }, index) => (
                <li key={index}>
                  {row.name} · {row.setName} · {row.number}
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={confirmImport} disabled={busy || resolvedCount === 0}>
              {t("eu.importConfirm", { count: resolvedCount })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
