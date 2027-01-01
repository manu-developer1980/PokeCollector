# Edge Function `admin`

Panel de operaciones de PokeCollector (`/admin` y `/management-zone`).

- Verifica el JWT y, en servidor, `public.users.is_admin = true` con la
  cuenta activa. Sin eso: 401/403, sin datos.
- Acciones: `overview` (usuarios con email enmascarado, suscripciones
  agregadas, últimos `price_snapshot_runs`, cola de mapeo dudoso de
  `cardmarket_product_map`, auditoría reciente), `health`
  (pokemontcg.io, TCGdex y preflight de funciones Edge, timeout 5 s),
  `set_user_active` y `set_user_level` (con `confirm: true` y registro
  en `audit_logs`). No toca Stripe, no concede `is_admin`, no borra
  usuarios.
- Secretos que usa: los automáticos `SUPABASE_URL` y
  `SUPABASE_SERVICE_ROLE_KEY`, y opcionalmente `POKEMON_TCG_API_KEY`
  (ya existe para la función `pokemon`) para el check de salud.

## Despliegue (post-merge, manual)

Con **verify_jwt activado** (es la primera barrera; la segunda es el
chequeo `is_admin` dentro de la función):

```bash
supabase functions deploy admin --project-ref jocdulzmpkayrnddapco
```

`supabase functions deploy` activa verify_jwt por defecto; no usar
`--no-verify-jwt`.

Antes o después, aplicar la migración
`supabase/migrations/20270101180000_admin_seguridad.sql` (cierra la
escalada a `is_admin` vía UPDATE/INSERT propio). Sin la función
desplegada, el panel muestra error al cargar datos pero no expone nada.
