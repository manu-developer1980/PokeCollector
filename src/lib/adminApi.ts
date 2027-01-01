import { supabase } from "../../supabase/supabase";

/**
 * Cliente tipado de la Edge Function `admin`.
 * El servidor verifica JWT + is_admin + is_active y devuelve los datos
 * ya enmascarados (emails y IDs de Stripe nunca llegan completos).
 */

export type AdminLevel = "aprendiz" | "entrenador" | "maestro";

export interface AdminOverviewUser {
  id: string;
  emailMasked: string;
  fullName: string | null;
  level: string;
  isAdmin: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  loginCount: number;
  createdAt: string;
  planType: string | null;
  subscriptionStatus: string | null;
  stripeSubscriptionMasked: string | null;
}

export interface AdminSnapshotRun {
  snapshot_date: string;
  status: string;
  attempts: number;
  product_count: number | null;
  mapped_count: number | null;
  bytes_raw: number | null;
  bytes_stored: number | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface AdminMappingRow {
  product_id: number;
  card_id: string | null;
  tcgdex_id: string | null;
  confidence: number | null;
  updated_at: string;
}

export interface AdminOverview {
  users: AdminOverviewUser[];
  subscriptionsByPlanStatus: Array<{
    planType: string;
    status: string;
    count: number;
  }>;
  snapshotRuns: AdminSnapshotRun[];
  mapping: { total: number; doubtful: number; queue: AdminMappingRow[] };
  auditRecent: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    adminIdShort: string | null;
    targetIdShort: string | null;
  }>;
}

export interface AdminHealthCheck {
  ok: boolean;
  status: number | null;
  latencyMs: number;
}

export interface AdminHealth {
  pokemontcg: AdminHealthCheck;
  tcgdex: AdminHealthCheck;
  edgeFunctions: Array<AdminHealthCheck & { slug: string; deployed: boolean }>;
  checkedAt: string;
}

async function invokeAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin", { body });
  if (error) {
    // functions.invoke no expone el cuerpo en error.message; intentamos
    // leer el código de error que devuelve la función (forbidden, etc.).
    let code = error.message;
    const context = (error as { context?: Response }).context;
    if (context) {
      try {
        const parsed = (await context.clone().json()) as { error?: string };
        if (parsed.error) code = parsed.error;
      } catch {
        // cuerpo no JSON: se queda el mensaje genérico
      }
    }
    throw new Error(code);
  }
  return data as T;
}

export function fetchAdminOverview(search = ""): Promise<AdminOverview> {
  return invokeAdmin<AdminOverview>({ action: "overview", search });
}

export function fetchAdminHealth(): Promise<AdminHealth> {
  return invokeAdmin<AdminHealth>({ action: "health" });
}

export function setUserActive(userId: string, isActive: boolean): Promise<{ ok: true }> {
  return invokeAdmin({ action: "set_user_active", userId, isActive, confirm: true });
}

export function setUserLevel(userId: string, level: AdminLevel): Promise<{ ok: true }> {
  return invokeAdmin({ action: "set_user_level", userId, level, confirm: true });
}
