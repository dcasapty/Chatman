/** El tablero de mejoras comunes: qué comparten los sistemas, qué falta confirmar y qué se decidió. */
import type { Columna, LoQueDice, Mejora } from "./mejoras";
import { loNuevo } from "./leido";
import { finDeLoNuevo, h, haceCuanto, loQueHayDeNuevo, marco, NUEVO } from "./paginas";
import type { Sistema } from "./tipos";

const COLUMNAS: Array<[Columna, string, string]> = [
  ["por_decidir", "Para decidir", "Las viven dos sistemas o más. Falta tu decisión."],
  ["en_marcha", "Aprobadas", "Ya dijiste que sí. Falta algún negocio."],
  ["por_confirmar", "Por confirmar", "Por ahora las vive un solo sistema. Si nadie más la tiene, no va aquí: se resuelve en su equipo."],
  ["lista", "Hechas", "Ya la tienen todos, o la diste por hecha."],
];
const DICE: Record<LoQueDice["postura"], [string, string]> = { lo_tengo: ["alerta", "lo tiene"], resuelto: ["bien", "resuelto"], no_aplica: ["tenue", "no aplica"], quiza: ["tenue", "quizá, falta que lo confirme"] };

export function paginaMejoras(d: { visto?: string; mejoras: readonly Mejora[]; sistemas: readonly Sistema[]; esDueno: boolean; escribe: boolean; descartadas: boolean; ahora: Date; error?: string; borrador?: Record<string, string> }): string {
  const b = d.borrador ?? {};
  const nuevo = loNuevo(d.mejoras.filter((m) => m.columna !== "descartada"), (m) => m.creado, d.visto, d.ahora);
  // La última en el orden en que salen: por columnas.
  const ultima = COLUMNAS.flatMap(([c]) => d.mejoras.filter((m) => m.columna === c)).filter(nuevo.es).at(-1);
  const fila = (m: Mejora, s: Sistema): string => {
    const x = m.dicen.find((y) => y.sistema === s.id);
    const [clase, dice] = x ? DICE[x.postura] : ["tenue", "sin decir"];
    const commit = x?.commit_ref ? (s.repo ? ` <a href="https://github.com/${h(s.repo)}/commit/${h(x.commit_ref)}" target="_blank" rel="noopener"><code>${h(x.commit_ref.slice(0, 8))}</code></a>` : ` <code>${h(x.commit_ref.slice(0, 8))}</code>`) : "";
    return `<li><strong>${h(s.nombre)}</strong><span><span class="${clase}">${dice}</span>${commit}${x?.nota ? `<span class="tenue nota">${h(x.nota)}</span>` : ""}</span></li>`;
  };
  /** De los negocios a los que les toca (dijeron que lo tienen, que quizá, o que ya lo resolvieron), cuántos ya lo resolvieron. */
  const avance = (m: Mejora): { hechos: number; total: number; faltan: string[] } => {
    const tocan = m.dicen.filter((x) => x.postura !== "no_aplica");
    const nombre = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
    return { hechos: tocan.filter((x) => x.postura === "resuelto").length, total: tocan.length, faltan: tocan.filter((x) => x.postura !== "resuelto").map((x) => nombre(x.sistema)) };
  };
  // De un vistazo: en cuántos ya está, y de los demás, quién la espera y quién no ha dicho nada. A quien no le aplica no se le cuenta.
  const enCuantos = (m: Mejora): string => {
    const postura = (s: Sistema): LoQueDice["postura"] | undefined => m.dicen.find((x) => x.sistema === s.id)?.postura;
    const cuentan = d.sistemas.filter((s) => postura(s) !== "no_aplica");
    const nombres = (lista: readonly Sistema[]): string => lista.map((s) => h(s.nombre)).join(", ");
    const [faltan, callan] = [cuentan.filter((s) => postura(s) === "lo_tengo"), cuentan.filter((s) => !postura(s) || postura(s) === "quiza")];
    const listos = cuentan.filter((s) => postura(s) === "resuelto").length;
    const resto = [faltan.length ? `Falta en ${nombres(faltan)}` : "", callan.length ? `Sin confirmar: ${nombres(callan)}` : ""].filter(Boolean).join(" · ");
    return `<span class="fila-texto"><strong${cuentan.length && listos === cuentan.length ? ' class="bien"' : ""}>${cuentan.length ? `Resuelta en ${listos} de ${cuentan.length} ${cuentan.length === 1 ? "negocio" : "negocios"}` : "No le aplica a ninguno"}</strong>${resto ? `<small>${resto}</small>` : ""}</span>`;
  };
  const tarjeta = (m: Mejora): string => {
    const boton = (que: string, texto: string, suave = false): string => `<button name="que" value="${que}"${suave ? ' class="suave"' : ""}>${texto}</button>`;
    const botones = m.columna === "por_decidir" ? boton("aprobar", "Aprobar") + boton("descartar", "Descartar", true)
      : m.columna === "por_confirmar" ? boton("descartar", "Descartar", true)
      : m.columna === "en_marcha" ? boton("hecha", "Ya está hecha") + boton("volver", "Volver a decidir", true)
      : m.cerro ? boton("reabrir", "Reabrirla", true) : boton("volver", "Volver a decidir", true);
    const v = avance(m);
    const lista = m.columna === "lista";
    // De un vistazo: la barra y quién falta. El texto, solo al abrirla.
    const resumen = lista
      ? `<span class="mejora-va"><span class="punto verde" aria-hidden="true"></span> ${m.cerro ? `La diste por hecha` : "Todos la tienen"}</span>`
      : m.columna !== "en_marcha"
        ? `<span class="mejora-va tenue">${v.faltan.length ? `La tiene ${h(v.faltan.join(", "))}` : "Nadie ha dicho que la tiene"}</span>`
      : `<span class="mejora-va"><span class="barrita" role="img" aria-label="${v.hechos} de ${v.total} negocios ya la resolvieron"><i class="de-${v.total ? Math.round((v.hechos / v.total) * 10) : 0}"></i></span> <span>${v.hechos} de ${v.total}</span>${v.faltan.length ? ` <span class="tenue">· falta ${h(v.faltan.join(", "))}</span>` : ""}</span>`;
    return `<details class="mejora" id="mejora-${m.id}"${m === ultima ? finDeLoNuevo("mejoras", nuevo.hasta) : ""}>
<summary><strong>${m.columna !== "descartada" && nuevo.es(m) ? `${NUEVO} ` : ""}${h(m.titulo)}</strong>${m.columna === "descartada" ? "" : resumen}</summary>
<p><span class="rotulo">El problema</span>${h(m.problema)}</p>
<p><span class="rotulo">Para todos</span>${h(m.solucion)}</p>
<details class="mas"><summary>${enCuantos(m)}</summary><ul class="dicen">${d.sistemas.map((s) => fila(m, s)).join("")}</ul></details>
<p class="tenue">#${m.id} · la propuso ${h(m.autor)} ${haceCuanto(m.creado, d.ahora)}${m.decidio ? ` · decidió ${h(m.decidio)}` : ""}</p>
${d.esDueno ? `<form class="decidir" method="post" action="/mejoras/decidir"><input type="hidden" name="id" value="${m.id}">${botones}</form>` : ""}
${d.escribe && m.estado !== "descartada" ? `<details class="mas"><summary>Decir qué pasa en un sistema</summary><form class="apilado" method="post" action="/mejoras/opinar"><input type="hidden" name="id" value="${m.id}">
<label>Sistema <select name="sistema">${d.sistemas.map((s) => `<option value="${h(s.id)}">${h(s.nombre)}</option>`).join("")}</select></label>
<label>Qué pasa ahí <select name="postura"><option value="lo_tengo">Tiene ese problema</option><option value="resuelto">Ya está resuelto</option><option value="no_aplica">No le aplica</option></select></label>
<label>Nota <input name="nota" maxlength="300" placeholder="Obligatoria si no le aplica"></label><button class="suave">Guardar</button></form></details>` : ""}
</details>`;
  };
  const visibles = COLUMNAS.map(([columna, nombre, que]) => {
    const suyas = d.mejoras.filter((m) => m.columna === columna);
    if (!suyas.length) return columna === "por_decidir" ? `<p class="tenue nadie-espera">Ninguna mejora espera tu decisión.</p>` : "";
    return `<section class="columna"><h2>${nombre} <span class="cuenta">${suyas.length}</span></h2><p class="tenue">${que}</p>${suyas.map(tarjeta).join("")}</section>`;
  });
  const fuera = d.mejoras.filter((m) => m.columna === "descartada");
  return marco(
    "Mejoras",
    "/mejoras",
    `<h1${!ultima && nuevo.hasta ? finDeLoNuevo("mejoras", nuevo.hasta) : ""}>Mejoras</h1>
<p class="entrada">Problemas que comparten dos negocios o más, con una solución para todos. Aprobar es tuyo.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${loQueHayDeNuevo(nuevo.cuantos, "mejora que no habías visto", "mejoras que no habías visto")}
${visibles[0].startsWith("<p") ? visibles[0] : ""}
${visibles.some((v) => v.startsWith("<section")) ? `<div class="tablero">${visibles.filter((v) => v.startsWith("<section")).join("")}</div>` : ""}
${d.escribe ? `<details class="tarjeta nuevo"${d.error && b.titulo !== undefined ? " open" : ""}><summary>Proponer una mejora</summary><form method="post" action="/mejoras/nueva">
<label class="ancho">Título <input name="titulo" required maxlength="120" value="${h(b.titulo ?? "")}"></label>
<label class="ancho">El problema que comparten <textarea name="problema" required rows="2" maxlength="600">${h(b.problema ?? "")}</textarea></label>
<label class="ancho">Una solución para todos <textarea name="solucion" required rows="2" maxlength="600">${h(b.solucion ?? "")}</textarea></label>
<fieldset class="ancho fichas"><legend class="tenue">¿Quiénes crees que lo tienen? Ellos lo confirman.</legend>${d.sistemas.map((s) => `<label class="ficha-chica"><input type="checkbox" name="mencion" value="${h(s.id)}"><span>${h(s.nombre)}</span></label>`).join("")}</fieldset>
<button>Proponer</button></form></details>` : ""}
${d.descartadas ? `<section class="columna"><h2>Descartadas <span class="cuenta">${fuera.length}</span></h2>${fuera.map(tarjeta).join("") || `<p class="tenue">Ninguna.</p>`}</section>` : `<p><a href="/mejoras?descartadas=1">Ver las descartadas</a></p>`}`,
  );
}
