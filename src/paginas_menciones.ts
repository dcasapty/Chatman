/** Cómo se ven las menciones y lo que se trae a colisión, y el selector para ponerlas con el dedo (sin JavaScript). */
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import { claseDe } from "./media";
import { claveDe, codigoDe, reconocer, referencias, type FilaDeMencion, type Mencionable, type MencionPendiente, type Traido } from "./menciones";
import { h, haceCuanto } from "./paginas";

export interface Elegibles {
  directorio: readonly Mencionable[];
  recientes: { capturas: ReadonlyArray<{ id: number; nombre: string; tipo: string; hilo: number }>; temas: ReadonlyArray<{ id: number; titulo: string }> };
}

const literal = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MAX_TARJETAS = 6;

/** El texto con sus menciones (con el nombre de hoy) y sus números como enlaces. Todo lo demás, escapado. */
export function cuerpo(texto: string, menciones: readonly FilaDeMencion[], traidos: ReadonlyMap<string, Traido>): string {
  const trozos: Array<{ desde: number; hasta: number; html: string }> = [];
  if (menciones.length) {
    const porEscrito = new Map(menciones.map((m) => [m.escrito, m]));
    const formas = [...porEscrito.keys()].sort((a, b) => b.length - a.length).map(literal);
    for (const m of texto.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_.@/+-])@(${formas.join("|")})(?![\\p{L}\\p{N}_])`, "gu"))) {
      const fila = porEscrito.get(m[1])!;
      const visto = `@${h(fila.nombre)}`;
      trozos.push({
        desde: m.index, hasta: m.index + m[0].length,
        html: fila.clase === "agente" ? `<a class="mencion" href="/chat?de=${encodeURIComponent(fila.nombre)}">${visto}</a>` : `<span class="mencion${fila.clase === "persona" ? " humano" : ""}">${visto}</span>`,
      });
    }
  }
  for (const r of referencias(texto)) {
    const t = traidos.get(claveDe(r));
    const escrito = h(texto.slice(r.desde, r.hasta));
    if (t) trozos.push({ desde: r.desde, hasta: r.hasta, html: `<a class="trae" href="${h(t.ruta)}" title="${h(t.titulo)}">${escrito}</a>` });
    else if (!r.suelta) trozos.push({ desde: r.desde, hasta: r.hasta, html: `<span class="rota" title="Ese número no existe">${escrito} (no existe)</span>` });
  }
  let salida = "";
  let i = 0;
  for (const t of trozos.sort((a, b) => a.desde - b.desde)) {
    if (t.desde < i) continue;
    salida += h(texto.slice(i, t.desde)) + t.html;
    i = t.hasta;
  }
  return salida + h(texto.slice(i));
}

const NOMBRE = { tema: "Tema", mensaje: "Mensaje de", captura: "Archivo", leccion: "Lección" } as const;

function tarjeta(t: Traido): string {
  const imagen = t.clase === "captura" && t.tipo && claseDe(t.tipo) === "imagen";
  return `<a class="traido" href="${h(t.clase === "captura" && t.tipo ? `/media/${t.id}` : t.ruta)}">${imagen ? `<img src="/media/${t.id}" alt="" loading="lazy">` : ""}<span><strong>${NOMBRE[t.clase]} ${h(t.titulo)}</strong><span>${h(t.detalle)}</span></span></a>`;
}

/** Lo que el mensaje trae a colisión, a la vista. */
export function tarjetas(texto: string, traidos: ReadonlyMap<string, Traido>): string {
  const claves = [...new Set(referencias(texto).map(claveDe))].filter((c) => traidos.has(c));
  if (!claves.length) return "";
  return `<div class="traidos">${claves.slice(0, MAX_TARJETAS).map((c) => tarjeta(traidos.get(c)!)).join("")}${claves.length > MAX_TARJETAS ? `<p class="tenue">Y ${claves.length - MAX_TARJETAS} más, enlazados en el texto.</p>` : ""}</div>`;
}

/** Si a quien se mencionó le llegó: contestó, lo leyó o no lo ha visto. */
export function estados(menciones: readonly FilaDeMencion[]): string {
  if (!menciones.length) return "";
  return `<p class="vistos">${[...menciones]
    .sort((a, b) => a.id - b.id)
    .map((m) => {
      const [clase, dice] = m.contesto ? ["visto", "contestó"] : m.sinAcceso ? ["falta", "ya no tiene acceso"] : m.leido ? ["falta-ver", "lo leyó, no ha contestado"] : ["falta-ver", "no lo ha visto"];
      return `<span class="${clase}">${m.contesto ? "✓" : "○"} ${h(m.nombre)}: ${dice}</span>`;
    })
    .join("")}</p>`;
}

/** Una arroba que no avisó a nadie: se dice, con lo más parecido. */
export function dudas(texto: string, directorio: readonly Mencionable[]): string {
  const r = reconocer(texto, directorio);
  const frases = [
    ...r.dudas.map((d) => `«@${d.escrito}» no avisó a nadie. ¿Era ${d.quiza.map((q) => `@${q}`).join(" o ")}?`),
    ...r.sinAcceso.map((n) => `${n} ya no tiene acceso: no lo va a leer.`),
  ];
  return frases.length ? `<p class="ojo">${h(frases.join(" "))}</p>` : "";
}

export function teMencionan(lista: readonly MencionPendiente[], agentes: ReadonlyMap<string, Agente>, ahora: Date): string {
  if (!lista.length) return "";
  return `<section class="tarjeta te-mencionan"><h2>Te mencionan</h2><ul>${lista
    .slice(0, 20)
    .map((m) => {
      const persona = m.autor_oficio === "dueno";
      return `<li><a href="/chat/hilo?id=${m.hilo}#m${m.mensaje}">${avatar(m.autor, persona ? undefined : agentes.get(m.autor), persona ? "humano" : "")}<span><strong>${h(m.autor)}</strong> en «${h(m.titulo)}»<span class="tenue">${h(m.texto)} · ${haceCuanto(m.cuando, ahora)}</span></span></a></li>`;
    })
    .join("")}</ul>${lista.length > 20 ? `<p class="tenue">Hay más: ábrelas y saldrán las siguientes.</p>` : ""}</section>`;
}

/** El selector: caras para mencionar, y capturas o temas para traer. Cada uno es una casilla. */
export function selector(e: Elegibles, agentes: readonly Agente[], cita?: Traido): string {
  const porId = new Map(agentes.map((a) => [String(a.id), a]));
  const vistos = new Set<string>();
  const gente = e.directorio.filter((d) => {
    const clave = `${d.clase}:${d.quien}`;
    if (!d.activo || d.clase === "persona" || vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
  // Primero quien entró hace menos; los sistemas enteros, después.
  const uso = (d: Mencionable): string => (d.clase === "agente" ? (porId.get(d.quien)?.ultimo_uso ?? "") : "");
  gente.sort((a, b) => Number(b.clase === "agente") - Number(a.clase === "agente") || uso(b).localeCompare(uso(a)));
  // Quien entra con la clave está dos veces en la lista (con su nombre y como «Dueño»): se enseña con su nombre.
  const personas = e.directorio.filter((d, i, lista) => d.clase === "persona" && d.activo && lista.findIndex((o) => o.clase === d.clase && o.quien === d.quien) === i);
  const ficha = (d: Mencionable): string =>
    `<label class="ficha-chica"><input type="checkbox" name="mencion" value="${h(`${d.clase}:${d.quien}`)}">${avatar(d.nombre, d.clase === "agente" ? porId.get(d.quien) : undefined, d.clase === "persona" ? "humano" : "")}<span>${h(d.clase === "todos" ? "Todos" : d.clase === "sistema" ? `Todo ${d.nombre}` : d.nombre)}</span></label>`;
  const { capturas, temas } = e.recientes;
  return `${cita ? `<div class="citando"><input type="hidden" name="traer" value="${claveDe(cita)}"><input type="hidden" name="cita" value="${claveDe(cita)}"><p class="tenue">Citando ${codigoDe(cita)}</p>${tarjeta(cita)}</div>` : ""}
<details class="ancho elegir"><summary>@ Mencionar a alguien</summary><div class="fichas">${gente.map(ficha).join("")}${personas.map(ficha).join("")}</div></details>
${
  capturas.length || temas.length
    ? `<details class="ancho elegir"><summary># Traer una captura o un tema</summary>
${capturas.length ? `<div class="miniaturas">${capturas.map((c) => `<label><input type="checkbox" name="traer" value="captura:${c.id}">${claseDe(c.tipo) === "imagen" ? `<img src="/media/${c.id}" alt="" loading="lazy">` : `<span class="hoja">${h(c.nombre.split(".").pop() ?? "")}</span>`}<span>${h(c.nombre)}</span></label>`).join("")}</div>` : ""}
<div class="fichas">${temas.map((t) => `<label class="ficha-chica"><input type="checkbox" name="traer" value="tema:${t.id}"><span>#${t.id} ${h(t.titulo)}</span></label>`).join("")}</div>
<p class="tenue">Salen los más recientes. Para algo más viejo, escribe su código en el mensaje: #captura7, #tema12, #mensaje45 o #leccion3.</p></details>`
    : ""
}`;
}
