# Snapshot diario de precios Cardmarket

Histórico propio de precios EUR de Cardmarket (Pokémon) para la
diferenciación europea. **Cero dependencia de Muse**: pg_cron, la Edge
Function, el bucket y las tablas viven en el proyecto Supabase
`PokeCollector-v2`. Este manual es para mantenerlo solo desde los
paneles de Supabase y GitHub.

## Qué hace cada día

1. `pg_cron` dispara a las **03:30 UTC** (04:30 Madrid en invierno,
   05:30 en verano; la guía se crea ~02:42 Madrid).
2. La función `snapshot-cardmarket` descarga la guía pública diaria
   `price_guide_6.json` (6 = Pokémon, sin clave, sin scraping).
3. Guarda el crudo reducido y comprimido en Storage, bucket privado
   `price-snapshots`, ruta `cardmarket/pokemon/AAAA/MM/AAAA-MM-DD.json.gz`
   (~1 MB/día medido el 2027-01-01: 82.078 productos, guía 16,1 MB).
4. Actualiza `cardmarket_price_latest` (último precio por producto) y
   `price_snapshots` solo para productos mapeados en
   `cardmarket_product_map` (vacía hasta la fase de mapeo TCGdex).
5. Deja el resultado en `price_snapshot_runs`. Si falla y está
   configurado `SNAPSHOT_ALERT_EMAIL`, avisa por email vía Brevo.

Precios de referencia con fecha y fuente (Cardmarket), nunca tasación.
Re-ejecutar el mismo día es seguro: sobrescribe y hace upsert.

## Puesta en marcha (una vez, tras mergear la PR)

1. **Secreto interno** (mismo valor en los dos sitios, nunca en el repo).
   Genera uno largo aleatorio, p. ej. en tu terminal:
   `openssl rand -hex 32`
   - Dashboard Supabase → Project Settings → **Vault** → nuevo secreto
     `snapshot_cron_secret` con ese valor.
   - Dashboard → Edge Functions → **Secrets**: `SNAPSHOT_CRON_SECRET`
     con el mismo valor. Opcional: `SNAPSHOT_ALERT_EMAIL` con tu email
     para avisos de fallo (`BREVO_API_KEY` ya existe; revisa que el
     remitente `SENDER_EMAIL` esté verificado en Brevo).
2. **Migración**: aplica
   `supabase/migrations/20270101130000_cardmarket_snapshots.sql`
   (SQL Editor del Dashboard pegando el fichero, o Supabase CLI
   `supabase db push` si la usas).
3. **Despliega la función** con `verify_jwt=false`:
   Dashboard → Edge Functions → Deploy new function → pega
   `index.ts` (ojo: importa `../_shared/auth.ts`; si despliegas desde
   el Dashboard con un solo fichero, inlinea `createServiceClient` de
   ese fichero) — o con CLI: `supabase functions deploy
   snapshot-cardmarket --no-verify-jwt`.
4. **Primer snapshot manual** (ver abajo) y comprueba la fila `success`
   de hoy en `price_snapshot_runs`.
5. **Comprueba el cron**: SQL Editor →
   `SELECT jobname, schedule, active FROM cron.job;`
   debe salir `cardmarket-snapshot-daily`, `30 3 * * *`, activo.

## Lanzar a mano

```bash
curl -X POST \
  https://jocdulzmpkayrnddapco.supabase.co/functions/v1/snapshot-cardmarket \
  -H 'Content-Type: application/json' \
  -H 'x-snapshot-secret: TU_SECRETO' \
  -d '{}'
```

Responde JSON con fecha, productos y bytes. La guía solo contiene el
día en curso: no se puede recuperar un día perdido hacia atrás, por eso
el aviso de fallo importa.

## Ver si va bien

- Table Editor → `price_snapshot_runs`: una fila por día, `status`
  `success`, `product_count` ~82k, `bytes_stored` ~1 MB.
- Storage → `price-snapshots` → `cardmarket/pokemon/AAAA/MM/`: un
  `.json.gz` por día.
- SQL rápido: `SELECT * FROM price_snapshot_runs ORDER BY snapshot_date DESC LIMIT 7;`
- Ejecuciones del cron: `SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;`

## Si falla

1. Mira `error` en `price_snapshot_runs` y los logs de la función
   (Dashboard → Edge Functions → snapshot-cardmarket → Logs).
2. `401 Unauthorized`: el secreto de Vault y el de la función no
   coinciden. `500 SNAPSHOT_CRON_SECRET no configurado`: falta el
   secreto en Edge Functions.
3. `Guía Cardmarket HTTP …`: Cardmarket/S3 caído o URL cambiada;
   reintenta a mano unas horas después, el mismo día sigue valiendo.
4. Sin fila nueva: revisa `cron.job` activo y `cron.job_run_details`;
   pg_net puede tardar, la función tarda ~1 min en total.
5. Arreglado el problema, relanza a mano: es idempotente por fecha.

## Retención y coste

Crudo diario ~1 MB → ~360 MB/año en Storage. Plan: diario 1 año,
después quedarse con un fichero por semana, a mano una vez al año
desde Storage. `price_snapshots` (mapeados) no se borra. Coste
esperado: céntimos/mes en Storage y una invocación diaria de función.

## Legal

Guía pública de Cardmarket sin clave; nada de scraping. Los términos
de Cardmarket piden acuerdo escrito para mostrar precios en externo:
antes de cobrar en serio, pedirlo y atribuir fuente con enlace.
