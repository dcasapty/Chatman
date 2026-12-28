/** La pantalla de Versiones: qué hay en vivo, qué espera despliegue y quién va atrás. */
import { dosMiradas, filaQueSeAbre, finDeLoNuevo, h, haceCuanto, loQueHayDeNuevo, marco, NUEVO, palabras } from "./paginas";
import { loNuevo } from "./leido";
import { CLASES_DE_CAMBIO, enlaceDe, type CambioDeRepo, type ClaseDeCambio } from "./repos";
import { repartir, type RamasDe } from "./ramas";
import type { SistemaGuardado } from "./sistemas";
import type { Sistema } from "./tipos";
import type { Suceso, VersionDeSistema } from "./versiones";

const corto = (commit: string): string => `<code>${h(commit.slice(0, 8) || "desconocido")}</code>`;

function signo(n: number, uno: string, varios: string): string {
  return n ? `${n > 0 ? "+" : "−"}${Math.abs(n)} ${Math.abs(n) === 1 ? uno : varios}` : "";
}

function titular(v: VersionDeSistema, ahora: Date): string {
  if (v.estado === "sin_ficha") return `<p class="estado-version tenue">Todavía no ha mandado su ficha.</p>`;
  if (v.estado === "al_dia") return `<p class="estado-version bien">Lo último que mandó ya está en vivo.</p>`;
  if (v.estado === "por_desplegar") {
    const cuantas = v.fichasEnEspera > 1 ? `${v.fichasEnEspera} cambios` : "Un cambio";
    const desde = v.esperaDesde ? ` desde ${h(haceCuanto(v.esperaDesde, ahora))}` : "";
    return `<p class="estado-version alerta">${cuantas} sin desplegar${desde}.</p>`;
  }
  return `<p class="estado-version tenue">No se sabe qué hay en vivo: ${v.sistema.salud_url ? "el sistema no respondió con su versión" : "este sistema no tiene dirección de salud"}.</p>`;
}

const MAX_ATRASOS = 6;

/** Lo que su propio reporte y su salud dicen de un negocio. Va dentro de su fila, sin otro desplegable adentro. */
function loReportado(v: VersionDeSistema, nombreDe: (id: string) => string, ahora: Date): string {
  const salud: string[] = [];
  if (v.saludEstado && v.saludEstado !== "ok") salud.push(`<strong class="alerta">responde «${h(v.saludEstado)}»</strong>`);
  if (v.baseAlDia) salud.push(v.baseAlDia === "true" ? "base al día" : `<strong class="alerta">base sin actualizar</strong>`);
  if (v.humo) salud.push(v.humo === "ok" ? "prueba de arranque bien" : `<strong class="alerta">prueba de arranque: ${h(v.humo)}</strong>`);
  const vivo = v.vivo
    ? `<p class="dato"><span class="rotulo">En vivo</span>${corto(v.vivo)}${v.vivoDesde ? ` · visto por primera vez ${h(haceCuanto(v.vivoDesde, ahora))}` : ""}${salud.length ? ` · ${salud.join(" · ")}` : ""}</p>`
    : v.estado === "sin_ficha" ? "" : `<p class="dato"><span class="rotulo">En vivo</span>sin dato${v.saludLeida ? ` <span class="tenue">(se intentó ${h(haceCuanto(v.saludLeida, ahora))})</span>` : ""}</p>`;
  const principal = v.principal
    ? `<p class="dato"><span class="rotulo">Recibido</span>${corto(v.principal)} · rama <code>${h(v.rama || "desconocida")}</code> · llegó ${h(haceCuanto(v.fichaLlego, ahora))}</p>`
    : "";
  const entera = `/matriz?estado=atrasada&amp;sistema=${encodeURIComponent(v.sistema.id)}`;
  const atrasos = v.atrasos.length
    ? `<p class="dato"><strong class="alerta">${v.atrasos.length}</strong> ${v.atrasos.length === 1 ? "módulo va" : "módulos van"} atrás de otro negocio:</p>
<ul class="atrasos">${v.atrasos
        .slice(0, MAX_ATRASOS)
        .map((a) => `<li><a href="/elemento?tipo=modulo&amp;nombre=${encodeURIComponent(a.modulo)}">${h(a.modulo)}</a><span class="tenue">aquí ${h(a.aqui || "sin versión")} → ${h(a.mayor)} en ${h(a.quienes.map(nombreDe).join(", "))}</span></li>`)
        .join("")}</ul>${v.atrasos.length > MAX_ATRASOS ? `<p class="dato"><a href="${entera}">Ver los ${v.atrasos.length} en Comparar →</a></p>` : ""}`
    : v.estado === "sin_ficha" ? "" : `<p class="dato"><span class="punto verde" aria-hidden="true"></span>Ningún módulo va atrás de sus hermanas.</p>`;
  return `${titular(v, ahora)}
${vivo}
${principal}
${atrasos}`;
}

