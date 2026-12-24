/** Lo que los agentes le proponen a la persona dueña (se contesta con un toque) y quién vino hoy. */
import type { Agente } from "./chat";
import { avatar } from "./avatar";
import { filaQueSeAbre, h, haceCuanto, marco } from "./paginas";
import { NOMBRE_DE_CLASE_DE_PROPUESTA, RESPUESTAS, type Propuesta, type Respuesta, type Vuelta } from "./propuestas";
import type { Sistema } from "./tipos";
import { NOMBRE_DE_RITMO, type Asistencia } from "./turno";

const nombreDe = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;

const RESPUESTA: Record<Propuesta["estado"], [clase: string, texto: string]> = {
  espera: ["g-alta", "Espera tu respuesta"], si: ["e-comprobado", "Dijiste que sí"], no: ["", "Dijiste que no"], despues: ["", "Para después"],
};
const VUELTA_ATRAS: Record<Vuelta, [clase: string, texto: string]> = {
  facil: ["verde", "Se puede deshacer fácil"], cuesta: ["ambar", "Se puede deshacer, pero cuesta"], no: ["rojo", "No se puede deshacer"],
};

/** Primero lo que se contesta; después qué pasa con el «sí» y si tiene vuelta. El porqué, al final. */
function cuerpo(p: Propuesta, sistemas: readonly Sistema[], agentes: readonly Agente[], ahora: Date): string {
  const [color, vuelta] = (p.vuelta && VUELTA_ATRAS[p.vuelta]) || ["gris", "No dijo si se puede deshacer"];
  return `<h3 class="pregunta">${h(p.pregunta)}</h3>
<div class="ficha">${avatar(p.autor, agentes.find((a) => a.nombre === p.autor))}<p><strong class="quien">${h(p.autor)}</strong>${p.autor_sistema ? ` <span class="tenue">· ${h(nombreDe(sistemas, p.autor_sistema))}</span>` : ""} <span class="tenue">· ${haceCuanto(p.creado, ahora)}</span><br><span class="tenue">${h(NOMBRE_DE_CLASE_DE_PROPUESTA[p.clase] ?? p.clase)}: ${h(p.titulo)}</span></p></div>
<dl class="consecuencias"><dt>Si dices que sí</dt><dd>${p.efecto ? h(p.efecto) : "El agente no explicó qué pasa. Puedes dejarlo para después y preguntarle."}</dd>
<dt>Si te arrepientes</dt><dd><span class="punto ${color}" aria-hidden="true"></span> ${vuelta}</dd>
<dt>Por qué lo pide</dt><dd>${h(p.motivo)}${p.pieza ? ` <span class="tenue">(<code>${h(p.pieza)}</code>)</span>` : ""}</dd></dl>`;
}

const TEXTO_DE_BOTON: Record<Respuesta, string> = { si: "Sí", no: "No", despues: "Después" };
/** Los botones llevan cómo estaba la propuesta cuando se tocaron (`vista`): si alguien contestó antes, no se le pisa. */
const botones = (p: Propuesta, volver: string): string =>
  `<form class="tres" method="post" action="/propuestas/decidir"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="vista" value="${p.estado}"><input type="hidden" name="volver" value="${volver}">${RESPUESTAS.filter((r) => r !== p.estado)
    .map((r) => `<button${r === "si" ? "" : ' class="suave"'} name="que" value="${r}">${TEXTO_DE_BOTON[r]}</button>`)
    .join("")}</form>`;

/** Lo que se acaba de contestar, para que un toque por error se note y se arregle. */
export function recienContestada(p: Propuesta | undefined): string {
  if (!p) return "";
  return `<p class="aviso bien contestada" role="status"><span><strong>${RESPUESTA[p.estado][1]}</strong> a «${h(p.titulo)}».</span> <a href="/propuestas?ver=decididas#propuesta-${p.id}">Cambiar mi respuesta</a></p>`;
}

/** En Inicio: una sola propuesta a la vez, la más vieja, con tres botones grandes. */
export function tarjetaDePropuesta(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date }): string {
  const [primera, ...resto] = d.propuestas;
  if (!primera) return "";
  return `<section class="tarjeta esperan propuesta" id="propuesta-${primera.id}">
<h2>${d.propuestas.length === 1 ? "1 cosa por aprobar" : `${d.propuestas.length} cosas por aprobar`}</h2>
${cuerpo(primera, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(primera, "inicio") : `<p class="tenue">La contesta quien tiene rol de dueño.</p>`}
<p class="tenue">Tu sí es un permiso: nada cambia hasta que el agente lo haga.${resto.length ? ` <a href="/propuestas">Ver ${resto.length === 1 ? "la otra" : `las otras ${resto.length}`} →</a>` : ""}</p>
</section>`;
}

