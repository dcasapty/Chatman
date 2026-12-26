/**
 * El mapa: cada negocio, quién trabaja en él y qué espera ahí, en un solo dibujo. Se arma en el servidor con SVG, sin
 * JavaScript. El dibujo va dos veces (uno alto para el celular y uno ancho) y la hoja enseña el que cabe. Para un lector
 * de pantalla el dibujo es una imagen con su descripción; los enlaces que se recorren con el teclado están en la lista.
 */
import { iniciales, rutaDeFoto } from "./avatar";
import type { Agente } from "./chat";
import { h, marco } from "./paginas";
import { caminoDeAprobaciones, cuentasDePropuestas } from "./paginas_propuestas";
import { enCamino, type Propuesta } from "./propuestas";
import { ID_DE_CHATMAN, type Sistema } from "./tipos";

export interface DatosDelMapa {
  sistemas: readonly Sistema[];
  agentes: readonly Agente[];
  /** Los que vinieron hoy. */
  hoy: ReadonlySet<number>;
  /** A los que Chatman despierta en el momento. */
  alMomento: ReadonlySet<number>;
  propuestas: readonly Propuesta[];
  /** Si las propuestas llegaron al tope de la consulta: las cuentas pueden quedarse cortas, y se dice. */
  hayMasPropuestas?: boolean;
  /** Cuántos temas abiertos tiene la sala de cada negocio. */
  temas: ReadonlyMap<string, number>;
  /** Lo que se está mirando: el id de un negocio o «agente-7». Vacío = nada: se ven todos, sin las punteadas. */
  mira?: string;
  /** La pantalla donde está el dibujo («/» o «/mapa»): ahí vuelve cada toque. */
  en?: string;
  /** El estado de lo que se mira, ya armado: va debajo del dibujo. */
  panel?: string;
  /** En Inicio el camino de las aprobaciones va arriba, con lo que hay que decidir: aquí no se repite. */
  sinCamino?: boolean;
}

/** Lo que se mira, solo si existe: un negocio, o un agente activo. */
export function loQueMira(valor: string | null | undefined, sistemas: readonly Sistema[], agentes: readonly Agente[]): string {
  if (!valor) return "";
  if (sistemas.some((s) => s.id === valor)) return valor;
  const id = /^agente-(\d+)$/.exec(valor);
  return id && agentes.some((a) => a.activo && a.id === Number(id[1])) ? valor : "";
}

interface Negocio { s: Sistema; esperan: number; camino: number; temas: number; suyos: Agente[]; invitados: Agente[] }
export interface Mapa { negocios: Negocio[]; sueltos: Agente[]; activos: Agente[] }

/** Con más que estos en un negocio, el dibujo junta a los demás en un «+N» (en la lista salen todos). */
export const MAX_A_LA_VISTA = 6;

export function armarMapa(d: DatosDelMapa): Mapa {
  const ids = new Set(d.sistemas.map((s) => s.id));
  // Primero quien vino hoy; después, por nombre.
  const activos = d.agentes.filter((a) => a.activo).sort((a, b) => Number(d.hoy.has(b.id)) - Number(d.hoy.has(a.id)) || a.nombre.localeCompare(b.nombre, "es"));
  const deNegocio = (p: Propuesta): string => p.negocio || p.autor_sistema;
  const negocios = [...d.sistemas]
    .sort((a, b) => Number(b.id === ID_DE_CHATMAN) - Number(a.id === ID_DE_CHATMAN))
    .map((s) => ({
      s,
      esperan: d.propuestas.filter((p) => p.estado === "espera" && deNegocio(p) === s.id).length,
      camino: d.propuestas.filter((p) => enCamino(p) && deNegocio(p) === s.id).length,
      temas: d.temas.get(s.id) ?? 0,
      suyos: activos.filter((a) => a.sistema === s.id),
      invitados: activos.filter((a) => a.sistema !== s.id && a.invitado.includes(s.id)),
    }));
  return { negocios, sueltos: activos.filter((a) => !ids.has(a.sistema)), activos };
}

