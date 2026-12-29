/**
 * Antes de publicar: ¿la persona dueña dijo que SÍ a ESTA propuesta, para Chatman y hasta producción? Lo mira en el
 * panel en vivo con la clave de emergencia (CLAVE_PANEL): entra, lee solo el estado y sale. Nunca imprime la clave.
 *
 *   CLAVE_PANEL=… node scripts/comprobar_propuesta.mjs https://<la-dirección> <número de la propuesta>
 */
import { pathToFileURL } from "node:url";

/** Devuelve los problemas; vacío = se puede publicar. */
export async function comprobar(origen, propuesta, clave, traer = fetch) {
  const id = Number(String(propuesta ?? "").replace(/^#/, "").trim());
  if (!Number.isInteger(id) || id <= 0) return ["Falta el número de la propuesta con el SÍ (el campo «propuesta» del botón). Publicar sin él no se puede; para volver a la versión anterior está «volver»."];
  if (!clave) return ["Falta CLAVE_PANEL: sin ella no se puede leer la decisión en el panel."];
  if (!origen) return ["No se sabe la dirección del panel (origen vacío)."];
  const pedir = (ruta, extra = {}) => traer(`${origen}${ruta}`, { redirect: "manual", signal: AbortSignal.timeout(15000), ...extra });
  let galleta = "";
  try {
    const r = await pedir("/entrar", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origen }, body: `clave=${encodeURIComponent(clave)}` });
    galleta = (r.headers.get("set-cookie") ?? "").split(";")[0];
    if (!galleta || !/^(303|302|200)$/.test(String(r.status))) return [`No se pudo entrar al panel para leer la decisión (contestó ${r.status}).`];
  } catch {
    return ["El panel no contestó: no se puede leer la decisión. Si está caído, usa «volver»."];
  }
  let d;
  try {
    const r = await pedir(`/propuestas/estado?id=${id}`, { headers: { Cookie: galleta } });
    // Sin la ruta (un 404) o con un error del panel no hay decisión que leer: no se publica. Ninguna excepción.
    if (!r.ok) return [`El panel no supo leer la propuesta #${id} (contestó ${r.status}). Sin leer el sí no se publica.`];
    d = await r.json();
  } catch {
    return [`No se pudo leer la propuesta #${id} en el panel.`];
  }
  if (d.error) return [`${d.error} (#${id})`];
  const mal = [];
  if (d.estado !== "si") mal.push(`La propuesta #${id} no tiene el SÍ de la persona dueña (está «${d.estado}»). No se publica.`);
  if (d.negocio !== "chatman") mal.push(`La propuesta #${id} no es de Chatman (es de «${d.negocio || "?"}»).`);
  if (d.salio === "bien") mal.push(`El sí de la propuesta #${id} ya se gastó: se informó «bien». Un sí sirve para una publicación; para otra, pide otro con proponer_al_dueno.`);
  if (d.alcance !== "produccion") mal.push(`El sí de la propuesta #${id} no llega a producción (alcance «${d.alcance || "sin alcance"}»): pide el camino entero con proponer_al_dueno.`);
  return mal;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [origen, propuesta] = process.argv.slice(2);
  const mal = await comprobar(origen, propuesta, process.env.CLAVE_PANEL ?? "");
  if (mal.length) {
    for (const m of mal) console.error(`- ${m}`);
    process.exit(1);
  }
  console.log(`La propuesta #${Number(String(propuesta).replace(/^#/, ""))} tiene el SÍ hasta producción. Se publica.`);
}
