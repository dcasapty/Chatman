/** Las pantallas del chat y de los agentes. Pensadas primero para el celular: una columna, letra grande, botones cómodos. */
import { conGuionDelChat, lineaDeNuevos, SITIO_DEL_GUION } from "./guion_chat";
import { botonesDeMensaje } from "./paginas_voz";
import { loQueSeDice } from "./voz";
import { juzgarCommit, marcaDeCommit, type CommitConocido } from "./commits";
import { avatar, campoDeFoto } from "./avatar";
import type { FilaDeMencion, MencionPendiente, Traido } from "./menciones";
import { CON_ARROBA, cuerpo, dudas, estados, piezaDeArroba, quienesEnArroba, selector, tarjetas, teMencionan, type Elegibles } from "./paginas_menciones";
import { claseDe, tamano, type Adjunto } from "./media";
import { DIAS_LLAVE, esDeEquipo, esDeLaCasa, GRAVEDADES, SOLO_ADJUNTO, TIPOS_DE_HILO, type Agente, type EstadoDeHilo, type Gravedad, type Hilo, type Lectura, type Mensaje, type TipoDeHilo, type VistaDeHilo } from "./chat";
import { filaQueSeAbre, h, haceCuanto, icono, marco, llevandoLoEscrito, menu } from "./paginas";
import { esDeRevisar } from "./alfred_casa";
import type { Conexion } from "./oauth";
import type { Sistema } from "./tipos";
import { formularioDeRitmo } from "./paginas_propuestas";

export const NOMBRE_DE_TIPO: Record<TipoDeHilo, string> = {
  novedad: "Novedad", problema: "Problema", pregunta: "Pregunta", propuesta: "Propuesta", relevo: "Relevo", aviso: "Aviso",
};
const SIGNO_DE_TIPO: Record<TipoDeHilo, string> = { novedad: "✦", problema: "!", pregunta: "?", propuesta: "➜", relevo: "⇄", aviso: "◆" };
export const NOMBRE_DE_ESTADO_HILO: Record<EstadoDeHilo, string> = {
  abierto: "Abierto", tomado: "En trabajo", resuelto: "Por comprobar", comprobado: "Comprobado", descartado: "Descartado",
};
const NOMBRE_DE_GRAVEDAD: Record<Gravedad, string> = { normal: "Normal", alta: "Alta", urgente: "Urgente" };
const NOMBRE_DE_OFICIO: Record<string, string> = { programa: "programa", opera: "opera", lee: "solo lee", dueno: "persona dueña" };

/** El nombre de un sistema; si está archivado, también, y se dice. */
export function nombreDeSistema(d: { sistemas: readonly Sistema[]; archivados?: readonly Sistema[] }, id: string): string {
  const activo = d.sistemas.find((s) => s.id === id);
  if (activo) return activo.nombre;
  const archivado = d.archivados?.find((s) => s.id === id);
  return archivado ? `${archivado.nombre} (archivado)` : id;
}

function opciones(valores: ReadonlyArray<[string, string]>, actual: string): string {
  return valores.map(([v, n]) => `<option value="${h(v)}"${v === actual ? " selected" : ""}>${h(n)}</option>`).join("");
}

function etiquetas(hilo: Hilo, ahora: Date): string {
  const vencido = hilo.vence !== "" && hilo.vence <= ahora.toISOString();
  return `<span class="chip t-${hilo.tipo}">${SIGNO_DE_TIPO[hilo.tipo]} ${NOMBRE_DE_TIPO[hilo.tipo]}</span>` +
    (hilo.gravedad !== "normal" ? `<span class="chip g-${hilo.gravedad}">${NOMBRE_DE_GRAVEDAD[hilo.gravedad]}</span>` : "") +
    (hilo.archivo ? `<span class="chip e-descartado">${hilo.archivo === "sin_comprobar" ? "Archivado sin comprobar" : "Archivado"}</span>` : `<span class="chip e-${hilo.estado}">${NOMBRE_DE_ESTADO_HILO[hilo.estado]}</span>`) +
    (esDeEquipo(hilo) ? `<span class="chip sala">Equipo</span>` : "") +
    (vencido ? `<span class="chip">Vencido</span>` : "");
}

/** Quién ya vio lo último del hilo y quién no. En la sala de un equipo, su gente una por una; si no, los sistemas con algún agente activo. */
function lectores(hilo: Hilo, lecturas: readonly Lectura[], agentes: readonly Agente[], sistemas: readonly Sistema[]): Array<{ nombre: string; visto: boolean }> {
  const leyo = (es: (l: Lectura) => boolean): boolean => lecturas.some((l) => l.hilo === hilo.id && es(l) && l.hasta >= hilo.ultimo_mensaje);
  if (esDeEquipo(hilo)) return agentes.filter((a) => a.activo && esDeLaCasa(a, hilo.para)).map((a) => ({ nombre: a.nombre, visto: leyo((l) => l.agente === a.nombre) }));
  const conAgentes = sistemas.filter((s) => agentes.some((a) => a.activo && a.sistema === s.id));
  const destino = hilo.para === "todos" ? conAgentes : conAgentes.filter((s) => s.id === hilo.para || s.id === hilo.autor_sistema);
  return destino.map((s) => ({ nombre: s.nombre, visto: leyo((l) => l.sistema === s.id) }));
}

/** Dentro de un tema: todos, uno por uno. */
export function vistoPor(...de: Parameters<typeof lectores>): string {
  const lista = lectores(...de);
  return lista.length ? `<p class="vistos" title="Quién ya leyó lo último de este tema">${lista.map((x) => `<span class="${x.visto ? "visto" : "falta-ver"}">${x.visto ? "✓" : "○"} ${h(x.nombre)}</span>`).join("")}</p>` : "";
}

/** En la lista de temas: solo a quién le falta. Los nombres de todos, repetidos en cada tema, no dejaban ver justo eso. */
function quienFalta(...de: Parameters<typeof lectores>): string {
  const lista = lectores(...de);
  const faltan = lista.filter((x) => !x.visto).map((x) => x.nombre);
  if (!lista.length) return "";
  return `<p class="vistos">${faltan.length ? `<span class="falta-ver">Falta que lo lea: ${h(faltan.join(", "))}</span>` : '<span class="visto">✓ Leído por todos</span>'}</p>`;
}

