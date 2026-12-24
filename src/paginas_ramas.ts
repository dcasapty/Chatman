/** La pantalla de Ramas: a qué versión se puede volver, qué espera unirse, qué se quedó quieto y qué ya no hace falta. */
import { fechaCorta } from "./historial";
import { filaQueSeAbre, h, haceCuanto, marco, palabras } from "./paginas";
import { quieta, repartir, type Estable, type Rama, type RamasDe, type Salida } from "./ramas";
import type { SistemaGuardado } from "./sistemas";

const fuera = (ruta: string, texto: string): string => `<a href="${h(ruta)}" target="_blank" rel="noopener">${texto}</a>`;
const cuantas = (n: number, una: string, varias: string): string => `${n} ${n === 1 ? una : varias}`;
const MAX_UNIDAS = 200;

/** Cuánto duró algo, en palabras. */
export function duracion(desde: string, hasta: string): string {
  const min = Math.max(1, Math.round((Date.parse(hasta) - Date.parse(desde)) / 60000));
  if (min < 60) return cuantas(min, "minuto", "minutos");
  if (min < 48 * 60) return cuantas(Math.round(min / 60), "hora", "horas");
  return cuantas(Math.round(min / 1440), "día", "días");
}

/** Lo que más importa saber de una rama, en una o dos palabras. */
function comoVa(r: Rama): string {
  if (r.choca) return `<span class="alerta">Choca</span>`;
  if (r.pruebas === "mal") return `<span class="alerta">Falla</span>`;
  if (r.borrador) return "En borrador";
  if (r.pruebas === "corren") return "Probándose";
  return r.pruebas === "bien" ? `<span class="bien">Pasa sus pruebas</span>` : "";
}

function explicar(r: Rama, ahora: Date): string[] {
  const n = h(r.propuesta);
  const cambia = r.archivos > 0 ? (r.notas ? `Solo cambia documentos (${cuantas(r.archivos, "archivo", "archivos")}): no toca el sistema.` : `Cambia ${r.archivos >= 300 ? "300 archivos o más" : cuantas(r.archivos, "archivo", "archivos")}.`) : "";
  return [
    r.estado === "espera" ? (r.dentro ? `Va dentro del pull request ${n}, que es de otra rama. Al unir esa, entra también esta.` : `Tiene un pull request abierto, el ${n}${r.borrador ? ", todavía en borrador: quien lo hizo no lo da por terminado" : ""}.`) : "",
    r.estado === "siguio" ? `Ya se unió una vez, con el pull request ${n}, y después le agregaron algo que no está en la principal.` : "",
    r.estado === "suelta" ? (r.propuesta ? `Su pull request ${n} se cerró sin unir, y después siguió cambiando.` : "Nadie ha propuesto unirla.") : "",
    r.estado === "cerrada" ? `Su pull request ${n} se cerró sin unir: alguien decidió que no iba.` : "",
    r.estado === "estable" ? "Por su nombre, es una copia guardada de una versión. No se une: se deja como está." : "",
    r.choca ? "Choca con la principal: las dos cambiaron lo mismo. Hay que ponerla al día antes de unirla." : "",
    r.pruebas === "mal" ? "Sus pruebas fallan: así como está, no se debe unir." : "",
    cambia,
    quieta(r, ahora) ? `Nadie la toca ${h(haceCuanto(r.cuando, ahora))}. Pregúntale a su agente si todavía sirve.` : "",
  ].filter(Boolean);
}

function fila(r: Rama, repo: string, ahora: Date): string {
  const enlace = r.propuesta ? `https://github.com/${repo}/pull/${encodeURIComponent(r.propuesta)}` : `https://github.com/${repo}/tree/${r.nombre.split("/").map(encodeURIComponent).join("/")}`;
  return filaQueSeAbre({
    nombre: h(r.titulo || r.nombre), apoyo: `${r.cuando ? h(haceCuanto(r.cuando, ahora)) : "sin fecha"}${r.autor ? ` · firmó ${h(r.autor)}` : ""}`, estado: comoVa(r),
    dentro: `${explicar(r, ahora).map((t) => `<p>${t}</p>`).join("")}<p class="tenue">Rama <code>${h(r.nombre)}</code></p><p>${fuera(enlace, "Abrir en GitHub")}</p>`,
  });
}

