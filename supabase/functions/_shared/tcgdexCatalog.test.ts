// Tests de la lógica pura de catálogo TCGdex.
// Ejecutar: deno test supabase/functions/_shared/tcgdexCatalog.test.ts
// (sin red: fixtures mínimos con la forma real de TCGdex).

import {
  aliasesFor,
  buildNameSearchText,
  isPocketSeries,
  nameMatchRank,
  legacyRarity,
  mergeCatalogCard,
  normalizeSearchText,
  parseCatalogQuery,
} from "./tcgdexCatalog.ts";

function assertEquals(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, obtenido ${a}`);
}

const setEn = {
  id: "base1", name: "Base Set", serie: { id: "base", name: "Base" },
  cardCount: { official: 102, total: 102 }, releaseDate: "1999-01-09",
  legal: { standard: false, expanded: false },
};
const setEs = { id: "base1", name: "Edición Básica", serie: { id: "base", name: "Base" } };
const abraEn = {
  id: "base1-43", localId: "43", name: "Abra", category: "Pokemon",
  image: "https://assets.tcgdex.net/en/base/base1/43", rarity: "Common",
  hp: 30, types: ["Psychic"], stage: "Basic", dexId: [63],
  attacks: [{ cost: ["Colorless"], name: "Psyshock", effect: "Flip a coin.", damage: 10 }],
  set: { id: "base1", name: "Base Set", cardCount: { official: 102, total: 102 } },
};
// Base Set ES real: sin imagen y ataque sin nombre/efecto.
const abraEs = {
  id: "base1-43", localId: "43", name: "Abra", category: "Pokémon",
  rarity: "Común", types: ["Psíquico"], stage: "Básico",
  attacks: [{ cost: ["Incolora"], damage: 10 }],
  set: { id: "base1", name: "Edición Básica" },
};

Deno.test("fusión ES parcial: fallback campo a campo", () => {
  const { row, missingEs } = mergeCatalogCard(abraEn, abraEs, setEn, setEs, "2027-01-02T00:00:00Z");
  assertEquals(missingEs, false, "missingEs");
  assertEquals(row.card_id, "base1-43", "card_id compatible");
  assertEquals(row.payload.name, "Abra", "nombre");
  assertEquals(row.payload.set.name, "Edición Básica", "set ES");
  assertEquals(row.payload.images.small, "https://assets.tcgdex.net/en/base/base1/43/low.webp", "imagen EN fallback");
  assertEquals(row.payload.attacks[0].name, "Psyshock", "ataque EN fallback");
  assertEquals(row.payload.types, ["Psychic"], "tipos canónicos EN");
  assertEquals(row.supertype, "Pokémon", "supertype");
});

Deno.test("sin registro ES: entra solo con EN", () => {
  const { row, missingEs } = mergeCatalogCard(abraEn, null, setEn, null, "2027-01-02T00:00:00Z");
  assertEquals(missingEs, true, "missingEs");
  assertEquals(row.name_es, null, "name_es");
  assertEquals(row.payload.name, "Abra", "nombre EN");
});

Deno.test("id derivado sv03.5 -> sv3pt5 conserva compatibilidad", () => {
  const en = {
    id: "sv03.5-001", localId: "001", name: "Bulbasaur", category: "Pokemon",
    image: "https://assets.tcgdex.net/en/sv/sv03.5/001", rarity: "Common",
    types: ["Grass"], stage: "Basic",
    set: { id: "sv03.5", name: "151", cardCount: { official: 165, total: 207 } },
  };
  const es = { ...en, name: "Bulbasaur", image: "https://assets.tcgdex.net/es/sv/sv03.5/001" };
  const set = { id: "sv03.5", name: "151", cardCount: { official: 165, total: 207 } };
  const { row } = mergeCatalogCard(en, es, set, set, "2027-01-02T00:00:00Z");
  assertEquals(row.card_id, "sv3pt5-1", "card_id legacy");
  assertEquals(row.tcgdex_id, "sv03.5-001", "tcgdex_id");
  assertEquals(row.payload.images.large, "https://assets.tcgdex.net/es/sv/sv03.5/001/high.webp", "imagen ES");
  assertEquals(row.number, "1", "number legacy");
});

Deno.test("alias y normalización de búsqueda", () => {
  assertEquals(normalizeSearchText("Poción ¡Investigación!"), "pocion investigacion", "sin acentos");
  assertEquals(aliasesFor("Quick Ball", null), ["bola veloz"], "alias Bola Veloz");
  assertEquals(aliasesFor("Potion", "Poción"), ["pocion"], "alias Poción");
});

Deno.test("rarezas TCGdex -> legacy", () => {
  assertEquals(legacyRarity("Holo Rare"), "Rare Holo", "holo");
  assertEquals(legacyRarity("Double rare"), "Double Rare", "double");
  assertEquals(legacyRarity("Common"), "Common", "common");
  assertEquals(legacyRarity(null), null, "null");
});

Deno.test("parseo de query Lucene del front", () => {
  assertEquals(
    parseCatalogQuery('name:"Pikachu*" types:psychic set.id:base1 rarity:"Rare Holo"'),
    { types: ["psychic"], name: "Pikachu", setId: "base1", rarity: "Rare Holo" },
    "query completa",
  );
  assertEquals(parseCatalogQuery("id:base1-43"), { types: [], id: "base1-43" }, "id");
  assertEquals(parseCatalogQuery("Bola Veloz"), { types: [], name: "Bola Veloz" }, "texto libre");
});

Deno.test("búsqueda por palabra: Abra no encuentra Kadabra", () => {
  assertEquals(nameMatchRank(buildNameSearchText("Abra", "Abra", []), "abra"), 0, "Abra exacto");
  assertEquals(nameMatchRank(buildNameSearchText("Kadabra", "Kadabra", []), "abra"), null, "Kadabra fuera");
  assertEquals(nameMatchRank(buildNameSearchText("Kadabra", null, []), "kada"), 1, "prefijo Kadabra");
});

Deno.test("ranking: exacto antes que empieza-por y prefijo", () => {
  const pikachu = buildNameSearchText("Pikachu", "Pikachu", []);
  const detective = buildNameSearchText("Detective Pikachu", "Detective Pikachu", []);
  const vmax = buildNameSearchText("Pikachu VMAX", "Pikachu VMAX", []);
  assertEquals(nameMatchRank(pikachu, "Pikachu"), 0, "Pikachu exacto");
  assertEquals(nameMatchRank(vmax, "Pikachu"), 1, "Pikachu VMAX empieza por");
  assertEquals(nameMatchRank(detective, "Pikachu"), 2, "Detective Pikachu palabra");
  assertEquals(nameMatchRank(pikachu, "pika"), 1, "prefijo pika");
});

Deno.test("alias ES intactos: Poción, Bola Veloz, Investigación", () => {
  const potion = buildNameSearchText("Potion", "Poción", aliasesFor("Potion", "Poción"));
  assertEquals(nameMatchRank(potion, "Poción"), 0, "Poción exacta");
  assertEquals(nameMatchRank(potion, "pocion"), 0, "Poción sin acento");
  const quickBall = buildNameSearchText("Quick Ball", "Bola Veloz", aliasesFor("Quick Ball", null));
  assertEquals(nameMatchRank(quickBall, "Bola Veloz"), 0, "Bola Veloz exacta");
  const research = buildNameSearchText(
    "Professor's Research",
    "Investigación de Profesores",
    aliasesFor("Professor's Research", null),
  );
  assertEquals(nameMatchRank(research, "Investigación de Profesores"), 0, "Investigación exacta");
  assertEquals(nameMatchRank(research, "investigacion"), 1, "Investigación prefijo frase");
});

Deno.test("Pocket se marca por serie, no por nombre de set", () => {
  assertEquals(isPocketSeries("Pokémon TCG Pocket"), true, "serie Pocket");
  assertEquals(isPocketSeries("Scarlet & Violet"), false, "serie física");
  assertEquals(isPocketSeries(null), false, "sin serie");
  const { row } = mergeCatalogCard(
    { ...abraEn, id: "A1-001", localId: "001", name: "Pikachu" },
    null,
    { id: "A1", name: "Genetic Apex", serie: { id: "tcgp", name: "Pokémon TCG Pocket" }, cardCount: { official: 226, total: 286 } },
    null,
    "2027-01-02T00:00:00Z",
  );
  assertEquals(row.is_pocket, true, "carta Pocket marcada");
  assertEquals(row.name_search_text, "pikachu", "name_search_text sin set");
});
