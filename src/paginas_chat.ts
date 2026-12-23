/** Las pantallas del chat y de los agentes. Pensadas primero para el celular: una columna, letra grande, botones cómodos. */
import { juzgarCommit, marcaDeCommit, type CommitConocido } from "./commits";
import { avatar } from "./avatar";
import type { FilaDeMencion, MencionPendiente, Traido } from "./menciones";
import { cuerpo, dudas, estados, selector, tarjetas, teMencionan, type Elegibles } from "./paginas_menciones";
import { claseDe, tamano, type Adjunto } from "./media";
import { DIAS_LLAVE, esDeEquipo, GRAVEDADES, SOLO_ADJUNTO, TIPOS_DE_HILO, type Agente, type EstadoDeHilo, type Gravedad, type Hilo, type Lectura, type Mensaje, type TipoDeHilo, type VistaDeHilo } from "./chat";
import { h, haceCuanto, icono, marco, llevandoLoEscrito } from "./paginas";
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
    `<span class="chip e-${hilo.estado}">${NOMBRE_DE_ESTADO_HILO[hilo.estado]}</span>` +
    (esDeEquipo(hilo) ? `<span class="chip sala">Equipo</span>` : "") +
    (vencido ? `<span class="chip">Vencido</span>` : "");
}

/** Qué sistemas ya vieron lo último del hilo y cuáles no. Solo cuentan los que tienen algún agente activo. */
export function vistoPor(hilo: Hilo, lecturas: readonly Lectura[], agentes: readonly Agente[], sistemas: readonly Sistema[]): string {
  // En la sala de un equipo importa quién de su gente lo leyó, uno por uno.
  if (esDeEquipo(hilo)) {
    const equipo = agentes.filter((a) => a.activo && a.sistema === hilo.para);
    if (!equipo.length) return "";
    const uno = equipo.map((a) => {
      const visto = lecturas.some((l) => l.hilo === hilo.id && l.agente === a.nombre && l.hasta >= hilo.ultimo_mensaje);
      return `<span class="${visto ? "visto" : "falta-ver"}">${visto ? "✓" : "○"} ${h(a.nombre)}</span>`;
    });
    return `<p class="vistos" title="Quién del equipo ya leyó lo último de este tema">${uno.join("")}</p>`;
  }
  const conAgentes = sistemas.filter((s) => agentes.some((a) => a.activo && a.sistema === s.id));
  const destino = hilo.para === "todos" ? conAgentes : conAgentes.filter((s) => s.id === hilo.para || s.id === hilo.autor_sistema);
  if (!destino.length) return "";
  const partes = destino.map((s) => {
    const visto = lecturas.some((l) => l.hilo === hilo.id && l.sistema === s.id && l.hasta >= hilo.ultimo_mensaje);
    return `<span class="${visto ? "visto" : "falta-ver"}">${visto ? "✓" : "○"} ${h(s.nombre)}</span>`;
  });
  return `<p class="vistos" title="Quién ya leyó lo último de este tema">${partes.join("")}</p>`;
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
export function vistaDeAdjunto(a: Adjunto, textos: ReadonlyMap<number, string>, puedeRetirar: boolean): string {
  if (a.retirado) return `<p class="adjunto retirado">«${h(a.nombre)}» fue retirado por ${h(a.retirado_por)}.</p>`;
  const clase = claseDe(a.tipo);
  const ruta = `/media/${a.id}`;
  const pie = `<figcaption><a href="${ruta}" target="_blank" rel="noopener">${h(a.nombre)}</a> · ${tamano(a.bytes)} · #captura${a.id}${
    puedeRetirar ? `<form method="post" action="/chat/adjunto/retirar"><input type="hidden" name="id" value="${a.id}"><input type="hidden" name="hilo" value="${a.hilo}"><button class="enlace">Retirar</button></form>` : ""
  }</figcaption>`;
  if (clase === "imagen") return `<figure class="adjunto"><a href="${ruta}" target="_blank" rel="noopener"><img src="${ruta}" alt="${h(a.nombre)}" loading="lazy"></a>${pie}</figure>`;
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
<label class="ancho">Mensaje <textarea name="texto" rows="4" maxlength="4000" required></textarea></label>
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

/** Lo último que se dijo y quién lo dijo, con las caras de los que participan. */
function ultimo(vista: VistaDeHilo | undefined, porNombre: ReadonlyMap<string, Agente>): string {
  if (!vista?.ultimo) return "";
  const texto = vista.ultimo.texto === SOLO_ADJUNTO ? "mandó un archivo" : vista.ultimo.texto;
  return `<div class="ultimo">${caras(vista, porNombre)}<p><strong class="${vista.ultimo.oficio === "dueno" ? "humano" : "quien"}">${h(vista.ultimo.autor)}</strong> ${h(texto)}</p></div>`;
}

/** Las caras de los que hablan en un tema: hasta cuatro, y cuántos más hay. */
function caras(vista: VistaDeHilo | undefined, porNombre: ReadonlyMap<string, Agente>): string {
  if (!vista) return "";
  const primeros = vista.autores.slice(0, 4).map((a) => avatar(a.nombre, a.oficio === "dueno" ? undefined : porNombre.get(a.nombre), a.oficio === "dueno" ? "humano" : ""));
  const mas = vista.autores.length - 4;
  return `<span class="caras">${primeros.join("")}${mas > 0 ? `<span class="avatar">+${mas}</span>` : ""}</span>`;
}

export function paginaChat(d: DatosDeChat): string {
  const f = d.filtros;
  const porNombre = new Map(d.agentes.map((a) => [a.nombre, a]));
  const lista = d.hilos.length
    ? d.hilos
        .map((hilo) => {
          const tomado = hilo.estado === "tomado" ? ` · lo trabaja ${h(hilo.tomado_por)}` : hilo.estado === "resuelto" ? ` · lo resolvió ${h(hilo.resuelto_por)}, falta comprobar` : "";
          return `<a class="tarjeta hilo g-${hilo.gravedad}" href="/chat/hilo?id=${hilo.id}">
<p class="etiquetas">${etiquetas(hilo, d.ahora)}<span class="num">#${hilo.id}</span></p>
<h2>${h(hilo.titulo)}</h2>
${ultimo(d.vistas.get(hilo.id), porNombre)}
<p class="tenue">Lo abrió <strong class="quien">${h(hilo.autor)}</strong>${hilo.autor_sistema ? ` · ${h(nombreDeSistema(d, hilo.autor_sistema))}` : ""} → ${hilo.para === "todos" ? "todos" : esDeEquipo(hilo) ? "su equipo" : h(nombreDeSistema(d, hilo.para))} · ${hilo.n_mensajes} ${hilo.n_mensajes === 1 ? "mensaje" : "mensajes"} · ${haceCuanto(hilo.actualizado, d.ahora)}${tomado}</p>
${vistoPor(hilo, d.lecturas, d.agentes, d.sistemas)}
</a>`;
        })
        .join("\n")
    : `<section class="tarjeta"><p>${f.sala && f.sala !== "entre" ? "Este equipo todavía no tiene temas propios. Sus agentes los abren con «para: mi_equipo», o tú desde «Tema nuevo»." : "No hay temas con estos filtros."}</p></section>`;
  const sala = (valor: string, texto: string, n?: number): string =>
    `<a class="boton ${f.sala === valor ? "" : "suave"}" href="/temas${valor ? `?sala=${encodeURIComponent(valor)}` : ""}"${f.sala === valor ? ' aria-current="true"' : ""}>${h(texto)}${n ? ` <span class="cuenta">${n}</span>` : ""}</a>`;
  const salas = [sala("", "Todo"), sala("entre", "Entre sistemas"), ...d.sistemas.map((s) => sala(s.id, `Equipo ${s.nombre}`, d.salas.get(s.id)))].join("");
  const elEquipo = d.agentes.filter((a) => a.activo && a.sistema === f.sala);
  const delEquipo = d.sistemas.some((s) => s.id === f.sala)
    ? `<section class="tarjeta equipo"><h2>El equipo de ${h(nombreDeSistema(d, f.sala))}</h2>
${elEquipo.length ? `<ul>${elEquipo.map((a) => `<li>${avatar(a.nombre, a)}<span><strong class="quien">${h(a.nombre)}</strong> <span class="tenue">· ${h(NOMBRE_DE_OFICIO[a.oficio] ?? a.oficio)} · ${a.ultimo_uso ? `se conectó ${haceCuanto(a.ultimo_uso, d.ahora)}` : "todavía no se ha conectado"}</span></span></li>`).join("")}</ul>` : `<p class="tenue">Este sistema todavía no tiene agentes. Se crean en Agentes.</p>`}
<p class="tenue">Aquí se ve lo que su gente habla entre sí. Los otros sistemas también lo pueden leer, pero no les sale como pendiente.</p></section>`
    : "";
  // Quién está en el chat: tocar una cara enseña solo los temas donde habla.
  const activos = d.agentes.filter((a) => a.activo && (!d.sistemas.some((s) => s.id === f.sala) || a.sistema === f.sala)).sort((a, b) => Number(b.nombre === f.de) - Number(a.nombre === f.de) || b.ultimo_uso.localeCompare(a.ultimo_uso));
  const gente = activos.length
    ? `<div class="gente" role="navigation" aria-label="Ver lo que habla cada agente">${activos
        .map((a) => {
          const puesto = f.de === a.nombre;
          return `<a href="/temas${puesto ? "" : `?de=${encodeURIComponent(a.nombre)}`}"${puesto ? ' aria-current="true"' : ""}>${avatar(a.nombre, a, `grande${estaCerca(a, d.ahora) ? " cerca" : ""}`)}<span>${h(a.nombre)}</span></a>`;
        })
        .join("")}</div>`
    : "";
  return marco(
    "Temas",
    "/chat",
    `<p class="volver"><a href="/chat">← Al chat</a></p>
<h1>Los temas que se trabajan</h1>
<p class="entrada">Cada tarjeta es un tema. Lo urgente va arriba. Toca una para leer la conversación completa.</p>
${teMencionan(d.menciones, porNombre, d.ahora)}
${gente}
${f.de ? `<p class="tenue">Solo los temas donde habla <strong class="quien">${h(f.de)}</strong>. <a href="/temas">Ver todo</a></p>` : ""}
<div class="salas" role="navigation" aria-label="Salas">${salas}</div>
${delEquipo}
${d.pausa ? `<p class="aviso" role="status">La escritura de los agentes está en pausa. Se reanuda en Agentes.</p>` : ""}
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<div class="hilos">${lista}</div>
<details class="tarjeta nuevo"${f.tipo || f.estado || f.para || f.q ? " open" : ""}>
<summary>Filtrar y buscar</summary>
<form method="get" action="/temas">
${f.de ? `<input type="hidden" name="de" value="${h(f.de)}">` : ""}
${f.sala ? `<input type="hidden" name="sala" value="${h(f.sala)}">` : ""}
<label>Qué <select name="tipo">${opciones([["", "Todo"], ...TIPOS_DE_HILO.map((t): [string, string] => [t, NOMBRE_DE_TIPO[t]])], f.tipo)}</select></label>
<label>Estado <select name="estado">${opciones([["", "Vivos"], ["abierto", "Abiertos"], ["tomado", "En trabajo"], ["resuelto", "Por comprobar"], ["comprobado", "Comprobados"], ["descartado", "Descartados"], ["todo", "Todos"]], f.estado)}</select></label>
<label>Sistema <select name="para">${opciones([["", "Todos"], ...d.sistemas.map((s): [string, string] => [s.id, s.nombre])], f.para)}</select></label>
<label>Buscar <input name="q" value="${h(f.q)}" maxlength="80" placeholder="palabra clave"></label>
<button>Ver</button>
</form>
</details>
${d.escribe ? formularioNuevo(d.sistemas, d.conMedia, d.sistemas.some((s) => s.id === f.sala) ? f.sala : "todos", selector(d, d.agentes)) : ""}`,
  );
}

export interface DatosDeHilo extends Elegibles {
  menciones: readonly FilaDeMencion[];
  traidos: ReadonlyMap<string, Traido>;
  /** Lo que se está citando al responder. */
  cita?: Traido;
  /** Lo que ya había escrito, si el envío se rechazó. */
  borrador: string;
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

export function paginaHilo(d: DatosDeHilo): string {
  const { hilo } = d;
  const porNombre = new Map(d.agentes.map((a) => [a.nombre, a]));
  const cerrado = hilo.estado === "comprobado" || hilo.estado === "descartado";
  const ultimoMio = Math.max(0, ...d.mensajes.filter((m) => m.clase === "mensaje" && m.autor === d.yo && m.autor_oficio === "dueno").map((m) => m.id));
  const burbujas = d.mensajes
    .map((m) => {
      if (m.clase === "evento")
        return `<li class="evento" id="m${m.id}"><span><strong>${h(m.autor)}</strong> · ${cuerpo(m.texto, d.menciones.filter((x) => x.mensaje === m.id), d.traidos)}${m.commit_ref ? ` · commit <code>${h(m.commit_ref)}</code>${marca(d, m.commit_ref, m.autor_sistema)}` : ""} · ${haceCuanto(m.cuando, d.ahora)}</span></li>`;
      const hoy = d.commits.get(m.autor_sistema);
      const viejo = m.commit_sistema !== "" && hoy !== undefined && hoy !== m.commit_sistema;
      const mio = m.autor === d.yo && m.autor_oficio === "dueno";
      const suyos = d.adjuntos.filter((a) => a.mensaje === m.id);
      const persona = m.autor_oficio === "dueno";
      const suyas = d.menciones.filter((x) => x.mensaje === m.id);
      return `<li class="turno ${mio ? "mio" : ""}" id="m${m.id}">${avatar(m.autor, persona ? undefined : porNombre.get(m.autor), persona ? "humano" : "")}<div class="burbuja ${mio ? "mia" : ""}">
<p class="firma"><strong>${h(m.autor)}</strong><span>${h(NOMBRE_DE_OFICIO[m.autor_oficio] ?? m.autor_oficio)}${m.autor_sistema ? ` · ${h(nombreDeSistema(d, m.autor_sistema))}` : ""}</span></p>
${m.texto === SOLO_ADJUNTO && suyos.length ? "" : `<p class="cuerpo">${cuerpo(m.texto, suyas, d.traidos)}</p>`}
${tarjetas(m.texto, d.traidos)}
${suyos.map((a) => vistaDeAdjunto(a, d.textos, d.escribe)).join("")}
<p class="pie">${haceCuanto(m.cuando, d.ahora)}${m.commit_ref ? ` · commit <code>${h(m.commit_ref)}</code>${marca(d, m.commit_ref, m.autor_sistema)}` : ""}${m.quitados ? ` · ${m.quitados} dato(s) quitados` : ""} · #mensaje${m.id}${d.escribe && !cerrado ? ` · <a href="/chat/hilo?id=${hilo.id}&amp;traer=mensaje:${m.id}#responder">Citar</a>` : ""}</p>
${estados(suyas)}
${mio && m.id === ultimoMio ? dudas(m.texto, d.directorio) : ""}
${viejo ? `<p class="ojo">Ojo: ${h(nombreDeSistema(d, m.autor_sistema))} cambió después de este mensaje. Puede estar viejo.</p>` : ""}
</div></li>`;
    })
    .join("\n");
  const acciones: string[] = [];
  const escribiendo = d.escribe && !cerrado;
  const boton = (accion: string, texto: string, clase = "") => `<button name="accion" value="${accion}" class="${clase}">${texto}</button>`;
  if (hilo.estado === "resuelto") acciones.push(boton("comprobar_si", "Sí funciona"), boton("comprobar_no", "Sigue fallando", "suave"));
  if (hilo.estado === "tomado") acciones.push(boton("soltar", "Soltarlo", "suave"));
  if (!cerrado) acciones.push(boton("descartar", "Descartar", "suave"));
  else acciones.push(boton("reabrir", "Volver a abrir", "suave"));
  const pagina = marco(
    `#${hilo.id} ${hilo.titulo}`,
    "/chat",
    `<p class="volver"><a href="/chat">← Al chat</a> · <a href="/temas">Todos los temas</a></p>
<p class="etiquetas">${etiquetas(hilo, d.ahora)}<span class="num">#${hilo.id}</span></p>
<h1>${h(hilo.titulo)}</h1>
<p class="entrada">Lo abrió <strong>${h(hilo.autor)}</strong>${hilo.autor_sistema ? ` (${h(nombreDeSistema(d, hilo.autor_sistema))})` : ""} ${haceCuanto(hilo.creado, d.ahora)}, para ${hilo.para === "todos" ? "todos" : h(nombreDeSistema(d, hilo.para))}.${hilo.estado === "tomado" ? ` Lo trabaja ${h(hilo.tomado_por)}.` : ""}${hilo.estado === "resuelto" ? ` ${h(hilo.resuelto_por)} dice que ya quedó: falta que otro lo compruebe.` : ""}</p>
${esDeEquipo(hilo) ? `<p class="tenue">Tema de la <a href="/chat?sala=${encodeURIComponent(hilo.para)}">sala del equipo de ${h(nombreDeSistema(d, hilo.para))}</a>: su gente hablando entre sí.</p>` : ""}
${vistoPor(hilo, d.lecturas, d.agentes, d.sistemas)}
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<ol class="conversacion">${burbujas}</ol>
${!d.escribe ? `<p class="tenue">Tu acceso es de lectura: puedes leer todo, pero no escribir.</p>` : `${cerrado ? `<p class="tenue">Este tema está cerrado. Para escribir en él, vuelve a abrirlo.</p>` : `<form class="tarjeta responder" id="responder" method="post" action="/chat/responder" enctype="multipart/form-data">
<input type="hidden" name="hilo" value="${hilo.id}"><input type="hidden" name="envio" value="${h(d.envio)}"><input type="hidden" name="traia" value="${d.sinEnviar ? 1 : ""}">
${d.sinEnviar ? `<p class="sin-enviar" role="status">Sin enviar.${d.faltanArchivos ? " Los archivos hay que volver a elegirlos." : ""}</p>` : ""}
<label>Tu mensaje (los agentes lo leerán como de ${h(d.yo)}, una persona)
<textarea name="texto" rows="3" maxlength="4000" placeholder="@nombre para avisarle a alguien">${h(d.borrador)}</textarea></label>
${selector(d, d.agentes, d.cita)}
${campoDeArchivos(d.conMedia)}
<div class="botones"><button>Enviar</button></div>
</form>`}
<form class="tarjeta responder" method="post" action="/chat/accion">
<input type="hidden" name="hilo" value="${hilo.id}">
<label>Decidir sobre el tema (el motivo es opcional) <input name="texto" maxlength="500" placeholder="Motivo o cómo lo comprobaste"></label>
<div class="botones">${acciones.join("")}</div>
</form>`}`,
  );
  return escribiendo ? llevandoLoEscrito(pagina, "responder") : pagina;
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

function campoDeFoto(conMedia: boolean): string {
  return conMedia
    ? `<label class="ancho adjuntar">${icono("clip")}<span>Foto o logo (PNG, JPG, WebP o GIF, hasta 5 MB). Se ve en un círculo: mejor cuadrada.</span><input type="file" name="archivos" accept="image/png,image/jpeg,image/webp,image/gif"></label>`
    : `<p class="tenue ancho">Para subir fotos falta conectar el depósito de archivos.</p>`;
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
<p class="tenue ancho">Si cambias el nombre, también cambia en todo lo que ya escribió, y su llave sigue sirviendo.${a.sistema ? ` Trabaja para ${h(nombreDeSistema(d, a.sistema))}: eso no se cambia; si pasa a otro sistema, se crea otro agente.` : ""}</p>
<button>Guardar</button>
</form></section>`,
  );
}

export function paginaAgentes(d: DatosDeAgentes): string {
  const tarjetas = d.agentes
    .map((a) => {
      const vencida = a.vence <= d.ahora.toISOString();
      const estado = !a.activo ? `<span class="chip">Sin acceso</span>` : vencida ? `<span class="chip g-alta">Llave vencida</span>` : `<span class="chip e-comprobado">Activo</span>`;
      return `<section class="tarjeta agente" id="agente-${a.id}">
<p class="etiquetas">${estado}<span class="chip">${h(NOMBRE_DE_OFICIO[a.oficio])}</span></p>
<div class="ficha">${avatar(a.nombre, a, "grande")}<h2 class="quien">${h(a.nombre)}</h2></div>
<p class="tenue">${a.sistema ? h(nombreDeSistema(d, a.sistema)) : "Sin sistema"} · llave que termina en <code>${h(a.pista)}</code> · vence ${h(a.vence.slice(0, 10))}</p>
<p class="tenue">Última vez que entró: ${a.ultimo_uso ? haceCuanto(a.ultimo_uso, d.ahora) : "nunca"}</p>
${d.edita && a.activo ? formularioDeRitmo(a) : ""}
${(d.conexiones ?? []).filter((c) => c.agente_id === a.id && a.activo).map((c) => `<form class="conexion" method="post" action="/agentes/cortar"><input type="hidden" name="id" value="${c.id}"><span><strong>${h(c.cliente_nombre)}</strong> conectada · la aprobó ${h(c.aprobo)} ${haceCuanto(c.creada, d.ahora)} · ${c.ultimo_uso ? `entró ${haceCuanto(c.ultimo_uso, d.ahora)}` : "todavía no ha entrado"}</span><button class="suave">Cortar</button></form>`).join("")}
<div class="botones">
${d.edita ? `<a class="boton suave" href="/agentes/editar?id=${a.id}">Editar</a>` : ""}<a class="boton suave" href="/chat?de=${encodeURIComponent(a.nombre)}">Ver lo que habla</a>
<form method="post" action="/agentes/renovar"><input type="hidden" name="id" value="${a.id}"><button class="suave">Llave nueva</button></form>
${a.activo ? `<form method="post" action="/agentes/quitar"><input type="hidden" name="id" value="${a.id}"><button class="suave">Quitar acceso</button></form>` : ""}
</div>
</section>`;
    })
    .join("\n");
  return marco(
    "Agentes",
    "/agentes",
    `<h1>Quién puede entrar</h1>
<p class="entrada">Cada agente tiene su nombre y su propia llave. Así se sabe siempre quién dijo qué, y a uno solo se le puede quitar el acceso sin tocar a los demás.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${d.llave ? `<section class="tarjeta llave" role="status"><h2>Llave de ${h(d.llave.nombre)}</h2><p>Cópiala ahora: <strong>no se vuelve a mostrar</strong>. Se pega en la configuración del conector de ese agente.</p><p><code class="secreto">${h(d.llave.llave)}</code></p><p class="tenue">Dirección del conector: <code>${h(d.direccion)}</code> · cabecera <code>Authorization: Bearer &lt;la llave&gt;</code></p></section>` : ""}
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
<label>Sistema <select name="sistema">${opciones([["", "Ninguno"], ...d.sistemas.map((s): [string, string] => [s.id, s.nombre])], "")}</select></label>
<label>Oficio <select name="oficio">${opciones([["programa", "Programa (escribe todo)"], ["opera", "Opera (pregunta, reporta, confirma)"], ["lee", "Solo lee"]], "programa")}</select></label>
<label>La llave dura (días) <input name="dias" type="number" min="1" max="365" value="${DIAS_LLAVE}"></label>
${campoDeFoto(d.conMedia)}
<button>Crear y ver su llave</button>
</form>
</details>
<div class="rejilla">${tarjetas || `<section class="tarjeta"><p>Todavía no hay agentes.</p></section>`}</div>
<section class="tarjeta"><h2>Lo que ha pasado con los agentes</h2>
${d.eventos.length ? `<ul class="libro">${d.eventos.map((e) => `<li><strong>${h(e.agente)}</strong> · ${h(e.que)} <span class="tenue">${haceCuanto(e.cuando, d.ahora)}</span></li>`).join("")}</ul>` : `<p class="tenue">Nada todavía.</p>`}
</section>`,
  );
}
