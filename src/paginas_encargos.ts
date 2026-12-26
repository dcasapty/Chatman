/** «Tus tareas»: lo que la persona dueña tiene que hacer con sus manos. Una fila por tarea, con sus pasos y un botón. */
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import { DIAS_DE_UN_ENCARGO_HECHO, type Encargo } from "./encargos";
import { h, haceCuanto, marco } from "./paginas";
import type { Sistema } from "./tipos";

export interface DatosDeEncargos {
  encargos: readonly Encargo[];
  agentes: readonly Agente[];
  sistemas: readonly Sistema[];
  esDueno: boolean;
  ahora: Date;
  error?: string;
}

const pasosDe = (texto: string): string => {
  const lineas = texto.split(/\n+/).map((l) => l.replace(/^\s*(?:\d+[.)]|[-•])\s*/, "").trim()).filter(Boolean);
  return lineas.length > 1 ? `<ol class="pasos">${lineas.map((l) => `<li>${h(l)}</li>`).join("")}</ol>` : `<p class="dice">${h(texto)}</p>`;
};

const boton = (id: number, que: string, texto: string, clase = "", volver = "tareas"): string =>
  `<form method="post" action="/tareas/marcar"><input type="hidden" name="id" value="${id}"><input type="hidden" name="que" value="${que}"><input type="hidden" name="volver" value="${volver}"><button${clase ? ` class="${clase}"` : ""}>${texto}</button></form>`;

/** Una tarea por hacer, entera: para qué cuenta, los pasos, dónde y los botones. */
export function tarjetaDeEncargo(e: Encargo, d: Pick<DatosDeEncargos, "agentes" | "sistemas" | "esDueno" | "ahora">, volver = "tareas"): string {
  const negocio = d.sistemas.find((s) => s.id === e.negocio)?.nombre;
  const deOtro = e.cuenta && e.cuenta !== e.autor;
  return `<article class="encargo" id="tarea-${e.id}"><h3>${h(e.titulo)}</h3>
<div class="ficha">${avatar(e.cuenta || e.autor, d.agentes.find((a) => a.nombre === (e.cuenta || e.autor)))}<p><strong class="quien">En la cuenta de ${h(e.cuenta || e.autor)}</strong>${negocio ? ` <span class="tenue">· ${h(negocio)}</span>` : ""}<br><span class="tenue">${deOtro ? `Lo pide ${h(e.autor)} · ` : ""}${haceCuanto(e.creado, d.ahora)}</span></p></div>
${pasosDe(e.pasos)}
${e.nota ? `<p class="cosa-freno"><span class="punto ambar" aria-hidden="true"></span> ${h(e.autor)} lo revisó y dice: ${h(e.nota)}</p>` : ""}
<div class="botones">${e.enlace ? `<a class="boton suave" href="${h(e.enlace)}" target="_blank" rel="noopener noreferrer">Abrir dónde se hace</a>` : ""}${d.esDueno ? `${boton(e.id, "hecha", "Ya lo hice", "", volver)}${boton(e.id, "no", "No lo voy a hacer", "suave", volver)}` : ""}</div></article>`;
}

export function paginaEncargos(d: DatosDeEncargos): string {
  const faltan = d.encargos.filter((e) => e.estado === "falta").sort((a, b) => a.id - b.id);
  const reciente = new Date(d.ahora.getTime() - DIAS_DE_UN_ENCARGO_HECHO * 86400000).toISOString();
  const hechas = d.encargos.filter((e) => e.estado !== "falta" && e.hecha >= reciente);
  return marco(
    "Tus tareas",
    "/",
    `<p class="volver"><a href="/">← Inicio</a></p>
<h1>Tus tareas</h1>
<p class="entrada">Lo que solo puedes hacer tú, con tus manos. Lo que apruebas con sí o no está en <a href="/propuestas">Por aprobar</a>.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${faltan.length ? faltan.map((e) => tarjetaDeEncargo(e, d)).join("\n") : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>No tienes ninguna tarea pendiente.</p>`}
${hechas.length ? `<h2 class="seccion">Ya resueltas</h2><ul class="cosas">${hechas.map((e) => `<li><div class="cosa"><span class="cosa-nombre"><small>${e.estado === "no" ? "Dijiste que no la harías" : e.comprobada ? `Hecha · ${h(e.autor)} comprobó que quedó` : `Hecha · falta que ${h(e.autor)} lo compruebe`} · ${haceCuanto(e.hecha, d.ahora)}</small><strong>${h(e.titulo)}</strong></span>${d.esDueno ? boton(e.id, "falta", "Reabrir", "suave chico") : ""}</div></li>`).join("")}</ul>` : ""}`,
  );
}
