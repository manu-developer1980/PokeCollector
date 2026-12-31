-- QA ronda 2 (2026-12-31): idempotencia de deseos y suscripciones.
--
-- ⚠️ NO aplicar a ciegas: los índices únicos fallarán si quedan filas
-- duplicadas. Antes de aplicar, deduplicar a mano revisando cada caso:
--
--   -- Deseos duplicados (mismo usuario y carta): conservar la más antigua
--   -- DELETE FROM public.wishlist_cards w
--   -- USING public.wishlist_cards dup
--   -- WHERE w.user_id = dup.user_id AND w.card_id = dup.card_id
--   --   AND w.created_at > dup.created_at;
--
--   -- Suscripciones activas duplicadas por usuario (initialize-user
--   -- insertaba una fila Aprendiz en cada login): conservar la de pago si
--   -- existe; si todas son Aprendiz, la más reciente con cliente Stripe.
--   -- Revisar en Stripe qué suscripción gratuita sobra y cancelarla allí
--   -- antes de borrar su fila.
--
-- El front ya es idempotente sin esta migración (guard anti-doble-clic,
-- check de existente e initialize-user corregido); esto es el cinturón
-- a nivel de BD.

-- Snapshot de la carta en deseos, como ya tiene collection_cards, para
-- pintar la lista sin depender de la API de pokemontcg.io.
ALTER TABLE public.wishlist_cards
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS set_name text,
  ADD COLUMN IF NOT EXISTS image_url text;

-- Una carta, un deseo por usuario.
CREATE UNIQUE INDEX IF NOT EXISTS wishlist_cards_user_card_unique
  ON public.wishlist_cards (user_id, card_id);

-- Una sola suscripción activa por usuario.
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_active_per_user
  ON public.subscriptions (user_id)
  WHERE is_active;
