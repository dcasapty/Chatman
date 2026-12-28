/**
 * La memoria en el panel: lo que los agentes aprendieron, para leerlo desde el celular.
 * Las lecciones las escriben los agentes desde su sistema. La persona dueña puede además escribir una, corregir el texto
 * de cualquiera, retirar la que esté mal y recuperar una retirada (el editor, pedido el 2026-12-28).
 */
import { juzgarCommit, marcaDeCommit, type CommitConocido } from "./commits";
import { CLASES, confianzaDe, LUGARES, MAXIMOS, MAX_EN_EL_MAPA, RESULTADOS, type Confianza, type Eco, type Estante, type Leccion } from "./memoria";
import { acomodar, conexiones, fragmentoDe, NOMBRE_DE_MOTIVO, resumenDe, type Conexion, type Motivo, type Nodo, type Punto } from "./memoria_red";
import { esBuscada, palabrasDeBusqueda } from "./texto";
import { loNuevo } from "./leido";
import { finDeLoNuevo, h, haceCuanto, loQueHayDeNuevo, marco, NUEVO } from "./paginas";
import type { Sistema } from "./tipos";

const NOMBRE_DE_CONFIANZA: Record<Confianza, string> = { comprobada: "Comprobada", sin_comprobar: "Sin comprobar", en_duda: "En duda" };
const CLASE_DE_CONFIANZA: Record<Confianza, string> = { comprobada: "e-comprobado", sin_comprobar: "", en_duda: "g-alta" };
const NOMBRE_DE_CLASE: Record<string, string> = { implementacion: "Cómo se hizo", falla: "Falla", regla: "Regla" };
const NOMBRE_DE_RESULTADO: Record<string, string> = { funciono: "Funcionó", fallo: "Falló", a_medias: "A medias" };
const NOMBRE_DE_LUGAR: Record<string, string> = { github: "GitHub", cloudflare: "Cloudflare", odoo: "Odoo", pruebas: "Las pruebas", otro: "Otro lugar" };

const sistema = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;

function etiquetas(l: Leccion & { por_significado?: boolean }): string {
  const c = confianzaDe(l);
  return `<p class="etiquetas"><span class="chip ${CLASE_DE_CONFIANZA[c]}">${NOMBRE_DE_CONFIANZA[c]}</span><span class="chip">${h(NOMBRE_DE_CLASE[l.clase] ?? l.clase)}</span>${
    l.resultado !== "funciono" ? `<span class="chip g-alta">${h(NOMBRE_DE_RESULTADO[l.resultado] ?? l.resultado)}${l.donde_fallo ? ` en ${h(NOMBRE_DE_LUGAR[l.donde_fallo] ?? l.donde_fallo)}` : ""}</span>` : ""
  }${l.estado !== "vigente" ? `<span class="chip">${l.estado === "superada" ? "Superada" : "Retirada"}</span>` : ""}${l.por_significado ? `<span class="chip e-comprobado">Habla de lo mismo</span>` : ""}</p>`;
}

/** Para qué sirve, sin el nombre técnico delante: «mod_x: guardar los archivos» se lee «Guardar los archivos». El nombre va al final. */
export function paraQueSirve(l: Pick<Leccion, "titulo" | "elemento">): string {
  if (!l.elemento || !l.titulo.toLowerCase().startsWith(`${l.elemento.toLowerCase()}:`)) return l.titulo;
  const resto = l.titulo.slice(l.elemento.length + 1).trim();
  return resto ? resto[0].toUpperCase() + resto.slice(1) : l.titulo;
}

/** Cómo les fue a los demás, o nada si nadie la ha probado: dos ceros no dicen nada. */
function aLosDemas(l: Leccion): string {
  const partes = [l.n_funciono ? `${l.n_funciono} ${l.n_funciono === 1 ? "le" : "les"} funcionó` : "", l.n_fallo ? `${l.n_fallo} ${l.n_fallo === 1 ? "le" : "les"} falló` : "", l.n_sin_prueba ? `${l.n_sin_prueba} sin prueba todavía` : ""].filter(Boolean);
  return partes.length ? `<p class="tenue">A otros sistemas: ${partes.join(" · ")}</p>` : "";
}

export type Vista = "lista" | "mapa" | "piezas";

export interface DatosDeMemoria {
  /** Hasta qué fecha vio la lista quien mira. */
  visto?: string;
  ahora: Date;
  sistemas: readonly Sistema[];
  lecciones: Array<Leccion & { por_significado?: boolean }>;
  cuentas: { vigentes: number; comprobadas: number; en_duda: number; sin_comprobar: number };
  q: string;
  filtro: string;
  vista?: Vista;
  /** Solo lo de este sistema. */
  sistema?: string;
  /** Solo lo de esta pieza (se llega desde la biblioteca). */
  pieza?: string;
  /** El dibujo: las lecciones con sus conexiones, y la que se está mirando. */
  nodos?: readonly Nodo[];
  elegida?: number;
  /** La biblioteca: cada pieza con lo que se sabe de ella. */
  estantes?: readonly Estante[];
}

