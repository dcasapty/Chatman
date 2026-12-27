/** La pantalla de Ramas: a qué versión se puede volver, qué espera unirse, qué se quedó quieto y qué ya no hace falta. */
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import { fechaCorta } from "./historial";
import { filaQueSeAbre, h, haceCuanto, marco, palabras } from "./paginas";
import { MINUTOS_FRESCA } from "./estado_ramas";
import { entraA, quienLleva, quieta, repartir, type Estable, type Rama, type RamasDe, type Salida } from "./ramas";
import type { SistemaGuardado } from "./sistemas";

const fuera = (ruta: string, texto: string): string => `<a href="${h(ruta)}" target="_blank" rel="noopener">${texto}</a>`;
const cuantas = (n: number, una: string, varias: string): string => `${n} ${n === 1 ? una : varias}`;
const MAX_UNIDAS = 200;
/** Cuántas filas se dibujan por sección: con cientos de ramas la página no se podría recorrer en el teléfono. */
export const MAX_FILAS = 60;
/** Lo que Chatman guarda de un repositorio. */
const MAX_RAMAS = 1000;
/** En la dirección, «las que no tienen responsable». */
const NADIE = "-";

/** Con qué se dibuja a cada agente y si todavía entra. */
interface Gente {
  de: (nombre: string) => Agente | undefined;
  entra: (nombre: string) => boolean;
}

// ------------------------------------------------------------------ De un vistazo

type Tramo = [clase: string, n: number, una: string, varias: string];
/** Todas las ramas de un negocio, cada una en un solo tramo: la suma es el total. */
function tramos(ramas: readonly Rama[], ahora: Date): Tramo[] {
  const g = repartir(ramas, ahora);
  return [
    ["s-unida", g.unidas.length, "ya unida", "ya unidas"], ["s-espera", g.esperan.length + g.robot.length, "espera unirse", "esperan unirse"], ["s-trabajo", g.sinUnir.length, "en trabajo", "en trabajo"],
    ["s-quieta", g.quietas.length, "quieta", "quietas"], ["s-cerrada", g.cerradas.length, "cerrada sin unir", "cerradas sin unir"], ["s-guardada", g.guardadas.length, "copia guardada", "copias guardadas"], ["s-sin-mirar", g.porMirar.length, "sin mirar", "sin mirar"],
  ];
}
const porCiento = (n: number, total: number): number => (total ? Math.round((n / total) * 100) : 0);
/** La barra partida (solo dibujo) y, debajo, cada tramo con su número y su nombre: el color nunca va solo. */
function barra(t: readonly Tramo[]): string {
  const total = t.reduce((n, x) => n + x[1], 0);
  const con = t.filter((x) => x[1]);
  return `<span class="apilada" aria-hidden="true">${con.map(([clase, n]) => `<i class="${clase} peso${Math.max(1, porCiento(n, total))}"></i>`).join("")}</span><span class="claves">${con.map(([clase, n, una, varias]) => `<span class="${clase}"><b>${n}</b> ${n === 1 ? una : varias}</span>`).join("")}</span>`;
}

