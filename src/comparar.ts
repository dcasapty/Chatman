/**
 * La comparación entre sistemas hermanos. Funciones puras: reciben lo que cada sistema tiene y devuelven la matriz.
 *
 * Estados de una celda (un elemento en un sistema):
 *  - `igual`     lo tiene, y es igual al de las demás que lo tienen
 *  - `unica`     lo tiene y es la única que lo tiene
 *  - `atrasada`  lo tiene, pero otra hermana tiene una versión mayor
 *  - `distinta`  lo tiene en la misma versión que otra, pero el código no es igual
 *  - `falta`     no lo tiene
 *  - `no_aplica` no lo tiene y se decidió que no lo necesita (con motivo)
 */

export type Estado = "igual" | "unica" | "atrasada" | "distinta" | "falta" | "no_aplica";

export const ESTADOS: readonly Estado[] = ["igual", "unica", "atrasada", "distinta", "falta", "no_aplica"];

export interface Elemento {
  sistema: string;
  nombre: string;
  version: string;
  huella: string;
  /** Texto corto para mostrar (título del módulo o descripción de la herramienta). */
  texto: string;
  /** Área, para filtrar (la categoría de la herramienta; vacío en módulos). */
  categoria: string;
}

export interface Celda {
  estado: Estado;
  /** El nombre con que existe en ese sistema (puede diferir de la clave si hay un alias). */
  nombre: string;
  version: string;
  huella: string;
  motivo: string;
}

export interface Fila {
  clave: string;
  texto: string;
  categoria: string;
  celdas: Record<string, Celda>;
  /** ¿No están todos los sistemas en `igual`? (lo que se decidió «no aplica» no cuenta como diferencia) */
  diferencia: boolean;
}

export interface NoAplica {
  nombre: string;
  sistema: string;
  motivo: string;
}

/** Compara versiones con puntos («19.0.1.2.10» > «19.0.1.2.9»). Lo que no es número se compara como texto. */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split(".");
  const pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] ?? "0";
    const y = pb[i] ?? "0";
    const nx = /^\d+$/.test(x) ? Number(x) : NaN;
    const ny = /^\d+$/.test(y) ? Number(y) : NaN;
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      if (nx !== ny) return nx < ny ? -1 : 1;
    } else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

export function armarMatriz(
  sistemas: readonly string[],
  elementos: readonly Elemento[],
  alias: ReadonlyMap<string, string> = new Map(),
  noAplica: readonly NoAplica[] = [],
): Fila[] {
  const porClave = new Map<string, Map<string, Elemento>>();
  for (const elemento of elementos) {
    if (!sistemas.includes(elemento.sistema)) continue;
    const clave = alias.get(elemento.nombre) ?? elemento.nombre;
    let grupo = porClave.get(clave);
    if (!grupo) porClave.set(clave, (grupo = new Map()));
    // Dos nombres del mismo sistema que apuntan a la misma clave: gana el que se llama igual que la clave.
    const previo = grupo.get(elemento.sistema);
    if (!previo || elemento.nombre === clave) grupo.set(elemento.sistema, elemento);
  }
  const motivos = new Map(noAplica.map((n) => [`${alias.get(n.nombre) ?? n.nombre}\0${n.sistema}`, n.motivo]));

  const filas: Fila[] = [];
  for (const [clave, grupo] of porClave) {
    const presentes = [...grupo.values()];
    let mayor = presentes[0].version;
    for (const e of presentes) if (compararVersiones(e.version, mayor) > 0) mayor = e.version;
    const alDia = presentes.filter((e) => compararVersiones(e.version, mayor) === 0);
    // Entre las que están en la versión mayor: el grupo de huella más numeroso es «igual»; si hay empate, ninguno.
    const cuenta = new Map<string, number>();
    for (const e of alDia) cuenta.set(e.huella, (cuenta.get(e.huella) ?? 0) + 1);
    const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
    const referencia = orden.length === 1 || (orden.length > 1 && orden[0][1] > orden[1][1]) ? orden[0][0] : null;

    const celdas: Record<string, Celda> = {};
    let diferencia = false;
    for (const sistema of sistemas) {
      const e = grupo.get(sistema);
      let celda: Celda;
      if (!e) {
        const motivo = motivos.get(`${clave}\0${sistema}`);
        celda = { estado: motivo === undefined ? "falta" : "no_aplica", nombre: "", version: "", huella: "", motivo: motivo ?? "" };
      } else {
        let estado: Estado;
        if (compararVersiones(e.version, mayor) < 0) estado = "atrasada";
        else if (presentes.length === 1) estado = "unica";
        else if (referencia !== null && e.huella === referencia) estado = "igual";
        else estado = "distinta";
        celda = { estado, nombre: e.nombre, version: e.version, huella: e.huella, motivo: "" };
      }
      if (celda.estado !== "igual" && celda.estado !== "no_aplica") diferencia = true;
      celdas[sistema] = celda;
    }
    const conTexto = presentes.find((e) => e.texto) ?? presentes[0];
    filas.push({ clave, texto: conTexto.texto, categoria: conTexto.categoria, celdas, diferencia });
  }
  return filas.sort((a, b) => a.clave.localeCompare(b.clave));
}

