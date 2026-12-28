/**
 * La red de la memoria: cómo se conectan las lecciones entre sí, qué pedazo de una lección contesta una pregunta y
 * dónde va cada una en el dibujo. Todo aquí es cuenta pura: no toca la base ni llama a ningún modelo, así que no gasta.
 *
 * La idea viene de la memoria de Agents Office (notas = neuronas, enlaces = sinapsis), adaptada a lo que Chatman guarda:
 *  - CONEXIONES que nadie tuvo que escribir: la misma pieza, el mismo error, «seguí la lección 12», el mismo tema del
 *    chat, una lección que NOMBRA la pieza de otra, y dos que dicen casi lo mismo con otras palabras.
 *  - RESUMEN y FRAGMENTO: unas pocas líneas en vez del texto entero. Es lo que le ahorra lectura a un agente.
 *  - PRESUPUESTO: se entrega lo mejor primero y se para al llegar a un tamaño; nunca se corta a escondidas (se dice).
 */
import type { Leccion } from "./memoria";
import { palabrasDeBusqueda, tituloLlano } from "./texto";

export const MOTIVOS = ["sigue", "error", "pieza", "nombra", "tema", "parecida", "significado"] as const;
export type Motivo = (typeof MOTIVOS)[number];

export const NOMBRE_DE_MOTIVO: Record<Motivo, string> = {
  sigue: "Una siguió a la otra",
  error: "El mismo error",
  pieza: "La misma pieza",
  nombra: "Nombra su pieza",
  tema: "El mismo tema del chat",
  parecida: "Dicen algo parecido",
  significado: "Significan algo parecido",
};

/** Lo que hace falta de una lección para conectarla y dibujarla. */
export type Nodo = Pick<
  Leccion,
  "id" | "clase" | "titulo" | "elemento" | "resultado" | "firma_error" | "sigue_a" | "hilo" | "autor_sistema" | "n_funciono" | "n_fallo" | "n_sin_prueba" | "creado" | "que_se_hizo" | "causa" | "arreglo" | "sintoma"
>;

export interface Conexion {
  a: number;
  b: number;
  por: Motivo[];
}

const frase = (texto: string): string => ` ${tituloLlano(texto)} `;
const textoDe = (n: Nodo): string => `${n.titulo} ${n.que_se_hizo} ${n.sintoma} ${n.causa} ${n.arreglo}`;

/** Qué tan parecido tiene que ser lo que dicen dos lecciones (0 a 1) para unirlas. Más bajo, une cosas que no tienen que ver. */
export const MINIMO_PARECIDO = 0.3;

/** Las palabras que distinguen a cada lección de las demás, con su peso: las que salen en casi todas pesan poco. */
function pesos(nodos: readonly Nodo[]): Map<number, Map<string, number>> {
  const veces = new Map<string, number>();
  const cuenta = nodos.map((n) => {
    const c = new Map<string, number>();
    for (const p of palabrasLargas(textoDe(n))) c.set(p, (c.get(p) ?? 0) + 1);
    for (const p of c.keys()) veces.set(p, (veces.get(p) ?? 0) + 1);
    return c;
  });
  const salida = new Map<number, Map<string, number>>();
  nodos.forEach((n, i) => {
    const todas = [...cuenta[i]].map(([p, v]) => [p, (1 + Math.log(v)) * Math.log(1 + nodos.length / veces.get(p)!)] as const);
    const mejores = todas.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 24);
    const largo = Math.hypot(...mejores.map(([, v]) => v)) || 1;
    salida.set(n.id, new Map(mejores.map(([p, v]) => [p, v / largo])));
  });
  return salida;
}

/** Todas las palabras que cuentan de un texto largo (sin el tope de 12 de una pregunta). */
function palabrasLargas(texto: string): string[] {
  const salida: string[] = [];
  for (let i = 0; i < texto.length; i += 400) salida.push(...palabrasDeBusqueda(texto.slice(i, i + 460)));
  return salida;
}

/**
 * Las conexiones entre un grupo de lecciones. Cada par sale una vez, con todos sus motivos. Donde muchas comparten lo
 * mismo (una pieza con veinte lecciones) se unen en estrella a la primera, no todas con todas: el dibujo se lee y la
 * cuenta no se dispara.
 */
