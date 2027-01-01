// Importación CSV de Collectr (fase A).
//
// Formato documentado del export PRO de Collectr (columnas reales
// contrastadas 2027-01-01 con importadores que lo leen): Portfolio
// Name, Category, Set, Product Name, Card Number, Variance, Rarity,
// Card Condition, Grade, Average Cost Paid, Quantity,
// Market Price (As of ...), Price Override, Watchlist, Date Added.
// No trae ids de carta: la resolución set+nombre+número contra el
// catálogo la hace el panel con vista previa antes de insertar, y lo
// no resuelto se lista, no se adivina.

export interface CollectrRow {
  portfolio: string;
  category: string;
  setName: string;
  name: string;
  number: string;
  variance: string;
  condition: string;
  grade: string;
  quantity: number;
  watchlist: boolean;
  language: string;
  isFoil: boolean;
  isFirstEdition: boolean;
}

export interface CollectrParseResult {
  rows: CollectrRow[];
  skipped: Array<{ line: number; reason: string; name: string }>;
  headers: string[];
  isCollectr: boolean;
}

/** Parser CSV mínimo con comillas, comas dentro y saltos CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const clean = text.replace(/^﻿/, "");
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const CONDITION_MAP: Record<string, string> = {
  "mint": "Mint",
  "near mint": "Near Mint",
  "lightly played": "Lightly Played",
  "moderately played": "Moderately Played",
  "heavily played": "Heavily Played",
  "damaged": "Damaged",
  "excellent": "Excellent",
  "good": "Good",
  "poor": "Poor",
};

function languageFromCategory(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes("japan")) return "ja";
  if (lower.includes("korean") || lower.includes("korea")) return "ko";
  if (lower.includes("chinese") || lower.includes("china")) return "zh";
  if (lower.includes("spanish") || lower.includes("español")) return "es";
  return "en";
}

export function parseCollectrCsv(text: string): CollectrParseResult {
  const table = parseCsv(text);
  if (table.length < 2) {
    return { rows: [], skipped: [], headers: table[0] ?? [], isCollectr: false };
  }
  const headers = table[0].map((h) => h.trim());
  const indexOf = (name: string) =>
    headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const isCollectr =
    indexOf("Portfolio Name") >= 0 &&
    indexOf("Category") >= 0 &&
    indexOf("Variance") >= 0;

  const col = {
    portfolio: indexOf("Portfolio Name"),
    category: indexOf("Category"),
    set: indexOf("Set"),
    name: Math.max(indexOf("Product Name"), indexOf("Card Name")),
    number: indexOf("Card Number"),
    variance: indexOf("Variance"),
    condition: indexOf("Card Condition"),
    grade: indexOf("Grade"),
    quantity: indexOf("Quantity"),
    watchlist: indexOf("Watchlist"),
  };
  const get = (row: string[], index: number) =>
    index >= 0 ? (row[index] ?? "").trim() : "";

  const rows: CollectrRow[] = [];
  const skipped: CollectrParseResult["skipped"] = [];

  table.slice(1).forEach((raw, i) => {
    const line = i + 2;
    const name = get(raw, col.name);
    const category = get(raw, col.category);
    const grade = get(raw, col.grade);
    const quantity = parseInt(get(raw, col.quantity), 10);

    if (!name) {
      skipped.push({ line, reason: "no-name", name });
      return;
    }
    if (category && !category.toLowerCase().startsWith("pokemon") &&
        !category.toLowerCase().startsWith("pokémon")) {
      skipped.push({ line, reason: "not-pokemon", name });
      return;
    }
    if (grade && grade.toLowerCase() !== "ungraded") {
      skipped.push({ line, reason: "graded", name });
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      skipped.push({ line, reason: "bad-quantity", name });
      return;
    }

    const variance = get(raw, col.variance);
    const varianceLower = variance.toLowerCase();
    const conditionRaw = get(raw, col.condition).toLowerCase();
    rows.push({
      portfolio: get(raw, col.portfolio),
      category,
      setName: get(raw, col.set),
      name,
      // "4/102" -> "4"; "TG01" se queda igual.
      number: get(raw, col.number).split("/")[0].trim(),
      variance,
      condition: CONDITION_MAP[conditionRaw] ?? "Near Mint",
      grade,
      quantity,
      watchlist: ["true", "yes", "1"].includes(
        get(raw, col.watchlist).toLowerCase(),
      ),
      language: languageFromCategory(category),
      isFoil: varianceLower.includes("holo") || varianceLower.includes("foil"),
      isFirstEdition: varianceLower.includes("1st edition") ||
        varianceLower.includes("first edition"),
    });
  });

  return { rows, skipped, headers, isCollectr };
}

/**
 * Query Lucene para resolver una fila contra pokemontcg.io. El nombre
 * de set de Collectr es el de TCGplayer («Base Set») y no siempre
 * coincide con el de pokemontcg.io («Base»): se busca por nombre +
 * número y el panel filtra por set/número en la vista previa.
 */
export function collectrSearchQuery(row: CollectrRow): string {
  const parts = [`name:"${row.name.replace(/"/g, "")}"`];
  if (row.number) parts.push(`number:${row.number}`);
  return parts.join(" ");
}

/** ¿La carta encontrada encaja con la fila? Número exacto y, si el
 * set no coincide, al menos nombre exacto (se marca para revisión). */
export function collectrMatchScore(
  row: CollectrRow,
  card: { name: string; number: string; set?: { name?: string } },
): number {
  let score = 0;
  if (card.name.toLowerCase() === row.name.toLowerCase()) score += 2;
  if (row.number && card.number.toLowerCase() === row.number.toLowerCase()) score += 2;
  const cardSet = (card.set?.name ?? "").toLowerCase();
  const rowSet = row.setName.toLowerCase().replace(/\s+set$/, "");
  if (cardSet && rowSet && (cardSet === rowSet || cardSet.includes(rowSet) || rowSet.includes(cardSet))) {
    score += 3;
  }
  return score;
}
