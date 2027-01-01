import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Layers, LogOut, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "../../../supabase/auth";
import { useAdmin } from "@/hooks/useAdmin";
import LanguageSwitcher from "../common/LanguageSwitcher";

// Cabecera fase B: marca neutra (sin arte oficial), navegación pública
// visible (buscar/precios/blog) y acciones de cuenta con texto, no solo
// iconos. La navegación interna del dashboard sigue en su sidebar.
interface MainHeaderProps {
  // Compatibilidad: el dashboard lo sigue pasando. La navegación pública
  // se muestra siempre; la interna vive en la sidebar del dashboard.
  showNavigation?: boolean;
}

export default function MainHeader(_props: MainHeaderProps = {}) {
  const { user, signOut } = useAuth();
  const { isAdmin } = useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate("/");
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
    }
  };

  const navItems = [
    { to: "/search", label: t("navigation.search") },
    { to: "/pricing", label: t("navigation.pricing") },
    { to: "/blog", label: t("navigation.blog") },
  ];

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-slate-100 hover:text-blue-950 ${
      isActive ? "text-blue-950 underline underline-offset-4" : "text-slate-700"
    }`;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <Link
          to={user ? "/dashboard" : "/"}
          className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-950"
          aria-label={`PokéCollector — ${t("navigation.home")}`}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-950 text-amber-400">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </span>
          PokéCollector
        </Link>

        <nav
          aria-label={t("navigation.mainNav")}
          className="order-3 flex w-full items-center gap-1 sm:order-none sm:w-auto"
        >
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className={navLinkClass}>
              {item.label}
            </NavLink>
          ))}
          {user && (
            <NavLink to="/dashboard" className={navLinkClass}>
              {t("navigation.dashboard")}
            </NavLink>
          )}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <LanguageSwitcher />
          {!user && location.pathname !== "/login" && (
            <Button asChild variant="ghost" className="text-slate-800">
              <Link to="/login">{t("auth.login")}</Link>
            </Button>
          )}
          {!user && location.pathname !== "/signup" && (
            <Button asChild>
              <Link to="/signup">{t("auth.signup")}</Link>
            </Button>
          )}
          {user && isAdmin && (
            <Button
              variant="outline"
              onClick={() => navigate("/management-zone")}
              size="icon"
              aria-label="Zona de Gestión"
              title="Zona de Gestión"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {user && (
            <Button
              variant="outline"
              onClick={handleSignOut}
              size="icon"
              aria-label={t("auth.logout")}
              title={t("auth.logout")}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
