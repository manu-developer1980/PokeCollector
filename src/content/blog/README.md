# Blog de PokéCollector

Artículos en markdown dentro del repo. Sin CMS ni base de datos: publicar
es añadir un archivo y desplegar.

## Añadir un artículo

1. Crea `src/content/blog/es/mi-articulo.md` (o `en/` para la versión en
   inglés, con el mismo slug si es traducción del mismo artículo).
2. Empieza el archivo con frontmatter:

   ```markdown
   ---
   title: Título del artículo
   slug: mi-articulo
   description: Resumen para el listado y para SEO, 150-160 caracteres.
   date: 2027-01-01
   updated: 2027-01-15
   tags: master set, cardmarket
   lang: es
   draft: false
   ---
   ```

   `updated` es opcional. Con `draft: true` el artículo no se lista ni se
   puede abrir. Si falta `slug`, se usa el nombre del archivo.
3. Escribe el cuerpo en markdown. Soportado: `##`/`###`/`####`, párrafos,
   listas con `-` y `1.`, citas con `>`, `---`, `**negrita**`, `*cursiva*`,
   `` `código` `` y enlaces `[texto](/ruta-interna)` o `[texto](https://…)`.
   No se admite HTML crudo a propósito.
4. La URL será `/blog/mi-articulo`. El sitemap de build lo recoge solo.

## Normas de contenido

- Nada de precios concretos de cartas sin fuente y fecha. Mejor explicar
  el método que dar una cifra que caduca.
- Nada de promesas de inversión ni revalorización. Esto es afición.
- Enlaza a otros artículos del blog y a una acción útil (`/signup`,
  `/pricing`, `/search`) cuando encaje de verdad.
- Español primero; la versión EN llega artículo a artículo en `en/`.
