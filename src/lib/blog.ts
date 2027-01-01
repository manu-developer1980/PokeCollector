// Blog en markdown dentro del repo (fase B).
//
// Para publicar un artículo nuevo basta con crear un .md en
// src/content/blog/es/ (o en/ cuando exista la traducción) con este
// frontmatter:
//
//   ---
//   title: Título del artículo
//   slug: titulo-del-articulo
//   description: Resumen para el listado y para SEO (150-160 caracteres).
//   date: 2027-01-01
//   updated: 2027-01-15        (opcional)
//   tags: master set, cardmarket
//   lang: es
//   draft: false               (true = no se lista ni se enlaza)
//   ---
//
// El slug manda en la URL (/blog/:slug). Si falta, se usa el nombre del
// archivo. Ver src/content/blog/README.md.

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  date: string;
  updated?: string;
  tags: string[];
  lang: string;
  draft: boolean;
  body: string;
  readingMinutes: number;
}

const modules = import.meta.glob<string>("../content/blog/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

function parseFrontmatter(raw: string): {
  data: Record<string, string>;
  body: string;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: raw.trim() };
  const data: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key) data[key] = value;
  }
  return { data, body: raw.slice(match[0].length).trim() };
}

function slugFromPath(path: string): string {
  const file = path.split("/").pop() ?? path;
  return file.replace(/\.md$/, "");
}

function toPost(path: string, raw: string): BlogPost {
  const { data, body } = parseFrontmatter(raw);
  const words = body.split(/\s+/).filter(Boolean).length;
  return {
    slug: data.slug || slugFromPath(path),
    title: data.title || slugFromPath(path),
    description: data.description || "",
    date: data.date || "",
    updated: data.updated || undefined,
    tags: (data.tags || "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    lang: data.lang || (path.includes("/en/") ? "en" : "es"),
    draft: data.draft === "true",
    body,
    readingMinutes: Math.max(1, Math.round(words / 200)),
  };
}

const allPosts: BlogPost[] = Object.entries(modules)
  .filter(([path]) => !path.endsWith("/README.md"))
  .map(([path, raw]) => toPost(path, raw))
  .filter((post) => !post.draft)
  .sort((a, b) => b.date.localeCompare(a.date));

/** Artículos publicados, del más nuevo al más viejo. */
export function getBlogPosts(): BlogPost[] {
  return allPosts;
}

export function getBlogPost(slug: string | undefined): BlogPost | undefined {
  if (!slug) return undefined;
  return allPosts.find((post) => post.slug === slug);
}

export function formatBlogDate(isoDate: string, language: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
