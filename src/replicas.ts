/**
 * La base, más cerca de quien mira. La base principal vive lejos (oeste de Norteamérica) y cada viaje a ella cuesta unas 80
 * milésimas. Cloudflare puede tener copias de solo lectura cerca de donde corre el programa; para usarlas hay que leer
 * dentro de una «sesión», que empieza diciendo qué tan al día tiene que estar lo que se lea (docs/PLAN_RENDIMIENTO.md, fase 2).
 *
 * Aquí se decide eso, sin nada de Cloudflare:
 * - MIRAR una pantalla del panel se puede leer de una copia, pero nunca más vieja que lo que esa persona ya vio o escribió:
 *   su navegador guarda la «marca» de lo último que leyó (una galleta) y la copia espera hasta estar al menos ahí.
 * - ESCRIBIR, y todo lo de los agentes, las fichas y las tareas de cada hora, va siempre a la base principal (regla 12 de CLAUDE.md).
 *
 * Mientras las copias no estén encendidas en Cloudflare, una sesión lee de la principal igual que antes: nada cambia.
 */

/** Empezar en la base principal: lo que se lea es lo último que hay. */
export const PRINCIPAL = "first-primary";
/** Empezar donde sea más cerca: sirve cuando nadie vio todavía nada más nuevo. */
export const CUALQUIERA = "first-unconstrained";

const NOMBRE = "marca";
/** Una marca de D1: grupos de letras y números unidos por guiones. Cualquier otra cosa no se le pasa a la base. */
const FORMA = /^[0-9a-f]{8}(?:-[0-9a-f]{8,64}){1,6}$/i;
/** La marca solo sirve un rato: pasado ese tiempo cualquier copia ya la alcanzó. */
const DURA_S = 3600;

/** ¿Es mirar una pantalla del panel? Lo demás (escribir, agentes, fichas, subidas, lo interno) va a la principal. */
export function esMirar(peticion: Request): boolean {
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return false;
  const ruta = new URL(peticion.url).pathname;
  if (ruta === "/mcp" || ruta.startsWith("/subir/") || ruta.startsWith("/ingesta") || ruta.startsWith("/oauth") || ruta.startsWith("/.well-known") || ruta.startsWith("/entrar") || ruta.startsWith("/__")) return false;
  // Quien acaba de escribir lee de la principal: la página siguiente tiene que traer lo suyo (la misma galleta de src/handler.ts).
  return !/(?:^|;\s*)recien=1/.test(peticion.headers.get("Cookie") ?? "");
}

/** La marca que trae el navegador, si tiene forma de marca. */
export function marcaDe(peticion: Request): string {
  const valor = new RegExp(`(?:^|;\\s*)${NOMBRE}=([^;]*)`).exec(peticion.headers.get("Cookie") ?? "")?.[1] ?? "";
  return FORMA.test(valor) ? valor : "";
}

/** La más nueva de dos marcas. Las de D1 se ordenan como texto: la mayor es la más reciente. */
export const masNueva = (a: string, b: string): string => (a > b ? a : b);

/**
 * Con qué empieza la sesión de esta visita. `delProceso` es la marca más nueva que este proceso ha visto: lo que recuerda
 * (src/base_rapida.ts) viene de ahí, así que no puede leer de una copia más atrasada que su propia memoria.
 */
export function comoEmpezar(peticion: Request, delProceso: string): string {
  if (!esMirar(peticion)) return PRINCIPAL;
  return masNueva(marcaDe(peticion), delProceso) || CUALQUIERA;
}

/** La galleta que guarda la marca en el navegador, o "" si no hay nada nuevo que guardar. */
export function galletaDeMarca(peticion: Request, marca: string | null | undefined): string {
  if (!marca || !FORMA.test(marca) || marca <= marcaDe(peticion)) return "";
  return `${NOMBRE}=${marca}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DURA_S}`;
}