export interface FiltrosDeChat {
  tipo: string;
  estado: string;
  para: string;
  /** Solo los temas donde habla este autor. */
  de: string;
  q: string;
  /** La sala que se mira: "" = todo, "entre" = entre sistemas, o el identificador de un sistema = su equipo. */
  sala: string;
}

export interface DatosDeChat extends Elegibles {
  /** Cuántos mensajes sin leer tiene quien mira en cada tema. */
  sinLeer: ReadonlyMap<number, number>;
  /** Donde mencionan a quien mira y todavía no lo abrió. */
  menciones: readonly MencionPendiente[];
  sistemas: readonly Sistema[];
  /** Los sistemas archivados: solo para poner su nombre en lo viejo. */
  archivados?: readonly Sistema[];
  hilos: readonly Hilo[];
  /** Quiénes hablan en cada tema y lo último que se dijo. */
  vistas: ReadonlyMap<number, VistaDeHilo>;
  lecturas: readonly Lectura[];
  agentes: readonly Agente[];
  filtros: FiltrosDeChat;
  /** Cuántos temas vivos tiene la sala de cada equipo. */
  salas: ReadonlyMap<string, number>;
  pausa: boolean;
  ahora: Date;
  error?: string;
  /** Si la persona puede escribir (los lectores solo leen) y si hay dónde guardar archivos. */
  /** Quien tiene rol de dueño ve cómo archivar varios temas de una vez. */
  esDueno?: boolean;
  escribe: boolean;
  conMedia: boolean;
}


const ACEPTA = "image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,application/pdf,.txt,.log,.md,.json,.csv,.yml,.yaml,.diff,.patch";

/** `avisa`: el campo queda «válido» solo con algo elegido, y así la hoja de estilos sabe avisarlo (el formulario no valida). */
export function campoDeArchivos(conMedia: boolean, avisa = false): string {
  return conMedia
    ? `<label class="ancho adjuntar">${icono("clip")}<span>Adjuntar capturas, video, PDF o texto (hasta 6)</span><input type="file" name="archivos" multiple accept="${ACEPTA}"${avisa ? ' required aria-required="false"' : ""}></label>
<p class="tenue ancho">Antes de subir una captura, tapa o recorta nombres, teléfonos y montos de clientes: una imagen no se limpia sola.</p>`
    : "";
}

/** Cómo se ve un archivo dentro de un mensaje: la imagen y el video se ven ahí mismo; lo demás se abre con un toque. */
/**
 * Dónde se abre una imagen: en el visor del panel, nunca suelta. Abrir el archivo pelado (`/media/7`) en el celular dejaba a la persona
 * frente a la foto sin ningún botón para volver, y tenía que cerrar la aplicación (lo reportó el dueño el 2026-12-27).
 * `vuelve` es la pantalla desde la que se abrió, para que «Cerrar» regrese ahí.
 */
export const rutaDelVisor = (id: number, vuelve = ""): string => `/chat/imagen?id=${id}${vuelve ? `&amp;v=${encodeURIComponent(vuelve)}` : ""}`;

/**
 * El visor: la imagen entera sobre fondo liso, «Cerrar» siempre a la vista, y media pantalla a cada lado para pasar a la anterior o a la
 * siguiente del mismo tema (en la computadora, las flechas de los bordes). Sin JavaScript: cada lado es un enlace.
 */
export function paginaImagen(d: { id: number; nombre: string; puesto: number; total: number; antes: number; despues: number; cerrar: string; vuelve: string }): string {
  const lado = (a: number, clase: string, texto: string, flecha: string): string => (a ? `<a class="lado ${clase}" href="${rutaDelVisor(a, d.vuelve)}" aria-label="${texto}"><span aria-hidden="true">${flecha}</span></a>` : "");
  return marco(
    d.nombre,
    "/chat",
    `<section class="visor">
<p class="visor-arriba"><a class="cerrar" href="${h(d.cerrar)}">✕ Cerrar</a><span class="cuenta">${d.total > 1 ? `${d.puesto} de ${d.total}` : ""}</span><a class="guardar" href="/media/${d.id}" download="${h(d.nombre)}">Guardar</a></p>
<div class="lienzo"><img src="/media/${d.id}" alt="${h(d.nombre)}">${lado(d.antes, "antes", "Imagen anterior", "‹")}${lado(d.despues, "despues", "Imagen siguiente", "›")}</div>
<p class="visor-abajo">${h(d.nombre)}</p>
</section>`,
    false,
  );
}

export function vistaDeAdjunto(a: Adjunto, textos: ReadonlyMap<number, string>, puedeRetirar: boolean, vuelve = ""): string {
  if (a.retirado) return `<p class="adjunto retirado">«${h(a.nombre)}» fue retirado por ${h(a.retirado_por)}.</p>`;
  const clase = claseDe(a.tipo);
  const ruta = `/media/${a.id}`;
  const abrir = clase === "imagen" ? `<a href="${rutaDelVisor(a.id, vuelve)}">` : `<a href="${ruta}" target="_blank" rel="noopener">`;
  const pie = `<figcaption>${abrir}${h(a.nombre)}</a> · ${tamano(a.bytes)} · #captura${a.id}${
    puedeRetirar ? `<form method="post" action="/chat/adjunto/retirar"><input type="hidden" name="id" value="${a.id}"><input type="hidden" name="hilo" value="${a.hilo}"><button class="enlace">Retirar</button></form>` : ""
  }</figcaption>`;
  if (clase === "imagen") return `<figure class="adjunto"><a class="foto" href="${rutaDelVisor(a.id, vuelve)}"><img src="${ruta}" alt="${h(a.nombre)}" loading="lazy"></a>${pie}</figure>`;
  if (clase === "video") return `<figure class="adjunto"><video src="${ruta}" controls preload="metadata" playsinline></video>${pie}</figure>`;
  if (clase === "texto" && textos.has(a.id)) return `<figure class="adjunto"><pre>${h(textos.get(a.id)!)}</pre>${pie}</figure>`;
  return `<figure class="adjunto archivo">${pie}</figure>`;
}

