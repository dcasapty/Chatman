/** Lo común de todas las respuestas: lo que recibe Chatman (`Deps`), los topes y las cabeceras de seguridad. */
import type { Despertadores } from "./despertar";
import type { Rondas } from "./rondas";
import type { Voz } from "./voz";
import type { Alfred } from "./alfred";
import type { Almacen } from "./almacen";
import { Chat } from "./chat";
import { Media } from "./media";
import { Usuarios, type Google } from "./usuarios";
import type { Memoria } from "./memoria";
import type { Puerta } from "./oauth";
import { type Incidentes } from "./incidentes";
import { type Avisador, type Avisos } from "./avisos";
import type { Push } from "./push";
import type { Sistemas } from "./sistemas";
import type { Decisiones } from "./decisiones";
import type { Uso } from "./uso";
import type { Repos } from "./repos";
import type { Historial } from "./historial";
import type { Ramas } from "./ramas";
import type { Mejoras } from "./mejoras";
import type { Turnos } from "./turno";
import type { Propuestas } from "./propuestas";
import type { Encargos } from "./encargos";
import type { Empujes } from "./empujes";
import type { Respaldo } from "./respaldo";
import type { Borradores } from "./borradores";
import type { Leido } from "./leido";
import type { Subidas } from "./subidas";
import { TIPOS, type Tipo } from "./paginas";
import { type Sistema } from "./tipos";

export const MAX_BYTES_FICHA = 8 * 1024 * 1024;

export const MAX_INTENTOS = 8;

export const VENTANA_INTENTOS_MS = 15 * 60 * 1000;

export const PLAZO_SALUD_MS = 15000;

/** Un envío del panel con archivos: por debajo del tope de Cloudflare para una petición. */
export const MAX_BYTES_ENVIO = 40 * 1024 * 1024;

/** El secreto que firma las sesiones tiene que ser largo y al azar: no es algo que una persona teclee. */
export const MIN_SECRETO_SESION = 32;

export interface Deps {
  almacen: Almacen;
  chat: Chat;
  memoria: Memoria;
  usuarios: Usuarios;
  media: Media;
  /** Las voces que leen en voz alta. */
  voz: Voz;
  /** Los dos secretos de Google; sin ellos solo se entra con la clave de emergencia. */
  google?: Google;
  /** El correo de la primera persona dueña (secreto DUENO_CORREO): la única cuenta que nace sin invitación. */
  duenoCorreo?: string;
  /** El registro de sistemas (en la base). `sistemas` son los activos, leídos al empezar cada petición. */
  registro: Sistemas;
  sistemas: readonly Sistema[];
  /** La puerta de inicio de sesión de los agentes (OAuth), para claude.ai y otros clientes sin llave pegada. */
  puerta: Puerta;
  /**
   * El secreto SECRETO_SESION firma las sesiones. Va aparte de la clave que se teclea: si firmara la misma clave,
   * cualquiera podría probar claves en su casa contra una galleta. Sin él el panel no abre.
   */
  secretoSesion: string | undefined;
  /** El secreto CLAVE_PANEL: la entrada de emergencia. Sin él solo se entra con Google. */
  clavePanel: string | undefined;
  /** Llave de fichas guardada como secreto (LLAVE_INGESTA_<ID>). Es opcional: la normal se crea en el panel. */
  llaveIngesta: (sistema: string) => string | undefined;
  ahora: () => Date;
  /** Avisa a la base rápida de que empieza otra visita: lo recordado se vuelve a comprobar (src/base_rapida.ts). */
  visita?: (fiarse?: boolean) => void;
  /** Si se respondió de memoria: ¿algo de lo servido ya había cambiado? Y lo que la base rápida hace después de responder. */
  comprobar?: () => Promise<boolean>;
  despues?: (grupo: string, claves: string[]) => Promise<void>;
  escribio?: () => boolean;
  deMemoria?: () => boolean;
  /** Le dice a la base rápida qué pantalla es, para que adelante lo que esa pantalla leyó la última vez. */
  repetir?: (clave: string) => void;
  version: string;
  traer: typeof fetch;
  avisos: Avisos;
  push: Push;
  incidentes: Incidentes;
  /** Quién pregunta antes de tocar. */
  uso: Uso;
  respaldo: Respaldo;
  /** Lo escrito sin enviar, y el freno del envío repetido. */
  borradores: Borradores;
  leido: Leido;
  /** Los enlaces de un solo uso para subir un archivo. */
  subidas: Subidas;
  /** «No lo necesita» y «son la misma cosa». */
  decisiones: Decisiones;
  repos: Repos;
  historial: Historial;
  /** Las ramas y las versiones estables de cada repositorio. */
  ramas: Ramas;
  mejoras: Mejoras;
  turnos: Turnos;
  /** A qué hora trabaja cada agente en qué negocio. */
  rondas: Rondas;
  propuestas: Propuestas;
  /** Lo que la persona dueña tiene que hacer con sus manos. */
  encargos: Encargos;
  /** «Que continúe»: lo que la persona dueña le pidió seguir a un agente. */
  empujes: Empujes;
  /** El mayordomo: su interruptor, su freno y su parte diario. Sin la llave del modelo existe, pero no piensa. */
  alfred: Alfred;
  /** Para que un agente empiece en el momento en que se le aprueba algo. */
  despertadores: Despertadores;
  /** Opcional (secreto LLAVE_GITHUB): solo para que GitHub deje preguntar más seguido. */
  llaveGithub?: string;
  /** Otro canal además de las notificaciones propias (`push`): un bot de Telegram, si se configuró. */
  avisador?: Avisador;
  /** La dirección pública del panel, para poner el enlace en el aviso cuando no hay una visita de donde sacarla. */
  origenPublico?: string;
  /** Deja algo andando después de responder (lo da Cloudflare). Sin él, se espera a que termine. */
  luego?: (tarea: Promise<unknown>) => void;
}

export const SEGURIDAD: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  // «same-origin» y no «no-referrer»: con «no-referrer» el navegador manda «Origin: null» en los formularios y el
  // panel no podría saber que vienen de él mismo.
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
};

/** La única pantalla con un guion (propio, nunca de terceros) es la de Avisos: el permiso de notificaciones no se puede pedir sin él. */
export const CON_GUION: Record<string, string> = { "Content-Security-Policy": `${SEGURIDAD["Content-Security-Policy"].replace("media-src 'self'", "media-src 'self' blob:")}; script-src 'self'; connect-src 'self'; worker-src 'self'` };

export function html(cuerpo: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(cuerpo, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SEGURIDAD, ...extra } });
}

export function json(dato: unknown, status = 200): Response {
  return new Response(JSON.stringify(dato), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function redirigir(a: string, extra: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { Location: a, "Cache-Control": "no-store", ...extra } });
}

export function esTipo(valor: string | null): valor is Tipo {
  return TIPOS.some(([t]) => t === valor);
}