export function ramasDeUnVistazo(d: { sistemas: readonly SistemaGuardado[]; elegido?: SistemaGuardado; todas: readonly RamasDe[]; ahora: Date; titulo?: string }): string {
  const de = (id: string): RamasDe => d.todas.find((r) => r.sistema === id)!;
  const leidos = d.sistemas.filter((s) => de(s.id).leido);
  const sinLeer = d.sistemas.length - leidos.length;
  const juntas = leidos.flatMap((s) => de(s.id).ramas);
  const unidas = juntas.filter((r) => r.estado === "unida").length;
  const uno = (s: SistemaGuardado): string => {
    const r = de(s.id);
    const n = r.ramas.filter((x) => x.estado === "unida").length;
    const cuerpo = !r.leido
      ? `<span class="avance-nombre"><strong>${h(s.nombre)}</strong></span><span class="claves">Todavía no se han leído sus ramas. Se leen solas cada hora.</span>`
      : !r.ramas.length
        ? `<span class="avance-nombre"><strong>${h(s.nombre)}</strong></span><span class="claves">Sin ramas aparte: todo está en la principal.</span>`
        : `<span class="avance-nombre"><strong>${h(s.nombre)}</strong><span><b>${n} de ${r.ramas.length}</b> ya se ${n === 1 ? "unió" : "unieron"} (${porCiento(n, r.ramas.length)} %)</span></span>${barra(tramos(r.ramas, d.ahora))}`;
    return `<li><a class="avance" href="/ramas?sistema=${encodeURIComponent(s.id)}#sus-ramas"${s === d.elegido ? ' aria-current="true"' : ""}>${cuerpo}</a></li>`;
  };
  return `<section class="tarjeta" aria-label="Cuántas ramas ya se unieron">${d.titulo ?? ""}
${leidos.length ? `<p class="total-ramas"><strong>${porCiento(unidas, juntas.length)} %</strong><span>En todos: <b>${cuantas(juntas.length, "rama", "ramas")}</b>, <b>${cuantas(unidas, "ya unida", "ya unidas")}</b></span></p>${d.sistemas.length > 1 && juntas.length ? `<p class="de-todos">${barra(tramos(juntas, d.ahora))}</p>` : ""}` : ""}
${sinLeer && leidos.length ? `<p class="tenue">Falta leer ${cuantas(sinLeer, "negocio", "negocios")}: no ${sinLeer === 1 ? "entra" : "entran"} en la cuenta.</p>` : ""}
<ul class="avances">${d.sistemas.map(uno).join("")}</ul></section>`;
}

// ------------------------------------------------------------------ Quién la lleva

/** La cara de quien la lleva y, en pocas palabras, cómo se sabe. */
function responsable(r: Rama, gente: Gente): { cara: string; corto: string; frase: string } {
  const q = quienLleva(r, gente.entra);
  if (q.clase === "dicho" || q.clase === "chat") return { cara: avatar(q.nombre, gente.de(q.nombre)), corto: q.clase === "dicho" ? `La lleva ${h(q.nombre)}` : `Parece que la lleva ${h(q.nombre)}`, frase: h(q.frase) };
  if (q.clase === "se_fue") return { cara: avatar(q.nombre, undefined, "nadie"), corto: `<span class="alerta">La llevaba ${h(q.nombre)}, que ya no entra</span>`, frase: h(q.frase) };
  return { cara: avatar(q.clase === "robot" ? "Robot" : "?", undefined, "nadie"), corto: q.clase === "robot" ? "Robot de GitHub" : "Sin responsable", frase: h(q.frase) };
}

