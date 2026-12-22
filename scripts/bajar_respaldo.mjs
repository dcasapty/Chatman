/**
 * Baja un respaldo de R2 a una carpeta nueva, leyendo primero su índice. Solo lee; no cambia nada en Cloudflare.
 *
 *   node scripts/bajar_respaldo.mjs 2026-12-22 respaldo-2026-12-22 [--local]
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [dia, carpeta, modo] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? "") || !carpeta) {
  console.error("Uso: node scripts/bajar_respaldo.mjs <AAAA-MM-DD> <carpeta nueva> [--local]");
  process.exit(2);
}
if (existsSync(carpeta)) {
  console.error(`«${carpeta}» ya existe. Usa una carpeta nueva para no mezclar dos respaldos.`);
  process.exit(2);
}
mkdirSync(carpeta, { recursive: true });
const cubeta = /"bucket_name"\s*:\s*"([^"]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))[1];
const bajar = (nombre) =>
  execFileSync("npx", ["wrangler", "r2", "object", "get", `${cubeta}/respaldos/${dia}/${nombre}`, "--file", join(carpeta, nombre), modo === "--local" ? "--local" : "--remote"], { stdio: ["ignore", "ignore", "inherit"] });
bajar("indice.json");
const { archivos } = JSON.parse(readFileSync(join(carpeta, "indice.json"), "utf8"));
for (const a of archivos) {
  if (!/^[a-z_]+-\d{4}\.json$/.test(a.archivo)) throw new Error("Nombre de archivo no válido en el índice.");
  bajar(a.archivo);
}
console.log(`Bajados ${archivos.length + 1} archivos a ${carpeta}.`);
