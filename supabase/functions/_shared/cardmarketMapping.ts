// Mapeo TCGdex -> Cardmarket (fase A europea, 2027-01-01).
//
// Puente verificado contra la API real de TCGdex (sin clave):
// cada carta trae `pricing.cardmarket.idProduct` (producto principal,
// el que TCGdex usa para su precio EUR) y, por variante,
// `variants_detailed[].thirdParty.cardmarket` (p. ej. shadowless /
// 1ª edición tienen su propio idProduct). Muestra 2027-01-01:
// base1 102/102 con producto principal (+108 filas de variante),
// sv03.5 207/207 (+21), swshp 307/307 (+87). No hay que casar precios
// a ojo: el id viene dado por la fuente.
//
// La app sigue usando ids de pokemontcg.io como card_id, así que aquí
// se deriva el card_id equivalente desde el id TCGdex (set + número).
// Cuando la derivación no es segura, card_id queda null y la fila va a
// la cola de revisión (review_status='needs_review'): el mapeo
// tcgdex_id <-> product_id se guarda igual para el futuro catálogo.

export interface TcgdexVariant {
  type?: string;
  subtype?: string;
  thirdParty?: { cardmarket?: number | null };
}

export interface TcgdexCard {
  id: string;
  localId?: string;
  name?: string;
  pricing?: { cardmarket?: { idProduct?: number | null } | null } | null;
  variants_detailed?: TcgdexVariant[];
}

export interface MapRow {
  product_id: number;
  card_id: string | null;
  tcgdex_id: string;
  set_id: string | null;
  tcgdex_set_id: string;
  variant: string;
  is_primary: boolean;
  confidence: number;
  source: string;
  review_status: "auto" | "needs_review";
  notes: string;
}

// Sets TCGdex cuyo id en pokemontcg.io no sale de la regla general.
// Verificado contra la lista de sets de pokemontcg.io (177 sets,
// vía la Edge Function pokemon de la app, 2027-01-01).
const SET_ID_SPECIAL: Record<string, string> = {
  lc: "base6", // Legendary Collection
  bog: "bp", // Best of Game
  hgssp: "hsp", // HGSS promos
  fut2020: "fut20",
  "cel25cc": "cel25c",
  "swsh10.5": "pgo", // Pokémon GO
  "sv10.5b": "rsv10pt5", // Black Bolt
  "sv10.5w": "zsv10pt5", // White Flare
};

// Sets TCGdex sin equivalente en pokemontcg.io (TCG Pocket, jumbo,
// McDonald's no listados, etc.): se mapean solo por tcgdex_id.
const SET_ID_NO_EQUIVALENT = new Set([
  "miscp", "wp", "jumbo", "sp", "exu", "ru1", "2011bw", "2012bw",
  "2014xy", "2015xy", "2016xy", "2017sm", "2018sm", "2019sm",
  "2021swsh", "2022swsh", "2023sv", "2024sv", "mfb", "mee", "mep",
  "rc", "xya", "P-A", "A1", "A1a", "A2", "A2a", "A2b", "A3", "A3a", "A3b", "A4",
  "A4a", "B1", "B1a", "B2", "B2a", "30th", "30th-c",
]);

/**
 * Deriva el set id de pokemontcg.io desde el de TCGdex.
 * Devuelve null si no hay equivalente conocido (cola de revisión).
 */
export function pokemontcgSetId(tcgdexSetId: string): string | null {
  if (SET_ID_NO_EQUIVALENT.has(tcgdexSetId)) return null;
  if (SET_ID_SPECIAL[tcgdexSetId]) return SET_ID_SPECIAL[tcgdexSetId];
  if (tcgdexSetId.startsWith("tk-")) return null; // trainer kits: tk1a/tk2a...

  let id = tcgdexSetId;
  // sv01 -> sv1, me01 -> me1 (pokemontcg.io no rellena con cero)
  id = id.replace(/^(sv|me)0(\d)$/, "$1$2");
  // Decimales: sv03.5 -> sv3pt5, sm3.5 -> sm35, swsh4.5 -> swsh45,
  // swsh12.5gg -> swsh12pt5gg, me02.5 -> me2pt5
  const decimal = id.match(/^(sv|me)(\d+)\.5(.*)$/);
  if (decimal) {
    id = `${decimal[1]}${parseInt(decimal[2], 10)}pt5${decimal[3]}`;
  } else {
    id = id.replace(/^swsh12\.5/, "swsh12pt5");
    id = id.replace(/^(sm|swsh)(\d+)\.5/, "$1$25");
  }
  // Cualquier resto con punto (ex5.5...) no tiene equivalente seguro.
  return id.includes(".") ? null : id;
}

/** Número de carta estilo pokemontcg.io: "001" -> "1", "TG01" igual. */
export function pokemontcgNumber(localId: string): string {
  return /^\d+$/.test(localId) ? String(parseInt(localId, 10)) : localId;
}

