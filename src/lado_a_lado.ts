/**
 * Comparar varios negocios a la vez: escoger cuáles y verlos lado a lado. Lo que sale de GitHub (cambios y trabajos sin unir) se
 * compara aunque el negocio todavía no mande su reporte; lo que tiene por dentro, cuando llega el primero.
 */
import type { UltimaFicha } from "./almacen";
import { diaDePanama } from "./chat";
import { h } from "./paginas";
import type { MovimientoDelDia } from "./repos";
import { SIN_UNIR, type RamasDe } from "./ramas";
import type { Sistema } from "./tipos";

export const DIAS_LADO_A_LADO = 30;
export const desdeCuando = (ahora: Date): string => diaDePanama(new Date(ahora.getTime() - (DIAS_LADO_A_LADO - 1) * 86400000));

/** Lo escogido, para ponerlo en un enlace: «&con=uno&con=dos». Vacío = todos. */
export const conCuales = (elegidos: readonly Sistema[]): string => elegidos.map((s) => `&amp;con=${encodeURIComponent(s.id)}`).join("");

/** Un toque pone y otro quita. `resto`: lo demás que lleva la dirección (qué se mira). */
export function escogerNegocios(sistemas: readonly Sistema[], elegidos: readonly Sistema[], resto = ""): string {
  if (sistemas.length < 2) return "";
  const pildora = (a: string, texto: string, puesta: boolean): string => `<a class="boton${puesta ? "" : " suave"}" href="/matriz${a ? `?${a.replace(/^&amp;/, "")}` : ""}"${puesta ? ' aria-current="true"' : ""}>${texto}</a>`;
  const esta = (s: Sistema): boolean => elegidos.some((e) => e.id === s.id);
  const uno = (s: Sistema): string => pildora(resto + conCuales(esta(s) ? elegidos.filter((e) => e.id !== s.id) : sistemas.filter((x) => x.id === s.id || esta(x))), h(s.nombre), esta(s));
  const guia = !elegidos.length ? "Toca los que quieras comparar: dos, tres o los que sean." : elegidos.length === 1 ? "Toca otro para compararlos." : "Un toque pone y otro quita.";
  return `<div class="salas enteras" role="navigation" aria-label="Qué negocios comparar">${pildora(resto, "Todos", !elegidos.length)}${sistemas.map(uno).join("")}</div><p class="tenue guia">${guia}</p>`;
}

export interface DatosLadoALado {
  sistemas: readonly Sistema[];
  fichas: readonly UltimaFicha[];
  movimiento: readonly MovimientoDelDia[];
  ramas: readonly RamasDe[];
}

/** Una medida, con una barra por negocio y todas con la misma escala. `null` = no se sabe todavía: nunca se pinta como cero. */
function medida(titulo: string, apoyo: string, falta: string, filas: ReadonlyArray<[nombre: string, valor: number | null]>): string {
  const tope = Math.max(1, ...filas.map(([, v]) => v ?? 0));
  return `<figure><figcaption><strong>${titulo}</strong><small>${apoyo}</small></figcaption><ul>${filas
    .map(([nombre, v]) => `<li><span>${h(nombre)}</span>${v === null ? `<em>${falta}</em>` : `<b>${v.toLocaleString("es-PA")}</b><span class="tramo" aria-hidden="true">${v ? `<i class="l${Math.max(1, Math.round((v / tope) * 20))}"></i>` : ""}</span>`}</li>`)
    .join("")}</ul></figure>`;
}

export function ladoALado(d: DatosLadoALado): string {
  const con = (cuanto: (s: Sistema) => number | null): Array<[string, number | null]> => d.sistemas.map((s) => [s.nombre, cuanto(s)]);
  const ficha = (s: Sistema): UltimaFicha | undefined => d.fichas.find((f) => f.sistema === s.id);
  const deRamas = (s: Sistema): RamasDe | undefined => d.ramas.find((r) => r.sistema === s.id && r.leido);
  return `<section class="tarjeta lado-a-lado"><h2>Lado a lado</h2><div class="medidas">
${medida("Cambios", `Los últimos ${DIAS_LADO_A_LADO} días, en su repositorio`, "sin leer todavía", con((s) => (s.repo_leido ? d.movimiento.filter((m) => m.sistema === s.id).reduce((n, m) => n + m.n, 0) : null)))}
${medida("Trabajos sin unir", "Ramas que siguen abiertas", "sin leer todavía", con((s) => deRamas(s)?.ramas.filter((r) => SIN_UNIR.includes(r.estado)).length ?? null))}
${medida("Herramientas", "Lo que su asistente puede hacer", "sin reporte todavía", con((s) => ficha(s)?.n_herramientas ?? null))}
${medida("Módulos", "Las partes de que está hecho", "sin reporte todavía", con((s) => ficha(s)?.n_modulos ?? null))}
${medida("Pruebas", "Archivos que revisan que nada se rompa", "sin reporte todavía", con((s) => ficha(s)?.n_pruebas ?? null))}
</div></section>`;
}