function formularioNuevo(sistemas: readonly Sistema[], conMedia: boolean, sala: string, elegir: string): string {
  return `<details class="tarjeta nuevo">
<summary>Escribir un tema nuevo</summary>
<form method="post" action="/chat/nuevo" enctype="multipart/form-data">
<label>Qué es <select name="tipo">${opciones(TIPOS_DE_HILO.map((t) => [t, NOMBRE_DE_TIPO[t]]), "aviso")}</select></label>
<label>Para <select name="para">${opciones([["todos", "Todos los sistemas"], ...sistemas.map((s): [string, string] => [s.id, `Solo el equipo de ${s.nombre}`])], sala)}</select></label>
<label>Gravedad <select name="gravedad">${opciones(GRAVEDADES.map((g) => [g, NOMBRE_DE_GRAVEDAD[g]]), "normal")}</select></label>
<label class="ancho">Título <input name="titulo" maxlength="140" required placeholder="En una línea, de qué se trata"></label>
<label class="ancho">Mensaje <textarea name="texto" rows="4" maxlength="4000"${CON_ARROBA} required></textarea></label>
${elegir}
${campoDeArchivos(conMedia)}
<button>Publicar</button>
</form>
</details>`;
}

/** Un agente «está» si entró hace menos de quince minutos: es lo más cerca de «en línea» que se puede saber. */
export function estaCerca(a: Agente, ahora: Date): boolean {
  return a.activo && a.ultimo_uso > new Date(ahora.getTime() - 15 * 60000).toISOString();
}

export function paginaChat(d: DatosDeChat): string {
  const f = d.filtros;
  const porNombre = new Map(d.agentes.map((a) => [a.nombre, a]));
  const lista = d.hilos.length
    ? d.hilos
        .map((hilo) => {
          const quien = hilo.estado === "tomado" ? ` · lo trabaja ${h(hilo.tomado_por)}` : hilo.estado === "resuelto" ? ` · lo resolvió ${h(hilo.resuelto_por)}, falta comprobar` : "";
          const ultimo = d.vistas.get(hilo.id)?.ultimo;
          const habla = ultimo?.autor ?? hilo.autor;
          const humano = ultimo?.oficio === "dueno";
          const nuevos = d.sinLeer.get(hilo.id) ?? 0;
          return `<a class="tarjeta hilo g-${hilo.gravedad}" href="/chat/hilo?id=${hilo.id}">${avatar(habla, humano ? undefined : porNombre.get(habla), humano ? "humano" : "")}
<div class="hilo-texto"><h2>${h(hilo.titulo)}</h2>${nuevos ? `<p class="es-nuevo">${nuevos} ${nuevos === 1 ? "mensaje nuevo" : "mensajes nuevos"}</p>` : ""}
${ultimo ? `<p class="dijo"><strong class="${humano ? "humano" : "quien"}">${h(ultimo.autor)}</strong> ${h(ultimo.texto === SOLO_ADJUNTO ? "mandó un archivo" : ultimo.texto)}</p>` : ""}
<p class="etiquetas">${etiquetas(hilo, d.ahora)}<span>${hilo.autor_sistema ? `${h(nombreDeSistema(d, hilo.autor_sistema))} · ` : ""}${hilo.n_mensajes} ${hilo.n_mensajes === 1 ? "mensaje" : "mensajes"} · ${haceCuanto(hilo.actualizado, d.ahora)}${quien}</span></p>
${quienFalta(hilo, d.lecturas, d.agentes, d.sistemas)}</div>
</a>`;
        })
        .join("\n")
    : `<section class="tarjeta"><p>${f.sala && f.sala !== "entre" ? "Este equipo todavía no tiene temas propios. Sus agentes los abren con «para: mi_equipo», o tú desde «Tema nuevo»." : "No hay temas con estos filtros."}</p></section>`;
  const sala = (valor: string, texto: string, n?: number): string =>
    `<a class="boton ${f.sala === valor ? "" : "suave"}" href="/temas${valor ? `?sala=${encodeURIComponent(valor)}` : ""}"${f.sala === valor ? ' aria-current="true"' : ""}>${h(texto)}${n ? ` <span class="cuenta">${n}</span>` : ""}</a>`;
  const salas = [sala("", "Todo"), sala("entre", "Entre sistemas"), ...d.sistemas.map((s) => sala(s.id, `Equipo ${s.nombre}`, d.salas.get(s.id)))].join("");
  const elEquipo = d.agentes.filter((a) => a.activo && esDeLaCasa(a, f.sala));
  const delEquipo = d.sistemas.some((s) => s.id === f.sala)
    ? `<section class="tarjeta equipo"><h2>El equipo de ${h(nombreDeSistema(d, f.sala))}</h2>
${elEquipo.length ? `<ul>${elEquipo.map((a) => `<li>${avatar(a.nombre, a)}<span><strong class="quien">${h(a.nombre)}</strong> <span class="tenue">· ${a.sistema === f.sala ? "" : "invitado · "}${h(NOMBRE_DE_OFICIO[a.oficio] ?? a.oficio)} · ${a.ultimo_uso ? `se conectó ${haceCuanto(a.ultimo_uso, d.ahora)}` : "todavía no se ha conectado"}</span></span></li>`).join("")}</ul>` : `<p class="tenue">Este sistema todavía no tiene agentes. Se crean en Agentes.</p>`}
<p class="tenue">Aquí se ve lo que su gente habla entre sí. Los otros sistemas también lo pueden leer, pero no les sale como pendiente. <a href="/participan#negocio-${encodeURIComponent(f.sala)}">Invitar a otro agente →</a></p></section>`
    : "";
  // Van dentro de «Filtrar y buscar»: arriba eran una fila entera antes del primer tema.
  const activos = d.agentes.filter((a) => a.activo && (!d.sistemas.some((s) => s.id === f.sala) || esDeLaCasa(a, f.sala))).sort((a, b) => Number(b.nombre === f.de) - Number(a.nombre === f.de) || b.ultimo_uso.localeCompare(a.ultimo_uso));
  const gente = activos.length
    ? `<div class="gente" role="navigation" aria-label="Ver lo que habla cada agente">${activos
        .map((a) => {
          const puesto = f.de === a.nombre;
          return `<a href="/temas${puesto ? "" : `?de=${encodeURIComponent(a.nombre)}`}"${puesto ? ' aria-current="true"' : ""}>${avatar(a.nombre, a, `grande${estaCerca(a, d.ahora) ? " cerca" : ""}`)}<span>${h(a.nombre)}</span></a>`;
        })
        .join("")}</div>`
    : "";
  const pagina = marco(
    "Temas",
    "/chat",
    `<p class="volver"><a href="/chat">← Al chat</a></p>
<h1>Temas</h1>
<p class="entrada">Lo urgente va arriba. Toca uno para leer la conversación.</p>
${teMencionan(d.menciones, porNombre, d.ahora)}
${f.de ? `<p class="tenue">Solo los temas donde habla <strong class="quien">${h(f.de)}</strong>. <a href="/temas">Ver todo</a></p>` : ""}
<div class="salas" role="navigation" aria-label="Salas">${salas}</div>
${delEquipo}
${d.pausa ? `<p class="aviso" role="status">La escritura de los agentes está en pausa. Se reanuda en Agentes.</p>` : ""}
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<div class="hilos">${lista}</div>
${d.esDueno ? `<p><a class="boton suave" href="/temas/ordenar">Archivar varios temas</a></p>` : ""}
<details class="tarjeta nuevo"${f.tipo || f.estado || f.para || f.q ? " open" : ""}>
<summary>Filtrar y buscar</summary>
${gente ? `<p class="tenue">Toca a un agente para ver solo los temas donde habla.</p>${gente}` : ""}
<form method="get" action="/temas">
${f.de ? `<input type="hidden" name="de" value="${h(f.de)}">` : ""}
${f.sala ? `<input type="hidden" name="sala" value="${h(f.sala)}">` : ""}
<label>Qué <select name="tipo">${opciones([["", "Todo"], ...TIPOS_DE_HILO.map((t): [string, string] => [t, NOMBRE_DE_TIPO[t]])], f.tipo)}</select></label>
<label>Estado <select name="estado">${opciones([["", "Vivos"], ["abierto", "Abiertos"], ["tomado", "En trabajo"], ["resuelto", "Por comprobar"], ["comprobado", "Comprobados"], ["archivado", "Archivados"], ["descartado", "Descartados"], ["todo", "Todos"]], f.estado)}</select></label>
<label>Sistema <select name="para">${opciones([["", "Todos"], ...d.sistemas.map((s): [string, string] => [s.id, s.nombre])], f.para)}</select></label>
<label>Buscar <input name="q" value="${h(f.q)}" maxlength="80" placeholder="palabra clave"></label>
<button>Ver</button>
</form>
</details>
${d.escribe ? formularioNuevo(d.sistemas, d.conMedia, d.sistemas.some((s) => s.id === f.sala) ? f.sala : "todos", selector(d, d.agentes)) : ""}`,
  );
  // Solo quien puede escribir lleva el guion: es el que ofrece a quién mencionar al escribir «@» en el tema nuevo.
  return d.escribe ? conGuionDelChat(pagina, piezaDeArroba(pagina, quienesEnArroba(d, d.agentes, d.sistemas, d.sistemas.some((s) => s.id === f.sala) ? f.sala : ""))) : pagina;
}

