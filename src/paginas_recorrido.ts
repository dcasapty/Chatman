/**
 * El recorrido de un negocio: en qué paso va cada cosa y quién la lleva. Cada cosa (un permiso, una rama, un tema) se dibuja
 * como una vía de pasos con el punto donde está; así se ve sin leer. Sin JavaScript.
 */
import { avatar } from "./avatar";
import type { Agente, Hilo } from "./chat";
import { esDeLaCasa } from "./chat";
import { h, haceCuanto, marco } from "./paginas";
import { estaCerca } from "./paginas_chat";
import { caminoDeAprobaciones, cuentasDePropuestas } from "./paginas_propuestas";
import { enCamino, type Propuesta } from "./propuestas";
import { DIAS_QUIETA, esDeRobot, quieta, type Rama } from "./ramas";
import { type Empuje, refDeRama } from "./empujes";
import { enDoce, type Ronda } from "./rondas";
import type { Sistema } from "./tipos";

/** Una cosa en su vía: los pasos, en cuál va, y si algo la frena. */
export interface Cosa {
  clase: "permiso" | "rama" | "tema";
  /** La clave con que se le pide a un agente que continúe con ella. */
  ref: string;
  titulo: string;
  ruta: string;
  de: string;
  pasos: readonly string[];
  /** El paso donde está (0 = el primero). */
  va: number;
  /** Lo que la frena, en pocas palabras. Vacío = va bien. */
  freno: string;
  cuando: string;
}
export const MAX_COSAS_POR_AGENTE = 12;
const DIAS_DE_LO_TERMINADO = 7;
const NOMBRE_DE_CLASE: Record<Cosa["clase"], string> = { permiso: "Permiso", rama: "Rama", tema: "Tema" };

export interface DatosDelRecorrido {
  sistemas: readonly Sistema[];
  negocio: Sistema;
  agentes: readonly Agente[];
  propuestas: readonly Propuesta[];
  ramas: readonly Rama[];
  temas: readonly Hilo[];
  rondas: readonly Ronda[];
  hoy: ReadonlySet<number>;
  alMomento: ReadonlySet<number>;
  ahora: Date;
  /** Solo quien manda ve «Que continúe». */
  esDueno?: boolean;
  /** El último pedido de cada cosa (clave «clase:ref»). */
  empujes?: ReadonlyMap<string, Empuje>;
  /** La última sesión de Claude que Chatman le abrió a cada agente, si la hay. */
  sesiones?: ReadonlyMap<number, string>;
  error?: string;
}

/** Con qué se pinta «Que continúe» junto a una cosa. */
interface Pide { esDueno: boolean; empujes: ReadonlyMap<string, Empuje>; gente: readonly Agente[]; volver: string; ahora: Date }

/** Debajo de una cosa: si ya se le pidió a alguien y qué contestó, y el botón para pedirlo. */
function pedido(c: Cosa, o?: Pide): string {
  if (!o) return "";
  const ultimo = o.empujes.get(`${c.clase}:${c.ref}`);
  const dicho = ultimo
    ? ultimo.contestado
      ? `<p class="cosa-pedido"><span class="punto verde" aria-hidden="true"></span> ${h(ultimo.agente)} contestó ${haceCuanto(ultimo.contestado, o.ahora)}: «${h(ultimo.respuesta)}»</p>`
      : `<p class="cosa-pedido"><span class="punto ambar" aria-hidden="true"></span> Se lo pediste a ${h(ultimo.agente)} ${haceCuanto(ultimo.creado, o.ahora)}. ${ultimo.entregado ? "Ya lo vio; no ha contestado." : "Todavía no lo ha visto."}</p>`
    : "";
  const terminada = c.va === c.pasos.length - 1;
  const esTuya = c.freno === "Espera tu sí" || c.freno === "Lo dejaste para después";
  if (!o.esDueno || terminada || esTuya || (ultimo && !ultimo.contestado)) return dicho;
  const ocultos = `<input type="hidden" name="clase" value="${c.clase}"><input type="hidden" name="ref" value="${h(c.ref)}"><input type="hidden" name="volver" value="${h(o.volver)}">`;
  const suyo = o.gente.find((a) => a.nombre === c.de);
  const boton = suyo
    ? `<form class="cosa-pide" method="post" action="/continuar">${ocultos}<button class="suave chico">Que continúe ${h(suyo.nombre)}</button></form>`
    : o.gente.length
      ? `<details class="cosa-pide"><summary>Pedírselo a alguien</summary><form method="post" action="/continuar">${ocultos}<label>¿A quién? <select name="agente">${o.gente.map((a) => `<option value="${h(a.nombre)}">${h(a.nombre)}</option>`).join("")}</select></label><button class="suave chico">Que continúe</button></form></details>`
      : "";
  return dicho + boton;
}