/**
 * Los sistemas, juntos los que están hechos del mismo molde. Una aplicación distinta no se compara pieza a pieza con una tienda de Odoo:
 * saldría que «le faltan» todos sus módulos, y no es verdad que los necesite.
 */
export function porMolde<T extends { molde?: string }>(sistemas: readonly T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const s of sistemas) grupos.set(s.molde || "odoo", [...(grupos.get(s.molde || "odoo") ?? []), s]);
  return [...grupos.values()];
}

export interface Resumen {
  total: number;
  porEstado: Record<Estado, number>;
  /** De todo lo conocido que le aplica, qué parte tiene sin diferencias (0 a 100, entero). */
  paridad: number;
}

export function resumir(filas: readonly Fila[], sistema: string): Resumen {
  const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, 0])) as Record<Estado, number>;
  for (const fila of filas) porEstado[fila.celdas[sistema].estado] += 1;
  const aplica = filas.length - porEstado.no_aplica;
  const bien = porEstado.igual + porEstado.unica;
  return { total: filas.length, porEstado, paridad: aplica ? Math.round((bien * 100) / aplica) : 100 };
}

export interface ParecidoDeArchivos {
  iguales: number;
  distintos: string[];
  soloA: string[];
  soloB: string[];
  /** Archivos iguales sobre el total de archivos de las dos (0 a 100, entero). */
  porcentaje: number;
}

export function compararArchivos(a: Record<string, string>, b: Record<string, string>): ParecidoDeArchivos {
  const distintos: string[] = [];
  const soloA: string[] = [];
  const soloB: string[] = [];
  let iguales = 0;
  for (const [ruta, huella] of Object.entries(a)) {
    if (!(ruta in b)) soloA.push(ruta);
    else if (b[ruta] === huella) iguales += 1;
    else distintos.push(ruta);
  }
  for (const ruta of Object.keys(b)) if (!(ruta in a)) soloB.push(ruta);
  const total = iguales + distintos.length + soloA.length + soloB.length;
  return {
    iguales,
    distintos: distintos.sort(),
    soloA: soloA.sort(),
    soloB: soloB.sort(),
    porcentaje: total ? Math.round((iguales * 100) / total) : 100,
  };
}

/**
 * Posibles «misma cosa con otro nombre»: nombres que solo tiene A y nombres que solo tiene B, con las mismas
 * palabras salvo UNA (`ensenar_a_juan` / `ensenar_a_caleb`). Es una sugerencia para que una persona la confirme.
 */
export function sugerirAlias(soloA: readonly string[], soloB: readonly string[]): Array<[string, string]> {
  const pares: Array<[string, string]> = [];
  const usadosB = new Set<string>();
  for (const a of soloA) {
    const pa = a.split("_");
    if (pa.length < 2) continue;
    for (const b of soloB) {
      if (usadosB.has(b)) continue;
      const pb = b.split("_");
      if (pb.length !== pa.length) continue;
      let distintas = 0;
      for (let i = 0; i < pa.length; i += 1) if (pa[i] !== pb[i]) distintas += 1;
      if (distintas === 1) {
        pares.push([a, b]);
        usadosB.add(b);
        break;
      }
    }
  }
  return pares;
}
