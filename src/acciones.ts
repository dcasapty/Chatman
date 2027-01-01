/** Lo que se hace desde el panel (los formularios). Todo pasa por aquí, con sus permisos. */
import { esVoz } from "./voz";
import { SIN_LLAVE } from "./historial";
import { cargarHistorial, revisarRamas, revisarRepos } from "./tareas";
import { Rechazo, type Quien } from "./chat";
import { RAMAS_POR_LECTURA } from "./ramas";
import { ErrorDeGithub, lector } from "./repos";
import { NOMBRE_DE_ALFRED } from "./alfred";
import type { Reconocido } from "./menciones";
import { MAX_POR_ARCHIVADA } from "./paginas_ordenar";
import { MAX_ARCHIVOS_POR_MENSAJE } from "./media";
import { type Persona } from "./paginas_ajustes";
import { paginaNoEncontrada } from "./paginas";
import { lugarDe, rutaPropia } from "./borradores";
import { MAX_BYTES_ENVIO, type Deps, esTipo, html, redirigir } from "./http";
import { nombreDeAparato, porTodos } from "./push";
import { galletaDeBarra } from "./sesion";
import { elemento, verAvisos, verEditarAgente, verParticipan, verRondas, verDespertar, puedeEscribir, verChat, verMejoras, verTemas, verVersiones, verHilo, verAjustes, verAgentes, verSistemas, verLeccion, verEditarLeccion, verPropuestas, verEncargos, verRecorrido, verAlfred, verRamas, verEstadoDeRamas } from "./pantallas";

export interface Subido {
  nombre: string;
  contenido: Uint8Array;
}

const MINUTOS_ENTRE_LECTURAS = 10;
/** Las ramas de un solo negocio se dejan releer más seguido: son menos preguntas a GitHub que leerlos todos. */
const MINUTOS_ENTRE_LECTURAS_DE_RAMAS = 2;
/** Un repositorio recién puesto se lee después de contestar: la persona no espera a GitHub. */
async function leerYa(deps: Deps, sistema: string): Promise<void> {
  const tarea = revisarRepos(deps, sistema);
  if (deps.luego) deps.luego(tarea);
  else await tarea;
}

/** Lo que no debe hacer esperar a quien tocó el botón. Si falla, lo que ya se guardó sigue guardado. */
/** A cuántos agentes despierta un solo mensaje: cada llamada abre una sesión de Claude, y un mensaje no debe abrir diez. */
export const MAX_DESPERTADOS_POR_MENSAJE = 3;

async function alFondo(deps: Deps, tarea: Promise<unknown>, que: string): Promise<void> {
  const segura = tarea.catch((error) => console.error(`chatman: no se pudo ${que}`, error instanceof Error ? error.message : error));
  if (deps.luego) deps.luego(segura);
  else await segura;
}

export async function campos(peticion: Request): Promise<{ c: Record<string, string>; archivos: Subido[] }> {
  const c: Record<string, string> = {};
  const archivos: Subido[] = [];
  try {
    for (const [clave, valor] of (await peticion.formData()).entries() as IterableIterator<[string, string | File]>) {
      // Lo que se elige con el dedo llega repetido: una línea por cada uno.
      if (typeof valor === "string") c[clave] = (clave === "mencion" || clave === "traer") && c[clave] ? `${c[clave]}\n${valor}` : valor;
      // Un campo de archivos vacío llega como un archivo sin nombre y sin peso: no cuenta.
      else if (clave === "archivos" && valor.size > 0) archivos.push({ nombre: valor.name, contenido: new Uint8Array(await valor.arrayBuffer()) });
    }
  } catch {
    // Sin formulario legible: se trata como vacío.
  }
  return { c, archivos };
}

/** Guarda lo que alguien llevaba escrito, con las menciones que ya había tocado. `false` = no se pudo guardar. */
export async function guardarBorrador(deps: Deps, persona: number, c: Record<string, string>, conArchivos: boolean): Promise<boolean> {
  const lineas = (v?: string): string[] => (v ?? "").split("\n").filter(Boolean);
  const elegidos = { mencion: lineas(c.mencion), traer: lineas(c.traer).filter((t) => t !== c.cita) };
  const texto = elegidos.mencion.length || elegidos.traer.length ? await deps.chat.menciones.componer(c.texto ?? "", elegidos) : (c.texto ?? "");
  // Una página que se abrió vacía no borra lo que se escribió en otra pestaña.
  if (!texto.trim() && !conArchivos && !c.traia) return true;
  return deps.borradores.guardar(persona, lugarDe(c.hilo), texto, conArchivos, deps.ahora());
}

export const SOLO_DUENO = "Eso lo hace solo quien tiene rol de dueño.";