/** Todo lo que está en marcha en ese negocio, y lo terminado en los últimos días. Lo más nuevo primero. */
export function cosasDe(d: Pick<DatosDelRecorrido, "negocio" | "propuestas" | "ramas" | "temas" | "ahora">): Cosa[] {
  const reciente = new Date(d.ahora.getTime() - DIAS_DE_LO_TERMINADO * 86400000).toISOString();
  const cosas: Cosa[] = [];
  for (const p of d.propuestas) {
    if ((p.negocio || p.autor_sistema) !== d.negocio.id || p.estado === "no") continue;
    const hecha = p.salio === "bien";
    if (hecha && (p.hecho ?? "") < reciente) continue;
    cosas.push({
      clase: "permiso", ref: String(p.id), titulo: p.titulo, ruta: `/propuestas?ver=${p.estado === "espera" || p.estado === "despues" ? "" : enCamino(p) ? "camino" : "decididas"}#propuesta-${p.id}`.replace("?ver=#", "#"), de: p.autor,
      pasos: ["Pedido", "Aprobado", "Hecho"], va: hecha ? 2 : p.estado === "si" ? 1 : 0,
      freno: p.estado === "espera" ? "Espera tu sí" : p.estado === "despues" ? "Lo dejaste para después" : p.estado === "otro" && p.salio !== "bien" ? "Contestaste otra cosa" : p.salio === "mal" ? "No ha salido" : "", cuando: p.hecho || p.decidido || p.creado,
    });
  }
  for (const r of d.ramas) {
    if (esDeRobot(r.nombre) || !["siguio", "suelta", "espera", "unida"].includes(r.estado)) continue;
    if (r.estado === "unida" && r.cuando < reciente) continue;
    const dias = r.cuando ? Math.floor((d.ahora.getTime() - Date.parse(r.cuando)) / 86400000) : 0;
    cosas.push({
      clase: "rama", ref: refDeRama(d.negocio.id, r.nombre), titulo: r.titulo || r.nombre, ruta: `/ramas?sistema=${encodeURIComponent(d.negocio.id)}#sus-ramas`, de: r.responsable,
      pasos: ["En trabajo", "Espera unirse", "Unida"], va: r.estado === "unida" ? 2 : r.estado === "espera" ? 1 : 0,
      freno: r.estado === "unida" ? "" : r.choca ? "Choca con lo principal" : r.pruebas === "mal" ? "Sus pruebas fallan" : quieta(r, d.ahora) && dias >= DIAS_QUIETA ? `Quieta hace ${dias} días` : "", cuando: r.cuando,
    });
  }
  for (const t of d.temas) {
    if (t.para !== d.negocio.id || !["tomado", "resuelto"].includes(t.estado)) continue;
    cosas.push({
      clase: "tema", ref: String(t.id), titulo: t.titulo, ruta: `/chat/hilo?id=${t.id}`, de: t.estado === "tomado" ? t.tomado_por : t.resuelto_por,
      pasos: ["Abierto", "Lo trabajan", "Resuelto", "Comprobado"], va: t.estado === "tomado" ? 1 : 2, freno: t.estado === "resuelto" ? "Falta que otro lo compruebe" : "", cuando: t.actualizado,
    });
  }
  return cosas.sort((a, b) => b.cuando.localeCompare(a.cuando));
}

/** La vía: un punto por paso; los ya pasados llenos, el de ahora marcado. Debajo, el nombre del paso de ahora (y el freno). */
function via(c: Cosa): string {
  const fin = c.va === c.pasos.length - 1;
  return `<span class="via${c.freno ? " frenada" : ""}${fin ? " llego" : ""}" role="img" aria-label="Paso ${c.va + 1} de ${c.pasos.length}: ${h(c.pasos[c.va])}${c.freno ? `. ${h(c.freno)}` : ""}">${c.pasos.map((p, i) => `<i class="${i < c.va ? "pasado" : i === c.va ? "aqui" : ""}"><b>${h(p)}</b></i>`).join("")}</span>`;
}

function fila(c: Cosa, o?: Pide): string {
  return `<li><a class="cosa" href="${c.ruta}"><span class="cosa-nombre"><small>${NOMBRE_DE_CLASE[c.clase]}</small><strong>${h(c.titulo)}</strong></span>${via(c)}${c.freno ? `<span class="cosa-freno"><span class="punto ambar" aria-hidden="true"></span> ${h(c.freno)}</span>` : ""}</a>${pedido(c, o)}</li>`;
}

