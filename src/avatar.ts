/** La cara de quien habla: su foto o, si no tiene, sus iniciales. Las iniciales van siempre debajo por si la foto falta. */
import type { Agente } from "./chat";
import { h, icono } from "./paginas";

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

/**
 * La casilla para subir una foto: la misma para un agente y para una persona. El botón lo dibuja el panel, porque el del
 * navegador sale en el idioma del aparato. «required» no obliga a nada (el botón de guardar lleva `formnovalidate` y el
 * servidor revisa lo demás): es como los estilos saben, sin guion, si ya hay una foto escogida.
 */
export function campoDeFoto(conMedia: boolean): string {
  return conMedia
    ? `<label class="ancho adjuntar foto">${icono("clip")}<span>Foto o logo (PNG, JPG, WebP o GIF, hasta 5 MB). Se ve en un círculo: mejor cuadrada.</span><input class="oculto" type="file" name="archivos" accept="image/png,image/jpeg,image/webp,image/gif" required aria-required="false"><span class="boton suave elegir-foto">Elegir foto</span><span class="foto-lista" aria-hidden="true">Foto elegida. Falta guardar.</span></label>`
    : `<p class="tenue ancho">Para subir fotos falta conectar el depósito de archivos.</p>`;
}
