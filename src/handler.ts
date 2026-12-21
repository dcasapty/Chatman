/** El enrutador de Chatman. No depende de Cloudflare: recibe lo que necesita (`Deps`) y devuelve una respuesta. */
import type { Almacen } from "./almacen";
import { Chat, QUIEN_DUENO, Rechazo } from "./chat";
import { atenderMcp } from "./mcp";
import { paginaAgentes, paginaChat, paginaHilo } from "./paginas_chat";
import { armarMatriz, compararArchivos, ESTADOS, resumir, sugerirAlias, type Estado, type Fila, type Resumen } from "./comparar";
import { ESTILOS } from "./estilos";
import {
  paginaDiferencias, paginaEntrar, paginaFaltanFichas, paginaHerramienta, paginaInicio, paginaMatriz, paginaNoEncontrada, paginaPieza,
  paginaSinConfigurar, TIPOS, type Tipo,
} from "./paginas";
import { leerSalud, sinRespuesta } from "./salud";
import { crearSesion, GALLETA, GALLETA_BORRADA, galletaDeSesion, iguales, leerGalleta, sesionValida } from "./sesion";
import { FichaInvalida, leerFicha, type Sistema } from "./tipos";

export const MAX_BYTES_FICHA = 8 * 1024 * 1024;
export const MAX_INTENTOS = 8;
export const VENTANA_INTENTOS_MS = 15 * 60 * 1000;
export const PLAZO_SALUD_MS = 15000;

export interface Deps {
  almacen: Almacen;
  chat: Chat;
  sistemas: readonly Sistema[];
  /** El secreto CLAVE_PANEL; sin él el panel no abre. */
  clavePanel: string | undefined;
  /** La llave con que un sistema manda su ficha (secreto LLAVE_INGESTA_<ID>). */
  llaveIngesta: (sistema: string) => string | undefined;
  ahora: () => Date;
  version: string;
  traer: typeof fetch;
}

const SEGURIDAD: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
};

function html(cuerpo: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(cuerpo, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SEGURIDAD, ...extra } });
}

function json(dato: unknown, status = 200): Response {
  return new Response(JSON.stringify(dato), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function redirigir(a: string, extra: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { Location: a, "Cache-Control": "no-store", ...extra } });
}

function esTipo(valor: string | null): valor is Tipo {
  return TIPOS.some(([t]) => t === valor);
}

// ------------------------------------------------------------------ Ingesta

async function ingesta(peticion: Request, idSistema: string, deps: Deps): Promise<Response> {
  if (peticion.method !== "POST") return json({ error: "Se envía con POST." }, 405);
  const sistema = deps.sistemas.find((s) => s.id === idSistema);
  const llave = sistema ? deps.llaveIngesta(sistema.id) : undefined;
  const cabecera = peticion.headers.get("Authorization") ?? "";
  const recibida = cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
  // Misma respuesta si el sistema no existe, si no tiene llave cargada o si la llave no es: no se dan pistas.
  if (!sistema || !llave || !recibida || !(await iguales(recibida, llave))) return json({ error: "Llave no válida." }, 401);

  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES_FICHA) return json({ error: "La ficha es demasiado grande." }, 413);
  const texto = await peticion.text();
  if (texto.length > MAX_BYTES_FICHA) return json({ error: "La ficha es demasiado grande." }, 413);
  let dato: unknown;
  try {
    dato = JSON.parse(texto);
  } catch {
    return json({ error: "La ficha no es JSON." }, 400);
  }
  let ficha;
  try {
    ficha = leerFicha(dato);
  } catch (error) {
    if (error instanceof FichaInvalida) return json({ error: error.message }, 400);
    throw error;
  }
  if (ficha.sistema !== sistema.id) return json({ error: "La ficha dice ser de otro sistema." }, 400);
  await deps.almacen.guardarFicha(ficha, deps.ahora().toISOString());
  return json({
    ok: true,
    sistema: sistema.id,
    modulos: ficha.piezas.filter((p) => p.tipo === "modulo").length,
    componentes: ficha.piezas.filter((p) => p.tipo === "componente").length,
    herramientas: ficha.herramientas.length,
    quitados: ficha.quitados,
  });
}

