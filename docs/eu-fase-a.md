# Fase A europea — datos, mapeo y pasos post-merge

Fecha: 2027-01-01. Alcance: precio Cardmarket EUR con fecha/fuente,
coste de completar set, exportación CSV + wants Cardmarket, alertas
sobre deseos/huecos, histórico básico, eje idioma e importación
Collectr. Fuera: home/landing/blog/diseño (fase B), escáner, precio
por idioma/estado (la guía pública no lo da), Stripe/planes.

## Arquitectura de datos

- **Catálogo actual**: pokemontcg.io (ids `base1-4`). Cierra claves el
  2027-03-01; esta fase no migra el catálogo, prepara el puente.
- **Precios**: guía diaria pública de Cardmarket → snapshots propios
  (`cardmarket_price_latest`, `price_snapshots`, bucket
  `price-snapshots`), ya en producción desde la PR #22.
- **Mapeo**: TCGdex (gratis, sin clave) trae por carta
  `pricing.cardmarket.idProduct` y por variante
  `variants_detailed[].thirdParty.cardmarket`. Verificado contra la
  API real el 2027-01-01: base1 102/102 cartas con producto principal
  (+108 filas de variante shadowless/1ª edición), sv03.5 207/207
  (+21), swshp 307/307 (+87). No se casan precios a ojo.
- **Confianza por carta** (`cardmarket_product_map`): principal 0,95
  (id idéntico) / 0,90 (id derivado, p. ej. `sv03.5-001` → `sv3pt5-1`),
  variantes 0,80, sin principal o sin equivalente pokemontcg.io →
  `review_status='needs_review'` (cola de revisión, card_id null).
  Una carta puede tener varias filas (principal + variantes); el
  precio mostrado usa siempre la principal.
- **Lectura desde el navegador**: las tablas son privadas (RLS sin
  políticas, solo service role). El front NO lee
  `cardmarket_price_latest` directamente: llama a la Edge Function
  `cardmarket-prices` (sesión obligatoria, máx. 300 cartas, solo
  precio+fecha+confianza de lo pedido, histórico de una carta).
- **Degradación**: sin migración/función/mapeo, el front enseña el
  precio anterior de pokemontcg.io o nada; nunca un número inventado.
  El alta/edición con idioma reintenta sin la columna si la migración
  aún no está aplicada.

## Wants list Cardmarket (honestidad de formato)

Cardmarket no ofrece hoy importación CSV nativa de wants verificada y
su API está cerrada a solicitudes nuevas. La exportación usa el
esquema de su API (`idProduct;amount;idLanguage;minCondition;
wishPrice;isFoil;isReverseHolo;isFirstEd;comments`), que es lo que
leen las herramientas del ecosistema; la UI lo dice tal cual. Solo
entran cartas con mapeo; las demás se cuentan en el aviso.

## Importación Collectr

Columnas del export PRO contrastadas con importadores que lo leen
(Portfolio Name, Category, Set, Product Name, Card Number, Variance,
Card Condition, Grade, Quantity, Watchlist…). Sin ids: resolución
nombre+número contra el catálogo con puntuación de set, vista previa
antes de insertar, no resueltas listadas. Gradeadas y no-Pokémon se
descartan contadas. Watchlist → deseos; resto → colección por
defecto (suma cantidad si ya existe).

## Pasos post-merge exactos (en este orden)

1. **Migración** `supabase/migrations/20270101160000_eu_fase_a.sql`
   en Supabase PokeCollector-v2 (SQL Editor o `supabase db push`).
   Solo añade columnas/índices; no toca datos.
2. **Desplegar funciones**:
   - `cardmarket-prices` (verify_jwt por defecto; exige sesión).
   - `map-cardmarket` con **verify_jwt=false** (mismo patrón que
     `snapshot-cardmarket`); reutiliza el secreto
     `SNAPSHOT_CRON_SECRET` ya configurado, no hay secreto nuevo.
   - `check-price-alerts` actualizado (trend mapeado + respaldo).
3. **Poblar el mapeo** (idempotente, re-ejecutable):
   ```bash
   MAP_SECRET=<valor de SNAPSHOT_CRON_SECRET> \
   SUPABASE_URL=https://jocdulzmpkayrnddapco.supabase.co \
   node scripts/map-cardmarket.mjs --set base1 --dry-run   # conteos
   MAP_SECRET=... SUPABASE_URL=... node scripts/map-cardmarket.mjs --set base1
   MAP_SECRET=... SUPABASE_URL=... node scripts/map-cardmarket.mjs  # todas
   ```
   Revisar la cola: `select * from cardmarket_product_map where
   review_status='needs_review'` (TCG Pocket, trainer kits, sets sin
   equivalente: quedan solo con tcgdex_id, no rompen nada).
4. **Verificar**:
   - Detalle de Charizard Base Set: precio EUR con fecha de snapshot.
   - Sets → «Coste de completar» en un set con huecos: suma low/trend
     y cobertura `priced/total`.
   - Exportar deseos + wants; importar un CSV Collectr de muestra
     (`scripts/fixtures/collectr-sample.csv`) y cancelar la previa.
   - Al día siguiente, `price_snapshots` empieza a llenarse solo para
     productos mapeados (el cron de snapshots ya lo hace) y el
     histórico del detalle aparece con ≥2 puntos.

## Riesgos

- Mapeo erróneo en sets con id derivado: confianza 0,90 y cola de
  revisión; el precio se etiqueta siempre con fecha/fuente.
- Términos Cardmarket: guía pública en producto de pago = zona gris
  (ver plan de diferenciación §3); atribución visible, sin scraping.
- pokemontcg.io cierra el 2027-03-01: el mapeo ya guarda tcgdex_id
  para la migración de catálogo posterior.
