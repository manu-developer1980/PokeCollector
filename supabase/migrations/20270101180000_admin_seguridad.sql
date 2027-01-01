-- Fase C (2027-01-01): seguridad de la sección admin.
--
-- PROBLEMA que corrige: la policy UPDATE de public.users permitía a
-- cualquier usuario autenticado actualizar SU fila sin restricción de
-- columnas, así que podía ponerse is_admin = true (o cambiarse level /
-- is_active) con una llamada directa a la API o desde /admin-setup.
-- El INSERT propio tampoco impedía nacer con is_admin = true.
-- RLS no puede restringir columnas: se hace con un trigger.
--
-- No se toca ningún dato. Idempotente en lo razonable (create or replace
-- / drop policy if exists) para poder re-ejecutarla.

-- ---------------------------------------------------------------------
-- 1. Columnas protegidas de public.users
-- ---------------------------------------------------------------------
create or replace function public.protect_user_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- Service role, dashboard/SQL y procesos internos: sin restricción.
  -- auth.role() es null fuera de PostgREST (p. ej. SQL editor).
  if coalesce(auth.role(), 'service_role') <> 'authenticated' then
    return new;
  end if;

  if public.is_current_user_admin() then
    -- Un admin no puede quitarse a sí mismo el acceso desde la API:
    -- evita quedarse fuera del panel por un clic o una llamada errónea.
    if tg_op = 'UPDATE' and new.id = auth.uid()
       and (coalesce(new.is_admin, false) = false
            or coalesce(new.is_active, true) = false) then
      raise exception 'Un administrador no puede desactivarse ni retirarse is_admin a sí mismo';
    end if;
    -- Ni dejar el sistema sin ningún admin activo.
    if tg_op = 'UPDATE' and coalesce(old.is_admin, false)
       and (coalesce(new.is_admin, false) = false
            or coalesce(new.is_active, true) = false)
       and (select count(*) from public.users
            where is_admin = true and coalesce(is_active, true) = true
              and id <> old.id) = 0 then
      raise exception 'No se puede retirar el último administrador activo';
    end if;
    return new;
  end if;

  -- Usuario normal: las columnas privilegiadas se fuerzan a su valor
  -- anterior (UPDATE) o a su valor por defecto (INSERT). El resto de
  -- campos propios (full_name, preferred_lang, has_seen_onboarding)
  -- sigue editable como hasta ahora.
  if tg_op = 'INSERT' then
    new.is_admin := false;
    new.is_active := true;
    new.level := 'aprendiz';
    new.login_count := 0;
    new.last_login_at := null;
    new.notes := null;
    -- El email de la fila debe ser el de la cuenta autenticada.
    new.email := coalesce(auth.jwt() ->> 'email', new.email);
  else
    new.is_admin := old.is_admin;
    new.is_active := old.is_active;
    new.level := old.level;
    new.login_count := old.login_count;
    new.last_login_at := old.last_login_at;
    new.notes := old.notes;
    new.email := old.email;
    new.id := old.id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_user_privileged_columns on public.users;
create trigger protect_user_privileged_columns
  before insert or update on public.users
  for each row execute function public.protect_user_privileged_columns();

-- ---------------------------------------------------------------------
-- 2. audit_logs: un admin solo puede insertar registros a su nombre
-- ---------------------------------------------------------------------
drop policy if exists "Admins can insert audit logs" on public.audit_logs;
create policy "Admins can insert audit logs"
  on public.audit_logs for insert to authenticated
  with check (
    public.is_current_user_admin() = true
    and admin_user_id = (select auth.uid())
  );

-- log_admin_action: el admin_user_id lo manda el cliente; se ignora y
-- se usa siempre el del JWT cuando la llamada es de un usuario.
create or replace function public.log_admin_action(
  admin_user_id uuid,
  target_user_id uuid,
  action_type text,
  resource_type text,
  resource_id text,
  old_values jsonb default null,
  new_values jsonb default null,
  metadata jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  log_id uuid;
  effective_admin uuid;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    effective_admin := admin_user_id;
  elsif public.is_current_user_admin() then
    effective_admin := auth.uid();
  else
    raise exception 'Unauthorized: Admin access required';
  end if;

  insert into public.audit_logs (
    admin_user_id, target_user_id, action, action_type,
    entity_type, resource_type, entity_id, resource_id,
    old_values, new_values, metadata, created_at
  ) values (
    effective_admin, target_user_id, action_type, action_type,
    resource_type, resource_type, resource_id, resource_id,
    old_values, new_values, metadata, now()
  ) returning id into log_id;

  return log_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. subscription_overrides: with_check explícito (antes dependía del
--    qual de la policy ALL)
-- ---------------------------------------------------------------------
drop policy if exists "Admins can manage subscription overrides"
  on public.subscription_overrides;
create policy "Admins can manage subscription overrides"
  on public.subscription_overrides for all to authenticated
  using (public.is_current_user_admin() = true)
  with check (public.is_current_user_admin() = true);

-- ---------------------------------------------------------------------
-- 4. Lectura admin de snapshots y mapeo Cardmarket
--    (RLS activada sin policies = nadie autenticado podía leerlas,
--    ni siquiera un admin; el panel las lee vía Edge Function, esto
--    es defensa en profundidad y permite consultarlas desde SQL/REST
--    con sesión admin. Escritura: solo service role, como hasta ahora.)
-- ---------------------------------------------------------------------
drop policy if exists "Admins can view price snapshot runs"
  on public.price_snapshot_runs;
create policy "Admins can view price snapshot runs"
  on public.price_snapshot_runs for select to authenticated
  using (public.is_current_user_admin() = true);

drop policy if exists "Admins can view cardmarket product map"
  on public.cardmarket_product_map;
create policy "Admins can view cardmarket product map"
  on public.cardmarket_product_map for select to authenticated
  using (public.is_current_user_admin() = true);

-- ---------------------------------------------------------------------
-- 5. Las funciones admin no deben ser ejecutables por anon
--    (ya comprueban is_admin dentro, pero no hay motivo para exponerlas)
-- ---------------------------------------------------------------------
revoke execute on function public.admin_get_all_users(integer, integer, text)
  from public, anon;
grant execute on function public.admin_get_all_users(integer, integer, text)
  to authenticated, service_role;
revoke execute on function public.log_admin_action(uuid, uuid, text, text, text, jsonb, jsonb, jsonb)
  from public, anon;
grant execute on function public.log_admin_action(uuid, uuid, text, text, text, jsonb, jsonb, jsonb)
  to authenticated, service_role;