// ------------------------------------------------------------------ Entrar y salir

async function entrar(peticion: Request, deps: Deps, clave: string): Promise<Response> {
  if (peticion.method === "GET") return html(paginaEntrar());
  if (peticion.method !== "POST") return html(paginaNoEncontrada(), 405);
  const ahora = deps.ahora();
  const origen = (peticion.headers.get("CF-Connecting-IP") ?? "desconocido").slice(0, 60);
  const desde = new Date(ahora.getTime() - VENTANA_INTENTOS_MS).toISOString();
  if ((await deps.almacen.intentosDesde(origen, desde)) >= MAX_INTENTOS)
    return html(paginaEntrar("Demasiados intentos. Espera 15 minutos y vuelve a probar."), 429);
  let escrita = "";
  try {
    const formulario = await peticion.formData();
    const valor = formulario.get("clave");
    escrita = typeof valor === "string" ? valor : "";
  } catch {
    escrita = "";
  }
  if (!escrita || !(await iguales(escrita, clave))) {
    await deps.almacen.anotarIntento(origen, ahora.toISOString(), new Date(ahora.getTime() - 24 * 60 * 60 * 1000).toISOString());
    return html(paginaEntrar("Esa no es la clave."), 401);
  }
  return redirigir("/", { "Set-Cookie": galletaDeSesion(await crearSesion(clave, ahora.getTime())) });
}

// ------------------------------------------------------------------ Panel

async function matrizDe(tipo: Tipo, deps: Deps, sistemas: readonly string[]): Promise<Fila[]> {
  const [elementos, alias, noAplica] = await Promise.all([
    deps.almacen.elementos(tipo), deps.almacen.alias(tipo), deps.almacen.noAplica(tipo),
  ]);
  return armarMatriz(sistemas, elementos, alias, noAplica);
}

/**
 * Los sistemas que ya mandaron su ficha. Solo esos se comparan: a uno que todavía no ha mandado nada no «le falta
 * todo», simplemente no se sabe (y en el Inicio se dice así).
 */
async function conFicha(deps: Deps): Promise<Sistema[]> {
  const llegaron = new Set((await deps.almacen.ultimasFichas()).map((f) => f.sistema));
  return deps.sistemas.filter((s) => llegaron.has(s.id));
}

async function inicio(deps: Deps): Promise<Response> {
  const fichas = await deps.almacen.ultimasFichas();
  const ids = deps.sistemas.filter((s) => fichas.some((f) => f.sistema === s.id)).map((s) => s.id);
  const chat = await deps.chat.cuentas();
  const [salud, ...matrices] = await Promise.all([
    deps.almacen.salud(), ...TIPOS.map(([tipo]) => matrizDe(tipo, deps, ids)),
  ]);
  const resumenes = {} as Record<Tipo, Record<string, Resumen>>;
  TIPOS.forEach(([tipo], i) => {
    resumenes[tipo] = Object.fromEntries(ids.map((id) => [id, resumir(matrices[i], id)]));
  });
  return html(paginaInicio({ sistemas: deps.sistemas, fichas, salud, resumenes, ahora: deps.ahora(), chat }));
}

async function matriz(url: URL, deps: Deps): Promise<Response> {
  const p = url.searchParams;
  const tipo: Tipo = esTipo(p.get("tipo")) ? (p.get("tipo") as Tipo) : "modulo";
  const estado = p.get("estado") ?? "";
  const sistema = p.get("sistema") ?? "";
  const sistemas = await conFicha(deps);
  if (!sistemas.length) return html(paginaFaltanFichas("/matriz"));
  const filas = await matrizDe(tipo, deps, sistemas.map((s) => s.id));
  return html(
    paginaMatriz(sistemas, filas, {
      tipo,
      ver: p.get("ver") === "diferencias" ? "diferencias" : "todo",
      sistema: sistemas.some((s) => s.id === sistema) ? sistema : "",
      estado: (ESTADOS as readonly string[]).includes(estado) ? (estado as Estado) : "",
      q: (p.get("q") ?? "").slice(0, 80),
      categoria: (p.get("categoria") ?? "").slice(0, 40),
    }),
  );
}