/** En Inicio: quién falta, a la vista; los que vinieron o no tienen horario, plegados. */
export function quienVino(asistencia: readonly Asistencia[], ahora: Date): string {
  if (!asistencia.length) return "";
  const faltan = asistencia.filter((a) => a.falta).sort((a, b) => b.falta - a.falta || a.agente.nombre.localeCompare(b.agente.nombre));
  const resto = asistencia.filter((a) => !a.falta).sort((a, b) => Number(b.hoy) - Number(a.hoy) || a.agente.nombre.localeCompare(b.agente.nombre));
  const vinieron = asistencia.filter((a) => a.hoy).length;
  const uno = (a: Asistencia): string => {
    const estado = a.falta
      ? `<span class="alerta">Falta desde hace ${a.falta} días</span>`
      : a.hoy
        ? `<span class="bien">Vino hoy${a.vecesHoy > 1 ? ` (${a.vecesHoy} veces)` : ""}</span>`
        : `<span class="tenue">${a.ultima ? `Última vez ${haceCuanto(a.ultima, ahora)}` : "Todavía no ha venido"}</span>`;
    return `<li>${avatar(a.agente.nombre, a.agente)}<p><strong class="quien">${h(a.agente.nombre)}</strong><br>${estado}${a.ritmo ? "" : ` <span class="tenue">· sin horario fijo</span>`}</p></li>`;
  };
  return `<section class="tarjeta vinieron">
<h2>Tu equipo</h2>
${faltan.length ? `<ul>${faltan.map(uno).join("")}</ul>` : ""}
${filaQueSeAbre({
    nombre: vinieron ? `Hoy ${vinieron === 1 ? "vino 1 agente" : `vinieron ${vinieron} agentes`}` : "Hoy no ha venido ningún agente",
    apoyo: faltan.length ? (faltan.length === 1 ? "Falta 1 que debía venir" : `Faltan ${faltan.length} que debían venir`) : "Nadie está faltando a su horario",
    dentro: `${resto.length ? `<ul>${resto.map(uno).join("")}</ul>` : ""}<p class="tenue">Cada cuánto debe venir cada uno se pone en <a href="/agentes">Agentes</a>.</p>`,
  })}
</section>`;
}

export function paginaPropuestas(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date; error?: string; contestada?: Propuesta; decididas?: boolean }): string {
  const enEspera = d.propuestas.filter((p) => p.estado === "espera").reverse();
  const decididas = d.propuestas.filter((p) => p.estado !== "espera").sort((a, b) => b.decidido.localeCompare(a.decidido));
  const filtro = (texto: string, n: number, ruta: string, puesto: boolean): string => `<a class="boton ${puesto ? "" : "suave"}" href="${ruta}"${puesto ? ' aria-current="true"' : ""}>${texto} <span class="cuenta">${n}</span></a>`;
  const abierta = (p: Propuesta): string => `<section class="tarjeta propuesta" id="propuesta-${p.id}">
${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(p, "propuestas") : ""}
</section>`;
  const cerrada = (p: Propuesta): string => {
    const [clase, texto] = RESPUESTA[p.estado];
    return filaQueSeAbre({
      id: `propuesta-${p.id}`,
      nombre: h(p.titulo),
      apoyo: `${h(p.autor)} · contestó ${h(p.decidio)} ${haceCuanto(p.decidido, d.ahora)}${p.antes ? " · cambió de opinión" : ""}`,
      estado: `<span class="chip ${clase}">${texto}</span>`,
      dentro: `<div class="propuesta">${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${p.estado === "despues" ? `<p class="tenue">Vuelve a salir el ${h(p.vuelve.slice(0, 10))}.</p>` : ""}
${d.esDueno ? `<p class="cambiar"><strong>Cambiar mi respuesta</strong>${p.estado === "si" ? ` <span class="tenue">Puede que el agente ya lo haya hecho: se le avisa que se detenga y cuente hasta dónde llegó.</span>` : ""}</p>${botones(p, "propuestas")}` : ""}</div>`,
    });
  };
  return marco(
    "Propuestas",
    "/",
    `<h1>Por aprobar</h1>
${recienContestada(d.contestada)}
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}
<div class="salas" role="navigation" aria-label="Cuáles ver">${filtro("Esperan", enEspera.length, "/propuestas", !d.decididas)}${filtro("Contestadas", decididas.length, "/propuestas?ver=decididas", !!d.decididas)}</div>
${d.decididas
      ? decididas.length ? decididas.map(cerrada).join("\n") : `<p class="tenue">Todavía no has contestado ninguna.</p>`
      : enEspera.length ? enEspera.map(abierta).join("\n") : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Ninguna propuesta espera tu respuesta.</p>`}
<p class="tenue">Un «no» cierra ese tema por 30 días. «Después» vuelve a salir en una semana. Cada agente puede tener hasta 3 sin responder.</p>`,
  );
}

/** En la tarjeta de un agente: cada cuánto se le espera. */
export function formularioDeRitmo(a: Agente): string {
  return `<form class="ritmo-de-agente" method="post" action="/agentes/ritmo"><input type="hidden" name="id" value="${a.id}"><label>Se le espera <select name="ritmo">${(Object.entries(NOMBRE_DE_RITMO) as Array<[string, string]>)
    .map(([valor, nombre]) => `<option value="${valor}"${a.ritmo === valor ? " selected" : ""}>${h(nombre.toLowerCase())}</option>`)
    .join("")}</select></label><button class="suave">Guardar</button></form>`;
}
