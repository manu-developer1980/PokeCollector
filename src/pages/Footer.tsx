import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";
import footerEs from "../i18n/locales/footer/es.json";
import footerEn from "../i18n/locales/footer/en.json";
import { useCookieConsent } from "@/hooks/useCookieConsent";

// Footer fase B: marca neutra, enlaces a blog/precios/búsqueda y
// disclaimer de no afiliación siempre visible.
export default function Footer() {
  const { t, i18n } = useTranslation();
  const { openPreferences } = useCookieConsent();
  const footer = i18n.language === "es" ? footerEs : footerEn;

  const linkClass =
    "text-slate-700 transition-colors hover:text-blue-950 hover:underline";

  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link
              to="/"
              className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-950"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-950 text-amber-400">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </span>
              PokéCollector
            </Link>
            <p className="mt-4 leading-relaxed text-slate-700">
              {footer.description}
            </p>
          </div>

          <nav aria-label={footer.resources.title}>
            <h2 className="text-base font-bold text-slate-950">
              {footer.resources.title}
            </h2>
            <ul className="mt-4 space-y-3">
              <li>
                <Link to="/blog" className={linkClass}>
                  {footer.resources.blog}
                </Link>
              </li>
              <li>
                <Link to="/search" className={linkClass}>
                  {footer.features.cardSearch}
                </Link>
              </li>
              <li>
                <Link to="/pricing" className={linkClass}>
                  {t("navigation.pricing")}
                </Link>
              </li>
              <li>
                <Link to="/rules" className={linkClass}>
                  {footer.resources.rules}
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label={footer.company.title}>
            <h2 className="text-base font-bold text-slate-950">
              {footer.company.title}
            </h2>
            <ul className="mt-4 space-y-3">
              <li>
                <Link to="/contact" className={linkClass}>
                  {footer.company.contact}
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy" className={linkClass}>
                  {footer.company.privacy}
                </Link>
              </li>
              <li>
                <Link to="/cookie-policy" className={linkClass}>
                  {footer.company.cookiePolicy}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openPreferences}
                  className={`${linkClass} text-left`}
                >
                  {footer.company.manageCookies}
                </button>
              </li>
              <li>
                <Link to="/terms-of-service" className={linkClass}>
                  {footer.company.terms}
                </Link>
              </li>
              <li>
                <Link to="/legal-notice" className={linkClass}>
                  {footer.company.legalNotice}
                </Link>
              </li>
            </ul>
          </nav>

          <div>
            <h2 className="text-base font-bold text-slate-950">
              {footer.features.title}
            </h2>
            <ul className="mt-4 space-y-3">
              <li>
                <Link to="/dashboard" className={linkClass}>
                  {footer.features.collectionManagement}
                </Link>
              </li>
              <li>
                <Link to="/dashboard" className={linkClass}>
                  {footer.features.wishlist}
                </Link>
              </li>
              <li>
                <Link to="/signup" className={linkClass}>
                  {t("auth.signup")}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t border-slate-200 pt-8 text-sm text-slate-600">
          <p>
            © {new Date().getFullYear()} PokéCollector. {footer.copyright}
          </p>
          <p className="mt-2 leading-relaxed">{footer.disclaimer}</p>
        </div>
      </div>
    </footer>
  );
}
