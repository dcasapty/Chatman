/** Lo que los agentes le proponen a la persona dueña (se contesta con un toque) y quién vino hoy. */
import type { Agente } from "./chat";
import { avatar } from "./avatar";
import type { Despertador } from "./despertar";
import { comoVaLaLlamada } from "./paginas_despertar";
import { filaQueSeAbre, h, haceCuanto, marco } from "./paginas";
import { enCamino, sinPuntoFinal, NOMBRE_DE_ALCANCE, NOMBRE_DE_CLASE_DE_PROPUESTA, type Propuesta, type Vuelta, laTiene, minutosQueQuedan } from "./propuestas";
import type { Sistema } from "./tipos";
import { NOMBRE_DE_RITMO, type Asistencia } from "./turno";

const nombreDe = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;

const RESPUESTA: Record<Propuesta["estado"], [clase: string, texto: string]> = {
  espera: ["g-alta", "Espera tu respuesta"], si: ["e-comprobado", "Dijiste que sí"], no: ["", "Dijiste que no"], otro: ["", "Contestaste otra cosa"], despues: ["", "Para después"], retirada: ["", "El agente la retiró"],
};
const VUELTA_ATRAS: Record<Vuelta, [clase: string, texto: string]> = {
  facil: ["verde", "Se puede deshacer fácil"], cuesta: ["ambar", "Se puede deshacer, pero cuesta"], no: ["rojo", "No se puede deshacer"],
};

/**
 * Primero lo que se contesta; después qué pasa con el «sí» y si tiene vuelta. El porqué, al final.
 * `nivel`: el del título de la pregunta. En Inicio va bajo el h2 de su tarjeta (3); en Propuestas cuelga directo del h1
 * de la página (2): un lector de pantalla no debe encontrar un título de nivel 3 sin uno de nivel 2 antes.
 */
