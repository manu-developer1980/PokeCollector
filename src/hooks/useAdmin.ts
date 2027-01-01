import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../supabase/auth";
import { supabase } from "../../supabase/supabase";
import {
  fetchAdminOverview,
  setUserActive,
  setUserLevel,
  type AdminLevel,
} from "@/lib/adminApi";

export interface AdminUser {
  id: string;
  /** Email enmascarado: el completo ya no sale del servidor. */
  email: string;
  full_name: string | null;
  is_admin: boolean;
  level?: string;
  last_login_at: string | null;
  login_count: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserStatistics {
  user_id: string;
  total_cards: number;
  total_collections: number;
  total_wishlist_items: number;
  last_activity_at: string | null;
  registration_completed_at: string | null;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  admin_user_id: string | null;
  target_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: unknown;
  new_values: unknown;
  metadata: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface SubscriptionOverride {
  id: string;
  user_id: string;
  admin_user_id: string | null;
  override_type: string;
  original_value: string | null;
  override_value: string | null;
  reason: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Estado admin SOLO desde public.users (is_admin + is_active).
 * Antes había emails hardcodeados en el front que concedían acceso al
 * panel aunque is_admin fuese false: eliminado. El permiso real lo
 * verifican RLS y la Edge Function `admin` en servidor; esto es solo
 * para mostrar/ocultar UI.
 */
export const useAdmin = () => {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    const checkAdminStatus = async () => {
      if (!user) {
        if (!cancelled) {
          setIsAdmin(false);
          setIsLoading(false);
        }
        return;
      }
      try {
        const { data, error: queryError } = await supabase
          .from("users")
          .select("is_admin,is_active")
          .eq("id", user.id)
          .single();
        if (cancelled) return;
        if (queryError) {
          setError(queryError);
          setIsAdmin(false);
        } else {
          setIsAdmin(data?.is_admin === true && data?.is_active !== false);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setIsAdmin(false);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    checkAdminStatus();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const getUsers = useCallback(
    async (
      page: number = 1,
      limit: number = 20,
      search?: string,
      filters?: { is_admin?: boolean; is_active?: boolean; status?: string },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ): Promise<{ users: any[]; total: number; page: number; limit: number; totalPages: number }> => {
      const overview = await fetchAdminOverview(search ?? "");
      let users = overview.users.map((u) => ({
        id: u.id,
        email: u.emailMasked,
        full_name: u.fullName,
        is_admin: u.isAdmin,
        level: u.level,
        is_active: u.isActive,
        last_login_at: u.lastLoginAt,
        login_count: u.loginCount,
        notes: null as string | null,
        created_at: u.createdAt,
        updated_at: u.createdAt,
        subscriptions: u.subscriptionStatus
          ? [{ status: u.subscriptionStatus, plan_type: u.planType }]
          : [],
      }));
      if (filters?.is_admin !== undefined) {
        users = users.filter((u) => u.is_admin === filters.is_admin);
      }
      if (filters?.is_active !== undefined) {
        users = users.filter((u) => u.is_active === filters.is_active);
      }
      if (filters?.status) {
        users = users.filter((u) =>
          u.subscriptions.some((s) => s.status === filters.status),
        );
      }
      const total = users.length;
      const start = (page - 1) * limit;
      return {
        users: users.slice(start, start + limit),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    },
    [],
  );

  const getUserById = useCallback(async (userId: string) => {
    const overview = await fetchAdminOverview("");
    const found = overview.users.find((u) => u.id === userId);
    if (!found) throw new Error("user_not_found");
    return {
      id: found.id,
      email: found.emailMasked,
      full_name: found.fullName,
      is_admin: found.isAdmin,
      level: found.level,
      is_active: found.isActive,
      last_login_at: found.lastLoginAt,
      login_count: found.loginCount,
      created_at: found.createdAt,
    };
  }, []);

  /**
   * Solo acciones seguras del panel (activar/desactivar y nivel
   * manual), vía Edge Function auditada. Cambiar is_admin u otros
   * campos desde el front ya no es posible a propósito.
   */
  const updateUser = useCallback(
    async (userId: string, updates: Partial<AdminUser>) => {
      const allowed = new Set(["is_active", "level", "updated_at"]);
      const rejected = Object.keys(updates).filter((k) => !allowed.has(k));
      if (rejected.length > 0) {
        throw new Error(
          `Campos no editables desde el panel: ${rejected.join(", ")}. ` +
            "is_admin se gestiona por SQL/dashboard.",
        );
      }
      if (updates.is_active !== undefined) {
        await setUserActive(userId, updates.is_active);
      }
      if (updates.level !== undefined) {
        await setUserLevel(userId, updates.level as AdminLevel);
      }
      return getUserById(userId);
    },
    [getUserById],
  );

  /**
   * Borrado desactivado: la Edge Function delete-user desplegada no
   * está en el repo y no se puede verificar su chequeo admin.
   */
  const deleteUser = useCallback(async (_userId: string, _reason?: string) => {
    throw new Error(
      "Borrado de usuarios desactivado desde el panel (ver PR fase C). " +
        "Desactiva la cuenta o bórrala manualmente desde Supabase.",
    );
  }, []);

  const logAdminAction = useCallback(
    async (
      _adminUserId: string,
      targetUserId: string | null,
      action: string,
      entityType: string,
      entityId?: string | null,
      oldValues?: unknown,
      newValues?: unknown,
      metadata?: unknown,
    ) => {
      // La RPC fuerza admin_user_id = auth.uid() en servidor.
      const { error: rpcError } = await supabase.rpc("log_admin_action", {
        admin_user_id: user?.id ?? null,
        target_user_id: targetUserId,
        action_type: action,
        resource_type: entityType,
        resource_id: entityId ?? null,
        old_values: (oldValues ?? null) as never,
        new_values: (newValues ?? null) as never,
        metadata: (metadata ?? null) as never,
      });
      if (rpcError) throw rpcError;
      return true;
    },
    [user],
  );

  const getAuditLogs = useCallback(
    async (
      page: number = 1,
      limit: number = 50,
      filters?: {
        admin_user_id?: string;
        target_user_id?: string;
        action?: string;
        entity_type?: string;
        date_from?: string;
        date_to?: string;
      },
    ) => {
      // Lectura directa: RLS solo deja ver audit_logs a admins.
      let query = supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * limit, page * limit - 1);
      if (filters?.admin_user_id) query = query.eq("admin_user_id", filters.admin_user_id);
      if (filters?.target_user_id) query = query.eq("target_user_id", filters.target_user_id);
      if (filters?.action) query = query.eq("action", filters.action);
      if (filters?.entity_type) query = query.eq("entity_type", filters.entity_type);
      if (filters?.date_from) query = query.gte("created_at", filters.date_from);
      if (filters?.date_to) query = query.lte("created_at", filters.date_to);
      const { data, error: queryError, count } = await query;
      if (queryError) throw queryError;
      const total = count ?? 0;
      return {
        logs: (data ?? []) as unknown as AuditLog[],
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    },
    [],
  );

  return {
    isAdmin,
    isLoading,
    error,
    getUsers,
    getUserById,
    updateUser,
    deleteUser,
    logAdminAction,
    getAuditLogs,
  };
};
