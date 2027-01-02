// Catálogo TCGdex -> forma pokemontcg.io que ya consume el frontend.
//
// Decisión (medición 2027-01-02, docs/migracion-tcgdex.md): el universo
// es el pool inglés de TCGdex y el español es una capa de localización
// con fallback campo a campo. En Base Set faltan registros ES
// (Entrenadores/Energías) y texto de ataques; en sets modernos el ES
// está completo. Nunca se inventa un campo: si falta en ES, va el EN.
//
// IDs: se conserva el card_id estilo pokemontcg.io cuando la derivación
// de cardmarketMapping es segura (colección, deseos, alertas y mapeo
// Cardmarket ya guardan esos ids). El tcgdex_id va siempre aparte y la
// búsqueda/detalle acepta ambos.

import { deriveCardId } from "./cardmarketMapping.ts";

// deno-lint-ignore no-explicit-any
export type Json = any;

export interface CatalogSetRow {
  tcgdex_set_id: string;
  set_id: string | null;
  name_en: string;
  name_es: string | null;
  series_en: string | null;
  series_es: string | null;
  printed_total: number | null;
  total: number | null;
  release_date: string | null;
  ptcgo_code: string | null;
  logo_url: string | null;
  symbol_url: string | null;
  legal_standard: boolean | null;
  legal_expanded: boolean | null;
  card_count: number;
  is_pocket: boolean;
  synced_at: string;
}

export interface CatalogCardRow {
  tcgdex_id: string;
  card_id: string;
  legacy_card_id: string | null;
  tcgdex_set_id: string;
  set_id: string | null;
  local_id: string;
  number: string;
  number_sort: number | null;
  name_en: string;
  name_es: string | null;
  image_en: string | null;
  image_es: string | null;
  supertype: string | null;
  subtypes: string[];
  types: string[];
  rarity: string | null;
  rarity_es: string | null;
  artist: string | null;
  hp: string | null;
  search_text: string;
  /** Solo nombres EN/ES + alias, segmentos separados por " | ". */
  name_search_text: string;
  is_pocket: boolean;
  aliases: string[];
  payload: Json;
  source_updated_at: string | null;
  synced_at: string;
}

/** Minúsculas, sin acentos ni signos: clave única de búsqueda. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Serie TCG Pocket: cartas digitales sin equivalente físico ni precio
 * Cardmarket. Criterio (2027-01-02): quedan en el catálogo y en el
 * detalle, pero fuera de la búsqueda general; solo salen si se filtra
 * explícitamente por una expansión Pocket o se busca por id.
 */
export function isPocketSeries(seriesName: string | null | undefined): boolean {
  return normalizeSearchText(seriesName ?? "") === "pokemon tcg pocket";
}

/**
 * Texto buscable por nombre: segmentos únicos nombre EN, nombre ES y
 * alias, normalizados y separados por " | ". Sin nombre de set ni ids:
 * eso metía, p. ej., todo Detective Pikachu al buscar «Pikachu»
 * (351 resultados frente a 246 por nombre, medido 2027-01-02).
 */
export function buildNameSearchText(
  nameEn: string,
  nameEs: string | null,
  aliases: string[],
): string {
  const segments = new Set<string>();
  for (const value of [nameEn, nameEs ?? "", ...aliases]) {
    const normalized = normalizeSearchText(value);
    if (normalized) segments.add(normalized);
  }
  return [...segments].join(" | ");
}

/**
 * Rango de coincidencia por nombre, espejo de la RPC
 * search_catalog_cards: 0 nombre/alias exacto, 1 empieza por la
 * búsqueda, 2 cada palabra de la búsqueda es prefijo de una palabra
 * del nombre. null = no coincide. Prefijo de palabra, no substring:
 * «abra» no encuentra Kadabra; «pika» sí encuentra Pikachu.
 */
export function nameMatchRank(nameSearchText: string, rawQuery: string): number | null {
  const query = normalizeSearchText(rawQuery);
  if (!query) return 2;
  const segments = nameSearchText.split(" | ").filter(Boolean);
  if (segments.some((segment) => segment === query)) return 0;
  if (segments.some((segment) => segment.startsWith(query))) return 1;
  const nameWords = segments.flatMap((segment) => segment.split(" "));
  const queryWords = query.split(" ");
  return queryWords.every((word) => nameWords.some((nameWord) => nameWord.startsWith(word)))
    ? 2
    : null;
}

