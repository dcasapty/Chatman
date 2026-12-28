/** El enrutador de Chatman. No depende de Cloudflare: recibe lo que necesita (`Deps`) y devuelve una respuesta.
 * Aquí solo se decide a quién le toca; cada tema vive en su archivo (http, entrada, ingesta_http, pantallas, acciones, tareas). */
import { enDescanso } from "./turno";
import { GUION_DE_VISTO, RUTA_DE_VISTO } from "./guion_visto";
import { GUION_DE_COPIAR, RUTA_DE_COPIAR } from "./guion_copiar";
import { GUION_DE_MEMORIA, RUTA_DE_MEMORIA } from "./guion_memoria";
import { subir } from "./subida_http";
import { atenderMcp } from "./mcp";
import { autorizar, GALLETA_PEDIDO_BORRADA, oauthPublico, pedidoPendiente } from "./puerta_http";
import { ESTILOS, RUTA_ESTILOS } from "./estilos";
import { GUION_DEL_CHAT, RUTA_DEL_GUION } from "./guion_chat";
import { ICONO_SVG, LOGO_SVG, ICONOS_PNG } from "./iconos";
import { h, llevandoLoEscrito, MANIFIESTO, paginaNoEncontrada, paginaSinConfigurar } from "./paginas";
import { GALLETA_BORRADA, type Sesion } from "./sesion";
import { MIN_SECRETO_SESION, type Deps, html, json, redirigir } from "./http";
import { ingestaDeContexto, ingesta } from "./ingesta_http";
import { entrar, entrarConGoogle, vieneDelPanel, personaDe, personaDeSesion, sesionDe, esperanPor, vestir } from "./entrada";
import { GUION_DE_AVISOS, GUION_DEL_APARATO } from "./push";
import { verMedia, verVozDeMensaje, verMuestraDeVoz, pantalla } from "./pantallas";
import { escribir } from "./acciones";
import { dondeEstaba, GALLETA_VOLVER_BORRADA, sinSesion } from "./sin_sesion";
import { alDia, revisarAvisos } from "./tareas";

export * from "./http";
export { revisarAvisos, revisarSalud, tareasDeCadaHora } from "./tareas";

/** Los agentes entran por aquí, cada uno con su llave o con su inicio de sesión. No usa la sesión del panel. */
async function mcp(peticion: Request, url: URL, base: Deps): Promise<Response> {
  let deps = base;
  // Si un agente nombra a Alfred, se sabe por lo que mandó: sin un viaje más a la base.
  const loNombra = peticion.method === "POST" && /@alfred/i.test(await peticion.clone().text().catch(() => ""));
  const respuesta = await atenderMcp(peticion, base, async () => (deps = await alDia(base)));
  // Lo urgente no espera a la revisión de cada hora: se mira al momento, sin frenar la respuesta al agente.
  if (peticion.method === "POST" && respuesta.status === 200) {
    const tarea = revisarAvisos(deps, url.origin, true).catch((error) => console.error("chatman: el aviso falló", error instanceof Error ? error.message : error));
    if (deps.luego) deps.luego(tarea);
    else await tarea;
    // Alfred le contesta al agente al fondo, sin esperar a la pasada de la hora: una sesión no dura una hora.
    // De madrugada (su descanso) no: lo del agente queda pendiente y sale en la primera pasada de la mañana.
    if (loNombra && !enDescanso(deps.ahora())) {
      // Una sola respuesta por pedido: el fondo dura 30 segundos, y lo demás lo recoge la pasada de la hora.
      const suya = deps.alfred.pendientes(deps, deps.ahora(), 1).catch(() => undefined);
      if (deps.luego) deps.luego(suya);
      else await suya;
    }
  }
  return respuesta;
}

/** Los únicos guiones de Chatman: los dos de las notificaciones (src/push.ts), el del chat, el que marca lo nuevo como visto y el que copia el estado de las ramas. */
const GUIONES: Readonly<Record<string, string>> = { "/avisos.js": GUION_DE_AVISOS, "/aparato.js": GUION_DEL_APARATO, "/chat.js": GUION_DEL_CHAT, "/visto.js": GUION_DE_VISTO, "/copiar.js": GUION_DE_COPIAR, "/memoria.js": GUION_DE_MEMORIA };