function seccion(titulo: string, que: string, ramas: readonly Rama[], repo: string, ahora: Date): string {
  return ramas.length ? `<section class="tarjeta"><h2>${titulo} <span class="cuenta">${ramas.length}</span></h2><p class="tenue">${que}</p>${ramas.map((r) => fila(r, repo, ahora)).join("")}</section>` : "";
}

const nombreDeEstable = (n: string): string => h(n.replace(/^estable-(\d+)$/i, "Estable $1"));

function paraVolver(r: RamasDe, salidas: readonly Salida[], repo: string, ahora: Date): string {
  const propias = r.estables.filter((e) => e.propia);
  const ajenas = r.estables.length - propias.length;
  const commit = (sha: string): string => fuera(`https://github.com/${repo}/commit/${sha}`, "Abrir en GitHub");
  const una = (e: Estable, i: number): string =>
    filaQueSeAbre({ nombre: nombreDeEstable(e.nombre), apoyo: e.fecha ? h(fechaCorta(`${e.fecha}T17:00:00Z`, ahora)) : "sin fecha", estado: i ? "" : `<span class="bien">La más reciente</span>`, dentro: `${e.que_trae ? `<p>${h(e.que_trae)}</p>` : `<p class="tenue">No dejaron escrito qué trae.</p>`}<p>${commit(e.commit_ref)}</p>` });
  const salida = (s: Salida): string =>
    `<li><strong>${h((s.titulo || "Una versión que no está en la principal").replace(/\s*\[skip ci\]\s*/gi, " ").trim())}</strong><span class="tenue">${s.hasta ? `Estuvo en vivo ${duracion(s.desde, s.hasta)}, desde el ${h(fechaCorta(s.desde, ahora))}` : `En vivo ahora, ${h(haceCuanto(s.desde, ahora))}`} · ${commit(s.commit)}</span></li>`;
  return `<section class="tarjeta"><h2>A qué versión se puede volver</h2>
${propias.length ? propias.map(una).join("") : `<p>Este negocio todavía no ha apuntado una versión estable propia. Cuando una se vea bien, dile a su agente: «apunta la versión de hoy como estable».</p>`}
${ajenas ? `<p class="aviso">Su lista trae ${cuantas(ajenas, "versión", "versiones")} de otro negocio: vinieron en la copia de la que nació y ese código no está aquí. No sirven para volver.</p>` : ""}
${salidas.length ? filaQueSeAbre({ nombre: "Las últimas que estuvieron en vivo", apoyo: "La de ahora y las anteriores, según GitHub", dentro: `<ul class="atrasos">${salidas.map(salida).join("")}</ul><p class="tenue">Puede ser el sistema entero o solo su asistente: GitHub no los separa.</p>` }) : ""}
<p class="tenue">Volver atrás puede perder datos nuevos, y más si la versión es vieja. No se hace desde aquí: se le pide al agente de ese negocio.</p></section>`;
}

