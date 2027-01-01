// Snapshot diario de la guía pública de precios de Cardmarket (Pokémon).
//
// Cero dependencia de Muse: lo dispara pg_cron dentro de Supabase y todo
// (función, bucket, tablas) vive en el proyecto Supabase de Manuel.
// Manual de operación: README.md junto a este archivo.
//
// Fuente: fichero público diario de Cardmarket, sin clave ni scraping.
//   https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json
//   (6 = Pokémon; creado ~02:42 Europe/Madrid según muestra 2027-01-01)
// Precios EUR de referencia con fecha y fuente, nunca tasación.
// Atribución: datos de Cardmarket (https://www.cardmarket.com).
//
// Auth: verify_jwt=false y secreto interno en cabecera x-snapshot-secret,
// comparado con SNAPSHOT_CRON_SECRET (secreto de la función en Supabase;
// el mismo valor va en Vault como snapshot_cron_secret para pg_cron).
// Ningún secreto vive en el repo.
//
// Idempotente por fecha: re-ejecutar el mismo día sobrescribe el crudo,
// hace upsert en latest/mapeados y actualiza la fila de run.

import { createServiceClient } from "../_shared/auth.ts";

// deno-lint-ignore no-explicit-any
declare const Deno: any;

const GUIDE_URL =
  "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json";
const BUCKET = "price-snapshots";

// Orden de columnas del crudo reducido que se guarda en Storage.
const FIELDS = [
  "product_id",
  "category_id",
  "avg",
  "low",
  "trend",
  "avg1",
  "avg7",
  "avg30",
  "avg_holo",
  "low_holo",
  "trend_holo",
  "avg1_holo",
  "avg7_holo",
  "avg30_holo",
] as const;

type Row = (number | null)[];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function madridDate(iso: string): string {
  // Fecha calendario en Europe/Madrid del createdAt de la guía.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(
    new CompressionStream("gzip"),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Aviso de fallo por email vía Brevo (ya configurado en el proyecto para
// contact). Solo si SNAPSHOT_ALERT_EMAIL y BREVO_API_KEY existen como
// secretos de la función; si no, se omite sin romper el run.
async function alertFailure(date: string, error: string): Promise<void> {
  const apiKey = Deno.env.get("BREVO_API_KEY") ?? "";
  const to = Deno.env.get("SNAPSHOT_ALERT_EMAIL") ?? "";
  if (!apiKey || !to) return;
  try {
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: {
          email: Deno.env.get("SENDER_EMAIL") ?? "noreply@pokecollector.com",
          name: "PokeCollector snapshots",
        },
        to: [{ email: to }],
        subject: `⚠️ Snapshot Cardmarket falló (${date})`,
        textContent:
          `El snapshot diario de precios Cardmarket del ${date} ha fallado.\n\n` +
          `Error: ${error}\n\n` +
          `Revisa la tabla price_snapshot_runs en Supabase y relanza a mano ` +
          `siguiendo supabase/functions/snapshot-cardmarket/README.md del repo.`,
      }),
    });
  } catch {
    // El aviso nunca debe enmascarar el error original.
  }
}

