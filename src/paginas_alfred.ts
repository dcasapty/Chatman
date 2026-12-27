/** Ajustes › Alfred: el interruptor, lo gastado hoy contra el tope, si hay llave, sus últimas pasadas (partes y respuestas) y su último parte. */
import type { EstadoDeAlfred, Pasada } from "./alfred";
import { h, haceCuanto, marco } from "./paginas";

/** Millonésimas de dólar, en dólares con dos decimales (cuatro si es menos de un centavo: si no, se vería 0.00). */
export const enDolares = (micros: number): string => (micros / 1_000_000).toFixed(micros > 0 && micros < 10_000 ? 4 : 2);

/** Cómo salió una pasada, en palabras. Del fallo solo se guarda un código: es lo único que se muestra. */
export function comoSalio(p: Pick<Pasada, "motivo" | "salio" | "ms">): string {
  const r = p.motivo === "respuesta";
  const DICHO: Record<string, string> = {
    bien: p.motivo === "prueba" ? `La llave sirve: el modelo contestó en ${p.ms.toLocaleString("es-PA")} milésimas de segundo.` : r ? "Contestó en el chat." : "Dejó el parte del día.",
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
    `<li><div class="cosa"><span class="cosa-nombre"><small>${p.motivo === "prueba" ? "Prueba de la llave" : p.motivo === "respuesta" ? "Respuesta" : "Parte"} · ${haceCuanto(p.cuando, d.ahora)}${p.micros ? ` · ${enDolares(p.micros)} USD` : ""}</small><strong><span class="punto ${p.salio === "bien" || p.salio === "ya_publicado" ? "verde" : "ambar"}" aria-hidden="true"></span> ${comoSalio(p)}</strong></span></div></li>`;
  return marco(
    "Alfred",
    "/ajustes",
    `<p class="volver"><a href="/ajustes">← Ajustes</a></p>
<h1>Alfred</h1>
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}${prueba ? `<p class="aviso${prueba.salio === "bien" ? " bien" : ""}" role="status">${comoSalio(prueba)}</p>` : ""}
<p class="entrada">El mayordomo de Chatman. Deja un parte al día, a las 7 de la noche, y contesta en el chat cuando lo nombran o le responden.</p>
<p class="cifras"><span><strong>${e.encendido ? "Encendido" : "Apagado"}</strong>${e.encendido ? "deja su parte y contesta" : "no hace nada"}</span><span><strong>${enDolares(e.gastado)}</strong>de ${enDolares(e.tope)} USD hoy</span><span><strong>${e.llamadas}</strong>${e.llamadas === 1 ? "llamada hoy" : "llamadas hoy"}</span></p>
<div class="botones">${boton("/alfred/encender", e.encendido ? "Apagar" : "Encender", e.encendido ? "suave" : "", `<input type="hidden" name="que" value="${e.encendido ? "0" : "1"}">`)}${e.hayLlave ? boton("/alfred/probar", "Probar la llave", "suave") : ""}</div>
<p class="dato"><span class="punto ${e.hayLlave ? "verde" : "ambar"}" aria-hidden="true"></span> ${e.hayLlave ? "Hay llave del modelo." : "No hay llave del modelo: aunque lo enciendas, no piensa. Se guarda como el secreto META_API_KEY."}</p>
<h2 class="seccion">Su último parte</h2>
${e.parte ? `<p class="cuerpo">${h(e.parte.texto)}</p><p class="tenue">${haceCuanto(e.parte.cuando, d.ahora)} · <a href="/chat/hilo?id=${e.parte.hilo}#m${e.parte.mensaje}">Verlo en el chat</a></p>` : `<p class="vacio">Todavía no ha dejado ninguno.</p>`}
<h2 class="seccion">Lo último que hizo</h2>
${e.pasadas.length ? `<ul class="cosas">${e.pasadas.map(fila).join("")}</ul>` : `<p class="vacio">Nada todavía.</p>`}
<p class="tenue">El tope lo pone Chatman, no Meta: al llegar ahí Alfred se detiene solo y vuelve a las 7 de la noche, hora de Panamá. No aprueba nada por ti, no toca código y no borra.</p>`,
  );
}