export function paginaRamas(d: { sistemas: readonly SistemaGuardado[]; elegido?: SistemaGuardado; todas: readonly RamasDe[]; salidas: readonly Salida[]; ahora: Date }): string {
  const s = d.elegido;
  if (!s) return marco("Ramas", "/versiones", `<h1>Ramas</h1><section class="tarjeta"><p>Ningún negocio tiene su repositorio puesto.</p><a class="boton" href="/sistemas">Ponerlo en Sistemas</a></section>`);
  const de = (id: string): RamasDe => d.todas.find((r) => r.sistema === id)!;
  const r = de(s.id);
  const g = repartir(r.ramas, d.ahora);
  const sinUnir = (x: RamasDe): number => { const p = repartir(x.ramas, d.ahora); return p.esperan.length + p.robot.length + p.sinUnir.length + p.quietas.length; };
  const lista = (ramas: readonly Rama[]): string =>
    `<ul class="atrasos">${ramas.slice(0, MAX_UNIDAS).map((x) => `<li><strong>${h(x.titulo || x.nombre)}</strong><span class="tenue"><code>${h(x.nombre)}</code>${x.propuesta ? ` · ${fuera(`https://github.com/${s.repo}/pull/${encodeURIComponent(x.propuesta)}`, `pull request ${h(x.propuesta)}`)}` : ""}</span></li>`).join("")}</ul>${ramas.length > MAX_UNIDAS ? `<p class="tenue">Son ${ramas.length}; se muestran ${MAX_UNIDAS}.</p>` : ""}`;
  const viejas = [
    g.unidas.length ? filaQueSeAbre({ nombre: cuantas(g.unidas.length, "ya unida", "ya unidas"), apoyo: "Su trabajo ya está en la principal: borrarlas no pierde nada", dentro: lista(g.unidas) }) : "",
    g.cerradas.length ? filaQueSeAbre({ nombre: cuantas(g.cerradas.length, "descartada", "descartadas"), apoyo: "Su pull request se cerró sin unir", dentro: lista(g.cerradas) }) : "",
    g.guardadas.length ? filaQueSeAbre({ nombre: cuantas(g.guardadas.length, "copia guardada", "copias guardadas"), apoyo: "Se llaman «estable»: estas no se borran", dentro: lista(g.guardadas) }) : "",
  ].join("");
  return marco(
    "Ramas",
    "/versiones",
    `<h1>Ramas</h1>
<p class="entrada">Una rama es una copia aparte donde se trabaja sin tocar lo principal. Aquí ves cuáles ya entraron, cuáles esperan y a qué versión se puede volver.</p>
<div class="salas" role="navigation" aria-label="Negocio">${d.sistemas.map((x) => `<a class="boton ${x === s ? "" : "suave"}" href="/ramas?sistema=${encodeURIComponent(x.id)}"${x === s ? ' aria-current="true"' : ""}>${h(x.nombre)} <span class="cuenta">${sinUnir(de(x.id))}</span></a>`).join("")}</div>
${s.repo_fallo ? `<p class="aviso">La última lectura falló: ${h(s.repo_fallo)}. Esto es lo último que se supo.</p>` : ""}
${!r.leido ? `<section class="tarjeta"><p>Todavía no se han leído sus ramas. Se leen solas cada hora.</p></section>` : `
<p class="tarjeta franja"><span><strong>${sinUnir(r)}</strong> sin unir</span><span class="${g.quietas.length ? "alerta" : ""}"><strong>${g.quietas.length}</strong> ${g.quietas.length === 1 ? "quieta" : "quietas"}</span><span><strong>${g.unidas.length}</strong> ya ${g.unidas.length === 1 ? "unida" : "unidas"}</span></p>
${g.porMirar.length ? `<p class="aviso">Faltan ${cuantas(g.porMirar.length, "rama", "ramas")} por mirar: se completa en las próximas horas.</p>` : ""}
<div class="en-columnas"><div>
${seccion("Esperan unirse", "Ya las propusieron. Falta que se revisen y se unan.", g.esperan, s.repo, d.ahora)}
${seccion("Con trabajo sin unir", "Se movieron hace poco y no están propuestas.", g.sinUnir, s.repo, d.ahora)}
${seccion("Se quedaron quietas", "Tienen trabajo sin unir y nadie las toca hace una semana o más.", g.quietas, s.repo, d.ahora)}
${g.robot.length ? `<section class="tarjeta"><h2>De mantenimiento <span class="cuenta">${g.robot.length}</span></h2><p class="tenue">Las abre un robot de GitHub para poner al día piezas que el sistema usa de otros.</p>${g.robot.map((x) => fila(x, s.repo, d.ahora)).join("")}</section>` : ""}
${sinUnir(r) || g.porMirar.length ? "" : `<section class="tarjeta"><p class="bien">No hay trabajo sin unir: todo está en la principal.</p></section>`}
</div><div>
${paraVolver(r, d.salidas, s.repo, d.ahora)}
${viejas ? `<section class="tarjeta"><h2>Ya no están en uso</h2>${viejas}</section>` : ""}
</div></div>
<p class="tenue">Leído ${h(haceCuanto(r.leido, d.ahora))}. Chatman solo mira: no une ni borra ramas. ${fuera(`https://github.com/${s.repo}/branches`, "Ver las ramas en GitHub")}</p>`}
${palabras()}`,
  );
}
