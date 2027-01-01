-- Fase A europea (2027-01-01): mapeo TCGdex->Cardmarket, idioma de
-- impresión y trazabilidad de alertas. NO aplicar desde esta PR a
-- ciegas: pasos exactos post-merge en docs/eu-fase-a.md.
--
-- El frontend degrada sin esta migración (sin precio Cardmarket nuevo,
-- idioma por defecto 'en', reintentos sin columna language), así que
-- mergear el front antes de aplicarla no rompe la app.

-- 1) Mapeo carta <-> producto Cardmarket: columnas de confianza.
--    La tabla ya existe (20270101130000) con PK product_id; una carta
--    puede tener varias filas (principal + variantes shadowless/1ª ed.).
ALTER TABLE public.cardmarket_product_map
  ADD COLUMN IF NOT EXISTS set_id text,
  ADD COLUMN IF NOT EXISTS tcgdex_set_id text,
  ADD COLUMN IF NOT EXISTS variant text,
  ADD COLUMN IF NOT EXISTS is_primary boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'tcgdex',
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'auto'
    CHECK (review_status IN ('auto', 'needs_review', 'confirmed', 'rejected'));

CREATE INDEX IF NOT EXISTS cardmarket_product_map_card_id_idx
  ON public.cardmarket_product_map (card_id);
CREATE INDEX IF NOT EXISTS cardmarket_product_map_tcgdex_id_idx
  ON public.cardmarket_product_map (tcgdex_id);
-- Cola de revisión manual: ambiguos sin card_id seguro o sin principal.
CREATE INDEX IF NOT EXISTS cardmarket_product_map_review_idx
  ON public.cardmarket_product_map (review_status)
  WHERE review_status = 'needs_review';

-- Las tablas de precios/mapeo siguen privadas (RLS sin políticas, solo
-- service role). El navegador lee precios solo a través de la Edge
-- Function cardmarket-prices (sesión + máximo 300 cartas por llamada),
-- nunca directamente de cardmarket_price_latest.

-- 2) Idioma de impresión como eje de colección/deseos.
--    El precio Cardmarket de la guía pública NO es por idioma: el eje
--    sirve para completar sets en español y para la wants list
--    (idLanguage), no para prometer precio por idioma.
ALTER TABLE public.collection_cards
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en'
    CHECK (language IN ('es', 'en', 'ja', 'fr', 'de', 'it', 'pt', 'ko', 'zh'));
ALTER TABLE public.wishlist_cards
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en'
    CHECK (language IN ('es', 'en', 'ja', 'fr', 'de', 'it', 'pt', 'ko', 'zh'));

-- 3) Alertas: último precio comprobado y su fuente, para que el panel
--    enseñe de dónde sale el aviso (trend Cardmarket mapeado o, en su
--    defecto, averageSellPrice de pokemontcg.io).
ALTER TABLE public.price_alerts
  ADD COLUMN IF NOT EXISTS last_price numeric,
  ADD COLUMN IF NOT EXISTS price_source text;
