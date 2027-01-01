-- Snapshots diarios de precios Cardmarket (Pokémon) — 2027-01-01.
--
-- Cero dependencia de Muse: pg_cron + Edge Function + Storage + tablas
-- viven en este proyecto Supabase. Manual: supabase/functions/
-- snapshot-cardmarket/README.md.
--
-- Antes de que el cron funcione hay que crear el secreto interno en dos
-- sitios con el MISMO valor (nunca en el repo):
--   1. Vault (Dashboard → Project Settings → Vault): snapshot_cron_secret
--   2. Secretos de Edge Functions: SNAPSHOT_CRON_SECRET
-- Y opcional para aviso de fallo por email: SNAPSHOT_ALERT_EMAIL
-- (BREVO_API_KEY ya existe en el proyecto).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Bucket privado para el crudo diario comprimido (~1 MB/día medido).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('price-snapshots', 'price-snapshots', false, 10485760,
        ARRAY['application/gzip', 'application/octet-stream'])
ON CONFLICT (id) DO NOTHING;

-- Una fila por día: estado del job, visible sin Muse en el Table Editor.
CREATE TABLE IF NOT EXISTS public.price_snapshot_runs (
  snapshot_date date PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  source_created_at timestamptz,
  product_count integer,
  mapped_count integer,
  bytes_raw bigint,
  bytes_stored bigint,
  storage_path text,
  error text,
  started_at timestamptz,
  finished_at timestamptz
);

-- Último precio conocido por producto Cardmarket (filas fijas ~82k,
-- no crece por día). Precios EUR de referencia, fuente Cardmarket.
CREATE TABLE IF NOT EXISTS public.cardmarket_price_latest (
  product_id bigint PRIMARY KEY,
  category_id integer,
  avg numeric,
  low numeric,
  trend numeric,
  avg1 numeric,
  avg7 numeric,
  avg30 numeric,
  avg_holo numeric,
  low_holo numeric,
  trend_holo numeric,
  avg1_holo numeric,
  avg7_holo numeric,
  avg30_holo numeric,
  snapshot_date date NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Mapeo carta <-> producto Cardmarket (se puebla en la fase de mapeo
-- con TCGdex; vacío de momento).
CREATE TABLE IF NOT EXISTS public.cardmarket_product_map (
  product_id bigint PRIMARY KEY,
  card_id text,
  tcgdex_id text,
  confidence numeric,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Histórico solo para productos mapeados. Poblar los ~82k productos sin
-- mapear serían ~30M filas/año; el crudo diario en Storage permite
-- rellenar hacia atrás cuando exista mapeo.
CREATE TABLE IF NOT EXISTS public.price_snapshots (
  snapshot_date date NOT NULL,
  product_id bigint NOT NULL,
  category_id integer,
  avg numeric,
  low numeric,
  trend numeric,
  avg1 numeric,
  avg7 numeric,
  avg30 numeric,
  avg_holo numeric,
  low_holo numeric,
  trend_holo numeric,
  avg1_holo numeric,
  avg7_holo numeric,
  avg30_holo numeric,
  PRIMARY KEY (snapshot_date, product_id)
);
CREATE INDEX IF NOT EXISTS price_snapshots_product_date_idx
  ON public.price_snapshots (product_id, snapshot_date DESC);

-- Privado: RLS activado sin políticas = solo service role (la función).
ALTER TABLE public.price_snapshot_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cardmarket_price_latest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cardmarket_product_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.price_snapshot_runs, public.cardmarket_price_latest,
  public.cardmarket_product_map, public.price_snapshots
  FROM anon, authenticated;

-- Cron diario 03:30 UTC = 04:30 Europe/Madrid en invierno, 05:30 en
-- verano. La guía se crea ~02:42 Madrid (muestra 2027-01-01), así que
-- hay margen en ambas estaciones. pg_cron trabaja en UTC.
DO $$
BEGIN
  PERFORM cron.unschedule('cardmarket-snapshot-daily')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cardmarket-snapshot-daily');
END $$;

SELECT cron.schedule(
  'cardmarket-snapshot-daily',
  '30 3 * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://jocdulzmpkayrnddapco.supabase.co/functions/v1/snapshot-cardmarket',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-snapshot-secret',
      (SELECT decrypted_secret FROM vault.decrypted_secrets
        WHERE name = 'snapshot_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);

-- Retención (manual, sin borrado automático en v1):
-- crudo diario en Storage 1 año (~360 MB), después quedarse con un
-- fichero por semana. Revisar una vez al año desde Storage en el
-- Dashboard; el histórico mapeado en price_snapshots no se borra.
