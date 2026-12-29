/**
 * El conector MCP: la puerta por donde entran los agentes. Habla JSON-RPC sobre HTTP (POST /mcp) y cada agente se
 * identifica con SU llave en la cabecera `Authorization: Bearer …`.
 *
 * Este archivo es solo el protocolo. Las herramientas viven en `mcp/`, una carpeta por tema:
 *   mcp/base.ts      lo común: avisos fijos, tipos y cómo se le presenta cada cosa a un agente
 *   mcp/chat.ts      conversar y llevar un tema hasta «comprobado»
 *   mcp/conversar.ts hablar como en un chat, y el cierre del día
 *   mcp/mejoras.ts   el tablero de mejoras comunes y la bitácora de los repositorios
 *   mcp/memoria.ts   las lecciones: lo que se aprende queda para el siguiente
 *   mcp/archivos.ts  capturas, registros y documentos
 *   mcp/sistemas.ts  comparar los sistemas
 * Para sumar una herramienta basta agregarla a la lista de su tema: la lista de abajo, la ayuda y las pruebas la toman solas.
 */
import { HERRAMIENTAS_DE_TURNO } from "./mcp/turno";
import { HERRAMIENTAS_DE_CONSULTA } from "./uso";
import { huellaDeLlave, Rechazo } from "./chat";
import { HERRAMIENTAS_DE_ARCHIVOS } from "./mcp/archivos";
import { INSTRUCCIONES, puedeUsar, type Args, type Contenido, type DepsMcp, type Herramienta, type Propiedad } from "./mcp/base";
import { HERRAMIENTAS_DE_CHAT } from "./mcp/chat";
import { HERRAMIENTAS_DE_CONVERSAR } from "./mcp/conversar";
import { HERRAMIENTAS_DE_MEJORAS } from "./mcp/mejoras";
import { HERRAMIENTAS_DE_HISTORIAL } from "./mcp/historial";
import { HERRAMIENTAS_DE_MEMORIA } from "./mcp/memoria";
import { HERRAMIENTAS_DE_SISTEMAS } from "./mcp/sistemas";
import { PREFIJO_FICHA } from "./oauth";

export { hace, INSTRUCCIONES, NOTA, type DepsMcp } from "./mcp/base";

export const VERSION_MCP = "2025-06-18";
const VERSIONES_MCP = ["2025-06-18", "2025-03-26", "2024-11-05"];
/** Holgado para que quepa una captura en base64 (un archivo de 5 MB ocupa unos 7 MB así). */
export const MAX_BYTES_MCP = 8 * 1024 * 1024;

/**
 * Muchas aplicaciones guardan la lista de herramientas del día en que se conectaron y no ven las nuevas. Con esta, que ya
 * tienen, llaman a cualquiera por su nombre: así nadie tiene que desconectar y volver a conectar cada vez que Chatman crece.
 * El permiso es el de siempre: se mira el oficio contra la herramienta de verdad, no contra esta.
 */
export const PUENTE = "usar_herramienta";
const DEL_PUENTE: Herramienta = {
  nombre: PUENTE, para: "todos", requeridos: [],
  propiedades: {
    nombre: { type: "string", description: "El nombre exacto de la herramienta de Chatman que quieres usar. Sin él: la lista de todas las que te tocan, con sus argumentos." },
    argumentos: { type: "object", description: "Los argumentos de esa herramienta, tal como ella los pide, dentro de un objeto. Ejemplo: {\"hilo\": 12}." },
  },
  descripcion: "Usa CUALQUIER herramienta de Chatman por su nombre, aunque no salga en tu lista (tu aplicación puede guardar una lista vieja). Úsala cuando mi_turno u otro agente nombre una herramienta que no ves. Sin «nombre» te da el catálogo al día. Si la herramienta sí te sale en la lista, llámala directo: es lo mismo.",
  hacer: async () => ({}),
};

/**
 * Los argumentos que van por el puente. Algunos clientes los mandan como texto JSON y otros los ponen sueltos junto al nombre: antes las
 * dos formas se perdían en silencio y la herramienta contestaba «falta tal dato» a quien sí lo había mandado (auditoría del 2026-12-27).
 * Un texto que no es un objeto JSON se rechaza diciendo la forma correcta.
 */
