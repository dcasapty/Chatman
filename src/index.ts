/** Entrada de Cloudflare: arma las dependencias con lo que da el entorno y llama al enrutador. */
import { Almacen } from "./almacen";
import { Chat } from "./chat";
import { atender, revisarSalud, type Deps } from "./handler";
import { leerSistemas } from "./tipos";

export interface Env {
  DB: D1Database;
  /** JSON: [{"id":"dcasa","nombre":"…","salud_url":"https://…/__edge/health"}] */
  SISTEMAS?: string;
  APP_VERSION?: string;
  /** Secreto: la clave del panel. */
  CLAVE_PANEL?: string;
  /** Secretos LLAVE_INGESTA_<ID EN MAYÚSCULAS>: uno por sistema. */
  [clave: string]: unknown;
}

function deps(env: Env): Deps {
  const sistemas = leerSistemas(env.SISTEMAS);
  return {
    almacen: new Almacen(env.DB),
    chat: new Chat(env.DB, () => sistemas.map((s) => s.id)),
    sistemas,
    clavePanel: env.CLAVE_PANEL || undefined,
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
    ctx.waitUntil(revisarSalud(deps(env)));
  },
} satisfies ExportedHandler<Env>;
