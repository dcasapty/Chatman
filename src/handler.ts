/** El enrutador de Chatman. No depende de Cloudflare: recibe lo que necesita (`Deps`) y devuelve una respuesta.
 * Aquí solo se decide a quién le toca; cada tema vive en su archivo (http, entrada, ingesta_http, pantallas, acciones, tareas). */
import { atenderMcp } from "./mcp";
import { autorizar, GALLETA_PEDIDO_BORRADA, oauthPublico, pedidoPendiente } from "./puerta_http";
import { ESTILOS, RUTA_ESTILOS } from "./estilos";
import { ICONO_SVG, MANIFIESTO, paginaNoEncontrada, paginaSinConfigurar } from "./paginas";
import { GALLETA_BORRADA } from "./sesion";
import { MIN_SECRETO_SESION, type Deps, html, json, redirigir } from "./http";
import { ingestaDeContexto, ingesta } from "./ingesta_http";
import { entrar, entrarConGoogle, vieneDelPanel, personaDe, personaDeSesion, sesionDe, vestir } from "./entrada";
import { verMedia, pantalla } from "./pantallas";
import { escribir } from "./acciones";
import { dondeEstaba, GALLETA_VOLVER_BORRADA, sinSesion } from "./sin_sesion";
import { alDia, revisarAvisos } from "./tareas";

export * from "./http";
export { revisarAvisos, revisarSalud, tareasDeCadaHora } from "./tareas";

/** Los agentes entran por aquí, cada uno con su llave o con su inicio de sesión. No usa la sesión del panel. */
async function mcp(peticion: Request, url: URL, base: Deps): Promise<Response> {
  let deps = base;
  const respuesta = await atenderMcp(peticion, base, async () => (deps = await alDia(base)));
  // Lo urgente no espera a la revisión de cada hora: se mira al momento, sin frenar la respuesta al agente.
  if (peticion.method === "POST" && respuesta.status === 200) {
    const tarea = revisarAvisos(deps, url.origin, true).catch((error) => console.error("chatman: el aviso falló", error instanceof Error ? error.message : error));
    if (deps.luego) deps.luego(tarea);
    else await tarea;
  }
  return respuesta;
}

export async function atender(peticion: Request, base: Deps): Promise<Response> {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  base.visita?.();
  // Los estilos y el icono no necesitan la base.
  const sinBase = ruta === "/estilos.css" || ruta === "/icono.svg" || ruta === "/robots.txt" || ruta === "/manifiesto.webmanifest";
  // En el panel, la persona y los sistemas se leen a la vez: cada viaje seguido a la base es una espera más al cambiar de página.
  const secreto = base.secretoSesion;
  const delPanel = !sinBase && ruta !== "/mcp" && !ruta.startsWith("/ingesta") && !ruta.startsWith("/__") && !!secreto && secreto.length >= MIN_SECRETO_SESION;
  // Primero la firma de la sesión, que no va a la base. Con ella buena, salen a la vez (en un solo viaje) la persona,
  // los sistemas y todo lo que esta misma pantalla leyó la última vez.
  const sesion = delPanel ? await sesionDe(peticion, base, secreto) : null;
  if (sesion) base.repetir?.(`${peticion.method} ${ruta}${url.search} ${sesion.uid}`);
  const quien = delPanel ? personaDeSesion(sesion, base) : null;
  quien?.catch(() => undefined);
  // Los agentes: los sistemas se leen dentro, en el mismo viaje que su llave.
  if (ruta === "/mcp") return mcp(peticion, url, base);
  const deps = sinBase ? base : await alDia(base);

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
  if (archivo) return verMedia(Number(archivo[1]), peticion, deps);
  return vestir(await pantalla(ruta, url, deps, yo), yo, peticion);
}
