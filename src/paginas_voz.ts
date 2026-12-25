/** Las voces de los agentes, y los dos botones que lleva cada mensaje. */
import type { Agente } from "./chat";
import type { VozGuardada } from "./elevenlabs";
import { h, icono, marco } from "./paginas";
import { claveDeVoz, esDeFuera, LETRAS_AL_DIA, NOMBRES_DE_VOZ, VOCES, vozDe, type NombreDeVoz } from "./voz";

const SIN_VOZ = `<p class="aviso">Las voces no están disponibles en este momento. El chat funciona igual.</p>`;
const cuantas = (n: number): string => n.toLocaleString("es-PA");
/** Lo que dice ElevenLabs cuando no contesta bien, en palabras. */
const PORQUES: Record<string, string> = {
  invalid_api_key: "ElevenLabs ya no acepta la llave: hay que crear otra y guardarla en GitHub.",
  missing_permissions: "A la llave le falta el permiso de ver las voces.",
  quota_exceeded: "Se acabó el saldo de ElevenLabs.",
};

export function paginaVoces(d: { disponible: boolean; agentes: readonly Agente[]; gastado: number; guardadas: { voces: readonly VozGuardada[]; falla: string } | null; listo: boolean }): string {
  const suyas = (d.guardadas?.voces ?? []).map((v) => ({ clave: claveDeVoz(v) as NombreDeVoz, nombre: v.nombre, acento: v.acento || "ElevenLabs" }));
  const casa = NOMBRES_DE_VOZ.map((v) => ({ clave: v as NombreDeVoz, nombre: VOCES[v].nombre as string, acento: VOCES[v].acento as string }));
  const activos = d.agentes.filter((a) => a.activo);
  const quien = (v: NombreDeVoz): string => activos.filter((a) => vozDe(a) === v).map((a) => a.nombre).join(", ");
  const lista = (voces: typeof casa): string =>
    `<ul class="voces">${voces.map((v) => `<li><span><strong>${h(v.nombre)}</strong><small>${h(quien(v.clave) || v.acento)}</small></span>${d.disponible ? `<audio controls preload="none" src="/voces/muestra?voz=${v.clave}" aria-label="La voz de ${h(v.nombre)}"></audio>` : ""}</li>`).join("")}</ul>`;
  const grupo = (titulo: string, voces: typeof casa, actual: NombreDeVoz): string =>
    voces.length ? `<optgroup label="${titulo}">${voces.map((v) => `<option value="${v.clave}"${v.clave === actual ? " selected" : ""}>${h(v.nombre)} · ${h(v.acento)}</option>`).join("")}</optgroup>` : "";
  const elige = (a: Agente): string => {
    const actual = vozDe(a);
    // Si hoy no se pudo leer la lista, o la quitó de allá, la que tiene no se pierde al guardar.
    const perdida = esDeFuera(actual) && !suyas.some((v) => v.clave === actual) ? `<option value="${actual}" selected>La que tiene hoy</option>` : "";
    return `<label>${h(a.nombre)} <select name="voz-${a.id}">${perdida}${grupo("Tus voces de ElevenLabs", suyas, actual)}${grupo("Incluidas", casa, actual)}</select></label>`;
  };
  const fuera = !d.guardadas
    ? ""
    : `<h2>Tus voces de ElevenLabs</h2>
${d.guardadas.falla ? `<p class="aviso" role="alert">${PORQUES[d.guardadas.falla] ?? `ElevenLabs no contestó bien (${h(d.guardadas.falla)}). Prueba en un momento.`} Mientras tanto, el chat lo leen las incluidas.</p>` : suyas.length ? lista(suyas) : `<p class="vacio">Todavía no has guardado ninguna. En la biblioteca de ElevenLabs, toca el <strong>+</strong> de la que te guste y vuelve a abrir esta pantalla.</p>`}`;
  return marco(
    "Voces",
    "/ajustes",
    `<h1>Las voces</h1>
${d.listo ? `<p class="aviso bien" role="status">Guardado. Así te leen desde ahora.</p>` : ""}
${d.disponible ? `<p class="entrada">Escoge quién habla con cuál y toca ▶ más abajo para oírlas.</p>` : SIN_VOZ}
${activos.length ? `<form method="post" action="/voces" class="reparto">${activos.map(elige).join("")}<button>Guardar</button></form>` : ""}
${fuera}
<h2>Incluidas</h2>
${lista(casa)}
<p class="tenue">Hoy se han leído ${cuantas(d.gastado)} letras de ${cuantas(LETRAS_AL_DIA)}. Al llegar ahí Chatman se detiene solo, y vuelve a las 7 de la noche, hora de Panamá.${d.guardadas ? " Lo que leen las de ElevenLabs gasta de tu saldo allá y pasa por esa empresa; si no salen, lee una incluida." : ""}</p>
<p><a href="/ajustes">← Volver a Ajustes</a></p>`,
  );
}

/** Escuchar y copiar, al pie de cada mensaje (los mueve src/guion_chat.ts). `partes` = 0: no se lee en voz alta. */
export function botonesDeMensaje(id: number, partes: number, seCopia: boolean): string {
  const copiar = seCopia ? `<button type="button" class="copiar" aria-label="Copiar" title="Copiar">${icono("copiar")}${icono("listo")}</button>` : "";
  const oir = partes ? `<button type="button" class="oir" value="${id}" data-partes="${partes}" data-estado="quieto" aria-label="Escuchar" title="Escuchar">${icono("oir")}${icono("pausa")}</button>` : "";
  return copiar || oir ? `<span class="hacer">${copiar}${oir}</span>` : "";
}