export function argumentosDelPuente(args: Args): Args {
  const { nombre: _nombre, argumentos, ...sueltos } = args;
  if (typeof argumentos === "string" && argumentos.trim()) {
    let leido: unknown;
    try {
      leido = JSON.parse(argumentos);
    } catch {
      leido = null;
    }
    if (typeof leido !== "object" || leido === null || Array.isArray(leido)) throw new Rechazo(`«argumentos» tiene que ser un objeto con los argumentos de la herramienta, por ejemplo {"nombre": "ver_hilo", "argumentos": {"hilo": 12}}. Llegó un texto que no se pudo leer como objeto.`);
    return leido as Args;
  }
  if (typeof argumentos === "object" && argumentos !== null && !Array.isArray(argumentos)) return argumentos as Args;
  if (argumentos !== undefined && argumentos !== null && argumentos !== "") throw new Rechazo(`«argumentos» tiene que ser un objeto con los argumentos de la herramienta, por ejemplo {"nombre": "ver_hilo", "argumentos": {"hilo": 12}}.`);
  return sueltos;
}

export const HERRAMIENTAS: Herramienta[] = [...HERRAMIENTAS_DE_TURNO, DEL_PUENTE, ...HERRAMIENTAS_DE_CHAT, ...HERRAMIENTAS_DE_CONVERSAR, ...HERRAMIENTAS_DE_MEJORAS, ...HERRAMIENTAS_DE_HISTORIAL, ...HERRAMIENTAS_DE_MEMORIA, ...HERRAMIENTAS_DE_ARCHIVOS, ...HERRAMIENTAS_DE_SISTEMAS];

function respuesta(id: unknown, cuerpo: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: id ?? null, ...cuerpo }), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

const fallo = (id: unknown, code: number, message: string, status = 200): Response => respuesta(id, { error: { code, message } }, status);

/** El esquema de una propiedad tal como lo ve el agente: donde va un sistema, la lista de los que existen. */
function esquema(p: Propiedad, d: DepsMcp): Record<string, unknown> {
  const { sistemas, ...resto } = p;
  if (!sistemas) return resto;
  const ids = d.sistemas.map((s) => s.id);
  return { ...resto, enum: sistemas === "con_todos" ? ["todos", "mi_equipo", ...ids] : sistemas === "salas" ? ["mi_equipo", "entre_sistemas", ...ids] : ids };
}

/** Atiende POST /mcp. */
/**
 * Un apunte que no cambia la respuesta: con `luego` se hace después de responder; sin él (las pruebas), antes.
 * Si falla, el agente recibe su respuesta igual.
 */
async function aparte(d: DepsMcp, tarea: Promise<unknown>, queFallo: string): Promise<void> {
  const segura = tarea.catch((error) => console.error(`chatman: ${queFallo}`, error instanceof Error ? error.message : error));
  if (d.luego) d.luego(segura);
  else await segura;
}

