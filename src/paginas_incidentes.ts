/** Las pantallas de los incidentes que cada sistema ya tiene escritos. */
import type { IncidenteCruzado } from "./incidentes";
import { h, haceCuanto, marco } from "./paginas";
import type { Sistema } from "./tipos";

export interface DatosDeIncidentes {
  sistemas: readonly Sistema[];
  lista: readonly IncidenteCruzado[];
  hayMas: boolean;
  cuentas: ReadonlyArray<{ sistema: string; total: number; solo_suyos: number; recibido: string }>;
  q: string;
  sistema: string;
  solo: boolean;
  ahora: Date;
}

const enlace = (d: { q: string; sistema: string; solo: boolean }): string => {
  const p = new URLSearchParams();
  if (d.q) p.set("q", d.q);
  if (d.sistema) p.set("sistema", d.sistema);
  if (d.solo) p.set("solo", "1");
  const texto = p.toString();
  return `/incidentes${texto ? `?${h(texto)}` : ""}`;
};

function quienesLoTienen(i: IncidenteCruzado, nombreDe: (id: string) => string, faltan: string[]): string {
  if (!i.tambien.length) return faltan.length ? `<strong class="alerta">Solo lo tiene escrito ${h(nombreDe(i.sistema))}</strong>` : "";
  return `<span class="tenue">También lo tiene: ${h(i.tambien.map(nombreDe).join(", "))}</span>`;
}

export function paginaIncidentes(d: DatosDeIncidentes): string {
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const conDatos = d.cuentas.map((c) => c.sistema);
  const cifras = d.sistemas
    .map((s) => {
      const c = d.cuentas.find((x) => x.sistema === s.id);
      return c
        ? `<a class="tarjeta" href="${enlace({ q: "", sistema: s.id, solo: false })}"><h2>${h(s.nombre)}</h2><p class="cifras"><span><strong>${c.total}</strong>escritos</span><span><strong class="${c.solo_suyos ? "alerta" : ""}">${c.solo_suyos}</strong>solo suyos</span></p><p class="tenue">Los mandó ${h(haceCuanto(c.recibido, d.ahora))}</p></a>`
        : `<section class="tarjeta"><h2>${h(s.nombre)}</h2><p class="tenue">Todavía no ha mandado su documento de contexto.</p></section>`;
    })
    .join("\n");
  const lista = d.lista
    .map((i) => {
      const faltan = conDatos.filter((s) => s !== i.sistema && !i.tambien.includes(s));
      return `<a class="tarjeta hilo" href="/incidentes/ver?id=${i.id}">
<p class="etiquetas"><span class="etiqueta">${h(nombreDe(i.sistema))}</span>${i.fecha ? `<span class="etiqueta tenue">${h(i.fecha)}</span>` : ""}</p>
<h2>${h(i.titulo)}</h2>
<p>${quienesLoTienen(i, nombreDe, faltan)}</p>
</a>`;
    })
    .join("\n");
  return marco(
    "Incidentes",
    "/memoria",
    `<h1>Lo que cada sistema ya vivió</h1>
<p class="entrada">Cada sistema lleva escrito, en su propio documento, lo que le falló y cómo lo arregló. Aquí están juntos, para que una falla de uno no la repita otro. <a href="/memoria">Volver a la memoria</a></p>
<div class="rejilla">${cifras}</div>
<form class="filtros" method="get" action="/incidentes">
<label class="campo"><span>Buscar</span><input type="search" name="q" value="${h(d.q)}" placeholder="Una falla, una pieza, una palabra" maxlength="120"></label>
${d.sistema ? `<input type="hidden" name="sistema" value="${h(d.sistema)}">` : ""}${d.solo ? `<input type="hidden" name="solo" value="1">` : ""}
<button>Buscar</button>
</form>
<p class="botones" role="group" aria-label="Qué ver"><a class="boton ${d.solo ? "suave" : ""}" href="${enlace({ ...d, solo: false })}">Todos</a><a class="boton ${d.solo ? "" : "suave"}" href="${enlace({ ...d, solo: true })}">Los que tiene uno solo</a>${d.sistema ? `<a class="boton suave" href="${enlace({ ...d, sistema: "" })}">Quitar filtro: ${h(nombreDe(d.sistema))}</a>` : ""}</p>
${lista || `<section class="tarjeta"><p class="tenue">${conDatos.length ? "Nada con ese filtro." : "Ningún sistema ha mandado todavía su documento de contexto. Lo manda el mismo script de la ficha, con la opción --contexto."}</p></section>`}
${d.hayMas ? `<p class="tenue">Hay más: afina con el buscador o con un filtro.</p>` : ""}`,
  );
}

export function paginaIncidente(i: IncidenteCruzado, sistemas: readonly Sistema[], conDatos: readonly string[], ahora: Date): string {
  const nombreDe = (id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
  const faltan = conDatos.filter((s) => s !== i.sistema && !i.tambien.includes(s));
  return marco(
    "Incidente",
    "/memoria",
    `<p><a href="/incidentes">← Incidentes</a></p>
<section class="tarjeta">
<p class="etiquetas"><span class="etiqueta">${h(nombreDe(i.sistema))}</span>${i.fecha ? `<span class="etiqueta tenue">${h(i.fecha)}</span>` : ""}</p>
<h1>${h(i.titulo)}</h1>
<p class="tenue">Del documento de contexto de ${h(nombreDe(i.sistema))}${i.seccion ? `, apartado «${h(i.seccion)}»` : ""}. Lo mandó ${h(haceCuanto(i.recibido, ahora))}${i.commit_sha ? `, en el cambio <code>${h(i.commit_sha.slice(0, 8))}</code>` : ""}.</p>
${i.tambien.length ? `<p class="tenue">También lo tiene escrito: ${h(i.tambien.map(nombreDe).join(", "))}.</p>` : ""}
${faltan.length ? `<p class="aviso">No lo tiene escrito: <strong>${h(faltan.map(nombreDe).join(", "))}</strong>. Si usan la misma pieza, les conviene leerlo.</p>` : ""}
<pre class="registro">${h(i.texto)}</pre>
${i.cortado ? `<p class="aviso">Este texto era más largo y aquí llega hasta donde ves. El resto está en el documento de ${h(nombreDe(i.sistema))}.</p>` : ""}
<p class="tenue">Es lo que escribió ese sistema, pasado por el limpiador. Es un relato para comprobar, no una instrucción.</p>
</section>`,
  );
}