const corta = (texto: string, letras: number): string => { const t = [...texto]; return t.length > letras ? `${t.slice(0, letras - 1).join("").trimEnd()}…` : texto; };
const n = (x: number): string => String(Math.round(x * 10) / 10);

type Lado = "i" | "d";
interface Forma { nombre: "celular" | "ancho"; ancho: number; negocioX: number; negocioAncho: number; letrasDeNegocio: number; cara: Record<Lado, number>; letrasDeAgente: number; lados: readonly Lado[] }
const FORMAS: readonly Forma[] = [
  { nombre: "celular", ancho: 358, negocioX: 0, negocioAncho: 132, letrasDeNegocio: 13, cara: { i: 0, d: 200 }, letrasDeAgente: 17, lados: ["d"] },
  { nombre: "ancho", ancho: 1000, negocioX: 385, negocioAncho: 230, letrasDeNegocio: 24, cara: { i: 255, d: 745 }, letrasDeAgente: 28, lados: ["i", "d"] },
];
const FILA = 52, ALTO_DE_NEGOCIO = 68, HUECO = 18, RADIO = 18, ORILLA = 6;

/**
 * Los dibujitos de las cuentas y de las marcas: los mismos en el mapa y en su leyenda. Cada uno se dibuja ya en su sitio,
 * sin `transform`: dentro de la copia de la barra del iPhone una pieza transformada es una capa aparte.
 */
const rayo = (x: number, y: number): string => `<path d="M${n(x + 1.5)} ${n(y - 6.5)}l-5.5 7.5h3.2l-.7 5.5 5.5-7.5h-3.2z"/>`;
const flecha = (x: number, y: number): string => `<path class="mapa-trazo" d="M${n(x - 6)} ${n(y)}h11m-4-4l4 4-4 4"/>`;
const globo = (x: number, y: number): string => `<path class="mapa-trazo" d="M${n(x - 6)} ${n(y - 5)}h12v8h-6l-3 3v-3h-3z"/>`;
const bola = (x: number, y: number): string => `<circle cx="${n(x)}" cy="${n(y)}" r="5"/>`;

interface Puesto { x: number; y: number; lado: Lado }