export function deriveCardId(
  tcgdexSetId: string,
  localId: string,
): { cardId: string | null; setId: string | null; transformed: boolean } {
  const setId = pokemontcgSetId(tcgdexSetId);
  if (!setId) return { cardId: null, setId: null, transformed: false };
  const number = pokemontcgNumber(localId);
  return {
    cardId: `${setId}-${number}`,
    setId,
    transformed: setId !== tcgdexSetId || number !== localId,
  };
}

/**
 * Filas de mapeo para una carta TCGdex: una principal (la de
 * pricing.cardmarket.idProduct) y una por variante con idProduct
 * distinto (shadowless, 1ª edición...). Sin idProduct en ninguna
 * parte devuelve [] (carta sin mapear, se cuenta en el informe).
 */
export function mapRowsForCard(card: TcgdexCard, tcgdexSetId: string): MapRow[] {
  const localId = card.localId ?? card.id.split("-").slice(1).join("-");
  const { cardId, setId, transformed } = deriveCardId(tcgdexSetId, localId);

  const variantByProduct = new Map<number, string>();
  for (const variant of card.variants_detailed ?? []) {
    const productId = variant.thirdParty?.cardmarket;
    if (typeof productId === "number" && !variantByProduct.has(productId)) {
      variantByProduct.set(
        productId,
        [variant.type, variant.subtype].filter(Boolean).join("/") || "standard",
      );
    }
  }

  const primaryProduct = card.pricing?.cardmarket?.idProduct ?? null;
  const rows: MapRow[] = [];
  const baseConfidence = cardId === null ? 0.5 : transformed ? 0.9 : 0.95;
  const reviewStatus: MapRow["review_status"] =
    cardId === null ? "needs_review" : "auto";

  if (typeof primaryProduct === "number") {
    rows.push({
      product_id: primaryProduct,
      card_id: cardId,
      tcgdex_id: card.id,
      set_id: setId,
      tcgdex_set_id: tcgdexSetId,
      variant: variantByProduct.get(primaryProduct) ?? "standard",
      is_primary: true,
      confidence: baseConfidence,
      source: "tcgdex-pricing",
      review_status: reviewStatus,
      notes: cardId === null
        ? "Sin equivalente pokemontcg.io conocido; revisar card_id"
        : "Producto principal según pricing.cardmarket de TCGdex",
    });
  }

  for (const [productId, variant] of variantByProduct) {
    if (productId === primaryProduct) continue;
    rows.push({
      product_id: productId,
      card_id: cardId,
      tcgdex_id: card.id,
      set_id: setId,
      tcgdex_set_id: tcgdexSetId,
      variant,
      is_primary: false,
      // Variante real pero no es el precio por defecto de la carta:
      // sirve para wants/1ª edición, no para el precio mostrado.
      confidence: Math.min(baseConfidence, 0.8),
      source: "tcgdex-variant",
      review_status: reviewStatus,
      notes: "Variante con idProduct propio en TCGdex",
    });
  }

  // Sin producto principal pero con variantes: no se inventa cuál es
  // el principal; quedan como candidatas en cola de revisión.
  if (typeof primaryProduct !== "number" && rows.length > 0) {
    for (const row of rows) {
      row.review_status = "needs_review";
      row.confidence = Math.min(row.confidence, 0.6);
      row.notes = "Sin idProduct principal en TCGdex; elegir variante";
    }
  }

  return rows;
}

/**
 * Un mismo product_id puede aparecer en varias cartas/variantes del
 * mismo set (reprints y variantes que Cardmarket agrupa). La PK es
 * product_id y Postgres rechaza un upsert con la misma fila dos veces,
 * así que se deduplica antes de escribir: gana principal sobre
 * variante y mayor confianza; si dos cartas distintas reclaman el
 * producto como principal, la fila queda en cola de revisión.
 */
export function dedupeMapRows(rows: MapRow[]): MapRow[] {
  const byProduct = new Map<number, MapRow>();
  for (const row of rows) {
    const current = byProduct.get(row.product_id);
    if (!current) { byProduct.set(row.product_id, { ...row }); continue; }
    const rowScore = (row.is_primary ? 2 : 0) + row.confidence;
    const currentScore = (current.is_primary ? 2 : 0) + current.confidence;
    const winner = rowScore > currentScore ? { ...row } : current;
    if (row.is_primary && current.is_primary && row.tcgdex_id !== current.tcgdex_id) {
      winner.review_status = "needs_review";
      winner.confidence = Math.min(winner.confidence, 0.6);
      winner.notes = "product_id compartido por varias cartas; revisar card_id";
    }
    byProduct.set(row.product_id, winner);
  }
  return [...byProduct.values()];
}
