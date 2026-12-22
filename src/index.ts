/** Entrada de Cloudflare: arma las dependencias con lo que da el entorno y llama al enrutador. */
import { Almacen } from "./almacen";
import { Memoria } from "./memoria";
import { Chat } from "./chat";
import { Media, type Deposito } from "./media";
import { Usuarios } from "./usuarios";
import { atender, tareasDeCadaHora, type Deps } from "./handler";
import { Puerta } from "./oauth";
import { Sistemas } from "./sistemas";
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
  /** Secretos LLAVE_INGESTA_<ID EN MAYÚSCULAS>: opcionales, para los de fábrica. La llave normal se crea en el panel. */
  [clave: string]: unknown;
}

function deps(env: Env): Deps {
  const registro = new Sistemas(env.DB, leerSistemas(env.SISTEMAS));
  return {
    almacen: new Almacen(env.DB),
    registro,
    puerta: new Puerta(env.DB),
    chat: new Chat(env.DB, () => registro.ids()),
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
  };
}

export default {
  async fetch(peticion: Request, env: Env): Promise<Response> {
    try {
      return await atender(peticion, deps(env));
    } catch (error) {
      console.error("chatman: error sin atender", error instanceof Error ? error.stack : error);
      return new Response("Algo falló en Chatman. Ya quedó anotado.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  },
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(tareasDeCadaHora(deps(env)));
  },
} satisfies ExportedHandler<Env>;
