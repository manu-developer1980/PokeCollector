#!/usr/bin/env node
// Pobla el catálogo propio llamando a la Edge Function sync-catalog
// una vez por expansión TCGdex (idempotente, re-ejecutable).
//
// Uso (tras merge + migración + desplegar sync-catalog, ver
// docs/migracion-tcgdex.md):
//   MAP_SECRET=<secreto interno> \
//   SUPABASE_URL=https://<proyecto>.supabase.co \
//   node scripts/sync-catalog.mjs --set base1 --dry-run
//   node scripts/sync-catalog.mjs            # todas las expansiones
//   node scripts/sync-catalog.mjs --from sv01
//
// MAP_SECRET es el mismo valor que SNAPSHOT_CRON_SECRET; se lee del
// entorno y nunca se guarda en el repo ni se imprime.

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
    "Faltan SUPABASE_URL y/o MAP_SECRET en el entorno (ver docs/migracion-tcgdex.md).",
  );
  process.exit(1);
}

async function tcgdexSetIds() {
  const res = await fetch("https://api.tcgdex.net/v2/en/sets");
  if (!res.ok) throw new Error(`TCGdex sets HTTP ${res.status}`);
  const sets = await res.json();
  return sets.map((s) => s.id);
}

async function syncSet(setId) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/sync-catalog`, {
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

const totals = { cards: 0, missingEs: 0, withImageEs: 0 };
const failures = [];

for (const setId of sets) {
  try {
    const result = await syncSet(setId);
    totals.cards += result.cards;
    totals.missingEs += result.missingEs;
    totals.withImageEs += result.withImageEs;
    console.log(
      `${setId}: ${result.cards} cartas, ${result.missingEs} sin registro ES, ` +
        `${result.withImageEs} con imagen ES${dryRun ? " (dry-run)" : ""}`,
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
