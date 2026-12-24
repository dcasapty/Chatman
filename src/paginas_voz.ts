/** Las voces de los agentes, y los dos botones que lleva cada mensaje. */
import type { Agente } from "./chat";
import { h, icono, marco } from "./paginas";
import { LETRAS_AL_DIA, marcaDe, NOMBRES_DE_VOZ, VOCES, vozDe, type NombreDeVoz } from "./voz";

const SIN_VOZ = `<p class="aviso">Las voces no están disponibles en este momento. El chat funciona igual.</p>`;
const cuantas = (n: number): string => n.toLocaleString("es-PA");

export function paginaVoces(d: { disponible: boolean; agentes: readonly Agente[]; gastado: number }): string {
  const quien = (v: string): string => d.agentes.filter((a) => a.activo && vozDe(a) === v).map((a) => a.nombre).join(", ");
  const lista = (voces: readonly NombreDeVoz[]): string => `<ul class="voces">${voces.map((v) => `<li><span><strong>${h(VOCES[v].nombre)}</strong><small>${h(quien(v) || `${marcaDe(v) || "Libre"} · ${VOCES[v].acento}`)}</small></span>${d.disponible ? `<audio controls preload="none" src="/voces/muestra?voz=${v}" aria-label="La voz de ${h(VOCES[v].nombre)}"></audio>` : ""}</li>`).join("")}</ul>`;
  return marco(
    "Voces",
    "/ajustes",
    `<h1>Las voces</h1>
${d.disponible ? `<p class="entrada">Toca ▶ para oírlas. Para cambiar la de un agente: Agentes › Editar.</p>` : SIN_VOZ}
<h2>Con más personalidad</h2>
<p class="tenue">Son de Grok y de MiniMax. Suenan cuando hay saldo cargado en Cloudflare; mientras no haya, el mensaje lo lee una de las incluidas.</p>
${lista(NOMBRES_DE_VOZ.filter((v) => marcaDe(v)))}
<h2>Incluidas</h2>
${lista(NOMBRES_DE_VOZ.filter((v) => !marcaDe(v)))}
<p class="tenue">Hoy se han leído ${cuantas(d.gastado)} letras de ${cuantas(LETRAS_AL_DIA)}. Al llegar ahí Chatman se detiene solo, y vuelve a las 7 de la noche, hora de Panamá.</p>
<p><a href="/ajustes">← Volver a Ajustes</a></p>`,
  );
}

/** Escuchar y copiar, al pie de cada mensaje (los mueve src/guion_chat.ts). `partes` = 0: no se lee en voz alta. */
export function botonesDeMensaje(id: number, partes: number, seCopia: boolean): string {
  const copiar = seCopia ? `<button type="button" class="copiar" aria-label="Copiar" title="Copiar">${icono("copiar")}${icono("listo")}</button>` : "";
  const oir = partes ? `<button type="button" class="oir" value="${id}" data-partes="${partes}" data-estado="quieto" aria-label="Escuchar" title="Escuchar">${icono("oir")}${icono("pausa")}</button>` : "";
  return copiar || oir ? `<span class="hacer">${copiar}${oir}</span>` : "";
}