/** Las pantallas del menú: las que se dejan listas en memoria después de cada respuesta. */
const PESTANAS = ["/", "/chat", "/memoria", "/mejoras", "/ajustes"];
/** Quien acaba de escribir algo no recibe la página siguiente de memoria: la recibe leída de la base. */
const GALLETA_RECIEN = "recien=1; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=5";
/** Si comprobar tarda más que esto, la página no se recarga sola: la persona ya pudo empezar a escribir. */
const MAX_MS_PARA_RECARGAR_SOLA = 400;

/**
 * Mirar una pantalla del panel se contesta de memoria, sin esperar a la base, y se comprueba mientras viaja la página
 * (`conCola`). No vale para quien acaba de escribir, para quien recarga a propósito ni para lo que no es una página.
 */
function seMiraDeMemoria(peticion: Request, ruta: string): boolean {
  if (peticion.method !== "GET" || ruta === "/oauth/autorizar") return false;
  if (!(peticion.headers.get("Accept") ?? "").includes("text/html")) return false;
  if (/(^|;\s*)recien=1/.test(peticion.headers.get("Cookie") ?? "")) return false;
  return !/no-cache|max-age=0/.test(peticion.headers.get("Cache-Control") ?? "");
}

/**
 * Manda la página ya armada y deja abierto el final. Cuando llega la comprobación de la base: si nada de lo mostrado
 * había cambiado, se cierra tal cual; si algo cambió, se agrega al final un aviso y, si fue rápido, la orden de
 * recargarse sola. Así lo viejo dura en pantalla lo que tarda un viaje, y nunca se queda sin corregir.
 */
function conCola(respuesta: Response, comprobar: () => Promise<boolean>, url: URL): Response {
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.delete("Content-Length");
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const salida = writable.getWriter();
  const letras = new TextEncoder();
  const empezo = Date.now();
  void (async () => {
    try {
      const texto = await respuesta.text();
      const corte = texto.lastIndexOf("</body>");
      if (corte < 0) {
        await salida.write(letras.encode(texto));
        return;
      }
      await salida.write(letras.encode(texto.slice(0, corte)));
      const viejo = await comprobar().catch(() => false);
      await salida.write(letras.encode((viejo ? colaDeNovedad(texto, url, Date.now() - empezo) : "") + texto.slice(corte)));
    } catch {
      // Quien leía se fue: no hay a quién avisar.
    } finally {
      await salida.close().catch(() => undefined);
    }
  })();
  return new Response(readable, { status: respuesta.status, headers: cabeceras });
}

function colaDeNovedad(pagina: string, url: URL, tardo: number): string {
  const enlace = `<p class="novedad" role="status"><a href="${h(url.pathname + url.search)}">Hay novedades · Actualizar</a></p>`;
  // Donde se escribe, el aviso se lleva lo escrito, igual que los demás enlaces de esa pantalla.
  const formulario = /<form class="[^"]*" id="(escribir|responder)"/.exec(pagina)?.[1];
  return (tardo <= MAX_MS_PARA_RECARGAR_SOLA ? '<meta http-equiv="refresh" content="0">' : "") + (formulario ? llevandoLoEscrito(enlace, formulario) : enlace);
}

/** Lo que se hace con la respuesta del panel antes de entregarla. */
async function alSalir(peticion: Request, base: Deps, url: URL, sesion: Sesion, respuesta: Response): Promise<Response> {
  if (peticion.method !== "GET") {
    // Marcar algo como leído no es «acabar de escribir»: la página siguiente sale de memoria, sin esperar.
    if (!base.escribio?.() || url.pathname === "/chat/leido" || url.pathname === "/visto") return respuesta;
    const marcada = new Response(respuesta.body, respuesta);
    marcada.headers.append("Set-Cookie", GALLETA_RECIEN);
    return marcada;
  }
  if (respuesta.status !== 200 || !(respuesta.headers.get("Content-Type") ?? "").startsWith("text/html")) return respuesta;
  // Después de responder: las pantallas del menú quedan al día en memoria, para que el siguiente toque no espere.
  const tarea = base.despues?.(String(sesion.uid), PESTANAS.map((p) => `GET ${p} ${sesion.uid}`)).catch(() => undefined);
  if (tarea) {
    if (base.luego) base.luego(tarea);
    else await tarea;
  }
  // El faro: una imagen invisible que el teléfono pide cuando ya acomodó la página. Con la hora de salida en su
  // dirección, el servidor sabe cuánto tardó de verdad en llegar y armarse allá (src/index.ts, «VISTO»).
  const texto = await respuesta.text();
  const corte = texto.lastIndexOf("</body>");
  const faro = `<img class="faro" src="/__visto?n=${Date.now()}&amp;r=${encodeURIComponent(url.pathname)}" alt="" width="1" height="1" loading="lazy" decoding="async">`;
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.delete("Content-Length");
  const conFaro = new Response(corte < 0 ? texto : texto.slice(0, corte) + faro + texto.slice(corte), { status: 200, headers: cabeceras });
  return base.deMemoria?.() && base.comprobar ? conCola(conFaro, base.comprobar, url) : conFaro;
}

