# Migración de catálogo: pokemontcg.io → TCGdex en Supabase

Fecha: 2027-01-02. Motivo: **pokemontcg.io cierra claves el
2027-03-01**. La búsqueda, el detalle y los sets pasan a leer un
catálogo propio en Supabase sincronizado desde TCGdex; ninguna API
externa queda en el camino crítico.

Medición que lo respalda (cobertura ES TCGdex vs CardDex,
2027-01-02): moderno 100 % registro e imagen ES en TCGdex; Base Set
67,6 % (solo Pokémon) y 0 imágenes ES; promos 98 % registro, 58 %
imagen ES. CardDex hereda el español de TCGdex y llega tarde en sets
recientes: no se usa como fuente.

## Diseño

- **Universo = pool inglés TCGdex; español = capa de localización**
  con fallback campo a campo (nombre, imagen, ataques, habilidades,
  efecto, descripción). Si falta en ES, va el EN; nunca se inventa.
- **Tablas**: `catalog_sets`, `catalog_cards` (payload en la forma
  que ya consume el frontend + `nameEs`/`nameEn`/`tcgdexId`),
  `catalog_sync_runs`, vistas `catalog_types`/`catalog_rarities`.
  Lectura pública, escritura solo service role.
- **IDs compatibles**: `card_id` conserva el id estilo pokemontcg.io
  cuando la derivación existente (`_shared/cardmarketMapping.ts`) es
  segura (`sv03.5-001` → `sv3pt5-1`). Colección, deseos, alertas y
  `cardmarket_product_map` no se tocan. Detalle y búsqueda aceptan
  `card_id`, `legacy_card_id` y `tcgdex_id`. Sets sin equivalente
  (TCG Pocket, trainer kits…) entran con su id TCGdex.
- **Índice de búsqueda propio**: `search_text` normalizado sin
  acentos con nombre EN + ES + alias + ids, índice trigram. Resuelve
  «Poción», «Investigación de Profesores» y alias que ninguna fuente
  indexa («Bola Veloz» → Quick Ball; lista en
  `_shared/tcgdexCatalog.ts`, ampliable).
- **Filtros sin regresión**: la Edge Function `pokemon` mantiene
  rutas y contrato; parsea el subconjunto Lucene del front
  (`name:`, `types:`, `set.id:`, `rarity:`, `supertype:`,
  `subtype:`, `id:`) y consulta el catálogo con paginación y conteo
  exacto. Tipos/supertipos/rarezas se guardan canónicos EN (iconos e
  i18n del front no cambian); el nombre mostrado es ES si existe.
- **Sincronización**: Edge Function `sync-catalog` (secreto interno
  reutilizado), una expansión por llamada o lote `stalest`; cron
  diario 04:15 UTC con 12 expansiones en rotación. Idempotente;
  cartas que TCGdex deja de listar salen del catálogo.
- **Flag y fallback**: `CATALOG_SOURCE=auto|tcgdex|legacy` en
  secretos de Edge Functions. En `auto`, si el catálogo está vacío o
  falla, se usa el proxy pokemontcg.io **solo antes del
  2027-03-01**; después, error claro en vez de depender de una API
  muerta. Detalle no encontrado en catálogo también cae a legacy
  antes del cierre (expansión aún sin poblar).

## Pasos post-merge exactos (en este orden)

1. **Migración** `supabase/migrations/20270102160000_catalogo_tcgdex.sql`
   en PokeCollector-v2 (SQL Editor o `supabase db push`). Solo crea
   tablas/vistas/cron; no toca datos existentes. Requiere que el
   secreto `snapshot_cron_secret` ya exista en Vault (existe desde
   los snapshots Cardmarket).
2. **Desplegar funciones**:
   - `sync-catalog` con **verify_jwt=false**.
   - `pokemon` actualizada (verify_jwt como esté ahora). Si el
     despliegue es de un solo fichero desde Dashboard, hay que
     inlinear `_shared/auth.ts` y `_shared/tcgdexCatalog.ts` en la
     copia desplegada, como en despliegues anteriores.
   - Sin secretos nuevos: `SNAPSHOT_CRON_SECRET` ya existe.
     `CATALOG_SOURCE` no hace falta crearlo (defecto `auto`).
3. **Poblar el catálogo** (idempotente, re-ejecutable):
   ```bash
   MAP_SECRET=<secreto interno> \
   SUPABASE_URL=https://jocdulzmpkayrnddapco.supabase.co \
   node scripts/sync-catalog.mjs --set base1 --dry-run   # conteos
   MAP_SECRET=<secreto interno> \
   SUPABASE_URL=https://jocdulzmpkayrnddapco.supabase.co \
   node scripts/sync-catalog.mjs                          # todo
   ```
   Son ~220 expansiones y ~20k cartas: tarda un rato y respeta
   TCGdex (concurrencia 8 por expansión, secuencial entre ellas).
