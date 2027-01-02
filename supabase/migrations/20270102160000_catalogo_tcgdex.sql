-- Catálogo propio desde TCGdex (2027-01-02): pokemontcg.io cierra
-- claves el 2027-03-01 y la búsqueda no puede depender en vivo de
-- ninguna API externa. Diseño y pasos: docs/migracion-tcgdex.md.
--
-- Universo = pool inglés TCGdex; español = capa de localización con
-- fallback campo a campo (medición 2027-01-02: moderno 100 % ES,
-- Base Set 67,6 % y sin imágenes ES). card_id conserva el id estilo
-- pokemontcg.io cuando es derivable: colección, deseos, alertas y
-- mapeo Cardmarket ya guardan esos ids y no se tocan.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS public.catalog_sets (
  tcgdex_set_id text PRIMARY KEY,
  set_id text,
  name_en text NOT NULL,
  name_es text,
  series_en text,
  series_es text,
  printed_total integer,
  total integer,
  release_date date,
  ptcgo_code text,
  logo_url text,
  symbol_url text,
  legal_standard boolean,
  legal_expanded boolean,
  card_count integer NOT NULL DEFAULT 0,
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_sets_set_id_idx
  ON public.catalog_sets (set_id);
CREATE INDEX IF NOT EXISTS catalog_sets_release_idx
  ON public.catalog_sets (release_date DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.catalog_cards (
  tcgdex_id text PRIMARY KEY,
  card_id text NOT NULL,
  legacy_card_id text,
  tcgdex_set_id text NOT NULL REFERENCES public.catalog_sets (tcgdex_set_id),
  set_id text,
  local_id text NOT NULL,
  number text NOT NULL,
  number_sort integer,
  name_en text NOT NULL,
  name_es text,
  image_en text,
  image_es text,
  supertype text,
  subtypes text[] NOT NULL DEFAULT '{}',
  types text[] NOT NULL DEFAULT '{}',
  rarity text,
  rarity_es text,
  artist text,
  hp text,
  -- Nombre EN + ES + alias + ids, normalizado sin acentos: la
  -- búsqueda española («Poción», «Bola Veloz») resuelve aquí, no en
  -- el endpoint remoto.
  search_text text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  -- Carta en la forma que ya consume el frontend (contrato
  -- pokemontcg.io), con nameEs/nameEn/tcgdexId extra.
  payload jsonb NOT NULL,
  source_updated_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_cards_card_id_idx
  ON public.catalog_cards (card_id);
CREATE INDEX IF NOT EXISTS catalog_cards_legacy_id_idx
  ON public.catalog_cards (legacy_card_id)
  WHERE legacy_card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalog_cards_set_idx
  ON public.catalog_cards (set_id, number);
CREATE INDEX IF NOT EXISTS catalog_cards_tcgdex_set_idx
  ON public.catalog_cards (tcgdex_set_id, local_id);
CREATE INDEX IF NOT EXISTS catalog_cards_search_trgm_idx
  ON public.catalog_cards USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS catalog_cards_types_idx
  ON public.catalog_cards USING gin (types);
CREATE INDEX IF NOT EXISTS catalog_cards_subtypes_idx
  ON public.catalog_cards USING gin (subtypes);
CREATE INDEX IF NOT EXISTS catalog_cards_rarity_idx
  ON public.catalog_cards (rarity);
CREATE INDEX IF NOT EXISTS catalog_cards_supertype_idx
  ON public.catalog_cards (supertype);

-- Una fila por sincronización de expansión: estado visible sin Muse
-- en el Table Editor, igual que price_snapshot_runs.
CREATE TABLE IF NOT EXISTS public.catalog_sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tcgdex_set_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  cards integer,
  missing_es integer,
  with_image_es integer,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS catalog_sync_runs_set_idx
  ON public.catalog_sync_runs (tcgdex_set_id, started_at DESC);

-- Tipos/rarezas presentes de verdad en el catálogo (filtros del front
-- sin descargar 20k filas ni listas estáticas que se quedan viejas).
CREATE OR REPLACE VIEW public.catalog_types AS
  SELECT DISTINCT unnest(types) AS name FROM public.catalog_cards;
CREATE OR REPLACE VIEW public.catalog_rarities AS
  SELECT DISTINCT rarity AS name FROM public.catalog_cards
  WHERE rarity IS NOT NULL;

-- Catálogo público de lectura (son datos de cartas, no de usuarios);
-- escritura solo service role (sync-catalog). La Edge Function
-- pokemon lee con service role y aplica rate limit/CORS.
ALTER TABLE public.catalog_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_sync_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_sets_public_read ON public.catalog_sets;
CREATE POLICY catalog_sets_public_read ON public.catalog_sets
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS catalog_cards_public_read ON public.catalog_cards;
CREATE POLICY catalog_cards_public_read ON public.catalog_cards
  FOR SELECT TO anon, authenticated USING (true);
-- catalog_sync_runs: sin políticas = solo service role.

REVOKE INSERT, UPDATE, DELETE ON public.catalog_sets, public.catalog_cards
  FROM anon, authenticated;
REVOKE ALL ON public.catalog_sync_runs FROM anon, authenticated;
GRANT SELECT ON public.catalog_types, public.catalog_rarities
  TO anon, authenticated;

-- Refresco: cada día a las 04:15 UTC (tras el snapshot Cardmarket de
-- las 03:30) sync-catalog re-sincroniza las expansiones más antiguas
-- en rotación. Reutiliza el secreto interno ya existente
-- (Vault snapshot_cron_secret = Edge SNAPSHOT_CRON_SECRET); no hay
-- secreto nuevo que crear.
DO $$
BEGIN
  PERFORM cron.unschedule('catalog-sync-daily')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-sync-daily');
END $$;

SELECT cron.schedule(
  'catalog-sync-daily',
  '15 4 * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://jocdulzmpkayrnddapco.supabase.co/functions/v1/sync-catalog',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-snapshot-secret',
      (SELECT decrypted_secret FROM vault.decrypted_secrets
        WHERE name = 'snapshot_cron_secret')
    ),
    body := '{"mode":"stalest","batchSize":12}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
