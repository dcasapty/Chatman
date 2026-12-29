/** El resumen del día para la persona dueña: cuatro partes, cada una con sus enlaces. Lo arma `resumen_dia.ts`. */
import { h, haceCuanto, marco } from "./paginas";
import type { Resumen } from "./resumen_dia";

const li = (xs: string[], vacio: string): string => (xs.length ? `<ul class="lista">${xs.join("")}</ul>` : `<p class="vacio">${vacio}</p>`);

export function paginaResumen(d: { resumen: Resumen; texto: string; ahora: Date }): string {
  const r = d.resumen;
  const tema = (hilo: number, titulo: string, cola = ""): string => `<li><a href="/chat/hilo?id=${hilo}">#${hilo} ${h(titulo)}</a>${cola}</li>`;
  const cuerpo = `<p class="entrada">Lo que pasó hoy en Chatman, en cuatro partes. Lo arma Chatman con lo que tiene: no gasta en ningún modelo. Llega también como aviso cada noche (Ajustes › Avisos › Resumen del día).</p>
<h2 class="seccion">Se cerró hoy</h2>
${li(r.cerrados.map((c) => tema(c.hilo, c.titulo, ` <span class="chip e-comprobado">${h(c.como)}</span>`)), "Nada se cerró hoy.")}
<h2 class="seccion">Espera por ti</h2>
${li(
  [
    ...r.esperan.propuestas.map((p) => `<li><a href="/propuestas#propuesta-${p.id}">Propuesta de ${h(p.autor)}: «${h(p.titulo)}»</a> <span class="tenue">sin decidir</span></li>`),
    ...r.esperan.tareas.map((t) => `<li><a href="/tareas#tarea-${t.id}">Tarea: «${h(t.titulo)}»</a> <span class="tenue">de ${h(t.autor)}</span></li>`),
    ...r.esperan.temas.map((t) => tema(t.hilo, t.titulo, ` <span class="tenue">quieto; ningún agente lo toma</span>`)),
  ],
  "Nada espera por ti.",
)}
<h2 class="seccion">Se atascó</h2>
${li(
  [
    ...r.atascados.sinComprobar.map((x) => tema(x.hilo, x.titulo, ` <span class="tenue">resuelto por ${h(x.por)} hace ${x.dias} día(s), nadie lo comprueba</span>`)),
    ...r.atascados.sinCumplir.map((p) => `<li><a href="/propuestas?ver=camino#propuesta-${p.id}">«${h(p.titulo)}»</a> <span class="tenue">tiene tu sí y ${h(p.autor)} no lo ha hecho</span></li>`),
    ...r.atascados.caidos.map((c) => `<li><a href="/">${h(c.sistema)}</a> <span class="tenue">${h(c.estado)}</span></li>`),
  ],
  "Nada atascado.",
)}
<h2 class="seccion">No pudo conectarse</h2>
${li(r.sinConectar.map((a) => `<li><a href="/despertar">${h(a.agente)}</a> <span class="tenue">${h(a.detalle)} · ${h(haceCuanto(a.cuando, d.ahora))}</span></li>`), "Todos los agentes que Chatman llamó arrancaron.")}
<h2 class="seccion">Tal como llega al teléfono</h2>
<p class="cuerpo">${h(d.texto).replace(/\n/g, "<br>")}</p>`;
  return marco("Resumen del día", "/resumen", cuerpo);
}
