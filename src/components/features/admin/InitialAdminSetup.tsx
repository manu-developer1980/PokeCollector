import React from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ShieldAlert } from "lucide-react";

/**
 * Ruta /admin-setup, DESACTIVADA a propósito (fase C).
 *
 * Antes cualquier usuario autenticado podía pulsar un botón que hacía
 * UPDATE users SET is_admin = true sobre su propia fila, y la RLS de
 * entonces lo permitía: escalada de privilegios para cualquiera que
 * se registrase. El primer admin se marca por SQL/dashboard:
 *
 *   update public.users set is_admin = true where email = 'tu@email';
 */
const InitialAdminSetup: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <ShieldAlert className="h-5 w-5 text-orange-500" />
            <span>
              {t("admin.ops.setupDisabledTitle", {
                defaultValue: "Configuración de admin desactivada",
              })}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <AlertDescription>
              {t("admin.ops.setupDisabledBody", {
                defaultValue:
                  "Por seguridad, los privilegios de administrador ya no se conceden desde la web. Márcalos en Supabase (SQL editor o tabla users) y entra en /admin.",
              })}
            </AlertDescription>
          </Alert>
          <code className="block text-xs bg-gray-100 rounded p-3 overflow-x-auto">
            update public.users set is_admin = true where email = 'tu@email';
          </code>
        </CardContent>
      </Card>
    </div>
  );
};

export default InitialAdminSetup;
