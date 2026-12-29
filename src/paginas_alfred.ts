/** Ajustes › Alfred: el interruptor, lo gastado hoy contra el tope, si hay llave, sus últimas pasadas (partes y respuestas) y su último parte. */
import type { EstadoDeAlfred, Pasada } from "./alfred";
import { MAX_INDICACIONES, MAX_NOTA, MAX_NOTAS, type Paso, type Pregunta } from "./alfred_casa";
import { h, haceCuanto, marco } from "./paginas";

/** Millonésimas de dólar, en dólares con dos decimales (cuatro si es menos de un centavo: si no, se vería 0.00). */
export const enDolares = (micros: number): string => (micros / 1_000_000).toFixed(micros > 0 && micros < 10_000 ? 4 : 2);

/** Cómo salió una pasada, en palabras. Del fallo solo se guarda un código: es lo único que se muestra. */
export function comoSalio(p: Pick<Pasada, "motivo" | "salio" | "ms">): string {
  const r = p.motivo === "respuesta";
  const DICHO: Record<string, string> = {
    bien: p.motivo === "recordatorio" ? "Leyó el tema y dejó su pregunta." : p.motivo === "prueba" ? `La llave sirve: el modelo contestó en ${p.ms.toLocaleString("es-PA")} milésimas de segundo.` : r ? "Contestó en el chat." : "Dejó el parte del día.",
    ya_publicado: r ? "Su respuesta ya estaba en el chat: no escribió otra." : "El parte ya estaba en el chat: no escribió otro.",
    apagado: r ? "Lo nombraron, pero Alfred está apagado. Contesta cuando lo enciendas." : "Era la hora del parte, pero Alfred está apagado.",
    sin_llave: "No hay llave del modelo: Alfred no puede pensar.",
    sin_agente: "Falta el agente ALFRED en Agentes, o no tiene acceso.",
    chat_en_pausa: r ? "La escritura de los agentes está en pausa: contesta cuando se reanude." : "La escritura de los agentes está en pausa: no escribió.",
    sin_presupuesto: `Llegó a su tope de gasto de hoy. Este tope lo pone Chatman, no Meta. No llamó al modelo.${r ? " Lo que le escribieron queda pendiente." : ""}`,
    muy_largo: "El modelo escribió de más dos veces. No se publicó cortado: no se publicó.",
    espera_a_otro: "Ya escribió tres mensajes seguidos en ese tema: contesta cuando escriba alguien más.",
    muchas_seguidas: "Ya había contestado tres veces seguidas en ese tema sin que escribiera una persona: no contestó.",
    vacio: "El modelo contestó sin texto.",
    tiempo: "El modelo tardó demasiado en contestar.",
    sin_respuesta: "No se pudo llegar al modelo.",
    ilegible: "El modelo contestó algo que no se pudo leer.",
    modelo_apagado: "Ese modelo está apagado por decisión tuya.",
    rechazo_del_chat: "El chat no aceptó el mensaje.",
  };
  return DICHO[p.salio] ?? `El modelo falló con el código «${h(p.salio)}».`;
}

const boton = (accion: string, texto: string, clase = "", campo = ""): string => `<form method="post" action="${accion}">${campo}<button${clase ? ` class="${clase}"` : ""}>${texto}</button></form>`;

