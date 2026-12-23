/** Lo que los agentes le proponen a la persona dueña (se contesta con un toque) y quién vino hoy. */
import type { Agente } from "./chat";
import { avatar } from "./avatar";
import { h, haceCuanto, marco } from "./paginas";
import { NOMBRE_DE_CLASE_DE_PROPUESTA, type Propuesta } from "./propuestas";
import type { Sistema } from "./tipos";
import { NOMBRE_DE_RITMO, type Asistencia } from "./turno";

const nombreDe = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;

const RESPUESTA: Record<Propuesta["estado"], [clase: string, texto: string]> = {
  espera: ["g-alta", "Espera tu respuesta"], si: ["e-comprobado", "Dijiste que sí"], no: ["", "Dijiste que no"], despues: ["", "Lo dejaste para después"],
};

function cuerpo(p: Propuesta, sistemas: readonly Sistema[], agentes: readonly Agente[], ahora: Date): string {
  return `<div class="ficha">${avatar(p.autor, agentes.find((a) => a.nombre === p.autor))}<p><strong class="quien">${h(p.autor)}</strong>${p.autor_sistema ? ` <span class="tenue">· ${h(nombreDe(sistemas, p.autor_sistema))}</span>` : ""} <span class="tenue">· ${haceCuanto(p.creado, ahora)}</span></p></div>
<p class="etiquetas"><span class="chip">${h(NOMBRE_DE_CLASE_DE_PROPUESTA[p.clase] ?? p.clase)}</span>${p.pieza ? `<span class="chip"><code>${h(p.pieza)}</code></span>` : ""}</p>
<h3>${h(p.titulo)}</h3>
<p class="pregunta">${h(p.pregunta)}</p>
<p class="dice">${h(p.motivo)}</p>`;
}

const botones = (p: Propuesta, volver: string): string =>
  `<form class="tres" method="post" action="/propuestas/decidir"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="volver" value="${volver}"><button name="que" value="si">Sí</button><button class="suave" name="que" value="no">No</button><button class="suave" name="que" value="despues">Después</button></form>`;

/** En Inicio: una sola propuesta a la vez, la más vieja, con tres botones grandes. */
export function tarjetaDePropuesta(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date }): string {
  const [primera, ...resto] = d.propuestas;
  if (!primera) return "";
  return `<section class="tarjeta esperan propuesta" id="propuesta-${primera.id}">
<h2>${d.propuestas.length === 1 ? "Un agente te propone algo" : `Te proponen ${d.propuestas.length} cosas. Va la primera`}</h2>
${cuerpo(primera, d.sistemas, d.agentes, d.ahora)}
${d.esDueno ? botones(primera, "inicio") : `<p class="tenue">La contesta quien tiene rol de dueño.</p>`}
<p class="tenue">Un «sí» no cambia nada por sí solo: deja escrito el permiso para que el agente lo haga. «Después» vuelve a salir en una semana.${resto.length ? ` <a href="/propuestas">Ver las otras ${resto.length} →</a>` : ` <a href="/propuestas">Ver lo ya decidido →</a>`}</p>
</section>`;
}