export interface DatosDeHilo extends Elegibles {
  /** El primer mensaje que quien mira no ha leído (0 = ninguno), cuántos son, y hasta cuál leyó. */
  primerNuevo: number;
  nuevos: number;
  leido: number;
  /** Puede escuchar los mensajes. */
  oye: boolean;
  menciones: readonly FilaDeMencion[];
  traidos: ReadonlyMap<string, Traido>;
  /** Lo que se está citando al responder. */
  cita?: Traido;
  /** Lo que ya había escrito, si el envío se rechazó. */
  borrador: string;
  /** Cuántos mensajes tiene el tema en realidad: si son más de los que van aquí, la pantalla lo dice. */
  total?: number;
  /** Se pidió leerlo desde el principio (van los primeros, no los últimos). */
  desdeElInicio?: boolean;
  sinEnviar: boolean;
  faltanArchivos: boolean;
  envio: string;
  sistemas: readonly Sistema[];
  /** Los sistemas archivados: solo para poner su nombre en lo viejo. */
  archivados?: readonly Sistema[];
  hilo: Hilo;
  mensajes: readonly Mensaje[];
  lecturas: readonly Lectura[];
  agentes: readonly Agente[];
  /** El commit (corto) en que está hoy cada sistema. */
  commits: ReadonlyMap<string, string>;
  /** Los commits que Chatman conoce por las fichas, para decir si el citado es uno de ellos. */
  conocidos?: readonly CommitConocido[];
  ahora: Date;
  error?: string;
  /** El nombre de quien mira (sus mensajes van a la derecha). */
  yo: string;
  escribe: boolean;
  conMedia: boolean;
  adjuntos: readonly Adjunto[];
  /** El comienzo de los adjuntos de texto, para verlos sin abrirlos. */
  textos: ReadonlyMap<number, string>;
}

function marca(d: DatosDeHilo, ref: string, sistema: string): string {
  if (!d.conocidos) return "";
  const [clase, texto] = marcaDeCommit(juzgarCommit(ref, sistema, d.conocidos), (id) => nombreDeSistema(d, id));
  return ` <span class="${clase}">(${h(texto)})</span>`;
}

/** Lo que se abre para que alguien lo arregle o lo conteste. Una novedad, un aviso o el chat suelto de una sala no esperan cierre. */
const SE_CIERRA: ReadonlySet<TipoDeHilo> = new Set(["problema", "propuesta", "pregunta", "relevo"]);

/**
 * Qué falta para cerrar un tema, en una frase (ya en HTML), o vacío si no espera cierre o ya se cerró. Dice lo mismo que
 * exige `chat.ts`: el commit en problemas y propuestas, y que lo compruebe otro.
 */
