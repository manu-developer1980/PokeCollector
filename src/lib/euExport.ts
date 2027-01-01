import type { CardmarketPriceMap } from "@/lib/cardmarketPrices";
import { referencePrice } from "@/lib/priceFormat";

// Exportación CSV (colección/deseos) y wants list Cardmarket (fase A).
//
// Wants: Cardmarket no ofrece hoy una importación CSV nativa de wants
// verificada (su API está cerrada a solicitudes nuevas). El fichero
// sigue el esquema de su API (semicolons, idProduct;amount;idLanguage;
// minCondition;wishPrice;isFoil;isReverseHolo;isFirstEd;comments),
// que es el formato que leen las herramientas del ecosistema, y se
// acompaña del CSV legible con nombre/set/número. No se promete una
// importación directa que no existe. idLanguage: 1=en, 2=fr, 3=de,
// 4=es, 5=it, 7=ja, 8=pt, 10=ko (ids de la API de Cardmarket).
// minCondition: 1=MT, 2=NM, 3=EX, 4=GD, 5=LP, 6=PL, 7=PO.

export interface ExportCardRow {
  cardId: string;
  name: string;
  setName: string;
  number: string;
  quantity: number;
  condition?: string;
  language?: string;
  isFoil?: boolean;
  isFirstEdition?: boolean;
  notes?: string;
  collectionName?: string;
}

const CARDMARKET_LANGUAGE_ID: Record<string, number> = {
  en: 1, fr: 2, de: 3, es: 4, it: 5, ja: 7, pt: 8, ko: 10, zh: 6,
};

function csvCell(value: string | number | undefined | null): string {
  const text = value === undefined || value === null ? "" : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers: string[], rows: Array<Array<string | number | undefined | null>>, separator = ","): string {
  const lines = [headers.join(separator)];
  for (const row of rows) lines.push(row.map(csvCell).join(separator));
  // BOM para que Excel abra bien los acentos.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function collectionToCsv(
  rows: ExportCardRow[],
  prices: CardmarketPriceMap,
): string {
  return toCsv(
    [
      "card_id", "name", "set", "number", "collection", "quantity",
      "condition", "language", "foil", "first_edition", "notes",
      "cardmarket_product_id", "cardmarket_trend_eur",
      "cardmarket_low_eur", "price_date", "price_source",
    ],
    rows.map((row) => {
      const price = prices[row.cardId];
      return [
        row.cardId, row.name, row.setName, row.number, row.collectionName,
        row.quantity, row.condition, row.language ?? "en",
        row.isFoil ? "yes" : "no", row.isFirstEdition ? "yes" : "no",
        row.notes, price?.productId, price?.trend ?? undefined,
        price?.low ?? undefined, price?.snapshotDate,
        price ? "Cardmarket price guide" : undefined,
      ];
    }),
  );
}

export function wishlistToCsv(
  rows: ExportCardRow[],
  prices: CardmarketPriceMap,
): string {
  return toCsv(
    [
      "card_id", "name", "set", "number", "quantity", "language",
      "cardmarket_product_id", "cardmarket_trend_eur",
      "cardmarket_low_eur", "price_date", "price_source",
    ],
    rows.map((row) => {
      const price = prices[row.cardId];
      return [
        row.cardId, row.name, row.setName, row.number, row.quantity,
        row.language ?? "en", price?.productId, price?.trend ?? undefined,
        price?.low ?? undefined, price?.snapshotDate,
        price ? "Cardmarket price guide" : undefined,
      ];
    }),
  );
}

export interface WantsExportResult {
  csv: string;
  included: number;
  skippedNoMapping: number;
}

/**
 * Wants en esquema API de Cardmarket. Solo entran cartas con mapeo
 * (idProduct); las demás se cuentan para avisar, no se inventa un id.
 * wishPrice = trend actual como referencia editable, no una oferta.
 */
export function wantsToCardmarketCsv(
  rows: ExportCardRow[],
  prices: CardmarketPriceMap,
): WantsExportResult {
  const included: Array<Array<string | number>> = [];
  let skippedNoMapping = 0;
  for (const row of rows) {
    const price = prices[row.cardId];
    if (!price?.productId) {
      skippedNoMapping++;
      continue;
    }
    const wish = referencePrice(price);
    included.push([
      price.productId,
      row.quantity || 1,
      CARDMARKET_LANGUAGE_ID[row.language ?? "en"] ?? 1,
      2, // NM mínimo por defecto
      wish !== null ? wish.toFixed(2) : "",
      row.isFoil ? 1 : 0,
      0,
      row.isFirstEdition ? 1 : 0,
      `${row.name} ${row.setName} ${row.number}`.trim(),
    ]);
  }
  return {
    csv: toCsv(
      [
        "idProduct", "amount", "idLanguage", "minCondition", "wishPrice",
        "isFoil", "isReverseHolo", "isFirstEd", "comments",
      ],
      included,
      ";",
    ),
    included: included.length,
    skippedNoMapping,
  };
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
