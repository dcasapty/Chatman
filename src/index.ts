/** Entrada de Cloudflare: arma las dependencias con lo que da el entorno y llama al enrutador. */
import { Despertadores } from "./despertar";
import { Rondas } from "./rondas";
import { baseRapida, nuevaDespensa } from "./base_rapida";
import { Borradores } from "./borradores";
import { Leido } from "./leido";
import { Subidas } from "./subidas";
import { Almacen, type MedidaDeVelocidad } from "./almacen";
import { Memoria } from "./memoria";
import { Significado } from "./significado";
import { Chat } from "./chat";
import { Media, type Deposito } from "./media";
import { elevenLabs } from "./elevenlabs";
import { miniMax } from "./minimax";
import { Alfred } from "./alfred";
import { meta } from "./alfred_meta";
import { Voz, type Locutor } from "./voz";
import { Usuarios } from "./usuarios";
import { atender, tareasDeCadaHora, type Deps } from "./handler";
import { Puerta } from "./oauth";
import { Incidentes } from "./incidentes";
import { Avisos, type Avisador } from "./avisos";
import { Push } from "./push";
import { Sistemas } from "./sistemas";
import { Decisiones } from "./decisiones";
import { Uso } from "./uso";
import { Repos } from "./repos";
import { Historial } from "./historial";
import { Ramas } from "./ramas";
import { Mejoras } from "./mejoras";
import { Turnos } from "./turno";
import { Propuestas } from "./propuestas";
import { Encargos } from "./encargos";
import { Empujes } from "./empujes";
import { Respaldo } from "./respaldo";
import { leerSistemas } from "./tipos";
import { alVolver, comoEmpezar, fueSinSesion, galletaDeMarca, hayPendiente, nuevoProceso } from "./replicas";

