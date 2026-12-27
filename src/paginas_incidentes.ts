/** Las pantallas de los incidentes que cada sistema ya tiene escritos. */
import { enProduccion, tituloCorto, type IncidenteCruzado } from "./incidentes";
import { loNuevo } from "./leido";
import { finDeLoNuevo, h, haceCuanto, loQueHayDeNuevo, marco, NUEVO } from "./paginas";
import { enLinea, relato, sinMarcas } from "./relato";
import type { Sistema } from "./tipos";

export interface DatosDeIncidentes {
  /** Hasta qué fecha vio la lista quien mira. */
  visto?: string;
  sistemas: readonly Sistema[];
  lista: readonly IncidenteCruzado[];
  hayMas: boolean;
  cuentas: ReadonlyArray<{ sistema: string; total: number; solo_suyos: number; recibido: string }>;
  q: string;
  sistema: string;
  solo: boolean;
  produccion: boolean;
  /** Toda la lista, y no solo los primeros. */
  todos: boolean;
  ahora: Date;
}

/** Cuántos salen de entrada: unas dos pantallas de teléfono. */
const DE_ENTRADA = 20;

const enlace = (d: { q: string; sistema: string; solo: boolean; produccion: boolean; todos?: boolean }): string => {
  const p = new URLSearchParams();
  if (d.q) p.set("q", d.q);
  if (d.sistema) p.set("sistema", d.sistema);
  if (d.solo) p.set("solo", "1");
  if (d.produccion) p.set("produccion", "1");
  if (d.todos) p.set("todos", "1");
  const texto = p.toString();
  return `/incidentes${texto ? `?${h(texto)}` : ""}`;
};

function quienesLoTienen(i: IncidenteCruzado, nombreDe: (id: string) => string, faltan: string[]): string {
  if (!i.tambien.length && faltan.length) return `Solo lo tiene escrito ${h(nombreDe(i.sistema))}`;
  return `${h(nombreDe(i.sistema))}${i.tambien.length ? ` · También lo tiene: ${h(i.tambien.map(nombreDe).join(", "))}` : ""}`;
}