/** En Inicio: quién vino hoy por su cuenta y quién falta. */
export function quienVino(asistencia: readonly Asistencia[], ahora: Date): string {
  if (!asistencia.length) return "";
  const orden = [...asistencia].sort((a, b) => b.falta - a.falta || Number(b.hoy) - Number(a.hoy) || a.agente.nombre.localeCompare(b.agente.nombre));
  const faltan = orden.filter((a) => a.falta).length;
  const vinieron = orden.filter((a) => a.hoy).length;
  return `<section class="tarjeta vinieron">
<h2>${vinieron ? `Hoy ${vinieron === 1 ? "vino 1 agente" : `vinieron ${vinieron} agentes`}` : "Hoy no ha venido ningún agente"}${faltan ? ` · <span class="alerta">${faltan === 1 ? "falta 1" : `faltan ${faltan}`}</span>` : ""}</h2>
<ul>${orden
    .map((a) => {
      const estado = a.falta
        ? `<span class="alerta">Falta desde hace ${a.falta} días</span>`
        : a.hoy
          ? `<span class="bien">Vino hoy${a.vecesHoy > 1 ? ` (${a.vecesHoy} veces)` : ""}</span>`
          : `<span class="tenue">${a.ultima ? `Última vez ${haceCuanto(a.ultima, ahora)}` : "Todavía no ha pedido su turno"}</span>`;
      return `<li>${avatar(a.agente.nombre, a.agente)}<p><strong class="quien">${h(a.agente.nombre)}</strong><br>${estado}${a.ritmo ? "" : ` <span class="tenue">· no se le espera</span>`}</p></li>`;
    })
    .join("")}</ul>
<p class="tenue">Un agente «viene» cuando pide su turno. Para que venga solo hay que programarle una tarea y decir aquí cada cuánto se le espera: <a href="/agentes">Agentes</a>.</p>
</section>`;
}

export function paginaPropuestas(d: { propuestas: readonly Propuesta[]; sistemas: readonly Sistema[]; agentes: readonly Agente[]; esDueno: boolean; ahora: Date; error?: string }): string {
  const enEspera = d.propuestas.filter((p) => p.estado === "espera");
  const decididas = d.propuestas.filter((p) => p.estado !== "espera");
  const una = (p: Propuesta): string => {
    const [clase, texto] = RESPUESTA[p.estado];
    return `<section class="tarjeta propuesta" id="propuesta-${p.id}">
<p class="etiquetas"><span class="chip ${clase}">${texto}</span>${p.estado !== "espera" ? `<span class="tenue">${h(p.decidio)} · ${haceCuanto(p.decidido, d.ahora)}</span>` : ""}</p>
${cuerpo(p, d.sistemas, d.agentes, d.ahora)}
${p.estado === "espera" && d.esDueno ? botones(p, "propuestas") : ""}
${p.estado === "despues" ? `<p class="tenue">Vuelve a salir el ${h(p.vuelve.slice(0, 10))}.</p>` : ""}
</section>`;
  };
  return marco(
    "Propuestas",
    "/",
    `<h1>Lo que te proponen los agentes</h1>
<p class="entrada">Cuando un agente revisa algo y ve que a Chatman le falta una cosa, que una herramienta no le sirve a su cliente, o necesita permiso, te lo pide aquí. Contestas con un toque.</p>
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}
<h2>Esperan tu respuesta</h2>
${enEspera.length ? enEspera.map(una).join("\n") : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Ninguna propuesta espera tu respuesta.</p>`}
<h2>Ya decididas</h2>
${decididas.length ? decididas.map(una).join("\n") : `<p class="tenue">Todavía no has decidido ninguna.</p>`}
<p class="tenue">Un «sí» no cambia nada por sí solo: es el permiso que el agente lee antes de hacerlo. Un «no» cierra ese tema por 30 días. «Después» vuelve a salir en una semana. Cada agente puede tener hasta 3 propuestas sin responder.</p>
<p><a href="/">← Volver a Inicio</a></p>`,
  );
}

/** En la tarjeta de un agente: cada cuánto se le espera. */
export function formularioDeRitmo(a: Agente): string {
  return `<form class="ritmo-de-agente" method="post" action="/agentes/ritmo"><input type="hidden" name="id" value="${a.id}"><label>Se le espera <select name="ritmo">${(Object.entries(NOMBRE_DE_RITMO) as Array<[string, string]>)
    .map(([valor, nombre]) => `<option value="${valor}"${a.ritmo === valor ? " selected" : ""}>${h(nombre.toLowerCase())}</option>`)
    .join("")}</select></label><button class="suave">Guardar</button></form>`;
}
