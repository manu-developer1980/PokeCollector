// Tests de la lógica pura de la fase A europea (sin red ni Supabase).
// Ejecutar:
//   npx esbuild scripts/test-eu-entry.ts --bundle --platform=node \
//     --format=esm --alias:@=./src --outfile=/tmp/test-eu.mjs
//   node /tmp/test-eu.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  deriveCardId,
  mapRowsForCard,
  pokemontcgSetId,
} from "../supabase/functions/_shared/cardmarketMapping";
import { parseCollectrCsv, collectrMatchScore } from "@/lib/collectrImport";
import { wantsToCardmarketCsv, collectionToCsv } from "@/lib/euExport";
import { computeMissingCost, computeSetProgress } from "@/lib/setCompletion";
import type { CardmarketPriceMap } from "@/lib/cardmarketPrices";

// --- Derivación de ids pokemontcg.io desde TCGdex ---
assert.equal(pokemontcgSetId("base1"), "base1");
assert.equal(pokemontcgSetId("sv01"), "sv1");
assert.equal(pokemontcgSetId("sv03.5"), "sv3pt5");
assert.equal(pokemontcgSetId("sm3.5"), "sm35");
assert.equal(pokemontcgSetId("swsh4.5"), "swsh45");
assert.equal(pokemontcgSetId("swsh12.5gg"), "swsh12pt5gg");
assert.equal(pokemontcgSetId("lc"), "base6");
assert.equal(pokemontcgSetId("A1"), null); // TCG Pocket: sin equivalente
assert.deepEqual(deriveCardId("sv03.5", "001"), {
  cardId: "sv3pt5-1",
  setId: "sv3pt5",
  transformed: true,
});
assert.equal(deriveCardId("swsh9tg", "TG01").cardId, "swsh9tg-TG01");

// --- Mapeo con la forma real de TCGdex (Charizard base1-4) ---
const charizard = {
  id: "base1-4",
  localId: "4",
  name: "Charizard",
  pricing: { cardmarket: { idProduct: 273699 } },
  variants_detailed: [
    { type: "holo", subtype: "unlimited", thirdParty: { cardmarket: 273699 } },
    { type: "holo", subtype: "shadowless", thirdParty: { cardmarket: 660224 } },
  ],
};
const rows = mapRowsForCard(charizard, "base1");
assert.equal(rows.length, 2);
assert.equal(rows[0].is_primary, true);
assert.equal(rows[0].product_id, 273699);
assert.equal(rows[0].card_id, "base1-4");
assert.equal(rows[0].confidence, 0.95);
assert.equal(rows[1].is_primary, false);
assert.equal(rows[1].confidence, 0.8);

// Sin principal: cola de revisión, no se inventa.
const ambiguous = mapRowsForCard(
  {
    id: "base1-1",
    localId: "1",
    pricing: { cardmarket: { idProduct: null } },
    variants_detailed: [
      { type: "holo", subtype: "unlimited", thirdParty: { cardmarket: 111 } },
    ],
  },
  "base1",
);
assert.equal(ambiguous[0].review_status, "needs_review");
assert.equal(ambiguous[0].is_primary, false);

// Sin idProduct en ninguna parte: sin filas (se cuenta sin mapear).
assert.equal(mapRowsForCard({ id: "base1-2", localId: "2" }, "base1").length, 0);

// --- Parser Collectr con la muestra del repo ---
const sample = readFileSync(
  new URL("./fixtures/collectr-sample.csv", import.meta.url),
  "utf8",
);
const parsed = parseCollectrCsv(sample);
assert.equal(parsed.isCollectr, true);
assert.equal(parsed.rows.length, 4);
assert.equal(parsed.skipped.length, 2); // gradeada + Magic
assert.equal(parsed.rows[0].number, "4");
assert.equal(parsed.rows[0].isFoil, true);
assert.equal(parsed.rows[2].watchlist, true);
assert.equal(parsed.rows[2].isFirstEdition, true);
assert.equal(parsed.rows[3].language, "ja");
assert.ok(
  collectrMatchScore(parsed.rows[0], {
    name: "Charizard",
    number: "4",
    set: { name: "Base" },
  }) >= 4,
);

// --- Exportación wants: solo mapeadas, esquema API semicolon ---
const prices: CardmarketPriceMap = {
  "base1-4": {
    productId: 273699, variant: "holo/unlimited", confidence: 0.95,
    avg: 328.39, low: 80, trend: 408.75, avg1: null, avg7: null,
    avg30: 348.12, lowHolo: null, trendHolo: 123.63,
    snapshotDate: "2027-01-01", currency: "EUR", source: "cardmarket-guide",
  },
};
const wants = wantsToCardmarketCsv(
  [
    { cardId: "base1-4", name: "Charizard", setName: "Base", number: "4", quantity: 1, language: "es" },
    { cardId: "base1-999", name: "Missingno", setName: "Base", number: "999", quantity: 1, language: "es" },
  ],
  prices,
);
assert.equal(wants.included, 1);
assert.equal(wants.skippedNoMapping, 1);
assert.ok(wants.csv.includes("idProduct;amount;idLanguage;minCondition;wishPrice"));
assert.ok(wants.csv.includes("273699;1;4;2;408.75"));

const collectionCsv = collectionToCsv(
  [{ cardId: "base1-4", name: "Charizard", setName: "Base", number: "4", quantity: 1, language: "es", collectionName: "Main" }],
  prices,
);
assert.ok(collectionCsv.includes("273699"));
assert.ok(collectionCsv.includes("2027-01-01"));

// --- Coste de completar: huecos sin precio no suman ---
const cost = computeMissingCost(["base1-4", "base1-999"], prices);
assert.equal(cost.missingCount, 2);
assert.equal(cost.pricedCount, 1);
assert.equal(cost.totalTrend, 408.75);
assert.equal(cost.totalLow, 80);
assert.equal(cost.snapshotDate, "2027-01-01");

// --- Progreso por set con idioma ---
const progress = computeSetProgress([
  {
    id: "c1", name: "Main", user_id: "u", is_default: true,
    created_at: "", updated_at: "",
    cards: [
      {
        id: "1", collection_id: "c1", card_id: "base1-4", quantity: 1,
        condition: "Near Mint", is_foil: true, is_first_edition: false,
        language: "es", notes: "",
        set: { id: "base1", name: "Base", printedTotal: 102 },
      },
    ],
  },
]);
assert.equal(progress[0].ownedCount, 1);
assert.deepEqual(progress[0].ownedIds, ["base1-4"]);
assert.equal(progress[0].ownedByLanguage.es, 1);

console.log("test-eu: OK (mapeo, Collectr, wants, coste de set, idioma)");
