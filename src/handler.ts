/** El enrutador de Chatman. No depende de Cloudflare: recibe lo que necesita (`Deps`) y devuelve una respuesta. */
import type { Almacen } from "./almacen";
import { Chat, Rechazo, type Quien } from "./chat";
import { claseDe, MAX_ARCHIVOS_POR_MENSAJE, Media } from "./media";
import { paginaAjustes, type Persona } from "./paginas_ajustes";
import { EntradaFallida, GALLETA_GOOGLE, GALLETA_GOOGLE_BORRADA, idaAGoogle, NOMBRE_DE_CLAVE, Usuarios, vueltaDeGoogle, type Google } from "./usuarios";
import { atenderMcp } from "./mcp";
import type { Memoria } from "./memoria";
import { paginaLeccion, paginaMemoria } from "./paginas_memoria";
import { paginaAgentes, paginaChat, paginaHilo } from "./paginas_chat";
import { paginaSistemas } from "./paginas_sistemas";
import type { Puerta } from "./oauth";
import { ContextoInvalido, leerContexto, type Incidentes } from "./incidentes";
import { paginaIncidente, paginaIncidentes } from "./paginas_incidentes";
import { candidatos, type Avisador, type Avisos } from "./avisos";
import { paginaAvisos } from "./paginas_avisos";
import { paginaVersiones } from "./paginas_versiones";
import { armarVersiones, lineaDeTiempo } from "./versiones";
import { autorizar, GALLETA_PEDIDO_BORRADA, oauthPublico, pedidoPendiente } from "./puerta_http";
import type { Sistemas, SistemaGuardado } from "./sistemas";
import { armarMatriz, compararArchivos, ESTADOS, resumir, sugerirAlias, type Estado, type Fila, type Resumen } from "./comparar";
import { ESTILOS } from "./estilos";
import {
  HUECO_DE_PERSONA, ICONO_SVG, MANIFIESTO, paginaDiferencias, paginaEntrando, paginaEntrar, paginaFaltanFichas, paginaHerramienta, paginaInicio, paginaMatriz, paginaNoEncontrada, paginaPieza,
  paginaSinConfigurar, TIPOS, h, type Tipo,
} from "./paginas";
import { leerSalud, sinRespuesta } from "./salud";
import { crearSesion, GALLETA, GALLETA_BORRADA, galletaDeSesion, iguales, leerGalleta, leerSesion } from "./sesion";
import { FichaInvalida, leerFicha, type Sistema } from "./tipos";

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
  version: string;
  traer: typeof fetch;
  avisos: Avisos;
  incidentes: Incidentes;
  /** Quien manda los avisos al teléfono (hoy, un bot de Telegram). Sin él, los avisos solo quedan anotados. */
  avisador?: Avisador;
  /** La dirección pública del panel, para poner el enlace en el aviso cuando no hay una visita de donde sacarla. */
  origenPublico?: string;
  /** Deja algo andando después de responder (lo da Cloudflare). Sin él, se espera a que termine. */
  luego?: (tarea: Promise<unknown>) => void;
}

const SEGURIDAD: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  // «same-origin» y no «no-referrer»: con «no-referrer» el navegador manda «Origin: null» en los formularios y el
  // panel no podría saber que vienen de él mismo.
  "Referrer-Policy": "same-origin",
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

/** La parte común de lo que manda un sistema: su llave, el tope de tamaño y que sea JSON. */
async function loQueManda(peticion: Request, idSistema: string, deps: Deps): Promise<{ sistema: Sistema; dato: unknown } | Response> {
  if (peticion.method !== "POST") return json({ error: "Se envía con POST." }, 405);
  const sistema = deps.sistemas.find((s) => s.id === idSistema);
  const cabecera = peticion.headers.get("Authorization") ?? "";
  const recibida = cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
  // Vale la llave creada en el panel o, si existe, la guardada como secreto.
  const secreto = sistema ? deps.llaveIngesta(sistema.id) : undefined;
  const vale = !!sistema && !!recibida && ((await deps.registro.llaveEsDe(sistema.id, recibida)) || (!!secreto && (await iguales(recibida, secreto))));
  // Misma respuesta si el sistema no existe, si está archivado o si la llave no es: no se dan pistas.
  if (!sistema || !vale) return json({ error: "Llave no válida." }, 401);

  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES_FICHA) return json({ error: "Lo enviado es demasiado grande." }, 413);
  const texto = await peticion.text();
  if (texto.length > MAX_BYTES_FICHA) return json({ error: "Lo enviado es demasiado grande." }, 413);
  try {
    return { sistema, dato: JSON.parse(texto) };
  } catch {
    return json({ error: "Lo enviado no es JSON." }, 400);
  }
}

/** El documento de contexto de un sistema, partido por secciones. Reemplaza lo que ese sistema había mandado. */
async function ingestaDeContexto(peticion: Request, idSistema: string, deps: Deps): Promise<Response> {
  const llegada = await loQueManda(peticion, idSistema, deps);
  if (llegada instanceof Response) return llegada;
  let contexto;
  try {
    contexto = leerContexto(llegada.dato);
  } catch (error) {
    if (error instanceof ContextoInvalido) return json({ error: error.message }, 400);
    throw error;
  }
  if (contexto.sistema !== llegada.sistema.id) return json({ error: "El contexto dice ser de otro sistema." }, 400);
  const guardados = await deps.incidentes.guardar(llegada.sistema.id, contexto.commit, contexto.incidentes, deps.ahora());
  return json({ ok: true, sistema: llegada.sistema.id, incidentes: guardados, quitados: contexto.quitados });
}

