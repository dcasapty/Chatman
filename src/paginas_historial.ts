/** El Historial: quién tocó qué, cuándo y por qué, en todos los negocios. Pensado para leerse en el celular. */
import { ES_UNION, enlaceDe, SIN_LEER, type CambioDeRepo } from "./repos";
import { fechaCorta, hastaDonde, MAX_ARCHIVOS, type Archivo, type Candidato, type Cobertura, type DiaEnVivo } from "./historial";
import type { Explicacion } from "./mcp/historial";
import { diaDePanama } from "./chat";
import { h, marco, palabras } from "./paginas";
import type { SistemaGuardado } from "./sistemas";
import type { Sistema } from "./tipos";

export const POR_PAGINA = 30;
type Filtros = { q: string; pieza: string; sistema: string; desde: string; hasta: string; pagina: number };

export interface DatosDeHistorial {
  sistemas: readonly SistemaGuardado[];
  f: Filtros;
  /** La pieza buscada y los otros nombres que tuvo. */
  piezas: readonly string[];
  pregunta: { de: string; dia: string };
  cambios: readonly CambioDeRepo[];
  hayMas: boolean;
  primeros: readonly Candidato[];
  dia?: DiaEnVivo;
  cobertura: readonly Cobertura[];
  conocidas: readonly string[];
  comunes: ReadonlyMap<string, string[]>;
  error: string;
  ahora: Date;
}