const FILTROS: ReadonlyArray<[string, string]> = [["", "Todas"], ["comprobadas", "Comprobadas"], ["fallas", "Fallas"], ["reglas", "Reglas"], ["en_duda", "En duda"], ["retiradas", "Retiradas"]];
const VISTAS: ReadonlyArray<[Vista, string, string]> = [["mapa", "Cerebro", "red"], ["lista", "Lista", "lista"], ["piezas", "Biblioteca", "libros"]];

const DIBUJOS: Record<string, string> = {
  lista: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  red: '<circle cx="6" cy="7" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="12" cy="17" r="2.4"/><path d="M8.2 7.6l7.5-1M7.2 9l3.6 6M16.8 8.1l-3.6 6.8"/>',
  libros: '<path d="M5 4v16M9.5 4v16M14 5l4.5 15M3 20h18"/>',
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
};
const dibujo = (cual: string): string => `<svg class="mem-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${DIBUJOS[cual]}</svg>`;

/** La dirección de Memoria con lo que ya está puesto, cambiando solo lo que se pide. Lo vacío no viaja. */
function ruta(d: Pick<DatosDeMemoria, "q" | "filtro" | "vista" | "sistema" | "pieza">, cambia: Record<string, string | number | undefined> = {}, ancla = ""): string {
  const todo: Record<string, string | number | undefined> = { vista: d.vista === "lista" ? "" : d.vista, ver: d.filtro, sistema: d.sistema, pieza: d.pieza, q: d.q, ...cambia };
  const partes = Object.entries(todo).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return h(`/memoria${partes.length ? `?${partes.join("&")}` : ""}${ancla}`);
}

/** Un texto con las palabras buscadas resaltadas. Se escapa todo: lo que escribió un agente nunca llega como HTML. */
export function resaltar(texto: string, pregunta: string): string {
  const raices = palabrasDeBusqueda(pregunta);
  if (!raices.length) return h(texto);
  let salida = "";
  let desde = 0;
  for (const m of texto.matchAll(/[\p{L}\p{N}_]+/gu)) {
    salida += h(texto.slice(desde, m.index));
    salida += esBuscada(m[0], raices) ? `<mark>${h(m[0])}</mark>` : h(m[0]);
    desde = m.index + m[0].length;
  }
  return salida + h(texto.slice(desde));
}

const FORMA: Record<string, (r: number) => string> = {
  implementacion: (r) => `<circle r="${r}"/>`,
  falla: (r) => `<path d="M0 ${-r - 1.5}L${r + 1.5} ${r}H${-r - 1.5}Z"/>`,
  regla: (r) => `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="1.5" transform="rotate(45)"/>`,
};
const n1 = (v: number): string => v.toFixed(1);

/** Un nombre corto para rotular un punto del dibujo. */
const rotulo = (n: Pick<Nodo, "elemento" | "titulo">): string => {
  const t = n.elemento || paraQueSirve(n);
  return t.length > 22 ? `${t.slice(0, 21)}…` : t;
};

/**
 * El dibujo de la memoria, en SVG y sin JavaScript: cada lección es un punto (su forma dice la clase y su color la
 * confianza), cada raya una conexión, y cada sistema tira de las suyas hacia su rincón. Tocar un punto lo elige: la
 * página vuelve con ese punto encendido, sus conexiones a la vista y su resumen debajo.
 */