/** Un punto transparente (GIF de 1 × 1). */
const PUNTO = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

export async function atender(peticion: Request, base: Deps): Promise<Response> {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  // Los estilos y el icono no necesitan la base.
  const sinBase = ruta === "/__visto" || ruta === "/estilos.css" || ruta === "/icono.svg" || ruta === "/logo.svg" || Object.hasOwn(GUIONES, ruta) || Object.hasOwn(ICONOS_PNG, ruta) || ruta === "/robots.txt" || ruta === "/manifiesto.webmanifest";
  // En el panel, la persona y los sistemas se leen a la vez: cada viaje seguido a la base es una espera más al cambiar de página.
  const secreto = base.secretoSesion;
  const delPanel = !sinBase && ruta !== "/mcp" && !ruta.startsWith("/subir/") && !ruta.startsWith("/ingesta") && !ruta.startsWith("/__") && !!secreto && secreto.length >= MIN_SECRETO_SESION;
  // Primero la firma de la sesión, que no va a la base. Con ella buena, salen a la vez (en un solo viaje) la persona,
  // los sistemas y todo lo que esta misma pantalla leyó la última vez.
  const sesion = delPanel ? await sesionDe(peticion, base, secreto) : null;
  base.visita?.(!!sesion && seMiraDeMemoria(peticion, ruta));
  const respuesta = await porDentro(peticion, base, url, ruta, sinBase, delPanel, sesion);
  return sesion ? alSalir(peticion, base, url, sesion, respuesta) : respuesta;
}

