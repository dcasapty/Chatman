/** Entrar y salir del panel: la clave de emergencia, Google, la sesión y el freno de intentos. */
import { type Persona } from "./paginas_ajustes";
import { EntradaFallida, GALLETA_GOOGLE, GALLETA_GOOGLE_BORRADA, idaAGoogle, vueltaDeGoogle, type Cara } from "./usuarios";
import { HUECO_DE_AVISOS, HUECO_DE_PERSONA, paginaEntrando, paginaEntrar, paginaNoEncontrada, h, llevandoLoEscrito, sinReflejo } from "./paginas";
import { crearSesion, GALLETA, galletaDeSesion, iguales, leerGalleta, leerSesion, quiereBarraLisa, type Sesion } from "./sesion";
import { MAX_INTENTOS, VENTANA_INTENTOS_MS, type Deps, html, redirigir, SEGURIDAD } from "./http";

export function origenDe(peticion: Request): string {
  return (peticion.headers.get("CF-Connecting-IP") ?? "desconocido").slice(0, 60);
}

export async function frenado(peticion: Request, deps: Deps): Promise<boolean> {
  const desde = new Date(deps.ahora().getTime() - VENTANA_INTENTOS_MS).toISOString();
  return (await deps.almacen.intentosDesde(origenDe(peticion), desde)) >= MAX_INTENTOS;
}

export async function anotarFallo(peticion: Request, deps: Deps): Promise<void> {
  const ahora = deps.ahora();
  await deps.almacen.anotarIntento(origenDe(peticion), ahora.toISOString(), new Date(ahora.getTime() - 24 * 60 * 60 * 1000).toISOString());
}