function dibujoDeLaRed(d: DatosDeMemoria, lazos: readonly Conexion[], donde: ReadonlyMap<number, Punto>, ancho: number, alto: number, clase: string): string {
  const nodos = d.nodos ?? [];
  const borde = 26;
  const en = (id: number): { x: number; y: number } => {
    const p = donde.get(id)!;
    return { x: borde + p.x * (ancho - 2 * borde), y: borde + p.y * (alto - 2 * borde) };
  };
  const vecinos = new Set<number>();
  if (d.elegida) for (const c of lazos) if (c.a === d.elegida || c.b === d.elegida) vecinos.add(c.a === d.elegida ? c.b : c.a);
  const grado = new Map<number, number>();
  for (const c of lazos) (grado.set(c.a, (grado.get(c.a) ?? 0) + 1), grado.set(c.b, (grado.get(c.b) ?? 0) + 1));
  // Con algo elegido se rotulan él y sus vecinos; sin nada, los que más conexiones tienen.
  const conRotulo = new Set(d.elegida ? [d.elegida, ...vecinos] : [...nodos].sort((x, y) => (grado.get(y.id) ?? 0) - (grado.get(x.id) ?? 0) || y.id - x.id).slice(0, ancho < 500 ? 5 : 9).filter((n) => (grado.get(n.id) ?? 0) > 1).filter((n, i, t) => t.findIndex((o) => rotulo(o) === rotulo(n)) === i).map((n) => n.id));
  const rayas = lazos
    .map((c) => {
      const [a, b] = [en(c.a), en(c.b)];
      const viva = d.elegida !== undefined && (c.a === d.elegida || c.b === d.elegida);
      return `<line class="mem-lazo m-${c.por[0]}${viva ? " vivo" : ""}" x1="${n1(a.x)}" y1="${n1(a.y)}" x2="${n1(b.x)}" y2="${n1(b.y)}"/>`;
    })
    .join("");
  // El rincón de cada sistema: un resplandor y su nombre, donde caen las suyas.
  const rincones = [...new Set(nodos.map((n) => n.autor_sistema))]
    .map((s) => {
      const suyos = nodos.filter((n) => n.autor_sistema === s).map((n) => en(n.id));
      const x = suyos.reduce((t, p) => t + p.x, 0) / suyos.length;
      const y = suyos.reduce((t, p) => t + p.y, 0) / suyos.length;
      const radio = Math.max(46, Math.min(ancho, alto) * 0.16 + Math.sqrt(suyos.length) * 9);
      // El nombre va del lado de afuera de su grupo: arriba si el grupo está en la mitad de arriba, abajo si no.
      const arriba = y <= alto / 2 ? Math.max(16, Math.min(...suyos.map((p) => p.y)) - 16) : Math.min(alto - 8, Math.max(...suyos.map((p) => p.y)) + 26);
      return `<circle class="mem-rincon" cx="${n1(x)}" cy="${n1(y)}" r="${n1(radio)}" fill="url(#mem-luz-${clase})"/><text class="mem-sistema" x="${n1(Math.min(Math.max(x, 60), ancho - 60))}" y="${n1(arriba)}" text-anchor="middle">${h(sistema(d.sistemas, s))}</text>`;
    })
    .join("");
  const puntos = nodos
    .map((n) => {
      const p = en(n.id);
      const r = 5 + Math.min(4, n.n_funciono + n.n_fallo + Math.floor((grado.get(n.id) ?? 0) / 3));
      const c = confianzaDe(n);
      const estado = n.id === d.elegida ? " elegido" : d.elegida && !vecinos.has(n.id) ? " lejos" : "";
      const aLaIzquierda = p.x > ancho - 130;
      return `<a class="mem-nodo c-${c} k-${n.clase}${estado}" href="${ruta(d, { vista: "mapa", id: n.id === d.elegida ? undefined : n.id }, n.id === d.elegida ? "" : "#elegida")}" transform="translate(${n1(p.x)} ${n1(p.y)})"><title>${h(`${NOMBRE_DE_CLASE[n.clase] ?? n.clase} · ${NOMBRE_DE_CONFIANZA[c]} · ${n.titulo}`)}</title><circle class="mem-toque" r="18"/>${(FORMA[n.clase] ?? FORMA.implementacion)(r)}${
        conRotulo.has(n.id) ? `<text class="mem-rotulo" x="${aLaIzquierda ? -r - 6 : r + 6}" y="4" text-anchor="${aLaIzquierda ? "end" : "start"}">${h(rotulo(n))}</text>` : ""
      }</a>`;
    })
    .join("");
  return `<svg class="mem-dibujo ${clase}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Las ${nodos.length} lecciones más nuevas y cómo se conectan. La misma información está en la lista."><defs><radialGradient id="mem-luz-${clase}"><stop offset="0" stop-color="currentColor" stop-opacity=".1"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs>${rincones}<g>${rayas}</g><g>${puntos}</g></svg>`;
}

