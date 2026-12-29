/**
 * Emergencia: vuelve a la versión ANTERIOR del Worker, sin tocar la base ni los secretos y sin esperar el toque de la
 * persona dueña (lo decidió ella: etapa 3 de la auditoría, 2026-12-28). Es «Deployments › volver a la anterior» de
 * Cloudflare, desde el botón de GitHub.
 *
 *   node scripts/volver_atras.mjs            (necesita CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** De la lista de versiones, la que estaba antes de la de ahora: la segunda más nueva. */
export function elegirAnterior(versiones) {
  const lista = [...versiones].filter((v) => v?.id).sort((a, b) => String(b.metadata?.created_on ?? "").localeCompare(String(a.metadata?.created_on ?? "")));
  if (lista.length < 2) throw new Error("No hay una versión anterior a la que volver.");
  return { actual: lista[0], anterior: lista[1] };
}

export function nombreDelWorker(texto = readFileSync("wrangler.jsonc", "utf8")) {
  const m = texto.match(/"name"\s*:\s*"([^"]+)"/);
  if (!m) throw new Error("wrangler.jsonc no dice el nombre del Worker.");
  return m[1];
}

export function volver({ correr, nombre, decir = console.log }) {
  const salida = correr(["wrangler", "versions", "list", "--name", nombre, "--json"]);
  const { actual, anterior } = elegirAnterior(JSON.parse(salida));
  decir(`Ahora corre ${actual.id} (${actual.metadata?.created_on ?? "?"}). Se vuelve a ${anterior.id} (${anterior.metadata?.created_on ?? "?"}).`);
  correr(["wrangler", "versions", "deploy", `${anterior.id}@100%`, "--name", nombre, "--yes", "--message", "Volver a la versión anterior (emergencia)"]);
  return anterior.id;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const correr = (args) => execFileSync("npx", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const id = volver({ correr, nombre: nombreDelWorker() });
  console.log(`Listo: en vivo queda la versión ${id}.`);
}
