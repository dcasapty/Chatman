/**
 * Deja listo un despliegue sin que nadie tenga que abrir una terminal. Lo llama el flujo «Desplegar Chatman».
 *
 *   node scripts/preparar_despliegue.mjs revisar     solo mira y dice qué falta; no crea nada
 *   node scripts/preparar_despliegue.mjs preparar    crea la base y el depósito si no existen y escribe:
 *        wrangler.despliegue.json (con el número de la base) y secretos.json, los dos en SALIDA
 *
 * Reglas: ningún valor secreto se imprime (el registro de un repositorio público lo ve cualquiera); el secreto que firma
 * las sesiones lo inventa esta máquina la primera vez y nunca se vuelve a tocar; repetirlo no duplica nada.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";

/** Los secretos que puede traer GitHub. `min` es el largo mínimo que Chatman acepta. */
const DE_GITHUB = [
  { nombre: "CLAVE_PANEL", min: 16 },
  { nombre: "GOOGLE_CLIENT_ID", min: 10 },
  { nombre: "GOOGLE_CLIENT_SECRET", min: 10 },
  { nombre: "DUENO_CORREO", min: 6 },
  { nombre: "TELEGRAM_TOKEN", min: 20 },
  { nombre: "TELEGRAM_CHAT_ID", min: 3 },
  { nombre: "LLAVE_GITHUB", min: 20 },
  { nombre: "LLAVE_VOZ", min: 30 },
];
/** De a dos: uno sin el otro no sirve y confunde. */
const PAREJAS = [["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"], ["TELEGRAM_TOKEN", "TELEGRAM_CHAT_ID"]];

/** Lee la configuración con comentarios (jsonc) sin tocar los «//» que van dentro de un texto. */
export function leerJsonc(texto) {
  return JSON.parse(texto.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, cadena) => cadena ?? "").replace(/,(\s*[}\]])/g, "$1"));
}

export function revisarSecretos(env, yaEstan) {
  const faltan = [];
  const avisos = [];
  const poner = {};
  for (const { nombre, min } of DE_GITHUB) {
    const valor = (env[nombre] ?? "").trim();
    if (!valor) continue;
    if (valor.length < min) faltan.push(`${nombre} es muy corto: necesita ${min} caracteres o más.`);
    else poner[nombre] = valor;
  }
  const tiene = (n) => n in poner || yaEstan.has(n);
  if (!tiene("CLAVE_PANEL")) faltan.push("Falta el secreto CLAVE_PANEL (la clave con la que entras al panel; 16 caracteres o más).");
  if (poner.DUENO_CORREO && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(poner.DUENO_CORREO)) faltan.push("DUENO_CORREO no parece un correo.");
  for (const [a, b] of PAREJAS) if (tiene(a) !== tiene(b)) faltan.push(`${a} y ${b} van juntos: falta ${tiene(a) ? b : a}.`);
  if (!tiene("GOOGLE_CLIENT_ID")) avisos.push("Sin Google: por ahora se entra solo con la clave del panel.");
  else if (!tiene("DUENO_CORREO")) avisos.push("Hay Google pero no DUENO_CORREO: nadie nace como dueño; hay que entrar con la clave e invitarse.");
  if (!tiene("TELEGRAM_TOKEN")) avisos.push("Sin Telegram: los avisos se anotan en el panel, pero no llegan al teléfono.");
  if (!tiene("LLAVE_GITHUB")) avisos.push("Sin LLAVE_GITHUB: la bitácora de los repositorios puede quedarse sin leer, porque GitHub limita a quien pregunta sin llave.");
  if (!tiene("LLAVE_VOZ")) avisos.push("Sin LLAVE_VOZ: Chatman no puede leer el chat en voz alta.");
  return { faltan, avisos, poner };
}

export function armarConfig(base, { idBase, version, origen, dominio }) {
  const config = structuredClone(base);
  delete config.$schema;
  config.d1_databases[0].database_id = idBase;
  config.vars = { ...config.vars, APP_VERSION: version, URL_PUBLICA: origen };
  // Una sola dirección: la de «Entrar con Google» y la del conector tienen que ser siempre la misma.
  config.workers_dev = !dominio;
  config.preview_urls = false;
  if (dominio) config.routes = [{ pattern: dominio, custom_domain: true }];
  return config;
}