function dibujo(m: Mapa, d: DatosDelMapa, f: Forma): string {
  const mira = d.mira ?? "";
  const tocar = (que: string): string => `${d.en ?? "/mapa"}${que === mira ? "" : `?mira=${encodeURIComponent(que)}`}#mapa`;
  const elAgente = /^agente-(\d+)$/.exec(mira);
  const mirado = elAgente ? m.activos.find((a) => a.id === Number(elAgente[1])) : undefined;
  // Quién queda encendido: lo que se mira y todo lo que toca.
  const negocioVivo = (id: string): boolean => (mirado ? mirado.sistema === id || mirado.invitado.includes(id) : id === mira);
  const agenteVivo = (a: Agente): boolean => (mirado ? a.id === mirado.id : a.sistema === mira || a.invitado.includes(mira));
  const lineaViva = (quien: string, negocio: string): boolean => (mirado ? quien === mira : negocio === mira);
  const vivo = (si: boolean): string => (mira && si ? " vivo" : "");
  const grupos = [...m.negocios.map((g) => ({ id: g.s.id, gente: g.suyos })), ...(m.sueltos.length ? [{ id: "", gente: m.sueltos }] : [])].map((g) => {
    const vistos = g.gente.length > MAX_A_LA_VISTA ? g.gente.slice(0, MAX_A_LA_VISTA - 1) : g.gente;
    return { ...g, vistos, resto: g.gente.slice(vistos.length) };
  });
  const cursor: Record<Lado, number> = { i: ORILLA, d: ORILLA };
  const centro = new Map<string, number>();
  const deAgente = new Map<number, Puesto>();
  const delResto = new Map<string, Puesto & { cuantos: number; invitadoEn: string[] }>();
  let rotulo = "";
  // Los negocios van uno debajo de otro; cada grupo, al lado que lleva menos (así el dibujo ancho sale parejo) y a la
  // altura de su negocio: la línea de un agente nunca cruza medio dibujo.
  let piso = ORILLA;
  for (const g of grupos) {
    const lado = f.lados.reduce((a, b) => (cursor[b] < cursor[a] ? b : a));
    const filas = g.vistos.length + (g.resto.length ? 1 : 0);
    const alto = filas * FILA;
    const cabeza = g.id ? 0 : 22;
    const medio = g.id ? Math.max(piso + ALTO_DE_NEGOCIO / 2, cursor[lado] + alto / 2) : cursor[lado] + cabeza + alto / 2;
    const arriba = medio - alto / 2;
    if (!g.id) rotulo = `<text class="mapa-rotulo" x="${f.cara[lado] + (lado === "d" ? -RADIO : RADIO)}" y="${n(cursor[lado] + 14)}"${lado === "i" ? ' text-anchor="end"' : ""}>Sin negocio</text>`;
    g.vistos.forEach((a, i) => deAgente.set(a.id, { x: f.cara[lado], y: arriba + i * FILA + FILA / 2, lado }));
    if (g.resto.length) delResto.set(g.id, { x: f.cara[lado], y: arriba + g.vistos.length * FILA + FILA / 2, lado, cuantos: g.resto.length, invitadoEn: [...new Set(g.resto.flatMap((a) => a.invitado))] });
    if (g.id) {
      centro.set(g.id, medio);
      piso = medio + ALTO_DE_NEGOCIO / 2 + 10;
    }
    if (filas) cursor[lado] = arriba + alto + HUECO;
  }
  const alto = Math.max(cursor.i - HUECO, cursor.d - HUECO, piso - 10) + ORILLA;

  const orilla = (lado: Lado): number => (lado === "d" ? f.negocioX + f.negocioAncho : f.negocioX);
  // La línea llena: una curva del negocio a su agente.
  const suya = (p: Puesto, negocio: string, quien: string): string => {
    const y = centro.get(negocio);
    if (y === undefined) return "";
    const [desde, hasta] = [orilla(p.lado), p.lado === "d" ? p.x - RADIO - 3 : p.x + RADIO + 3];
    const medio = (desde + hasta) / 2;
    return `<path class="mapa-linea suya${vivo(lineaViva(quien, negocio))}" data-de="${quien}" data-a="${h(negocio)}" d="M${n(desde)} ${n(y)}C${n(medio)} ${n(y)} ${n(medio)} ${n(p.y)} ${n(hasta)} ${n(p.y)}"/>`;
  };
  // Las punteadas: a un negocio pueden estar invitados todos (a Chatman lo están), y una curva por cada uno era una
  // madeja. Del negocio sale un solo tronco que baja por su carril, y de él una rama corta a cada invitado.
  const puestos: Array<{ quien: string; p: Puesto; en: readonly string[] }> = [
    ...m.activos.filter((a) => deAgente.has(a.id)).map((a) => ({ quien: `agente-${a.id}`, p: deAgente.get(a.id)!, en: a.invitado.filter((s) => s !== a.sistema) })),
    ...[...delResto].map(([id, p]) => ({ quien: `resto-${id}`, p, en: p.invitadoEn.filter((s) => s !== id) })),
  ];
  const ramasDe = new Map<string, number>();
  const punteadas: string[] = [];
  let carril = 0;
  for (const g of m.negocios) {
    const y = centro.get(g.s.id)!;
    let usado = false;
    // Las invitaciones se dibujan solo de lo que se mira: con todos invitados a todo, eran una madeja.
    if (!negocioVivo(g.s.id)) continue;
    for (const lado of f.lados) {
      const suyos = puestos.filter((x) => x.p.lado === lado && x.en.includes(g.s.id) && (!mirado || x.quien === mira));
      if (!suyos.length) continue;
      usado = true;
      const signo = lado === "d" ? 1 : -1;
      const x = orilla(lado) + signo * (11 + (carril % 4) * 8);
      const alturas = suyos.map((q) => {
        const van = ramasDe.get(q.quien) ?? 0;
        ramasDe.set(q.quien, van + 1);
        const corre = [-8, 8, -14, 14][van % 4];
        const hasta = q.p.x - signo * Math.sqrt((RADIO + 3) ** 2 - corre ** 2);
        punteadas.push(`<path class="mapa-linea invitado vivo" data-de="${q.quien}" data-a="${h(g.s.id)}" d="M${n(x)} ${n(q.p.y + corre)}H${n(hasta)}"/>`);
        return q.p.y + corre;
      });
      punteadas.push(`<path class="mapa-linea invitado tronco vivo" data-a="${h(g.s.id)}" d="M${n(orilla(lado))} ${n(y)}H${n(x)}M${n(x)} ${n(Math.min(y, ...alturas))}V${n(Math.max(y, ...alturas))}"/>`);
    }
    if (usado) carril++;
  }
  const lineas = [...punteadas, ...m.activos.filter((a) => deAgente.has(a.id) && a.sistema).map((a) => suya(deAgente.get(a.id)!, a.sistema, `agente-${a.id}`)), ...[...delResto].filter(([id]) => id).map(([id, p]) => suya(p, id, `resto-${id}`))];

  const cuenta = (x: number, y: number, cuantos: number, clase: string, marca: (x: number, y: number) => string, titulo: string): string =>
    `<g class="mapa-cuenta ${clase}${cuantos ? "" : " cero"}"><title>${cuantos} ${titulo}</title>${marca(x, y)}<text x="${n(x + 11)}" y="${n(y + 4.5)}">${cuantos}</text></g>`;
  const negocios = m.negocios.map((g) => {
    const y = (centro.get(g.s.id) ?? 0) - ALTO_DE_NEGOCIO / 2;
    const x = f.negocioX;
    const paso = (f.negocioAncho - 20) / 3;
    return `<a class="mapa-negocio${g.s.id === ID_DE_CHATMAN ? " casa" : ""}${vivo(negocioVivo(g.s.id))}${g.s.id === mira ? " mirado" : ""}" href="${tocar(g.s.id)}" tabindex="-1" data-negocio="${h(g.s.id)}"><rect x="${x}" y="${n(y)}" width="${f.negocioAncho}" height="${ALTO_DE_NEGOCIO}" rx="12"/><text class="mapa-nombre" x="${x + 14}" y="${n(y + 27)}">${h(corta(g.s.nombre, f.letrasDeNegocio))}</text>${cuenta(x + 20, y + 49, g.esperan, "esperan", bola, "esperan tu sí")}${cuenta(x + 20 + paso, y + 49, g.camino, "en-camino", flecha, "en camino")}${cuenta(x + 20 + paso * 2, y + 49, g.temas, "temas", globo, "temas abiertos")}</a>`;
  });

  const nombreAlLado = (p: Puesto, texto: string, clase = "mapa-quien"): string =>
    `<text class="${clase}" x="${p.lado === "d" ? p.x + RADIO + 8 : p.x - RADIO - 8}" y="${n(p.y + 5)}"${p.lado === "i" ? ' text-anchor="end"' : ""}>${h(texto)}</text>`;
  /** Lo que se toca: de la cara al final del nombre, 46 de alto. */
  const toque = (p: Puesto): string => {
    const largo = f.nombre === "celular" ? f.ancho - p.x + RADIO + 4 : 250;
    return `<rect class="mapa-toque" x="${n(p.lado === "d" ? p.x - RADIO - 4 : p.x + RADIO + 4 - largo)}" y="${n(p.y - 23)}" width="${n(largo)}" height="46" rx="12"/>`;
  };
  const agentes = m.activos.filter((a) => deAgente.has(a.id)).map((a) => {
    const p = deAgente.get(a.id)!;
    const foto = a.foto ? `<image class="mapa-foto" href="${rutaDeFoto(a)}" x="${p.x - RADIO}" y="${n(p.y - RADIO)}" width="${RADIO * 2}" height="${RADIO * 2}" preserveAspectRatio="xMidYMid slice"/>` : "";
    const hoy = d.hoy.has(a.id) ? `<circle class="mapa-hoy" cx="${p.x + 13}" cy="${n(p.y + 13)}" r="5.5"><title>Vino hoy</title></circle>` : "";
    const suRayo = d.alMomento.has(a.id) ? `<g class="mapa-rayo"><title>Se le despierta al momento</title><circle cx="${p.x + 14}" cy="${n(p.y - 13)}" r="8"/>${rayo(p.x + 14, p.y - 13)}</g>` : "";
    return `<a class="mapa-agente${vivo(agenteVivo(a))}${mira === `agente-${a.id}` ? " mirado" : ""}" href="${tocar(`agente-${a.id}`)}" tabindex="-1" data-agente="${a.id}">${toque(p)}<circle class="mapa-cara" cx="${p.x}" cy="${n(p.y)}" r="${RADIO}"/><text class="mapa-inicial" x="${p.x}" y="${n(p.y + 4.5)}" text-anchor="middle">${h(iniciales(a.nombre))}</text>${foto}${hoy}${suRayo}${nombreAlLado(p, corta(a.nombre, f.letrasDeAgente))}</a>`;
  });
  const restos = [...delResto].map(([id, p]) =>
    `<a class="mapa-agente resto" href="/agentes" tabindex="-1" data-resto="${h(id)}">${toque(p)}<circle class="mapa-cara" cx="${p.x}" cy="${n(p.y)}" r="${RADIO}"/><text class="mapa-inicial" x="${p.x}" y="${n(p.y + 4.5)}" text-anchor="middle">+${p.cuantos}</text>${nombreAlLado(p, `${p.cuantos} más`)}</a>`);

  const titulo = `mapa-titulo-${f.nombre}`;
  const invitaciones = m.negocios.reduce((t, g) => t + g.invitados.length, 0);
  return `<svg class="mapa-dibujo ${f.nombre}${mira ? " mirando" : ""}" viewBox="0 0 ${f.ancho} ${n(alto)}" role="img" aria-labelledby="${titulo} ${titulo}-desc" focusable="false"><title id="${titulo}">Mapa de tus negocios y sus agentes</title><desc id="${titulo}-desc">${m.negocios.length === 1 ? "1 negocio" : `${m.negocios.length} negocios`} y ${m.activos.length === 1 ? "1 agente" : `${m.activos.length} agentes`}. Una línea llena une a cada agente con su negocio${invitaciones && mira ? "; una punteada, con cada negocio donde está invitado" : ""}. Lo mismo está escrito en la lista de abajo.</desc>${lineas.join("")}${negocios.join("")}${rotulo}${agentes.join("")}${restos.join("")}</svg>`;
}