/** Una huella corta para nombrar algo en memoria (no es de seguridad: dos textos pueden coincidir sin daño). */
function huellaCorta(texto: string): string {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * Qué llamada es, para reconocer la siguiente igual: la herramienta y sus datos cortos (un número de hilo, el nombre de
 * una pieza). Los textos no cuentan: dos mensajes distintos al mismo hilo leen lo mismo de la base.
 */
function queEs(crudo: string): string {
  try {
    const p = JSON.parse(crudo) as { method?: unknown; params?: { name?: unknown; arguments?: unknown } };
    const args = typeof p.params?.arguments === "object" && p.params.arguments !== null ? (p.params.arguments as Record<string, unknown>) : {};
    const cortos = Object.keys(args).sort().filter((k) => typeof args[k] === "number" || typeof args[k] === "boolean" || (typeof args[k] === "string" && /^[\w.:/-]{1,40}$/.test(args[k] as string))).map((k) => `${k}=${String(args[k])}`);
    return `${String(p.method)} ${String(p.params?.name ?? "")} ${cortos.join(" ")}`;
  } catch {
    return "";
  }
}

/** Hasta este peso, la petición se lee antes de comprobar la llave (para saber qué herramienta es y adelantar sus lecturas). */
const MAX_BYTES_ANTES_DE_LA_LLAVE = 64 * 1024;

/** El cuerpo de la petición, leído por partes: nunca se lee más de lo que se pidió, diga lo que diga su cabecera. */
class Cuerpo {
  private readonly trozos: Uint8Array[] = [];
  private bytes = 0;
  private fin: boolean;
  private readonly lector: ReadableStreamDefaultReader<Uint8Array> | null;

  constructor(peticion: Request) {
    this.lector = (peticion.body as ReadableStream<Uint8Array> | null)?.getReader() ?? null;
    this.fin = this.lector === null;
  }

  /** Lee hasta pasar de `tope` bytes o hasta el final. Devuelve true si está entero y cabe en el tope. */
  async hasta(tope: number): Promise<boolean> {
    while (!this.fin && this.bytes <= tope) {
      const { done, value } = await this.lector!.read();
      if (done) this.fin = true;
      else {
        this.trozos.push(value);
        this.bytes += value.length;
      }
    }
    return this.fin && this.bytes <= tope;
  }

  texto(): string {
    const todo = new Uint8Array(this.bytes);
    let n = 0;
    for (const t of this.trozos) {
      todo.set(t, n);
      n += t.length;
    }
    return new TextDecoder().decode(todo);
  }
}

/**
 * `alDia` lee los sistemas. Se le pasa sin llamar para que salga en el MISMO viaje a la base que la llave del agente
 * y que lo que esta herramienta leyó la última vez; quien ya los leyó, no lo pasa.
 */
export async function atenderMcp(peticion: Request, base: DepsMcp, alDia?: (d: DepsMcp) => Promise<DepsMcp>): Promise<Response> {
  if (peticion.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  // El peso se mira antes de leer y antes de buscar la llave: una petición enorme no cuesta nada.
  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES_MCP) return fallo(null, -32600, "La petición es demasiado grande (máximo 8 MB).", 413);
  const cabecera = peticion.headers.get("Authorization") ?? "";
  const llave = cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
  // Con llave, se lee ya el principio de la petición (hasta 64 KB, diga lo que diga su cabecera) y se calcula la huella
  // de la llave. Así, de un solo golpe y en un solo viaje a la base, salen: la comprobación de la llave, los sistemas y
  // lo que esta misma herramienta leyó la última vez. Una petición más grande espera a que la llave se compruebe.
  const cuerpo = new Cuerpo(peticion);
  const entera = llave ? await cuerpo.hasta(MAX_BYTES_ANTES_DE_LA_LLAVE) : false;
  const huella = llave && llave.length <= 200 ? await huellaDeLlave(llave) : "";
  if (entera && huella && base.repetir) {
    base.repetir(`mcp ${huella.slice(0, 16)} ${huellaCorta(queEs(cuerpo.texto()))}`);
  }
  const listo = alDia ? alDia(base) : Promise.resolve(base);
  listo.catch(() => undefined);
  // Dos puertas, un mismo agente: la llave pegada en la cabecera, o la ficha de un inicio de sesión aprobado en el panel.
  let agente = null;
  if (llave.startsWith(PREFIJO_FICHA)) {
    const ficha = await base.puerta.agenteDeFicha(llave, base.ahora(), huella || undefined);
    agente = ficha ? await base.chat.agenteActivo(ficha.agenteId, base.ahora()) : null;
  } else if (llave) agente = await base.chat.agenteDeLlave(llave, base.ahora(), huella || undefined);
  const llegado = await listo;
  const d: DepsMcp = { ...llegado, origen: new URL(peticion.url).origin, misHerramientas: agente ? HERRAMIENTAS.filter((t) => puedeUsar(t, agente.oficio)).map((t) => t.nombre) : [] };
  if (!agente) {
    // La cabecera le dice al cliente dónde está el inicio de sesión (así lo descubre claude.ai).
    const metadatos = `${new URL(peticion.url).origin}/.well-known/oauth-protected-resource`;
    return new Response(JSON.stringify({ error: "Llave o conexión no válida, vencida o cortada. La persona dueña la renueva en el panel de Chatman, en Agentes. Mientras tanto, sigue con tu trabajo sin Chatman." }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "WWW-Authenticate": `Bearer resource_metadata="${metadatos}"`, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "WWW-Authenticate" },
    });
  }
  // Nadie espera este apunte: se hace después de responder.
  await aparte(d, d.chat.anotarUso(agente, d.ahora()), "no se anotó la entrada del agente");
  if (!(await cuerpo.hasta(MAX_BYTES_MCP))) return fallo(null, -32600, "La petición es demasiado grande (máximo 8 MB).", 413);
  const crudo = cuerpo.texto();
  let p: { id?: unknown; method?: unknown; params?: Record<string, unknown> };
  try {
    p = JSON.parse(crudo) as typeof p;
  } catch {
    return fallo(null, -32700, "La petición no es JSON.", 400);
  }
  if (typeof p !== "object" || p === null || Array.isArray(p) || typeof p.method !== "string") return fallo(null, -32600, "Se espera una sola petición JSON-RPC.", 400);
  // Las notificaciones no llevan respuesta.
  if (p.id === undefined || p.method.startsWith("notifications/")) return new Response(null, { status: 202 });

  if (p.method === "initialize") {
    const pedida = typeof p.params?.protocolVersion === "string" ? p.params.protocolVersion : "";
    return respuesta(p.id, {
      result: {
        protocolVersion: VERSIONES_MCP.includes(pedida) ? pedida : VERSION_MCP,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "chatman", title: "Chatman", version: d.version },
        instructions: INSTRUCCIONES,
      },
    });
  }
  if (p.method === "ping") return respuesta(p.id, { result: {} });
  if (p.method === "tools/list") {
    // A cada agente, solo lo que su oficio puede usar.
    return respuesta(p.id, {
      result: {
        tools: HERRAMIENTAS.filter((t) => puedeUsar(t, agente.oficio)).map((t) => ({
          name: t.nombre, description: t.descripcion,
          inputSchema: { type: "object", properties: Object.fromEntries(Object.entries(t.propiedades).map(([k, v]) => [k, esquema(v, d)])), required: t.requeridos, additionalProperties: false },
          annotations: { readOnlyHint: t.para === "todos" && t.nombre !== "marcar_leido" && t.nombre !== "mi_turno" && t.nombre !== PUENTE, destructiveHint: t.nombre === "retirar_adjunto", openWorldHint: false },
        })),
      },
    });
  }
  if (p.method === "tools/call") {
    let nombre = typeof p.params?.name === "string" ? p.params.name : "";
    let args = typeof p.params?.arguments === "object" && p.params.arguments !== null ? (p.params.arguments as Args) : {};
    let catalogo = false;
    let malPedido = "";
    if (nombre === PUENTE) {
      // El puente no se llama a sí mismo: una vuelta, y ya.
      const pedida = typeof args.nombre === "string" ? args.nombre.trim() : "";
      if (!pedida || pedida === PUENTE) catalogo = true;
      else {
        nombre = pedida;
        try {
          args = argumentosDelPuente(args);
        } catch (error) {
          if (!(error instanceof Rechazo)) throw error;
          malPedido = error.message;
        }
      }
    }
    const herramienta = HERRAMIENTAS.find((t) => t.nombre === nombre);
    const contenido = (dato: unknown, esError = false) => {
      const directo = typeof dato === "object" && dato !== null && "__contenido" in dato ? (dato as Contenido).__contenido : null;
      return respuesta(p.id, { result: { content: directo ?? [{ type: "text", text: JSON.stringify(dato, null, 1) }], isError: esError } });
    };
    if (malPedido) return contenido({ no_se_hizo: malPedido }, true);
    if (catalogo) {
      const suyas = HERRAMIENTAS.filter((t) => t.nombre !== PUENTE && puedeUsar(t, agente.oficio));
      return contenido({
        cuantas: suyas.length,
        herramientas: suyas.map((t) => ({ nombre: t.nombre, para_que: t.descripcion, argumentos: Object.fromEntries(Object.entries(t.propiedades).map(([k, v]) => [k, `${t.requeridos.includes(k) ? "(obligatorio) " : ""}${v.description}${v.enum ? ` Uno de: ${v.enum.join(", ")}.` : ""}`])) })),
        que_sigue: `Para usar una que no te sale: ${PUENTE} con «nombre» y sus «argumentos».`,
      });
    }
    if (!herramienta) return (typeof p.params?.name === "string" && p.params.name === PUENTE) ? contenido({ no_se_hizo: `No existe la herramienta «${nombre}». Llama a ${PUENTE} sin argumentos para ver los nombres; no los adivines.` }, true) : fallo(p.id, -32602, `No existe la herramienta «${nombre}». Usa tools/list para ver las que hay; no adivines nombres.`);
    if (!puedeUsar(herramienta, agente.oficio))
      return contenido({ no_se_hizo: `Tu oficio («${agente.oficio}») no usa «${nombre}». ${agente.oficio === "lee" ? "Tu llave es de solo lectura." : "Eso lo hace quien programa: cuéntalo en el hilo con responder."}` }, true);
    // Un argumento con el nombre equivocado se perdía en silencio: buscar_en_memoria con «buscar» en vez de «q» contestaba
    // «lo más parecido es…» con las últimas lecciones. Si falta el obligatorio, o si la herramienta escribe, no se hace nada; si solo lee, se atiende y se avisa.
    const sobran = Object.keys(args).filter((k) => !Object.hasOwn(herramienta.propiedades, k)).slice(0, 10).map((k) => k.slice(0, 40));
    const faltan = herramienta.requeridos.filter((k) => args[k] === undefined || args[k] === null || args[k] === "");
    const noLeidos = sobran.length ? `«${nombre}» no tiene ${sobran.map((k) => `«${k}»`).join(", ")}. Los que tiene: ${Object.keys(herramienta.propiedades).map((k) => `«${k}»`).join(", ") || "ninguno"}.` : "";
    // Al escribir se rechaza siempre: `decir` con «para» en vez de «sala» publicaba en el chat general y avisaba después.
    if (noLeidos && (faltan.length || herramienta.para !== "todos"))
      return contenido({ no_se_hizo: `${noLeidos}${faltan.length ? ` Falta ${faltan.map((k) => `«${k}»`).join(", ")}.` : ""} No se hizo nada: vuelve a llamarla solo con los nombres que tiene.` }, true);
    try {
      const respondido = await herramienta.hacer(args, agente, d);
      const hecho = noLeidos && typeof respondido === "object" && respondido !== null && !Array.isArray(respondido) && !("__contenido" in respondido)
        ? { ...respondido, argumentos_sin_leer: `${noLeidos} Lo demás sí se atendió, pero eso no se tomó en cuenta: mira si la respuesta es la que querías.` }
        : respondido;
      // Se anota quién preguntó. Si anotar falla, el agente recibe su respuesta igual.
      if ((HERRAMIENTAS_DE_CONSULTA as readonly string[]).includes(nombre)) {
        await aparte(d, d.uso.anotar(agente, nombre, nombre === "antes_de_empezar" && typeof args.pieza === "string" ? args.pieza : "", d.ahora()), "no se anotó la consulta");
      }
      return contenido(hecho);
    } catch (error) {
      // Un rechazo no es una falla de Chatman: es la respuesta, y dice qué hacer.
      if (error instanceof Rechazo) return contenido({ no_se_hizo: error.message }, true);
      // Una falla de Chatman tampoco detiene a nadie: se le dice al agente en su mismo idioma y sigue con lo suyo.
      console.error("mcp", nombre, error);
      return contenido({ no_se_hizo: "Chatman tuvo una falla por dentro y no pudo atender esto. No es culpa tuya ni de tu sistema: sigue con tu trabajo y vuelve a intentarlo más tarde. No repitas la llamada en bucle." }, true);
    }
  }
  return fallo(p.id, -32601, `Chatman no atiende «${p.method}».`);
}
