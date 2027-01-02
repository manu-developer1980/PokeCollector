-- Búsqueda de catálogo afinada (2027-01-02).
--
-- Problema medido en producción tras la migración TCGdex: buscar
-- «Pikachu» daba 351 cartas porque search_text incluye el nombre de
-- la expansión (todo Detective Pikachu y los trainer kits entraban
-- por el set, no por la carta) y porque TCG Pocket suma cartas
-- digitales sin equivalente físico ni precio Cardmarket. Y «Abra» en
-- Base Set daba 2: Kadabra contiene «abra» como substring.
--
-- Arreglo: name_search_text solo con nombres EN/ES + alias,
-- coincidencia por prefijo de palabra, ranking nombre exacto primero
-- y Pocket fuera de la búsqueda general (sigue en catálogo, detalle
-- y filtro explícito por expansión Pocket). search_text se conserva
-- para ids/set; ya no decide la búsqueda por nombre.

ALTER TABLE public.catalog_sets
  ADD COLUMN IF NOT EXISTS is_pocket boolean NOT NULL DEFAULT false;
ALTER TABLE public.catalog_cards
  ADD COLUMN IF NOT EXISTS name_search_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_pocket boolean NOT NULL DEFAULT false;

-- Misma normalización que normalizeSearchText en
-- _shared/tcgdexCatalog.ts: minúsculas, sin acentos ni signos.
CREATE OR REPLACE FUNCTION public.normalize_catalog_search(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT trim(regexp_replace(
    lower(translate(coalesce(value, ''),
      'áéíóúàèìòùäëïöüâêîôûñçÁÉÍÓÚÀÈÌÒÙÄËÏÖÜÂÊÎÔÛÑÇ',
      'aeiouaeiouaeiouaeiouncAEIOUAEIOUAEIOUAEIOUNC')),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- Backfill desde lo ya poblado: no hace falta re-sincronizar TCGdex.
UPDATE public.catalog_sets
SET is_pocket = coalesce(series_en = 'Pokémon TCG Pocket', false);

UPDATE public.catalog_cards AS c
SET is_pocket = s.is_pocket,
    name_search_text = coalesce((
      SELECT string_agg(segment, ' | ')
      FROM (
        SELECT DISTINCT segment
        FROM unnest(
          ARRAY[
            public.normalize_catalog_search(c.name_en),
            public.normalize_catalog_search(c.name_es)
          ] || coalesce((
            SELECT array_agg(public.normalize_catalog_search(alias))
            FROM unnest(c.aliases) AS alias
          ), '{}'::text[])
        ) AS segment
        WHERE segment <> ''
      ) AS segments
    ), '')
FROM public.catalog_sets AS s
WHERE s.tcgdex_set_id = c.tcgdex_set_id;

CREATE INDEX IF NOT EXISTS catalog_cards_name_search_trgm_idx
  ON public.catalog_cards USING gin (name_search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS catalog_cards_not_pocket_name_idx
  ON public.catalog_cards (name_en)
  WHERE NOT is_pocket;

-- Búsqueda con ranking: 0 nombre/alias exacto, 1 el nombre empieza
-- por la búsqueda, 2 cada palabra buscada es prefijo de una palabra
-- del nombre/alias. El orden pedido por el front se aplica dentro de
-- cada rango. Pocket solo entra con filtro explícito por expansión
-- Pocket o búsqueda por id.
CREATE OR REPLACE FUNCTION public.search_catalog_cards(
  p_name text DEFAULT NULL,
  p_types text[] DEFAULT '{}',
  p_set_id text DEFAULT NULL,
  p_rarity text DEFAULT NULL,
  p_supertype text DEFAULT NULL,
  p_subtype text DEFAULT NULL,
  p_id text DEFAULT NULL,
  p_order_by text DEFAULT 'name',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS TABLE (payload jsonb, total_count bigint)
LANGUAGE sql
STABLE
AS $$
  WITH params AS (
    SELECT public.normalize_catalog_search(p_name) AS q
  ),
  filtered AS (
    SELECT
      c.payload,
      c.name_en,
      c.number,
      c.number_sort,
      c.tcgdex_id,
      s.release_date,
      CASE
        WHEN params.q = '' THEN 2
        WHEN params.q = ANY (string_to_array(c.name_search_text, ' | ')) THEN 0
        WHEN EXISTS (
          SELECT 1
          FROM unnest(string_to_array(c.name_search_text, ' | ')) AS segment
          WHERE segment LIKE params.q || '%'
        ) THEN 1
        ELSE 2
      END AS match_rank
    FROM public.catalog_cards AS c
    JOIN public.catalog_sets AS s
      ON s.tcgdex_set_id = c.tcgdex_set_id
    CROSS JOIN params
    WHERE
      (p_id IS NULL OR c.card_id = p_id OR c.legacy_card_id = p_id
        OR c.tcgdex_id = p_id)
      AND (
        params.q = ''
        OR NOT EXISTS (
          SELECT 1
          FROM unnest(string_to_array(params.q, ' ')) AS word
          WHERE c.name_search_text !~ ('(^|[ |])' || word)
        )
      )
      AND (cardinality(coalesce(p_types, '{}')) = 0
        OR c.types @> p_types)
      AND (p_set_id IS NULL OR c.set_id = p_set_id
        OR c.tcgdex_set_id = p_set_id)
      AND (p_rarity IS NULL OR c.rarity ILIKE p_rarity)
      AND (p_supertype IS NULL OR c.supertype ILIKE p_supertype)
      AND (p_subtype IS NULL OR c.subtypes @> ARRAY[p_subtype])
      AND (
        NOT c.is_pocket
        OR p_id IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM public.catalog_sets AS pocket_set
          WHERE pocket_set.is_pocket
            AND (pocket_set.set_id = p_set_id
              OR pocket_set.tcgdex_set_id = p_set_id)
        )
      )
  )
  SELECT payload, count(*) OVER () AS total_count
  FROM filtered
  ORDER BY
    match_rank ASC,
    CASE WHEN p_order_by = '-name' THEN name_en END DESC,
    CASE WHEN p_order_by = 'number' THEN number_sort END ASC NULLS LAST,
    CASE WHEN p_order_by = '-number' THEN number_sort END DESC NULLS LAST,
    CASE WHEN p_order_by = 'set.releaseDate' THEN release_date END ASC NULLS LAST,
    CASE WHEN p_order_by = '-set.releaseDate' THEN release_date END DESC NULLS LAST,
    name_en ASC,
    number_sort ASC NULLS LAST,
    number ASC,
    tcgdex_id ASC
  LIMIT greatest(1, least(coalesce(p_page_size, 20), 250))
  OFFSET (greatest(1, coalesce(p_page, 1)) - 1)
    * greatest(1, least(coalesce(p_page_size, 20), 250));
$$;

-- Solo la Edge Function pokemon (service role) la llama; el catálogo
-- sigue legible por RLS, pero la RPC no se expone a anon/authenticated.
REVOKE ALL ON FUNCTION public.search_catalog_cards(
  text, text[], text, text, text, text, text, text, integer, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_catalog_cards(
  text, text[], text, text, text, text, text, text, integer, integer
) TO service_role;
REVOKE ALL ON FUNCTION public.normalize_catalog_search(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_catalog_search(text)
  TO service_role;