const nombre = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
const alCambio = (sistema: string, ref: string): string => `/cambio?sistema=${encodeURIComponent(sistema)}&amp;commit=${ref.slice(0, 12)}`;
const horaDe = (iso: string): string => new Date(iso).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Panama" });
const cuantos = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
/** El título, sin las marcas que solo le sirven a GitHub. */
const limpio = (titulo: string): string => titulo.replace(/\s*\[skip ci\]\s*/gi, " ").replace(/\s*\(#\d+\)\s*$/, "").trim() || titulo;

function quienes(c: CambioDeRepo, d: Pick<DatosDeHistorial, "sistemas" | "comunes">): string {
  return [...new Set([c.sistema, ...(d.comunes.get(c.ref) ?? [])])].filter((id) => d.sistemas.some((s) => s.id === id)).map((id) => nombre(d.sistemas, id)).join(" y ");
}

function enVivo(c: CambioDeRepo, completo: boolean, ahora: Date): string {
  if (c.fuera) return `<p class="tenue">Ya no está en la rama principal.</p>`;
  if (c.en_vivo) return `<p class="bien">En vivo desde el ${h(fechaCorta(c.en_vivo, ahora))}</p>`;
  return completo ? `<p class="tenue">GitHub no anota que haya salido en vivo.</p>` : "";
}

function tarjeta(c: CambioDeRepo, d: DatosDeHistorial): string {
  const cobertura = d.cobertura.find((x) => x.sistema === c.sistema);
  const comun = (d.comunes.get(c.ref) ?? []).length > 1;
  const datos = [c.archivos >= 0 ? cuantos(c.archivos, "archivo", "archivos") : c.archivos === ES_UNION ? "unión de ramas" : "", c.autor ? `lo subió ${c.autor}` : ""].filter(Boolean);
  return `<article class="tarjeta cambio"><h3><a href="${alCambio(c.sistema, c.ref)}">${h(limpio(c.titulo))}</a></h3>
<p><strong class="bien">${h(quienes(c, d))}</strong> <span class="tenue">· ${h(horaDe(c.cuando))}</span>${datos.length ? ` <span class="tenue">· ${h(datos.join(" · "))}</span>` : ""}</p>
${comun ? `<p class="tenue">Es el mismo cambio en los dos: venía en la copia.</p>` : ""}${enVivo(c, !!cobertura?.completo && !cobertura.desplieguesSinDato, d.ahora)}</article>`;
}

/** Por día, en la hora de Panamá: el día se lee una vez y no en cada cambio. */
function porDias(cambios: readonly CambioDeRepo[], d: DatosDeHistorial): string {
  const dias = new Map<string, CambioDeRepo[]>();
  for (const c of cambios) {
    const dia = diaDePanama(new Date(c.cuando));
    dias.set(dia, [...(dias.get(dia) ?? []), c]);
  }
  const hoy = diaDePanama(d.ahora);
  const ayer = diaDePanama(new Date(d.ahora.getTime() - 86400000));
  const titulo = (dia: string): string => {
    const fecha = fechaCorta(`${dia}T17:00:00Z`, d.ahora);
    return dia === hoy ? `Hoy, ${fecha}` : dia === ayer ? `Ayer, ${fecha}` : fecha;
  };
  return [...dias].map(([dia, suyos]) => `<section class="dia-de-cambios"><h2>${h(titulo(dia))} <span class="tenue">· ${cuantos(suyos.length, "cambio", "cambios")}</span></h2>${suyos.map((c) => tarjeta(c, d)).join("\n")}</section>`).join("\n");
}

/** Los cambios que dos sistemas comparten salen una sola vez. */
function sinRepetir(cambios: readonly CambioDeRepo[]): CambioDeRepo[] {
  const vistos = new Set<string>();
  return cambios.filter((c) => !vistos.has(c.ref) && vistos.add(c.ref));
}

function seccionPrimero(d: DatosDeHistorial): string {
  const con = d.primeros.filter((p) => p.cambios.length).sort((a, b) => a.cambios[0].cuando.localeCompare(b.cambios[0].cuando));
  if (!con.length || d.f.sistema) return "";
  const linea = (p: Candidato, i: number): string => {
    const c = p.cambios[0];
    const comun = (d.comunes.get(c.ref) ?? []).length > 1;
    const lugar = comun ? "el mismo en los dos" : i === 0 ? "fue el primero" : "";
    return `<li><span class="tenue">${h(fechaCorta(c.cuando, d.ahora))}</span><span><strong>${h(nombre(d.sistemas, p.sistema))}</strong>${lugar ? ` <span class="bien">${lugar}</span>` : ""}<br><a href="${alCambio(c.sistema, c.ref)}">${h(limpio(c.titulo))}</a></span></li>`;
  };
  const sin = d.primeros.filter((p) => !p.cambios.length);
  return `<section class="tarjeta"><h2>Quién fue primero</h2><ul class="linea bitacora">${con.map(linea).join("")}${sin.map((p) => `<li><span class="tenue">—</span><span><strong>${h(nombre(d.sistemas, p.sistema))}</strong><br><span class="alerta">No se vio nada parecido.</span></span></li>`).join("")}</ul>
<p class="tenue">Se eligen por ${d.f.q ? "las palabras del título" : "la pieza"}: son parecidos por comprobar. «No se vio» no quiere decir que le falte: una entrega grande junta muchos arreglos bajo un solo título.</p></section>`;
}

function seccionDia(d: DatosDeHistorial): string {
  const opcion = (s: Sistema): string => `<option value="${h(s.id)}"${s.id === d.pregunta.de ? " selected" : ""}>${h(s.nombre)}</option>`;
  const r = d.dia;
  const salida = (x: CambioDeRepo): string => `<a href="${alCambio(x.sistema, x.commit_ref)}">${h(limpio(r!.titulos.get(x.commit_ref) ?? `versión ${x.commit_ref.slice(0, 8)}, que no está en la rama principal`))}</a>`;
  const respuesta = r
    ? `<div class="respuesta-del-dia"><h3>${h(nombre(d.sistemas, d.pregunta.de))}, ${h(fechaCorta(`${r.dia}T12:00:00Z`, d.ahora))}</h3>
<p>${r.alEmpezar ? `Al empezar el día estaba en vivo: ${salida(r.alEmpezar)} <span class="tenue">(desde el ${h(fechaCorta(r.alEmpezar.cuando, d.ahora))})</span>` : "GitHub no tiene un despliegue anterior a ese día."}</p>
${r.salieron.length ? `<p>Ese día ${r.salieron.length === 1 ? "salió" : `salieron ${r.salieron.length}`}:</p><ul class="linea">${r.salieron.map((x) => `<li><span class="tenue">${h(horaDe(x.cuando))}</span><span>${salida(x)}</span></li>`).join("")}</ul>` : `<p>Ese día no salió nada nuevo.</p>`}
${r.sinDato ? `<p class="alerta">Hay ${cuantos(r.sinDato, "despliegue", "despliegues")} de los que no se sabe cómo acabaron: pudo haber algo más nuevo.</p>` : ""}
${r.visto ? `<p class="tenue">El propio sistema decía tener la versión <code>${h(r.visto.version.slice(0, 8))}</code>.</p>` : ""}</div>`
    : "";
  return `<section class="tarjeta" id="dia"><h2>¿Qué había en vivo ese día?</h2>
<form class="filtros-de-bitacora" method="get" action="/historial#dia"><label>Negocio <select name="de">${d.sistemas.map(opcion).join("")}</select></label><label>Día <input type="date" name="dia" value="${h(d.pregunta.dia)}" required></label><button class="suave">Ver</button></form>
${respuesta}</section>`;
}

export function paginaHistorial(d: DatosDeHistorial): string {
  const { f } = d;
  const buscando = !!(f.q || f.pieza || f.sistema || f.desde || f.hasta);
  const otra = (pagina: number): string => `/historial?${new URLSearchParams(Object.entries({ ...f, pagina: String(pagina) }).filter(([, v]) => v !== "") as [string, string][])}`;
  const cambios = sinRepetir(d.cambios);
  const incompletos = d.cobertura.filter((c) => d.sistemas.some((s) => s.id === c.sistema && s.repo) && (!f.sistema || f.sistema === c.sistema) && (!c.completo || (f.pieza && c.sinArchivos)));
  return marco(
    "Historial",
    "/versiones",
    `<h1>${f.pieza ? "¿Quién tocó esta pieza?" : "Historial"}</h1>
<p class="entrada">${f.pieza ? `<strong>${h(f.pieza)}</strong>${d.piezas.length > 1 ? ` (también se llama o se llamó ${h(d.piezas.slice(1).join(", "))})` : ""}` : "Todo lo que cambió en cada negocio. Toca uno para leer por qué."}</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<form class="filtros buscar-historial" method="get" action="/historial"><label>Buscar <input type="search" name="q" value="${h(f.q)}" maxlength="80" placeholder="chofer entregas"></label><button>Buscar</button>
<details class="mas"${f.pieza || f.sistema || f.desde || f.hasta ? " open" : ""}><summary>Filtrar por negocio, pieza o fecha</summary><div class="mas-filtros"><label>Negocio <select name="sistema"><option value="">Todos</option>${d.sistemas.map((s) => `<option value="${h(s.id)}"${s.id === f.sistema ? " selected" : ""}>${h(s.nombre)}</option>`).join("")}</select></label>
<label>Pieza <input name="pieza" value="${h(f.pieza)}" maxlength="80" list="piezas" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="Todas"></label><datalist id="piezas">${d.conocidas.map((p) => `<option value="${h(p)}">`).join("")}</datalist>
<label>Desde <input type="date" name="desde" value="${h(f.desde)}"></label><label>Hasta <input type="date" name="hasta" value="${h(f.hasta)}"></label></div></details>${buscando ? `<a href="/historial">Quitar filtros</a>` : ""}</form>
${incompletos.length ? `<p class="aviso">Falta historial por leer de ${h(incompletos.map((c) => nombre(d.sistemas, c.sistema)).join(", "))}: puede haber más de lo que sale aquí. <a href="#cobertura">Ver cuánto</a></p>` : ""}
${f.pagina === 1 ? seccionPrimero(d) : ""}
${cambios.length ? porDias(cambios, d) : `<section class="tarjeta"><p>${buscando ? "No se vio ningún cambio con eso." : "Todavía no se ha leído ningún repositorio."}</p></section>`}
${f.pagina > 1 || d.hayMas ? `<p class="botones">${f.pagina > 1 ? `<a class="boton suave" href="${h(otra(f.pagina - 1))}">← Más nuevos</a>` : ""}${d.hayMas ? `<a class="boton suave" href="${h(otra(f.pagina + 1))}">Más viejos →</a>` : ""}</p>` : ""}
${seccionDia(d)}
<section class="tarjeta" id="cobertura"><h2>Hasta dónde llega</h2><ul class="linea">${d.sistemas
      .map((s) => {
        const c = d.cobertura.find((x) => x.sistema === s.id)!;
        return `<li><strong>${h(s.nombre)}</strong><span>${!s.repo ? "No tiene repositorio puesto." : h(hastaDonde(c, d.ahora))}${s.repo_fallo ? ` <span class="alerta">La última lectura falló: ${h(s.repo_fallo)}.</span>` : ""}</span></li>`;
      })
      .join("")}</ul>
<p class="tenue">«Lo subió» dice la cuenta de GitHub, y varios asistentes usan la misma. «En vivo» sale de los despliegues que GitHub anotó: no dice si salió el sistema entero o solo su asistente.</p></section>
${palabras()}`,
  );
}

export function paginaCambio(d: {
  sistema: SistemaGuardado; sistemas: readonly Sistema[]; c: CambioDeRepo; archivos: readonly Archivo[]; hayMas: boolean; comunes: ReadonlyMap<string, string[]>; porque: Explicacion; parte: number; ahora: Date;
}): string {
  const { c, sistema, porque } = d;
  const porPieza = new Map<string, Archivo[]>();
  for (const a of d.archivos) porPieza.set(a.pieza, [...(porPieza.get(a.pieza) ?? []), a]);
  const tambien = (d.comunes.get(c.ref) ?? []).filter((x) => x !== c.sistema);
  // La primera línea es el título, que ya está arriba.
  // Las firmas del final no explican nada: se quedan en GitHub.
  const lineas = (porque.texto_del_repositorio ?? "").split("\n").filter((l) => !/^(?:Co-Authored-By|Signed-off-by|Claude-Session):/i.test(l));
  const texto = (d.parte === 1 ? lineas.slice(1) : lineas).join("\n").trim();
  const pagina = (n: number): string => `${alCambio(c.sistema, c.ref)}&amp;parte=${n}`;
  return marco(
    limpio(c.titulo),
    "/versiones",
    `<p class="volver"><a href="/historial">← Historial</a></p>
<h1>${h(limpio(c.titulo))}</h1>
<p class="entrada"><strong>${h(sistema.nombre)}</strong> · ${h(fechaCorta(c.cuando, d.ahora))}${c.autor ? ` · lo subió ${h(c.autor)}` : ""}</p>
<section class="tarjeta">${enVivo(c, false, d.ahora)}${tambien.length ? `<p class="tenue">Es el mismo cambio en ${h(tambien.map((x) => nombre(d.sistemas, x)).join(", "))}: venía en la copia.</p>` : ""}
<p><a href="${h(enlaceDe(sistema.repo, c))}" target="_blank" rel="noopener">Verlo en GitHub</a>${c.propuesta ? ` · <a href="https://github.com/${h(sistema.repo)}/pull/${h(c.propuesta)}" target="_blank" rel="noopener">Su propuesta (#${h(c.propuesta)})</a>` : ""}</p></section>
<section class="tarjeta"><h2>Por qué se hizo</h2>${porque.no_se_pudo ? `<p class="alerta">${h(porque.no_se_pudo)}</p>` : texto ? `<div class="explicacion">${h(texto)}</div>` : `<p class="tenue">Quien lo hizo solo escribió el título.</p>`}
${porque.parte ? `<p class="botones">${d.parte > 1 ? `<a class="boton suave" href="${pagina(d.parte - 1)}">← Anterior</a>` : ""}<span class="tenue">Parte ${h(porque.parte)}</span>${porque.hay_mas ? `<a class="boton suave" href="${pagina(d.parte + 1)}">Seguir leyendo →</a>` : ""}</p>` : ""}</section>
<section class="tarjeta"><h2>Qué tocó</h2>${
      c.archivos === ES_UNION ? `<p class="tenue">Juntó dos ramas: lo suyo está en los cambios que juntó.</p>`
      : c.archivos === SIN_LEER ? `<p class="tenue">Todavía no se ha leído qué archivos tocó.</p>`
      : [...porPieza].map(([p, lista]) => `<details class="mas"><summary>${h(p)} <span class="tenue">· ${cuantos(lista.length, "archivo", "archivos")}</span></summary><ul class="archivos">${lista.map((a) => `<li><code>${h(a.ruta)}</code> <span class="tenue">${a.que}${a.antes ? `, antes ${h(a.antes)}` : ""}</span></li>`).join("")}</ul><p><a href="/historial?pieza=${encodeURIComponent(p)}">Historial de esta pieza</a></p></details>`).join("") || `<p class="tenue">Ningún archivo.</p>`
    }${d.hayMas ? `<p class="tenue">Tocó ${c.archivos} archivos y aquí salen 400. El resto está en GitHub.</p>` : ""}${c.archivos >= MAX_ARCHIVOS ? `<p class="tenue">GitHub enseña hasta ${MAX_ARCHIVOS}: puede haber más.</p>` : ""}</section>`,
  );
}