function vistaDeMapa(d: DatosDeMemoria): string {
  const nodos = d.nodos ?? [];
  if (!nodos.length) return `<p class="tenue">Todavía no hay lecciones para dibujar. Aparecen cuando los agentes empiecen a trabajar conectados.</p>`;
  const lazos = conexiones(nodos);
  const donde = acomodar(nodos, lazos);
  const elegida = nodos.find((n) => n.id === d.elegida);
  const suyas = elegida ? lazos.filter((c) => c.a === elegida.id || c.b === elegida.id) : [];
  const porId = new Map(nodos.map((n) => [n.id, n]));
  const cuantas = new Map<Motivo, number>();
  for (const c of lazos) cuantas.set(c.por[0], (cuantas.get(c.por[0]) ?? 0) + 1);
  const panel = elegida
    ? `<section class="mem-panel" id="elegida" aria-label="La lección elegida">
<p class="etiquetas">${chips(elegida)}</p>
<h2><a href="/memoria/leccion?id=${elegida.id}">${h(paraQueSirve(elegida))}</a></h2>
<p class="mem-resumen">${h(resumenDe(elegida, 260))}</p>
${suyas.length ? `<ul class="mem-vecinas">${suyas.map((c) => { const o = porId.get(c.a === elegida.id ? c.b : c.a)!; return `<li><a href="${ruta(d, { vista: "mapa", id: o.id }, "#elegida")}">${h(paraQueSirve(o))}</a><small>${c.por.map((m) => h(NOMBRE_DE_MOTIVO[m])).join(" · ")}</small></li>`; }).join("")}</ul>` : `<p class="tenue">Todavía no se conecta con ninguna otra.</p>`}
<p class="botones"><a class="boton" href="/memoria/leccion?id=${elegida.id}">Abrir la lección</a><a class="boton suave" href="${ruta(d, { vista: "mapa" })}">Soltar</a></p>
</section>`
    : `<p class="tenue mem-ayuda">Toca un punto para ver qué dice y con cuáles se conecta.</p>`;
  const quieto = `<div class="mem-mapa">${dibujoDeLaRed(d, lazos, donde, 390, 500, "mem-alto")}${dibujoDeLaRed(d, lazos, donde, 1040, 560, "mem-ancho")}</div>
${panel}
<ul class="mem-leyenda" aria-label="Cómo leer el dibujo">
<li><svg viewBox="-9 -9 18 18" class="mem-nodo c-comprobada" aria-hidden="true">${FORMA.implementacion(6)}</svg>Cómo se hizo</li>
<li><svg viewBox="-9 -9 18 18" class="mem-nodo c-sin_comprobar" aria-hidden="true">${FORMA.falla(6)}</svg>Falla</li>
<li><svg viewBox="-9 -9 18 18" class="mem-nodo c-sin_comprobar" aria-hidden="true">${FORMA.regla(5)}</svg>Regla</li>
<li><i class="mem-color c-comprobada"></i>Comprobada</li><li><i class="mem-color c-sin_comprobar"></i>Sin comprobar</li><li><i class="mem-color c-en_duda"></i>En duda</li>
</ul>
<p class="tenue">${nodos.length} ${nodos.length === 1 ? "lección" : "lecciones"} y ${lazos.length} ${lazos.length === 1 ? "conexión" : "conexiones"}${nodos.length >= MAX_EN_EL_MAPA ? ` (las ${MAX_EN_EL_MAPA} más nuevas; las demás están en la lista)` : ""}. ${(["pieza", "error", "sigue", "nombra", "parecida"] as Motivo[]).filter((m) => cuantas.get(m)).map((m) => `${cuantas.get(m)} por ${NOMBRE_DE_MOTIVO[m].toLowerCase()}`).join(" · ")}</p>`;
  const mando = (cual: string, nombre: string, trazo: string): string => `<button type="button" data-mando="${cual}" aria-label="${nombre}" title="${nombre}"><svg class="mem-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${trazo}</svg></button>`;
  // El Cerebro: con el guion (src/guion_memoria.ts) la red gira y se filtra al instante; sin él queda el dibujo quieto.
  return `<section class="mem-cerebro" data-cerebro data-red="/memoria/red.json${d.sistema ? `?sistema=${encodeURIComponent(d.sistema)}` : ""}">
<div class="mem-sin-guion">${quieto}</div>
<div class="mem-vivo" hidden>
<canvas class="mem-lienzo" role="img" aria-label="Las lecciones como una red: cada punto es una lección y cada raya una conexión. La misma información está en «Lista de lecciones», dentro de Explorar."></canvas>
<p class="mem-titulo"><strong>El Cerebro</strong><span data-cuenta></span></p>
<button type="button" class="mem-abrir" data-explora>${dibujo("lista")}Explorar</button>
<aside class="mem-explorar" aria-label="Explorar la memoria">
<p class="mem-cab"><strong>Explorar</strong><button type="button" class="mem-x" data-explora aria-label="Ocultar el panel">‹</button></p>
<form class="mem-busca" role="search" action="/memoria" method="get"><input type="search" name="q" data-busca value="${h(d.q)}" placeholder="Buscar en títulos y en el texto…" maxlength="120" aria-label="Buscar en la memoria" autocomplete="off"></form>
<div class="mem-hallados" data-hallados hidden></div>
<div data-filtros></div>
</aside>
<aside class="mem-ficha" aria-label="La lección elegida" aria-live="polite" hidden></aside>
<p class="mem-nada" data-nada hidden>Nada con estos filtros. <button type="button" class="ir" data-todo>Mostrar todo</button></p>
<p class="mem-pista">Arrastra para girar · rueda o pellizco para acercar · toca un punto o su nombre para leerlo</p>
<div class="mem-mandos" role="group" aria-label="Mover el dibujo">${mando("centro", "Volver al centro", '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>')}${mando("pausa", "Detener el giro", '<path d="M9 6v12M15 6v12"/>')}${mando("mas", "Acercar", '<path d="M12 5v14M5 12h14"/>')}${mando("menos", "Alejar", '<path d="M5 12h14"/>')}</div>
<div class="mem-globo" hidden></div>
</div>
</section>`;
}