async function diferencias(url: URL, deps: Deps): Promise<Response> {
  const sistemas = await conFicha(deps);
  if (sistemas.length < 2) return html(paginaFaltanFichas("/diferencias"));
  const p = url.searchParams;
  const tipo: Tipo = esTipo(p.get("tipo")) ? (p.get("tipo") as Tipo) : "modulo";
  const a = sistemas.find((s) => s.id === p.get("a")) ?? sistemas[0];
  const b = sistemas.find((s) => s.id === p.get("b") && s.id !== a.id) ?? sistemas.find((s) => s.id !== a.id)!;
  const filas = await matrizDe(tipo, deps, [a.id, b.id]);
  const falta = (f: Fila, id: string): boolean => f.celdas[id].estado === "falta" || f.celdas[id].estado === "no_aplica";
  const parecido = new Map<string, number>();
  if (tipo !== "herramienta") {
    const distintas = filas.filter((f) => f.diferencia && !falta(f, a.id) && !falta(f, b.id));
    const nombres = [...new Set(distintas.flatMap((f) => [f.celdas[a.id].nombre, f.celdas[b.id].nombre]))];
    const piezas = await deps.almacen.piezas(tipo, nombres);
    for (const f of distintas) {
      const pa = piezas.find((x) => x.sistema === a.id && x.nombre === f.celdas[a.id].nombre);
      const pb = piezas.find((x) => x.sistema === b.id && x.nombre === f.celdas[b.id].nombre);
      if (pa && pb) parecido.set(f.clave, compararArchivos(pa.archivos, pb.archivos).porcentaje);
    }
  }
  const alias = sugerirAlias(
    filas.filter((f) => falta(f, b.id)).map((f) => f.clave),
    filas.filter((f) => falta(f, a.id)).map((f) => f.clave),
  );
  return html(paginaDiferencias({ sistemas, tipo, a, b, filas, parecido, alias }));
}

async function elemento(url: URL, deps: Deps): Promise<Response> {
  const p = url.searchParams;
  const nombre = (p.get("nombre") ?? "").slice(0, 80);
  const tipo = p.get("tipo");
  if (!esTipo(tipo) || !nombre) return html(paginaNoEncontrada(), 404);
  const sistemas = await conFicha(deps);
  const filas = await matrizDe(tipo, deps, sistemas.map((s) => s.id));
  const fila = filas.find((f) => f.clave === nombre);
  if (!fila) return html(paginaNoEncontrada(), 404);
  // Los nombres reales en cada sistema (por si hay alias).
  const nombres = [...new Set(Object.values(fila.celdas).map((c) => c.nombre).filter(Boolean))];
  if (tipo === "herramienta") return html(paginaHerramienta(nombre, sistemas, fila, await deps.almacen.herramientas(nombres)));
  return html(paginaPieza(tipo, nombre, sistemas, fila, await deps.almacen.piezas(tipo, nombres)));
}

// ------------------------------------------------------------------ Chat y agentes

async function campos(peticion: Request): Promise<Record<string, string>> {
  const salida: Record<string, string> = {};
  try {
    for (const [clave, valor] of (await peticion.formData()).entries()) if (typeof valor === "string") salida[clave] = valor;
  } catch {
    // Sin formulario legible: se trata como vacío.
  }
  return salida;
}

