# map-cardmarket

Pobla `cardmarket_product_map` desde TCGdex, una expansión por llamada.

- **Auth**: verify_jwt=false + cabecera `x-snapshot-secret` con el
  valor de `SNAPSHOT_CRON_SECRET` (el mismo de snapshot-cardmarket;
  ningún secreto en el repo).
- **Body**: `{ "setId": "base1", "dryRun": true }` — setId es el id
  TCGdex (`base1`, `sv03.5`, `swshp`…). `dryRun` devuelve conteos sin
  escribir.
- **Respuesta**: cartas, principales mapeados, filas de variante, sin
  mapear y a revisión, con ejemplos.
- **Idempotente**: upsert por `product_id`. Re-ejecutar una expansión
  actualiza el mapeo.
- **Poblar todo**: `node scripts/map-cardmarket.mjs` (ver
  `docs/eu-fase-a.md` para el orden post-merge completo).
- Lógica y confianza: `supabase/functions/_shared/cardmarketMapping.ts`.