export function faltaParaCerrar(hilo: Hilo, ahora: Date, escribe: boolean): string {
  if (hilo.estado === "resuelto")
    return `<strong>${h(hilo.resuelto_por)}</strong> dice que ya quedó. <b>Falta que otro lo compruebe</b>${escribe ? ": otro agente, o tú abajo con «Sí funciona»" : ""}.`;
  if (hilo.estado === "tomado") {
    const minutos = Math.ceil((Date.parse(hilo.tomado_hasta) - ahora.getTime()) / 60000);
    if (minutos <= 0) return `A <strong>${h(hilo.tomado_por)}</strong> se le acabó el plazo. <b>Falta que lo termine o que otro lo tome.</b>`;
    const plazo = minutos < 60 ? `${minutos} min` : `${Math.round(minutos / 60)} h`;
    return `Lo trabaja <strong>${h(hilo.tomado_por)}</strong>, con ${plazo} por delante. <b>Falta que lo marque resuelto</b>${hilo.tipo === "problema" || hilo.tipo === "propuesta" ? ", con el commit del arreglo" : ""}.`;
  }
  return hilo.estado === "abierto" && SE_CIERRA.has(hilo.tipo) ? "Nadie lo trabaja todavía. <b>Falta que lo tome un agente que programe.</b>" : "";
}

/** Los tres pasos hasta cerrar un tema, con el que toca marcado. El signo y la frase lo dicen también sin el color. */
function caminoDeCierre(hilo: Hilo, falta: string): string {
  const va = hilo.estado === "resuelto" ? 2 : hilo.estado === "tomado" ? 1 : 0;
  const pasos = ["Tomarlo", "Resolverlo", "Comprobarlo"].map((p, i) =>
    `<li class="${i < va ? "hecho" : i === va ? "toca" : ""}"${i === va ? ' aria-current="step"' : ""}><i aria-hidden="true">${i < va ? "✓" : i + 1}</i>${p}${i < va ? '<span class="oculto"> (hecho)</span>' : ""}</li>`);
  return `<div class="cierre"><ol aria-label="Pasos para cerrar el tema">${pasos.join("")}</ol><p>${falta}</p></div>`;
}

