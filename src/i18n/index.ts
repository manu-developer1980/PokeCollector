import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import enTranslation from "./locales/en.json";
import esTranslation from "./locales/es.json";
import { landingBlogEn, landingBlogEs } from "./landingBlog";

// Los textos de home/blog (fase B) viven en landingBlog.ts y se fusionan
// sobre los JSON existentes para no reescribirlos enteros.
type Translation = typeof esTranslation;
type LandingBlog = typeof landingBlogEs;

function withLandingBlog(base: Translation, extra: LandingBlog) {
  return {
    ...base,
    common: { ...base.common, ...extra.common },
    navigation: { ...base.navigation, ...extra.navigation },
    landing: { ...base.landing, ...extra.landing },
    blog: extra.blog,
  };
}

i18next
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: withLandingBlog(
          enTranslation as unknown as Translation,
          landingBlogEn,
        ),
      },
      es: {
        translation: withLandingBlog(esTranslation, landingBlogEs),
      },
    },
    fallbackLng: "es",
    detection: {
      order: ["navigator", "htmlTag", "localStorage"],
      caches: ["localStorage"],
    },
    interpolation: {
      escapeValue: false,
    },
    returnObjects: true,
  });

export default i18next;