async function verChat(url: URL, deps: Deps, error = ""): Promise<Response> {
  const p = url.searchParams;
  const filtros = { tipo: p.get("tipo") ?? "", estado: p.get("estado") ?? "", para: p.get("para") ?? "", q: (p.get("q") ?? "").slice(0, 80) };
  const hilos = await deps.chat.hilos({ tipo: filtros.tipo, estado: filtros.estado, para: filtros.para, q: filtros.q, vivos: filtros.estado === "", limite: 80 });
  const [lecturas, agentes, pausa] = await Promise.all([deps.chat.lecturas(hilos.map((x) => x.id)), deps.chat.agentes(), deps.chat.enPausa()]);
  return html(paginaChat({ sistemas: deps.sistemas, hilos, lecturas, agentes, filtros, pausa, ahora: deps.ahora(), error }), error ? 400 : 200);
}

async function verHilo(id: number, deps: Deps, error = ""): Promise<Response> {
  const dato = Number.isInteger(id) && id > 0 ? await deps.chat.hilo(id) : null;
  if (!dato) return html(paginaNoEncontrada(), 404);
  const [lecturas, agentes, fichas] = await Promise.all([deps.chat.lecturas([id]), deps.chat.agentes(), deps.almacen.ultimasFichas()]);
  const commits = new Map(fichas.map((f) => [f.sistema, f.commit_sha.slice(0, 12)]));
  return html(paginaHilo({ sistemas: deps.sistemas, ...dato, lecturas, agentes, commits, ahora: deps.ahora(), error }), error ? 400 : 200);
}

async function verAgentes(url: URL, deps: Deps, extra: { llave?: { nombre: string; llave: string }; error?: string } = {}): Promise<Response> {
  const [agentes, eventos, pausa] = await Promise.all([deps.chat.agentes(), deps.chat.eventos(), deps.chat.enPausa()]);
  return html(paginaAgentes({ sistemas: deps.sistemas, agentes, eventos, pausa, ahora: deps.ahora(), direccion: `${url.origin}/mcp`, ...extra }), extra.error ? 400 : 200);
}

/** Lo que la persona dueña hace desde el panel. Un rechazo vuelve a mostrar la misma pantalla con el motivo. */
async function escribir(ruta: string, url: URL, peticion: Request, deps: Deps): Promise<Response> {
  const c = await campos(peticion);
  const ahora = deps.ahora();
  const idHilo = Number(c.hilo);
  try {
    if (ruta === "/chat/nuevo") {
      const r = await deps.chat.abrirHilo(QUIEN_DUENO, { tipo: c.tipo ?? "", titulo: c.titulo ?? "", texto: c.texto ?? "", gravedad: c.gravedad, para: c.para }, ahora);
      return redirigir(`/chat/hilo?id=${r.hilo.id}`);
    }
    if (ruta === "/chat/responder") {
      await deps.chat.responder(QUIEN_DUENO, idHilo, c.texto, ahora);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/chat/accion") {
      const motivo = (c.texto ?? "").trim() || "Lo decidió la persona dueña desde el panel.";
      if (c.accion === "comprobar_si" || c.accion === "comprobar_no") await deps.chat.comprobar(QUIEN_DUENO, idHilo, c.accion === "comprobar_si", motivo, ahora);
      else if (c.accion === "descartar") await deps.chat.descartar(idHilo, motivo, ahora);
      else if (c.accion === "reabrir") await deps.chat.reabrir(idHilo, ahora);
      else if (c.accion === "soltar") await deps.chat.soltar(QUIEN_DUENO, idHilo, ahora);
      else return html(paginaNoEncontrada(), 400);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/agentes/nuevo") {
      const r = await deps.chat.crearAgente({ nombre: c.nombre ?? "", sistema: c.sistema ?? "", oficio: c.oficio ?? "", dias: Number(c.dias) || undefined }, ahora);
      return verAgentes(url, deps, { llave: { nombre: r.agente.nombre, llave: r.llave } });
    }
    if (ruta === "/agentes/renovar") {
      const r = await deps.chat.renovarLlave(Number(c.id), ahora);
      return verAgentes(url, deps, { llave: { nombre: r.agente.nombre, llave: r.llave } });
    }
    if (ruta === "/agentes/quitar") {
      await deps.chat.desactivarAgente(Number(c.id), ahora);
      return redirigir("/agentes");
    }
    if (ruta === "/agentes/pausa") {
      await deps.chat.ponerPausa(c.pausa === "1", ahora);
      return redirigir("/agentes");
    }
  } catch (error) {
    if (!(error instanceof Rechazo)) throw error;
    if (ruta.startsWith("/agentes")) return verAgentes(url, deps, { error: error.message });
    if (ruta === "/chat/nuevo") return verChat(url, deps, error.message);
    return verHilo(idHilo, deps, error.message);
  }
  return html(paginaNoEncontrada(), 404);
}