// Alias de videojuego/comunidad que ninguna fuente indexa (medido
// 2027-01-02: «Bola Veloz» = 0 resultados en TCGdex y CardDex).
// Clave: nombre EN normalizado; valores: alias buscables.
const NAME_ALIASES: Record<string, string[]> = {
  "quick ball": ["bola veloz"],
  "nest ball": ["bola nido", "nido ball"],
  "ultra ball": ["ultra bola", "bola ultra"],
  "great ball": ["super bola", "bola super"],
  "poke ball": ["poke bola", "pokeball"],
  "master ball": ["master bola"],
  "rare candy": ["caramelo raro"],
  "professor s research": ["investigacion de profesores"],
  "boss s orders": ["ordenes del jefe", "orden del jefe"],
  "switch": ["cambio"],
  "potion": ["pocion"],
  "energy retrieval": ["recuperacion de energia"],
  "pokemon catcher": ["capturador pokemon"],
  "escape rope": ["cuerda huida"],
  "full heal": ["cura total"],
  "revive": ["revivir"],
  "super rod": ["super cana"],
  "town map": ["mapa de la ciudad"],
  "vs seeker": ["buscapeleas"],
  "computer search": ["busqueda informatica"],
  "item finder": ["buscador de objetos"],
  "energy removal": ["quita energia", "quitaenergia"],
  "super energy removal": ["super quita energia"],
  "gust of wind": ["rafaga de viento"],
  "pokemon trader": ["intercambiador pokemon"],
  "pokemon breeder": ["criador pokemon"],
  "double colorless energy": ["energia incolora doble", "doble incolora"],
};

export function aliasesFor(nameEn: string, nameEs: string | null): string[] {
  const found = new Set<string>();
  for (const key of [normalizeSearchText(nameEn), nameEs ? normalizeSearchText(nameEs) : ""]) {
    for (const alias of NAME_ALIASES[key] ?? []) found.add(alias);
  }
  return [...found];
}

// Rarezas TCGdex -> nombre que ya usan filtros/i18n del front
// (pokemontcg.io). Lo no mapeado pasa tal cual, nunca se pierde.
const RARITY_TO_LEGACY: Record<string, string> = {
  "holo rare": "Rare Holo",
  "holo rare v": "Rare Holo V",
  "holo rare vmax": "Rare Holo VMAX",
  "holo rare vstar": "Rare Holo VSTAR",
  "double rare": "Double Rare",
  "illustration rare": "Illustration Rare",
  "special illustration rare": "Special Illustration Rare",
  "ultra rare": "Rare Ultra",
  "hyper rare": "Hyper Rare",
  "secret rare": "Rare Secret",
  "shiny rare": "Shiny Rare",
  "shiny ultra rare": "Shiny Ultra Rare",
  "amazing rare": "Amazing Rare",
  "radiant rare": "Radiant Rare",
  "ace spec rare": "ACE SPEC Rare",
  "mega hyper rare": "Mega Hyper Rare",
  "mega attack rare": "Mega Attack Rare",
  "black white rare": "Black White Rare",
  "full art trainer": "Full Art Trainer",
  "classic collection": "Classic Collection",
  "none": "None",
};

export function legacyRarity(rarity: string | null | undefined): string | null {
  if (!rarity) return null;
  return RARITY_TO_LEGACY[rarity.toLowerCase()] ?? rarity;
}

const SUPERTYPE_TO_LEGACY: Record<string, string> = {
  pokemon: "Pokémon",
  trainer: "Trainer",
  energy: "Energy",
};

function subtypesFor(en: Json): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v && !out.includes(v)) out.push(v);
  };
  // stage TCGdex: Basic/Stage1/Stage2/V/VMAX/VSTAR/GX/EX/MEGA...
  const stage = typeof en?.stage === "string" ? en.stage : "";
  if (/^stage[12]$/i.test(stage)) push(`Stage ${stage.slice(-1)}`);
  else if (stage) push(stage.toUpperCase() === stage ? stage : stage);
  push(en?.trainerType);
  if (en?.energyType === "Special") push("Special");
  else if (en?.energyType) push("Basic");
  if (en?.suffix) push(String(en.suffix).toUpperCase() === "EX" ? "EX" : en.suffix);
  return out;
}

function imageUrls(base: string | null | undefined): { small: string; large: string } {
  if (!base) {
    return { small: "/images/card-placeholder.svg", large: "/images/card-placeholder.svg" };
  }
  // Assets TCGdex: <base>/low.webp y <base>/high.webp.
  return { small: `${base}/low.webp`, large: `${base}/high.webp` };
}