/** El estado de lo que se mira en el mapa: un negocio (qué lleva cada agente ahí) o un agente (qué lleva en cada negocio). */
export function estadoDelMapa(d: { mira: string; en: string; sistemas: readonly Sistema[]; agentes: readonly Agente[]; propuestas: readonly Propuesta[]; ramas: ReadonlyMap<string, readonly Rama[]>; temas: readonly Hilo[]; ahora: Date }): string {
  if (!d.mira) return "";
  const de = (s: Sistema): Cosa[] => cosasDe({ negocio: s, propuestas: d.propuestas, ramas: d.ramas.get(s.id) ?? [], temas: d.temas, ahora: d.ahora });
  const cuenta = (cosas: readonly Cosa[]): string => {
    const frenadas = cosas.filter((c) => c.freno).length;
    const llegaron = cosas.filter((c) => c.va === c.pasos.length - 1).length;
    return `${cosas.length - llegaron} en marcha${frenadas ? ` · <span class="cosa-freno">${frenadas} con freno</span>` : ""}${llegaron ? ` · ${llegaron} ${llegaron === 1 ? "terminada" : "terminadas"}` : ""}`;
  };
  const grupo = (titulo: string, cosas: readonly Cosa[]): string => (cosas.length ? `<h3>${titulo} <span class="tenue">${cuenta(cosas)}</span></h3><ul class="cosas">${cosas.slice(0, MAX_EN_EL_MAPA).map((x) => fila(x)).join("")}</ul>${cosas.length > MAX_EN_EL_MAPA ? `<p class="tenue">Y ${cosas.length - MAX_EN_EL_MAPA} más, en su recorrido.</p>` : ""}` : "");
  const cerrar = `<a class="boton suave chico" href="${d.en}#mapa">Quitar</a>`;
  const agente = /^agente-(\d+)$/.exec(d.mira);
  if (agente) {
    const a = d.agentes.find((x) => x.id === Number(agente[1]));
    if (!a) return "";
    const partes = d.sistemas.filter((s) => esDeLaCasa(a, s.id)).map((s) => ({ s, cosas: de(s).filter((c) => c.de === a.nombre) }));
    const con = partes.filter((p) => p.cosas.length);
    return `<section class="mapa-estado" aria-label="Estado de ${h(a.nombre)}"><div class="mapa-estado-cabeza"><h2>${h(a.nombre)}</h2>${cerrar}</div>
<p class="tenue">Trabaja en ${partes.map((p) => `<a href="/recorrido?negocio=${encodeURIComponent(p.s.id)}">${h(p.s.nombre)}</a>`).join(", ") || "ningún negocio"}.</p>
${con.length ? con.map((p) => grupo(h(p.s.nombre), p.cosas)).join("") : `<p class="tenue">No lleva nada en marcha a su nombre.</p>`}
<p class="botones"><a class="boton suave" href="/agentes#agente-${a.id}">Su ficha</a></p></section>`;
  }
  const s = d.sistemas.find((x) => x.id === d.mira);
  if (!s) return "";
  const cosas = de(s);
  const gente = d.agentes.filter((a) => a.activo && esDeLaCasa(a, s.id));
  const nombres = new Set(gente.map((a) => a.nombre));
  const sueltas = cosas.filter((c) => !nombres.has(c.de));
  return `<section class="mapa-estado" aria-label="Estado de ${h(s.nombre)}"><div class="mapa-estado-cabeza"><h2>${h(s.nombre)}</h2>${cerrar}</div>
<p class="tenue">${cosas.length ? cuenta(cosas) : "Nada en marcha ahora."}</p>
${gente.map((a) => grupo(h(a.nombre), cosas.filter((c) => c.de === a.nombre))).join("")}${grupo("Sin responsable", sueltas)}
<p class="botones"><a class="boton" href="/recorrido?negocio=${encodeURIComponent(s.id)}">Ver su recorrido completo</a> <a class="boton suave" href="/chat?sala=${encodeURIComponent(s.id)}">Abrir su chat</a></p></section>`;
}
const MAX_EN_EL_MAPA = 4;