function suceso(s: Suceso, nombreDe: (id: string) => string, ahora: Date): string {
  const cambio = s.cambio ? [signo(s.cambio.modulos, "módulo", "módulos"), signo(s.cambio.herramientas, "herramienta", "herramientas"), signo(s.cambio.pruebas, "archivo de prueba", "archivos de prueba")].filter(Boolean).join(", ") : "";
  const que = s.clase === "despliegue" ? `<strong class="bien">Se desplegó</strong> ${corto(s.commit)}` : `Mandó su ficha con ${corto(s.commit)}${cambio ? ` <span class="tenue">(${h(cambio)})</span>` : ""}`;
  return `<li><span class="tenue">${h(haceCuanto(s.cuando, ahora))}</span><span><strong>${h(nombreDe(s.sistema))}</strong> · ${que}</span></li>`;
}

/** Lo de un repositorio, resumido. */
export interface ResumenDeRepo {
  sistema: SistemaGuardado;
  commit?: CambioDeRepo;
  /** El último despliegue a producción que salió bien. */
  despliegue?: CambioDeRepo;
  /** El último intento de publicar a producción, solo si falló: lo que está en vivo sigue siendo lo de antes. */
  fallo?: CambioDeRepo;
  propuestas: number;
  issues: number;
}

const NOMBRE_DE_CLASE: Record<ClaseDeCambio, [uno: string, varios: string]> = { commit: ["Cambio", "Cambios"], propuesta: ["Propuesta de cambio", "Propuestas de cambio"], issue: ["Pendiente", "Pendientes"], despliegue: ["Despliegue", "Despliegues"] };
const COMO_VA: Record<string, [string, string]> = {
  abierta: ["alerta", "abierta"], borrador: ["tenue", "en borrador"], unida: ["bien", "unida"], cerrada: ["tenue", "cerrada sin unir"], abierto: ["alerta", "abierto"], cerrado: ["bien", "cerrado"],
  bien: ["bien", "salió bien"], fallo: ["alerta", "falló"], en_curso: ["tenue", "sin resultado todavía"],
};
const fuera = (ruta: string, texto: string): string => `<a href="${h(ruta)}" target="_blank" rel="noopener">${texto}</a>`;

function lineaDeRamas(r: RamasDe | undefined, ahora: Date): string {
  if (!r?.leido) return "";
  const g = repartir(r.ramas, ahora);
  const n = g.esperan.length + g.robot.length + g.sinUnir.length + g.quietas.length;
  return `<p class="dato"><a href="/ramas?sistema=${encodeURIComponent(r.sistema)}">${n === 1 ? "1 rama sin unir" : `${n} ramas sin unir`}</a>${g.quietas.length ? ` · <span class="alerta">${g.quietas.length} ${g.quietas.length === 1 ? "quieta" : "quietas"}</span>` : ""}</p>`;
}

const sinMarcas = (titulo: string): string => titulo.replace(/\s*\[skip ci\]\s*/gi, " ").trim();
const faltaPublicar = (r: ResumenDeRepo): boolean => !!r.commit && !!r.despliegue && r.commit.ref !== r.despliegue.commit_ref;

