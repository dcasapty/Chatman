/** La cara de quien habla: su foto o, si no tiene, sus iniciales. Las iniciales van siempre debajo por si la foto falta. */
import type { Agente } from "./chat";
import { h } from "./paginas";

const DE_RELLENO = new Set(["de", "del", "la", "el", "los", "las", "y"]);

export function iniciales(nombre: string): string {
  const palabras = nombre.split(/[^\p{L}\p{N}]+/u).filter((p) => p && !DE_RELLENO.has(p.toLowerCase()));
  const primera = [...(palabras[0] ?? "?")];
  const segunda = palabras.length > 1 ? [...palabras[palabras.length - 1]][0] : (primera[1] ?? "");
  return (primera[0] + segunda).toUpperCase();
}

export function rutaDeFoto(a: Pick<Agente, "id" | "foto">): string {
  // La versión cambia con cada foto: el navegador puede guardar la imagen sin enseñar nunca una vieja.
  return `/agentes/foto?id=${a.id}&amp;v=${encodeURIComponent(a.foto.slice(-8))}`;
}

/** `agente` puede faltar: una persona, o alguien que ya no está en la lista. */
export function avatar(nombre: string, agente: Pick<Agente, "id" | "foto"> | undefined, clase = ""): string {
  return `<span class="avatar ${clase}" title="${h(nombre)}" aria-hidden="true">${h(iniciales(nombre))}${agente?.foto ? `<img src="${rutaDeFoto(agente)}" alt="" loading="lazy">` : ""}</span>`;
}