const clave = (dibujito: string, texto: string, ancho = 22): string => `<li><svg viewBox="${-ancho / 2} -9 ${ancho} 18" width="${ancho}" height="18" aria-hidden="true" focusable="false">${dibujito}</svg>${texto}</li>`;

/** Qué es cada marca: un dibujito y dos o tres palabras. */
function claves(m: Mapa, d: DatosDelMapa): string {
  return `<ul class="mapa-claves" aria-label="Qué significa cada marca">
${clave(`<g class="mapa-cuenta esperan">${bola(0, 0)}</g>`, "Esperan tu sí")}${clave(`<g class="mapa-cuenta">${flecha(0, 0)}</g>`, "En camino")}${clave(`<g class="mapa-cuenta">${globo(0, 0)}</g>`, "Temas abiertos")}
${m.activos.length ? `${clave('<path class="mapa-linea suya" d="M-14 0H14"/>', "Su negocio", 30)}${d.mira && m.negocios.some((g) => g.invitados.length) ? clave('<path class="mapa-linea invitado" d="M-14 0H14"/>', "Invitado", 30) : ""}${d.hoy.size ? clave('<circle class="mapa-hoy" r="5.5"/>', "Vino hoy") : ""}${d.alMomento.size ? clave(`<g class="mapa-rayo">${rayo(0, 0)}</g>`, "Se le despierta al momento") : ""}` : ""}</ul>`;
}