function mergeAttacks(en: Json, es: Json): Json[] | undefined {
  const enAttacks = Array.isArray(en?.attacks) ? en.attacks : [];
  const esAttacks = Array.isArray(es?.attacks) ? es.attacks : [];
  if (enAttacks.length === 0 && esAttacks.length === 0) return undefined;
  const count = Math.max(enAttacks.length, esAttacks.length);
  const attacks = [];
  for (let i = 0; i < count; i++) {
    const a = enAttacks[i] ?? {};
    const b = esAttacks[i] ?? {};
    attacks.push({
      // Nombre/efecto ES si existen; en Base Set TCGdex ES no los trae
      // y se cae al EN en vez de enseñar un ataque sin nombre.
      name: b.name ?? a.name ?? "",
      cost: a.cost ?? b.cost ?? [],
      convertedEnergyCost: (a.cost ?? b.cost ?? []).length,
      damage: a.damage != null ? String(a.damage) : b.damage != null ? String(b.damage) : "",
      text: b.effect ?? a.effect ?? "",
    });
  }
  return attacks;
}

function mergeAbilities(en: Json, es: Json): Json[] | undefined {
  const enAbilities = Array.isArray(en?.abilities) ? en.abilities : [];
  const esAbilities = Array.isArray(es?.abilities) ? es.abilities : [];
  if (enAbilities.length === 0 && esAbilities.length === 0) return undefined;
  const count = Math.max(enAbilities.length, esAbilities.length);
  const abilities = [];
  for (let i = 0; i < count; i++) {
    const a = enAbilities[i] ?? {};
    const b = esAbilities[i] ?? {};
    abilities.push({
      name: b.name ?? a.name ?? "",
      text: b.effect ?? a.effect ?? "",
      type: a.type ?? b.type ?? "Ability",
    });
  }
  return abilities;
}

function pricingToLegacy(en: Json): { cardmarket?: Json; tcgplayer?: Json } {
  const out: { cardmarket?: Json; tcgplayer?: Json } = {};
  const cm = en?.pricing?.cardmarket;
  if (cm) {
    out.cardmarket = {
      url: "",
      updatedAt: cm.updated ?? "",
      prices: {
        averageSellPrice: cm.avg ?? undefined,
        lowPrice: cm.low ?? undefined,
        trendPrice: cm.trend ?? undefined,
        avg1: cm.avg1 ?? undefined,
        avg7: cm.avg7 ?? undefined,
        avg30: cm.avg30 ?? undefined,
        reverseHoloSell: cm["avg-holo"] ?? undefined,
        reverseHoloLow: cm["low-holo"] ?? undefined,
        reverseHoloTrend: cm["trend-holo"] ?? undefined,
        reverseHoloAvg1: cm["avg1-holo"] ?? undefined,
        reverseHoloAvg7: cm["avg7-holo"] ?? undefined,
        reverseHoloAvg30: cm["avg30-holo"] ?? undefined,
      },
    };
  }
  const tp = en?.pricing?.tcgplayer;
  if (tp) {
    const prices: Json = {};
    for (const key of ["normal", "holofoil", "reverse-holofoil", "1st-edition-holofoil", "1st-edition-normal", "unlimited-holofoil"]) {
      const p = tp[key];
      if (!p) continue;
      const legacyKey = key === "reverse-holofoil" ? "reverseHolofoil"
        : key === "1st-edition-holofoil" ? "1stEditionHolofoil"
        : key === "1st-edition-normal" ? "1stEditionNormal"
        : key === "unlimited-holofoil" ? "unlimitedHolofoil"
        : key;
      prices[legacyKey] = {
        low: p.lowPrice ?? undefined,
        mid: p.midPrice ?? undefined,
        high: p.highPrice ?? undefined,
        market: p.marketPrice ?? undefined,
        directLow: p.directLowPrice ?? undefined,
      };
    }
    if (Object.keys(prices).length > 0) {
      out.tcgplayer = { url: "", updatedAt: tp.updated ?? "", prices };
    }
  }
  return out;
}

export interface MergedCatalogCard {
  row: CatalogCardRow;
  /** true si la carta no tiene registro ES en TCGdex. */
  missingEs: boolean;
}

/**
 * Fusiona detalle EN + ES (ES puede ser null) de una carta TCGdex y
 * devuelve la fila de catálogo con payload en la forma que el frontend
 * ya consume. `setEn`/`setEs` son los metadatos de la expansión.
 */