function cuerpo(p: Propuesta, sistemas: readonly Sistema[], agentes: readonly Agente[], ahora: Date, nivel: 2 | 3 = 2): string {
  const [color, vuelta] = (p.vuelta && VUELTA_ATRAS[p.vuelta]) || ["gris", "No dijo si se puede deshacer"];
  return `<h${nivel} class="pregunta">${h(p.pregunta)}</h${nivel}>
${p.dicho_en_sesion && p.estado === "espera" ? `<p class="aviso alerta">${h(p.autor)} dice que ya le diste este sí en su sesión. Aquí sigue <strong>sin decidir</strong> y no lo hace hasta que lo toques: si es así, di que sí.</p>` : ""}
<div class="ficha">${avatar(p.autor, agentes.find((a) => a.nombre === p.autor))}<p><strong class="quien">${h(p.autor)}</strong>${p.autor_sistema ? ` <span class="tenue">· ${h(nombreDe(sistemas, p.autor_sistema))}</span>` : ""} <span class="tenue">· ${haceCuanto(p.creado, ahora)}</span><br><span class="tenue">${h(NOMBRE_DE_CLASE_DE_PROPUESTA[p.clase] ?? p.clase)}: ${h(p.titulo)}</span></p></div>
<dl class="consecuencias"><dt>Si dices que sí</dt><dd>${p.efecto ? h(p.efecto) : "El agente no explicó qué pasa. Puedes dejarlo para después y preguntarle."}</dd>
${p.alcance ? `<dt>Qué apruebas</dt><dd><strong>${h(NOMBRE_DE_ALCANCE[p.alcance])}</strong>${p.negocio ? ` <span class="tenue">· ${h(nombreDe(sistemas, p.negocio))}</span>` : ""}</dd>` : ""}
<dt>Si te arrepientes</dt><dd><span class="punto ${color}" aria-hidden="true"></span> ${vuelta}</dd>
${p.cambio || p.commit_ref ? `<dt>Con qué se hizo</dt><dd>${p.cambio ? (/^https:\/\/(github\.com|dash\.cloudflare\.com)\//.test(p.cambio) ? `<a href="${h(p.cambio)}">${h(p.cambio.replace(/^https:\/\/github\.com\//, ""))}</a>` : h(p.cambio)) : ""}${p.commit_ref ? ` <code>${h(p.commit_ref.slice(0, 12))}</code>` : ""}</dd>` : ""}
<dt>Por qué lo pide</dt><dd>${h(p.motivo)}${p.pieza ? ` <span class="tenue">(<code>${h(p.pieza)}</code>)</span>` : ""}</dd></dl>`;
}

/**
 * Sí, No u Otro, y nada más (lo pidió la persona dueña el 2026-12-31). «Otro» abre la caja sin JavaScript: una casilla
 * escondida que la hoja mira. Los botones llevan cómo estaba la propuesta cuando se tocaron (`vista`): si alguien contestó
 * antes, no se le pisa. La caja es de varios renglones a propósito: en una de un renglón, el «Ir» del teclado del celular
 * toca el primer botón y mandaba un «Sí» a quien todavía estaba escribiendo.
 */
function botones(p: Propuesta, volver: string): string {
  const abre = `otro-${p.id}`;
  return `<form class="tres" method="post" action="/propuestas/decidir"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="vista" value="${p.estado}"><input type="hidden" name="volver" value="${volver}">${p.estado === "si" ? "" : '<button name="que" value="si" formnovalidate>Sí</button>'}${p.estado === "no" ? "" : '<button class="suave" name="que" value="no" formnovalidate>No</button>'}${p.estado === "otro" ? "" : `<input class="abre-otro" type="checkbox" id="${abre}"><label class="boton suave" for="${abre}">Otro</label><div class="otro"><textarea name="nota" rows="3" maxlength="500" required aria-label="Tu respuesta" placeholder="Escribe tu respuesta"></textarea><button name="que" value="otro">Enviar</button></div>`}</form>`;
}

/** Lo que se acaba de contestar, para que un toque por error se note y se arregle. */
export function recienContestada(p: Propuesta | undefined, alMomento = false): string {
  if (!p) return "";
  return `<p class="aviso bien contestada" role="status"><span><strong>${RESPUESTA[p.estado][1]}</strong> a «${h(p.titulo)}»${p.nota_dueno ? `: «${h(p.nota_dueno)}»` : ""}.${enCamino(p) ? (alMomento ? " Ya estoy despertando al agente." : ` ${h(p.autor)} lo hará en su próxima visita.`) : p.estado === "otro" ? ` ${h(p.autor)} la lee ${alMomento ? "ahora" : "en su próxima visita"}.` : ""}</span> <a href="/propuestas?ver=${enCamino(p) ? "camino" : "decididas"}#propuesta-${p.id}">Cambiar mi respuesta</a></p>`;
}

/** En Inicio: una sola propuesta a la vez, la más vieja, con tres botones grandes. */
export function tarjetaDePropuesta(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date }): string {
  const [primera, ...resto] = d.propuestas;
  if (!primera) return "";
  return `<section class="tarjeta esperan propuesta" id="propuesta-${primera.id}">
<h2>${d.propuestas.length === 1 ? "1 cosa por aprobar" : `${d.propuestas.length} cosas por aprobar`}</h2>
${cuerpo(primera, d.sistemas, d.agentes, d.ahora, 3)}
${d.esDueno ? botones(primera, "inicio") : `<p class="tenue">La contesta quien tiene rol de dueño.</p>`}
<p class="tenue">Tu sí vale como si se lo dijeras en su propio chat. Aquí te cuenta cómo quedó.${resto.length ? ` <a href="/propuestas">Ver ${resto.length === 1 ? "la otra" : `las otras ${resto.length}`} →</a>` : ""}</p>
</section>`;
}

/** Cuántas hay en cada paso del camino. `mal`: de las que van en camino, las que el agente intentó y no salieron. */
export interface CuentasDePropuestas { esperan: number; camino: number; terminadas: number; mal: number }
export function cuentasDePropuestas(propuestas: readonly Propuesta[]): CuentasDePropuestas {
  const camino = propuestas.filter(enCamino);
  return { esperan: propuestas.filter((p) => p.estado === "espera").length, camino: camino.length, terminadas: propuestas.filter((p) => p.estado !== "espera" && !enCamino(p)).length, mal: camino.filter((p) => p.salio === "mal").length };
}

const FLECHA_DE_CAMINO = '<svg class="camino-flecha" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 8h11M9 4l4 4-4 4"/></svg>';

/**
 * El camino de lo que se aprueba, dibujado: tres pasos con su número grande y una flecha entre ellos. Cada paso lleva a
 * su lista. `puesto`: en cuál se está («ninguno» fuera de esa pantalla). `chico`: la versión del mapa.
 */
export function caminoDeAprobaciones(c: CuentasDePropuestas, puesto: "" | "camino" | "decididas" | "ninguno" = "ninguno", chico = false): string {
  const paso = (clase: string, cuantas: number, texto: string, ruta: string, aqui: boolean, extra = ""): string =>
    `<a class="camino-paso ${clase}${cuantas ? "" : " cero"}" href="${ruta}"${aqui ? ' aria-current="true"' : ""}><b>${cuantas}</b><span>${texto}</span>${extra}</a>`;
  return `<div class="camino${chico ? " chico" : ""}" role="navigation" aria-label="El camino de lo que apruebas">${paso("esperan", c.esperan, "Esperan tu sí", "/propuestas", puesto === "")}${FLECHA_DE_CAMINO}${paso("en-camino", c.camino, "En camino", "/propuestas?ver=camino", puesto === "camino", c.mal ? `<small class="camino-ojo"><i class="punto ambar" aria-hidden="true"></i>${c.mal === 1 ? "1 no ha salido" : `${c.mal} no han salido`}</small>` : "")}${FLECHA_DE_CAMINO}${paso("terminadas", c.terminadas, "Terminadas", "/propuestas?ver=decididas", puesto === "decididas")}</div>`;
}

export function paginaPropuestas(d: { despertadores?: readonly Despertador[]; propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date; error?: string; contestada?: Propuesta; ver?: "camino" | "decididas" }): string {
  const suDespertador = (p?: Propuesta): Despertador | undefined => { const a = p && d.agentes.find((x) => x.nombre === p.autor); return a && d.despertadores?.find((x) => x.agente_id === a.id); };
  const llamada = (p: Propuesta): string => { const x = suDespertador(p); return enCamino(p) && x && x.ultimo >= p.decidido ? comoVaLaLlamada(x, d.ahora) : ""; };
  const enEspera = d.propuestas.filter((p) => p.estado === "espera").reverse();
  const camino = d.propuestas.filter(enCamino);
  const decididas = d.propuestas.filter((p) => p.estado !== "espera" && !enCamino(p)).sort((a, b) => b.decidido.localeCompare(a.decidido));
  const abierta = (p: Propuesta): string => `<section class="tarjeta propuesta" id="propuesta-${p.id}">
${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(p, "propuestas") : ""}
</section>`;
  const cerrada = (p: Propuesta): string => {
    const [clase, texto] = p.salio === "bien" ? ["e-comprobado", "Hecho"] : p.salio === "mal" ? ["g-alta", "No ha salido"] : enCamino(p) ? ["", "Falta hacerlo"] : RESPUESTA[p.estado];
    return filaQueSeAbre({
      id: `propuesta-${p.id}`,
      nombre: h(p.titulo),
      apoyo: p.estado === "retirada" ? `${h(p.autor)} · la retiró ${haceCuanto(p.decidido, d.ahora)}` : `${h(p.autor)} · contestó ${h(p.decidio)} ${haceCuanto(p.decidido, d.ahora)}${p.antes ? " · cambió de opinión" : ""}`,
      estado: `<span class="chip ${clase}">${texto}</span>`,
      dentro: `<div class="propuesta">${laTiene(p, d.ahora) ? `<p class="dato">La está haciendo <strong>${h(p.tomada_por!)}</strong> · le quedan ${minutosQueQuedan(p, d.ahora)} minutos para contar cómo quedó.</p>` : ""}${llamada(p) ? `<p class="dato">${llamada(p)}</p>` : ""}${p.resultado ? `<p class="aviso ${p.salio === "bien" ? "bien" : "alerta"}"><strong>${p.salio === "bien" ? "Cómo quedó" : "Qué lo impide"}:</strong> ${h(p.resultado)} <span class="tenue">${p.hecho ? haceCuanto(p.hecho, d.ahora) : ""}</span></p>` : ""}${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${p.nota_dueno ? `<p class="dato">${p.estado === "otro" ? "Tu respuesta" : p.estado === "si" ? "Tu nota junto al sí" : "Lo que propones en su lugar"}: <strong>${h(p.nota_dueno)}</strong></p>` : ""}${p.estado === "retirada" ? `<p class="dato">${h(p.autor)} la retiró${p.retiro ? `: ${h(sinPuntoFinal(p.retiro))}` : ""}.</p>` : ""}
${p.estado === "despues" ? `<p class="tenue">Vuelve a salir el ${h(p.vuelve.slice(0, 10))}.</p>` : ""}
${d.esDueno && p.salio !== "bien" && p.estado !== "retirada" ? `<p class="cambiar"><strong>Cambiar mi respuesta</strong>${p.estado === "si" ? ` <span class="tenue">Puede que el agente ya lo haya hecho: se le avisa que se detenga y cuente hasta dónde llegó.</span>` : ""}</p>${botones(p, "propuestas")}` : ""}</div>`,
    });
  };
  return marco(
    "Propuestas",
    "/",
    `<h1>Por aprobar</h1>
${recienContestada(d.contestada, !!suDespertador(d.contestada))}
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}
${caminoDeAprobaciones({ esperan: enEspera.length, camino: camino.length, terminadas: decididas.length, mal: camino.filter((p) => p.salio === "mal").length }, d.ver ?? "")}
${d.ver === "camino"
      ? camino.length ? `<p class="entrada">Ya dijiste que sí. Cada agente cuenta aquí cómo quedó.${d.esDueno ? ` Para que empiece en ese instante y no en su próxima hora, <a href="/despertar">conéctalo aquí</a>.` : ""}</p>${camino.map(cerrada).join("\n")}` : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Todo lo que aprobaste ya está hecho.</p>`
      : d.ver === "decididas"
      ? decididas.length ? decididas.map(cerrada).join("\n") : `<p class="tenue">Todavía no hay ninguna terminada.</p>`
      : enEspera.length ? enEspera.map(abierta).join("\n") : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Ninguna propuesta espera tu respuesta.</p>`}
<p class="tenue">Un «no» cierra ese tema por 30 días. Con «Otro» le contestas con tus palabras. Cada agente puede tener hasta 3 sin responder.</p>`,
  );
}

/** En la tarjeta de un agente: cada cuánto se le espera. */
export function formularioDeRitmo(a: Agente): string {
  return `<form class="ritmo-de-agente" method="post" action="/agentes/ritmo"><input type="hidden" name="id" value="${a.id}"><label>Se le espera <select name="ritmo">${(Object.entries(NOMBRE_DE_RITMO) as Array<[string, string]>)
    .map(([valor, nombre]) => `<option value="${valor}"${a.ritmo === valor ? " selected" : ""}>${h(nombre.toLowerCase())}</option>`)
    .join("")}</select></label><button class="suave">Guardar</button></form>`;
}