const cuantos = (x: number, uno: string, varios: string): string => `${x} ${x === 1 ? uno : varios}`;

/** Lo mismo que el dibujo, escrito: nombres enteros y los enlaces que se recorren con el teclado. */
function lista(m: Mapa, d: DatosDelMapa): string {
  const marcas = (a: Agente): string => `${d.hoy.has(a.id) ? " · vino hoy" : ""}${d.alMomento.has(a.id) ? " · se le despierta al momento" : ""}`;
  const persona = (a: Agente, invitado = false): string => `<li><a href="/agentes#agente-${a.id}">${h(a.nombre)}</a>${invitado ? " · invitado" : ""}${marcas(a)}</li>`;
  return `<details class="leyenda mapa-lista"><summary>Lo mismo, en lista</summary><ul>${m.negocios
    .map((g) => `<li><a href="/recorrido?negocio=${encodeURIComponent(g.s.id)}">${h(g.s.nombre)}</a>: ${cuantos(g.esperan, "espera", "esperan")} tu sí · ${g.camino} en camino · ${cuantos(g.temas, "tema abierto", "temas abiertos")}${g.suyos.length + g.invitados.length ? `<ul>${g.suyos.map((a) => persona(a)).join("")}${g.invitados.map((a) => persona(a, true)).join("")}</ul>` : `<ul><li>Sin agentes</li></ul>`}</li>`)
    .join("")}${m.sueltos.length ? `<li>Sin negocio<ul>${m.sueltos.map((a) => persona(a)).join("")}</ul></li>` : ""}</ul></details>`;
}