export function mergeCatalogCard(
  en: Json,
  es: Json | null,
  setEn: Json,
  setEs: Json | null,
  syncedAt: string,
): MergedCatalogCard {
  const tcgdexSetId = String(setEn?.id ?? en?.set?.id ?? "");
  const localId = String(en?.localId ?? "");
  const { cardId: legacyCardId, setId } = deriveCardId(tcgdexSetId, localId);
  const cardId = legacyCardId ?? String(en.id);
  const nameEn = String(en?.name ?? "");
  const nameEs = typeof es?.name === "string" && es.name ? es.name : null;
  const imageEn = typeof en?.image === "string" ? en.image : null;
  const imageEs = typeof es?.image === "string" ? es.image : null;
  const supertype = SUPERTYPE_TO_LEGACY[normalizeSearchText(String(en?.category ?? ""))] ??
    (en?.category ? String(en.category) : null);
  const subtypes = subtypesFor(en);
  const types = Array.isArray(en?.types) ? en.types.map(String) : [];
  const rarity = legacyRarity(en?.rarity);
  const aliases = aliasesFor(nameEn, nameEs);
  const number = legacyCardId ? cardId.slice(cardId.lastIndexOf("-") + 1) : localId;

  const setNameEn = String(setEn?.name ?? en?.set?.name ?? "");
  const setNameEs = typeof setEs?.name === "string" ? setEs.name : null;
  const printedTotal = setEn?.cardCount?.official ?? en?.set?.cardCount?.official ?? 0;
  const total = setEn?.cardCount?.total ?? en?.set?.cardCount?.total ?? printedTotal;

  const payload: Json = {
    id: cardId,
    tcgdexId: String(en.id),
    name: nameEs ?? nameEn,
    nameEn,
    nameEs,
    supertype: supertype ?? "Unknown",
    subtypes,
    hp: en?.hp != null ? String(en.hp) : undefined,
    types: types.length ? types : undefined,
    evolvesFrom: en?.evolveFrom ?? undefined,
    rules: es?.effect ? [es.effect] : en?.effect ? [en.effect] : undefined,
    abilities: mergeAbilities(en, es),
    attacks: mergeAttacks(en, es),
    weaknesses: en?.weaknesses ?? undefined,
    resistances: en?.resistances ?? undefined,
    retreatCost: typeof en?.retreat === "number"
      ? Array.from({ length: en.retreat }, () => "Colorless")
      : undefined,
    convertedRetreatCost: typeof en?.retreat === "number" ? en.retreat : undefined,
    set: {
      id: setId ?? tcgdexSetId,
      tcgdexId: tcgdexSetId,
      name: setNameEs ?? setNameEn,
      nameEn: setNameEn,
      nameEs: setNameEs,
      series: setEn?.serie?.name ?? "",
      printedTotal,
      total,
      legalities: {
        standard: setEn?.legal?.standard ? "Legal" : undefined,
        expanded: setEn?.legal?.expanded ? "Legal" : undefined,
      },
      ptcgoCode: setEn?.abbreviation?.official ?? undefined,
      releaseDate: setEn?.releaseDate ?? "",
      updatedAt: en?.updated ?? "",
      images: {
        symbol: setEn?.symbol ?? "",
        logo: setEs?.logo ?? setEn?.logo ?? "",
      },
    },
    number,
    artist: en?.illustrator ?? undefined,
    rarity: rarity ?? undefined,
    rarityEs: typeof es?.rarity === "string" ? es.rarity : undefined,
    flavorText: es?.description ?? en?.description ?? undefined,
    nationalPokedexNumbers: Array.isArray(en?.dexId) ? en.dexId : undefined,
    legalities: {
      standard: en?.legal?.standard ? "Legal" : undefined,
      expanded: en?.legal?.expanded ? "Legal" : undefined,
    },
    regulationMark: en?.regulationMark ?? undefined,
    images: imageUrls(imageEs ?? imageEn),
    imageEn: imageEn ? imageUrls(imageEn) : undefined,
    imageEs: imageEs ? imageUrls(imageEs) : undefined,
    ...pricingToLegacy(en),
  };

  const searchText = normalizeSearchText([
    nameEn,
    nameEs ?? "",
    ...aliases,
    cardId,
    String(en.id),
    setNameEn,
    setNameEs ?? "",
    number,
    localId,
  ].join(" "));

  return {
    missingEs: es === null,
    row: {
      tcgdex_id: String(en.id),
      card_id: cardId,
      legacy_card_id: legacyCardId,
      tcgdex_set_id: tcgdexSetId,
      set_id: setId,
      local_id: localId,
      number,
      number_sort: /^\d+$/.test(number) ? parseInt(number, 10) : null,
      name_en: nameEn,
      name_es: nameEs,
      image_en: imageEn,
      image_es: imageEs,
      supertype,
      subtypes,
      types,
      rarity,
      rarity_es: typeof es?.rarity === "string" ? es.rarity : null,
      artist: en?.illustrator ?? null,
      hp: en?.hp != null ? String(en.hp) : null,
      search_text: searchText,
      name_search_text: buildNameSearchText(nameEn, nameEs, aliases),
      is_pocket: isPocketSeries(setEn?.serie?.name),
      aliases,
      payload,
      source_updated_at: typeof en?.updated === "string" ? en.updated : null,
      synced_at: syncedAt,
    },
  };
}