/** Lo que una persona hace desde el panel. Un rechazo vuelve a mostrar la misma pantalla con el motivo. */
export async function escribir(ruta: string, url: URL, peticion: Request, deps: Deps, yo: Persona): Promise<Response> {
  // El peso se revisa ANTES de leer nada, y quien solo lee no llega a subir archivos.
  const peso = Number(peticion.headers.get("Content-Length") ?? 0);
  if (peso > MAX_BYTES_ENVIO) {
    // No se lee un envío así de grande, y por eso lo escrito no se puede rescatar aquí: el guion del chat lo frena antes de salir
    // (src/guion_chat.ts). Si igual llega, al menos se vuelve a la pantalla de donde salió, no al chat general.
    const error = "El envío pesa demasiado y no se envió nada. Sube menos archivos a la vez (hasta 40 MB en total).";
    const referente = (() => {
      try {
        const de = new URL(peticion.headers.get("Referer") ?? "");
        return de.origin === url.origin ? de.pathname + de.search : "";
      } catch {
        return "";
      }
    })();
    const origen = rutaPropia(referente);
    const tema = /^\/chat\/hilo\?id=(\d{1,9})/.exec(origen ?? "");
    if (tema) return verHilo(Number(tema[1]), deps, yo, { error });
    return verChat(origen?.startsWith("/chat?") ? new URL(origen, url) : url, deps, yo, { error });
  }
  if (peso > 64 * 1024 && !puedeEscribir(yo)) return verChat(url, deps, yo, { error: "Tu acceso es de lectura: puedes leer todo, pero no escribir." });
  const { c, archivos } = await campos(peticion);
  const ahora = deps.ahora();
  const idHilo = Number(c.hilo);
  const quien: Quien = { nombre: yo.nombre, sistema: "", oficio: "dueno" };
  let apartado = "";
  // Hasta dónde bajó en el chat. Va antes de todo: también lee quien no puede escribir.
  const salaLeida = c.sala === "entre" || /^hilo:\d{1,9}$/.test(c.sala ?? "") || deps.sistemas.some((s) => s.id === c.sala) ? c.sala : "";
  if (c.leido) await deps.leido.marcar(yo.id, salaLeida, Number(c.leido), ahora);
  if (ruta === "/visto") await deps.leido.marcarLista(yo.id, c.que ?? "", c.hasta ?? "", ahora);
  if (ruta === "/chat/leido" || ruta === "/visto") return new Response(null, { status: 204 });
  try {
    if (ruta === "/ajustes/perfil") {
      // La foto se revisa antes: si no sirve, no se cambia nada a medias.
      const foto = archivos[0] ? deps.media.prepararFoto(archivos[0].nombre, archivos[0].contenido) : null;
      if (yo.id) await deps.usuarios.guardarPerfil(yo.id, { nombre: c.nombre ?? "", tema: c.tema ?? "auto", inicio: c.inicio ?? "/" });
      else {
        if (c.nombre !== undefined) await deps.usuarios.guardarNombreDeClave(c.nombre);
        await deps.usuarios.guardarTemaDeClave(c.tema ?? "auto");
      }
      if (foto || c.quitar_foto === "1") {
        const clave = foto ? await deps.media.guardarFoto(yo.id, foto, "personas") : "";
        try {
          await deps.media.borrarFoto(await deps.usuarios.ponerFoto(yo.id, { clave, tipo: foto?.tipo ?? "" }));
        } catch (error) {
          await deps.media.borrarFoto(clave); // no se usó
          throw error;
        }
      }
      return redirigir("/ajustes?guardado=1", { "Set-Cookie": galletaDeBarra(c.barra_lisa === "1") });
    }
    if (ruta === "/memoria/retirar") {
      if (yo.rol !== "dueno") throw new Rechazo("Retirar una lección lo hace solo quien tiene rol de dueño.");
      await deps.memoria.retirar(Number(c.id), yo.nombre);
      return redirigir(`/memoria/leccion?id=${Number(c.id)}`);
    }
    if (ruta === "/memoria/restaurar") {
      if (yo.rol !== "dueno") throw new Rechazo("Recuperar una lección lo hace solo quien tiene rol de dueño.");
      await deps.memoria.restaurar(Number(c.id));
      return redirigir(`/memoria/leccion?id=${Number(c.id)}`);
    }
    if (ruta === "/memoria/guardar") {
      if (yo.rol !== "dueno") throw new Rechazo("Escribir o corregir una lección desde el panel lo hace solo quien tiene rol de dueño.");
      if (c.id) {
        const l = await deps.memoria.corregir(Number(c.id), c, yo.nombre, c.vista ?? "", deps.ahora());
        return redirigir(`/memoria/leccion?id=${l.id}`);
      }
      if (!deps.sistemas.some((s) => s.id === c.sistema)) throw new Rechazo("Elige de qué sistema es la lección.");
      const { leccion } = await deps.memoria.registrar({ nombre: yo.nombre, sistema: c.sistema ?? "", oficio: "dueno" }, c, deps.ahora());
      return redirigir(`/memoria/leccion?id=${leccion.id}`);
    }
    if (ruta.startsWith("/ajustes/") || ruta.startsWith("/agentes/") || ruta.startsWith("/sistemas/") || ruta.startsWith("/avisos/")) {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
    } else if (!puedeEscribir(yo)) throw new Rechazo("Tu acceso es de lectura: puedes leer todo, pero no escribir.");

    if (ruta.startsWith("/decidir/")) {
      const tipo = c.tipo ?? null;
      if (!esTipo(tipo)) return html(paginaNoEncontrada(), 404);
      const activos = new Set(deps.sistemas.map((s) => s.id));
      let nombre = c.nombre ?? "";
      if (ruta === "/decidir/no-aplica") await deps.decisiones.noAplica({ tipo, nombre, sistema: c.sistema ?? "", motivo: c.motivo ?? "" }, activos, yo.nombre, ahora);
      else if (ruta === "/decidir/si-aplica") await deps.decisiones.siAplica(tipo, nombre, c.sistema ?? "");
      else if (ruta === "/decidir/unir") nombre = await deps.decisiones.unir(tipo, nombre, c.otro ?? "", activos, yo.nombre, ahora);
      else if (ruta === "/decidir/separar") await deps.decisiones.separar(tipo, c.otro ?? "");
      else return html(paginaNoEncontrada(), 404);
      return redirigir(`/elemento?${new URLSearchParams({ tipo, nombre })}`);
    }
    if (ruta === "/avisos/clase") {
      await deps.avisos.encender(c.clase ?? "", c.activo === "1", yo.nombre, ahora);
      return redirigir("/avisos");
    }
    if (ruta === "/avisos/aparato") {
      await deps.push.encender(yo.id, { direccion: c.direccion ?? "", p256dh: c.p256dh ?? "", secreto: c.secreto ?? "", aparato: nombreDeAparato(peticion.headers.get("User-Agent") ?? "") }, ahora);
      return redirigir("/avisos");
    }
    if (ruta === "/avisos/quitar") {
      await deps.push.quitar(Number(c.id));
      return redirigir("/avisos");
    }
    if (ruta === "/avisos/probar") {
      const avisador = porTodos(deps.avisador, await deps.push.avisador(deps.traer, url.origin, ahora));
      if (!avisador) throw new Rechazo("Todavía no hay ningún aparato encendido. Toca «Encender en este aparato» y vuelve a probar.");
      const texto = "Si lees esto, los avisos llegan bien.";
      try {
        await avisador(`Chatman · Prueba\n${texto}\n${url.origin}/avisos`, { clase: "prueba", titulo: "Chatman", texto, ruta: "/avisos" });
      } catch (error) {
        throw new Rechazo(`El aviso de prueba no salió: ${error instanceof Error ? error.message : "error"}. Quita el aparato de la lista y vuelve a encenderlo.`);
      }
      return verAvisos(deps, yo, { aviso: "Aviso de prueba enviado: tiene que llegar en unos segundos." });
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
    if (ruta === "/versiones/leer") {
      if (yo.rol !== "dueno") throw new Rechazo("Leer los repositorios al momento lo hace quien tiene rol de dueño. Solos se leen cada hora.");
      const hace = (iso: string): number => ahora.getTime() - Date.parse(iso || "1970-01-01T00:00:00Z");
      const viejos = deps.registro.activos.filter((s) => s.repo && hace(s.repo_leido) > MINUTOS_ENTRE_LECTURAS * 60000);
      if (!viejos.length) throw new Rechazo(`Se acaban de leer. Espera ${MINUTOS_ENTRE_LECTURAS} minutos: GitHub pone un tope de lecturas por hora.`);
      for (const s of viejos) await revisarRepos(deps, s.id);
      // Lo viejo sigue cargando por detrás, un pedazo pequeño: la página no se queda esperando.
      if (deps.luego) deps.luego(revisarRamas(deps).then(() => cargarHistorial(deps, deps.llaveGithub ? { paginas: 10, estados: 20, detalles: 30 } : SIN_LLAVE)));
      return redirigir("/versiones");
    }
    if (ruta === "/ramas/leer") {
      if (yo.rol !== "dueno") throw new Rechazo("Leer las ramas al momento lo hace quien tiene rol de dueño. Solas se leen cada hora.");
      const s = deps.registro.activos.find((x) => x.repo && x.id === c.sistema);
      if (!s) throw new Rechazo("Ese negocio no tiene repositorio puesto. Se pone en Negocios.");
      const [leidas] = await deps.ramas.de([s.id]);
      if (leidas.leido && ahora.getTime() - Date.parse(leidas.leido) < MINUTOS_ENTRE_LECTURAS_DE_RAMAS * 60000) throw new Rechazo(`Se acaban de leer. Espera ${MINUTOS_ENTRE_LECTURAS_DE_RAMAS} minutos: GitHub pone un tope de lecturas por hora.`);
      // Se espera a GitHub: quien toca el botón quiere ver lo de ahora, no lo de hace una hora.
      try {
        await deps.ramas.leer(s.id, s.repo, lector(s.repo, deps.traer, deps.llaveGithub), deps.llaveGithub ? RAMAS_POR_LECTURA.con : RAMAS_POR_LECTURA.sin, ahora);
      } catch (error) {
        if (!(error instanceof ErrorDeGithub)) throw error;
        await deps.repos.fallo(s.id, s.repo, error.message);
      }
      return redirigir(`${c.vuelve === "estado" ? "/ramas/estado" : "/ramas"}?sistema=${encodeURIComponent(s.id)}`);
    }
    if (ruta === "/ramas/resumen") {
      if (yo.rol !== "dueno") throw new Rechazo("Pedirle el resumen a Alfred lo hace quien tiene rol de dueño: cada resumen gasta de su tope del día.");
      return verEstadoDeRamas(new URL(`/ramas/estado?sistema=${encodeURIComponent(c.sistema ?? "")}`, url), deps, yo, { resumir: true });
    }
    if (ruta === "/propuestas/decidir") {
      if (yo.rol !== "dueno") throw new Rechazo("Contestar una propuesta lo hace solo quien tiene rol de dueño.");
      const p = await deps.propuestas.decidir(yo.nombre, Number(c.id), c.que ?? "", ahora, c.vista || "espera", c.nota ?? "");
      // Con el «sí» (o con lo que escribió en «Otro») empieza ya; con un arrepentimiento, se entera ya de que tiene que parar.
      if (p.estado !== "no" || p.antes === "si") {
        const suyo = (await deps.chat.agentes()).find((a) => a.nombre === p.autor);
        if (suyo) await alFondo(deps, deps.despertadores.llamar(suyo.id, ahora), "despertar al agente");
      }
      return redirigir(c.volver === "propuestas" ? `/propuestas?contestada=${Number(c.id)}` : `/?contestada=${Number(c.id)}`);
    }
    if (ruta === "/tareas/marcar") {
      if (yo.rol !== "dueno") throw new Rechazo("Marcar una tarea lo hace solo quien tiene rol de dueño.");
      await deps.encargos.marcar(yo.nombre, Number(c.id), c.que ?? "", ahora);
      return redirigir(c.volver === "inicio" ? "/" : "/tareas");
    }
    if (ruta === "/agentes/ritmo") {
      await deps.turnos.ponerRitmo(Number(c.id), c.ritmo ?? "", yo.nombre, ahora);
      return redirigir(`/agentes#agente-${Number(c.id)}`);
    }
    if (ruta === "/mejoras/nueva") {
      await deps.mejoras.proponer(quien, { titulo: c.titulo, problema: c.problema, solucion: c.solucion, quiza: (c.mencion ?? "").split("\n").filter(Boolean) }, ahora);
      return redirigir("/mejoras");
    }
    if (ruta === "/mejoras/opinar") {
      await deps.mejoras.opinar(quien, Number(c.id), { sistema: c.sistema, postura: c.postura, nota: c.nota }, ahora);
      return redirigir(`/mejoras#mejora-${Number(c.id)}`);
    }
    if (ruta === "/continuar") {
      if (yo.rol !== "dueno") throw new Rechazo("Pedirle a un agente que continúe lo hace solo quien tiene rol de dueño.");
      const volver = /^\/[a-z][\w\-/?=&%#.]*$/i.test(c.volver ?? "") ? c.volver : "/";
      const agentes = await deps.chat.agentes();
      // El título y a quién le toca salen de la base, nunca del formulario.
      let titulo = "";
      let suyo = "";
      if (c.clase === "tema") {
        const t = (await deps.chat.hilo(Number(c.ref), { limite: 1 }))?.hilo;
        if (!t) throw new Rechazo("Ese tema ya no existe.");
        titulo = t.titulo;
        suyo = t.tomado_por || t.resuelto_por || t.autor;
      } else if (c.clase === "rama") {
        const corte = (c.ref ?? "").indexOf(":");
        const [sistema, nombre] = [(c.ref ?? "").slice(0, corte), (c.ref ?? "").slice(corte + 1)];
        const r = (await deps.ramas.de([sistema]))[0]?.ramas.find((x) => x.nombre === nombre);
        if (!r) throw new Rechazo("Esa rama ya no está. Puede que la hayan unido o borrado.");
        titulo = r.titulo || r.nombre;
        suyo = r.responsable;
      } else if (c.clase === "permiso") {
        const p = await deps.propuestas.una(Number(c.ref));
        if (!p) throw new Rechazo("Ese permiso ya no existe.");
        titulo = p.titulo;
        suyo = p.autor;
      } else if (c.clase === "mejora") {
        const m = (await deps.mejoras.lista({ id: Number(c.ref) }))[0];
        if (!m) throw new Rechazo("Esa mejora ya no existe.");
        titulo = m.titulo;
      } else throw new Rechazo("Eso no se le puede pedir a un agente desde aquí.");
      const a = agentes.find((x) => x.activo && x.nombre === (c.agente || suyo));
      if (!a) throw new Rechazo(c.agente || suyo ? `${c.agente || suyo} ya no tiene acceso. Escoge a otro agente.` : "Eso no tiene responsable todavía: escoge a quién se lo pides.");
      const { nuevo } = await deps.empujes.pedir(yo.nombre, { clase: c.clase, ref: c.ref ?? "", titulo, agente: a.nombre }, ahora);
      // Una rama sin dueño queda a nombre de quien se le pidió.
      if (c.clase === "rama" && !suyo) {
        const corte = c.ref.indexOf(":");
        await deps.ramas.llevar({ nombre: a.nombre }, c.ref.slice(0, corte), c.ref.slice(corte + 1), false, ahora).catch(() => undefined);
      }
      if (nuevo) await alFondo(deps, deps.despertadores.llamar(a.id, ahora), "despertar al agente");
      return redirigir(volver);
    }
    if (ruta === "/mejoras/decidir") {
      if (yo.rol !== "dueno") throw new Rechazo("Aprobar o descartar una mejora lo hace solo quien tiene rol de dueño.");
      if (c.que === "hecha" || c.que === "reabrir") {
        await deps.mejoras.cerrar(yo.nombre, Number(c.id), c.que === "reabrir", ahora);
        return redirigir(`/mejoras#mejora-${Number(c.id)}`);
      }
      await deps.mejoras.decidir(yo.nombre, Number(c.id), c.que ?? "", ahora);
      return redirigir(`/mejoras#mejora-${Number(c.id)}`);
    }
    if (ruta === "/chat/ir") {
      // Los archivos elegidos no viajan: con este formato llega solo su nombre, y basta para avisar.
      if (!(await guardarBorrador(deps, yo.id, c, !!c.archivos))) throw new Rechazo("El mensaje es demasiado largo para guardarlo. Acórtalo o envíalo en dos partes antes de salir.");
      return redirigir(rutaPropia(c.a) ?? "/chat");
    }
    if (ruta === "/chat/nuevo" || ruta === "/chat/responder" || ruta === "/chat/decir") {
      // El mismo formulario que llega dos veces (doble toque, internet lento) entra una sola.
      if (c.envio) {
        apartado = (await deps.borradores.apartar(yo.id, c.envio.slice(0, 64), [ruta, c.sala, c.hilo, c.responde, c.texto, c.mencion, c.traer, ...archivos.map((a) => `${a.nombre}:${a.contenido.length}`)].join("\n"), ahora)) ?? "";
        if (!apartado) return redirigir(ruta === "/chat/responder" ? `/chat/hilo?id=${idHilo}` : c.sala ? `/chat?${new URLSearchParams({ sala: c.sala })}` : "/chat");
      }
      if (archivos.length > MAX_ARCHIVOS_POR_MENSAJE) throw new Rechazo(`Van hasta ${MAX_ARCHIVOS_POR_MENSAJE} archivos por mensaje. No se guardó nada.`);
      // Primero se revisan todos los archivos: si uno no sirve, no se publica nada a medias.
      const listos = archivos.map((a) => deps.media.preparar(a.nombre, a.contenido));
      await deps.media.hayCupo(yo.nombre, listos.reduce((n, a) => n + a.contenido.length, 0), ahora);
      const elegidos = { mencion: (c.mencion ?? "").split("\n").filter(Boolean), traer: (c.traer ?? "").split("\n").filter(Boolean) };
      if (elegidos.mencion.length || elegidos.traer.length) c.texto = await deps.chat.menciones.componer(c.texto ?? "", elegidos);
      let hilo = idHilo;
      let mensaje: number;
      // Si nombra a Alfred o le responde a un mensaje suyo. Se sabe por lo que ya devolvió el chat: sin un viaje más a la base.
      let paraAlfred = false;
      let nombrados: Reconocido | undefined;
      const loNombra = (m?: Reconocido): boolean => !!m?.avisados.some((a) => a.clase === "agente" && a.nombre === NOMBRE_DE_ALFRED);
      if (ruta === "/chat/nuevo") {
        const r = await deps.chat.abrirHilo(quien, { tipo: c.tipo ?? "", titulo: c.titulo ?? "", texto: c.texto ?? "", gravedad: c.gravedad, para: c.para }, ahora);
        // Ya había un tema vivo con ese título: no se pierde lo escrito ni se cuelgan archivos de un mensaje ajeno.
        if (r.duplicado) throw new Rechazo(`Ya hay un tema abierto con ese título (el #${r.hilo.id}). Entra a ese tema y escribe ahí; no se publicó nada.`);
        hilo = r.hilo.id;
        paraAlfred = loNombra(r.menciones);
        nombrados = r.menciones;
        mensaje = (await deps.chat.hilo(hilo, { limite: 1 }))?.mensajes[0]?.id ?? 0;
      } else if (ruta === "/chat/decir") {
        const sala = deps.sistemas.some((s) => s.id === c.sala) ? c.sala : "todos";
        const r = await deps.chat.decir(quien, { sala, texto: c.texto, respondeA: c.responde ? Number(c.responde) : undefined, conAdjuntos: listos.length > 0 }, ahora);
        ({ hilo, mensaje } = r);
        nombrados = r.menciones;
        paraAlfred = loNombra(r.menciones) || (r.citado?.autor === NOMBRE_DE_ALFRED && r.citado.autor_oficio !== "dueno");
        if (c.responde) await deps.chat.menciones.marcarContestada(yo, Number(c.responde), ahora);
      } else {
        const r = await deps.chat.responder(quien, idHilo, c.texto, ahora, { conAdjuntos: listos.length > 0 });
        mensaje = r.mensaje;
        paraAlfred = loNombra(r.menciones);
        nombrados = r.menciones;
      }
      apartado = ""; // el mensaje ya entró: desde aquí no se repite, pase lo que pase con los archivos
      let sinGuardar = 0;
      for (const archivo of listos) {
        try {
          await deps.media.guardar(archivo, { hilo, mensaje, autor: yo.nombre }, ahora);
        } catch (error) {
          if (error instanceof Rechazo) throw error;
          sinGuardar++;
        }
      }
      if (ruta !== "/chat/nuevo") await deps.borradores.borrar(yo.id, lugarDe(ruta === "/chat/responder" ? c.hilo : undefined));
      // El depósito falló: el mensaje está publicado, y se dice. Antes salía «algo falló» y al reintentar quedaban dos mensajes.
      if (sinGuardar) {
        const error = `Tu mensaje SÍ se publicó, pero ${sinGuardar === 1 ? "un archivo no se pudo guardar" : `${sinGuardar} archivos no se pudieron guardar`}. No lo envíes otra vez: adjunta ${sinGuardar === 1 ? "el archivo" : "los archivos"} en un mensaje nuevo.`;
        return ruta === "/chat/decir" ? verChat(new URL(`/chat?${new URLSearchParams({ sala: c.sala ?? "" })}`, url), deps, yo, { error, borrador: "" }) : verHilo(hilo, deps, yo, { error, borrador: "" });
      }
      // Alfred contesta al fondo: la pantalla no lo espera. Va de último y arranca cuando la respuesta a la persona ya salió, así
      // ni su primer viaje a la base se cruza con ella. Si el fondo no alcanza o falla, lo contesta la pasada de la hora.
      if (paraAlfred && mensaje) await alFondo(deps, new Promise<void>((ya) => setTimeout(ya, 0)).then(() => deps.alfred.contestar(deps, mensaje, deps.ahora())), "avisar a Alfred");
      // La persona dueña nombró a un agente con @: se le despierta ya, para que conteste sin esperar a su próxima visita (lo aprobó el
      // 2026-12-27). Solo a quien nombró uno por uno (nombrar a un sistema entero no despierta a todos), hasta ${MAX_DESPERTADOS_POR_MENSAJE} por mensaje, y solo
      // si tiene despertador; al que ya viene en camino no se le llama dos veces (`Despertadores.llamar`). Va al fondo: la pantalla no espera.
      if (yo.rol === "dueno" && mensaje) {
        const aQuienes = [...new Set((nombrados?.avisados ?? []).filter((a) => a.clase === "agente" && a.activo && a.nombre !== NOMBRE_DE_ALFRED).map((a) => Number(a.quien)))].slice(0, MAX_DESPERTADOS_POR_MENSAJE);
        for (const id of aQuienes) await alFondo(deps, deps.despertadores.llamar(id, ahora), "despertar al agente mencionado");
      }
      if (ruta === "/chat/decir") return redirigir(c.sala ? `/chat?${new URLSearchParams({ sala: c.sala })}` : "/chat");
      return redirigir(`/chat/hilo?id=${hilo}#m${mensaje}`);
    }
    if (ruta === "/chat/adjunto/retirar") {
      await deps.media.retirar(Number(c.id), yo.nombre, ahora);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/temas/archivar") {
      if (yo.rol !== "dueno") throw new Rechazo("Archivar un tema lo hace solo quien tiene rol de dueño.");
      const pedidos = Object.keys(c).filter((k) => /^t-\d{1,9}$/.test(k)).map((k) => Number(k.slice(2)));
      if (!pedidos.length) throw new Rechazo("No marcaste ningún tema. No se archivó nada.");
      if (pedidos.length > MAX_POR_ARCHIVADA) throw new Rechazo(`Van hasta ${MAX_POR_ARCHIVADA} temas de una vez. No se archivó nada.`);
      // Se vuelve a leer: el chat de una sala no se archiva, y lo que ya se cerró desde que se abrió la pantalla se deja quieto.
      const vivos = new Map((await deps.chat.hilos({ vivos: true, limite: 200 })).filter((t) => !t.suelto).map((t) => [t.id, t]));
      const fallo: number[] = [];
      // Si uno no se puede, los demás siguen, y al final se dice cuál no entró. De a ocho: uno tras otro, veinte temas eran diez segundos.
      const uno = async (id: number): Promise<void> => {
        const tema = vivos.get(id);
        try {
          if (!tema) throw new Rechazo("Ya no está abierto.");
          if (tema.tipo === "relevo" && tema.estado === "resuelto") await deps.chat.archivarRelevo(quien, id, deps.encargos, ahora);
          else await deps.chat.archivar(quien, id, `Lo decidió ${yo.nombre} al ordenar los temas.`, ahora);
        } catch (error) {
          if (!(error instanceof Rechazo)) throw error;
          fallo.push(id);
        }
      };
      for (let i = 0; i < pedidos.length; i += 8) await Promise.all(pedidos.slice(i, i + 8).map(uno));
      return redirigir(`/temas/ordenar?listo=${pedidos.length - fallo.length}${fallo.length ? `&fallo=${fallo.join(",")}` : ""}`);
    }
    if (ruta === "/chat/accion") {
      // Lo que estaba a medio escribir en la caja de responder viaja con el botón (lo pone el guion del chat) y se guarda antes de decidir.
      if ((c.borrador ?? "").trim()) await deps.borradores.guardar(yo.id, lugarDe(c.hilo), c.borrador, false, ahora);
      const motivo = (c.texto ?? "").trim() || `Lo decidió ${yo.nombre} desde el panel.`;
      if (c.accion === "comprobar_si" || c.accion === "comprobar_no") await deps.chat.comprobar(quien, idHilo, c.accion === "comprobar_si", motivo, ahora);
      else if (c.accion === "descartar" && yo.rol !== "dueno") throw new Rechazo("Descartar un tema lo hace solo quien tiene rol de dueño.");
      else if (c.accion === "descartar") await deps.chat.descartar(quien, idHilo, motivo, ahora);
      else if ((c.accion === "archivar" || c.accion === "archivar_relevo") && yo.rol !== "dueno") throw new Rechazo("Archivar un tema lo hace solo quien tiene rol de dueño.");
      else if (c.accion === "archivar") await deps.chat.archivar(quien, idHilo, motivo, ahora);
      else if (c.accion === "archivar_relevo") await deps.chat.archivarRelevo(quien, idHilo, deps.encargos, ahora);
      else if (c.accion === "reabrir") await deps.chat.reabrir(quien, idHilo, ahora);
      else if ((c.accion === "fijar" || c.accion === "quitar_fijo") && yo.rol !== "dueno") throw new Rechazo("Dejar fijo un tema lo hace solo quien tiene rol de dueño.");
      else if (c.accion === "fijar" || c.accion === "quitar_fijo") await deps.chat.fijar(quien, idHilo, c.accion === "fijar", ahora);
      else if (c.accion === "soltar") await deps.chat.soltar(quien, idHilo, ahora);
      else return html(paginaNoEncontrada(), 400);
      return redirigir(`/chat/hilo?id=${idHilo}`);
    }
    if (ruta === "/agentes/nuevo") {
      // La foto se revisa antes: si no sirve, no se crea nada a medias.
      const foto = archivos[0] ? deps.media.prepararFoto(archivos[0].nombre, archivos[0].contenido) : null;
      const r = await deps.chat.crearAgente({ nombre: c.nombre ?? "", sistema: c.sistema ?? "", oficio: c.oficio ?? "", dias: Number(c.dias) || undefined }, ahora);
      if (foto) await deps.chat.ponerFoto(r.agente.id, { clave: await deps.media.guardarFoto(r.agente.id, foto), tipo: foto.tipo }, yo.nombre, ahora);
      return verAgentes(url, deps, { llave: { nombre: r.agente.nombre, llave: r.llave } });
    }
    if (ruta === "/agentes/editar") {
      const id = Number(c.id);
      const foto = archivos[0] ? deps.media.prepararFoto(archivos[0].nombre, archivos[0].contenido) : null;
      const clave = foto ? await deps.media.guardarFoto(id, foto) : "";
      try {
        await deps.chat.editarAgente(id, { nombre: c.nombre ?? "", oficio: c.oficio ?? "", sistema: c.sistema }, yo.nombre, ahora);
        if (foto || c.quitar_foto === "1") await deps.media.borrarFoto(await deps.chat.ponerFoto(id, { clave, tipo: foto?.tipo ?? "" }, yo.nombre, ahora));
      } catch (error) {
        await deps.media.borrarFoto(clave); // no se usó
        throw error;
      }
      return redirigir(`/agentes#agente-${id}`);
    }
    if (ruta === "/participan") {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      const vigentes = deps.sistemas.map((s) => s.id);
      const agentes = (await deps.chat.agentes()).filter((a) => a.activo && c[`antes-${a.id}`] !== undefined);
      // Se mira todo antes de guardar nada: si alguien más lo cambió, su cambio no se pisa.
      if (agentes.some((a) => c[`antes-${a.id}`] !== a.invitado.join(","))) throw new Rechazo("Alguien más cambió esto mientras lo mirabas. Así quedó: revisa y vuelve a guardar.");
      for (const a of agentes) await deps.chat.invitar(a.id, vigentes.filter((s) => c[`en-${a.id}-${s}`] === "1" && s !== a.sistema), yo.nombre, ahora);
      return redirigir("/participan?listo=1");
    }
    if (ruta === "/rondas/sumar" || ruta === "/rondas/quitar" || ruta === "/rondas/repaso") {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      if (ruta === "/rondas/sumar") await deps.rondas.sumar({ agente: await deps.chat.agente(Number(c.agente)), sistema: c.sistema ?? "", hora: c.hora ?? "", foco: c.foco ?? "" });
      if (ruta === "/rondas/quitar") await deps.rondas.quitar(Number(c.id));
      if (ruta === "/rondas/repaso") await deps.rondas.ponerRepaso(c.sistema ?? "", Number(c.dia));
      return redirigir("/rondas?listo=1");
    }
    if (ruta.startsWith("/despertar/")) {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      const agente = await deps.chat.agente(Number(c.agente));
      if (ruta === "/despertar/guardar") await deps.despertadores.guardar(agente, c.direccion ?? "", c.llave ?? "", yo.nombre, ahora);
      else if (ruta === "/despertar/quitar") await deps.despertadores.quitar(agente, yo.nombre, ahora);
      else if (ruta === "/despertar/ahora" && agente) await deps.despertadores.llamar(agente.id, ahora, true);
      return redirigir(`/despertar?agente=${Number(c.agente)}&hecho=${ruta.slice(11)}`);
    }
    if (ruta === "/voces") {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      for (const a of await deps.chat.agentes()) {
        const voz = c[`voz-${a.id}`];
        if (esVoz(voz)) await deps.chat.ponerVoz(a.id, voz);
      }
      return redirigir("/voces?listo=1");
    }
    if (ruta === "/alfred/orden" || ruta === "/alfred/solo" || ruta === "/alfred/indicaciones" || ruta === "/alfred/nota" || ruta === "/alfred/nota/quitar") {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      if (ruta === "/alfred/orden") {
        // Archivar lo firma Alfred con su sí; dar por cerrado lo firma la persona: es ella quien lo da por bueno.
        await deps.alfred.decidir(deps, { nombre: yo.nombre, sistema: "", oficio: "dueno" }, Number(c.id), c.que ?? "", ahora);
        return redirigir("/alfred#ordenar");
      }
      if (ruta === "/alfred/solo") {
        if (c.que !== "1" && c.que !== "0") throw new Rechazo("Se enciende o se apaga. No se cambió nada.");
        await deps.alfred.orden.ponerOrdenaSolo(c.que === "1", yo.nombre, ahora);
        return redirigir("/alfred#ordenar");
      }
      if (ruta === "/alfred/indicaciones") {
        await deps.alfred.orden.ponerIndicaciones(c.texto ?? "", yo.nombre, ahora);
        return redirigir("/alfred#indicaciones");
      }
      if (ruta === "/alfred/nota") {
        const quedo = await deps.alfred.orden.anotar(c.texto ?? "", yo.nombre, 0, ahora);
        if (quedo === "llena") throw new Rechazo("La libreta está llena. Quita una nota antes de anotar otra.");
        if (quedo === "vacia") throw new Rechazo("Escribe la nota: una frase corta.");
        return redirigir("/alfred#libreta");
      }
      await deps.alfred.orden.quitarNota(Number(c.id));
      return redirigir("/alfred#libreta");
    }
    if (ruta === "/alfred/encender" || ruta === "/alfred/probar") {
      if (yo.rol !== "dueno") throw new Rechazo(SOLO_DUENO);
      if (ruta === "/alfred/encender") {
        if (c.que !== "1" && c.que !== "0") throw new Rechazo("Se enciende o se apaga. No se cambió nada.");
        await deps.alfred.encender(c.que === "1", yo.nombre, ahora);
        return redirigir("/alfred");
      }
      if (!deps.alfred.hayLlave) throw new Rechazo("No hay llave del modelo que probar.");
      await deps.alfred.probar(ahora);
      return redirigir("/alfred?probada=1");
    }
    if (ruta === "/sistemas/nuevo") {
      const r = await deps.registro.crear({ nombre: c.nombre ?? "", id: c.id ?? "", salud_url: c.salud_url ?? "", repo: c.repo ?? "" }, yo.nombre, ahora);
      await leerYa(deps, r.sistema.id);
      const suyo = Number(c.agente) ? await deps.chat.agente(Number(c.agente)) : null;
      if (suyo && !suyo.sistema) await deps.chat.editarAgente(suyo.id, { nombre: suyo.nombre, oficio: suyo.oficio, sistema: r.sistema.id }, yo.nombre, ahora);
      return verSistemas(url, deps, yo, { llave: { sistema: r.sistema, llave: r.llave, nuevo: true } });
    }
    if (ruta === "/sistemas/editar") {
      await deps.registro.editar(c.id ?? "", { nombre: c.nombre ?? "", salud_url: c.salud_url ?? "", repo: c.repo }, yo.nombre, ahora);
      if (c.repo !== undefined) await leerYa(deps, c.id ?? "");
      return redirigir("/sistemas");
    }
    if (ruta === "/sistemas/agente") {
      const agente = await deps.chat.agente(Number(c.agente));
      if (!agente) throw new Rechazo("Ese agente no existe.");
      if (!c.id) throw new Rechazo("Escoge en qué negocio va.");
      await deps.chat.editarAgente(agente.id, { nombre: agente.nombre, oficio: agente.oficio, sistema: c.id }, yo.nombre, ahora);
      return redirigir(`/sistemas#sistema-${encodeURIComponent(c.id)}`);
    }
    if (ruta === "/sistemas/llave") {
      const r = await deps.registro.renovarLlave(c.id ?? "", yo.nombre, ahora, c.vista ?? "");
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
    if (apartado) await deps.borradores.soltar(apartado);
    if (!(error instanceof Rechazo)) throw error;
    if (ruta.startsWith("/ajustes")) return verAjustes(deps, yo, { error: error.message });
    if (ruta === "/agentes/editar" && yo.rol === "dueno") return verEditarAgente(Number(c.id), deps, yo, { error: error.message, nombre: c.nombre, oficio: c.oficio });
    if (ruta.startsWith("/decidir/")) return elemento(new URL(`/elemento?${new URLSearchParams({ tipo: c.tipo ?? "", nombre: c.nombre ?? "" })}`, url), deps, yo, error.message);
    if (ruta.startsWith("/avisos")) return verAvisos(deps, yo, { error: error.message });
    if (ruta === "/memoria/retirar") return verLeccion(Number(c.id), deps, yo, error.message);
    if (ruta === "/memoria/restaurar") return verLeccion(Number(c.id), deps, yo, error.message);
    if (ruta === "/memoria/guardar") return verEditarLeccion(c.id ? Number(c.id) : null, deps, yo, { error: error.message, escrito: c });
    if (ruta.startsWith("/alfred/")) return yo.rol === "dueno" ? verAlfred(deps, { error: error.message }) : verAjustes(deps, yo, { error: error.message });
    if (ruta.startsWith("/despertar/")) return verDespertar(deps, { error: error.message, abierto: Number(c.agente) });
    if (ruta.startsWith("/rondas")) return verRondas(deps, yo, { error: error.message });
    if (ruta === "/participan") return verParticipan(deps, { error: error.message });
    if (ruta.startsWith("/agentes")) return verAgentes(url, deps, { error: error.message });
    if (ruta.startsWith("/sistemas")) return verSistemas(url, deps, yo, { error: error.message });
    if (ruta === "/chat/nuevo" || ruta === "/temas/archivar") return verTemas(url, deps, yo, error.message);
    if (ruta === "/chat/decir" || (ruta === "/chat/ir" && !c.hilo)) return verChat(new URL(`/chat?${new URLSearchParams({ sala: c.sala ?? "", ...(c.responde ? { traer: `mensaje:${c.responde}` } : {}) })}`, url), deps, yo, { error: error.message, borrador: c.texto });
    if (ruta.startsWith("/propuestas/")) return verPropuestas(deps, yo, error.message);
    if (ruta.startsWith("/tareas")) return verEncargos(deps, yo, error.message);
    if (ruta === "/continuar") return verRecorrido(new URL(/^\/recorrido\?/.test(c.volver ?? "") ? c.volver : "/recorrido", url), deps, yo, error.message);
    if (ruta.startsWith("/mejoras/")) return verMejoras(url, deps, yo, { error: error.message, ...(ruta === "/mejoras/nueva" ? { borrador: c } : {}) });
    if (ruta === "/versiones/leer") return verVersiones(url, deps, yo, { error: error.message });
    if (ruta === "/ramas/resumen") return verEstadoDeRamas(new URL(`/ramas/estado?sistema=${encodeURIComponent(c.sistema ?? "")}`, url), deps, yo, { error: error.message });
    if (ruta === "/ramas/leer") return (c.vuelve === "estado" ? verEstadoDeRamas : verRamas)(new URL(`/ramas?sistema=${encodeURIComponent(c.sistema ?? "")}`, url), deps, yo, { error: error.message });
    // Lo escrito no se pierde con un rechazo: queda guardado (si el tema se cerró mientras se escribía, la página lo muestra para copiarlo).
    if (ruta === "/chat/responder") await guardarBorrador(deps, yo.id, c, archivos.length > 0).catch(() => false);
    return verHilo(idHilo, deps, yo, { error: error.message, borrador: ruta === "/chat/responder" || ruta === "/chat/ir" ? c.texto : undefined });
  }
  return html(paginaNoEncontrada(), 404);
}
