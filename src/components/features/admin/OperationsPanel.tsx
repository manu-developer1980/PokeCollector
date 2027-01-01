import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "../../../../supabase/auth.tsx";
import {
  fetchAdminHealth,
  fetchAdminOverview,
  setUserActive,
  setUserLevel,
  type AdminHealth,
  type AdminLevel,
  type AdminOverview,
  type AdminOverviewUser,
} from "@/lib/adminApi";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Activity,
  ArrowLeft,
  CreditCard,
  Database,
  RefreshCw,
  Shield,
  Users,
} from "lucide-react";
import LoadingSpinner from "@/components/ui/LoaderSpinner";

const LEVELS: AdminLevel[] = ["aprendiz", "entrenador", "maestro"];

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatBytes(value: number | null): string {
  if (value === null || value === undefined) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Panel de operaciones admin (sustituye a las pestañas legacy con datos
 * mock). Todo viene de la Edge Function `admin`, que verifica
 * is_admin en servidor y enmascara emails/IDs de Stripe.
 */
const OperationsPanel: React.FC = () => {
  const { user } = useAuth();
  const { isAdmin, isLoading } = useAdmin();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const load = useCallback(
    async (term: string) => {
      setLoading(true);
      setError(null);
      try {
        setOverview(await fetchAdminOverview(term));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isLoading && isAdmin) void load("");
  }, [isLoading, isAdmin, load]);

  useEffect(() => {
    if (!isLoading && !isAdmin) navigate("/dashboard");
  }, [isLoading, isAdmin, navigate]);

  const runHealth = async () => {
    setHealthLoading(true);
    setError(null);
    try {
      setHealth(await fetchAdminHealth());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthLoading(false);
    }
  };

  const toggleActive = async (target: AdminOverviewUser) => {
    const next = !target.isActive;
    const message = next
      ? t("admin.ops.confirmActivate", {
          defaultValue: "¿Activar esta cuenta?",
        })
      : t("admin.ops.confirmDeactivate", {
          defaultValue:
            "¿Desactivar esta cuenta? No podrá usar el panel ni funciones de admin y quedará registrado en auditoría.",
        });
    if (!window.confirm(`${message}\n${target.emailMasked}`)) return;
    // Confirmación doble para la acción destructiva-ish (desactivar).
    if (!next && !window.confirm(t("admin.ops.confirmAgain", { defaultValue: "¿Seguro? Pulsa Aceptar para desactivar." }))) {
      return;
    }
    setBusyUserId(target.id);
    setError(null);
    try {
      await setUserActive(target.id, next);
      await load(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const changeLevel = async (target: AdminOverviewUser, level: AdminLevel) => {
    if (level === target.level) return;
    const ok = window.confirm(
      `${t("admin.ops.confirmLevel", {
        defaultValue:
          "Cambiar el nivel manual (users.level). Ojo: no cambia el plan de Stripe ni la suscripción.",
      })}\n${target.emailMasked}: ${target.level} → ${level}`,
    );
    if (!ok) return;
    setBusyUserId(target.id);
    setError(null);
    try {
      await setUserLevel(target.id, level);
      await load(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner message={t("admin.loading")} />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Alert variant="destructive" className="max-w-md">
          <Shield className="h-4 w-4" />
          <AlertDescription>{t("admin.unauthorized")}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const lastRun = overview?.snapshotRuns[0];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-16">
          <div className="flex items-center space-x-4">
            <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              {t("common.back", { defaultValue: "Volver" })}
            </Button>
            <h1 className="text-xl font-semibold flex items-center gap-2">
              <Shield className="h-6 w-6 text-red-600" />
              {t("admin.ops.title", { defaultValue: "Operaciones" })}
            </h1>
          </div>
          <span className="text-sm text-gray-500">{user?.email}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {error === "forbidden"
                ? t("admin.ops.forbidden", {
                    defaultValue:
                      "El servidor ha rechazado el acceso: tu cuenta no tiene is_admin activo en public.users.",
                  })
                : error}
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader><CardTitle className="text-sm flex gap-2"><Users className="h-4 w-4" />{t("admin.users")}</CardTitle></CardHeader>
            <CardContent className="text-2xl font-bold">{overview?.users.length ?? "—"}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm flex gap-2"><CreditCard className="h-4 w-4" />{t("admin.subscriptions")}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-1">
              {(overview?.subscriptionsByPlanStatus ?? []).map((row) => (
                <div key={`${row.planType}-${row.status}`} className="flex justify-between">
                  <span>{row.planType} · {row.status}</span>
                  <Badge variant="outline">{row.count}</Badge>
                </div>
              ))}
              {overview && overview.subscriptionsByPlanStatus.length === 0 && "—"}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm flex gap-2"><Database className="h-4 w-4" />{t("admin.ops.snapshots", { defaultValue: "Snapshots Cardmarket" })}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-1">
              {lastRun ? (
                <>
                  <div>{lastRun.snapshot_date} · <Badge variant={lastRun.status === "success" ? "default" : "destructive"}>{lastRun.status}</Badge></div>
                  <div>{t("admin.ops.products", { defaultValue: "Productos" })}: {lastRun.product_count ?? "—"}</div>
                  <div>{formatBytes(lastRun.bytes_stored)} {t("admin.ops.stored", { defaultValue: "almacenado" })}</div>
                  {lastRun.error && <div className="text-red-600">{lastRun.error}</div>}
                </>
              ) : "—"}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm flex gap-2"><Activity className="h-4 w-4" />{t("admin.ops.mapping", { defaultValue: "Mapeo Cardmarket" })}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-1">
              <div>{t("admin.ops.mapped", { defaultValue: "Mapeados" })}: {overview?.mapping.total ?? "—"}</div>
              <div>{t("admin.ops.doubtful", { defaultValue: "Dudosos (<0.9)" })}: {overview?.mapping.doubtful ?? "—"}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{t("admin.userManagement")}</span>
              <Button variant="outline" size="sm" onClick={() => void load(search)} disabled={loading}>
                <RefreshCw className="h-4 w-4 mr-2" />
                {t("admin.ops.refresh", { defaultValue: "Recargar" })}
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void load(search.trim());
              }}
            >
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("admin.ops.searchPlaceholder", {
                  defaultValue: "Buscar por email (se busca en servidor; se muestra enmascarado)",
                })}
              />
              <Button type="submit" disabled={loading}>
                {t("admin.ops.search", { defaultValue: "Buscar" })}
              </Button>
            </form>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin.ops.user", { defaultValue: "Usuario" })}</TableHead>
                    <TableHead>{t("admin.ops.level", { defaultValue: "Nivel" })}</TableHead>
                    <TableHead>{t("admin.ops.plan", { defaultValue: "Plan / estado" })}</TableHead>
                    <TableHead>{t("admin.lastLogin", { defaultValue: "Último login" })}</TableHead>
                    <TableHead>{t("admin.ops.active", { defaultValue: "Activo" })}</TableHead>
                    <TableHead>{t("admin.actions", { defaultValue: "Acciones" })}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(overview?.users ?? []).map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="font-medium">{u.fullName || "—"}</div>
                        <div className="text-xs text-gray-500">{u.emailMasked}</div>
                        {u.isAdmin && <Badge className="mt-1">admin</Badge>}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={LEVELS.includes(u.level as AdminLevel) ? u.level : "aprendiz"}
                          onValueChange={(value) => void changeLevel(u, value as AdminLevel)}
                          disabled={busyUserId === u.id}
                        >
                          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {LEVELS.map((level) => (
                              <SelectItem key={level} value={level}>{level}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-sm">
                        {u.planType ?? "—"}
                        {u.subscriptionStatus ? ` · ${u.subscriptionStatus}` : ""}
                        {u.stripeSubscriptionMasked && (
                          <div className="text-xs text-gray-500">Stripe {u.stripeSubscriptionMasked}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {formatDate(u.lastLoginAt)}
                        <div className="text-xs text-gray-500">{u.loginCount} logins</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.isActive ? "default" : "destructive"}>
                          {u.isActive
                            ? t("admin.ops.yes", { defaultValue: "Sí" })
                            : t("admin.ops.no", { defaultValue: "No" })}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyUserId === u.id || (u.isAdmin && u.isActive)}
                          title={u.isAdmin ? t("admin.ops.cannotDeactivateAdmin", { defaultValue: "Un admin no se desactiva desde el panel" }) : undefined}
                          onClick={() => void toggleActive(u)}
                        >
                          {u.isActive
                            ? t("admin.ops.deactivate", { defaultValue: "Desactivar" })
                            : t("admin.ops.activate", { defaultValue: "Activar" })}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-gray-500">
              {t("admin.ops.levelNote", {
                defaultValue:
                  "El nivel manual no cambia el plan de Stripe. Conceder/retirar admin y borrar usuarios se hace por SQL/dashboard, no desde aquí.",
              })}
            </p>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>{t("admin.ops.health", { defaultValue: "Salud de APIs y funciones" })}</span>
                <Button variant="outline" size="sm" onClick={() => void runHealth()} disabled={healthLoading}>
                  {healthLoading
                    ? t("admin.ops.checking", { defaultValue: "Comprobando…" })
                    : t("admin.ops.check", { defaultValue: "Comprobar" })}
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm space-y-2">
              {!health && (
                <p className="text-gray-500">
                  {t("admin.ops.healthHint", {
                    defaultValue: "Comprobación ligera bajo demanda (timeout 5 s), sin martillar las APIs.",
                  })}
                </p>
              )}
              {health && (
                <>
                  {([
                    ["pokemontcg.io", health.pokemontcg],
                    ["TCGdex", health.tcgdex],
                  ] as const).map(([name, check]) => (
                    <div key={name} className="flex justify-between">
                      <span>{name}</span>
                      <Badge variant={check.ok ? "default" : "destructive"}>
                        {check.status ?? "timeout"} · {check.latencyMs} ms
                      </Badge>
                    </div>
                  ))}
                  {health.edgeFunctions.map((fn) => (
                    <div key={fn.slug} className="flex justify-between">
                      <span className="font-mono text-xs">{fn.slug}</span>
                      <Badge variant={fn.deployed ? "outline" : "destructive"}>
                        {fn.deployed
                          ? t("admin.ops.deployed", { defaultValue: "desplegada" })
                          : t("admin.ops.notDeployed", { defaultValue: "no responde" })}
                        {fn.status ? ` · ${fn.status}` : ""}
                      </Badge>
                    </div>
                  ))}
                  <p className="text-xs text-gray-500">{formatDate(health.checkedAt)}</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("admin.ops.snapshotHistory", { defaultValue: "Últimos snapshots" })}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-2">
              {(overview?.snapshotRuns ?? []).map((run) => (
                <div key={run.snapshot_date} className="flex justify-between gap-2">
                  <span>{run.snapshot_date}</span>
                  <span>{run.product_count ?? "—"} prod · {formatBytes(run.bytes_stored)}</span>
                  <Badge variant={run.status === "success" ? "default" : "destructive"}>{run.status}</Badge>
                </div>
              ))}
              {overview && overview.snapshotRuns.length === 0 && "—"}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("admin.ops.mappingQueue", { defaultValue: "Cola de mapeo dudoso" })}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-2">
              {overview && overview.mapping.total === 0 && (
                <p className="text-gray-500">
                  {t("admin.ops.mappingEmpty", {
                    defaultValue: "Aún no hay mapeos (cardmarket_product_map vacía).",
                  })}
                </p>
              )}
              {(overview?.mapping.queue ?? []).map((row) => (
                <div key={row.product_id} className="flex justify-between gap-2">
                  <span className="font-mono text-xs">
                    {row.product_id} → {row.card_id ?? row.tcgdex_id ?? "—"}
                  </span>
                  <Badge variant="outline">{row.confidence ?? "sin confianza"}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("admin.auditLogs.title")}</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-2">
              {(overview?.auditRecent ?? []).map((log) => (
                <div key={log.id} className="flex justify-between gap-2">
                  <span className="font-mono text-xs">{log.action}</span>
                  <span className="text-xs text-gray-500">{formatDate(log.createdAt)}</span>
                </div>
              ))}
              {overview && overview.auditRecent.length === 0 && "—"}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default OperationsPanel;