export function conexiones(nodos: readonly Nodo[]): Conexion[] {
  const porPar = new Map<string, Conexion>();
  const unir = (a: number, b: number, por: Motivo): void => {
    if (a === b) return;
    const [x, y] = a < b ? [a, b] : [b, a];
    const clave = `${x}-${y}`;
    const c = porPar.get(clave) ?? porPar.set(clave, { a: x, b: y, por: [] }).get(clave)!;
    if (!c.por.includes(por)) c.por.push(por);
  };
  const ids = new Set(nodos.map((n) => n.id));
  const enEstrella = (clave: (n: Nodo) => string, por: Motivo): Map<string, Nodo> => {
    const primero = new Map<string, Nodo>();
    for (const n of [...nodos].sort((x, y) => x.id - y.id)) {
      const k = clave(n);
      if (!k) continue;
      const p = primero.get(k);
      if (p) unir(p.id, n.id, por);
      else primero.set(k, n);
    }
    return primero;
  };
  for (const n of nodos) if (n.sigue_a && ids.has(n.sigue_a)) unir(n.id, n.sigue_a, "sigue");
  enEstrella((n) => n.firma_error, "error");
  const piezas = enEstrella((n) => n.elemento, "pieza");
  enEstrella((n) => (n.hilo ? String(n.hilo) : ""), "tema");
  // Una lección que nombra la pieza de otra sin ser la suya: el enlace que a nadie se le ocurrió escribir.
  const nombres = [...piezas].filter(([nombre]) => nombre.length >= 5).map(([nombre, n]) => [frase(nombre), nombre, n.id] as const);
  for (const n of nodos) {
    const cuerpo = frase(textoDe(n));
    for (const [buscada, nombre, id] of nombres) if (nombre !== n.elemento && cuerpo.includes(buscada)) unir(n.id, id, "nombra");
  }
  // Las que dicen casi lo mismo con otras palabras: a cada una, sus dos más parecidas, si pasan del mínimo.
  const peso = pesos(nodos);
  for (const n of nodos) {
    const mio = peso.get(n.id)!;
    const cerca: Array<[number, number]> = [];
    for (const otro of nodos) {
      if (otro.id === n.id) continue;
      const suyo = peso.get(otro.id)!;
      let suma = 0;
      for (const [p, v] of mio) suma += v * (suyo.get(p) ?? 0);
      if (suma >= MINIMO_PARECIDO) cerca.push([suma, otro.id]);
    }
    for (const [, id] of cerca.sort((x, y) => y[0] - x[0] || x[1] - y[1]).slice(0, 2)) unir(n.id, id, "parecida");
  }
  return [...porPar.values()].sort((x, y) => x.a - y.a || x.b - y.b);
}

/** Lo que una lección dice en pocas líneas: qué se hizo, por qué pasó y cómo se arregló. Sin el registro. */
export function resumenDe(l: Pick<Leccion, "que_se_hizo" | "causa" | "arreglo">, maximo = 320): string {
  const primera = (texto: string): string => (/^[\s\S]*?[.!?](?=\s|$)/.exec(texto.trim())?.[0] ?? texto.trim()).replace(/\s+/g, " ");
  const partes = [primera(l.que_se_hizo), l.causa ? `Causa: ${primera(l.causa)}` : "", l.arreglo ? `Arreglo: ${primera(l.arreglo)}` : ""].filter(Boolean);
  const junto = partes.join(" ");
  return junto.length > maximo ? `${junto.slice(0, maximo - 1).trimEnd()}…` : junto;
}

const CAMPOS_DE_FRAGMENTO = ["sintoma", "arreglo", "causa", "que_se_hizo", "registro"] as const;
const NOMBRE_DE_CAMPO: Record<(typeof CAMPOS_DE_FRAGMENTO)[number], string> = { sintoma: "el error", arreglo: "el arreglo", causa: "la causa", que_se_hizo: "lo que se hizo", registro: "el registro" };

export interface Pedazo {
  texto: string;
  /** Cuántas palabras buscadas (distintas) trae, cuáles, y lo que suman sus pesos. */
  aciertos: number;
  halladas: string[];
  puntos: number;
}