/** Cómo va un negocio, en dos o tres palabras. Lo que falla se dice aquí, a la vista: adentro de la fila nadie lo vería. */
type ComoVa = "falla" | "por_publicar" | "al_dia" | "sin_dato";
function comoVa(r: ResumenDeRepo, v: VersionDeSistema | undefined): [ComoVa, string] {
  if (!r.sistema.repo) return ["falla", "Falta su repositorio"];
  if (v?.saludEstado && v.saludEstado !== "ok") return ["falla", "No responde bien"];
  if (v?.baseAlDia && v.baseAlDia !== "true") return ["falla", "Base sin actualizar"];
  if (v?.humo && v.humo !== "ok") return ["falla", "Falló su prueba"];
  if (r.fallo) return ["falla", "Falló al publicar"];
  if (r.sistema.repo_fallo) return ["falla", "No se pudo leer"];
  if (faltaPublicar(r) || v?.estado === "por_desplegar") return ["por_publicar", "Cambios sin publicar"];
  if ((r.commit && r.despliegue) || v?.estado === "al_dia") return ["al_dia", "Al día"];
  return ["sin_dato", "Sin dato"];
}

function filaDeNegocio(r: ResumenDeRepo, v: VersionDeSistema | undefined, ramas: RamasDe | undefined, nombreDe: (id: string) => string, ahora: Date): string {
  const { sistema: s, commit, despliegue, fallo } = r;
  const [va, dice] = comoVa(r, v);
  const base = `https://github.com/${s.repo}`;
  const deGithub = !s.repo
    ? `<p class="alerta">Falta su repositorio.</p><p class="dato"><a href="/sistemas">Ponerlo en Negocios</a></p>`
    : `${commit ? `<p class="dato"><span class="rotulo">Último cambio</span>${fuera(enlaceDe(s.repo, commit), h(sinMarcas(commit.titulo)))} <span class="tenue">${h(haceCuanto(commit.cuando, ahora))}</span></p>` : ""}
${despliegue ? `<p class="dato"><span class="rotulo">En producción</span>${fuera(enlaceDe(s.repo, despliegue), corto(despliegue.commit_ref))} <span class="tenue">${h(haceCuanto(despliegue.cuando, ahora))}</span></p>` : s.repo_leido ? `<p class="dato"><span class="rotulo">En producción</span><span class="tenue">sin despliegues a la vista</span></p>` : ""}
${fallo ? `<p class="estado-version alerta">El último intento de publicar falló ${h(haceCuanto(fallo.cuando, ahora))}. ${fuera(enlaceDe(s.repo, fallo), "Ver ese cambio")}</p>` : ""}
${faltaPublicar(r) ? `<p class="estado-version alerta">Hay cambios sin desplegar. ${fuera(`${base}/compare/${despliegue!.commit_ref}...${commit!.ref}`, "Ver cuáles")}</p>` : commit && despliegue ? `<p class="estado-version bien">Producción tiene lo último.</p>` : ""}
${s.repo_leido ? `<p class="dato">${fuera(`${base}/pulls`, `${r.propuestas} ${r.propuestas === 1 ? "propuesta de cambio abierta" : "propuestas de cambio abiertas"}`)} · ${fuera(`${base}/issues`, `${r.issues} ${r.issues === 1 ? "pendiente abierto" : "pendientes abiertos"}`)}</p>` : ""}
${lineaDeRamas(ramas, ahora)}
<p class="dato tenue">${s.repo_leido ? `Leído ${h(haceCuanto(s.repo_leido, ahora))}` : "Todavía no se ha leído su repositorio"}${s.repo_fallo ? ` · <span class="alerta">la última lectura falló: ${h(s.repo_fallo)}</span>` : ""} · ${fuera(base, "abrir en GitHub")}</p>`;
  return filaQueSeAbre({
    id: `version-${h(s.id)}`,
    nombre: h(s.nombre),
    apoyo: commit ? `${h(sinMarcas(commit.titulo))} · ${h(haceCuanto(commit.cuando, ahora))}` : "Todavía no se ven sus cambios",
    estado: `<span class="chip ${va === "al_dia" ? "e-comprobado" : va === "sin_dato" ? "" : "g-alta"}">${dice}</span>`,
    dentro: `${deGithub}${v ? `<h3>Lo que reporta el propio sistema</h3>${loReportado(v, nombreDe, ahora)}` : ""}`,
  });
}