4. **Verificar** antes de fiarse:
   - `select count(*) from catalog_cards;` y expansiones en
     `catalog_sets`; fallos en `catalog_sync_runs`.
   - Búsqueda: Pikachu, Abra + Base Set, Abra + Psíquico, Poción,
     Bola Veloz, Investigación de Profesores.
   - Detalle de una carta antigua (Base Set, imagen EN y ataques EN
     donde falte ES) y una moderna (151, todo ES).
   - Colección/deseos existentes intactos; precio Cardmarket EUR
     sigue saliendo (mapeo por card_id).
   - Sets/tipos/rarezas en filtros.
5. **Cerrar la migración**: crear `CATALOG_SOURCE=tcgdex` en
   secretos de Edge Functions. A partir de ahí pokemontcg.io ya no
   se llama ni como red. Borrar `POKEMON_TCG_API_KEY` cuando se
   confirme una semana sin incidencias (opcional, antes del
   2027-03-01 deja de servir).

## Rollback

- Inmediato: `CATALOG_SOURCE=legacy` (solo útil antes del
  2027-03-01) o redesplegar la `pokemon` anterior.
- Las tablas de catálogo pueden quedarse: no afectan a colección,
  deseos, alertas ni mapeo. El cron `catalog-sync-daily` se puede
  desprogramar desde el Dashboard si molesta.

## Riesgos y límites conocidos

- **Cobertura ES desigual por era**: Base Set sin Entrenadores/
  Energías en ES ni imágenes ES; promos con imagen ES parcial. El
  fallback EN lo cubre sin romper, pero no hay que prometer
  «todo en español».
- **IDs derivados**: sets con transformación (sv03.5 → sv3pt5)
  dependen de la tabla de equivalencias ya verificada para el mapeo
  Cardmarket; un set nuevo con id raro entrará con id TCGdex y sin
  legacy hasta añadir la regla.
- **Rarezas/subtipos TCGdex ≠ pokemontcg.io**: se normalizan los
  conocidos; los nuevos pasan tal cual y el filtro los enseñará con
  su nombre TCGdex.
- **Precios en payload**: el payload guarda pricing TCGdex
  (Cardmarket/TCGplayer) como respaldo de visualización; la fuente
  de precio EUR del producto sigue siendo el snapshot propio.
- **Derechos de imagen/marca**: igual que con cualquier fuente;
  TCGdex es MIT en datos/código, no concede derechos sobre arte.
- **Tamaño**: ~20k filas con payload jsonb; sin drama para Supabase.
  El refresco completo tarda días en rotación; una expansión nueva
  entra en el siguiente ciclo diario o a mano con el script.

## Búsqueda afinada (2027-01-02, PR posterior)

Medido en producción: «Pikachu» daba 351 cartas porque `search_text`
incluye el nombre de la expansión (Detective Pikachu y trainer kits
enteros entraban por el set) y TCG Pocket suma cartas digitales;
«Abra» en Base Set daba 2 porque Kadabra contiene «abra».

- `name_search_text`: solo nombre EN + ES + alias, segmentos únicos.
  Coincidencia por **prefijo de palabra**, no substring: «abra» ya
  no encuentra Kadabra y «pika» sigue encontrando Pikachu.
- **Ranking**: nombre/alias exacto primero, luego empieza-por, luego
  prefijo de palabra; el orden del front se aplica dentro de cada
  rango. RPC `search_catalog_cards` (solo service role).
- **Pocket**: criterio documentado — fuera de la búsqueda general
  (digital, sin precio Cardmarket ni hueco físico que completar),
  dentro si se filtra por una expansión Pocket o se busca por id.
  El catálogo no se borra: 2.480 cartas Pocket siguen sincronizadas.
- Conteos estimados con la lógica nueva sobre el catálogo de hoy:
  Pikachu 351 → 230, Abra+Base 2 → 1, Poción 59 → 53,
  Bola Veloz 6 → 6, Investigación de Profesores 29 → 28.
- Post-merge: aplicar migración `20270102180000_busqueda_catalogo.sql`
  (backfill incluido, sin re-sincronizar) y redesplegar `pokemon` y
  `sync-catalog` (esta última para que las expansiones nuevas nazcan
  con `name_search_text`/`is_pocket`). Si `pokemon` se despliega
  antes que la migración, cae a la búsqueda anterior sin ranking.
