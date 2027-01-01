#!/usr/bin/env node
// Pobla cardmarket_product_map llamando a la Edge Function
// map-cardmarket una vez por expansión TCGdex (idempotente).
//
// Uso (tras merge + migración + desplegar la función, ver
// docs/eu-fase-a.md):
//   MAP_SECRET=<valor de SNAPSHOT_CRON_SECRET> \
//   SUPABASE_URL=https://<proyecto>.supabase.co \
//   node scripts/map-cardmarket.mjs --set base1 --dry-run
//   node scripts/map-cardmarket.mjs            # todas las expansiones
//   node scripts/map-cardmarket.mjs --from sv01
//
// El secreto se lee del entorno y nunca se guarda en el repo ni se
// imprime. Re-ejecutar es seguro: upsert por product_id.

const SUPABASE_URL = process.env.SUPABASE_URL;
const MAP_SECRET = process.env.MAP_SECRET;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const setArg = valueAfter("--set");
const fromArg = valueAfter("--from");

function valueAfter(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
}

if (!SUPABASE_URL || !MAP_SECRET) {
  console.error(
    "Faltan SUPABASE_URL y/o MAP_SECRET en el entorno (ver docs/eu-fase-a.md).",
  );
  process.exit(1);
}

async function tcgdexSetIds() {
  const res = await fetch("https://api.tcgdex.net/v2/en/sets");
  if (!res.ok) throw new Error(`TCGdex sets HTTP ${res.status}`);
  const sets = await res.json();
  return sets.map((s) => s.id);
}

async function mapSet(setId) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/map-cardmarket`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-snapshot-secret": MAP_SECRET,
    },
    body: JSON.stringify({ setId, dryRun }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok !== true) {
    throw new Error(`${setId}: HTTP ${res.status} ${body.error ?? ""}`);
  }
  return body;
}

const allSets = setArg ? [setArg] : await tcgdexSetIds();
const startIndex = fromArg ? allSets.indexOf(fromArg) : 0;
if (startIndex < 0) {
  console.error(`--from ${fromArg} no es una expansión TCGdex conocida.`);
  process.exit(1);
}
const sets = allSets.slice(startIndex);

const totals = { cards: 0, mappedPrimary: 0, variantRows: 0, unmapped: 0, needsReview: 0 };
const failures = [];

for (const setId of sets) {
  try {
    const result = await mapSet(setId);
    totals.cards += result.cards;
    totals.mappedPrimary += result.mappedPrimary;
    totals.variantRows += result.variantRows;
    totals.unmapped += result.unmapped;
    totals.needsReview += result.needsReview;
    console.log(
      `${setId}: ${result.mappedPrimary}/${result.cards} principales, ` +
        `+${result.variantRows} variantes, ${result.unmapped} sin mapear, ` +
        `${result.needsReview} a revisión${dryRun ? " (dry-run)" : ""}`,
    );
  } catch (error) {
    failures.push(String(error.message ?? error));
    console.error(`FALLO ${error.message ?? error}`);
  }
}

console.log("\nTotales:", JSON.stringify(totals));
if (failures.length > 0) {
  console.log(`Expansiones fallidas (${failures.length}): re-ejecuta el script, es idempotente.`);
  process.exit(1);
}