export function catalogSetRow(
  setEn: Json,
  setEs: Json | null,
  cardCount: number,
  syncedAt: string,
): CatalogSetRow {
  const tcgdexSetId = String(setEn?.id ?? "");
  const { setId } = deriveCardId(tcgdexSetId, "1");
  return {
    tcgdex_set_id: tcgdexSetId,
    set_id: setId,
    name_en: String(setEn?.name ?? ""),
    name_es: typeof setEs?.name === "string" ? setEs.name : null,
    series_en: setEn?.serie?.name ?? null,
    series_es: setEs?.serie?.name ?? null,
    printed_total: setEn?.cardCount?.official ?? null,
    total: setEn?.cardCount?.total ?? null,
    release_date: setEn?.releaseDate ?? null,
    ptcgo_code: setEn?.abbreviation?.official ?? null,
    logo_url: setEs?.logo ?? setEn?.logo ?? null,
    symbol_url: setEn?.symbol ?? null,
    legal_standard: typeof setEn?.legal?.standard === "boolean" ? setEn.legal.standard : null,
    legal_expanded: typeof setEn?.legal?.expanded === "boolean" ? setEn.legal.expanded : null,
    card_count: cardCount,
    is_pocket: isPocketSeries(setEn?.serie?.name),
    synced_at: syncedAt,
  };
}

/** Fila catalog_sets -> forma de set que consume el frontend. */
export function setRowToLegacy(row: Json, language: string): Json {
  const es = language.toLowerCase().startsWith("es");
  return {
    id: row.set_id ?? row.tcgdex_set_id,
    tcgdexId: row.tcgdex_set_id,
    name: es && row.name_es ? row.name_es : row.name_en,
    nameEn: row.name_en,
    nameEs: row.name_es,
    series: es && row.series_es ? row.series_es : row.series_en ?? "",
    printedTotal: row.printed_total ?? 0,
    total: row.total ?? row.printed_total ?? 0,
    legalities: {
      standard: row.legal_standard ? "Legal" : undefined,
      expanded: row.legal_expanded ? "Legal" : undefined,
    },
    ptcgoCode: row.ptcgo_code ?? undefined,
    releaseDate: row.release_date ?? "",
    updatedAt: row.synced_at ?? "",
    images: { symbol: row.symbol_url ?? "", logo: row.logo_url ?? "" },
    symbol: row.symbol_url ?? null,
    logo: row.logo_url ?? null,
  };
}

export interface CatalogQuery {
  name?: string;
  types: string[];
  setId?: string;
  rarity?: string;
  supertype?: string;
  subtype?: string;
  id?: string;
}

/**
 * Parsea el subconjunto Lucene que construye el frontend
 * (name:"Pikachu*", types:psychic, set.id:base1, rarity:"Rare Holo",
 * supertype:"Trainer", subtype:"Stage 1", id:base1-43, AND/OR).
 * Lo no reconocido se ignora como término de nombre, nunca rompe.
 */
export function parseCatalogQuery(q: string): CatalogQuery {
  const out: CatalogQuery = { types: [] };
  const pattern = /(\w+(?:\.\w+)?):(?:"([^"]*)"|(\S+))/g;
  let matched = false;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(q)) !== null) {
    matched = true;
    const field = m[1].toLowerCase();
    const value = (m[2] ?? m[3] ?? "").replace(/\*+$/, "").trim();
    if (!value) continue;
    if (field === "name") out.name = value;
    else if (field === "types" || field === "type") out.types.push(value);
    else if (field === "set.id" || field === "set") out.setId = value;
    else if (field === "rarity") out.rarity = value;
    else if (field === "supertype") out.supertype = value;
    else if (field === "subtypes" || field === "subtype") out.subtype = value;
    else if (field === "id") out.id = value;
  }
  if (!matched && q.trim()) out.name = q.trim();
  return out;
}
