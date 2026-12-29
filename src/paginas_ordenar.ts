/** «Archivar varios temas»: una lista con casillas y un solo botón. La pidió la persona dueña el 2026-12-28, para empezar de nuevo sin ir tema por tema. */
import type { Hilo } from "./chat";
import { h, haceCuanto, marco } from "./paginas";

/** Cuántos temas se archivan de una vez. */
export const MAX_POR_ARCHIVADA = 60;

const plazoVigente = (t: Hilo, ahora: Date): boolean => t.estado === "tomado" && Date.parse(t.tomado_hasta) > ahora.getTime();

/** Lo que sale marcado sin pedirlo: lo resuelto y lo que es solo de consulta. Nunca un tema de trabajo que sigue abierto. */
export const seSugiere = (t: Hilo): boolean => t.estado === "resuelto" || (t.estado === "abierto" && (t.tipo === "novedad" || t.tipo === "aviso"));

export interface DatosDeOrdenar {
  hilos: readonly Hilo[];
  marcados: ReadonlySet<number>;
  ahora: Date;
  listo?: number;
  fallaron?: readonly number[];
}

export function paginaOrdenar(d: DatosDeOrdenar): string {
  const porQue = (t: Hilo): string =>
    plazoVigente(t, d.ahora) ? `Lo está trabajando ${h(t.tomado_por)}` : t.estado === "resuelto" ? `Resuelto por ${h(t.resuelto_por)}` : t.tipo === "novedad" || t.tipo === "aviso" ? "De consulta: no pide trabajo" : "Sigue abierto";
  const fila = (t: Hilo): string =>
    `<label class="casilla"><input type="checkbox" name="t-${t.id}" value="1"${d.marcados.has(t.id) ? " checked" : ""}><span><strong>${h(t.titulo)}</strong><small>${porQue(t)} · ${haceCuanto(t.actualizado, d.ahora)}</small></span></label>`;
  const grupo = (titulo: string, nota: string, lista: readonly Hilo[]): string =>
    lista.length ? `<section class="tarjeta"><h2>${titulo} · ${lista.length}</h2><p class="tenue">${nota}</p><div class="invitados">${lista.map(fila).join("")}</div></section>` : "";
  const si = d.hilos.filter((t) => d.marcados.has(t.id));
  const no = d.hilos.filter((t) => !d.marcados.has(t.id));
  return marco(
    "Archivar temas",
    "/chat",
    `<p class="volver"><a href="/temas">← Temas</a></p>
<h1>Archivar varios temas</h1>
${d.listo !== undefined ? `<p class="aviso bien" role="status">${d.listo === 1 ? "Se archivó 1 tema." : `Se archivaron ${d.listo} temas.`} <a href="/temas?estado=archivado">Verlos</a></p>` : ""}${d.fallaron?.length ? `<p class="aviso alerta" role="alert">No se pudo con ${d.fallaron.map((n) => `<a href="/chat/hilo?id=${n}">#tema${n}</a>`).join(", ")}. Ábrelo para ver por qué.</p>` : ""}
<p class="entrada">Archivar no borra: el tema sale de la lista, se sigue encontrando al buscar y se puede volver a abrir. La Memoria, las Versiones y las salas de chat no se tocan.</p>
${d.hilos.length ? `<form method="post" action="/temas/archivar">
${grupo("Marcados para archivar", "Quita la marca del que quieras conservar.", si)}
${grupo("Se quedan abiertos", "Marca el que también quieras archivar.", no)}
<p class="guardar"><button>Archivar los marcados</button></p></form>` : `<p class="vacio">No hay temas que archivar.</p>`}`,
  );
}