/**
 * El pedazo de un texto que mejor contesta la pregunta: la frase con más palabras buscadas. Si la frase es larga (una tabla, un
 * párrafo sin puntos), el tramo donde están más juntas. `pesos`: cuánto vale cada palabra; sin él, todas igual.
 */
export function mejorFrase(texto: string, raices: readonly string[], maximo = 220, pesos?: ReadonlyMap<string, number>): Pedazo {
  let mejor: Pedazo = { texto: "", aciertos: 0, halladas: [], puntos: 0 };
  const vale = (halladas: readonly string[]): number => halladas.reduce((n, r) => n + (pesos?.get(r) ?? 1), 0);
  // Un documento parte sus renglones a mitad de la frase: un renglón nuevo solo separa si empieza un punto de lista, una fila o un título.
  for (const frase of texto.split(/(?<=[.!?])\s+|\n\s*\n|\n(?=\s*(?:[-*|#>]|\d+[.)]\s))/)) {
    const trozo = frase.replace(/\s+/g, " ").trim();
    const sitios: Array<{ en: number; fin: number; raices: string[] }> = [];
    for (const m of trozo.matchAll(/[\p{L}\p{N}_]+/gu)) {
      const partes = tituloLlano(m[0]).split(" ");
      const suyas = raices.filter((r) => partes.some((p) => p.startsWith(r)));
      if (suyas.length) sitios.push({ en: m.index, fin: m.index + m[0].length, raices: suyas });
    }
    if (!sitios.length || vale([...new Set(sitios.flatMap((x) => x.raices))]) <= mejor.puntos) continue;
    const entera = trozo.length <= maximo;
    for (const primero of entera ? sitios.slice(0, 1) : sitios) {
      // Un poco de lo de antes, para que se entienda, sin partir la palabra.
      // Dentro de una ruta larga no hay espacio antes: el primero viene después de la palabra, y cortar ahí la dejaría fuera.
      const espacio = trozo.indexOf(" ", primero.en - 60) + 1;
      const desde = entera || primero.en <= 60 ? 0 : espacio && espacio <= primero.en ? espacio : primero.en;
      const hasta = entera ? trozo.length : desde + maximo - 2;
      const halladas = [...new Set(sitios.filter((x) => x.en >= desde && x.fin <= hasta).flatMap((x) => x.raices))];
      const puntos = vale(halladas);
      if (puntos > mejor.puntos) mejor = { texto: entera ? trozo : `${desde ? "…" : ""}${trozo.slice(desde, hasta).trim()}${hasta < trozo.length ? "…" : ""}`, aciertos: halladas.length, halladas, puntos };
    }
  }
  return mejor;
}

/** De una lección, el pedazo que contesta la pregunta. Sin palabras que coincidan, su resumen. */
export function fragmentoDe(l: Pick<Leccion, (typeof CAMPOS_DE_FRAGMENTO)[number]>, pregunta: string, maximo = 220): { de: string; texto: string } {
  const raices = palabrasDeBusqueda(pregunta);
  let mejor = { de: "", texto: "", aciertos: 0 };
  for (const campo of CAMPOS_DE_FRAGMENTO) {
    if (!l[campo]) continue;
    const f = mejorFrase(l[campo], raices, maximo);
    if (f.aciertos > mejor.aciertos) mejor = { de: NOMBRE_DE_CAMPO[campo], ...f };
  }
  return mejor.aciertos ? { de: mejor.de, texto: mejor.texto } : { de: "resumen", texto: resumenDe(l, maximo) };
}

export interface Punto {
  x: number;
  y: number;
}

/**
 * Dónde va cada lección en el dibujo, en un cuadro de 0 a 1. Cada sistema tira de las suyas hacia su rincón, las que
 * están conectadas se acercan y todas se empujan un poco para no taparse. Sale siempre igual con los mismos datos (no
 * hay azar): la página se puede guardar en memoria y dos personas ven el mismo dibujo.
 */
export function acomodar(nodos: readonly Nodo[], lazos: readonly Conexion[], vueltas = 70): Map<number, Punto> {
  const sistemas = [...new Set(nodos.map((n) => n.autor_sistema))].sort();
  const ancla = new Map<string, Punto>(
    sistemas.map((s, i) => {
      const giro = (i / sistemas.length) * 2 * Math.PI - Math.PI / 2;
      return [s, sistemas.length < 2 ? { x: 0.5, y: 0.5 } : { x: 0.5 + 0.34 * Math.cos(giro), y: 0.5 + 0.34 * Math.sin(giro) }];
    }),
  );
  const cuantos = new Map<string, number>();
  const p = nodos.map((n) => {
    const i = cuantos.get(n.autor_sistema) ?? 0;
    cuantos.set(n.autor_sistema, i + 1);
    const a = ancla.get(n.autor_sistema)!;
    const radio = 0.035 * Math.sqrt(i + 0.5);
    return { x: a.x + radio * Math.cos(i * 2.39996), y: a.y + radio * Math.sin(i * 2.39996) };
  });
  const indice = new Map(nodos.map((n, i) => [n.id, i]));
  const tramos = lazos.flatMap((c) => {
    const a = indice.get(c.a);
    const b = indice.get(c.b);
    if (a === undefined || b === undefined) return [];
    const fuerte = c.por.some((m) => m === "sigue" || m === "error" || m === "pieza");
    return [{ a, b, largo: fuerte ? 0.05 : 0.1, tiron: fuerte ? 0.09 : 0.012 }];
  });
  const empuje = 0.0009 / Math.max(1, Math.sqrt(nodos.length / 40));
  for (let vuelta = 0; vuelta < vueltas; vuelta++) {
    const paso = 0.05 * (1 - vuelta / vueltas) + 0.004;
    const dx = new Float64Array(p.length);
    const dy = new Float64Array(p.length);
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        let x = p[i].x - p[j].x;
        let y = p[i].y - p[j].y;
        if (!x && !y) (x = 0.001 * ((i % 7) - 3 || 1)), (y = 0.001 * ((j % 5) - 2 || 1));
        const d2 = Math.max(x * x + y * y, 0.0004);
        const f = empuje / d2;
        dx[i] += x * f; dy[i] += y * f; dx[j] -= x * f; dy[j] -= y * f;
      }
      const a = ancla.get(nodos[i].autor_sistema)!;
      dx[i] += (a.x - p[i].x) * 0.05;
      dy[i] += (a.y - p[i].y) * 0.05;
    }
    for (const t of tramos) {
      const x = p[t.b].x - p[t.a].x;
      const y = p[t.b].y - p[t.a].y;
      const d = Math.hypot(x, y) || 0.001;
      const f = ((d - t.largo) / d) * t.tiron;
      dx[t.a] += x * f; dy[t.a] += y * f; dx[t.b] -= x * f; dy[t.b] -= y * f;
    }
    for (let i = 0; i < p.length; i++) {
      const d = Math.hypot(dx[i], dy[i]);
      const k = d > paso ? paso / d : 1;
      p[i].x += dx[i] * k;
      p[i].y += dy[i] * k;
    }
  }
  // Se estira para llenar el cuadro, dejando orilla.
  const xs = p.map((q) => q.x);
  const ys = p.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const escala = (v: number, a: number, b: number): number => (b - a < 1e-6 ? 0.5 : 0.06 + (0.88 * (v - a)) / (b - a));
  return new Map(nodos.map((n, i) => [n.id, { x: escala(p[i].x, x0, x1), y: escala(p[i].y, y0, y1) }]));
}

/**
 * Reparte un presupuesto de letras entre varios textos, en orden: lo primero entra entero si cabe; lo que no cabe se
 * queda fuera y se cuenta, para decirlo. Nada se corta a medias.
 */
export function conPresupuesto<T>(lista: readonly T[], largo: (t: T) => number, presupuesto: number): { caben: T[]; fuera: number } {
  const caben: T[] = [];
  let gastado = 0;
  for (const t of lista) {
    const n = largo(t);
    if (caben.length && gastado + n > presupuesto) break;
    caben.push(t);
    gastado += n;
  }
  return { caben, fuera: lista.length - caben.length };
}