/** Cuántos cambios salen de entrada; el resto espera plegado, y nada de lo plegado se da por visto. */
const DE_ENTRADA = 12;

function seccionBitacora(d: DatosDeVersiones, nombreDe: (id: string) => string): string {
  const repo = new Map(d.repos.map((r) => [r.sistema.id, r.sistema.repo]));
  const visibles = d.bitacora.filter((c) => repo.get(c.sistema));
  const nuevo = loNuevo(visibles, (c) => c.llego ?? "", d.visto, d.ahora);
  const entera = !d.sistema && !d.clase;
  const ultimo = visibles.filter(nuevo.es).at(-1);
  const linea = (c: CambioDeRepo): string => {
    const [clase, dice] = COMO_VA[c.estado] ?? ["", ""];
    const que = c.clase === "despliegue" ? `Despliegue en ${h(c.titulo)}, ${corto(c.commit_ref)}` : h(sinMarcas(c.titulo));
    return `<li${entera && c === ultimo ? finDeLoNuevo("versiones", nuevo.hasta) : ""}><span class="tenue">${h(haceCuanto(c.cuando, d.ahora))}</span><span>${nuevo.es(c) ? `${NUEVO} ` : ""}<strong>${h(nombreDe(c.sistema))}</strong> <span class="tenue">· ${NOMBRE_DE_CLASE[c.clase][0]}${c.clase === "propuesta" || c.clase === "issue" ? ` ${h(c.ref)}` : ""}</span>${dice ? ` <span class="${clase}">${dice}</span>` : ""}<br>${fuera(enlaceDe(repo.get(c.sistema)!, c), que)}</span></li>`;
  };
  const plegados = visibles.slice(DE_ENTRADA);
  const nuevosPlegados = plegados.filter(nuevo.es).length;
  const opcion = (v: string, n: string, actual: string): string => `<option value="${h(v)}"${v === actual ? " selected" : ""}>${h(n)}</option>`;
  return `<section class="tarjeta" id="bitacora"><h2${entera && !ultimo && nuevo.hasta ? finDeLoNuevo("versiones", nuevo.hasta) : ""}>Bitácora</h2>
${loQueHayDeNuevo(nuevo.cuantos, "cambio que no habías visto", "cambios que no habías visto", d.hayMasBitacora && nuevo.cuantos === visibles.length)}
<form class="filtros-de-bitacora" method="get" action="/versiones#bitacora"><label>Negocio <select name="sistema">${opcion("", "Todos", d.sistema)}${d.sistemas.map((s) => opcion(s.id, s.nombre, d.sistema)).join("")}</select></label>
<label>Qué <select name="clase">${opcion("", "Todo", d.clase)}${CLASES_DE_CAMBIO.map((c) => opcion(c, NOMBRE_DE_CLASE[c][1], d.clase)).join("")}</select></label><button class="suave">Ver</button></form>
${visibles.length ? `<ul class="linea bitacora">${visibles.slice(0, DE_ENTRADA).map(linea).join("")}</ul>${plegados.length ? `<details class="mas"><summary>Ver ${plegados.length} más${nuevosPlegados ? ` <span class="alerta">· ${nuevosPlegados} ${nuevosPlegados === 1 ? "nuevo" : "nuevos"}</span>` : ""}</summary><ul class="linea bitacora">${plegados.map(linea).join("")}</ul></details>` : ""}${d.hayMasBitacora ? `<p class="tenue">Hay más: aquí salen los ${visibles.length} más recientes. Lo más viejo está en el <a href="/historial">Historial</a>.</p>` : ""}` : `<p class="tenue">Nada todavía con ese filtro.</p>`}
</section>`;
}