export function cliente(cuenta, token, traer = fetch) {
  return async (metodo, ruta, permiso, cuerpo) => {
    let r;
    let dato;
    try {
      r = await traer(`${API}/accounts/${cuenta}${ruta}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        signal: AbortSignal.timeout(20000),
      });
      dato = await r.json().catch(() => ({}));
    } catch {
      throw new Error("Cloudflare no respondió. Vuelve a intentarlo en unos minutos.");
    }
    if (r.status === 404) return null;
    if (r.status === 401 || r.status === 403 || dato.errors?.some((e) => e.code === 10000 || e.code === 9109))
      throw new Error(`Cloudflare rechazó la clave para «${permiso}». Revisa que CLOUDFLARE_API_TOKEN tenga ese permiso y que CLOUDFLARE_ACCOUNT_ID sea el de esa cuenta.`);
    if (!r.ok || dato.success === false) throw new Error(`Cloudflare contestó ${r.status} en «${permiso}»${dato.errors?.[0]?.code ? ` (código ${dato.errors[0].code})` : ""}.`);
    return dato.result;
  };
}

/** Todo el trabajo. `modo` «revisar» no escribe nada en Cloudflare. */
export async function preparar({ modo, env, config, api, azar = () => randomBytes(48).toString("base64url") }) {
  const nombre = config.name;
  const baseNombre = config.d1_databases[0].database_name;
  const cubeta = config.r2_buckets[0].bucket_name;
  const hecho = [];
  const dominio = (env.CHATMAN_DOMINIO ?? "").trim().toLowerCase();
  if (dominio && !/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dominio)) throw new Error("CHATMAN_DOMINIO se escribe sin https:// ni barras, por ejemplo chatman.midominio.com.");

  const puestos = new Set(((await api("GET", `/workers/scripts/${nombre}/secrets`, "Workers Scripts: Edit")) ?? []).map((s) => s.name));
  const { faltan, avisos, poner } = revisarSecretos(env, puestos);

  let origen = dominio ? `https://${dominio}` : "";
  if (!dominio) {
    const sub = await api("GET", "/workers/subdomain", "Workers Scripts: Edit").catch((e) => {
      if (/10007/.test(e.message)) return null;
      throw e;
    });
    if (sub?.subdomain) origen = `https://${nombre}.${sub.subdomain}.workers.dev`;
    else faltan.push("La cuenta no tiene dirección workers.dev todavía: abre «Workers & Pages» una vez en Cloudflare y la crea, o pon CHATMAN_DOMINIO.");
  }

  const bases = (await api("GET", `/d1/database?name=${baseNombre}&per_page=100`, "D1: Edit")) ?? [];
  let base = bases.find((b) => b.name === baseNombre);
  const hayCubeta = !!(await api("GET", `/r2/buckets/${cubeta}`, "Workers R2 Storage: Edit"));
  // Si el programa ya está en vivo pero su base no aparece, crear otra vacía escondería los datos de verdad.
  if (!base && puestos.has("SECRETO_SESION") && env.CREAR_BASE_DE_NUEVO !== "si")
    faltan.push(`Chatman ya está desplegado pero la base «${baseNombre}» no aparece. No se crea una vacía encima: mira en Cloudflare si se borró o cambió de nombre.`);

  if (faltan.length) return { listo: false, faltan, avisos, hecho, origen };
  // Dónde vive la base: el programa tiene que correr cerca de ella, o cada consulta es un viaje largo (wrangler.jsonc, «placement»).
  if (base?.uuid) {
    const detalle = await api("GET", `/d1/database/${base.uuid}`, "D1: Edit").catch(() => null);
    const region = detalle?.running_in_region ?? detalle?.created_in_region ?? base.running_in_region ?? base.created_in_region;
    if (region) hecho.push(`La base de datos vive en la región ${region}${detalle?.read_replication?.mode ? ` (réplicas de lectura: ${detalle.read_replication.mode})` : ""}.`);
  }
  if (modo === "revisar") {
    hecho.push(base ? "La base de datos ya existe." : "Se creará la base de datos.", hayCubeta ? "El depósito de archivos ya existe." : "Se creará el depósito de archivos.");
    return { listo: true, faltan, avisos, hecho, origen };
  }
  if (!base) {
    base = await api("POST", "/d1/database", "D1: Edit", { name: baseNombre });
    hecho.push("Base de datos creada.");
  }
  if (!hayCubeta) {
    await api("POST", "/r2/buckets", "Workers R2 Storage: Edit", { name: cubeta });
    hecho.push("Depósito de archivos creado.");
  }
  if (!base?.uuid) throw new Error("Cloudflare no devolvió el número de la base.");
  if (!puestos.has("SECRETO_SESION")) {
    poner.SECRETO_SESION = azar();
    hecho.push("Secreto de las sesiones creado (nadie lo ve ni hace falta guardarlo).");
  }
  return { listo: true, faltan, avisos, hecho, origen, secretos: poner, config: armarConfig(config, { idBase: base.uuid, version: (env.GITHUB_SHA ?? "a-mano").slice(0, 12), origen, dominio }) };
}

async function principal() {
  const modo = process.argv[2];
  if (!["revisar", "preparar"].includes(modo)) throw new Error("Uso: node scripts/preparar_despliegue.mjs revisar|preparar");
  const env = process.env;
  const resumen = (texto) => {
    console.log(texto);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${texto}\n`);
  };
  const claves = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"].filter((n) => !env[n]?.trim());
  if (claves.length) {
    resumen(`### Falta para desplegar\n${claves.map((n) => `- El secreto ${n}.`).join("\n")}\n\nDónde se ponen: docs/PASO_A_PASO.md`);
    process.exit(1);
  }
  const config = leerJsonc(readFileSync("wrangler.jsonc", "utf8"));
  const r = await preparar({ modo, env, config, api: cliente(env.CLOUDFLARE_ACCOUNT_ID.trim(), env.CLOUDFLARE_API_TOKEN.trim()) });
  if (r.avisos.length) resumen(`### Se puede seguir, pero ojo\n${r.avisos.map((x) => `- ${x}`).join("\n")}`);
  if (!r.listo) {
    resumen(`### Falta para desplegar\n${r.faltan.map((x) => `- ${x}`).join("\n")}\n\nDónde se ponen: docs/PASO_A_PASO.md`);
    process.exit(1);
  }
  resumen(`### ${modo === "revisar" ? "Todo listo para desplegar" : "Preparado"}\n${r.hecho.map((x) => `- ${x}`).join("\n")}\n- Dirección: ${r.origen}`);
  if (modo === "preparar") {
    const salida = env.SALIDA;
    if (!salida) throw new Error("Falta SALIDA (la carpeta donde se escribe).");
    // El archivo de configuración va en la raíz: sus rutas (src/, migrations/) son relativas a él. No lleva secretos.
    writeFileSync("wrangler.despliegue.json", JSON.stringify(r.config, null, 2));
    writeFileSync(join(salida, "secretos.json"), JSON.stringify(r.secretos), { mode: 0o600 });
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `origen=${r.origen}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