async function ingesta(peticion: Request, idSistema: string, deps: Deps): Promise<Response> {
  const llegada = await loQueManda(peticion, idSistema, deps);
  if (llegada instanceof Response) return llegada;
  const { sistema, dato } = llegada;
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

function origenDe(peticion: Request): string {
  return (peticion.headers.get("CF-Connecting-IP") ?? "desconocido").slice(0, 60);
}

async function frenado(peticion: Request, deps: Deps): Promise<boolean> {
  const desde = new Date(deps.ahora().getTime() - VENTANA_INTENTOS_MS).toISOString();
  return (await deps.almacen.intentosDesde(origenDe(peticion), desde)) >= MAX_INTENTOS;
}

async function anotarFallo(peticion: Request, deps: Deps): Promise<void> {
  const ahora = deps.ahora();
  await deps.almacen.anotarIntento(origenDe(peticion), ahora.toISOString(), new Date(ahora.getTime() - 24 * 60 * 60 * 1000).toISOString());
}

async function entrar(peticion: Request, deps: Deps, secreto: string): Promise<Response> {
  const clave = deps.clavePanel;
  const conGoogle = deps.google !== undefined;
  if (peticion.method === "GET") return html(paginaEntrar("", conGoogle));
  if (peticion.method !== "POST") return html(paginaNoEncontrada(), 405);
  if (await frenado(peticion, deps)) return html(paginaEntrar("Demasiados intentos. Espera 15 minutos y vuelve a probar.", conGoogle), 429);
  let escrita = "";
  try {
    const formulario = await peticion.formData();
    const valor = formulario.get("clave");
    escrita = typeof valor === "string" ? valor : "";
  } catch {
    escrita = "";
  }
  if (!clave || !escrita || !(await iguales(escrita, clave))) {
    await anotarFallo(peticion, deps);
    return html(paginaEntrar("Esa no es la clave.", conGoogle), 401);
  }
  return redirigir("/", { "Set-Cookie": galletaDeSesion(await crearSesion(secreto, { uid: 0, ver: await deps.usuarios.vueltaDeClave() }, deps.ahora().getTime())) });
}

/** La ida a Google y su vuelta. Solo entra quien ya estaba invitado con ese correo (o el primer dueño declarado). */
async function entrarConGoogle(ruta: string, url: URL, peticion: Request, deps: Deps, clave: string): Promise<Response> {
  if (!deps.google) return html(paginaEntrar("La entrada con Google todavía no está configurada."), 404);
  if (peticion.method !== "GET") return html(paginaNoEncontrada(), 405);
  const ahora = deps.ahora();
  if (await frenado(peticion, deps)) return html(paginaEntrar("Demasiados intentos. Espera 15 minutos y vuelve a probar.", true), 429);
  if (ruta === "/entrar/google") {
    const ida = await idaAGoogle(deps.google, url.origin, clave, ahora.getTime());
    return new Response(null, { status: 302, headers: { Location: ida.direccion, "Set-Cookie": ida.galleta, "Cache-Control": "no-store" } });
  }
  const rechazar = async (mensaje: string, status: number) => {
    await anotarFallo(peticion, deps);
    return html(paginaEntrar(mensaje, true), status, { "Set-Cookie": GALLETA_GOOGLE_BORRADA });
  };
  let identidad;
  try {
    identidad = await vueltaDeGoogle(
      { google: deps.google, origen: url.origin, clavePanel: clave, ahoraMs: ahora.getTime(), traer: deps.traer },
      url.searchParams,
      leerGalleta(peticion.headers.get("Cookie"), GALLETA_GOOGLE),
    );
  } catch (error) {
    if (!(error instanceof EntradaFallida)) throw error;
    return rechazar(error.message, 401);
  }
  let usuario = await deps.usuarios.porCorreo(identidad.correo);
  if (!usuario && deps.duenoCorreo && identidad.correo === deps.duenoCorreo.trim().toLowerCase()) usuario = await deps.usuarios.primerDueno(identidad.correo, identidad.nombre, ahora);
  // El mismo mensaje para «no invitado» y «sin acceso»: no se le cuenta a un extraño quién está en la lista.
  if (!usuario || !usuario.activo) return rechazar("Ese correo no está invitado a este panel. Pídele a la persona dueña que te invite.", 403);
  await deps.usuarios.marcarIngreso(usuario.id, ahora);
  const sesion = await crearSesion(clave, { uid: usuario.id, ver: usuario.sesiones }, ahora.getTime());
  const cabeceras = new Headers({ "Content-Type": "text/html; charset=utf-8", ...SEGURIDAD });
  cabeceras.append("Set-Cookie", galletaDeSesion(sesion));
  cabeceras.append("Set-Cookie", GALLETA_GOOGLE_BORRADA);
  // No es una redirección: la galleta de sesión es estricta y no viajaría en un salto que empezó en Google.
  return new Response(paginaEntrando(usuario.inicio), { status: 200, headers: cabeceras });
}

/**
 * ¿El formulario lo envió una página del propio panel? Vale el origen exacto; y si el navegador lo oculta
 * («null» o ausente), vale lo que el propio navegador declara en Sec-Fetch-Site, que una página ajena no puede falsear.
 */
function vieneDelPanel(peticion: Request, url: URL): boolean {
  const origen = peticion.headers.get("Origin");
  if (origen === url.origin) return true;
  return (origen === null || origen === "null") && peticion.headers.get("Sec-Fetch-Site") === "same-origin";
}

/** Quién mira el panel, leído de su sesión y confirmado en la base (así quitar el acceso vale al instante). */
async function personaDe(peticion: Request, deps: Deps, clave: string): Promise<Persona | null> {
  const sesion = await leerSesion(clave, leerGalleta(peticion.headers.get("Cookie"), GALLETA), deps.ahora().getTime());
  if (!sesion) return null;
  // La entrada de emergencia también se puede cerrar: basta subir su vuelta en Ajustes.
  if (sesion.uid === 0 && (!deps.clavePanel || sesion.ver !== (await deps.usuarios.vueltaDeClave()))) return null;
  if (sesion.uid === 0) return { id: 0, nombre: NOMBRE_DE_CLAVE, correo: "", rol: "dueno", tema: await deps.usuarios.temaDeClave(), inicio: "/" };
  const u = await deps.usuarios.porId(sesion.uid);
  if (!u || !u.activo || u.sesiones !== sesion.ver) return null;
  return { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, tema: u.tema, inicio: u.inicio };
}

/** Pone en la página el tema de la persona y su inicial en el menú. */
async function vestir(respuesta: Response, yo: Persona): Promise<Response> {
  if (!(respuesta.headers.get("Content-Type") ?? "").startsWith("text/html")) return respuesta;
  const inicial = h([...yo.nombre][0]?.toUpperCase() ?? "?");
  const texto = (await respuesta.text())
    // Con función: así un nombre con signos como «$» no se interpreta como una orden de reemplazo.
    .replace('<html lang="es" data-tema="auto">', () => `<html lang="es" data-tema="${h(yo.tema)}">`)
    .replace(HUECO_DE_PERSONA, () => `<a class="persona" href="/ajustes" title="${h(yo.nombre)}" aria-label="Tus ajustes, ${h(yo.nombre)}">${inicial}</a>`);
  return new Response(texto, { status: respuesta.status, headers: respuesta.headers });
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

async function verIncidentes(url: URL, deps: Deps): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const pedido = url.searchParams.get("sistema") ?? "";
  const sistema = deps.sistemas.some((s) => s.id === pedido) ? pedido : "";
  const solo = url.searchParams.get("solo") === "1";
  const [lista, cuentas] = await Promise.all([deps.incidentes.buscar({ q, sistema, soloDeUno: solo, limite: 81 }), deps.incidentes.cuentas()]);
  return html(paginaIncidentes({ sistemas: deps.sistemas, lista: lista.slice(0, 80), hayMas: lista.length > 80, cuentas, q, sistema, solo, ahora: deps.ahora() }));
}

async function verAvisos(deps: Deps, yo: Persona, extra: { aviso?: string; error?: string } = {}): Promise<Response> {
  const [apagadas, ultimos] = await Promise.all([deps.avisos.apagadas(), deps.avisos.ultimos()]);
  return html(paginaAvisos({ configurado: !!deps.avisador, apagadas, ultimos, esDueno: yo.rol === "dueno", ahora: deps.ahora(), ...extra }), extra.error ? 400 : 200);
}

/**
 * Mira qué merece un aviso, lo anota y manda lo que falte. `rapido` (tras una llamada de un agente) solo mira lo que
 * no puede esperar: los temas urgentes y las conexiones nuevas.
 */
export async function revisarAvisos(deps: Deps, origen: string, rapido = false): Promise<{ nuevos: number; enviados: number; fallidos: number }> {
  const ahora = deps.ahora();
  const [hilos, conexiones, agentes] = await Promise.all([deps.chat.hilos({ vivos: true, limite: 200 }), deps.puerta.conexiones(ahora), deps.chat.agentes()]);
  let salud: Awaited<ReturnType<Almacen["salud"]>> = [];
  let versiones: ReturnType<typeof armarVersiones> = [];
  if (!rapido) {
    const [fichas, historial, despliegues] = await Promise.all([deps.almacen.ultimasFichas(), deps.almacen.historialDeFichas(), deps.almacen.despliegues()]);
    salud = await deps.almacen.salud();
    versiones = armarVersiones({ sistemas: deps.sistemas, fichas, historial, salud, despliegues, filas: [] });
  }
  const lista = candidatos({ sistemas: deps.sistemas, hilos, salud, versiones, conexiones, agentes: rapido ? agentes.map((a) => ({ ...a, vence: "" })) : agentes, ahora });
  const nuevos = await deps.avisos.anotar(lista, ahora);
  const envio = await deps.avisos.mandar(deps.avisador, origen || deps.origenPublico || "", ahora);
  return { nuevos, enviados: envio.enviados, fallidos: envio.fallidos };
}

async function verVersiones(deps: Deps): Promise<Response> {
  const [fichas, historial, salud, despliegues, elementos, alias, noAplica] = await Promise.all([
    deps.almacen.ultimasFichas(), deps.almacen.historialDeFichas(), deps.almacen.salud(), deps.almacen.despliegues(),
    deps.almacen.elementos("modulo"), deps.almacen.alias("modulo"), deps.almacen.noAplica("modulo"),
  ]);
  const conFichaIds = deps.sistemas.filter((s) => fichas.some((f) => f.sistema === s.id)).map((s) => s.id);
  const filas = armarMatriz(conFichaIds, elementos, alias, noAplica);
  // Solo lo de los sistemas vigentes: uno archivado no sale en la línea de tiempo.
  const vigente = (x: { sistema: string }): boolean => deps.sistemas.some((s) => s.id === x.sistema);
  const tiempo = lineaDeTiempo(historial.filter(vigente), despliegues.filter(vigente));
  return html(paginaVersiones({ versiones: armarVersiones({ sistemas: deps.sistemas, fichas, historial, salud, despliegues, filas }), sucesos: tiempo.sucesos, hayMas: tiempo.hay_mas, sistemas: deps.sistemas, ahora: deps.ahora() }));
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

interface Subido {
  nombre: string;
  contenido: Uint8Array;
}

async function campos(peticion: Request): Promise<{ c: Record<string, string>; archivos: Subido[] }> {
  const c: Record<string, string> = {};
  const archivos: Subido[] = [];
  try {
    for (const [clave, valor] of (await peticion.formData()).entries() as IterableIterator<[string, string | File]>) {
      if (typeof valor === "string") c[clave] = valor;
      // Un campo de archivos vacío llega como un archivo sin nombre y sin peso: no cuenta.
      else if (clave === "archivos" && valor.size > 0) archivos.push({ nombre: valor.name, contenido: new Uint8Array(await valor.arrayBuffer()) });
    }
  } catch {
    // Sin formulario legible: se trata como vacío.
  }
  return { c, archivos };
}

const puedeEscribir = (yo: Persona): boolean => yo.rol !== "lector";

async function verChat(url: URL, deps: Deps, yo: Persona, error = ""): Promise<Response> {
  const p = url.searchParams;
  const filtros = { tipo: p.get("tipo") ?? "", estado: p.get("estado") ?? "", para: p.get("para") ?? "", q: (p.get("q") ?? "").slice(0, 80) };
  const hilos = await deps.chat.hilos({ tipo: filtros.tipo, estado: filtros.estado, para: filtros.para, q: filtros.q, vivos: filtros.estado === "", limite: 80 });
  const [lecturas, agentes, pausa] = await Promise.all([deps.chat.lecturas(hilos.map((x) => x.id)), deps.chat.agentes(), deps.chat.enPausa()]);
  return html(paginaChat({ sistemas: deps.sistemas, archivados: archivados(deps), hilos, lecturas, agentes, filtros, pausa, ahora: deps.ahora(), error, escribe: puedeEscribir(yo), conMedia: deps.media.disponible }), error ? 400 : 200);
}

/** Los sistemas archivados: ya no se comparan, pero lo que escribieron sigue llevando su nombre. */
function archivados(deps: Deps): Sistema[] {
  return deps.registro.todos.filter((s) => s.archivado);
}

async function verHilo(id: number, deps: Deps, yo: Persona, error = ""): Promise<Response> {
  const dato = Number.isInteger(id) && id > 0 ? await deps.chat.hilo(id) : null;
  if (!dato) return html(paginaNoEncontrada(), 404);
  const [lecturas, agentes, fichas, adjuntos, conocidos] = await Promise.all([deps.chat.lecturas([id]), deps.chat.agentes(), deps.almacen.ultimasFichas(), deps.media.deHilo(id), deps.almacen.historialDeFichas(300)]);
  const commits = new Map(fichas.map((f) => [f.sistema, f.commit_sha.slice(0, 12)]));
  // El comienzo de cada archivo de texto, para leerlo sin abrirlo.
  const textos = new Map<number, string>();
  await Promise.all(
    adjuntos
      .filter((a) => !a.retirado && claseDe(a.tipo) === "texto")
      .slice(0, 12)
      .map(async (a) => {
        const bytes = await deps.media.contenido(a, { offset: 0, length: Math.min(a.bytes, 4000) });
        if (bytes) textos.set(a.id, new TextDecoder().decode(bytes) + (a.bytes > 4000 ? "\n…" : ""));
      }),
  );
  return html(
    paginaHilo({ sistemas: deps.sistemas, archivados: archivados(deps), conocidos, ...dato, lecturas, agentes, commits, ahora: deps.ahora(), error, yo: yo.nombre, escribe: puedeEscribir(yo), conMedia: deps.media.disponible, adjuntos, textos }),
    error ? 400 : 200,
  );
}

async function verAjustes(deps: Deps, yo: Persona, extra: { error?: string; aviso?: string } = {}): Promise<Response> {
  const personas = yo.rol === "dueno" ? await deps.usuarios.lista() : [];
  return html(
    paginaAjustes({ yo, personas, conGoogle: deps.google !== undefined, conMedia: deps.media.disponible, hayDuenoDeclarado: Boolean(deps.duenoCorreo), ahora: deps.ahora(), ...extra }),
    extra.error ? 400 : 200,
  );
}

/** Sirve un archivo del chat. Siempre con su tipo exacto y dentro de una caja cerrada: nunca como página. */
async function verMedia(id: number, peticion: Request, deps: Deps): Promise<Response> {
  const adjunto = await deps.media.porId(id);
  if (!adjunto || adjunto.retirado) return html(paginaNoEncontrada(), 404);
  const cabeceras: Record<string, string> = {
    "Content-Type": adjunto.tipo === "text/plain" ? "text/plain; charset=utf-8" : adjunto.tipo,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": adjunto.tipo === "application/pdf" ? "default-src 'none'; frame-ancestors 'none'" : "default-src 'none'; sandbox; frame-ancestors 'none'",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(adjunto.nombre)}`,
    "Cache-Control": "private, max-age=3600",
    "Referrer-Policy": "no-referrer",
    "Accept-Ranges": "bytes",
  };
  // Los videos se piden por tramos (sin eso un iPhone no los reproduce).
  const tramo = /^bytes=(\d*)-(\d*)$/.exec(peticion.headers.get("Range") ?? "");
  if (tramo && (tramo[1] || tramo[2])) {
    let desde = tramo[1] ? Number(tramo[1]) : Math.max(0, adjunto.bytes - Number(tramo[2]));
    let hasta = tramo[1] && tramo[2] ? Math.min(Number(tramo[2]), adjunto.bytes - 1) : adjunto.bytes - 1;
    if (desde >= adjunto.bytes || desde > hasta) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${adjunto.bytes}` } });
    hasta = Math.min(hasta, desde + 8 * 1024 * 1024 - 1);
    const parte = await deps.media.contenido(adjunto, { offset: desde, length: hasta - desde + 1 });
    if (!parte) return html(paginaNoEncontrada(), 404);
    desde = Math.min(desde, hasta);
    return new Response(parte, { status: 206, headers: { ...cabeceras, "Content-Range": `bytes ${desde}-${hasta}/${adjunto.bytes}`, "Content-Length": String(parte.length) } });
  }
  const todo = await deps.media.contenido(adjunto);
  if (!todo) return html(paginaNoEncontrada(), 404);
  return new Response(todo, { headers: { ...cabeceras, "Content-Length": String(todo.length) } });
}

async function verAgentes(url: URL, deps: Deps, extra: { llave?: { nombre: string; llave: string }; error?: string } = {}): Promise<Response> {
  const [agentes, eventos, pausa, conexiones] = await Promise.all([deps.chat.agentes(), deps.chat.eventos(), deps.chat.enPausa(), deps.puerta.conexiones(deps.ahora())]);
  return html(paginaAgentes({ sistemas: deps.sistemas, agentes, eventos, pausa, conexiones, ahora: deps.ahora(), direccion: `${url.origin}/mcp`, ...extra }), extra.error ? 400 : 200);
}

async function verSistemas(url: URL, deps: Deps, yo: Persona, extra: { llave?: { sistema: SistemaGuardado; llave: string; nuevo: boolean }; error?: string } = {}): Promise<Response> {
  const [fichas, agentes, eventos] = await Promise.all([deps.almacen.ultimasFichas(), deps.chat.agentes(), deps.registro.eventos()]);
  return html(
    paginaSistemas({ sistemas: deps.registro.todos, fichas, agentes, eventos, ahora: deps.ahora(), origen: url.origin, esDueno: yo.rol === "dueno", conSecreto: (id) => !!deps.llaveIngesta(id), ...extra }),
    extra.error ? 400 : 200,
  );
}

const SOLO_DUENO = "Eso lo hace solo quien tiene rol de dueño.";

/** Lo que una persona hace desde el panel. Un rechazo vuelve a mostrar la misma pantalla con el motivo. */
async function escribir(ruta: string, url: URL, peticion: Request, deps: Deps, yo: Persona): Promise<Response> {
  // El peso se revisa ANTES de leer nada, y quien solo lee no llega a subir archivos.
  const peso = Number(peticion.headers.get("Content-Length") ?? 0);
  if (peso > MAX_BYTES_ENVIO) return verChat(url, deps, yo, "El envío pesa demasiado. Sube menos archivos a la vez (hasta 40 MB en total).");
  if (peso > 64 * 1024 && !puedeEscribir(yo)) return verChat(url, deps, yo, "Tu acceso es de lectura: puedes leer todo, pero no escribir.");
  const { c, archivos } = await campos(peticion);
  const ahora = deps.ahora();
  const idHilo = Number(c.hilo);
  const quien: Quien = { nombre: yo.nombre, sistema: "", oficio: "dueno" };
  try {
    if (ruta === "/ajustes/perfil") {
      if (yo.id) await deps.usuarios.guardarPerfil(yo.id, { nombre: c.nombre ?? "", tema: c.tema ?? "auto", inicio: c.inicio ?? "/" });
      else await deps.usuarios.guardarTemaDeClave(c.tema ?? "auto");
      return redirigir("/ajustes");
    }
    if (ruta === "/memoria/retirar") {
      if (yo.rol !== "dueno") throw new Rechazo("Retirar una lección lo hace solo quien tiene rol de dueño.");
      await deps.memoria.retirar(Number(c.id), yo.nombre);
      return redirigir(`/memoria/leccion?id=${Number(c.id)}`);
    }
    if (ruta.startsWith("/ajustes/") || ruta.startsWith("/agentes/") || ruta.startsWith("/sistemas/") || ruta.startsWith("/avisos/")) {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
    } else if (!puedeEscribir(yo)) throw new Rechazo("Tu acceso es de lectura: puedes leer todo, pero no escribir.");

    if (ruta === "/avisos/clase") {
      await deps.avisos.encender(c.clase ?? "", c.activo === "1", yo.nombre, ahora);
      return redirigir("/avisos");
    }
    if (ruta === "/avisos/probar") {
      if (!deps.avisador) throw new Rechazo("Todavía no hay a dónde mandar avisos. Mira «Cómo se enciende».");
      try {
        await deps.avisador(`Chatman · Prueba\nSi lees esto, los avisos llegan bien.\n${url.origin}/avisos`);
      } catch (error) {
        throw new Rechazo(`El aviso de prueba no salió (${error instanceof Error ? error.message : "error"}). Revisa los dos secretos de Telegram y que le hayas escrito antes a tu bot.`);
      }
      return verAvisos(deps, yo, { aviso: "Aviso de prueba enviado. Mira tu Telegram." });
    }
    if (ruta === "/ajustes/invitar") {
      const nueva = await deps.usuarios.invitar({ correo: c.correo ?? "", nombre: c.nombre ?? "", rol: c.rol ?? "" }, ahora);
      return verAjustes(deps, yo, { aviso: `${nueva.nombre} ya puede entrar con Google usando ${nueva.correo}.` });
    }
    if (ruta === "/ajustes/persona") {
      const id = Number(c.id);
      if (c.accion === "rol") await deps.usuarios.cambiar(id, { rol: c.rol });
      else if (c.accion === "quitar") await deps.usuarios.cambiar(id, { activo: false });
      else if (c.accion === "devolver") await deps.usuarios.cambiar(id, { activo: true });
      else if (c.accion === "cerrar") await deps.usuarios.cerrarSesiones(id);
      else if (c.accion === "cerrar_clave") await deps.usuarios.cerrarSesionesDeClave();
      else return html(paginaNoEncontrada(), 400);
      return redirigir("/ajustes");
    }
    if (ruta === "/chat/nuevo" || ruta === "/chat/responder") {
      if (archivos.length > MAX_ARCHIVOS_POR_MENSAJE) throw new Rechazo(`Van hasta ${MAX_ARCHIVOS_POR_MENSAJE} archivos por mensaje. No se guardó nada.`);
      // Primero se revisan todos los archivos: si uno no sirve, no se publica nada a medias.
      const listos = archivos.map((a) => deps.media.preparar(a.nombre, a.contenido));
      await deps.media.hayCupo(yo.nombre, listos.reduce((n, a) => n + a.contenido.length, 0), ahora);
      let hilo = idHilo;
      let mensaje: number;
      if (ruta === "/chat/nuevo") {
        const r = await deps.chat.abrirHilo(quien, { tipo: c.tipo ?? "", titulo: c.titulo ?? "", texto: c.texto ?? "", gravedad: c.gravedad, para: c.para }, ahora);
        // Ya había un tema vivo con ese título: no se pierde lo escrito ni se cuelgan archivos de un mensaje ajeno.
        if (r.duplicado) throw new Rechazo(`Ya hay un tema abierto con ese título (el #${r.hilo.id}). Entra a ese tema y escribe ahí; no se publicó nada.`);
        hilo = r.hilo.id;
        mensaje = listos.length ? ((await deps.chat.hilo(hilo))?.mensajes[0]?.id ?? 0) : 0;
      } else {
        mensaje = (await deps.chat.responder(quien, idHilo, c.texto, ahora, { conAdjuntos: listos.length > 0 })).mensaje;
      }
      for (const archivo of listos) await deps.media.guardar(archivo, { hilo, mensaje, autor: yo.nombre }, ahora);
      return redirigir(`/chat/hilo?id=${hilo}`);
    }
    if (ruta === "/chat/adjunto/retirar") {
      await deps.media.retirar(Number(c.id), yo.nombre, ahora);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/chat/accion") {
      const motivo = (c.texto ?? "").trim() || `Lo decidió ${yo.nombre} desde el panel.`;
      if (c.accion === "comprobar_si" || c.accion === "comprobar_no") await deps.chat.comprobar(quien, idHilo, c.accion === "comprobar_si", motivo, ahora);
      else if (c.accion === "descartar" && yo.rol !== "dueno") throw new Rechazo("Descartar un tema lo hace solo quien tiene rol de dueño.");
      else if (c.accion === "descartar") await deps.chat.descartar(quien, idHilo, motivo, ahora);
      else if (c.accion === "reabrir") await deps.chat.reabrir(quien, idHilo, ahora);
      else if (c.accion === "soltar") await deps.chat.soltar(quien, idHilo, ahora);
      else return html(paginaNoEncontrada(), 400);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/agentes/nuevo") {
      const r = await deps.chat.crearAgente({ nombre: c.nombre ?? "", sistema: c.sistema ?? "", oficio: c.oficio ?? "", dias: Number(c.dias) || undefined }, ahora);
      return verAgentes(url, deps, { llave: { nombre: r.agente.nombre, llave: r.llave } });
    }
    if (ruta === "/sistemas/nuevo") {
      const r = await deps.registro.crear({ nombre: c.nombre ?? "", id: c.id ?? "", salud_url: c.salud_url ?? "" }, yo.nombre, ahora);
      return verSistemas(url, deps, yo, { llave: { sistema: r.sistema, llave: r.llave, nuevo: true } });
    }
    if (ruta === "/sistemas/editar") {
      await deps.registro.editar(c.id ?? "", { nombre: c.nombre ?? "", salud_url: c.salud_url ?? "" }, yo.nombre, ahora);
      return redirigir("/sistemas");
    }
    if (ruta === "/sistemas/llave") {
      const r = await deps.registro.renovarLlave(c.id ?? "", yo.nombre, ahora);
      return verSistemas(url, deps, yo, { llave: { sistema: r.sistema, llave: r.llave, nuevo: false } });
    }
    if (ruta === "/sistemas/archivar") {
      // Hay que escribir el identificador: archivar corta el acceso de sus agentes.
      if ((c.confirma ?? "").trim().toLowerCase() !== (c.id ?? "")) throw new Rechazo(`Para archivar, escribe el identificador del sistema («${c.id ?? ""}») en la casilla. No se archivó nada.`);
      await deps.registro.archivar(c.id ?? "", yo.nombre, ahora);
      await deps.chat.desactivarAgentesDe(c.id ?? "", ahora);
      return redirigir("/sistemas");
    }
    if (ruta === "/sistemas/devolver") {
      await deps.registro.devolver(c.id ?? "", yo.nombre, ahora);
      return redirigir("/sistemas");
    }
    if (ruta === "/agentes/renovar") {
      const r = await deps.chat.renovarLlave(Number(c.id), ahora);
      return verAgentes(url, deps, { llave: { nombre: r.agente.nombre, llave: r.llave } });
    }
    if (ruta === "/agentes/cortar") {
      const cortada = await deps.puerta.cortar(Number(c.id), yo.nombre, ahora);
      const agente = cortada ? (await deps.chat.agentes()).find((a) => a.id === cortada.agente_id) : undefined;
      if (cortada && agente) await deps.chat.anotarEvento(agente.nombre, `${yo.nombre} cortó la conexión de «${cortada.cliente_nombre}».`, ahora);
      return redirigir("/agentes");
    }
    if (ruta === "/agentes/quitar") {
      await deps.puerta.cortarLasDe(Number(c.id), yo.nombre, ahora);
      await deps.chat.desactivarAgente(Number(c.id), ahora);
      return redirigir("/agentes");
    }
    if (ruta === "/agentes/pausa") {
      await deps.chat.ponerPausa(c.pausa === "1", ahora);
      return redirigir("/agentes");
    }
  } catch (error) {
    if (!(error instanceof Rechazo)) throw error;
    if (ruta.startsWith("/ajustes")) return verAjustes(deps, yo, { error: error.message });
    if (ruta.startsWith("/avisos")) return verAvisos(deps, yo, { error: error.message });
    if (ruta === "/memoria/retirar") return verLeccion(Number(c.id), deps, yo, error.message);
    if (ruta.startsWith("/agentes")) return verAgentes(url, deps, { error: error.message });
    if (ruta.startsWith("/sistemas")) return verSistemas(url, deps, yo, { error: error.message });
    if (ruta === "/chat/nuevo") return verChat(url, deps, yo, error.message);
    return verHilo(idHilo, deps, yo, error.message);
  }
  return html(paginaNoEncontrada(), 404);
}

// ------------------------------------------------------------------ Entrada

/** Lee el registro de sistemas una vez y deja en `sistemas` los activos. */
async function alDia(deps: Deps): Promise<Deps> {
  await deps.registro.cargar(deps.ahora());
  return { ...deps, sistemas: deps.registro.activos };
}

export async function atender(peticion: Request, base: Deps): Promise<Response> {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  // Los estilos y el icono no necesitan la base.
  const deps = ruta === "/estilos.css" || ruta === "/icono.svg" || ruta === "/robots.txt" || ruta === "/manifiesto.webmanifest" ? base : await alDia(base);

  if (ruta === "/__salud") return json({ ok: true, version: deps.version, sistemas: deps.sistemas.length });
  if (ruta === "/estilos.css") {
    return new Response(ESTILOS, {
      headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  }
  if (ruta === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const coincide = /^\/ingesta\/([a-z][a-z0-9_]{0,29})$/.exec(ruta);
  if (coincide) return ingesta(peticion, coincide[1], deps);
  const deContexto = /^\/ingesta\/([a-z][a-z0-9_]{0,29})\/contexto$/.exec(ruta);
  if (deContexto) return ingestaDeContexto(peticion, deContexto[1], deps);
  // Los agentes entran por aquí, cada uno con su llave o con su inicio de sesión. No usa la sesión del panel.
  if (ruta === "/mcp") {
    const respuesta = await atenderMcp(peticion, deps);
    // Lo urgente no espera a la revisión de cada hora: se mira al momento, sin frenar la respuesta al agente.
    if (peticion.method === "POST" && respuesta.status === 200) {
      const tarea = revisarAvisos(deps, url.origin, true).catch((error) => console.error("chatman: el aviso falló", error instanceof Error ? error.message : error));
      if (deps.luego) deps.luego(tarea);
      else await tarea;
    }
    return respuesta;
  }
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
  const yo = await personaDe(peticion, deps, clave);
  if (ruta === "/oauth/autorizar") {
    if (peticion.method === "POST" && !vieneDelPanel(peticion, url)) return html(paginaNoEncontrada(), 403);
    const pantallaDePermiso = await autorizar(peticion, url, deps, yo, html);
    return yo ? vestir(pantallaDePermiso, yo) : pantallaDePermiso;
  }
  if (!yo) return redirigir("/entrar");
  // Si antes de entrar había un pedido de conexión esperando, se vuelve a él.
  const pendiente = peticion.method === "GET" && (ruta === "/" || ruta === yo.inicio) ? pedidoPendiente(peticion) : null;
  if (pendiente) return redirigir(pendiente, { "Set-Cookie": GALLETA_PEDIDO_BORRADA });
  if (peticion.method === "POST") {
    // Solo formularios enviados desde el propio panel.
    if (!vieneDelPanel(peticion, url)) return html(paginaNoEncontrada(), 403);
    return vestir(await escribir(ruta, url, peticion, deps, yo), yo);
  }
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return html(paginaNoEncontrada(), 405);
  const archivo = /^\/media\/(\d{1,12})$/.exec(ruta);
  if (archivo) return verMedia(Number(archivo[1]), peticion, deps);
  return vestir(await pantalla(ruta, url, deps, yo), yo);
}

async function pantalla(ruta: string, url: URL, deps: Deps, yo: Persona): Promise<Response> {
  if (ruta === "/") return inicio(deps);
  if (ruta === "/matriz") return matriz(url, deps);
  if (ruta === "/diferencias") return diferencias(url, deps);
  if (ruta === "/versiones") return verVersiones(deps);
  if (ruta === "/elemento") return elemento(url, deps);
  if (ruta === "/chat") return verChat(url, deps, yo);
  if (ruta === "/chat/hilo") return verHilo(Number(url.searchParams.get("id")), deps, yo);
  if (ruta === "/agentes") return verAgentes(url, deps);
  if (ruta === "/sistemas") return verSistemas(url, deps, yo);
  if (ruta === "/memoria") return verMemoria(url, deps);
  if (ruta === "/memoria/leccion") return verLeccion(Number(url.searchParams.get("id")), deps, yo);
  if (ruta === "/ajustes") return verAjustes(deps, yo);
  if (ruta === "/avisos") return verAvisos(deps, yo);
  if (ruta === "/incidentes") return verIncidentes(url, deps);
  if (ruta === "/incidentes/ver") {
    const [uno, cuentas] = await Promise.all([deps.incidentes.uno(Number(url.searchParams.get("id"))), deps.incidentes.cuentas()]);
    return uno ? html(paginaIncidente(uno, deps.sistemas, cuentas.map((c) => c.sistema), deps.ahora())) : html(paginaNoEncontrada(), 404);
  }
  return html(paginaNoEncontrada(), 404);
}

async function verMemoria(url: URL, deps: Deps): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const ver = url.searchParams.get("ver") ?? "";
  const filtro = ["comprobadas", "fallas", "reglas", "en_duda"].includes(ver) ? ver : "";
  const [todas, cuentas] = await Promise.all([
    deps.memoria.buscar({ q, clase: filtro === "fallas" ? "falla" : filtro === "reglas" ? "regla" : "", limite: 50 }),
    deps.memoria.cuentas(),
  ]);
  const lecciones = todas.filter((l) => (filtro === "comprobadas" ? l.n_fallo === 0 && l.n_funciono > 0 : filtro === "en_duda" ? l.n_fallo > 0 : true));
  return html(paginaMemoria({ ahora: deps.ahora(), sistemas: deps.sistemas, lecciones, cuentas, q, filtro }));
}

async function verLeccion(id: number, deps: Deps, yo: Persona, error?: string): Promise<Response> {
  const leccion = await deps.memoria.leccion(id);
  if (!leccion) return html(paginaNoEncontrada(), 404);
  const [ecos, sucesoras, anterior, conocidos] = await Promise.all([deps.memoria.ecos(id), deps.memoria.sucesoras(id), leccion.sigue_a ? deps.memoria.leccion(leccion.sigue_a) : Promise.resolve(null), deps.almacen.historialDeFichas(300)]);
  return html(
    paginaLeccion({ ahora: deps.ahora(), sistemas: [...deps.sistemas, ...archivados(deps)], conocidos, leccion, ecos, sucesoras, anterior, faltan: deps.memoria.faltanPorOpinar(leccion, ecos), puedeRetirar: yo.rol === "dueno", error }),
    error ? 400 : 200,
  );
}

/** El cron de cada hora: la limpieza del chat (lo vencido deja de estorbar) y la salud de cada sistema. */
export async function tareasDeCadaHora(base: Deps): Promise<void> {
  const deps = await alDia(base);
  const [limpieza] = await Promise.allSettled([deps.chat.limpieza(deps.ahora()), revisarSalud(deps), deps.puerta.limpieza(deps.ahora())]);
  if (limpieza.status === "rejected") console.error("chatman: la limpieza falló", limpieza.reason);
  // Los avisos van al final: cuentan con la salud recién leída. Si fallan, lo demás ya quedó hecho.
  try {
    await revisarAvisos(deps, "");
  } catch (error) {
    console.error("chatman: los avisos fallaron", error instanceof Error ? error.message : error);
  }
}

/** Lee la salud en vivo de cada sistema que tenga dirección. Una falla de uno no frena a los demás. */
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
        if (salud.version) await deps.almacen.anotarDespliegue(s.id, salud.version, cuando);
      }),
  );
}
