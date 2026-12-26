/** Lo que los agentes le proponen a la persona dueña (se contesta con un toque) y quién vino hoy. */
import type { Agente } from "./chat";
import { avatar } from "./avatar";
import type { Despertador } from "./despertar";
import { comoVaLaLlamada } from "./paginas_despertar";
import { filaQueSeAbre, h, haceCuanto, marco } from "./paginas";
import { enCamino, NOMBRE_DE_ALCANCE, NOMBRE_DE_CLASE_DE_PROPUESTA, RESPUESTAS, type Propuesta, type Respuesta, type Vuelta } from "./propuestas";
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
${p.alcance ? `<dt>Qué apruebas</dt><dd><strong>${h(NOMBRE_DE_ALCANCE[p.alcance])}</strong>${p.negocio ? ` <span class="tenue">· ${h(nombreDe(sistemas, p.negocio))}</span>` : ""}</dd>` : ""}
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
export function recienContestada(p: Propuesta | undefined, alMomento = false): string {
  if (!p) return "";
  return `<p class="aviso bien contestada" role="status"><span><strong>${RESPUESTA[p.estado][1]}</strong> a «${h(p.titulo)}».${enCamino(p) ? (alMomento ? " Ya estoy despertando al agente." : ` ${h(p.autor)} lo hará en su próxima visita.`) : ""}</span> <a href="/propuestas?ver=${enCamino(p) ? "camino" : "decididas"}#propuesta-${p.id}">Cambiar mi respuesta</a></p>`;
}

/** En Inicio: una sola propuesta a la vez, la más vieja, con tres botones grandes. */
export function tarjetaDePropuesta(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date }): string {
  const [primera, ...resto] = d.propuestas;
  if (!primera) return "";
  return `<section class="tarjeta esperan propuesta" id="propuesta-${primera.id}">
<h2>${d.propuestas.length === 1 ? "1 cosa por aprobar" : `${d.propuestas.length} cosas por aprobar`}</h2>
${cuerpo(primera, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(primera, "inicio") : `<p class="tenue">La contesta quien tiene rol de dueño.</p>`}
<p class="tenue">Tu sí vale como si se lo dijeras en su propio chat. Aquí te cuenta cómo quedó.${resto.length ? ` <a href="/propuestas">Ver ${resto.length === 1 ? "la otra" : `las otras ${resto.length}`} →</a>` : ""}</p>
</section>`;
}

export function paginaPropuestas(d: { despertadores?: readonly Despertador[]; propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date; error?: string; contestada?: Propuesta; ver?: "camino" | "decididas" }): string {
  const suDespertador = (p?: Propuesta): Despertador | undefined => { const a = p && d.agentes.find((x) => x.nombre === p.autor); return a && d.despertadores?.find((x) => x.agente_id === a.id); };
  const llamada = (p: Propuesta): string => { const x = suDespertador(p); return enCamino(p) && x && x.ultimo >= p.decidido ? comoVaLaLlamada(x, d.ahora) : ""; };
  const enEspera = d.propuestas.filter((p) => p.estado === "espera").reverse();
  const camino = d.propuestas.filter(enCamino);
  const decididas = d.propuestas.filter((p) => p.estado !== "espera" && !enCamino(p)).sort((a, b) => b.decidido.localeCompare(a.decidido));
  const filtro = (texto: string, n: number, ruta: string, puesto: boolean): string => `<a class="boton ${puesto ? "" : "suave"}" href="${ruta}"${puesto ? ' aria-current="true"' : ""}>${texto} <span class="cuenta">${n}</span></a>`;
  const abierta = (p: Propuesta): string => `<section class="tarjeta propuesta" id="propuesta-${p.id}">
${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(p, "propuestas") : ""}
</section>`;
  const cerrada = (p: Propuesta): string => {
    const [clase, texto] = p.salio === "bien" ? ["e-comprobado", "Hecho"] : p.salio === "mal" ? ["g-alta", "No ha salido"] : enCamino(p) ? ["", "Falta hacerlo"] : RESPUESTA[p.estado];
    return filaQueSeAbre({
      id: `propuesta-${p.id}`,
      nombre: h(p.titulo),
      apoyo: `${h(p.autor)} · contestó ${h(p.decidio)} ${haceCuanto(p.decidido, d.ahora)}${p.antes ? " · cambió de opinión" : ""}`,
      estado: `<span class="chip ${clase}">${texto}</span>`,
      dentro: `<div class="propuesta">${llamada(p) ? `<p class="dato">${llamada(p)}</p>` : ""}${p.resultado ? `<p class="aviso ${p.salio === "bien" ? "bien" : "alerta"}"><strong>${p.salio === "bien" ? "Cómo quedó" : "Qué lo impide"}:</strong> ${h(p.resultado)} <span class="tenue">${p.hecho ? haceCuanto(p.hecho, d.ahora) : ""}</span></p>` : ""}${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${p.estado === "despues" ? `<p class="tenue">Vuelve a salir el ${h(p.vuelve.slice(0, 10))}.</p>` : ""}
${d.esDueno && p.salio !== "bien" ? `<p class="cambiar"><strong>Cambiar mi respuesta</strong>${p.estado === "si" ? ` <span class="tenue">Puede que el agente ya lo haya hecho: se le avisa que se detenga y cuente hasta dónde llegó.</span>` : ""}</p>${botones(p, "propuestas")}` : ""}</div>`,
    });
  };
  return marco(
    "Propuestas",
    "/",
    `<h1>Por aprobar</h1>
${recienContestada(d.contestada, !!suDespertador(d.contestada))}
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}
<div class="salas" role="navigation" aria-label="Cuáles ver">${filtro("Esperan", enEspera.length, "/propuestas", !d.ver)}${filtro("En camino", camino.length, "/propuestas?ver=camino", d.ver === "camino")}${filtro("Terminadas", decididas.length, "/propuestas?ver=decididas", d.ver === "decididas")}</div>
${d.ver === "camino"
      ? camino.length ? `<p class="entrada">Ya dijiste que sí. Cada agente cuenta aquí cómo quedó.${d.esDueno ? ` Para que empiece en ese instante y no en su próxima hora, <a href="/despertar">conéctalo aquí</a>.` : ""}</p>${camino.map(cerrada).join("\n")}` : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Todo lo que aprobaste ya está hecho.</p>`
      : d.ver === "decididas"
      ? decididas.length ? decididas.map(cerrada).join("\n") : `<p class="tenue">Todavía no hay ninguna terminada.</p>`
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
