import { useEffect } from "react";

export interface SeoOptions {
  title: string;
  description: string;
  /** Ruta canónica, p. ej. "/blog/mi-articulo". Por defecto, la actual. */
  path?: string;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  /** Objeto JSON-LD (Article, WebSite…) que se inyecta y se retira al salir. */
  jsonLd?: Record<string, unknown>;
}

function upsertMeta(
  selector: string,
  create: () => HTMLMetaElement,
  content: string,
): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function metaByName(name: string, content: string): void {
  upsertMeta(
    `meta[name="${name}"]`,
    () => {
      const el = document.createElement("meta");
      el.setAttribute("name", name);
      return el;
    },
    content,
  );
}

function metaByProperty(property: string, content: string): void {
  upsertMeta(
    `meta[property="${property}"]`,
    () => {
      const el = document.createElement("meta");
      el.setAttribute("property", property);
      return el;
    },
    content,
  );
}

/**
 * SEO básico para una SPA: title, description, Open Graph, Twitter card,
 * canonical y JSON-LD opcional. Sin dependencias nuevas.
 * Nota: los crawlers que no ejecutan JS verán los valores de index.html;
 * si algún día se prerenderiza, este hook sigue valiendo tal cual.
 */
export function useSeo(options: SeoOptions): void {
  const { title, description, path, type, publishedTime, modifiedTime } =
    options;
  const jsonLd = options.jsonLd ? JSON.stringify(options.jsonLd) : undefined;

  useEffect(() => {
    const url = `${window.location.origin}${path ?? window.location.pathname}`;
    document.title = title;
    metaByName("description", description);
    metaByProperty("og:title", title);
    metaByProperty("og:description", description);
    metaByProperty("og:type", type ?? "website");
    metaByProperty("og:url", url);
    metaByName("twitter:card", "summary");
    metaByName("twitter:title", title);
    metaByName("twitter:description", description);
    if (publishedTime) {
      metaByProperty("article:published_time", publishedTime);
    }
    if (modifiedTime) {
      metaByProperty("article:modified_time", modifiedTime);
    }

    let canonical = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", url);

    let script: HTMLScriptElement | null = null;
    if (jsonLd) {
      script = document.createElement("script");
      script.type = "application/ld+json";
      script.dataset.seo = "page";
      script.textContent = jsonLd;
      document.head.appendChild(script);
    }
    return () => {
      script?.remove();
    };
  }, [title, description, path, type, publishedTime, modifiedTime, jsonLd]);
}