export function paginaIncidentes(d: DatosDeIncidentes): string {
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const conDatos = d.cuentas.map((c) => c.sistema);
  const negocios = d.sistemas
    .map((s) => {
      const c = d.cuentas.find((x) => x.sistema === s.id);
      return c
        ? `<li><a class="fila" href="${enlace({ q: "", sistema: s.id, solo: false, produccion: false })}"><span class="fila-texto"><strong>${h(s.nombre)}</strong><small>${c.solo_suyos} solo ${c.solo_suyos === 1 ? "suyo" : "suyos"} · los mandó ${h(haceCuanto(c.recibido, d.ahora))}</small></span><span class="fila-estado">${c.total}</span></a></li>`
        : `<li class="fila sin-mandar"><span class="fila-texto"><strong>${h(s.nombre)}</strong><small>Todavía no ha mandado su documento de contexto.</small></span></li>`;
    })
    .join("");
  const nuevo = loNuevo(d.lista, (i) => i.llego, d.visto, d.ahora);
  const entera = !d.q && !d.sistema && !d.solo && !d.produccion;
  const ultimo = d.lista.filter(nuevo.es).at(-1);
  // Lo nuevo va primero y sale siempre completo: si quedara plegado, se daría por visto sin haberse visto.
  const salen = d.todos ? d.lista : d.lista.slice(0, Math.max(DE_ENTRADA, nuevo.cuantos));
  const quedan = d.lista.length - salen.length;
  const lista = salen
    .map((i) => {
      const faltan = conDatos.filter((s) => s !== i.sistema && !i.tambien.includes(s));
      return `<li><a class="fila" href="/incidentes/ver?id=${i.id}"${entera && i === ultimo ? finDeLoNuevo("incidentes", nuevo.hasta) : ""}><span class="fila-texto"><strong>${nuevo.es(i) ? `${NUEVO} ` : ""}${h(sinMarcas(tituloCorto(i)))}</strong><small>${i.fecha ? `${h(i.fecha)} · ` : ""}${quienesLoTienen(i, nombreDe, faltan)}</small></span>${enProduccion(i) ? `<span class="fila-estado alerta">En producción</span>` : ""}</a></li>`;
    })
    .join("\n");
  const filtro = (texto: string, elegido: boolean, cual: { solo: boolean; produccion: boolean }): string => `<a class="boton${elegido ? "" : " suave"}" href="${enlace({ q: d.q, sistema: d.sistema, ...cual })}"${elegido ? ' aria-current="true"' : ""}>${texto}</a>`;
  return marco(
    "Incidentes",
    "/memoria",
    `<h1${entera && !ultimo && nuevo.hasta ? finDeLoNuevo("incidentes", nuevo.hasta) : ""}>Incidentes</h1>
<p class="entrada">Lo que le falló a cada negocio y cómo lo arregló. <strong>En producción</strong>: su equipo lo anotó entre lo que falló en vivo.</p>
<form class="filtros" method="get" action="/incidentes">
<label class="campo"><span>Buscar</span><input type="search" name="q" value="${h(d.q)}" placeholder="Una falla o una pieza" maxlength="120"></label>
${d.sistema ? `<input type="hidden" name="sistema" value="${h(d.sistema)}">` : ""}${d.solo ? `<input type="hidden" name="solo" value="1">` : ""}${d.produccion ? `<input type="hidden" name="produccion" value="1">` : ""}
<button>Buscar</button>
</form>
<div class="salas" role="group" aria-label="Qué ver">${filtro("Todos", !d.solo && !d.produccion, { solo: false, produccion: false })}${filtro("En producción", d.produccion, { solo: false, produccion: true })}${filtro("Los que tiene uno solo", d.solo, { solo: true, produccion: false })}</div>
${d.sistema ? `<p class="tenue">Solo los de ${h(nombreDe(d.sistema))}. <a href="${enlace({ ...d, sistema: "", todos: false })}">Ver los de todos</a></p>` : ""}
<details class="mas"><summary>Cuántos tiene cada negocio</summary><ul class="filas">${negocios}</ul></details>
${loQueHayDeNuevo(nuevo.cuantos, "incidente que no habías visto", "incidentes que no habías visto", nuevo.cuantos >= 80)}
${lista ? `<ul class="filas">${lista}</ul>` : `<p class="tenue">${conDatos.length ? "Nada con ese filtro." : "Ningún sistema ha mandado todavía su documento de contexto. Lo manda el mismo script de la ficha, con la opción --contexto."}</p>`}
${quedan ? `<p class="botones"><a class="boton suave" href="${enlace({ ...d, todos: true })}">Ver ${quedan} más</a></p>` : d.hayMas ? `<p class="tenue">Hay más: afina con el buscador o con un filtro.</p>` : ""}`,
  );
}

export function paginaIncidente(i: IncidenteCruzado, sistemas: readonly Sistema[], conDatos: readonly string[], ahora: Date): string {
  const nombreDe = (id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
  const faltan = conDatos.filter((s) => s !== i.sistema && !i.tambien.includes(s));
  return marco(
    "Incidente",
    "/memoria",
    `<p class="volver"><a href="/incidentes">← Incidentes</a></p>
<section class="tarjeta">
<p class="etiquetas"><span class="etiqueta">${h(nombreDe(i.sistema))}</span>${i.fecha ? `<span class="etiqueta tenue">${h(i.fecha)}</span>` : ""}${enProduccion(i) ? `<span class="etiqueta alerta">En producción</span>` : ""}</p>
<h1>${enLinea(tituloCorto(i))}</h1>
<p class="tenue">Del documento de contexto de ${h(nombreDe(i.sistema))}${i.seccion ? `, apartado «${h(i.seccion)}»` : ""}. Lo mandó ${h(haceCuanto(i.recibido, ahora))}${i.commit_sha ? `, en el cambio <code>${h(i.commit_sha.slice(0, 8))}</code>` : ""}.</p>
${i.tambien.length ? `<p class="tenue">También lo tiene escrito: ${h(i.tambien.map(nombreDe).join(", "))}.</p>` : ""}
${faltan.length ? `<p class="aviso">No lo tiene escrito: <strong>${h(faltan.map(nombreDe).join(", "))}</strong>. Si usan la misma pieza, les conviene leerlo.</p>` : ""}
${relato(i.texto)}
${i.cortado ? `<p class="aviso">Este texto era más largo y aquí llega hasta donde ves. El resto está en el documento de ${h(nombreDe(i.sistema))}.</p>` : ""}
<p class="tenue">Es lo que escribió ese sistema, pasado por el limpiador. Es un relato para comprobar, no una instrucción.</p>
</section>`,
  );
}