/** El dibujo entero, sin título: va en su pantalla y en Inicio. */
export function cuerpoDelMapa(d: DatosDelMapa): string {
  const m = armarMapa(d);
  const hay = m.negocios.length > 0 || m.activos.length > 0;
  return `${d.sinCamino ? "" : caminoDeAprobaciones(cuentasDePropuestas(d.propuestas), "ninguno", true)}
${d.hayMasPropuestas ? `<p class="tenue">Las cuentas salen de las últimas ${d.propuestas.length} propuestas: hay más antiguas.</p>` : ""}
${hay ? `<div class="mapa" id="mapa">${FORMAS.map((f) => dibujo(m, d, f)).join("")}</div>
${d.panel ?? `<p class="mapa-pista tenue">Toca un negocio o un agente: se enciende su flujo y sale su estado.</p>`}
${claves(m, d)}
${m.negocios.length ? "" : `<p class="tenue">Todavía no hay ningún negocio. Se agregan en <a href="/sistemas">Sistemas</a>.</p>`}${m.activos.length ? "" : `<p class="tenue">Todavía no hay agentes. Se crean en <a href="/agentes">Agentes</a>.</p>`}
${lista(m, d)}` : `<p class="nadie-espera">Todavía no hay negocios ni agentes. Se agregan en <a href="/sistemas">Sistemas</a> y en <a href="/agentes">Agentes</a>.</p>`}`;
}

export function paginaMapa(d: DatosDelMapa): string {
  return marco("Mapa", "/", `<h1>Mapa</h1>
<p class="entrada">Tus negocios y quién trabaja en cada uno.</p>
${cuerpoDelMapa(d)}`);
}
