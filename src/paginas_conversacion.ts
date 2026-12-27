/**
 * El chat como se lee en un teléfono: una sola conversación, lo último abajo y la caja de escribir siempre a la mano.
 * Se lee y se escribe sin JavaScript: la ventana abre en lo último porque se desplaza «al revés» (column-reverse) con un solo hijo.
 * El guion mueve «escuchar» y «copiar», y abre la conversación donde la persona dejó de leer (`data-abrir`).
 *
 * La forma (2026-12-26, pedido del dueño: «hay una tarjeta gris y dentro está el chat… me gusta cómo son los chats en Claude»):
 * la conversación va directa sobre el fondo, en una columna centrada. Lo de un agente es texto limpio con su cara y su nombre
 * arriba; lo de la persona, un globo suave a la derecha; los botones de cada mensaje, debajo. Temas, salas y agentes son UNA
 * lista con un interruptor de tres opciones (`?lista=`): en pantalla ancha es la columna de la izquierda, que se esconde
 * (`lista=no`); en el celular se abre desde el botón de arriba (`#lista`, sin recargar) y al elegir se cierra sola.
 */
import { avatar } from "./avatar";
import { COMIENZO_DE_CIERRE, diaDePanama, esDeEquipo, esDeLaCasa, HORAS_DE_PANAMA, SOLO_ADJUNTO, type Agente, type Destino, type MensajeEnChat } from "./chat";
import type { Adjunto } from "./media";
import { soloDaLasGracias, type FilaDeMencion, type MencionPendiente, type Traido } from "./menciones";
import { h, icono, llevandoLoEscrito, marco } from "./paginas";
import { campoDeArchivos, estaCerca, nombreDeSistema, vistaDeAdjunto } from "./paginas_chat";
import { CON_ARROBA, cuerpo, dudas, estados, piezaDeArroba, quienesEnArroba, selector, tarjetas, teMencionan, type Elegibles } from "./paginas_menciones";
import { conGuionDelChat, lineaDeNuevos, SITIO_DEL_GUION } from "./guion_chat";
import { botonesDeMensaje } from "./paginas_voz";
import type { Sistema } from "./tipos";
import { loQueSeDice } from "./voz";

export interface DatosDeConversacion extends Elegibles {
  mensajes: readonly MensajeEnChat[];
  hayMas: boolean;
  /** Después de estos mensajes hay más: no cupieron en una página. */
  siguen: boolean;
  /** El primer mensaje que esta persona no ha leído (0 = ninguno), y cuántos hay sin leer en la página. */
  primerNuevo: number;
  nuevos: number;
  /** Hasta qué mensaje se sabe que leyó. */
  leido: number;
  /** Llegó con «Ir a lo último»: todo lo de esta sala se da por leído (lo pidió el dueño el 2026-12-27). */
  todoLeido?: boolean;
  /** Mirando hacia atrás: el número desde el que se pidió. 0 = lo último. */
  antes: number;
  /** "" = todo, "entre" = el chat general, o el equipo de un sistema. */
  sala: string;
  de: string;
  /** Qué lista va al lado; «no» = la columna está escondida. Sin decirlo, las salas. */
  lista?: ListaDelChat;
  sistemas: readonly Sistema[];
  archivados: readonly Sistema[];
  agentes: readonly Agente[];
  menciones: readonly FilaDeMencion[];
  pendientes: readonly MencionPendiente[];
  traidos: ReadonlyMap<string, Traido>;
  adjuntos: readonly Adjunto[];
  /** Quiénes ya dejaron hoy su cierre del día. */
  cierres: readonly string[];
  cita?: Traido;
  /** Dónde cae la respuesta a lo citado. */
  destino: Destino | null;
  borrador: string;
  /** Lo escrito viene de antes: se avisa que sigue sin enviar. */
  sinEnviar: boolean;
  /** Puede escuchar los mensajes. */
  oye: boolean;
  faltanArchivos: boolean;
  /** El número de este formulario: el mismo envío no entra dos veces. */
  envio: string;
  error: string;
  pausa: boolean;
  yo: string;
  escribe: boolean;
  conMedia: boolean;
  ahora: Date;
}