export interface Env {
  DB: D1Database;
  /** JSON: [{"id":"dcasa","nombre":"…","salud_url":"https://…/__edge/health"}]. Los de fábrica; los demás se crean en el panel. */
  SISTEMAS?: string;
  APP_VERSION?: string;
  /** El depósito de R2 para los archivos del chat. */
  MEDIA?: R2Bucket;
  /** Workers AI: las voces que leen en voz alta. */
  AI?: Locutor;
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
  /** Opcional: la llave de ElevenLabs, para leer el chat con las voces que la persona dueña guardó allá. Gasta de su saldo. */
  LLAVE_ELEVENLABS?: string;
  /** Opcional: la llave de MiniMax, para leer con la voz que la persona dueña clonó allá. Gasta de su saldo. */
  LLAVE_MINIMAX?: string;
  /** El mismo secreto con el nombre que le puso la persona dueña al pegarlo directo en Cloudflare. */
  MINIMAX_API_KEY?: string;
  /** Opcional: la llave de los modelos de Meta, con la que piensa Alfred. Gasta por consumo; el tope del día lo pone Chatman. */
  META_API_KEY?: string;
  /** Secretos del bot de Telegram que manda los avisos al teléfono (docs/DESPLIEGUE.md). Sin ellos no sale ninguno. */
  TELEGRAM_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  /** La dirección pública del panel (https://…), para el enlace de los avisos de cada hora. No es secreto. */
  URL_PUBLICA?: string;
  /** Opcional: con cualquier valor, nadie lee de las copias de la base (src/replicas.ts). El freno de mano de la fase 2. */
  SIN_COPIAS?: string;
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

/** Qué tan al día está la memoria de este proceso (src/replicas.ts): la marca más nueva que vio y si alguien fue sin sesión. */
const VISTO = nuevoProceso();
let avisoMarcaRara = false;

/**
 * La base para esta visita. MIRAR una pantalla lleva una sesión, que puede leer de la copia más cercana, nunca más atrás
 * que lo que ya vio esta persona ni este proceso. Lo demás usa la base tal cual (la principal), como siempre, y lo deja
 * dicho (`fueSinSesion`). Con el valor SIN_COPIAS puesto, o si el entorno no sabe de sesiones, nadie usa sesión.
 * `volvio` se llama cuando la visita (o algo que dejó al fondo) terminó: devuelve la marca que se guarda en el navegador.
 */
function paraMirar(peticion: Request, env: Env): { db: D1Database; volvio: () => string; deMemoria: boolean } {
  const sinSesion = { db: env.DB, volvio: () => (fueSinSesion(VISTO), ""), deMemoria: true };
  const empezo = env.SIN_COPIAS || typeof env.DB.withSession !== "function" ? "" : comoEmpezar(peticion, VISTO);
  if (!empezo) return fueSinSesion(VISTO), sinSesion;
  try {
    const pendientes = VISTO.sinSesion;
    const sesion = env.DB.withSession(empezo);
    // Una sesión solo sabe preparar y mandar lotes; lo demás (lo usa la restauración) sigue yendo a la base.
    const db = { prepare: (sql: string) => sesion.prepare(sql), batch: (lista: D1PreparedStatement[]) => sesion.batch(lista), exec: (sql: string) => env.DB.exec(sql) };
    const volvio = (): string => {
      const { marca, rara } = alVolver(VISTO, empezo, pendientes, sesion.getBookmark());
      // Si Cloudflare cambia la forma de la marca, que se note: sin esto nadie guardaría marca y nadie lo sabría.
      if (rara && !avisoMarcaRara) (avisoMarcaRara = true), console.warn("chatman: la marca de la base llegó con una forma que no se conoce; no se guarda (src/replicas.ts, FORMA)");
      return marca;
    };
    // Con algo pendiente sin sesión no se contesta de memoria: la marca que se llevaría la persona no cubriría lo que vio.
    return { db: db as unknown as D1Database, volvio, deMemoria: !hayPendiente(VISTO) };
  } catch {
    return fueSinSesion(VISTO), sinSesion;
  }
}

/** Lo ya leído de la base, mientras viva este proceso. Cada visita lo comprueba contra los sellos (src/base_rapida.ts). */
const DESPENSA = nuevaDespensa();

function deps(env: Env): Deps {
  const registro = new Sistemas(env.DB, leerSistemas(env.SISTEMAS));
  return {
    almacen: new Almacen(env.DB),
    registro,
    puerta: new Puerta(env.DB),
    chat: new Chat(env.DB, () => registro.ids(), () => registro.activos),
    memoria: new Memoria(env.DB, () => registro.ids(), new Significado(env.DB, env.AI)),
    usuarios: new Usuarios(env.DB),
    media: new Media(env.DB, env.MEDIA as unknown as Deposito | undefined),
    voz: new Voz(env.DB, env.MEDIA as unknown as Deposito | undefined, env.AI, env.LLAVE_ELEVENLABS ? elevenLabs(env.LLAVE_ELEVENLABS, (e, o) => fetch(e, o)) : undefined, llaveDeMiniMax(env) ? miniMax(llaveDeMiniMax(env), (e, o) => fetch(e, o)) : undefined),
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
    push: new Push(env.DB),
    incidentes: new Incidentes(env.DB, () => registro.ids()),
    uso: new Uso(env.DB),
    repos: new Repos(env.DB),
    historial: new Historial(env.DB, new Repos(env.DB)),
    ramas: new Ramas(env.DB),
    mejoras: new Mejoras(env.DB, () => registro.ids()),
    turnos: new Turnos(env.DB),
    rondas: new Rondas(env.DB),
    propuestas: new Propuestas(env.DB),
    encargos: new Encargos(env.DB),
    empujes: new Empujes(env.DB),
    alfred: new Alfred(env.DB, typeof env.META_API_KEY === "string" && env.META_API_KEY.length >= 20 ? meta(env.META_API_KEY, (e, o) => fetch(e, o)) : undefined),
    despertadores: new Despertadores(env.DB, env.SECRETO_SESION || undefined, (e, o) => fetch(e, o)),
    llaveGithub: env.LLAVE_GITHUB || undefined,
    decisiones: new Decisiones(env.DB, new Almacen(env.DB)),
    borradores: new Borradores(env.DB),
    leido: new Leido(env.DB),
    subidas: new Subidas(env.DB),
    respaldo: new Respaldo(env.DB, env.MEDIA as unknown as Deposito | undefined),
    avisador: porTelegram(env.TELEGRAM_TOKEN, env.TELEGRAM_CHAT_ID),
    origenPublico: typeof env.URL_PUBLICA === "string" && /^https:\/\/[a-z0-9.-]+$/.test(env.URL_PUBLICA) ? env.URL_PUBLICA : undefined,
  };
}

/** La misma base, contando cada consulta que sale hacia ella (un lote cuenta como una: es un solo viaje). */
function contando(db: D1Database, cuenta: { consultas: number }): D1Database {
  // batch() necesita las sentencias de verdad, no sus envolturas: aquí se apunta cuál es cuál.
  const crudas = new WeakMap<object, D1PreparedStatement>();
  const envolver = (sentencia: D1PreparedStatement): D1PreparedStatement => {
    const envuelta = new Proxy(sentencia, {
      get(objeto, nombre) {
        const valor = Reflect.get(objeto, nombre, objeto);
        if (typeof valor !== "function") return valor;
        if (nombre === "bind") return (...a: unknown[]) => envolver(objeto.bind(...a));
        if (nombre === "all" || nombre === "first" || nombre === "run" || nombre === "raw") return (...a: unknown[]) => (cuenta.consultas++, (valor as (...x: unknown[]) => unknown).apply(objeto, a));
        return valor.bind(objeto);
      },
    });
    crudas.set(envuelta, sentencia);
    return envuelta;
  };
  return new Proxy(db, {
    get(objeto, nombre) {
      const valor = Reflect.get(objeto, nombre, objeto);
      if (typeof valor !== "function") return valor;
      if (nombre === "prepare") return (sql: string) => envolver(objeto.prepare(sql));
      if (nombre === "batch") return (lista: D1PreparedStatement[]) => (cuenta.consultas++, objeto.batch(lista.map((x) => crudas.get(x) ?? x)));
      return valor.bind(objeto);
    },
  });
}

/** Las medidas de velocidad esperan aquí y se guardan de a varias, después de responder: medir no frena a nadie. */
const MEDIDAS: MedidaDeVelocidad[] = [];
/**
 * En qué centro de datos corre este proceso. Cloudflare puede correr el programa lejos de quien lo visita (cerca de la
 * base) y desde dentro no se nota: se le pregunta una vez a la propia red, después de responder. "" mientras no se sabe.
 */
let correEn = "";
let preguntado = false;
function averiguarDondeCorre(ctx: ExecutionContext): void {
  if (preguntado) return;
  preguntado = true;
  ctx.waitUntil(
    fetch("https://www.cloudflare.com/cdn-cgi/trace")
      .then((r) => r.text())
      .then((t) => void (correEn = /^colo=([A-Z]{3})$/m.exec(t)?.[1] ?? ""))
      .catch(() => undefined),
  );
}
let ultimaGuardada = 0;
const SIN_MEDIR = /^\/(estilos\.css|icono\.svg|icono-512\.png|apple-touch-icon\.png|robots\.txt|manifiesto\.webmanifest|__salud)$/;

function medir(peticion: Request, env: Env, ctx: ExecutionContext, m: Pick<MedidaDeVelocidad, "ms" | "viajes" | "recordadas" | "modo">, detalle = ""): void {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  if (SIN_MEDIR.test(ruta)) return;
  // Un enlace de subida es un pase: no se anota en ninguna parte.
  let que = `${peticion.method} ${ruta.startsWith("/subir/") ? "/subir/N" : ruta.replace(/\d+/g, "N")}`;
  if (detalle) que += ` ${detalle}`;
  // Lo mismo para la voz: cuánto pasó en el teléfono desde el toque hasta que empezó a sonar.
  const oyo = Number(url.searchParams.get("t"));
  if (ruta === "/__visto" && url.searchParams.get("r") === "/oir") {
    if (!Number.isFinite(oyo) || oyo < 0 || oyo > 60000 || MEDIDAS.length > 200) return;
    que = "VISTO /oir (del toque al sonido)";
    m = { ...m, ms: Math.round(oyo), viajes: 0, modo: "teléfono" };
  } else if (ruta === "/__visto") {
    // El faro de una página: cuánto pasó desde que salió de aquí hasta que el teléfono la tuvo acomodada.
    const salio = Number(url.searchParams.get("n"));
    const pagina = url.searchParams.get("r") ?? "";
    const tardo = Date.now() - salio;
    if (!Number.isFinite(salio) || tardo < 0 || tardo > 60000 || !/^\/[\w/.-]{0,60}$/.test(pagina) || MEDIDAS.length > 200) return;
    que = `VISTO ${pagina.replace(/\d+/g, "N")}`;
    m = { ...m, ms: tardo, viajes: 0, modo: "teléfono" };
  }
  averiguarDondeCorre(ctx);
  // Por dónde entró la visita y, si es otro sitio, dónde corrió el programa: «PTY>SJC» es entrar por uno y correr en otro.
  const entro = String((peticion as Request & { cf?: { colo?: unknown } }).cf?.colo ?? "");
  const lugar = correEn && correEn !== entro ? `${entro}>${correEn}` : entro;
  MEDIDAS.push({ ...m, cuando: new Date().toISOString(), que, lugar });
  if (MEDIDAS.length < 8 && Date.now() - ultimaGuardada < 20000) return;
  ultimaGuardada = Date.now();
  const tanda = MEDIDAS.splice(0);
  // Va sin sesión, pero no cuenta como pendiente (src/replicas.ts): solo escribe medidas, no deja en la memoria nada que
  // una pantalla enseñe, y sale tan seguido que, si contara, casi nadie leería de una copia ni de memoria.
  ctx.waitUntil(new Almacen(baseRapida(env.DB, DESPENSA)).anotarVelocidad(tanda).catch(() => undefined));
}

/** La llave de MiniMax, venga de GitHub (LLAVE_MINIMAX) o puesta a mano en Cloudflare (MINIMAX_API_KEY). */
const llaveDeMiniMax = (env: Env): string => env.LLAVE_MINIMAX || env.MINIMAX_API_KEY || "";

export default {
  async fetch(peticion: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      // Cuánto tardó el servidor y cuántas veces fue a la base: se lee desde fuera (cabecera Server-Timing) para saber
      // dónde se va el tiempo sin adivinar. No dice nada de los datos.
      const cuenta = { consultas: 0 };
      const recordadas = DESPENSA.entradas.size;
      const t0 = Date.now();
      // De abajo arriba: la base de verdad, el contador de viajes y la capa que junta, recuerda y sella.
      const mirando = paraMirar(peticion, env);
      const rapida = baseRapida(contando(mirando.db, cuenta), DESPENSA);
      const respuesta = await atender(peticion, {
        ...deps({ ...env, DB: rapida }),
        visita: (fiarse) => rapida.visita(fiarse && mirando.deMemoria),
        repetir: (clave) => rapida.repetir(clave),
        // Al volver el viaje que comprueba lo servido de memoria, la marca del proceso avanza hasta ahí.
        comprobar: () => rapida.comprobar().finally(() => void mirando.volvio()),
        despues: (grupo, claves) => rapida.despues(grupo, claves),
        escribio: () => rapida.escribio(),
        deMemoria: () => rapida.deMemoria(),
        // Lo que queda al fondo también puede escribir: al terminar, la marca del proceso avanza hasta ahí.
        luego: (tarea) => ctx.waitUntil(tarea.finally(() => void mirando.volvio())),
      });
      const cabeceras = new Headers(respuesta.headers);
      cabeceras.delete("X-Medida");
      // Hasta dónde de la base llegó lo que se leyó: el navegador lo guarda, y su próxima lectura no será más vieja que esta.
      const galleta = galletaDeMarca(peticion, mirando.volvio());
      if (galleta) cabeceras.append("Set-Cookie", galleta);
      // Cuánto tardó, cuántos viajes hizo a la base y cuánto tenía recordado al llegar (0 = el programa recién despertó).
      cabeceras.set("Server-Timing", `total;dur=${Date.now() - t0}, base;desc="${cuenta.consultas} viajes", memoria;desc="${recordadas} recordadas${rapida.deMemoria() ? ", de memoria" : ""}"`);
      medir(peticion, env, ctx, { ms: Date.now() - t0, viajes: cuenta.consultas, recordadas, modo: rapida.deMemoria() ? "memoria" : "base" }, decodeURIComponent(respuesta.headers.get("X-Medida") ?? ""));
      return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: cabeceras });
    } catch (error) {
      console.error("chatman: error sin atender", error instanceof Error ? error.stack : error);
      return new Response("Algo falló en Chatman. Ya quedó anotado.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  },
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // Las tareas de cada hora van a la principal, sin sesión, y llenan la memoria del proceso: se dice antes y después.
    fueSinSesion(VISTO);
    ctx.waitUntil(tareasDeCadaHora(deps({ ...env, DB: baseRapida(env.DB, DESPENSA) })).finally(() => fueSinSesion(VISTO)));
    // Las medidas de velocidad se guardan una semana.
    ctx.waitUntil(new Almacen(baseRapida(env.DB, DESPENSA)).podarVelocidad(new Date(Date.now() - 7 * 86400000).toISOString()).catch(() => undefined).finally(() => fueSinSesion(VISTO)));
  },
} satisfies ExportedHandler<Env>;