interface DatosDeVersiones {
  /** Hasta qué fecha vio la bitácora quien mira. */
  visto?: string;
  versiones: readonly VersionDeSistema[]; sucesos: readonly Suceso[]; hayMas: boolean; sistemas: readonly Sistema[]; ahora: Date;
  ramas: readonly RamasDe[]; repos: readonly ResumenDeRepo[]; bitacora: readonly CambioDeRepo[]; hayMasBitacora: boolean; sistema: string; clase: ClaseDeCambio | ""; esDueno: boolean; error?: string;
}

export function paginaVersiones(d: DatosDeVersiones): string {
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const de = (id: string): VersionDeSistema | undefined => d.versiones.find((v) => v.sistema.id === id);
  const estados = d.repos.map((r) => comoVa(r, de(r.sistema.id))[0]);
  const cuantos = (e: ComoVa): number => estados.filter((x) => x === e).length;
  const atras = d.versiones.filter((v) => v.atrasos.length).length;
  const cifra = (n: number, texto: string, llama = true): string => (n ? `<span${llama ? ' class="alerta"' : ""}><strong>${n}</strong> ${texto}</span>` : "");
  const negocios = d.repos.length
    ? `<p class="tarjeta franja">${cifra(cuantos("falla"), "con algo por arreglar")}${cifra(cuantos("por_publicar"), "con cambios sin publicar")}${cifra(atras, "con módulos atrás")}<span><strong>${cuantos("al_dia")}</strong> al día</span></p>
${d.repos.map((r) => filaDeNegocio(r, de(r.sistema.id), d.ramas.find((x) => x.sistema === r.sistema.id), nombreDe, d.ahora)).join("\n")}
${d.esDueno && d.repos.some((r) => r.sistema.repo) ? `<form class="botones" method="post" action="/versiones/leer"><button class="suave">Leer los repositorios ahora</button></form>` : ""}`
    : `<section class="tarjeta"><p>Todavía no hay negocios.</p><a class="boton" href="/sistemas">Sumar un negocio</a></section>`;
  return marco(
    "Versiones",
    "/versiones",
    `<h1>Versiones</h1>
${dosMiradas("versiones")}
<p class="botones"><a class="boton suave" href="/ramas">Ramas</a><a class="boton suave" href="/historial">Historial</a></p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<p class="entrada">Toca un negocio para ver qué tiene en vivo. Se lee solo, una vez por hora.</p>
${negocios}
${seccionBitacora(d, nombreDe)}
<details class="tarjeta nuevo"><summary>Reportes y despliegues, uno por uno</summary>
${d.sucesos.length ? `<ul class="linea">${d.sucesos.map((s) => suceso(s, nombreDe, d.ahora)).join("")}</ul>${d.hayMas ? `<p class="tenue">Hay más: aquí salen los 60 más recientes.</p>` : ""}` : `<p class="tenue">Nada todavía. Aparece cuando un negocio manda su reporte o Chatman ve un despliegue.</p>`}
</details>
<details class="tarjeta nuevo"><summary>Cómo leer esta pantalla</summary>
<ul><li><strong>En vivo</strong> lo dice el propio sistema; Chatman le pregunta una vez por hora. «Visto por primera vez» es cuándo Chatman lo notó, no la hora exacta del despliegue.</li>
<li><strong>Recibido</strong> es el último cambio que mandó su ficha, y de qué rama salió. Lo normal es que sea la principal (<code>main</code>).</li>
<li><strong>Va atrás</strong> quiere decir que una hermana tiene ese mismo módulo con un número de versión mayor. Que vaya atrás no obliga a traerlo: lo decides tú.</li>
<li><strong>Bitácora</strong> trae los títulos que cada quien puso en GitHub. Lo que un cambio hace de verdad se ve abriendo su enlace.</li>
<li><strong>En producción</strong> es el último despliegue que GitHub dio por bueno. Puede ser del sistema entero o solo de su asistente: GitHub no los separa.</li>
<li>Chatman <strong>no despliega ni cambia</strong> nada: solo lee y muestra.</li></ul>
</details>
${palabras()}`,
  );
}