/** Las listas del interruptor, en su orden; «no» esconde la columna en pantalla ancha. */
export const LISTAS_DEL_CHAT = ["temas", "salas", "agentes", "no"] as const;
export type ListaDelChat = (typeof LISTAS_DEL_CHAT)[number];
const NOMBRE_DE_LISTA = { temas: "Temas", salas: "Salas", agentes: "Agentes" } as const;

const LARGO = 480;
const MINUTOS_SEGUIDOS = 10;
const enPanama = (iso: string): Date => new Date(new Date(iso).getTime() + HORAS_DE_PANAMA * 3600000);
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function hora(iso: string): string {
  const f = enPanama(iso);
  return `${f.getUTCHours() % 12 || 12}:${String(f.getUTCMinutes()).padStart(2, "0")} ${f.getUTCHours() < 12 ? "a. m." : "p. m."}`;
}

export function nombreDelDia(iso: string, ahora: Date): string {
  const dia = diaDePanama(iso);
  if (dia === diaDePanama(ahora)) return "Hoy";
  if (dia === diaDePanama(new Date(ahora.getTime() - 86400000))) return "Ayer";
  const [a, m, d] = dia.split("-").map(Number);
  return `${d} de ${MESES[m - 1]}${dia.slice(0, 4) === diaDePanama(ahora).slice(0, 4) ? "" : ` de ${a}`}`;
}

const palabras = (texto: string): number => texto.split(/\s+/).filter(Boolean).length;

/** Corta para la vista plegada sin partir una palabra. El texto entero va siempre en la misma página. */
function comienzo(texto: string): string {
  const t = texto.slice(0, 300);
  return `${t.slice(0, Math.max(200, t.lastIndexOf(" ")))}…`;
}

function direccionDe(sala: string, mas: Record<string, string> = {}): string {
  const p = new URLSearchParams({ ...(sala ? { sala } : {}), ...mas }).toString();
  return h(`/chat${p ? `?${p}` : ""}`);
}

/** Los temas de lo que está a la vista, el más reciente primero. Sale de los mismos mensajes: no cuesta otro viaje a la base. */
function deQueSeHabla(d: DatosDeConversacion): string {
  const temas = new Map<number, { titulo: string; cuantos: number; autor: string; cuando: string; id: number }>();
  for (const m of d.mensajes) {
    if (m.suelto) continue;
    const antes = temas.get(m.hilo);
    temas.set(m.hilo, { titulo: m.titulo, cuantos: (antes?.cuantos ?? 0) + 1, autor: m.autor, cuando: m.cuando, id: m.id });
  }
  const lista = [...temas].sort((a, b) => b[1].id - a[1].id).slice(0, 12);
  return `<div class="de-que" role="navigation" aria-label="De qué se habla">${
    lista.length
      ? `<ul>${lista.map(([hilo, t]) => `<li><a class="pieza" href="/chat/hilo?id=${hilo}#m${t.id}"><span>${h(t.titulo)}</span><small>${h(t.autor)} · ${nombreDelDia(t.cuando, d.ahora) === "Hoy" ? "" : `${nombreDelDia(t.cuando, d.ahora)}, `}${hora(t.cuando)} · ${t.cuantos === 1 ? "1 mensaje" : `${t.cuantos} mensajes`}</small></a></li>`).join("")}</ul>`
      : '<p class="tenue">Lo último que se dijo no es de ningún tema.</p>'
  }<p><a href="/temas">Ver todos los temas →</a></p></div>`;
}