// ------------------------------------------------------------------ Entrada

export async function atender(peticion: Request, deps: Deps): Promise<Response> {
  const url = new URL(peticion.url);
  const ruta = url.pathname;

  if (ruta === "/__salud") return json({ ok: true, version: deps.version, sistemas: deps.sistemas.length });
  if (ruta === "/estilos.css") {
    return new Response(ESTILOS, {
      headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  }
  if (ruta === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const coincide = /^\/ingesta\/([a-z][a-z0-9_]{0,29})$/.exec(ruta);
  if (coincide) return ingesta(peticion, coincide[1], deps);
  // Los agentes entran por aquí, cada uno con su llave. No usa la sesión del panel.
  if (ruta === "/mcp") return atenderMcp(peticion, deps);

  // De aquí en adelante, el panel: solo con la clave cargada y con sesión.
  if (!deps.clavePanel) return html(paginaSinConfigurar(), 503);
  if (ruta === "/entrar") return entrar(peticion, deps, deps.clavePanel);
  if (ruta === "/salir" && peticion.method === "POST") return redirigir("/entrar", { "Set-Cookie": GALLETA_BORRADA });
  const sesion = leerGalleta(peticion.headers.get("Cookie"), GALLETA);
  if (!(await sesionValida(deps.clavePanel, sesion, deps.ahora().getTime()))) return redirigir("/entrar");
  if (peticion.method === "POST") {
    // Solo formularios enviados desde el propio panel.
    if (peticion.headers.get("Origin") !== url.origin) return html(paginaNoEncontrada(), 403);
    return escribir(ruta, url, peticion, deps);
  }
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return html(paginaNoEncontrada(), 405);

  if (ruta === "/") return inicio(deps);
  if (ruta === "/matriz") return matriz(url, deps);
  if (ruta === "/diferencias") return diferencias(url, deps);
  if (ruta === "/elemento") return elemento(url, deps);
  if (ruta === "/chat") return verChat(url, deps);
  if (ruta === "/chat/hilo") return verHilo(Number(url.searchParams.get("id")), deps);
  if (ruta === "/agentes") return verAgentes(url, deps);
  return html(paginaNoEncontrada(), 404);
}

/** El cron: lee la salud en vivo de cada sistema que tenga dirección. Una falla de uno no frena a los demás. */
export async function revisarSalud(deps: Deps): Promise<void> {
  await Promise.all(
    deps.sistemas
      .filter((s) => s.salud_url)
      .map(async (s) => {
        const cuando = deps.ahora().toISOString();
        let salud;
        try {
          const respuesta = await deps.traer(s.salud_url, {
            headers: { Accept: "application/json", "User-Agent": "chatman-salud/1" },
            signal: AbortSignal.timeout(PLAZO_SALUD_MS),
            redirect: "manual",
          });
          salud = leerSalud(s.id, respuesta.status, (await respuesta.text()).slice(0, 20000), cuando);
        } catch (error) {
          salud = sinRespuesta(s.id, cuando, error instanceof Error ? error.name : "error");
        }
        await deps.almacen.guardarSalud(salud);
      }),
  );
}