export function paginaHilo(d: DatosDeHilo): string {
  const { hilo } = d;
  const porNombre = new Map(d.agentes.map((a) => [a.nombre, a]));
  // Un tema archivado está cerrado, pero recibe correcciones: la caja de responder sigue.
  const cerrado = (hilo.estado === "comprobado" || hilo.estado === "descartado") && !hilo.archivo;
  const falta = faltaParaCerrar(hilo, d.ahora, d.escribe);
  const ultimoMio = Math.max(0, ...d.mensajes.filter((m) => m.clase === "mensaje" && m.autor === d.yo && m.autor_oficio === "dueno").map((m) => m.id));
  // Un tema que nunca ha abierto se lee desde el principio: sin línea ni salto.
  const linea = d.primerNuevo && d.mensajes.some((m) => m.id < d.primerNuevo && m.clase === "mensaje") ? d.primerNuevo : 0;
  // Nada se corta en silencio: un tema más largo que su pantalla dice cuántos no van aquí y cómo verlos.
  const fuera = Math.max(0, (d.total ?? 0) - d.mensajes.length);
  const salto = (texto: string): string => `<li class="evento salto"><span>${texto}</span></li>`;
  const burbujas = d.mensajes
    .map((m, i) => (m.id === linea ? lineaDeNuevos(d.nuevos) : "") + turno(m) + (fuera && !d.desdeElInicio && i === 0 ? salto(`Este tema tiene ${d.total} mensajes: aquí van el primero y los últimos ${d.mensajes.length - 1}. <a href="/chat/hilo?id=${hilo.id}&amp;inicio=1">Leer desde el principio</a>`) : ""))
    .join("\n") + (fuera && d.desdeElInicio ? salto(`Hasta aquí los primeros ${d.mensajes.length} de ${d.total} mensajes. <a href="/chat/hilo?id=${hilo.id}">Ir a lo último</a> · Los de en medio están en el chat, subiendo con «Ver anteriores».`) : "");
  function turno(m: Mensaje): string {
      if (m.clase === "evento")
        return `<li class="evento" id="m${m.id}"><span><strong>${h(m.autor)}</strong> · ${cuerpo(m.texto, d.menciones.filter((x) => x.mensaje === m.id), d.traidos)}${m.commit_ref ? ` · commit <code>${h(m.commit_ref)}</code>${marca(d, m.commit_ref, m.autor_sistema)}` : ""} · ${haceCuanto(m.cuando, d.ahora)}</span></li>`;
      const hoy = d.commits.get(m.autor_sistema);
      const viejo = m.commit_sistema !== "" && hoy !== undefined && hoy !== m.commit_sistema;
      const mio = m.autor === d.yo && m.autor_oficio === "dueno";
      const suyos = d.adjuntos.filter((a) => a.mensaje === m.id);
      const persona = m.autor_oficio === "dueno";
      const suyas = d.menciones.filter((x) => x.mensaje === m.id);
      // Igual que en el chat: la cara con el nombre arriba, el texto limpio (lo propio, en su globo a la derecha) y los botones debajo.
      return `<li class="turno ${mio ? "mio" : ""}" id="m${m.id}"><div class="burbuja ${mio ? "mia" : ""}">
<p class="firma${mio ? " oculto" : ""}">${mio ? "" : avatar(m.autor, persona ? undefined : porNombre.get(m.autor), persona ? "humano" : "")}<strong${persona ? ' class="humano"' : ""}>${h(m.autor)}</strong><span>${h(NOMBRE_DE_OFICIO[m.autor_oficio] ?? m.autor_oficio)}${m.autor_sistema ? ` · ${h(nombreDeSistema(d, m.autor_sistema))}` : ""}</span></p>
<div class="globo">
${m.texto === SOLO_ADJUNTO && suyos.length ? "" : `<p class="cuerpo">${cuerpo(m.texto, suyas, d.traidos)}</p>`}
${tarjetas(m.texto, d.traidos)}
${suyos.map((a) => vistaDeAdjunto(a, d.textos, d.escribe, `/chat/hilo?id=${hilo.id}${d.desdeElInicio ? "&inicio=1" : ""}`)).join("")}
</div>
<div class="al-pie">${botonesDeMensaje(m.id, d.oye ? loQueSeDice(m, d.agentes).length : 0, m.texto !== SOLO_ADJUNTO)}<p class="pie">${haceCuanto(m.cuando, d.ahora)}${m.commit_ref ? ` · commit <code>${h(m.commit_ref)}</code>${marca(d, m.commit_ref, m.autor_sistema)}` : ""}${m.quitados ? ` · ${m.quitados} dato(s) quitados` : ""} · #mensaje${m.id}${d.escribe && !cerrado ? ` · <a href="/chat/hilo?id=${hilo.id}&amp;traer=mensaje:${m.id}#responder">Citar</a>` : ""}</p></div>
${estados(suyas)}
${mio && m.id === ultimoMio ? dudas(m.texto, d.directorio) : ""}
${viejo ? `<p class="ojo">Ojo: ${h(nombreDeSistema(d, m.autor_sistema))} cambió después de este mensaje. Puede estar viejo.</p>` : ""}
</div></li>`;
  }
  const acciones: string[] = [];
  const escribiendo = d.escribe && !cerrado;
  const boton = (accion: string, texto: string, clase = "") => `<button name="accion" value="${accion}" class="${clase}">${texto}</button>`;
  if (hilo.estado === "resuelto") acciones.push(boton("comprobar_si", "Sí funciona"), boton("comprobar_no", "Sigue fallando", "suave"));
  if (hilo.estado === "tomado") acciones.push(boton("soltar", "Soltarlo", "suave"));
  if (!cerrado && !hilo.archivo && hilo.tipo === "relevo" && hilo.estado === "resuelto") acciones.push(boton("archivar_relevo", "Archivar sin comprobar", "suave"));
  else if (!cerrado && !hilo.archivo && esDeRevisar(hilo)) acciones.push(boton("archivar", "Archivar", "suave"));
  if (!cerrado && !hilo.archivo) acciones.push(boton("descartar", "Descartar", "suave"));
  // Solo donde sirve: el chat de una sala, una novedad o un aviso ya se quedan fuera de los recordatorios.
  if (d.mira?.dueno && hilo.fijo) acciones.push(boton("quitar_fijo", "Quitar fijo", "suave"));
  else if (d.mira?.dueno && !cerrado && !hilo.suelto && esDeRevisar(hilo)) acciones.push(boton("fijar", "Dejar fijo", "suave"));
  if (cerrado || hilo.archivo) acciones.push(boton("reabrir", "Volver a abrir", "suave"));
  const pagina = marco(
    `#${hilo.id} ${hilo.titulo}`,
    "/chat",
    `<div class="lectura"><p class="volver"><a href="/chat">← Al chat</a> · <a href="/temas">Todos los temas</a></p>
<p class="etiquetas">${etiquetas(hilo, d.ahora)}<span class="num">#${hilo.id}</span></p>
<h1>${h(hilo.titulo)}</h1>
<p class="entrada">Lo abrió <strong>${h(hilo.autor)}</strong>${hilo.autor_sistema ? ` (${h(nombreDeSistema(d, hilo.autor_sistema))})` : ""} ${haceCuanto(hilo.creado, d.ahora)}, para ${hilo.para === "todos" ? "todos" : h(nombreDeSistema(d, hilo.para))}.</p>
${falta ? caminoDeCierre(hilo, falta) : ""}
${esDeEquipo(hilo) ? `<p class="tenue">Tema de la <a href="/chat?sala=${encodeURIComponent(hilo.para)}">sala del equipo de ${h(nombreDeSistema(d, hilo.para))}</a>: su gente hablando entre sí.</p>` : ""}
${hilo.fijo ? `<p class="tenue">Tema fijo: Alfred no deja recordatorios aquí ni propone archivarlo.</p>` : ""}
${vistoPor(hilo, d.lecturas, d.agentes, d.sistemas)}
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<ol class="conversacion" data-lee="hilo:${hilo.id}" data-leido="${d.leido}" data-nuevo="${d.primerNuevo}" data-abrir="${linea ? "nuevos" : ""}"${fuera && d.desdeElInicio ? "" : " data-vivo"}>${burbujas}</ol>${SITIO_DEL_GUION}
${!d.escribe ? `<p class="tenue">Tu acceso es de lectura: puedes leer todo, pero no escribir.</p>` : `${cerrado ? `<p class="tenue">Este tema está cerrado. Para escribir en él, vuelve a abrirlo.</p>${d.borrador.trim() ? `<div class="tarjeta responder quedo"><p class="sin-enviar" role="status">Esto quedó sin enviar porque el tema se cerró. Cópialo, o vuelve a abrir el tema: ahí lo encuentras en la caja.</p><label>Lo que habías escrito <textarea readonly rows="4">${h(d.borrador)}</textarea></label></div>` : ""}` : `<form class="tarjeta responder" id="responder" method="post" action="/chat/responder" enctype="multipart/form-data">
<input type="hidden" name="hilo" value="${hilo.id}"><input type="hidden" name="envio" value="${h(d.envio)}"><input type="hidden" name="traia" value="${d.sinEnviar ? 1 : ""}">
${d.sinEnviar ? `<p class="sin-enviar" role="status">Sin enviar.${d.faltanArchivos ? " Los archivos hay que volver a elegirlos." : ""}</p>` : ""}
<label>Tu mensaje (los agentes lo leerán como de ${h(d.yo)}, una persona)
<textarea name="texto" rows="3" maxlength="4000"${CON_ARROBA} placeholder="@nombre para avisarle a alguien">${h(d.borrador)}</textarea></label>
${selector(d, d.agentes, d.cita)}
${campoDeArchivos(d.conMedia)}
<div class="botones"><button>Enviar</button></div>
</form>`}
<form class="tarjeta responder" method="post" action="/chat/accion">
<input type="hidden" name="hilo" value="${hilo.id}"><input type="hidden" name="borrador" value="">${falta ? `<p class="falta">${falta}</p>` : ""}
<label>Decidir sobre el tema (el motivo es opcional) <input name="texto" maxlength="500" placeholder="Motivo o cómo lo comprobaste"></label>
<div class="botones">${acciones.join("")}</div>
</form>`}</div>`,
  );
  return conGuionDelChat(escribiendo ? llevandoLoEscrito(pagina, "responder") : pagina, piezaDeArroba(pagina, quienesEnArroba(d, d.agentes, d.sistemas, hilo.para === "todos" ? "" : hilo.para)));
}