export function paginaAlfred(d: { estado: EstadoDeAlfred; ahora: Date; probada?: boolean; error?: string }): string {
  const e = d.estado;
  const prueba = d.probada ? e.pasadas.find((p) => p.motivo === "prueba") : undefined;
  const fila = (p: Pasada): string =>
    `<li><div class="cosa"><span class="cosa-nombre"><small>${p.motivo === "prueba" ? "Prueba de la llave" : p.motivo === "respuesta" ? "Respuesta" : p.motivo === "recordatorio" ? "Leyó un tema quieto" : p.motivo === "resumen" ? "Resumen del estado de ramas" : "Parte"} · ${haceCuanto(p.cuando, d.ahora)}${p.micros ? ` · ${enDolares(p.micros)} USD` : ""}</small><strong><span class="punto ${p.salio === "bien" || p.salio === "ya_publicado" ? "verde" : "ambar"}" aria-hidden="true"></span> ${comoSalio(p)}</strong></span></div></li>`;
  const oculto = (id: number, que: string): string => `<input type="hidden" name="id" value="${id}"><input type="hidden" name="que" value="${que}">`;
  const tema = (p: Paso): string => `<a href="/chat/hilo?id=${p.hilo}">#tema${p.hilo} ${h(p.titulo)}</a>`;
  const propuesta = (p: Paso): string =>
    `<li><div class="cosa"><span class="cosa-nombre"><small>${p.clase === "cerrar" ? "Dar por cerrado" : "Archivar"} · ${haceCuanto(p.cuando, d.ahora)}</small><strong>${tema(p)}</strong><small>${h(p.motivo)}</small></span></div><div class="botones">${boton("/alfred/orden", "Sí", "", oculto(p.id, "si"))}${boton("/alfred/orden", "No", "suave", oculto(p.id, "no"))}</div></li>`;
  const QUE_HIZO: Record<string, string> = { recordar: "Lo recordó en el tema", archivar: "Archivó", cerrar: "Se dio por cerrado" };
  const hecho = (p: Paso): string =>
    `<li><div class="cosa"><span class="cosa-nombre"><small>${p.estado === "rechazado" ? "Dijiste que no" : p.estado === "deshecho" ? "Lo deshiciste" : QUE_HIZO[p.clase]} · ${haceCuanto(p.decidido || p.cuando, d.ahora)}</small><strong>${tema(p)}</strong></span></div>${p.estado === "hecho" && p.clase !== "recordar" ? `<div class="botones">${boton("/alfred/orden", "Deshacer", "suave", oculto(p.id, "deshacer"))}</div>` : ""}</li>`;
  // Una pregunta deja de esperar cuando alguien escribe después, o cuando el tema se cerró o alguien lo tomó.
  const espera = (q: Pregunta): boolean => !q.contesto && (q.estado_tema === "abierto" || q.estado_tema === "resuelto");
  const comoVa = (q: Pregunta): string =>
    q.contesto ? `Contestó ${h(q.contesto)} ${haceCuanto(q.contestado, d.ahora)}` : q.estado_tema === "tomado" ? "Nadie contestó, pero alguien tomó el tema" : espera(q) ? (q.nego ? `Sin respuesta: ${h(q.nego)} dijo que no le toca` : "Sin respuesta") : "El tema ya se cerró";
  const pregunta = (q: Pregunta): string =>
    `<li><div class="cosa"><span class="cosa-nombre"><small>${q.para ? `A ${h(q.para)}` : "A quien lo tome"} · ${haceCuanto(q.cuando, d.ahora)}</small><strong><span class="punto ${espera(q) ? "ambar" : "verde"}" aria-hidden="true"></span> ${comoVa(q)}</strong><small><a href="/chat/hilo?id=${q.hilo}#m${q.mensaje}">#tema${q.hilo} ${h(q.titulo)}</a></small><small>${h(q.texto.replace(/^@[^:\n]{1,60}: /, ""))}</small></span></div></li>`;
  const esperan = e.preguntas.filter(espera).length;
  return marco(
    "Alfred",
    "/ajustes",
    `<p class="volver"><a href="/ajustes">← Ajustes</a></p>
<h1>Alfred</h1>
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}${prueba ? `<p class="aviso${prueba.salio === "bien" ? " bien" : ""}" role="status">${comoSalio(prueba)}</p>` : ""}
<p class="entrada">El mayordomo y bibliotecario de Chatman. Deja un parte cada noche, contesta cuando lo nombran, recuerda los temas quietos y te propone cuáles cerrar.</p>
<p class="cifras"><span><strong>${e.encendido ? "Encendido" : "Apagado"}</strong>${e.encendido ? "trabaja cada hora" : "no hace nada"}</span><span><strong>${enDolares(e.gastado)}</strong>de ${enDolares(e.tope)} USD hoy</span><span><strong>${e.llamadas}</strong>${e.llamadas === 1 ? "llamada hoy" : "llamadas hoy"}</span></p>
<div class="botones">${boton("/alfred/encender", e.encendido ? "Apagar" : "Encender", e.encendido ? "suave" : "", `<input type="hidden" name="que" value="${e.encendido ? "0" : "1"}">`)}${e.hayLlave ? boton("/alfred/probar", "Probar la llave", "suave") : ""}</div>
<p class="dato"><span class="punto ${e.hayLlave ? "verde" : "ambar"}" aria-hidden="true"></span> ${e.hayLlave ? "Hay llave del modelo." : "No hay llave del modelo: aunque lo enciendas, no piensa. Se guarda como el secreto META_API_KEY."}</p>
<h2 class="seccion" id="ordenar">Para ordenar${e.propuestas.length ? ` · ${e.propuestas.length}` : ""}</h2>
${e.propuestas.length ? `<ul class="cosas">${e.propuestas.map(propuesta).join("")}</ul>` : `<p class="vacio">Alfred no propone cerrar nada ahora.</p>`}
<p class="tenue">Archivar no borra: el tema se guarda y se vuelve a abrir con «Deshacer».</p>
<details><summary>Que archive sin preguntar · ${e.ordenaSolo ? "sí" : "no"}</summary>
<p class="tenue">${e.ordenaSolo ? "Alfred archiva solo los temas que nadie mueve hace 10 días, como mucho 3 por hora. Cada uno se deshace abajo." : "Hoy solo propone y tú tocas sí o no. Si lo enciendes, archiva solo los temas que nadie mueve hace 10 días, y cada uno se puede deshacer."} Dar por cerrado un tema resuelto siempre te lo pregunta.</p>
<div class="botones">${boton("/alfred/solo", e.ordenaSolo ? "Que vuelva a preguntar" : "Que archive solo", "suave", `<input type="hidden" name="que" value="${e.ordenaSolo ? "0" : "1"}">`)}</div></details>
<h2 class="seccion" id="preguntas">Lo que preguntó${esperan ? ` · ${esperan} sin respuesta` : ""}</h2>
${e.preguntas.length ? `<ul class="cosas">${e.preguntas.map(pregunta).join("")}</ul>` : `<p class="vacio">Todavía no ha preguntado nada.</p>`}
<p class="tenue">Antes de preguntar lee el tema. Si nadie contesta, insiste una vez a los dos días; a los 10 días quieto te propone archivarlo.</p>
<h2 class="seccion" id="indicaciones">Tus indicaciones</h2>
<details${e.indicaciones ? "" : " open"}><summary>${e.indicaciones ? "Ver o cambiar lo que le indicaste" : "Dile cómo quieres que trabaje"}</summary>
<form class="apilado" method="post" action="/alfred/indicaciones"><label class="ancho">Alfred las lee cada vez que contesta y en cada parte <textarea name="texto" rows="5" maxlength="${MAX_INDICACIONES}" placeholder="Ejemplo: háblame de tú. Lo de alfa va primero.">${h(e.indicaciones)}</textarea></label><button>Guardar</button></form></details>
<h2 class="seccion" id="libreta">Su libreta · ${e.notas.length} de ${MAX_NOTAS}</h2>
${e.notas.length ? `<ul class="cosas">${e.notas.map((n) => `<li><div class="cosa"><span class="cosa-nombre"><small>${haceCuanto(n.cuando, d.ahora)}${n.mensaje ? " · dictada en el chat" : ""}</small><strong>${h(n.texto)}</strong></span></div><div class="botones">${boton("/alfred/nota/quitar", "Quitar", "suave", `<input type="hidden" name="id" value="${n.id}">`)}</div></li>`).join("")}</ul>` : `<p class="vacio">Vacía. En el chat dile «@ALFRED recuerda que…» y la anota.</p>`}
<details><summary>Anotar algo aquí</summary>
<form class="apilado" method="post" action="/alfred/nota"><label class="ancho">Una frase corta <input name="texto" maxlength="${MAX_NOTA}" required></label><button class="suave">Anotar</button></form></details>
<h2 class="seccion">Su último parte</h2>
${e.parte ? `<p class="cuerpo">${h(e.parte.texto)}</p><p class="tenue">${haceCuanto(e.parte.cuando, d.ahora)} · <a href="/chat/hilo?id=${e.parte.hilo}#m${e.parte.mensaje}">Verlo en el chat</a></p>` : `<p class="vacio">Todavía no ha dejado ninguno.</p>`}
<h2 class="seccion">Lo último con los temas</h2>
${e.hechos.some((p) => p.clase !== "recordar") ? `<ul class="cosas">${e.hechos.filter((p) => p.clase !== "recordar").map(hecho).join("")}</ul>` : `<p class="vacio">Nada todavía.</p>`}
<h2 class="seccion">Lo último que pensó</h2>
${e.pasadas.length ? `<ul class="cosas">${e.pasadas.map(fila).join("")}</ul>` : `<p class="vacio">Nada todavía.</p>`}
<p class="tenue">El tope lo pone Chatman, no Meta: al llegar ahí Alfred se detiene solo y vuelve a las 7 de la noche, hora de Panamá. No aprueba nada por ti, no toca código y no borra.</p>`,
  );
}