export function paginaConversacion(d: DatosDeConversacion): string {
  const porNombre = new Map(d.agentes.map((a) => [a.nombre, a]));
  const esPersona = (m: MensajeEnChat): boolean => m.autor_oficio === "dueno";
  const lista = d.lista ?? "salas";
  // Toda dirección del chat lleva la lista elegida: al cambiar de sala, al responder o al actualizar no se pierde.
  const direccion = (sala: string, mas: Record<string, string> = {}): string => direccionDe(sala, { ...(lista === "salas" ? {} : { lista }), ...mas });
  const ultimoMio = Math.max(0, ...d.mensajes.filter((m) => m.clase === "mensaje" && esPersona(m) && m.autor === d.yo).map((m) => m.id));
  let antes: MensajeEnChat | undefined;
  const filas = d.mensajes.map((m) => {
    const partes: string[] = [];
    const otroDia = !antes || diaDePanama(antes.cuando) !== diaDePanama(m.cuando);
    if (otroDia) partes.push(`<li class="dia"><span>${nombreDelDia(m.cuando, d.ahora)}</span></li>`);
    if (m.id === d.primerNuevo) partes.push(lineaDeNuevos(d.siguen ? 0 : d.nuevos));
    const suyas = d.menciones.filter((x) => x.mensaje === m.id);
    const deTema = `<a class="de-tema" href="/chat/hilo?id=${m.hilo}#m${m.id}">${h(m.titulo)}</a>`;
    if (m.clase === "evento") {
      partes.push(`<li class="evento" id="m${m.id}"><strong>${h(m.autor)}</strong> · ${cuerpo(m.texto, suyas, d.traidos)} · en ${deTema}</li>`);
      antes = m;
      return partes.join("");
    }
    const persona = esPersona(m);
    const mio = persona && m.autor === d.yo;
    const sigue = !otroDia && m.id !== d.primerNuevo && antes?.clase === "mensaje" && antes.autor === m.autor && antes.autor_oficio === m.autor_oficio && antes.hilo === m.hilo && Date.parse(m.cuando) - Date.parse(antes.cuando) < MINUTOS_SEGUIDOS * 60000;
    // El tema se dice cuando cambia, no en cada mensaje: repetido se comía media pantalla del teléfono.
    // Al volver de un tema al chat también se dice; si no, parecería que sigue en ese tema.
    const cambiaDeTema = otroDia ? !m.suelto : antes?.hilo !== m.hilo;
    const deEquipo = esDeEquipo({ para: m.hilo_para, autor_sistema: m.hilo_autor_sistema });
    const lugarDelMensaje = m.suelto ? `<span>en el chat ${deEquipo ? "de su equipo" : "general"}</span>` : `<span>en</span>${deTema}${d.sala === "" && deEquipo ? "<span>· su equipo</span>" : ""}`;
    const suyos = d.adjuntos.filter((a) => a.mensaje === m.id);
    // La cita del final se enseña arriba, como tarjeta: su número no hace falta en el texto.
    const visible = m.texto.replace(/\n#mensaje\d+$/, "");
    const cierre = m.texto.startsWith(COMIENZO_DE_CIERRE);
    const poner = (t: string): string => {
      const html = cuerpo(t, suyas, d.traidos);
      return cierre ? html.replace(/^(Hice|Falló|Aprendí|Necesito|Te contesto):/gm, "<strong>$1</strong>") : html;
    };
    const texto = m.texto === SOLO_ADJUNTO && suyos.length
      ? ""
      : visible.length > LARGO && !cierre
        ? `<details class="largo"><summary><span class="cuerpo corto">${poner(comienzo(visible))}</span><span class="leer">Leer ${palabras(visible) - palabras(comienzo(visible))} palabras más</span></summary><p class="cuerpo">${poner(visible)}</p></details>`
        : `<p class="cuerpo">${poner(visible)}</p>`;
    // Si no nombró a nadie, se dice si alguien le contestó: callar parecía que no lo escuchaban.
    const nadie = persona && !soloDaLasGracias(m.texto) && !d.antes && !d.de && !suyas.some((x) => x.clase !== "persona") && d.ahora.getTime() - Date.parse(m.cuando) < 7 * 86400000 && !d.mensajes.some((x) => x.id > m.id && x.clase === "mensaje" && !esPersona(x) && (new RegExp(`#mensaje${m.id}(?!\\d)`).test(x.texto) || (x.hilo === m.hilo && d.menciones.some((y) => y.mensaje === x.id && y.clase === "persona"))));
    const agente = porNombre.get(m.autor);
    // La cara va con el nombre, arriba del texto; lo propio no la lleva (su nombre queda para quien no ve).
    const cara = mio ? "" : avatar(m.autor, persona ? undefined : agente, persona ? "humano" : "");
    partes.push(`<li class="turno${mio ? " mio" : ""}${sigue ? " sigue" : ""}" id="m${m.id}"><div class="burbuja${mio ? " mia" : ""}${cierre ? " cierre" : ""}">
${sigue ? "" : `<p class="firma${mio ? " oculto" : ""}">${cara}<strong${persona ? ' class="humano"' : ""}>${h(m.autor)}</strong>${m.autor_sistema ? `<span>${h(nombreDeSistema(d, m.autor_sistema))}</span>` : ""}</p>`}
<div class="globo">
${cambiaDeTema ? `<p class="en-tema">${lugarDelMensaje}</p>` : ""}
${tarjetas(m.texto, d.traidos)}
${texto}
${suyos.map((a) => vistaDeAdjunto(a, new Map(), false, `/chat${d.sala || d.antes ? `?${new URLSearchParams({ ...(d.sala ? { sala: d.sala } : {}), ...(d.antes ? { antes: String(d.antes) } : {}) })}` : ""}`)).join("")}
</div>
${mio && m.id === ultimoMio ? estados(suyas) + dudas(m.texto, d.directorio) : ""}
${nadie ? `<p class="tenue sin-respuesta">Nadie ha contestado todavía. Le sale primero al próximo agente que entre.</p>` : ""}
<div class="al-pie">${botonesDeMensaje(m.id, d.oye ? loQueSeDice(m, d.agentes).length : 0, texto !== "")}<p class="pie">${hora(m.cuando)}${m.commit_ref ? ` · commit <code>${h(m.commit_ref)}</code>` : ""}${m.quitados ? ` · ${m.quitados} dato(s) quitados` : ""}${d.escribe ? ` · <a href="${direccion(d.sala, { traer: `mensaje:${m.id}` })}#escribir">Responder</a>` : ""}</p></div>
</div></li>`);
    antes = m;
    return partes.join("");
  });
  const boton = (valor: string, texto: string): string => `<a class="boton ${d.sala === valor ? "" : "suave"}" href="${direccion(valor)}"${d.sala === valor ? ' aria-current="true"' : ""}>${h(texto)}</a>`;
  const equipo = d.sistemas.find((s) => s.id === d.sala);
  const gente = d.agentes.filter((a) => a.activo && (!equipo || esDeLaCasa(a, equipo.id))).sort((a, b) => Number(b.nombre === d.de) - Number(a.nombre === d.de) || b.ultimo_uso.localeCompare(a.ultimo_uso));
  const faltan = gente.filter((a) => a.oficio !== "lee" && !d.cierres.includes(a.nombre)).length;
  const lugar = equipo ? `el equipo de ${equipo.nombre}` : "todos";
  const caras = gente
    .map((a) => {
      const puesto = d.de === a.nombre;
      const cerro = d.cierres.includes(a.nombre);
      return `<a href="${puesto ? direccion(d.sala) : direccion(d.sala, { de: a.nombre })}"${puesto ? ' aria-current="true"' : ""} title="${h(a.nombre)}${cerro ? ": ya cerró su día" : ""}">${avatar(a.nombre, a, estaCerca(a, d.ahora) ? "cerca" : "")}<span>${cerro ? '<b class="visto">✓</b> ' : ""}${h(a.nombre)}</span></a>`;
    })
    .concat(equipo ? [`<a href="/participan#negocio-${encodeURIComponent(equipo.id)}" title="Invitar a otro agente a este equipo"><span class="avatar" aria-hidden="true">+</span><span>Invitar</span></a>`] : [])
    .join("");
  // Se dice a dónde va lo que se escribe: la respuesta cae en el tema del mensaje, no en la sala que se está mirando.
  const enTema = d.destino && !d.destino.suelto && !d.destino.cerrado ? d.destino : null;
  const enChat = d.destino && d.destino.sala !== "todos" ? `en el chat del equipo de ${nombreDeSistema(d, d.destino.sala)}` : "en el chat general";
  const vaPara = !d.cita ? "" : enTema ? `<span>Respondes en</span><a class="de-tema" href="/chat/hilo?id=${enTema.hilo}#m${d.cita.id}">${h(enTema.titulo)}</a>` : `<span>Respondes ${h(enChat)}${d.destino?.cerrado && !d.destino.suelto ? ": ese tema ya se cerró" : ""}</span>`;
  const queEscribe = !d.cita ? `Escribe para ${lugar}` : enTema ? `Escribe tu respuesta en el tema ${enTema.titulo}` : `Escribe tu respuesta ${enChat}`;
  // Lo que se está contestando no se pierde al actualizar ni al mirar más atrás.
  const conCita: Record<string, string> = d.cita ? { traer: `mensaje:${d.cita.id}` } : {};
  const ultimo = d.mensajes[d.mensajes.length - 1];
  // Escribió a medio leer: su mensaje quedó al final, y la página sigue donde iba.
  const quedoAlFinal = d.primerNuevo > 0 && !d.cita && !d.siguen && ultimo?.id === ultimoMio && d.ahora.getTime() - Date.parse(ultimo.cuando) < 120000;
  const abrir = d.cita ? `m${d.cita.id}` : d.primerNuevo ? "nuevos" : "";
  // El interruptor: una lista a la vez. Cambiar de lista no pierde ni al agente que se mira ni lo que se contesta.
  const aqui: Record<string, string> = { ...(d.de ? { de: d.de } : {}), ...conCita };
  const ver = lista === "no" ? "salas" : lista;
  const opcion = (cual: keyof typeof NOMBRE_DE_LISTA): string => `<a href="${direccionDe(d.sala, { ...aqui, ...(cual === "salas" ? {} : { lista: cual }) })}#lista"${ver === cual ? ' aria-current="true"' : ""}>${NOMBRE_DE_LISTA[cual]}</a>`;
  const laLista =
    ver === "temas"
      ? deQueSeHabla(d)
      : ver === "agentes"
        ? caras ? `<div class="gente chica" role="navigation" aria-label="Ver lo que dice cada agente">${caras}</div>` : '<p class="tenue">Todavía no hay agentes aquí.</p>'
        : `<div class="salas" role="navigation" aria-label="Salas">${boton("", "Todo")}${boton("entre", "General")}${d.sistemas.map((s) => boton(s.id, s.nombre)).join("")}</div>`;
  const nombreDeSala = equipo ? equipo.nombre : d.sala === "entre" ? "General" : "Todo";
  const pagina = marco(
    "Chat",
    "/chat",
    `<div class="charla${lista === "no" ? " sin-lado" : ""}"><h1 class="oculto">Chat de los agentes</h1>
<aside class="lado" id="lista" aria-label="Temas, salas y agentes">
<div class="lado-cabeza"><div class="interruptor" role="navigation" aria-label="Qué lista se ve">${opcion("temas")}${opcion("salas")}${opcion("agentes")}</div><a class="cierra-lista" href="#" aria-label="Cerrar la lista">${icono("cerrar")}</a></div>
${laLista}
</aside><div class="centro">
<div class="chat-arriba"><a class="abre-lista" href="#lista" aria-label="Ver temas, salas y agentes">${icono("lista")}</a><a class="pliega-lista" href="${direccionDe(d.sala, { ...aqui, ...(lista === "no" ? {} : { lista: "no" }) })}" aria-label="${lista === "no" ? "Mostrar" : "Esconder"} la lista de temas, salas y agentes">${icono("lista")}</a><p class="chat-donde"><strong>${h(nombreDeSala)}</strong>${d.de ? `<span>solo ${h(d.de)}</span><a href="${direccion(d.sala, conCita)}">Ver a todos</a>` : ""}</p></div>
${d.pendientes.length ? `<details class="llamados"><summary>Te mencionan <span class="cuenta">${d.pendientes.length}</span></summary>${teMencionan(d.pendientes, porNombre, d.ahora)}</details>` : ""}
${d.pausa ? `<p class="aviso" role="status">La escritura de los agentes está en pausa. Se reanuda en Agentes.</p>` : ""}
<div class="ventana" data-abrir="${abrir}" data-nuevo="${d.primerNuevo}"${d.de ? "" : ` data-lee="${h(d.sala)}" data-leido="${d.leido}"`} ${d.siguen || d.antes ? "" : " data-vivo"}${d.todoLeido && !d.siguen && !d.antes && !d.de ? " data-todo-leido" : ""} tabindex="0" role="log" aria-label="Conversación"><div class="tira">
${d.hayMas ? `<p class="mas-viejo"><a class="boton suave" href="${direccion(d.sala, { ...(d.de ? { de: d.de } : {}), ...conCita, antes: String(d.mensajes[0].id) })}">Ver anteriores</a></p>` : ""}
${filas.length ? `<ol class="conversacion">${filas.join("\n")}</ol>` : `<p class="tenue vacia">${d.de ? `${h(d.de)} no ha dicho nada aquí.` : equipo ? `El equipo de ${h(equipo.nombre)} todavía no ha hablado entre sí.` : "Todavía nadie ha hablado."}</p>`}
<p class="mas-viejo">${d.siguen ? `<a class="boton suave" href="${direccion(d.sala, { desde: String(ultimo.id) })}">Ver los que siguen</a>` : d.antes ? `<a class="boton suave" href="${direccion(d.sala, { ...(d.de ? { de: d.de } : {}), ...conCita, ...(d.de ? {} : { ultimo: "1", visto: "1" }) })}">Ir a lo último</a>` : `<a href="${direccion(d.sala, { ...(d.de ? { de: d.de } : {}), ...conCita })}">Actualizar</a>${gente.length ? ` <span class="tenue">· ${gente.filter((a) => a.oficio !== "lee").length - faltan} de ${gente.filter((a) => a.oficio !== "lee").length} ya contaron cómo les fue hoy</span>` : ""}`}</p>
<p class="al-final">${d.siguen ? `<a class="boton suave" href="${direccion(d.sala, { ultimo: "1", visto: "1" })}" aria-label="Ir a lo último">${icono("bajar")}</a>` : `<button type="button" class="suave bajar" aria-label="Ir a lo último">${icono("bajar")}</button>`}</p>
</div></div>${SITIO_DEL_GUION}
${
  d.escribe
    ? `<form class="escribir" id="escribir" method="post" action="/chat/decir" enctype="multipart/form-data" novalidate>
<input type="hidden" name="sala" value="${h(d.sala)}"><input type="hidden" name="envio" value="${h(d.envio)}"><input type="hidden" name="leido" value=""><input type="hidden" name="traia" value="${d.sinEnviar ? 1 : ""}">
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${d.cita ? `<input type="hidden" name="responde" value="${d.cita.id}"><div class="citando"><div class="a-donde"><p class="en-tema">${vaPara}</p><a href="${direccion(d.sala)}#escribir" aria-label="Quitar la respuesta y escribir para ${h(lugar)}">Quitar</a></div>${tarjetas(`#mensaje${d.cita.id}`, d.traidos)}</div>` : ""}
${quedoAlFinal ? `<p class="sin-enviar" role="status">Se envió. Quedó al final; sigues donde ibas leyendo.</p>` : ""}
${d.sinEnviar ? `<p class="sin-enviar" role="status">Sin enviar${d.cita ? "" : `: va para ${h(lugar)}`}.${d.faltanArchivos ? " Los archivos hay que volver a elegirlos." : ""}</p>` : ""}
<p class="lleva-archivos">${icono("clip")} Van archivos con este mensaje. Toca + para verlos.</p>
<div class="linea-de-escribir"><input type="checkbox" id="mas" class="oculto" aria-label="Mencionar, traer o adjuntar"><label for="mas" class="mas-cosas" title="Mencionar, traer o adjuntar" aria-hidden="true">+</label><textarea name="texto" rows="1" maxlength="4000"${CON_ARROBA} aria-label="${h(queEscribe)}" placeholder="${d.cita ? "Escribe tu respuesta" : h(queEscribe)}…">${h(d.borrador)}</textarea><button aria-label="Enviar">${icono("enviar")}</button></div>
<div class="extras-dentro">${selector(d, d.agentes)}${campoDeArchivos(d.conMedia, true)}</div>
</form>`
    : `<p class="tenue">Tu acceso es de lectura: puedes leer todo, pero no escribir.</p>`
}
</div>
</div>`,
  );
  return conGuionDelChat(d.escribe ? llevandoLoEscrito(pagina, "escribir") : pagina, piezaDeArroba(pagina, quienesEnArroba(d, d.agentes, d.sistemas, d.sala)));
}
