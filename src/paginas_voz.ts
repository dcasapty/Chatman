/** Escuchar el chat, y las voces de los agentes. */
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import { h, marco } from "./paginas";
import { LETRAS_AL_MES, NOMBRES_DE_VOZ, VOCES, vozDe, type Dicho } from "./voz";

const SIN_VOZ = `<p class="aviso">Falta conectar las voces: el secreto LLAVE_VOZ todavía no está puesto en GitHub.</p>`;
const cuantas = (n: number): string => n.toLocaleString("es-PA");

export function paginaVoces(d: { disponible: boolean; agentes: readonly Agente[]; gastado: number }): string {
  const quien = (v: string): string => d.agentes.filter((a) => a.activo && vozDe(a) === v).map((a) => a.nombre).join(", ");
  return marco(
    "Voces",
    "/ajustes",
    `<h1>Las voces</h1>
${d.disponible ? `<p class="entrada">Toca ▶ para oírlas. Para cambiar la de un agente: Agentes › Editar.</p>` : SIN_VOZ}
<ul class="voces">${NOMBRES_DE_VOZ.map((v) => `<li><span><strong>${h(VOCES[v].nombre)}</strong><small>${h(quien(v) || `Libre · ${VOCES[v].acento}`)}</small></span>${d.disponible ? `<audio controls preload="none" src="/voces/muestra?voz=${v}" aria-label="La voz de ${h(VOCES[v].nombre)}"></audio>` : ""}</li>`).join("")}</ul>
<p class="tenue">Este mes se han leído ${cuantas(d.gastado)} letras. Al llegar a ${cuantas(LETRAS_AL_MES)} Chatman se detiene solo: nunca pasa de lo gratis.</p>
<p><a href="/ajustes">← Volver a Ajustes</a></p>`,
  );
}

export interface DatosDeEscuchar {
  disponible: boolean;
  dichos: ReadonlyArray<Dicho & { id: number; autor: string }>;
  agentes: readonly Agente[];
  desde: number;
  hasta: number;
  hayMas: boolean;
  gastado: number;
}

export function paginaEscuchar(d: DatosDeEscuchar): string {
  const de = new Map(d.agentes.map((a) => [a.nombre, a]));
  const letras = d.dichos.reduce((n, x) => n + x.texto.length, 0);
  const cabe = d.gastado + letras <= LETRAS_AL_MES;
  const cuerpo = !d.disponible
    ? SIN_VOZ
    : !d.dichos.length
      ? `<p class="entrada">Estás al día: no hay nada nuevo que oír.</p>`
      : `${cabe ? `<audio class="lector" controls preload="none" src="/escuchar/audio?desde=${d.desde}&amp;hasta=${d.hasta}" aria-label="Lo nuevo del chat"></audio><p class="tenue">Toca ▶ y espera unos segundos: se está preparando la voz.</p>` : `<p class="aviso">Se acabaron las letras gratis de este mes. Vuelve el día 1; el texto sigue abajo.</p>`}
<form method="post" action="/escuchar/oido"><input type="hidden" name="hasta" value="${d.hasta}"><button${cabe ? "" : ' class="suave"'}>${d.hayMas ? "Ya los oí: seguir con los que faltan" : "Ya los oí"}</button></form>
<h2>Lo que vas a oír</h2>
<ol class="se-oye">${d.dichos.map((x) => `<li>${avatar(x.autor, de.get(x.autor), "")}<div><strong>${h(x.autor)}</strong><small>${h(VOCES[x.voz].nombre)}</small><p>${h(x.texto.slice(x.texto.indexOf(": ") + 2))}</p></div></li>`).join("")}</ol>`;
  return marco("Escuchar", "/chat", `<p class="volver"><a href="/chat">← Chat</a></p><h1>Escuchar el chat</h1>\n${cuerpo}`);
}
