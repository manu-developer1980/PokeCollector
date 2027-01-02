# sync-catalog — catálogo propio desde TCGdex

Sincroniza `catalog_sets` y `catalog_cards` en Supabase fusionando
TCGdex EN + ES (fallback campo a campo). La búsqueda de la app lee de
ahí vía la Edge Function `pokemon`; ninguna API externa queda en el
camino crítico. Contexto y pasos completos:
[`docs/migracion-tcgdex.md`](../../../docs/migracion-tcgdex.md).

## Puesta en marcha (tras mergear la PR)

1. Aplicar la migración `20270102160000_catalogo_tcgdex.sql`.
2. Desplegar esta función con **verify_jwt=false** (igual que
   `snapshot-cardmarket` y `map-cardmarket`). Reutiliza el secreto
   interno ya existente: `SNAPSHOT_CRON_SECRET` en Edge Functions =
   `snapshot_cron_secret` en Vault. No hay secreto nuevo.
3. Redesplegar `pokemon` (lee el catálogo; ver flag abajo).
4. Poblar: `node scripts/sync-catalog.mjs` con `SUPABASE_URL` y
   `MAP_SECRET` en el entorno (ver el script). Idempotente.

## Uso

```bash
# Una expansión, sin escribir (conteos)
curl -X POST "$SUPABASE_URL/functions/v1/sync-catalog" \
  -H "Content-Type: application/json" \
  -H "x-snapshot-secret: $MAP_SECRET" \
  -d '{"setId":"base1","dryRun":true}'

# Las expansiones más antiguas en rotación (lo que hace el cron)
curl -X POST "$SUPABASE_URL/functions/v1/sync-catalog" \
  -H "Content-Type: application/json" \
  -H "x-snapshot-secret: $MAP_SECRET" \
  -d '{"mode":"stalest","batchSize":12}'
```

Cron diario `catalog-sync-daily` 04:15 UTC, creado por la migración:
re-sincroniza 12 expansiones en rotación (primero las nunca
sincronizadas). Con ~220 expansiones, cada una se refresca cada
~18 días; una expansión nueva entra en el siguiente ciclo.

## Ver estado / si falla

- `catalog_sync_runs`: una fila por sincronización con estado,
  cartas, sin-ES e imagen-ES. En el Table Editor, sin Muse.
- `select count(*) from catalog_cards;` y
  `select tcgdex_set_id, synced_at from catalog_sets order by synced_at;`
- Un fallo de una expansión no tumba el lote: queda `failed` con el
  error y se reintenta en el siguiente ciclo o a mano con el curl.

## Flag de fuente y rollback

Secreto de Edge Functions `CATALOG_SOURCE` (función `pokemon`):

- `auto` (defecto): catálogo si está poblado; si está vacío o falla,
  proxy pokemontcg.io solo antes del 2027-03-01.
- `tcgdex`: solo catálogo. Ponerlo tras poblar y verificar.
- `legacy`: solo pokemontcg.io. Rollback de emergencia antes del
  cierre de claves; después no sirve de nada.

Rollback completo: `CATALOG_SOURCE=legacy` y, si hace falta,
redesplegar la versión anterior de `pokemon`. Las tablas de catálogo
no se borran: no tocan colección, deseos ni mapeo Cardmarket.
