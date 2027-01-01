import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarDays, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Markdown from "@/components/blog/Markdown";
import { formatBlogDate, getBlogPost } from "@/lib/blog";
import { useSeo } from "@/lib/seo";

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const post = getBlogPost(slug);

  useSeo({
    title: post ? `${post.title} | PokéCollector` : t("blog.seoTitle"),
    description: post?.description ?? t("blog.seoDescription"),
    path: post ? `/blog/${post.slug}` : "/blog",
    type: "article",
    publishedTime: post?.date,
    modifiedTime: post?.updated ?? post?.date,
    jsonLd: post
      ? {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: post.title,
          description: post.description,
          datePublished: post.date,
          dateModified: post.updated ?? post.date,
          inLanguage: post.lang,
          author: { "@type": "Organization", name: "PokéCollector" },
          publisher: { "@type": "Organization", name: "PokéCollector" },
          mainEntityOfPage: `${window.location.origin}/blog/${post.slug}`,
        }
      : undefined,
  });

  if (!post) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-3xl font-bold text-slate-950">
          {t("blog.notFoundTitle")}
        </h1>
        <p className="mt-4 leading-relaxed text-slate-700">
          {t("blog.notFoundBody")}
        </p>
        <Button asChild className="mt-8">
          <Link to="/blog">{t("blog.backToBlog")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 md:py-16">
      <Link
        to="/blog"
        className="inline-flex items-center gap-2 font-semibold text-blue-900 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t("blog.backToBlog")}
      </Link>

      <article className="mt-8">
        <header>
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-slate-950 md:text-5xl">
            {post.title}
          </h1>
          <p className="mt-5 text-xl leading-relaxed text-slate-700">
            {post.description}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-200 py-4 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              {t("blog.publishedOn")}{" "}
              <time dateTime={post.date}>
                {formatBlogDate(post.date, i18n.language)}
              </time>
            </span>
            {post.updated && post.updated !== post.date && (
              <span>
                {t("blog.updatedOn")}{" "}
                <time dateTime={post.updated}>
                  {formatBlogDate(post.updated, i18n.language)}
                </time>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              {post.readingMinutes} {t("blog.minutes")}
            </span>
          </div>
          {post.tags.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2">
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
        </header>

        <div className="mt-10">
          <Markdown source={post.body} />
        </div>
      </article>

      <aside className="mt-14 rounded-2xl bg-blue-950 p-8 text-white">
        <h2 className="text-2xl font-bold">{t("blog.ctaTitle")}</h2>
        <p className="mt-3 leading-relaxed text-blue-100">{t("blog.ctaBody")}</p>
        <Button
          asChild
          size="lg"
          className="mt-6 bg-amber-400 font-semibold text-blue-950 hover:bg-amber-300"
        >
          <Link to="/signup">{t("blog.ctaButton")}</Link>
        </Button>
      </aside>
    </div>
  );
}