/** Para escoger las de un solo responsable. Sin nadie puesto en ninguna, no hay qué escoger. */
function escogerResponsable(s: SistemaGuardado, ramas: readonly Rama[], elegido: string, gente: Gente): string {
  const nombres = [...new Set(ramas.map((r) => r.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  if (!nombres.length) return "";
  const pildora = (de: string, texto: string, n: number): string =>
    `<a class="boton${de === elegido ? "" : " suave"}" href="/ramas?sistema=${encodeURIComponent(s.id)}${de ? `&amp;de=${encodeURIComponent(de)}` : ""}#sus-ramas"${de === elegido ? ' aria-current="true"' : ""}>${texto} <span class="cuenta">${n}</span></a>`;
  const sin = ramas.filter((r) => !r.responsable).length;
  return `<div class="salas enteras" role="navigation" aria-label="De quién son">${pildora("", "Todas", ramas.length)}${nombres.map((n) => pildora(n, `${h(n)}${gente.entra(n) ? "" : " (ya no entra)"}`, ramas.filter((r) => r.responsable === n).length)).join("")}${sin ? pildora(NADIE, "Sin responsable", sin) : ""}</div>`;
}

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
    r.estado === "espera" ? (r.dentro ? `Va dentro de la propuesta de cambio ${n}, que es de otra rama. Al unir esa, entra también esta.` : `Tiene abierta la propuesta de cambio ${n}${r.borrador ? ", todavía en borrador: quien lo hizo no lo da por terminado" : ""}.`) : "",
    r.estado === "siguio" ? `Ya se unió una vez, con la propuesta de cambio ${n}, y después le agregaron algo que no está en la principal.` : "",
    r.estado === "suelta" ? (r.propuesta ? `Su propuesta de cambio ${n} se cerró sin unir, y después siguió cambiando.` : "Nadie ha propuesto unirla.") : "",
    r.estado === "cerrada" ? `Su propuesta de cambio ${n} se cerró sin unir: alguien decidió que no iba.` : "",
    r.estado === "estable" ? "Por su nombre, es una copia guardada de una versión. No se une: se deja como está." : "",
    r.choca ? "Choca con la principal: las dos cambiaron lo mismo. Hay que ponerla al día antes de unirla." : "",
    r.pruebas === "mal" ? `Sus pruebas fallan${r.falla ? ` (${h(r.falla)})` : ""}: así como está, no se debe unir.` : "",
    cambia,
    quieta(r, ahora) ? `Nadie la toca ${h(haceCuanto(r.cuando, ahora))}. Pregúntale a su agente si todavía sirve.` : "",
  ].filter(Boolean);
}

function fila(r: Rama, repo: string, ahora: Date, gente: Gente): string {
  const enlace = r.propuesta ? `https://github.com/${repo}/pull/${encodeURIComponent(r.propuesta)}` : `https://github.com/${repo}/tree/${r.nombre.split("/").map(encodeURIComponent).join("/")}`;
  const q = responsable(r, gente);
  return filaQueSeAbre({
    cara: q.cara, nombre: h(r.titulo || r.nombre), apoyo: `${q.corto} · ${r.cuando ? h(haceCuanto(r.cuando, ahora)) : "sin fecha"}`, estado: comoVa(r),
    dentro: `<p>${q.frase}</p>${explicar(r, ahora).map((t) => `<p>${t}</p>`).join("")}<p class="tenue">Rama <code>${h(r.nombre)}</code></p><p>${fuera(enlace, "Abrir en GitHub")}</p>`,
  });
}

function seccion(titulo: string, que: string, ramas: readonly Rama[], repo: string, ahora: Date, gente: Gente): string {
  return ramas.length
    ? `<section class="tarjeta"><h2>${titulo} <span class="cuenta">${ramas.length}</span></h2><p class="tenue">${que}</p>${ramas.slice(0, MAX_FILAS).map((r) => fila(r, repo, ahora, gente)).join("")}${ramas.length > MAX_FILAS ? `<p class="aviso">Son ${ramas.length}; aquí van las ${MAX_FILAS} que se movieron de último. Para ver menos a la vez, escoge un responsable arriba. Todas están en GitHub.</p>` : ""}</section>`
    : "";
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

/** Qué tan vieja es la lectura y, para quien manda, el botón que la repite ya. */
function lectura(s: SistemaGuardado, leido: string, esDueno: boolean, ahora: Date, vuelve: "" | "estado" = ""): string {
  const vieja = !!leido && ahora.getTime() - Date.parse(leido) >= MINUTOS_FRESCA * 60000;
  return `<div class="botones lectura"><p class="${vieja ? "aviso" : "tenue"}">${leido ? `GitHub se leyó ${h(haceCuanto(leido, ahora))}.${vieja ? " Puede haber cambiado." : ""}` : "Todavía no se ha leído GitHub."}</p>${esDueno ? `<form method="post" action="/ramas/leer"><input type="hidden" name="sistema" value="${h(s.id)}">${vuelve ? `<input type="hidden" name="vuelve" value="${vuelve}">` : ""}<button class="suave">Leer ahora</button></form>` : ""}</div>`;
}

/** El estado listo para pegárselo a una sesión nueva: el texto entero a la vista y un botón que lo copia. */
export function paginaEstadoDeRamas(d: { sistemas: readonly SistemaGuardado[]; elegido: SistemaGuardado; texto: string; conResumen?: boolean; hayLlave?: boolean; leido: string; esDueno: boolean; error?: string; ahora: Date }): string {
  const s = d.elegido;
  const pildoras = d.sistemas.length > 1 ? `<div class="salas enteras" role="navigation" aria-label="De cuál negocio">${d.sistemas.map((x) => `<a class="boton${x === s ? "" : " suave"}" href="/ramas/estado?sistema=${encodeURIComponent(x.id)}"${x === s ? ' aria-current="true"' : ""}>${h(x.nombre)}</a>`).join("")}</div>` : "";
  return marco(
    "Estado de ramas",
    "/versiones",
    `<h1>Estado para una sesión nueva</h1>
<p class="entrada">Cópialo y pégalo al empezar una sesión nueva de Claude: le dice qué ramas esperan, cuáles fallan y por qué, qué está frenado y qué sigue.</p>
${pildoras}
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<section class="tarjeta estado-ramas"><h2>${h(s.nombre)}</h2>
${lectura(s, d.leido, d.esDueno, d.ahora, "estado")}
<p class="botones"><button class="boton" type="button" data-copia="estado-texto" hidden><span>Copiar el estado</span></button></p>
${d.conResumen ? `<p class="bien">Alfred puso su resumen arriba del texto. Léelo antes de copiar: lo redactó un modelo.</p>` : d.esDueno && d.hayLlave ? `<form method="post" action="/ramas/resumen"><input type="hidden" name="sistema" value="${h(s.id)}"><button class="suave">Que Alfred lo resuma arriba</button></form><p class="tenue">Es una llamada a su modelo: tarda unos segundos y gasta de su tope del día.</p>` : ""}
<label class="tenue" for="estado-texto">Sin el botón: mantén el dedo sobre el texto, elige «Seleccionar todo» y «Copiar».</label>
<textarea id="estado-texto" readonly rows="18" spellcheck="false">${h(d.texto)}</textarea>
<p class="tenue">Lo arma Chatman con lo que leyó de GitHub y del chat. No une ni despliega nada: solo cuenta cómo están las cosas.</p></section>
<p class="botones"><a class="boton suave" href="/ramas?sistema=${encodeURIComponent(s.id)}#sus-ramas">Ver sus ramas</a></p>`,
  );
}

export function paginaRamas(d: { sistemas: readonly SistemaGuardado[]; elegido?: SistemaGuardado; todas: readonly RamasDe[]; salidas: readonly Salida[]; agentes?: readonly Agente[]; de?: string; esDueno?: boolean; error?: string; ahora: Date }): string {
  const s = d.elegido;
  if (!s) return marco("Ramas", "/versiones", `<h1>Ramas</h1><section class="tarjeta"><p>Ningún negocio tiene su repositorio puesto.</p><a class="boton" href="/sistemas">Ponerlo en Negocios</a></section>`);
  const agentes = d.agentes ?? [];
  const gente: Gente = { de: (nombre) => agentes.find((a) => a.nombre === nombre), entra: entraA(agentes, d.ahora) };
  const entero = d.todas.find((x) => x.sistema === s.id)!;
  // Un responsable que ya no lleva ninguna (o una dirección vieja) no deja la pantalla vacía: se ven todas.
  const de = d.de === NADIE ? (entero.ramas.some((x) => !x.responsable) ? NADIE : "") : entero.ramas.some((x) => x.responsable === d.de) ? d.de! : "";
  const r: RamasDe = { ...entero, ramas: de ? entero.ramas.filter((x) => (de === NADIE ? !x.responsable : x.responsable === de)) : entero.ramas };
  const g = repartir(r.ramas, d.ahora);
  const sinUnir = g.esperan.length + g.robot.length + g.sinUnir.length + g.quietas.length;
  const llevo = (x: Rama): string => { const q = quienLleva(x, gente.entra); return q.clase === "se_fue" ? ` · la llevaba ${h(q.nombre)}, que ya no entra` : q.nombre ? ` · la llevó ${h(q.nombre)}` : ""; };
  const lista = (ramas: readonly Rama[]): string =>
    `<ul class="atrasos">${ramas.slice(0, MAX_UNIDAS).map((x) => `<li><strong>${h(x.titulo || x.nombre)}</strong><span class="tenue"><code>${h(x.nombre)}</code>${x.propuesta ? ` · ${fuera(`https://github.com/${s.repo}/pull/${encodeURIComponent(x.propuesta)}`, `propuesta de cambio ${h(x.propuesta)}`)}` : ""}${llevo(x)}</span></li>`).join("")}</ul>${ramas.length > MAX_UNIDAS ? `<p class="tenue">Son ${ramas.length}; se muestran ${MAX_UNIDAS}. Todas están en GitHub.</p>` : ""}`;
  const viejas = [
    g.unidas.length ? filaQueSeAbre({ nombre: cuantas(g.unidas.length, "ya unida", "ya unidas"), apoyo: "Su trabajo ya está en la principal: borrarlas no pierde nada", dentro: lista(g.unidas) }) : "",
    g.cerradas.length ? filaQueSeAbre({ nombre: cuantas(g.cerradas.length, "descartada", "descartadas"), apoyo: "Su propuesta de cambio se cerró sin unir", dentro: lista(g.cerradas) }) : "",
    g.guardadas.length ? filaQueSeAbre({ nombre: cuantas(g.guardadas.length, "copia guardada", "copias guardadas"), apoyo: "Se llaman «estable»: estas no se borran", dentro: lista(g.guardadas) }) : "",
  ].join("");
  return marco(
    "Ramas",
    "/versiones",
    `<h1>Ramas</h1>
<p class="entrada">Una rama es una copia aparte donde se trabaja sin tocar lo principal. Cuando se termina, se une. Toca un negocio para ver las suyas.</p>
${ramasDeUnVistazo({ sistemas: d.sistemas, elegido: s, todas: d.todas, ahora: d.ahora })}
<h2 class="aparte" id="sus-ramas">${h(s.nombre)}${entero.leido ? ` <span class="cuenta">${sinUnir} sin unir</span>` : ""}</h2>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${lectura(s, entero.leido, !!d.esDueno, d.ahora)}
${entero.leido ? `<p class="botones"><a class="boton" href="/ramas/estado?sistema=${encodeURIComponent(s.id)}">Copiar el estado para una sesión nueva</a></p>` : ""}
${s.repo_fallo ? `<p class="aviso">La última lectura falló: ${h(s.repo_fallo)}. Esto es lo último que se supo.</p>` : ""}
${!entero.leido ? `<section class="tarjeta"><p>Todavía no se han leído sus ramas. Se leen solas cada hora.</p></section>` : `
${escogerResponsable(s, entero.ramas, de, gente)}
${de ? `<p class="tenue guia">Solo ${de === NADIE ? "las que no tienen responsable" : `las de ${h(de)}`}: ${r.ramas.length} de ${entero.ramas.length}.</p>` : ""}
${entero.ramas.length >= MAX_RAMAS ? `<p class="aviso">Este repositorio tiene ${MAX_RAMAS} ramas o más. Chatman guarda hasta ${MAX_RAMAS}: puede haber otras que aquí no se ven.</p>` : ""}
${g.porMirar.length ? `<p class="aviso">Faltan ${cuantas(g.porMirar.length, "rama", "ramas")} por mirar: se completa en las próximas horas.</p>` : ""}
<div class="en-columnas"><div>
${seccion("Esperan unirse", "Ya las propusieron. Falta que se revisen y se unan.", g.esperan, s.repo, d.ahora, gente)}
${seccion("Con trabajo sin unir", "Se movieron hace poco y no están propuestas.", g.sinUnir, s.repo, d.ahora, gente)}
${seccion("Se quedaron quietas", "Tienen trabajo sin unir y nadie las toca hace una semana o más.", g.quietas, s.repo, d.ahora, gente)}
${seccion("De mantenimiento", "Las abre un robot de GitHub para poner al día piezas que el sistema usa de otros.", g.robot, s.repo, d.ahora, gente)}
${sinUnir || g.porMirar.length ? "" : `<section class="tarjeta"><p class="bien">${de ? "De estas, ninguna tiene trabajo sin unir." : "No hay trabajo sin unir: todo está en la principal."}</p></section>`}
</div><div>
${paraVolver(entero, d.salidas, s.repo, d.ahora)}
${viejas ? `<section class="tarjeta"><h2>Ya no están en uso</h2>${viejas}</section>` : ""}
</div></div>
<p class="tenue">Leído ${h(haceCuanto(entero.leido, d.ahora))}. Chatman solo mira: no une ni borra ramas. ${fuera(`https://github.com/${s.repo}/branches`, "Ver las ramas en GitHub")}</p>`}
${palabras()}`,
  );
}
