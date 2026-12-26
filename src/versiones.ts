/**
 * Versiones: qué hay en vivo en cada sistema, qué hay en su rama principal, y qué tan atrás va frente a sus hermanas.
 * Todo sale de lo que Chatman ya recibe (la ficha y la salud): no entra a ningún repositorio, así que NO sabe de
 * ramas sin unir ni de qué trae cada commit.
 */
import type { Despliegue, Salud, UltimaFicha } from "./almacen";
import { compararVersiones, type Fila } from "./comparar";
import type { Sistema } from "./tipos";

/**
 *  - al_dia         lo último de la rama principal es lo que está en vivo
 *  - por_desplegar  la rama principal tiene un commit que todavía no está en vivo
 *  - sin_vivo       no se sabe qué hay en vivo (sin dirección de salud, o no respondió con su versión)
 *  - sin_ficha      el sistema todavía no ha mandado su ficha
 */
export type EstadoDeVersion = "al_dia" | "por_desplegar" | "sin_vivo" | "sin_ficha";

export interface Atraso {
  modulo: string;
  /** La versión que tiene este sistema. */
  aqui: string;
  /** La mayor que tiene alguna hermana, y quiénes la tienen. */
  mayor: string;
  quienes: string[];
}

export interface VersionDeSistema {
  sistema: Sistema;
  estado: EstadoDeVersion;
  /** El commit en vivo (12 caracteres), o vacío. */
  vivo: string;
  /** Desde cuándo Chatman lo ve en vivo (su primera vista), o vacío. */
  vivoDesde: string;
  /** Cuándo se leyó la salud por última vez. */
  saludLeida: string;
  saludEstado: string;
  baseAlDia: string;
  humo: string;
  /** El último commit de la rama principal que llegó por ficha. */
  principal: string;
  principalFecha: string;
  rama: string;
  fichaLlego: string;
  /** Si está por desplegar: desde cuándo espera (la llegada de la primera ficha posterior a lo que está en vivo). */
  esperaDesde: string;
  /** Cuántas fichas (uniones a la rama principal) llegaron después de lo que está en vivo. */
  fichasEnEspera: number;
  atrasos: Atraso[];
}

export interface Suceso {
  cuando: string;
  sistema: string;
  clase: "ficha" | "despliegue";
  commit: string;
  /** Solo en fichas: cuánto cambió frente a la ficha anterior del mismo sistema. */
  cambio?: { modulos: number; herramientas: number; pruebas: number };
}

/** ¿El commit completo de la ficha es el mismo que el abreviado de la salud? */
export function mismoCommit(completo: string, corto: string): boolean {
  return !!completo && corto.length >= 7 && completo.startsWith(corto);
}

/** Los módulos en que cada sistema va atrás de alguna hermana (sale de la misma matriz que la pantalla Matriz). */
export function atrasosDe(sistema: string, filas: readonly Fila[]): Atraso[] {
  const lista: Atraso[] = [];
  for (const fila of filas) {
    const celda = fila.celdas[sistema];
    if (!celda || celda.estado !== "atrasada") continue;
    let mayor = celda.version;
    for (const c of Object.values(fila.celdas)) if (c.version && compararVersiones(c.version, mayor) > 0) mayor = c.version;
    const quienes = Object.entries(fila.celdas).filter(([, c]) => c.version === mayor).map(([id]) => id);
    lista.push({ modulo: fila.clave, aqui: celda.version, mayor, quienes });
  }
  return lista.sort((a, b) => a.modulo.localeCompare(b.modulo));
}

export function armarVersiones(d: {
  sistemas: readonly Sistema[];
  fichas: readonly UltimaFicha[];
  /** Todas las fichas guardadas, de la más nueva a la más vieja. */
  historial: readonly UltimaFicha[];
  salud: readonly Salud[];
  despliegues: readonly Despliegue[];
  /** La matriz de módulos. */
  filas: readonly Fila[];
}): VersionDeSistema[] {
  return d.sistemas.map((sistema) => {
    const ficha = d.fichas.find((f) => f.sistema === sistema.id);
    const salud = d.salud.find((s) => s.sistema === sistema.id);
    const vivo = salud?.version ?? "";
    const ultimoDespliegue = d.despliegues.find((x) => x.sistema === sistema.id && x.version === vivo);
    const principal = ficha?.commit_sha ?? "";
    let estado: EstadoDeVersion = "sin_ficha";
    // Hay quien dice «0.1.0» y no su commit: con eso no se puede saber si va al día.
    const esCommit = /^[0-9a-f]{7,40}$/i.test(vivo);
    if (ficha) estado = !esCommit || !principal ? "sin_vivo" : mismoCommit(principal, vivo) ? "al_dia" : "por_desplegar";
    // Lo que espera: las fichas más nuevas que la última que coincide con lo que está en vivo.
    let esperaDesde = "";
    let fichasEnEspera = 0;
    if (estado === "por_desplegar") {
      const mias = d.historial.filter((f) => f.sistema === sistema.id);
      const corte = mias.findIndex((f) => mismoCommit(f.commit_sha, vivo));
      const enEspera = (corte === -1 ? mias : mias.slice(0, corte)).filter((f, i, todas) => todas.findIndex((x) => x.commit_sha === f.commit_sha) === i);
      fichasEnEspera = enEspera.length;
      // Si lo que está en vivo ya no está entre las fichas guardadas, no se sabe desde cuándo: no se inventa.
      esperaDesde = corte === -1 ? "" : enEspera[enEspera.length - 1]?.recibida ?? "";
    }
    return {
      sistema, estado, vivo, vivoDesde: ultimoDespliegue?.visto ?? "", saludLeida: salud?.cuando ?? "", saludEstado: salud?.estado ?? "",
      baseAlDia: salud?.base_al_dia ?? "", humo: salud?.humo ?? "", principal, principalFecha: ficha?.commit_fecha ?? "", rama: ficha?.rama ?? "",
      fichaLlego: ficha?.recibida ?? "", esperaDesde, fichasEnEspera, atrasos: ficha ? atrasosDe(sistema.id, d.filas) : [],
    };
  });
}

/** La línea de tiempo: fichas y despliegues juntos, de lo más nuevo a lo más viejo. */
export function lineaDeTiempo(historial: readonly UltimaFicha[], despliegues: readonly Despliegue[], tope = 60): { sucesos: Suceso[]; hay_mas: boolean } {
  const sucesos: Suceso[] = despliegues.map((x) => ({ cuando: x.visto, sistema: x.sistema, clase: "despliegue" as const, commit: x.version }));
  historial.forEach((f, i) => {
    const anterior = historial.slice(i + 1).find((x) => x.sistema === f.sistema);
    // La misma ficha reenviada (mismo commit) no es un suceso nuevo.
    if (anterior && anterior.commit_sha === f.commit_sha) return;
    sucesos.push({
      cuando: f.recibida, sistema: f.sistema, clase: "ficha", commit: f.commit_sha.slice(0, 12),
      ...(anterior ? { cambio: { modulos: f.n_modulos - anterior.n_modulos, herramientas: f.n_herramientas - anterior.n_herramientas, pruebas: f.n_pruebas - anterior.n_pruebas } } : {}),
    });
  });
  sucesos.sort((a, b) => (a.cuando < b.cuando ? 1 : a.cuando > b.cuando ? -1 : 0));
  return { sucesos: sucesos.slice(0, tope), hay_mas: sucesos.length > tope };
}