export function paginaRecorrido(d: DatosDelRecorrido): string {
  const s = d.negocio;
  const cosas = cosasDe(d);
  const gente = d.agentes.filter((a) => a.activo && esDeLaCasa(a, s.id)).sort((a, b) => Number(b.sistema === s.id) - Number(a.sistema === s.id) || b.ultimo_uso.localeCompare(a.ultimo_uso));
  const nombres = new Set(gente.map((a) => a.nombre));
  const sueltas = cosas.filter((c) => !nombres.has(c.de));
  const suyas = d.propuestas.filter((p) => (p.negocio || p.autor_sistema) === s.id);
  const pide: Pide = { esDueno: !!d.esDueno, empujes: d.empujes ?? new Map(), gente, volver: `/recorrido?negocio=${encodeURIComponent(s.id)}`, ahora: d.ahora };
  const sesion = (a: Agente): string => (d.esDueno && d.sesiones?.get(a.id) ? ` · <a href="${h(d.sesiones.get(a.id)!)}" target="_blank" rel="noopener noreferrer">Abrir su última sesión</a>` : "");
  const deAgente = (a: Agente): string => {
    const lleva = cosas.filter((c) => c.de === a.nombre);
    const ronda = d.rondas.filter((r) => r.agente_id === a.id && r.sistema === s.id).map((r) => enDoce(r.hora));
    const estado = estaCerca(a, d.ahora) ? `<span class="punto verde" aria-hidden="true"></span> Aquí ahora` : d.hoy.has(a.id) ? `<span class="punto verde" aria-hidden="true"></span> Vino hoy` : `<span class="punto gris" aria-hidden="true"></span> ${a.ultimo_uso ? `Vino ${haceCuanto(a.ultimo_uso, d.ahora)}` : "No ha venido"}`;
    return `<section class="tarjeta de-agente" id="de-${a.id}"><div class="ficha">${avatar(a.nombre, a)}<p><strong class="quien">${h(a.nombre)}</strong>${a.sistema === s.id ? "" : ` <span class="tenue">· invitado</span>`}${d.alMomento.has(a.id) ? ` <span class="tenue">· se le despierta al momento</span>` : ""}<br><span class="tenue">${estado}${ronda.length ? ` · le toca aquí a las ${ronda.join(" y ")}` : ""}${sesion(a)}</span></p></div>
${lleva.length ? `<ul class="cosas">${lleva.slice(0, MAX_COSAS_POR_AGENTE).map((x) => fila(x, pide)).join("")}</ul>${lleva.length > MAX_COSAS_POR_AGENTE ? `<p class="tenue">Y ${lleva.length - MAX_COSAS_POR_AGENTE} más. <a href="/ramas?sistema=${encodeURIComponent(s.id)}">Ver todas sus ramas</a></p>` : ""}` : `<p class="tenue">No lleva nada en marcha aquí.</p>`}</section>`;
  };
  return marco(
    "Recorrido",
    "/",
    `<p class="volver"><a href="/">← Inicio</a></p>
<h1>${h(s.nombre)}</h1>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<div class="salas enteras" role="navigation" aria-label="Cambiar de negocio">${d.sistemas.map((x) => `<a class="boton${x.id === s.id ? "" : " suave"}" href="/recorrido?negocio=${encodeURIComponent(x.id)}"${x.id === s.id ? ' aria-current="true"' : ""}>${h(x.nombre)}</a>`).join("")}</div>
${caminoDeAprobaciones(cuentasDePropuestas(suyas), "ninguno", true)}
<ul class="via-claves" aria-label="Cómo se lee cada vía"><li><span class="via" aria-hidden="true"><i class="pasado"></i><i class="aqui"></i><i></i></span> El punto grande es dónde va</li><li><span class="punto ambar" aria-hidden="true"></span> Algo la frena</li></ul>
${gente.length ? gente.map(deAgente).join("\n") : `<p class="nadie-espera">Este negocio todavía no tiene agentes. Se le invitan en <a href="/participan">Quién participa</a>.</p>`}
${sueltas.length ? `<section class="tarjeta de-agente"><h2>Sin responsable</h2><p class="tenue">Nadie de este equipo dijo que las lleva.</p><ul class="cosas">${sueltas.slice(0, MAX_COSAS_POR_AGENTE).map((x) => fila(x, pide)).join("")}</ul>${sueltas.length > MAX_COSAS_POR_AGENTE ? `<p class="tenue">Y ${sueltas.length - MAX_COSAS_POR_AGENTE} más. <a href="/ramas?sistema=${encodeURIComponent(s.id)}">Ver todas sus ramas</a></p>` : ""}</section>` : ""}
<p class="botones"><a class="boton suave" href="/chat?sala=${encodeURIComponent(s.id)}">Abrir su chat</a> <a class="boton suave" href="/ramas?sistema=${encodeURIComponent(s.id)}">Sus ramas</a> <a class="boton suave" href="/rondas#plan-${h(s.id)}">Su plan de trabajo</a></p>`,
  );
}