export async function entrar(peticion: Request, deps: Deps, secreto: string): Promise<Response> {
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
export async function entrarConGoogle(ruta: string, url: URL, peticion: Request, deps: Deps, clave: string): Promise<Response> {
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
  const declarado = !!deps.duenoCorreo && identidad.correo === deps.duenoCorreo.trim().toLowerCase();
  if (!usuario && declarado) usuario = await deps.usuarios.primerDueno(identidad.correo, identidad.nombre, ahora);
  // Se le dice con qué cuenta entró: muchas personas tienen varias y Google no lo deja a la vista. Es su propio correo.
  const conQue = `Entraste a Google como ${identidad.correo}.`;
  // Esto solo lo lee quien demostró tener el correo declarado como dueño.
  if (!usuario && declarado) return rechazar(`${conQue} Es el correo declarado como dueño, pero la cuenta principal ya se creó con otro correo. Entra con la clave (Entrada de emergencia) e invítate en Ajustes.`, 403);
  // El mismo mensaje para «no invitado» y «sin acceso»: no se le cuenta a un extraño quién está en la lista.
  if (!usuario || !usuario.activo) return rechazar(`${conQue} Ese correo no está invitado a este panel. Si tienes otra cuenta de Google, prueba con esa; si no, pídele a la persona dueña que te invite.`, 403);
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
export function vieneDelPanel(peticion: Request, url: URL): boolean {
  const origen = peticion.headers.get("Origin");
  if (origen === url.origin) return true;
  return (origen === null || origen === "null") && peticion.headers.get("Sec-Fetch-Site") === "same-origin";
}

/** Quién mira el panel, leído de su sesión y confirmado en la base (así quitar el acceso vale al instante). */
export async function personaDe(peticion: Request, deps: Deps, clave: string, aunqueVencida = false): Promise<Persona | null> {
  return personaDeSesion(await sesionDe(peticion, deps, clave, aunqueVencida), deps);
}

/** La sesión que trae la petición, comprobada solo por su firma: no va a la base. */
export function sesionDe(peticion: Request, deps: Deps, clave: string, aunqueVencida = false): Promise<Sesion | null> {
  return leerSesion(clave, leerGalleta(peticion.headers.get("Cookie"), GALLETA), deps.ahora().getTime(), aunqueVencida);
}

/** Con la firma buena, se pregunta a la base si esa sesión sigue valiendo (alguien pudo cerrarla). */
export async function personaDeSesion(sesion: Sesion | null, deps: Deps): Promise<Persona | null> {
  if (!sesion) return null;
  // La entrada de emergencia también se puede cerrar: basta subir su vuelta en Ajustes.
  if (sesion.uid === 0) {
    if (!deps.clavePanel) return null;
    const [vuelta, tema, nombre] = await Promise.all([deps.usuarios.vueltaDeClave(), deps.usuarios.temaDeClave(), deps.usuarios.nombreDeClave()]);
    return sesion.ver === vuelta ? { id: 0, nombre, correo: "", rol: "dueno", tema, inicio: "/" } : null;
  }
  const u = await deps.usuarios.porId(sesion.uid);
  if (!u || !u.activo || u.sesiones !== sesion.ver) return null;
  return { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, tema: u.tema, inicio: u.inicio };
}

/** Lo que espera por una persona. Aprobar algo y contestar una pregunta no pesan igual: el número del menú los distingue. */
export interface PorTi {
  propuestas: number;
  preguntas: number;
}
const NADA: PorTi = { propuestas: 0, preguntas: 0 };

function numerito({ propuestas, preguntas }: PorTi): string {
  const total = propuestas + preguntas;
  if (!total) return "";
  const dicho = [propuestas ? `${propuestas} por aprobar` : "", preguntas ? `${preguntas} ${preguntas === 1 ? "pregunta" : "preguntas"} por contestar` : ""].filter(Boolean).join(" y ");
  return `<b class="por-ti${propuestas ? "" : " solo-preguntas"}" aria-label="${dicho}">${total > 9 ? "9+" : total}</b>`;
}

/** Cuántas cosas esperan por esta persona: lo que los agentes le proponen (si decide) y las preguntas que le hicieron. */
export async function esperanPor(yo: Persona, deps: Deps): Promise<PorTi> {
  const [propuestas, preguntas] = await Promise.all([yo.rol === "dueno" ? deps.propuestas.enEspera(deps.ahora()) : [], deps.chat.menciones.paraPersona(yo)]);
  return { propuestas: propuestas.length, preguntas: preguntas.length };
}

const fotoDe = (c: Cara): string => `<img src="/personas/foto?id=${c.id}&amp;v=${encodeURIComponent(c.clave.slice(-8))}" alt="" loading="lazy">`;

/** Pone en la página el tema de la persona, su cara en el menú, cuántas cosas esperan por ella y las fotos de las personas. */
export async function vestir(respuesta: Response, yo: Persona, peticion: Request, porTi: PorTi = NADA, caras: readonly Cara[] = []): Promise<Response> {
  if (!(respuesta.headers.get("Content-Type") ?? "").startsWith("text/html")) return respuesta;
  const lisa = quiereBarraLisa(peticion.headers.get("Cookie"));
  const mia = caras.find((c) => c.id === yo.id);
  const inicial = h([...yo.nombre][0]?.toUpperCase() ?? "?") + (mia ? fotoDe(mia) : "");
  const porNombre = new Map(caras.map((c) => [h(c.nombre), c]));
  const texto = (await respuesta.text())
    // Las caras de las personas salen con sus iniciales (src/avatar.ts); aquí, en un solo sitio, se les pone su foto.
    .replace(/(<span class="avatar humano[^"]*" title="([^"]*)"[^>]*>[^<]*)(?=<\/span>)/g, (todo, _abre, nombre: string) => (porNombre.has(nombre) ? todo + fotoDe(porNombre.get(nombre)!) : todo))
    // Con función: así un nombre con signos como «$» no se interpreta como una orden de reemplazo.
    .replace('<html lang="es" data-tema="auto">', () => `<html lang="es" data-tema="${h(yo.tema)}"${lisa ? ' data-barra="lisa"' : ""}>`)
    .replace('name="barra_lisa" value="1"', (casilla) => (lisa ? `${casilla} checked` : casilla))
    .replace(HUECO_DE_AVISOS, () => numerito(porTi))
    .replace(HUECO_DE_PERSONA, (_, donde: number, todo: string) => {
      const enlace = `<a class="persona" href="/ajustes" title="${h(yo.nombre)}" aria-label="Tus ajustes, ${h(yo.nombre)}">${inicial}</a>`;
      const formulario = /<form class="[^"]*" id="(escribir|responder)"/.exec(todo.slice(donde))?.[1];
      return formulario ? llevandoLoEscrito(enlace, formulario) : enlace;
    });
  const paraIphone = /iPhone|iPod/.test(peticion.headers.get("User-Agent") ?? "");
  return new Response(paraIphone ? texto : sinReflejo(texto), { status: respuesta.status, headers: respuesta.headers });
}