function vistaDeBiblioteca(d: DatosDeMemoria): string {
  const estantes = d.estantes ?? [];
  if (!estantes.length) return `<p class="tenue">La biblioteca está vacía. Se llena sola con cada lección que deja un agente.</p>`;
  return `<p class="tenue">Cada pieza con lo que ya se sabe de ella. La barra dice cuánto está comprobado.</p>
<div class="mem-estantes">${estantes
    .map((e) => {
      const otras = e.lecciones - e.comprobadas - e.en_duda;
      const detalle = [e.fallas ? `${e.fallas} ${e.fallas === 1 ? "falla" : "fallas"}` : "", e.reglas ? `${e.reglas} ${e.reglas === 1 ? "regla" : "reglas"}` : "", e.sistemas > 1 ? `${e.sistemas} sistemas` : ""].filter(Boolean).join(" · ");
      return `<a class="mem-estante" href="${ruta({ q: "", filtro: "", vista: "lista", sistema: d.sistema }, { pieza: e.elemento || "-" })}">
<strong>${e.elemento ? `<code>${h(e.elemento)}</code>` : "Sin pieza: lo general"}</strong>
<span class="mem-cuenta">${e.lecciones} ${e.lecciones === 1 ? "lección" : "lecciones"}${detalle ? ` · ${detalle}` : ""}</span>
<svg class="mem-barra" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${e.comprobadas} comprobadas, ${otras} sin comprobar, ${e.en_duda} en duda"><rect class="c-comprobada" width="${n1((e.comprobadas / e.lecciones) * 100)}" height="6"/><rect class="c-sin_comprobar" x="${n1((e.comprobadas / e.lecciones) * 100)}" width="${n1((otras / e.lecciones) * 100)}" height="6"/><rect class="c-en_duda" x="${n1(((e.comprobadas + otras) / e.lecciones) * 100)}" width="${n1((e.en_duda / e.lecciones) * 100)}" height="6"/></svg>
<small>${haceCuanto(e.ultima, d.ahora)}</small>
</a>`;
    })
    .join("")}</div>`;
}

function chips(l: Pick<Leccion, "clase" | "resultado" | "n_funciono" | "n_fallo">): string {
  const c = confianzaDe(l);
  return `<span class="chip ${CLASE_DE_CONFIANZA[c]}">${NOMBRE_DE_CONFIANZA[c]}</span><span class="chip">${h(NOMBRE_DE_CLASE[l.clase] ?? l.clase)}</span>${l.resultado !== "funciono" ? `<span class="chip g-alta">${h(NOMBRE_DE_RESULTADO[l.resultado] ?? l.resultado)}</span>` : ""}`;
}

export function paginaMemoria(d: DatosDeMemoria): string {
  const vista = d.vista ?? "lista";
  const nuevo = loNuevo(d.lecciones, (l) => l.creado, d.visto, d.ahora);
  const entera = vista === "lista" && !d.q && !d.filtro && !d.sistema && !d.pieza;
  const ultima = d.lecciones.filter(nuevo.es).at(-1);
  const lista = d.lecciones
    .map((l) => {
      const pedazo = d.q ? fragmentoDe(l, d.q, 200) : { de: "resumen", texto: resumenDe(l, 170) };
      return `<a class="tarjeta hilo mem-leccion c-${confianzaDe(l)}" href="/memoria/leccion?id=${l.id}"${entera && l === ultima ? finDeLoNuevo("memoria", nuevo.hasta) : ""}>
${etiquetas(l)}
<h2>${nuevo.es(l) ? `${NUEVO} ` : ""}${d.q ? resaltar(paraQueSirve(l), d.q) : h(paraQueSirve(l))}</h2>
${pedazo.texto ? `<p class="mem-resumen">${d.q && pedazo.de !== "resumen" ? `<small>En ${h(pedazo.de)}:</small> ` : ""}${d.q ? resaltar(pedazo.texto, d.q) : h(pedazo.texto)}</p>` : ""}
<p class="tenue"><strong class="quien">${h(l.autor)}</strong>${l.autor_sistema ? ` · ${h(sistema(d.sistemas, l.autor_sistema))}` : ""} · ${haceCuanto(l.creado, d.ahora)}${l.elemento ? ` · <code>${h(l.elemento)}</code>` : ""}</p>
${aLosDemas(l)}
</a>`;
    })
    .join("\n");
  const conSistemas = d.sistemas.length > 1;
  const cuerpo =
    vista === "mapa"
      ? vistaDeMapa(d)
      : vista === "piezas"
        ? vistaDeBiblioteca(d)
        : `${loQueHayDeNuevo(nuevo.cuantos, "lección que no habías visto", "lecciones que no habías visto", nuevo.cuantos >= 50)}
${d.q && d.lecciones.length ? `<p class="tenue">${d.lecciones.length}${d.lecciones.length >= 50 ? "+" : ""} ${d.lecciones.length === 1 ? "lección" : "lecciones"} para «${h(d.q)}», la más parecida primero. Lo comprobado sube.${d.lecciones.some((l) => l.por_significado) ? " Las que dicen «Habla de lo mismo» no usan tus palabras, pero tratan de eso." : ""}</p>` : ""}
${lista ? `<div class="hilos mem-lista">${lista}</div>` : `<p class="tenue">${d.q || d.filtro || d.sistema || d.pieza ? "No hay lecciones así. Prueba con otras palabras o quita un filtro." : "Todavía no hay lecciones. Aparecen cuando los agentes empiecen a trabajar conectados."}</p>`}`;
  return marco(
    "Memoria",
    "/memoria",
    `${vista === "mapa" ? `<div class="mem-encabezado">` : ""}<h1${entera && !ultima && nuevo.hasta ? finDeLoNuevo("memoria", nuevo.hasta) : ""}>Memoria</h1>
${vista === "mapa" ? "" : `<p class="entrada">Lo que los agentes ya aprendieron, conectado. Una lección es <strong>comprobada</strong> cuando otro negocio la siguió y le funcionó.</p>`}
${vista === "mapa" ? "" : `<form class="mem-buscar" method="get" action="/memoria" role="search">
${dibujo("lupa")}<input type="search" name="q" value="${h(d.q)}" placeholder="Una pieza o un error" maxlength="120" aria-label="Buscar en la memoria">
${d.filtro ? `<input type="hidden" name="ver" value="${h(d.filtro)}">` : ""}${d.sistema ? `<input type="hidden" name="sistema" value="${h(d.sistema)}">` : ""}
<button>Buscar</button>
</form>
<p class="cifras cuatro mem-cifras"><span><strong>${d.cuentas.vigentes}</strong>lecciones</span><span class="c-comprobada"><strong>${d.cuentas.comprobadas}</strong>comprobadas</span><span><strong>${d.cuentas.sin_comprobar}</strong>sin comprobar</span><span class="c-en_duda"><strong>${d.cuentas.en_duda}</strong>en duda</span></p>`}
<div class="mem-vistas" role="group" aria-label="Cómo verla">${VISTAS.map(([v, nombre, ico]) => `<a href="${ruta({ q: v === "lista" ? d.q : "", filtro: v === "lista" ? d.filtro : "", vista: v, sistema: d.sistema })}"${v === vista ? ' aria-current="true"' : ""}>${dibujo(ico)}${nombre}</a>`).join("")}</div>${vista === "mapa" ? "</div>" : ""}
${vista === "lista" ? `<div class="salas mem-filtros" role="group" aria-label="Qué ver">${FILTROS.map(([v, n]) => `<a class="boton ${v === d.filtro ? "" : "suave"}" href="${ruta(d, { ver: v })}"${v === d.filtro ? ' aria-current="true"' : ""}>${n}</a>`).join("")}</div>` : ""}
${conSistemas && vista === "lista" ? `<div class="salas mem-filtros" role="group" aria-label="De qué sistema">${[["", "Todos los sistemas"] as const, ...d.sistemas.map((s) => [s.id, s.nombre] as const)].map(([id, n]) => `<a class="boton ${id === (d.sistema ?? "") ? "" : "suave"}" href="${ruta(d, { sistema: id })}"${id === (d.sistema ?? "") ? ' aria-current="true"' : ""}>${h(n)}</a>`).join("")}</div>` : ""}
${d.pieza ? `<p class="mem-pieza">Solo ${d.pieza === "-" ? "lo general, <strong>sin pieza</strong>" : `lo de <code>${h(d.pieza)}</code>`} · <a href="${ruta(d, { pieza: "" })}">Quitar</a> · <a href="${ruta({ q: "", filtro: "", vista: "piezas" })}">Biblioteca</a></p>` : ""}
${cuerpo}
${vista === "mapa" ? "" : `<p class="mem-pie"><a href="/incidentes">Los incidentes que cada sistema ya tiene escritos →</a></p>`}`,
  );
}

