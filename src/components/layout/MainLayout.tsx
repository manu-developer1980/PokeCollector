import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import MainHeader from "./MainHeader";
import Footer from "../../pages/Footer";

export default function MainLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-blue-950 focus:px-4 focus:py-2 focus:font-semibold focus:text-white"
      >
        {t("common.skipToContent")}
      </a>
      <MainHeader />
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
  );
}