// deno-lint-ignore no-explicit-any
async function upsertChunks(supabase: any, table: string, rows: any[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await supabase
      .from(table)
      .upsert(rows.slice(i, i + 1000), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("SNAPSHOT_CRON_SECRET") ?? "";
  if (!secret) return json({ error: "SNAPSHOT_CRON_SECRET no configurado" }, 500);
  const given = req.headers.get("x-snapshot-secret") ?? "";
  if (!timingSafeEqual(given, secret)) return json({ error: "Unauthorized" }, 401);

  const supabase = createServiceClient();
  const startedAt = new Date().toISOString();
  let snapshotDate = madridDate(startedAt);

  try {
    // 1) Descargar la guía pública del día (solo Pokémon, juego 6).
    const res = await fetch(GUIDE_URL, {
      headers: { "User-Agent": "PokeCollector snapshot (uso interno)" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Guía Cardmarket HTTP ${res.status}`);
    const rawText = await res.text();
    const guide = JSON.parse(rawText);
    const guides = guide?.priceGuides;
    if (!Array.isArray(guides) || guides.length < 10_000) {
      throw new Error(`Guía inesperada: ${guides?.length ?? 0} productos`);
    }
    const sourceCreatedAt: string = guide.createdAt ?? startedAt;
    snapshotDate = madridDate(sourceCreatedAt);

    // 2) Marcar run en curso (idempotente por fecha).
    const { data: prev } = await supabase
      .from("price_snapshot_runs")
      .select("attempts")
      .eq("snapshot_date", snapshotDate)
      .maybeSingle();
    await supabase.from("price_snapshot_runs").upsert(
      {
        snapshot_date: snapshotDate,
        status: "running",
        attempts: (prev?.attempts ?? 0) + 1,
        started_at: startedAt,
        finished_at: null,
        error: null,
      },
      { onConflict: "snapshot_date" },
    );

    // 3) Reducir y comprimir el crudo del día.
    const rows: Row[] = guides.map((g: Record<string, unknown>) => [
      num(g.idProduct),
      num(g.idCategory),
      num(g.avg),
      num(g.low),
      num(g.trend),
      num(g.avg1),
      num(g.avg7),
      num(g.avg30),
      num(g["avg-holo"]),
      num(g["low-holo"]),
      num(g["trend-holo"]),
      num(g["avg1-holo"]),
      num(g["avg7-holo"]),
      num(g["avg30-holo"]),
    ]);
    const payload = JSON.stringify({
      source: "Cardmarket price guide (Pokémon, game 6)",
      source_url: GUIDE_URL,
      source_created_at: sourceCreatedAt,
      snapshot_date: snapshotDate,
      currency: "EUR",
      fields: FIELDS,
      rows,
    });
    const gz = await gzip(payload);
    const [y, m] = snapshotDate.split("-");
    const path = `cardmarket/pokemon/${y}/${m}/${snapshotDate}.json.gz`;

    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, gz, { contentType: "application/gzip", upsert: true });
    if (upErr) throw new Error(`Storage: ${upErr.message}`);

    // 4) Último precio por producto (82k filas fijas, no crece por día).
    //    price_snapshots histórico solo para productos ya mapeados a
    //    carta en cardmarket_product_map: 82k filas/día sin mapear no
    //    compensa; el crudo en Storage permite rellenar hacia atrás.
    const toObj = (r: Row) => ({
      product_id: r[0],
      category_id: r[1],
      avg: r[2],
      low: r[3],
      trend: r[4],
      avg1: r[5],
      avg7: r[6],
      avg30: r[7],
      avg_holo: r[8],
      low_holo: r[9],
      trend_holo: r[10],
      avg1_holo: r[11],
      avg7_holo: r[12],
      avg30_holo: r[13],
      snapshot_date: snapshotDate,
      updated_at: new Date().toISOString(),
    });
    await upsertChunks(supabase, "cardmarket_price_latest", rows.map(toObj), "product_id");

    const { data: mapped, error: mapErr } = await supabase
      .from("cardmarket_product_map")
      .select("product_id");
    if (mapErr) throw new Error(`cardmarket_product_map: ${mapErr.message}`);
    const mappedIds = new Set((mapped ?? []).map((x: { product_id: number }) => x.product_id));
    const mappedRows = rows
      .filter((r) => r[0] !== null && mappedIds.has(r[0]))
      .map((r) => {
        const { updated_at: _u, ...rest } = toObj(r);
        return rest;
      });
    if (mappedRows.length > 0) {
      await upsertChunks(supabase, "price_snapshots", mappedRows, "snapshot_date,product_id");
    }

    // 5) Cerrar run OK.
    await supabase.from("price_snapshot_runs").upsert(
      {
        snapshot_date: snapshotDate,
        status: "success",
        source_created_at: sourceCreatedAt,
        product_count: rows.length,
        mapped_count: mappedRows.length,
        bytes_raw: rawText.length,
        bytes_stored: gz.byteLength,
        storage_path: path,
        error: null,
        finished_at: new Date().toISOString(),
      },
      { onConflict: "snapshot_date" },
    );

    return json({
      ok: true,
      snapshot_date: snapshotDate,
      source_created_at: sourceCreatedAt,
      products: rows.length,
      mapped: mappedRows.length,
      bytes_raw: rawText.length,
      bytes_stored: gz.byteLength,
      storage_path: path,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("price_snapshot_runs").upsert(
      {
        snapshot_date: snapshotDate,
        status: "failed",
        error: message.slice(0, 1000),
        finished_at: new Date().toISOString(),
      },
      { onConflict: "snapshot_date" },
    );
    await alertFailure(snapshotDate, message);
    return json({ ok: false, snapshot_date: snapshotDate, error: message }, 500);
  }
});
