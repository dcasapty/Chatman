/** Entrada de Cloudflare: arma las dependencias con lo que da el entorno y llama al enrutador. */
import { Borradores } from "./borradores";
import { Almacen } from "./almacen";
import { Memoria } from "./memoria";
import { Chat } from "./chat";
import { Media, type Deposito } from "./media";
import { Usuarios } from "./usuarios";
import { atender, tareasDeCadaHora, type Deps } from "./handler";
import { Puerta } from "./oauth";
import { Incidentes } from "./incidentes";
import { Avisos, type Avisador } from "./avisos";
import { Sistemas } from "./sistemas";
import { Decisiones } from "./decisiones";
import { Uso } from "./uso";
import { Repos } from "./repos";
import { Historial } from "./historial";
import { Mejoras } from "./mejoras";
import { Turnos } from "./turno";
import { Propuestas } from "./propuestas";
import { Respaldo } from "./respaldo";
import { leerSistemas } from "./tipos";

export interface Env {
  DB: D1Database;
  /** JSON: [{"id":"dcasa","nombre":"…","salud_url":"https://…/__edge/health"}]. Los de fábrica; los demás se crean en el panel. */
  SISTEMAS?: string;
  APP_VERSION?: string;
  /** El depósito de R2 para los archivos del chat. */
  MEDIA?: R2Bucket;
  /** Secreto: firma las sesiones y es la entrada de emergencia al panel. */
  CLAVE_PANEL?: string;
  /** Secreto: 32 letras o más al azar; firma las sesiones. */
  SECRETO_SESION?: string;
  /** Secretos de «Entrar con Google» (docs/DESPLIEGUE.md) y el correo de la primera persona dueña. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  DUENO_CORREO?: string;
  /** Opcional: una llave de GitHub SIN permisos. Los repositorios públicos se leen igual sin ella, con un tope menor. */
  LLAVE_GITHUB?: string;
  /** Secretos del bot de Telegram que manda los avisos al teléfono (docs/DESPLIEGUE.md). Sin ellos no sale ninguno. */
  TELEGRAM_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  /** La dirección pública del panel (https://…), para el enlace de los avisos de cada hora. No es secreto. */
  URL_PUBLICA?: string;
  /** Secretos LLAVE_INGESTA_<ID EN MAYÚSCULAS>: opcionales, para los de fábrica. La llave normal se crea en el panel. */
  [clave: string]: unknown;
}

/**
 * Los avisos salen por un bot de Telegram. La clave del bot va en la dirección, así que un fallo NUNCA se anota con la
 * dirección ni con el texto del error de red: solo con el número de la respuesta.
 */
function porTelegram(token: unknown, chat: unknown): Avisador | undefined {
  if (typeof token !== "string" || typeof chat !== "string" || !/^\d+:[\w-]{20,}$/.test(token) || !/^-?\d{3,20}$/.test(chat)) return undefined;
  return async (texto) => {
    let respuesta: Response;
    try {
      respuesta = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: texto.slice(0, 1000), disable_web_page_preview: true }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new Error("Telegram no respondió");
    }
    if (!respuesta.ok) throw new Error(`Telegram contestó ${respuesta.status}`);
  };
}

function deps(env: Env): Deps {
  const registro = new Sistemas(env.DB, leerSistemas(env.SISTEMAS));
  return {
    almacen: new Almacen(env.DB),
    registro,
    puerta: new Puerta(env.DB),
    chat: new Chat(env.DB, () => registro.ids(), () => registro.activos),
    memoria: new Memoria(env.DB, () => registro.ids()),
    usuarios: new Usuarios(env.DB),
    media: new Media(env.DB, env.MEDIA as unknown as Deposito | undefined),
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clienteId: env.GOOGLE_CLIENT_ID, secreto: env.GOOGLE_CLIENT_SECRET } : undefined,
    duenoCorreo: env.DUENO_CORREO || undefined,
    sistemas: registro.activos,
    secretoSesion: env.SECRETO_SESION || undefined,
    // La clave que se teclea: corta no vale.
    clavePanel: env.CLAVE_PANEL && env.CLAVE_PANEL.length >= 16 ? env.CLAVE_PANEL : undefined,
    llaveIngesta: (sistema) => {
      const valor = env[`LLAVE_INGESTA_${sistema.toUpperCase()}`];
      return typeof valor === "string" && valor.length >= 24 ? valor : undefined;
    },
    ahora: () => new Date(),
    version: env.APP_VERSION || "sin-version",
    traer: (entrada, opciones) => fetch(entrada, opciones),
    avisos: new Avisos(env.DB),
    incidentes: new Incidentes(env.DB, () => registro.ids()),
    uso: new Uso(env.DB),
    repos: new Repos(env.DB),
    historial: new Historial(env.DB, new Repos(env.DB)),
    mejoras: new Mejoras(env.DB, () => registro.ids()),
    turnos: new Turnos(env.DB),
    propuestas: new Propuestas(env.DB),
    llaveGithub: env.LLAVE_GITHUB || undefined,
    decisiones: new Decisiones(env.DB, new Almacen(env.DB)),
    borradores: new Borradores(env.DB),
    respaldo: new Respaldo(env.DB, env.MEDIA as unknown as Deposito | undefined),
    avisador: porTelegram(env.TELEGRAM_TOKEN, env.TELEGRAM_CHAT_ID),
    origenPublico: typeof env.URL_PUBLICA === "string" && /^https:\/\/[a-z0-9.-]+$/.test(env.URL_PUBLICA) ? env.URL_PUBLICA : undefined,
  };
}

export default {
  async fetch(peticion: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await atender(peticion, { ...deps(env), luego: (tarea) => ctx.waitUntil(tarea) });
    } catch (error) {
      console.error("chatman: error sin atender", error instanceof Error ? error.stack : error);
      return new Response("Algo falló en Chatman. Ya quedó anotado.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  },
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(tareasDeCadaHora(deps(env)));
  },
} satisfies ExportedHandler<Env>;
