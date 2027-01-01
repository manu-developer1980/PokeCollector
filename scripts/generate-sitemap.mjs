// Genera public/sitemap.xml en build con el dominio real del despliegue.
// Netlify expone URL (producción) y DEPLOY_PRIME_URL (previews); en local
// se usa SITE_URL si existe o http://localhost:5173 como marcador.
// Los artículos salen del frontmatter de src/content/blog/**/*.md,
// saltando borradores. Sin dependencias.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteUrl = (
  process.env.SITE_URL ||
  process.env.URL ||
  process.env.DEPLOY_PRIME_URL ||
  "http://localhost:5173"
).replace(/\/$/, "");

const staticRoutes = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/blog", changefreq: "weekly", priority: "0.9" },
  { path: "/pricing", changefreq: "monthly", priority: "0.8" },
  { path: "/search", changefreq: "monthly", priority: "0.7" },
  { path: "/rules", changefreq: "yearly", priority: "0.4" },
  { path: "/contact", changefreq: "yearly", priority: "0.4" },
];

function blogRoutes(dir) {
  const routes = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return routes;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      routes.push(...blogRoutes(full));
    } else if (entry.name.endsWith(".md") && entry.name !== "README.md") {
      const raw = readFileSync(full, "utf8");
      const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const data = {};
      if (frontmatter) {
        for (const line of frontmatter[1].split(/\r?\n/)) {
          const idx = line.indexOf(":");
          if (idx > 0) data[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
      }
      if (data.draft === "true") continue;
      const slug = data.slug || entry.name.replace(/\.md$/, "");
      routes.push({
        path: `/blog/${slug}`,
        lastmod: data.updated || data.date || undefined,
        changefreq: "monthly",
        priority: "0.8",
      });
    }
  }
  return routes;
}

const seen = new Set();
const routes = [...staticRoutes, ...blogRoutes(join(root, "src/content/blog"))]
  .filter((route) => {
    if (seen.has(route.path)) return false;
    seen.add(route.path);
    return true;
  });

const urls = routes
  .map((route) => {
    const lastmod = route.lastmod
      ? `\n    <lastmod>${route.lastmod}</lastmod>`
      : "";
    return `  <url>\n    <loc>${siteUrl}${route.path}</loc>${lastmod}\n    <changefreq>${route.changefreq}</changefreq>\n    <priority>${route.priority}</priority>\n  </url>`;
  })
  .join("\n");

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public/sitemap.xml"), xml);
console.log(`sitemap.xml: ${routes.length} URLs con base ${siteUrl}`);