async function porDentro(peticion: Request, base: Deps, url: URL, ruta: string, sinBase: boolean, delPanel: boolean, sesion: Sesion | null): Promise<Response> {
  if (sesion) base.repetir?.(`${peticion.method} ${ruta}${url.search} ${sesion.uid}`);
  const quien = delPanel ? personaDeSesion(sesion, base) : null;
  quien?.catch(() => undefined);
  // Los agentes: los sistemas se leen dentro, en el mismo viaje que su llave.
  if (ruta === "/mcp") return mcp(peticion, url, base);
  if (ruta.startsWith("/subir/")) return subir(peticion, ruta.slice("/subir/".length), base);
  const deps = sinBase ? base : await alDia(base);

  // El faro de cada página: el teléfono lo pide cuando ya la acomodó. Lo mide src/index.ts; aquí solo se contesta.
  if (ruta === "/__visto") return new Response(PUNTO, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  if (ruta === "/__salud") return json({ ok: true, version: deps.version, sistemas: deps.sistemas.length });
  if (ruta === "/estilos.css") {
    return new Response(ESTILOS, {
      // La dirección lleva la huella del contenido: pedida así, no cambia nunca y el teléfono no vuelve a preguntar por ella.
      headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": `${url.pathname}${url.search}` === RUTA_ESTILOS ? "public, max-age=31536000, immutable" : "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  }
  if (ruta === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const coincide = /^\/ingesta\/([a-z][a-z0-9_]{0,29})$/.exec(ruta);
  if (coincide) return ingesta(peticion, coincide[1], deps);
  const deContexto = /^\/ingesta\/([a-z][a-z0-9_]{0,29})\/contexto$/.exec(ruta);
  if (deContexto) return ingestaDeContexto(peticion, deContexto[1], deps);
  const dePuerta = await oauthPublico(ruta, peticion, url, deps);
  if (dePuerta) return dePuerta;

  if (ruta === "/icono.svg") return new Response(ICONO_SVG, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
  if (ruta === "/logo.svg") return new Response(LOGO_SVG, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
  if (Object.hasOwn(GUIONES, ruta)) return new Response(GUIONES[ruta], { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": `${url.pathname}${url.search}` === RUTA_DEL_GUION || `${url.pathname}${url.search}` === RUTA_DE_VISTO || `${url.pathname}${url.search}` === RUTA_DE_COPIAR || `${url.pathname}${url.search}` === RUTA_DE_MEMORIA ? "public, max-age=31536000, immutable" : "no-cache", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'" } });
  if (Object.hasOwn(ICONOS_PNG, ruta)) return new Response(ICONOS_PNG[ruta](), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  if (ruta === "/manifiesto.webmanifest") return new Response(MANIFIESTO, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });

  // De aquí en adelante, el panel: solo con la clave cargada y con sesión.
  const clave = deps.secretoSesion;
  if (!clave || clave.length < MIN_SECRETO_SESION) return html(paginaSinConfigurar(), 503);
  if (ruta === "/entrar") return entrar(peticion, deps, clave);
  if (ruta === "/entrar/google" || ruta === "/entrar/google/vuelta") return entrarConGoogle(ruta, url, peticion, deps, clave);
  if (ruta === "/salir" && peticion.method === "POST") return vieneDelPanel(peticion, url) ? redirigir("/entrar", { "Set-Cookie": GALLETA_BORRADA }) : html(paginaNoEncontrada(), 403);
  const yo = await (quien ?? personaDe(peticion, deps, clave));
  if (ruta === "/oauth/autorizar") {
    if (peticion.method === "POST" && !vieneDelPanel(peticion, url)) return html(paginaNoEncontrada(), 403);
    const pantallaDePermiso = await autorizar(peticion, url, deps, yo, html);
    return yo ? vestir(pantallaDePermiso, yo, peticion) : pantallaDePermiso;
  }
  if (!yo) return sinSesion(peticion, url, deps, clave);
  // Si antes de entrar había un pedido de conexión esperando, se vuelve a él.
  const pendiente = peticion.method === "GET" && (ruta === "/" || ruta === yo.inicio) ? pedidoPendiente(peticion) : null;
  if (pendiente) return redirigir(pendiente, { "Set-Cookie": GALLETA_PEDIDO_BORRADA });
  // Y si la sesión se venció a mitad de algo, se vuelve a donde estaba.
  const antes = peticion.method === "GET" && (ruta === "/" || ruta === yo.inicio) ? dondeEstaba(peticion) : null;
  if (antes) return redirigir(antes, { "Set-Cookie": GALLETA_VOLVER_BORRADA });
  if (peticion.method === "POST") {
    // Solo formularios enviados desde el propio panel.
    if (!vieneDelPanel(peticion, url)) return html(paginaNoEncontrada(), 403);
    return vestir(await escribir(ruta, url, peticion, deps, yo), yo, peticion);
  }
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return html(paginaNoEncontrada(), 405);
  const archivo = /^\/media\/(\d{1,12})$/.exec(ruta);
  // El chat abierto pregunta cada pocos segundos si llegó algo: un número y nada más, siempre fresco de la base (src/guion_chat.ts).
  if (ruta === "/chat/vivo") return new Response(String(await deps.chat.ultimoMensaje()), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  if (ruta === "/chat/voz") return verVozDeMensaje(url, deps, yo, peticion);
  if (ruta === "/voces/muestra") return verMuestraDeVoz(url, deps, yo, peticion);
  if (archivo) return verMedia(Number(archivo[1]), peticion, deps);
  // A la vez que la pantalla: así no cuesta una espera más. Si falla, la página sale igual, sin el número ni las fotos.
  const [respuesta, porTi, caras] = await Promise.all([pantalla(ruta, url, deps, yo), esperanPor(yo, deps).catch(() => undefined), deps.usuarios.caras().catch(() => [])]);
  return vestir(respuesta, yo, peticion, porTi, caras);
}
