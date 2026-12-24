/** Escuchar el chat, y las voces de los agentes. */
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import { h, marco } from "./paginas";
import { LETRAS_AL_DIA, NOMBRES_DE_VOZ, VOCES, vozDe, type Dicho } from "./voz";

const SIN_VOZ = `<p class="aviso">Las voces no están disponibles en este momento. El chat funciona igual.</p>`;
const cuantas = (n: number): string => n.toLocaleString("es-PA");

export function paginaVoces(d: { disponible: boolean; agentes: readonly Agente[]; gastado: number }): string {
  const quien = (v: string): string => d.agentes.filter((a) => a.activo && vozDe(a) === v).map((a) => a.nombre).join(", ");
  return marco(
    "Voces",
    "/ajustes",
    `<h1>Las voces</h1>
${d.disponible ? `<p class="entrada">Toca ▶ para oírlas. Para cambiar la de un agente: Agentes › Editar.</p>` : SIN_VOZ}
<ul class="voces">${NOMBRES_DE_VOZ.map((v) => `<li><span><strong>${h(VOCES[v].nombre)}</strong><small>${h(quien(v) || `Libre · ${VOCES[v].acento}`)}</small></span>${d.disponible ? `<audio controls preload="none" src="/voces/muestra?voz=${v}" aria-label="La voz de ${h(VOCES[v].nombre)}"></audio>` : ""}</li>`).join("")}</ul>
<p class="tenue">Hoy se han leído ${cuantas(d.gastado)} letras de ${cuantas(LETRAS_AL_DIA)}. Al llegar ahí Chatman se detiene solo, y vuelve a las 7 de la noche, hora de Panamá.</p>
<p><a href="/ajustes">← Volver a Ajustes</a></p>`,
  );
}

export interface DatosDeEscuchar {
  disponible: boolean;
  dichos: ReadonlyArray<Dicho & { id: number; autor: string }>;
  agentes: readonly Agente[];
  /** Cuáles van dirigidos a quien escucha. */
  paraTi: ReadonlySet<number>;
  hasta: number;
  /** Cuántos quedan fuera del resumen. */
  quedan: number;
  /** Hay todavía más atrás de los que se miraron. */
  hayMas: boolean;
  cabe: boolean;
}

export function paginaEscuchar(d: DatosDeEscuchar): string {
  const de = new Map(d.agentes.map((a) => [a.nombre, a]));
  const cuerpo = !d.disponible
    ? SIN_VOZ
    : !d.dichos.length
      ? `<p class="entrada">Estás al día: no hay nada nuevo que oír.</p>`
      : `${d.cabe ? `<audio class="lector" controls preload="none" src="/escuchar/audio?ids=${d.dichos.map((x) => x.id).join(",")}" aria-label="Lo nuevo del chat"></audio><p class="tenue">Toca ▶ y espera unos segundos: se está preparando la voz.</p>` : `<p class="aviso">Por hoy se acabó lo gratis. La voz vuelve a las 7 de la noche, hora de Panamá; el texto sigue abajo.</p>`}
<form method="post" action="/escuchar/oido"><input type="hidden" name="hasta" value="${d.hasta}"><button${d.cabe ? "" : ' class="suave"'}>Ya los oí</button></form>
${d.quedan ? `<p class="tenue">Hay ${d.hayMas ? `más de ${d.quedan} mensajes que no caben` : d.quedan === 1 ? "otro mensaje que no cabe" : `otros ${d.quedan} mensajes que no caben`} en este resumen: ${d.quedan === 1 && !d.hayMas ? "está" : "están"} en el <a href="/chat">chat</a>.</p>` : ""}
<h2>Lo que vas a oír</h2>
<ol class="se-oye">${d.dichos.map((x) => `<li>${avatar(x.autor, de.get(x.autor), "")}<div><strong>${h(x.autor)}</strong><small>${d.paraTi.has(x.id) ? "Para ti · " : ""}${h(VOCES[x.voz].nombre)}</small><p>${h(x.texto.slice(x.texto.indexOf(": ") + 2))}</p></div></li>`).join("")}</ol>`;
  return marco("Escuchar", "/chat", `<p class="volver"><a href="/chat">← Chat</a></p><h1>Escuchar el chat</h1>\n${cuerpo}`);
}
