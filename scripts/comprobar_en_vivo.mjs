/**
 * Después de desplegar: ¿contesta, es la versión nueva, y las puertas están cerradas para quien no tiene llave?
 *
 *   node scripts/comprobar_en_vivo.mjs https://<la-dirección> <versión>
 */
import { pathToFileURL } from "node:url";

export async function comprobar(origen, version, traer = fetch, espera = (ms) => new Promise((r) => setTimeout(r, ms)), intentos = 18) {
  const pedir = (ruta, extra = {}) => traer(`${origen}${ruta}`, { redirect: "manual", signal: AbortSignal.timeout(10000), ...extra });
  let ultima = "no contestó";
  let bien = false;
  for (let i = 0; i < intentos && !bien; i++) {
    if (i) await espera(5000);
    try {
      const r = await pedir("/__salud");
      const d = await r.json();
      ultima = `contestó ${r.status}, versión ${d.version ?? "?"}`;
      bien = r.status === 200 && d.ok === true && d.version === version;
    } catch {
      ultima = "no contestó";
    }
  }
  if (!bien) return [`La salud no quedó bien: ${ultima} (se esperaba la versión ${version}).`];
  const mal = [];
  const mira = async (que, ruta, extra, vale) => {
    try {
      const r = await pedir(ruta, extra);
      if (!vale(r)) mal.push(`${que}: contestó ${r.status}.`);
    } catch {
      mal.push(`${que}: no contestó.`);
    }
  };
  await mira("La pantalla de entrar no abre", "/entrar", {}, (r) => r.status === 200);
  await mira("El panel se abre SIN entrar", "/chat", {}, (r) => r.status === 303 || r.status === 302);
  await mira("El conector atiende SIN llave", "/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' }, (r) => r.status === 401);
  await mira("Recibe fichas SIN llave", "/ingesta/dcasa", { method: "POST", body: "{}" }, (r) => r.status === 401 || r.status === 403);
  await mira("La puerta de claude.ai no se anuncia", "/.well-known/oauth-authorization-server", {}, (r) => r.status === 200);
  return mal;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [origen, version] = process.argv.slice(2);
  const mal = await comprobar(origen, version);
  if (mal.length) {
    for (const m of mal) console.error(`::error::${m}`);
    process.exit(1);
  }
  console.log("En vivo y con las puertas cerradas.");
}
