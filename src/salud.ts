/** Lee la respuesta de `/__edge/health` de un sistema hermano y la deja en una forma sola. */
import type { Salud } from "./almacen";
import { limpiar } from "./limpiador";

function comoTexto(valor: unknown): string {
  if (typeof valor === "string") return valor.slice(0, 80);
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  return "";
}

function objeto(texto: string): Record<string, unknown> | null {
  try {
    const valor: unknown = JSON.parse(texto);
    return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * El borde contesta `{borde, odoo, contenedor, detalle}`; `detalle` es el cuerpo de la salud de Odoo (un JSON en
 * texto, con `version`, `base_al_dia` y `humo`). Se busca cada dato primero arriba y luego dentro de `detalle`.
 */
export function leerSalud(sistema: string, http: number, cuerpo: string, cuando: string): Salud {
  const arriba = objeto(cuerpo) ?? {};
  const dentro = typeof arriba.detalle === "string" ? objeto(arriba.detalle) ?? {} : {};
  const dato = (clave: string): string => comoTexto(arriba[clave]) || comoTexto(dentro[clave]);
  const estado = comoTexto(arriba.odoo) || (http >= 200 && http < 300 ? "ok" : "error");
  const detalle = typeof arriba.detalle === "string" && !Object.keys(dentro).length ? arriba.detalle : "";
  return {
    sistema,
    cuando,
    estado,
    http,
    version: dato("version"),
    base_al_dia: dato("base_al_dia"),
    humo: dato("humo"),
    detalle: limpiar(detalle.slice(0, 300)).texto,
  };
}

export function sinRespuesta(sistema: string, cuando: string, motivo: string): Salud {
  return { sistema, cuando, estado: "sin_respuesta", http: 0, version: "", base_al_dia: "", humo: "", detalle: motivo.slice(0, 200) };
}