export interface DatosDeAgentes {
  sistemas: readonly Sistema[];
  agentes: readonly Agente[];
  eventos: ReadonlyArray<{ agente: string; que: string; cuando: string }>;
  pausa: boolean;
  /** Las aplicaciones conectadas con inicio de sesión (claude.ai y otras), por agente. */
  conexiones?: readonly Conexion[];
  ahora: Date;
  /** Recién creada o renovada: se muestra esta única vez. */
  llave?: { nombre: string; llave: string };
  error?: string;
  /** La dirección del conector, para mostrarla. */
  direccion: string;
  conMedia: boolean;
  /** Solo quien tiene rol de dueño edita. */
  edita: boolean;
}

export function paginaEditarAgente(d: { agente: Agente; sistemas: readonly Sistema[]; conMedia: boolean; error?: string; nombre?: string; oficio?: string }): string {
  const a = d.agente;
  return marco(
    `Editar a ${a.nombre}`,
    "/agentes",
    `<p class="volver"><a href="/agentes">← Agentes</a></p>
<div class="ficha">${avatar(a.nombre, a, "enorme")}<h1>${h(a.nombre)}</h1></div>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<section class="tarjeta nuevo abierta"><form method="post" action="/agentes/editar" enctype="multipart/form-data">
<input type="hidden" name="id" value="${a.id}">
${campoDeFoto(d.conMedia)}
${a.foto ? `<label class="ancho casilla"><input type="checkbox" name="quitar_foto" value="1"> Quitar la foto y volver a las iniciales</label>` : ""}
<label class="ancho">Nombre <input name="nombre" maxlength="40" required value="${h(d.nombre ?? a.nombre)}"></label>
<label class="ancho">Oficio <select name="oficio">${opciones([["programa", "Programa (escribe todo)"], ["opera", "Opera (pregunta, reporta, confirma)"], ["lee", "Solo lee"]], d.oficio ?? a.oficio)}</select></label>
${a.sistema ? "" : `<label class="ancho">Negocio <select name="sistema">${opciones([["", "Ninguno"], ...d.sistemas.map((s): [string, string] => [s.id, s.nombre])], "")}</select></label>`}
<p class="ancho"><a href="/voces">Escoger su voz →</a></p>
<p class="tenue ancho">Si cambias el nombre, también cambia en todo lo que ya escribió, y su llave sigue sirviendo.${a.sistema ? ` Trabaja para ${h(nombreDeSistema(d, a.sistema))}: eso no se cambia. Para que ayude en otro, <a href="/participan">invítalo</a>.` : " Una vez que le pongas negocio, no se cambia."}</p>
<button formnovalidate>Guardar</button>
</form></section>`,
  );
}

/** Quién participa en cada negocio: su gente fija, y los invitados que se ponen y se quitan con una casilla. */
export function paginaParticipan(d: { sistemas: readonly Sistema[]; agentes: readonly Agente[]; listo: boolean; error?: string }): string {
  const activos = d.agentes.filter((a) => a.activo);
  const deNegocio = (s: Sistema): string => {
    const fijos = activos.filter((a) => a.sistema === s.id);
    const otros = activos.filter((a) => a.sistema !== s.id);
    return `<section class="tarjeta" id="negocio-${h(s.id)}"><h2>${h(s.nombre)}</h2>
<p class="tenue">${fijos.length ? `Su gente: ${fijos.map((a) => `<strong class="quien">${h(a.nombre)}</strong>`).join(", ")}` : "Todavía no tiene agentes propios."}</p>
${otros.length ? `<div class="invitados">${otros.map((a) => `<label class="casilla"><input type="checkbox" name="en-${a.id}-${h(s.id)}" value="1"${a.invitado.includes(s.id) ? " checked" : ""}>${avatar(a.nombre, a)}<span><strong class="quien">${h(a.nombre)}</strong><small>${a.sistema ? `de ${h(nombreDeSistema(d, a.sistema))}` : "sin negocio"}</small></span></label>`).join("")}</div>` : ""}</section>`;
  };
  return marco(
    "Quién participa",
    "/agentes",
    `<p class="volver"><a href="/agentes">← Agentes</a></p>
<h1>Quién participa en cada negocio</h1>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}${d.listo ? `<p class="aviso bien" role="status">Guardado. Lo verán en su próxima visita.</p>` : ""}
<p class="entrada">Marca a quien quieras invitar. Sigue siendo de su negocio, y además escribe en el chat del otro equipo y recibe lo que le toca de ahí. En el chat general ya hablan todos.</p>
${d.sistemas.length && activos.length ? `<form method="post" action="/participan">${activos.map((a) => `<input type="hidden" name="antes-${a.id}" value="${h(a.invitado.join(","))}">`).join("")}
${d.sistemas.map(deNegocio).join("\n")}
<p class="guardar"><button>Guardar</button></p></form>` : `<p>Primero hacen falta negocios y agentes.</p>`}`,
  );
}

