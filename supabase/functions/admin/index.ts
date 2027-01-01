// Función admin de PokeCollector (fase C, 2027-01-01).
//
// Toda la operación del panel /admin y /management-zone pasa por aquí:
//  - verify_jwt debe estar ACTIVADO al desplegar (ver README.md).
//  - Además del JWT, se comprueba en servidor que public.users.is_admin
//    sea true y la cuenta esté activa. El front nunca decide permisos.
//  - Se usa service role solo después de esa comprobación.
//  - Nunca se devuelven emails completos ni IDs de Stripe completos:
//    emails enmascarados y Stripe reducido a sus últimos 4 caracteres.
//  - Acciones permitidas (con confirmación explícita del cliente y
//    registro en audit_logs): activar/desactivar usuario y cambiar su
//    nivel manual (users.level). NO toca suscripciones ni Stripe, no
//    concede/retira is_admin y no borra usuarios: eso sigue siendo
//    manual vía SQL/dashboard, a propósito.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAuthenticatedUser, jsonResponse } from "../_shared/auth.ts";
import { getCorsHeaders } from "../_shared/cors.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const LEVELS = ["aprendiz", "entrenador", "maestro"] as const;
type Level = (typeof LEVELS)[number];

const EDGE_FUNCTIONS = [
  "pokemon",
  "contact",
  "initialize-user",
  "create-stripe-checkout",
  "stripe-webhook",
  "snapshot-cardmarket",
] as const;

function serviceClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "—";
  const [local, domain] = email.split("@");
  const head = local.slice(0, 2);
  return `${head}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

export function maskStripeId(id: string | null | undefined): string | null {
  if (!id) return null;
  return `…${id.slice(-4)}`;
}

interface AdminRequest {
  action?: string;
  search?: string;
  userId?: string;
  isActive?: boolean;
  level?: string;
  confirm?: boolean;
}

async function audit(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  adminId: string,
  targetUserId: string | null,
  action: string,
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null,
) {
  const { error } = await supabase.from("audit_logs").insert({
    admin_user_id: adminId,
    target_user_id: targetUserId,
    action,
    action_type: action,
    entity_type: "user",
    resource_type: "user",
    entity_id: targetUserId,
    resource_id: targetUserId,
    old_values: oldValues,
    new_values: newValues,
  });
  if (error) console.error("audit_logs insert failed:", error.message);
}

async function overview(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  search: string,
) {
  let usersQuery = supabase
    .from("users")
    .select(
      "id,email,full_name,level,is_admin,is_active,last_login_at,login_count,created_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (search) {
    // Búsqueda en servidor: el email completo nunca sale de aquí.
    usersQuery = usersQuery.ilike("email", `%${search.replace(/[%_]/g, "")}%`);
  }

  const [usersRes, subsRes, runsRes, mapRes, auditRes] = await Promise.all([
    usersQuery,
    supabase
      .from("subscriptions")
      .select("user_id,plan_type,status,current_period_end,cancel_at_period_end,stripe_subscription_id")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("price_snapshot_runs")
      .select(
        "snapshot_date,status,attempts,product_count,mapped_count,bytes_raw,bytes_stored,error,started_at,finished_at",
      )
      .order("snapshot_date", { ascending: false })
      .limit(7),
    supabase
      .from("cardmarket_product_map")
      .select("product_id,card_id,tcgdex_id,confidence,updated_at")
      .or("confidence.is.null,confidence.lt.0.9")
      .order("confidence", { ascending: true, nullsFirst: true })
      .limit(20),
    supabase
      .from("audit_logs")
      .select("id,action,entity_type,created_at,admin_user_id,target_user_id")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  for (const res of [usersRes, subsRes, runsRes, mapRes, auditRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  // deno-lint-ignore no-explicit-any
  const subsByUser = new Map<string, any>();
  const subAggregates = new Map<string, number>();
  for (const sub of subsRes.data ?? []) {
    if (sub.user_id && !subsByUser.has(sub.user_id)) {
      subsByUser.set(sub.user_id, sub);
    }
    const key = `${sub.plan_type}|${sub.status}`;
    subAggregates.set(key, (subAggregates.get(key) ?? 0) + 1);
  }

  const { count: mapTotal } = await supabase
    .from("cardmarket_product_map")
    .select("product_id", { count: "exact", head: true });
  const { count: mapDoubtful } = await supabase
    .from("cardmarket_product_map")
    .select("product_id", { count: "exact", head: true })
    .or("confidence.is.null,confidence.lt.0.9");

  return {
    users: (usersRes.data ?? []).map((u: Record<string, unknown>) => {
      const sub = subsByUser.get(u.id as string);
      return {
        id: u.id,
        emailMasked: maskEmail(u.email as string),
        fullName: u.full_name,
        level: u.level ?? "aprendiz",
        isAdmin: u.is_admin === true,
        isActive: u.is_active !== false,
        lastLoginAt: u.last_login_at,
        loginCount: u.login_count ?? 0,
        createdAt: u.created_at,
        planType: sub?.plan_type ?? null,
        subscriptionStatus: sub?.status ?? null,
        stripeSubscriptionMasked: maskStripeId(sub?.stripe_subscription_id),
      };
    }),
    subscriptionsByPlanStatus: [...subAggregates.entries()].map(
      ([key, count]) => {
        const [planType, status] = key.split("|");
        return { planType, status, count };
      },
    ),
    snapshotRuns: runsRes.data ?? [],
    mapping: {
      total: mapTotal ?? 0,
      doubtful: mapDoubtful ?? 0,
      queue: mapRes.data ?? [],
    },
    auditRecent: (auditRes.data ?? []).map((a: Record<string, unknown>) => ({
      id: a.id,
      action: a.action,
      entityType: a.entity_type,
      createdAt: a.created_at,
      adminIdShort: a.admin_user_id
        ? String(a.admin_user_id).slice(0, 8)
        : null,
      targetIdShort: a.target_user_id
        ? String(a.target_user_id).slice(0, 8)
        : null,
    })),
  };
}

async function ping(
  url: string,
  init: RequestInit,
  timeoutMs = 5000,
): Promise<{ ok: boolean; status: number | null; latencyMs: number }> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    // No necesitamos el cuerpo; cancelarlo evita descargar payloads grandes.
    await res.body?.cancel().catch(() => undefined);
    return { ok: res.ok, status: res.status, latencyMs: Date.now() - start };
  } catch {
    return { ok: false, status: null, latencyMs: Date.now() - start };
  }
}

async function health() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const apiKey = Deno.env.get("POKEMON_TCG_API_KEY") ?? "";

  const [pokemontcg, tcgdex, ...edge] = await Promise.all([
    ping("https://api.pokemontcg.io/v2/sets?pageSize=1", {
      headers: apiKey ? { "X-Api-Key": apiKey } : {},
    }),
    ping("https://api.tcgdex.net/v2/en/cards/base1-4", {}),
    // OPTIONS es preflight: no ejecuta la lógica de la función en las
    // que lo tratan (pokemon/contact/initialize-user/create-stripe-checkout).
    // En stripe-webhook/snapshot-cardmarket un OPTIONS sin firma/secreto
    // se rechaza sin efectos; un 404 sí indicaría "no desplegada".
    ...EDGE_FUNCTIONS.map((slug) =>
      ping(`${supabaseUrl}/functions/v1/${slug}`, { method: "OPTIONS" })
        .then((r) => ({ slug, ...r, deployed: r.status !== 404 && r.status !== null }))
    ),
  ]);

  return { pokemontcg, tcgdex, edgeFunctions: edge, checkedAt: new Date().toISOString() };
}

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, cors);
  }

  const caller = await getAuthenticatedUser(req);
  if (!caller) return jsonResponse({ error: "unauthorized" }, 401, cors);

  const supabase = serviceClient();
  // getAuthenticatedUser ya lee is_admin; aquí exigimos también is_active
  // (mismo criterio que is_current_user_admin() en RLS).
  const { data: callerRow } = await supabase
    .from("users")
    .select("is_admin,is_active")
    .eq("id", caller.id)
    .single();
  if (callerRow?.is_admin !== true || callerRow?.is_active === false) {
    return jsonResponse({ error: "forbidden" }, 403, cors);
  }

  let body: AdminRequest;
  try {
    body = (await req.json()) as AdminRequest;
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400, cors);
  }

  try {
    switch (body.action) {
      case "overview": {
        const search = typeof body.search === "string"
          ? body.search.trim().slice(0, 80)
          : "";
        return jsonResponse(await overview(supabase, search), 200, cors);
      }
      case "health":
        return jsonResponse(await health(), 200, cors);
      case "set_user_active":
      case "set_user_level": {
        if (body.confirm !== true) {
          return jsonResponse({ error: "confirmation_required" }, 400, cors);
        }
        if (!body.userId) {
          return jsonResponse({ error: "user_id_required" }, 400, cors);
        }
        const { data: target, error: targetError } = await supabase
          .from("users")
          .select("id,level,is_admin,is_active")
          .eq("id", body.userId)
          .single();
        if (targetError || !target) {
          return jsonResponse({ error: "user_not_found" }, 404, cors);
        }

        if (body.action === "set_user_active") {
          if (typeof body.isActive !== "boolean") {
            return jsonResponse({ error: "is_active_required" }, 400, cors);
          }
          if (!body.isActive && (target.is_admin === true || target.id === caller.id)) {
            // Desactivar un admin (o a uno mismo) se hace por SQL a
            // conciencia, no desde el panel: evita quedarse fuera.
            return jsonResponse({ error: "cannot_deactivate_admin" }, 400, cors);
          }
          const { error } = await supabase
            .from("users")
            .update({ is_active: body.isActive, updated_at: new Date().toISOString() })
            .eq("id", target.id);
          if (error) throw new Error(error.message);
          await audit(
            supabase,
            caller.id,
            target.id,
            body.isActive ? "admin.user.activate" : "admin.user.deactivate",
            { is_active: target.is_active },
            { is_active: body.isActive },
          );
          return jsonResponse({ ok: true }, 200, cors);
        }

        const level = body.level as Level;
        if (!LEVELS.includes(level)) {
          return jsonResponse({ error: "invalid_level" }, 400, cors);
        }
        const { error } = await supabase
          .from("users")
          .update({ level, updated_at: new Date().toISOString() })
          .eq("id", target.id);
        if (error) throw new Error(error.message);
        await audit(
          supabase,
          caller.id,
          target.id,
          "admin.user.set_level",
          { level: target.level },
          { level },
        );
        return jsonResponse({ ok: true }, 200, cors);
      }
      default:
        return jsonResponse({ error: "unknown_action" }, 400, cors);
    }
  } catch (err) {
    console.error("admin function error:", err instanceof Error ? err.message : err);
    return jsonResponse({ error: "internal_error" }, 500, cors);
  }
});
