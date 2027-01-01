import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  BellRing,
  BookOpen,
  Check,
  Euro,
  Languages,
  ListChecks,
  MonitorSmartphone,
  Search,
  ShoppingBasket,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "../../supabase/auth";
import { getBlogPosts, formatBlogDate } from "@/lib/blog";
import { useSeo } from "@/lib/seo";

// Home europea (fase B): propuesta «completa tus sets en EUR».
// Sin arte oficial ni logos de Pokémon; el panel del hero es un ejemplo
// ilustrativo etiquetado como tal, no datos reales de ninguna colección.

interface FeatureItem {
  title: string;
  description: string;
}
interface FaqItem {
  question: string;
  answer: string;
}

const FEATURE_ICONS = [
  ListChecks,
  ShoppingBasket,
  TrendingUp,
  Languages,
  BellRing,
  MonitorSmartphone,
];

// Precios vigentes en src/lib/stripe.ts (0/5/10 €). Si cambian allí,
// hay que cambiarlos aquí: la home no lee Stripe para no acoplar la
// presentación a la lógica de pagos.
const PLANS = [
  { key: "aprendiz", price: 0, popular: false },
  { key: "entrenador", price: 5, popular: true },
  { key: "maestro", price: 10, popular: false },
] as const;

export default function LandingPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const features = t("landing.features.items", {
    returnObjects: true,
  }) as FeatureItem[];
  const steps = t("landing.how.steps", {
    returnObjects: true,
  }) as FeatureItem[];
  const faqs = t("landing.faq.items", { returnObjects: true }) as FaqItem[];
  const latestPosts = getBlogPosts().slice(0, 3);

  useSeo({
    title: t("landing.seoTitle"),
    description: t("landing.seoDescription"),
    path: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "PokéCollector",
      description: t("landing.seoDescription"),
      url: `${window.location.origin}/`,
      inLanguage: ["es", "en"],
    },
  });

  const primaryCta = user
    ? { to: "/dashboard", label: t("landing.hero.ctaDashboard") }
    : { to: "/signup", label: t("landing.hero.ctaPrimary") };

  return (
    <div className="w-full">
      {/* Hero */}
      <section className="bg-gradient-to-b from-blue-50 via-white to-white">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-2 lg:px-8">
          <div>
            <Badge className="border-none bg-amber-200 text-amber-950 hover:bg-amber-200">
              {t("landing.hero.badge")}
            </Badge>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-slate-950 md:text-6xl">
              {t("landing.hero.title")}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-700 md:text-xl">
              {t("landing.hero.subtitle")}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="px-7 py-6 text-base">
                <Link to={primaryCta.to}>
                  {primaryCta.label}
                  <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-slate-300 bg-white px-7 py-6 text-base text-slate-900 hover:border-blue-900 hover:text-blue-900"
              >
                <Link to="/pricing">{t("landing.hero.ctaSecondary")}</Link>
              </Button>
            </div>
            <p className="mt-5 text-sm leading-relaxed text-slate-600">
              {t("landing.hero.note")}
            </p>
          </div>

          {/* Panel ilustrativo, sin arte oficial */}
          <div
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-blue-950/5 md:p-8"
            role="img"
            aria-label={t("landing.hero.mockTitle")}
          >
            <div className="flex items-center justify-between gap-4">
              <p className="font-semibold text-slate-950">
                {t("landing.hero.mockSet")}
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-950">
                <Euro className="h-4 w-4" aria-hidden="true" />
                EUR
              </span>
            </div>
            <div className="mt-6">
              <div className="flex items-baseline justify-between">
                <p className="text-3xl font-bold text-slate-950">
                  {t("landing.hero.mockProgress")}
                </p>
                <p className="text-sm font-medium text-slate-600">
                  {t("landing.hero.mockMissing")}
                </p>
              </div>
              <div
                className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200"
                aria-hidden="true"
              >
                <div className="h-full w-[78%] rounded-full bg-blue-900" />
              </div>
            </div>
            <ul className="mt-7 space-y-4 text-slate-800">
              {[
                t("landing.hero.mockCost"),
                t("landing.hero.mockWants"),
                t("landing.hero.mockSpanish"),
                t("landing.hero.mockAlert"),
              ].map((row) => (
                <li key={row} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="leading-relaxed">{row}</span>
                </li>
              ))}
            </ul>
            <p className="mt-7 border-t border-slate-200 pt-4 text-sm text-slate-600">
              {t("landing.hero.mockDisclaimer")}
            </p>
          </div>
        </div>
      </section>

      {/* Diferenciadores */}
      <section className="bg-white" aria-labelledby="landing-features">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <div className="max-w-3xl">
            <Badge
              variant="secondary"
              className="bg-blue-50 text-blue-950 hover:bg-blue-50"
            >
              {t("landing.features.badge")}
            </Badge>
            <h2
              id="landing-features"
              className="mt-4 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl"
            >
              {t("landing.features.title")}
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-700">
              {t("landing.features.subtitle")}
            </p>
          </div>
          <ul className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, index) => {
              const Icon = FEATURE_ICONS[index] ?? ListChecks;
              return (
                <li
                  key={feature.title}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-6"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-900 text-white">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-xl font-bold text-slate-950">
                    {feature.title}
                  </h3>
                  <p className="mt-2 leading-relaxed text-slate-700">
                    {feature.description}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="bg-blue-950 text-white" aria-labelledby="landing-how">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <Badge className="border-none bg-amber-400 text-blue-950 hover:bg-amber-400">
            {t("landing.how.badge")}
          </Badge>
          <h2
            id="landing-how"
            className="mt-4 text-3xl font-bold tracking-tight md:text-4xl"
          >
            {t("landing.how.title")}
          </h2>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <li
                key={step.title}
                className="rounded-2xl border border-white/15 bg-white/5 p-6"
              >
                <h3 className="text-xl font-bold">{step.title}</h3>
                <p className="mt-3 leading-relaxed text-blue-100">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Precios */}
      <section className="bg-white" aria-labelledby="landing-pricing">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <div className="max-w-3xl">
            <Badge
              variant="secondary"
              className="bg-blue-50 text-blue-950 hover:bg-blue-50"
            >
              {t("landing.pricing.badge")}
            </Badge>
            <h2
              id="landing-pricing"
              className="mt-4 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl"
            >
              {t("landing.pricing.title")}
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-700">
              {t("landing.pricing.subtitle")}
            </p>
          </div>
          <ul className="mt-12 grid gap-6 md:grid-cols-3">
            {PLANS.map((plan) => {
              const planFeatures = t(`plans.featuresList.${plan.key}`, {
                returnObjects: true,
              }) as string[];
              return (
                <li
                  key={plan.key}
                  className={`relative rounded-2xl border p-6 ${
                    plan.popular
                      ? "border-blue-900 bg-blue-50 shadow-lg shadow-blue-950/5"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  {plan.popular && (
                    <Badge className="absolute -top-3 left-6 border-none bg-amber-400 text-blue-950 hover:bg-amber-400">
                      {t("landing.pricing.popular")}
                    </Badge>
                  )}
                  <h3 className="text-xl font-bold text-slate-950">
                    {t(`plans.${plan.key}`)}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {t(`plans.descriptions.${plan.key}`)}
                  </p>
                  <p className="mt-5 text-4xl font-bold text-slate-950">
                    {plan.price === 0
                      ? t("landing.pricing.free")
                      : `${plan.price} €`}
                    {plan.price > 0 && (
                      <span className="text-base font-medium text-slate-600">
                        {t("landing.pricing.perMonth")}
                      </span>
                    )}
                  </p>
                  <ul className="mt-6 space-y-3 text-slate-800">
                    {planFeatures.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
          <div className="mt-10">
            <Button asChild size="lg" variant="outline">
              <Link to="/pricing">{t("landing.pricing.cta")}</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Blog */}
      {latestPosts.length > 0 && (
        <section className="bg-slate-50" aria-labelledby="landing-blog">
          <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-3xl">
                <Badge
                  variant="secondary"
                  className="bg-blue-50 text-blue-950 hover:bg-blue-50"
                >
                  {t("landing.blogTeaser.badge")}
                </Badge>
                <h2
                  id="landing-blog"
                  className="mt-4 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl"
                >
                  {t("landing.blogTeaser.title")}
                </h2>
                <p className="mt-4 text-lg leading-relaxed text-slate-700">
                  {t("landing.blogTeaser.subtitle")}
                </p>
              </div>
              <Button asChild variant="outline" className="bg-white">
                <Link to="/blog">
                  <BookOpen className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t("landing.blogTeaser.cta")}
                </Link>
              </Button>
            </div>
            <ul className="mt-10 grid gap-6 md:grid-cols-3">
              {latestPosts.map((post) => (
                <li key={post.slug}>
                  <article className="h-full rounded-2xl border border-slate-200 bg-white p-6">
                    <time
                      dateTime={post.date}
                      className="text-sm font-medium text-slate-600"
                    >
                      {formatBlogDate(post.date, i18n.language)}
                    </time>
                    <h3 className="mt-3 text-xl font-bold leading-snug text-slate-950">
                      <Link
                        to={`/blog/${post.slug}`}
                        className="hover:text-blue-900 hover:underline"
                      >
                        {post.title}
                      </Link>
                    </h3>
                    <p className="mt-2 leading-relaxed text-slate-700">
                      {post.description}
                    </p>
                  </article>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="bg-white" aria-labelledby="landing-faq">
        <div className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <Badge
            variant="secondary"
            className="bg-blue-50 text-blue-950 hover:bg-blue-50"
          >
            {t("landing.faq.badge")}
          </Badge>
          <h2
            id="landing-faq"
            className="mt-4 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl"
          >
            {t("landing.faq.title")}
          </h2>
          <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
            {faqs.map((faq) => (
              <details key={faq.question} className="group py-5">
                <summary className="cursor-pointer list-none text-lg font-semibold text-slate-950 marker:hidden hover:text-blue-900">
                  {faq.question}
                </summary>
                <p className="mt-3 leading-relaxed text-slate-700">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="bg-gradient-to-b from-white to-blue-50">
        <div className="mx-auto w-full max-w-4xl px-4 py-16 text-center sm:px-6 md:py-24 lg:px-8">
          <h2 className="text-3xl font-bold tracking-tight text-slate-950 md:text-4xl">
            {t("landing.cta.title")}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-slate-700">
            {t("landing.cta.subtitle")}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="px-7 py-6 text-base">
              <Link to={primaryCta.to}>{t("landing.cta.primary")}</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-slate-300 bg-white px-7 py-6 text-base text-slate-900 hover:border-blue-900 hover:text-blue-900"
            >
              <Link to="/search">
                <Search className="mr-2 h-5 w-5" aria-hidden="true" />
                {t("landing.cta.secondary")}
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
