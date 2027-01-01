import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, CalendarDays, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatBlogDate, getBlogPosts } from "@/lib/blog";
import { useSeo } from "@/lib/seo";

export default function BlogPage() {
  const { t, i18n } = useTranslation();
  const posts = getBlogPosts();

  useSeo({
    title: t("blog.seoTitle"),
    description: t("blog.seoDescription"),
    path: "/blog",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Blog",
      name: t("blog.title"),
      description: t("blog.seoDescription"),
      url: `${window.location.origin}/blog`,
      blogPost: posts.map((post) => ({
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        datePublished: post.date,
        url: `${window.location.origin}/blog/${post.slug}`,
      })),
    },
  });

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 md:py-16 lg:px-8">
      <header className="max-w-3xl">
        <h1 className="text-4xl font-bold tracking-tight text-slate-950 md:text-5xl">
          {t("blog.title")}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-slate-700">
          {t("blog.subtitle")}
        </p>
        {i18n.language !== "es" && (
          <p className="mt-3 text-sm text-slate-600">{t("blog.languageNote")}</p>
        )}
      </header>

      {posts.length === 0 ? (
        <p className="mt-12 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-700">
          {t("blog.empty")}
        </p>
      ) : (
        <ul className="mt-12 grid gap-6 md:grid-cols-2">
          {posts.map((post) => (
            <li key={post.slug}>
              <article className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    <time dateTime={post.date}>
                      {formatBlogDate(post.date, i18n.language)}
                    </time>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="h-4 w-4" aria-hidden="true" />
                    {post.readingMinutes} {t("blog.minutes")}
                  </span>
                </div>
                <h2 className="mt-4 text-2xl font-bold leading-snug text-slate-950">
                  <Link
                    to={`/blog/${post.slug}`}
                    className="hover:text-blue-900 hover:underline"
                  >
                    {post.title}
                  </Link>
                </h2>
                <p className="mt-3 flex-1 leading-relaxed text-slate-700">
                  {post.description}
                </p>
                {post.tags.length > 0 && (
                  <ul
                    className="mt-4 flex flex-wrap gap-2"
                    aria-label={post.tags.join(", ")}
                  >
                    {post.tags.map((tag) => (
                      <li key={tag}>
                        <Badge
                          variant="secondary"
                          className="bg-blue-50 text-blue-900 hover:bg-blue-100"
                        >
                          {tag}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to={`/blog/${post.slug}`}
                  className="mt-6 inline-flex items-center gap-2 font-semibold text-blue-900 hover:underline"
                  aria-label={`${t("blog.readMore")}: ${post.title}`}
                >
                  {t("blog.readMore")}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