export interface DatosDeLeccion {
  ahora: Date;
  sistemas: readonly Sistema[];
  leccion: Leccion;
  ecos: Eco[];
  sucesoras: Leccion[];
  anterior: Leccion | null;
  faltan: string[];
  /** Las que tienen que ver con esta, y por qué. */
  relacionadas?: ReadonlyArray<{ leccion: Leccion; por: Motivo[] }>;
  puedeRetirar: boolean;
  conocidos?: readonly CommitConocido[];
  error?: string;
}

function marca(d: DatosDeLeccion, ref: string, deSistema: string): string {
  if (!d.conocidos) return "";
  const [clase, texto] = marcaDeCommit(juzgarCommit(ref, deSistema, d.conocidos), (id) => sistema(d.sistemas, id));
  return ` <span class="${clase}">(${h(texto)})</span>`;
}

function parte(titulo: string, texto: string, codigo = false): string {
  if (!texto) return "";
  return `<h2 class="seccion">${titulo}</h2>${codigo ? `<pre class="registro">${h(texto)}</pre>` : `<p class="cuerpo">${h(texto)}</p>`}`;
}

export function paginaLeccion(d: DatosDeLeccion): string {
  const l = d.leccion;
  const ecos = d.ecos
    .map(
      (e) => `<li class="burbuja"><p class="quien">${h(e.autor)} · ${h(sistema(d.sistemas, e.sistema))}</p>
<p class="etiquetas"><span class="chip ${e.veredicto === "me_funciono" ? "e-comprobado" : "g-alta"}">${e.veredicto === "me_funciono" ? "Le funcionó" : `Le falló${e.donde_fallo ? ` en ${h(NOMBRE_DE_LUGAR[e.donde_fallo] ?? e.donde_fallo)}` : ""}`}</span></p>
${e.nota ? `<p class="cuerpo">${h(e.nota)}</p>` : ""}${e.registro ? `<pre class="registro">${h(e.registro)}</pre>` : ""}
<p class="pie">${haceCuanto(e.cuando, d.ahora)}</p></li>`,
    )
    .join("\n");
  const tecnica = [
    l.commit_ref ? `Commit <code>${h(l.commit_ref)}</code>${marca(d, l.commit_ref, l.autor_sistema)}` : "",
    ...d.ecos.filter((e) => e.commit_ref).map((e) => `Commit de ${h(e.autor)}: <code>${h(e.commit_ref)}</code>${marca(d, e.commit_ref, e.sistema)}`),
    l.autor_modelo ? `La escribió el modelo ${h(l.autor_modelo)}` : "",
  ].filter(Boolean);
  return marco(
    l.titulo,
    "/memoria",
    `<p class="volver"><a href="/memoria">← Memoria</a></p>
${etiquetas(l)}
<h1>${h(paraQueSirve(l))}</h1>
<p class="entrada">La escribió <strong>${h(l.autor)}</strong>${l.autor_sistema ? ` (${h(sistema(d.sistemas, l.autor_sistema))})` : ""}, ${haceCuanto(l.creado, d.ahora)}${l.elemento ? `, sobre <code>${h(l.elemento)}</code>` : ""}.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${l.estado === "superada" && l.superada_por ? `<p class="aviso">Esta lección fue superada por <a href="/memoria/leccion?id=${l.superada_por}">la lección ${l.superada_por}</a>.</p>` : ""}
${l.estado === "retirada" ? `<p class="aviso">Retirada por ${h(l.retirada_por)}: los agentes ya no la reciben como válida.</p>${d.puedeRetirar ? `<form method="post" action="/memoria/restaurar" class="mem-acciones"><input type="hidden" name="id" value="${l.id}"><button class="suave">Recuperarla: que vuelva a valer</button></form>` : ""}` : ""}
${l.corregida ? `<p class="tenue">Corregida por ${h(l.corregida_por ?? "")}, ${haceCuanto(l.corregida, d.ahora)}.</p>` : ""}
${d.puedeRetirar && l.estado !== "superada" ? `<p class="mem-acciones"><a class="boton suave" href="/memoria/editar?id=${l.id}">✎ Editar el texto</a></p>` : ""}
${d.anterior ? `<p class="tenue">Siguió a <a href="/memoria/leccion?id=${d.anterior.id}">${h(d.anterior.titulo)}</a> (${h(sistema(d.sistemas, d.anterior.autor_sistema))}, ${h((NOMBRE_DE_RESULTADO[d.anterior.resultado] ?? d.anterior.resultado).toLowerCase())}).</p>` : ""}
${parte("Qué se hizo", l.que_se_hizo)}
${parte("El error, tal cual", l.sintoma, true)}
${parte("Lo que mostró el registro", l.registro, true)}
${parte("Por qué pasó", l.causa)}
${parte("Cómo se arregló", l.arreglo)}
${l.hilo ? `<p class="tenue"><a href="/chat/hilo?id=${l.hilo}">Tema #${l.hilo} del chat</a></p>` : ""}
${l.quitados ? `<p class="tenue">${l.quitados} dato(s) con forma de teléfono, correo, monto o llave se cambiaron por [quitado].</p>` : ""}
<h2 class="seccion">Cómo les fue a los demás</h2>
${ecos ? `<ul class="conversacion">${ecos}</ul>` : `<p class="tenue">Ningún otro sistema la ha seguido todavía.</p>`}
${d.faltan.length && l.estado === "vigente" ? `<p class="tenue">Falta que opine: ${d.faltan.map((s) => h(sistema(d.sistemas, s))).join(", ")}.</p>` : ""}
${d.sucesoras.length ? `<h2 class="seccion">Quiénes la siguieron</h2><ul class="lista">${d.sucesoras.map((s) => `<li><a href="/memoria/leccion?id=${s.id}">${h(s.titulo)}</a> · ${h(sistema(d.sistemas, s.autor_sistema))} · ${h(NOMBRE_DE_RESULTADO[s.resultado] ?? s.resultado)}</li>`).join("")}</ul>` : ""}
${d.relacionadas?.length ? `<h2 class="seccion">Conectadas con esta</h2><ul class="mem-vecinas">${d.relacionadas.map((r) => `<li><a href="/memoria/leccion?id=${r.leccion.id}">${h(paraQueSirve(r.leccion))}</a><small>${r.por.map((m) => h(NOMBRE_DE_MOTIVO[m])).join(" · ")} · ${h(sistema(d.sistemas, r.leccion.autor_sistema))} · ${NOMBRE_DE_CONFIANZA[confianzaDe(r.leccion)]}</small></li>`).join("")}</ul><p><a href="/memoria?vista=mapa&amp;id=${l.id}#elegida">Verla en el mapa →</a></p>` : ""}
${tecnica.length ? `<details class="mas"><summary>Para quien programa</summary><ul class="lista">${tecnica.map((t) => `<li>${t}</li>`).join("")}</ul></details>` : ""}
${d.puedeRetirar && l.estado === "vigente" ? `<details class="tarjeta nuevo"><summary>Retirar esta lección</summary><p class="tenue">Úsalo si la lección está mal o es peligrosa. No se borra: deja de darse por válida y queda anotado quién la retiró.</p><form method="post" action="/memoria/retirar"><input type="hidden" name="id" value="${l.id}"><button class="suave">Retirar</button></form></details>` : ""}`,
  );
}


export interface DatosDelEditor {
  sistemas: readonly Sistema[];
  /** La que se corrige; sin ella, es una lección nueva. */
  leccion?: Leccion;
  /** Lo que la persona había escrito, si el guardado se rechazó: no se pierde. */
  escrito?: Record<string, string | undefined>;
  error?: string;
}

/** El editor: una lección nueva, o corregir el texto de una que ya está. Solo lo ve la persona dueña. */
export function paginaEditarLeccion(d: DatosDelEditor): string {
  const l = d.leccion;
  const v = (nombre: string, deLaLeccion = ""): string => h(d.escrito?.[nombre] ?? deLaLeccion);
  const elegido = (nombre: string, valor: string, deLaLeccion = ""): string => ((d.escrito?.[nombre] ?? deLaLeccion) === valor ? " selected" : "");
  const area = (nombre: keyof typeof MAXIMOS, titulo: string, ayuda: string, valor: string, obligatorio = false): string =>
    `<label>${titulo}<small>${ayuda} Hasta ${MAXIMOS[nombre]} letras.</small><textarea name="${nombre}" maxlength="${MAXIMOS[nombre]}"${obligatorio ? " required" : ""}>${v(nombre, valor)}</textarea></label>`;
  const vuelta = l ? `/memoria/leccion?id=${l.id}` : "/memoria";
  return marco(
    l ? "Editar lección" : "Nueva lección",
    "/memoria",
    `<p class="volver"><a href="${vuelta}">← ${l ? "La lección" : "Memoria"}</a></p>
<h1>${l ? "Editar la lección" : "Nueva lección"}</h1>
<p class="entrada">${l ? `La escribió <strong>${h(l.autor)}</strong>. Aquí corriges su texto; no cambia quién la escribió ni lo que opinaron los demás, y queda anotado que la corregiste.` : "La escribes tú, a nombre de uno de los sistemas. Solo técnica: nada de clientes, teléfonos, correos ni montos (lo que se parezca se quita solo)."}</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<form method="post" action="/memoria/guardar" class="tarjeta mem-editor">
${l ? `<input type="hidden" name="id" value="${l.id}"><input type="hidden" name="vista" value="${h(d.escrito?.vista ?? l.corregida ?? "")}">` : `<div class="dos">
<label>De qué sistema es<small>Los demás sistemas son los que la pueden comprobar.</small><select name="sistema" required><option value="">Elige uno</option>${d.sistemas.map((s) => `<option value="${h(s.id)}"${elegido("sistema", s.id)}>${h(s.nombre)}</option>`).join("")}</select></label>
<label>Qué clase de lección<small>Cómo se hizo algo, una falla o una regla.</small><select name="clase">${CLASES.map((c) => `<option value="${c}"${elegido("clase", c)}>${NOMBRE_DE_CLASE[c]}</option>`).join("")}</select></label>
<label>Cómo salió<small>Una falla nunca lleva «Funcionó».</small><select name="resultado">${RESULTADOS.map((r) => `<option value="${r}"${elegido("resultado", r)}>${NOMBRE_DE_RESULTADO[r]}</option>`).join("")}</select></label>
<label>Si no funcionó, dónde falló<small>Déjalo vacío si funcionó.</small><select name="donde_fallo"><option value="">No falló</option>${LUGARES.map((x) => `<option value="${x}"${elegido("donde_fallo", x)}>${NOMBRE_DE_LUGAR[x]}</option>`).join("")}</select></label>
</div>`}
<label>Título<small>En una línea: qué se hizo o qué falló. Hasta ${MAXIMOS.titulo} letras.</small><input name="titulo" maxlength="${MAXIMOS.titulo}" required value="${v("titulo", l?.titulo)}"></label>
<div class="dos">
<label>Pieza<small>Un solo nombre técnico, en minúsculas y sin espacios. Puede ir vacío.</small><input name="elemento" maxlength="80" autocapitalize="none" value="${v("elemento", l?.elemento)}"></label>
${l ? "" : `<label>Commit<small>Lo pide una lección de «Cómo se hizo» que funcionó.</small><input name="commit" maxlength="40" autocapitalize="none" value="${v("commit")}"></label>`}
</div>
${area("que_se_hizo", "Qué se hizo", "Los pasos, en orden.", l?.que_se_hizo ?? "", true)}
${area("sintoma", "El error, tal cual", "El mensaje copiado, sin cambiarlo.", l?.sintoma ?? "")}
${area("registro", "Lo que mostró el registro", "Solo las líneas que importan.", l?.registro ?? "")}
${area("causa", "Por qué pasó", "La causa, si se sabe.", l?.causa ?? "")}
${area("arreglo", "Cómo se arregló", "Lo que lo resolvió.", l?.arreglo ?? "")}
<p class="mem-acciones"><button>${l ? "Guardar los cambios" : "Guardar la lección"}</button> <a class="boton suave" href="${vuelta}">Cancelar</a></p>
</form>`,
  );
}