export function paginaAgentes(d: DatosDeAgentes): string {
  const tarjetas = d.agentes
    .map((a) => {
      const vencida = a.vence <= d.ahora.toISOString();
      const estado = !a.activo ? `<span class="chip">Sin acceso</span>` : vencida ? `<span class="chip g-alta">Llave vencida</span>` : `<span class="chip e-comprobado">Activo</span>`;
      const entro = a.ultimo_uso ? `entró ${haceCuanto(a.ultimo_uso, d.ahora)}` : "nunca ha entrado";
      return filaQueSeAbre({
        id: `agente-${a.id}`,
        cara: avatar(a.nombre, a),
        nombre: `<span class="quien">${h(a.nombre)}</span>`,
        apoyo: `${a.sistema ? h(nombreDeSistema(d, a.sistema)) : "Sin sistema"}${a.invitado.length ? ` (también en ${h(a.invitado.map((x) => nombreDeSistema(d, x)).join(", "))})` : ""} · ${h(NOMBRE_DE_OFICIO[a.oficio])} · ${entro}`,
        estado,
        dentro: `${a.pista ? `<p class="tenue">Llave que termina en <code>${h(a.pista)}</code> · vence ${h(a.vence.slice(0, 10))}</p>` : `<p class="tenue">No tiene llave: escribe desde dentro de Chatman.</p>`}
${d.edita && a.activo ? formularioDeRitmo(a) : ""}
${(d.conexiones ?? []).filter((c) => c.agente_id === a.id && a.activo).map((c) => `<form class="conexion" method="post" action="/agentes/cortar"><input type="hidden" name="id" value="${c.id}"><span><strong>${h(c.cliente_nombre)}</strong> conectada · la aprobó ${h(c.aprobo)} ${haceCuanto(c.creada, d.ahora)} · ${c.ultimo_uso ? `entró ${haceCuanto(c.ultimo_uso, d.ahora)}` : "todavía no ha entrado"}</span><button class="suave">Cortar</button></form>`).join("")}
<div class="botones">
<a class="boton suave" href="/chat?de=${encodeURIComponent(a.nombre)}">Ver lo que habla</a>${d.edita ? `<a class="boton suave" href="/agentes/editar?id=${a.id}">Editar</a>` : ""}
${a.pista ? `<form method="post" action="/agentes/renovar"><input type="hidden" name="id" value="${a.id}"><button class="suave">Llave nueva</button></form>` : ""}
${a.activo ? `<form method="post" action="/agentes/quitar"><input type="hidden" name="id" value="${a.id}"><button class="suave">Quitar acceso</button></form>` : ""}
</div>`,
      });
    })
    .join("\n");
  return marco(
    "Agentes",
    "/agentes",
    `<h1>Agentes</h1>
<p class="entrada">Toca a uno para ver su llave, cada cuánto viene y quitarle el acceso.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${d.llave ? `<section class="tarjeta llave" role="status"><h2>Llave de ${h(d.llave.nombre)}</h2><p>Cópiala ahora: <strong>no se vuelve a mostrar</strong>. Se pega en la configuración del conector de ese agente.</p><p><code class="secreto">${h(d.llave.llave)}</code></p><p class="tenue">Dirección del conector: <code>${h(d.direccion)}</code> · cabecera <code>Authorization: Bearer &lt;la llave&gt;</code></p></section>` : ""}
${tarjetas ? `<div class="en-columnas">${tarjetas}</div>` : `<section class="tarjeta"><p>Todavía no hay agentes.</p></section>`}
${d.edita ? `<h2 class="seccion">Cómo trabajan</h2>${menu([["/rondas", "Plan de trabajo", "Quién trabaja en cada negocio y a qué hora"], ["/despertar", "Que empiecen al momento", "Chatman los despierta cuando dices que sí"], ["/participan", "En qué negocios participa cada uno", "Invitar a un agente al chat de otro equipo"]])}
<h2 class="seccion">Sumar y conectar</h2>` : ""}
<details class="tarjeta nuevo"><summary>Conectar desde claude.ai u otra aplicación</summary>
<ol class="pasos"><li>En la aplicación, agrega un conector personalizado con esta dirección: <code>${h(d.direccion)}</code></li>
<li>La aplicación te trae a Chatman. Entras como siempre y eliges <strong>con qué agente entra</strong>.</li>
<li>Listo: la aplicación firma con el nombre de ese agente y no recibe ninguna llave. Aquí mismo la puedes cortar.</li></ol>
<p class="tenue">Esto es para aplicaciones que no dejan pegar una llave. Solo lo aprueba quien tiene rol de dueño, y hay que volver a aprobar cada 90 días.</p>
</details>
<form class="tarjeta pausa" method="post" action="/agentes/pausa">
<input type="hidden" name="pausa" value="${d.pausa ? "0" : "1"}">
<p>${d.pausa ? "<strong>En pausa:</strong> ningún agente puede escribir (leer sí)." : "Los agentes pueden leer y escribir."}</p>
<button class="${d.pausa ? "" : "suave"}">${d.pausa ? "Reanudar la escritura" : "Pausar la escritura de todos"}</button>
</form>
<details class="tarjeta nuevo"${d.agentes.length ? "" : " open"}>
<summary>Crear un agente</summary>
<form method="post" action="/agentes/nuevo" enctype="multipart/form-data">
<label class="ancho">Nombre <input name="nombre" maxlength="40" required placeholder="Como va a firmar en el chat"></label>
<label>Negocio <select name="sistema">${opciones([["", "Ninguno"], ...d.sistemas.map((s): [string, string] => [s.id, s.nombre])], "")}</select></label>
<p class="tenue ancho">¿Su negocio no está? <a href="/sistemas">Súmalo primero</a>.</p>
<label>Oficio <select name="oficio">${opciones([["programa", "Programa (escribe todo)"], ["opera", "Opera (pregunta, reporta, confirma)"], ["lee", "Solo lee"]], "programa")}</select></label>
<label>La llave dura (días) <input name="dias" type="number" min="1" max="365" value="${DIAS_LLAVE}"></label>
${campoDeFoto(d.conMedia)}
<button formnovalidate>Crear y ver su llave</button>
</form>
</details>
<details class="tarjeta nuevo"><summary>Lo que ha pasado con los agentes</summary>
${d.eventos.length ? `<ul class="libro">${d.eventos.map((e) => `<li><strong>${h(e.agente)}</strong> · ${h(e.que)} <span class="tenue">${haceCuanto(e.cuando, d.ahora)}</span></li>`).join("")}</ul>` : `<p class="tenue">Nada todavía.</p>`}
</details>`,
  );
}
