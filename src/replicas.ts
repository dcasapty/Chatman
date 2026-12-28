/**
 * La base, más cerca de quien mira. La base principal vive lejos (oeste de Norteamérica) y cada viaje a ella cuesta unas 80
 * milésimas. Cloudflare puede tener copias de solo lectura cerca de donde corre el programa; para usarlas hay que leer
 * dentro de una «sesión», que empieza diciendo qué tan al día tiene que estar lo que se lea (docs/PLAN_RENDIMIENTO.md, fase 2).
 *
 * Aquí se decide eso, sin nada de Cloudflare:
 * - MIRAR una pantalla del panel se puede leer de una copia, pero nunca más vieja que lo que esa persona ya vio o escribió:
 *   su navegador guarda la «marca» de lo último que leyó (una galleta) y la copia espera hasta estar al menos ahí.
 * - ESCRIBIR, y todo lo de los agentes, las fichas y las tareas de cada hora, va siempre a la base principal (regla 12 de CLAUDE.md).
 *   Como eso también llena la memoria del proceso, la siguiente visita que mira empieza en la principal (ver `Proceso`).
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

/** ¿Es mirar una pantalla del panel? Lo demás (escribir, agentes, fichas, subidas, lo interno) va a la principal, sin sesión. */
export function esMirar(peticion: Request): boolean {
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return false;
  const ruta = new URL(peticion.url).pathname;
  return !(ruta === "/mcp" || ruta.startsWith("/subir/") || ruta.startsWith("/ingesta") || ruta.startsWith("/oauth") || ruta.startsWith("/.well-known") || ruta.startsWith("/entrar") || ruta.startsWith("/__"));
}

/** Quien acaba de escribir en el panel (la misma galleta de src/handler.ts): la página siguiente tiene que traer lo suyo. */
export const acabaDeEscribir = (peticion: Request): boolean => /(?:^|;\s*)recien=1/.test(peticion.headers.get("Cookie") ?? "");

/** La marca que trae el navegador, si tiene forma de marca. */
export function marcaDe(peticion: Request): string {
  const valor = new RegExp(`(?:^|;\\s*)${NOMBRE}=([^;]*)`).exec(peticion.headers.get("Cookie") ?? "")?.[1] ?? "";
  return FORMA.test(valor) ? valor : "";
}

/** La más nueva de dos marcas. Las de D1 se ordenan como texto: la mayor es la más reciente. */
export const masNueva = (a: string, b: string): string => (a > b ? a : b);

/**
 * Lo que un proceso sabe de qué tan al día está su memoria (src/base_rapida.ts). `marca`: la más nueva que vio leyendo con
 * sesión. `sinSesion`: cuántas veces alguien fue a la base SIN sesión (un agente, un formulario, la tarea de cada hora, las
 * medidas): eso también llena la memoria, y de eso no hay marca. `alDia`: hasta cuál de esas veces cubre la marca. Mientras
 * los dos números no sean iguales, la memoria puede saber más que la marca. La cuenta nunca vuelve a cero: así una visita
 * que termina tarde no da por cubierto lo que entró después de que ella empezó.
 */
export interface Proceso {
  marca: string;
  sinSesion: number;
  alDia: number;
}
export const nuevoProceso = (): Proceso => ({ marca: "", sinSesion: 0, alDia: 0 });

/**
 * ¿La memoria del proceso puede saber más que su marca? Entonces a quien mira no se le contesta de memoria: la marca que se
 * llevaría no cubriría lo que vio, y en otro proceso podría leer de una copia algo más viejo. Espera su viaje a la principal.
 */
export const hayPendiente = (proceso: Proceso): boolean => proceso.sinSesion !== proceso.alDia;

/** Alguien fue a la base principal sin sesión. Se dice al empezar y al terminar: lo que escribió pudo entrar en cualquier momento. */
export const fueSinSesion = (proceso: Proceso): void => void proceso.sinSesion++;

/**
 * Con qué empieza la sesión de esta visita; "" si no lleva sesión (no es mirar). Empieza en la base PRINCIPAL quien acaba
 * de escribir (su marca tiene que incluir lo suyo, y no depender de cuánto dure la galleta «recien») y quien llega a un proceso
 * que supo algo sin sesión: el primer viaje trae los sellos de la principal y una marca que ya lo incluye todo. Si no, en
 * la marca más nueva entre la de la persona y la del proceso: nadie lee de una copia más atrasada que lo que ya vio.
 */
export function comoEmpezar(peticion: Request, proceso: Proceso): string {
  if (!esMirar(peticion)) return "";
  if (acabaDeEscribir(peticion) || hayPendiente(proceso)) return PRINCIPAL;
  return masNueva(marcaDe(peticion), proceso.marca) || CUALQUIERA;
}

/**
 * Volvió una visita con sesión (o terminó algo que dejó al fondo): la marca del proceso avanza. Si empezó en la principal, el
 * proceso queda al día hasta lo que había cuando empezó (`pendientes`); lo que entró después sigue pendiente. Devuelve la marca
 * que se le guarda a la persona: la del proceso, porque una página servida de memoria pudo traer algo más nuevo que su propio
 * viaje. "" si no hay nada que guardar; `rara` avisa de una marca con una forma que no se conoce (Cloudflare la cambió).
 */
export function alVolver(proceso: Proceso, empezo: string, pendientes: number, marca: string | null | undefined): { marca: string; rara: boolean } {
  // Sin viaje propio (la página salió de memoria): se lleva igual la marca del proceso, que es de donde salió esa memoria.
  if (!marca) return { marca: proceso.marca, rara: false };
  if (!FORMA.test(marca)) return { marca: "", rara: true };
  proceso.marca = masNueva(proceso.marca, marca);
  if (empezo === PRINCIPAL && pendientes > proceso.alDia) proceso.alDia = pendientes;
  return { marca: proceso.marca, rara: false };
}

/** La galleta que guarda la marca en el navegador, o "" si no hay nada nuevo que guardar. */
export function galletaDeMarca(peticion: Request, marca: string | null | undefined): string {
  if (!marca || !FORMA.test(marca) || marca <= marcaDe(peticion)) return "";
  return `${NOMBRE}=${marca}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DURA_S}`;
}
