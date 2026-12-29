/** Las pantallas del panel: HTML armado en el servidor, sin JavaScript. Todo texto que viene de fuera se escapa. */
import type { Encargo } from "./encargos";
import { tarjetaDeEncargo } from "./paginas_encargos";
import { cuerpoDelMapa, type DatosDelMapa } from "./paginas_mapa";
import { ramasDeUnVistazo } from "./paginas_ramas";
import { cosasDe, type Cosa } from "./paginas_recorrido";
import type { RamasDe } from "./ramas";
import type { SistemaGuardado } from "./sistemas";
import { LENTES, RUTA_ESTILOS } from "./estilos";
import type { HerramientaGuardada, PiezaConArchivos, Salud, UltimaFicha } from "./almacen";
import { avatar } from "./avatar";
import type { Agente } from "./chat";
import type { MencionPendiente } from "./menciones";
import { compararArchivos, type Estado, type Fila, type Resumen } from "./comparar";
import type { Novedades } from "./leido";
import { ID_DE_CHATMAN, type Sistema } from "./tipos";
import type { Propuesta } from "./propuestas";
import type { Asistencia } from "./turno";
import type { CambioDeRepo, MovimientoDelDia } from "./repos";
import { estaCerca } from "./paginas_chat";
import { cifras, equipoALaVista, loUltimo, movimiento, type SemanaDelEquipo } from "./tablero";
import { caminoDeAprobaciones, cuentasDePropuestas, recienContestada, tarjetaDePropuesta } from "./paginas_propuestas";

export type Tipo = "modulo" | "componente" | "herramienta";

export const TIPOS: ReadonlyArray<[Tipo, string]> = [
  ["modulo", "Módulos"],
  ["herramienta", "Herramientas"],
  ["componente", "Componentes"],
];

export const NOMBRE_DE_ESTADO: Record<Estado, string> = {
  igual: "Igual",
  unica: "Solo aquí",
  atrasada: "Atrasada",
  distinta: "Distinta",
  falta: "No la tiene",
  no_aplica: "No aplica",
};

const SIGNO_DE_ESTADO: Record<Estado, string> = {
  igual: "✓",
  unica: "★",
  atrasada: "↓",
  distinta: "≠",
  falta: "–",
  no_aplica: "∅",
};

const EXPLICACION: Record<Estado, string> = {
  igual: "La tiene, igual que las demás que la tienen.",
  unica: "Es la única que la tiene.",
  atrasada: "La tiene, pero otra hermana tiene una versión mayor.",
  distinta: "Misma versión que otra, pero el código no es igual.",
  falta: "No la tiene y nadie ha decidido nada.",
  no_aplica: "Se decidió que no la necesita.",
};

const DIAS_FICHA_VIEJA = 7;
const MAX_ARCHIVOS_A_LA_VISTA = 60;

export function h(texto: unknown): string {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function consulta(parametros: Record<string, string | undefined>): string {
  const partes = Object.entries(parametros)
    .filter((par): par is [string, string] => Boolean(par[1]))
    .map(([clave, valor]) => `${encodeURIComponent(clave)}=${encodeURIComponent(valor)}`);
  // Va dentro de un atributo href: el «&» se escribe ya escapado.
  return partes.length ? `?${partes.join("&amp;")}` : "";
}

/** «hace 3 horas», «hace 2 días»… a partir de una fecha ISO. Vacío o ilegible → «nunca». */
export function haceCuanto(iso: string, ahora: Date): string {
  const momento = Date.parse(iso);
  if (!iso || Number.isNaN(momento)) return "nunca";
  const minutos = Math.max(0, Math.floor((ahora.getTime() - momento) / 60000));
  if (minutos < 2) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} minutos`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return horas === 1 ? "hace 1 hora" : `hace ${horas} horas`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "hace 1 día" : `hace ${dias} días`;
}

function diasDesde(iso: string, ahora: Date): number {
  const momento = Date.parse(iso);
  return Number.isNaN(momento) ? Infinity : (ahora.getTime() - momento) / 86400000;
}

/** Los iconos del panel: trazos propios, sin depender de nadie. Heredan el color del texto. */
const TRAZOS: Record<string, string> = {
  inicio: '<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  mejoras: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1.2.9 2V16h5.4v-.2c0-.8.3-1.5.9-2A6 6 0 0 0 12 3z"/>',
  bajar: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  lista: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M9.5 5v14"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  enviar: '<path d="M4 12l16-8-6 16-3-7z"/>',
  oir: '<path d="M7.5 5l11 7-11 7z"/>',
  pausa: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  copiar: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5.5 15A1.5 1.5 0 0 1 4 13.5V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5"/>',
  listo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chat: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
  memoria: '<path d="M12 5.4c-.5-1.3-1.7-2-3-1.9-1.6.1-2.7 1.4-2.6 2.9-1.5.3-2.6 1.6-2.5 3.2 0 .8.3 1.5.9 2-.9.7-1.3 1.8-1.1 2.9.3 1.4 1.5 2.4 2.9 2.4.2 1.6 1.6 2.8 3.2 2.6 1.2-.1 2.2-1 2.2-2.3zM12 5.4c.5-1.3 1.7-2 3-1.9 1.6.1 2.7 1.4 2.6 2.9 1.5.3 2.6 1.6 2.5 3.2 0 .8-.3 1.5-.9 2 .9.7 1.3 1.8 1.1 2.9-.3 1.4-1.5 2.4-2.9 2.4-.2 1.6-1.6 2.8-3.2 2.6-1.2-.1-2.2-1-2.2-2.3"/><path d="M12 9.6c-1.2 0-2.2.6-2.7 1.6M12 14c1.2 0 2.2-.6 2.7-1.6M6.6 16.9c0-1 .5-1.8 1.3-2.2M17.4 6.4c0 1-.5 1.8-1.3 2.2"/>',
  agentes: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-3.5 3.4-5.5 7-5.5s6.4 2 7 5.5"/>',
  matriz: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  diferencias: '<path d="M7 20V4M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4"/>',
  ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  versiones: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 8.2v7.6M18 11.2c0 3-3 4.3-9.8 5"/>',
  clip: '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l7.5-7.5"/>',
  google: '<path d="M20 12.2c0 4.6-3.2 7.8-8 7.8a8 8 0 1 1 5.4-13.9l-2.3 2.2A4.8 4.8 0 1 0 16.6 14H12v-3h7.8c.1.4.2.8.2 1.2z"/>',
};

export function icono(nombre: string): string {
  return `<svg class="icono" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${TRAZOS[nombre] ?? ""}</svg>`;
}

const MIRADAS = {
  versiones: ["/versiones", "En vivo", "versiones", "Qué se cambió y qué está funcionando hoy en cada negocio."],
  comparar: ["/matriz", "Comparar negocios", "matriz", "Qué tiene un negocio que al otro le falta."],
} as const;

/**
 * Versiones y Comparar son una sola entrada del menú (el dueño, 2026-12-28: «solo Versiones, y dentro ver versiones y comparar»).
 * Arriba de las dos pantallas van las mismas dos pestañas, en el mismo lugar; la de esta pantalla va marcada y debajo dice qué responde.
 */
export function dosMiradas(aqui: keyof typeof MIRADAS): string {
  return `<div class="dos-miradas" role="navigation" aria-label="Dentro de Versiones">${(Object.keys(MIRADAS) as Array<keyof typeof MIRADAS>).map((k) => {
    const [ruta, nombre, dibujo] = MIRADAS[k];
    return `<a class="mirada" href="${ruta}"${k === aqui ? ' aria-current="page"' : ""}>${icono(dibujo)}<span>${nombre}</span></a>`;
  }).join("")}</div>
<p class="mirada-responde">${MIRADAS[aqui][3]}</p>`;
}

/** El lugar donde el enrutador pone a la persona que entró (su inicial, con enlace a sus ajustes). */
export const HUECO_DE_PERSONA = "<!--persona-->";

/**
 * La copia de la página que se ve ondulada dentro de la barra del celular donde el navegador no ondula el fondo (Safari).
 * Es solo dibujo: nadie la toca, la lee ni la envía. En el chat no hace falta: allí nada pasa por debajo de la barra.
 */
/**
 * Las tres cajas que llevan el ritmo de la barra (ver «.ritmo» en estilos): cada paso del cálculo necesita heredar del
 * anterior, así que van una dentro de otra. No dibujan nada.
 */
const RITMO = '<div class="ritmo ritmo-a"><div class="ritmo ritmo-b"><div class="ritmo ritmo-c">';
const FIN_RITMO = "</div></div></div>";

/** La copia solo le sirve al iPhone: a los demás no se les manda. */
export const sinReflejo = (pagina: string): string => pagina.replace(/<div class="reflejo-marco"[\s\S]*<!--fin-reflejo-->/, "");

function reflejo(cuerpo: string): string {
  // Ni en el chat ni donde hay un guion (Avisos): ahí la pantalla cambia sola, la copia no calzaría y el guion correría dos veces.
  if (cuerpo.includes('class="charla') || cuerpo.includes("<script")) return "";
  // Donde la página lleva su guion, la copia lleva una pieza vacía: así las dos tienen las mismas y se acomodan igual.
  const dibujo = cuerpo.replace("<!--guion-->", "<template></template>").replace(/<[a-z][^>]*>/g, (e) => e.replace(/ (?:id|for|name|form|action|formaction|autofocus|required)(?:="[^"]*")?(?=[\s>])/g, ""));
  return `<div class="reflejo-marco">${RITMO}<div class="reflejo" aria-hidden="true" inert><div class="reflejo-lente"><div class="reflejo-agua"><div class="reflejo-ventana"><div class="reflejo-hoja"><header class="cabecera"><span class="marca">Chatman</span></header><main>${dibujo}</main></div></div></div></div></div>${FIN_RITMO}</div><!--fin-reflejo-->`;
}

/** En el celular la barra tiene cinco pestañas. Una pantalla que no es ninguna de ellas marca a la que la contiene. */
export const MADRE_EN_CELULAR: Record<string, string> = { "/agentes": "/ajustes", "/sistemas": "/ajustes", "/versiones": "/" };
const PASTILLA = '<i class="pastilla"></i>';
const PASTILLA_ANCHA = '<i class="pastilla ancha"></i>';

/** Donde va cuántas cosas esperan por la persona que mira (lo pone `vestir`, en src/entrada.ts). */
export const HUECO_DE_AVISOS = "<!--por-ti-->";

/** A dónde se vuelve desde cada pantalla que no es una pestaña. Se pone solo: ninguna pantalla se queda sin salida. */
const VUELTA: Record<string, [ruta: string, nombre: string]> = {
  Agentes: ["/ajustes", "Ajustes"], Sistemas: ["/ajustes", "Ajustes"], Avisos: ["/ajustes", "Ajustes"], Control: ["/ajustes", "Ajustes"],
  Versiones: ["/", "Inicio"], Comparar: ["/", "Inicio"], Diferencias: ["/", "Inicio"], Propuestas: ["/", "Inicio"], Mapa: ["/", "Inicio"], "Resumen del día": ["/", "Inicio"], "No encontrada": ["/", "Inicio"],
  Historial: ["/versiones", "Versiones"], Ramas: ["/versiones", "Versiones"], "Estado de ramas": ["/ramas", "Ramas"], Incidentes: ["/memoria", "Memoria"],
};

/** Una fila que se abre: cara, nombre, una línea de apoyo y su estado; lo que se hace con ella queda dentro. */
export function filaQueSeAbre(f: { id?: string; cara?: string; nombre: string; apoyo: string; estado?: string; dentro: string; abierta?: boolean }): string {
  return `<details class="fila"${f.id ? ` id="${f.id}"` : ""}${f.abierta ? " open" : ""}><summary>${f.cara ?? ""}<span class="fila-texto"><strong>${f.nombre}</strong><small>${f.apoyo}</small></span>${f.estado ? `<span class="fila-estado">${f.estado}</span>` : ""}</summary><div class="fila-dentro">${f.dentro}</div></details>`;
}

/** Lo que esta persona no había visto. `fin`: es lo último de lo nuevo; al llegar ahí se da por visto (src/guion_visto.ts). */
export const NUEVO = '<span class="es-nuevo">Nuevo</span>';
export const finDeLoNuevo = (que: string, hasta: string): string => ` data-visto="${que}" data-hasta="${h(hasta)}"`;
export const loQueHayDeNuevo = (n: number, uno: string, varios: string, mas = false): string => (n ? `<p class="hay-nuevo" role="status">${n}${mas ? "+" : ""} ${n === 1 && !mas ? uno : varios}</p>` : "");

/** Filas que llevan a otra pantalla. */
export function menu(filas: ReadonlyArray<[ruta: string, nombre: string, apoyo: string]>): string {
  return `<ul class="filas">${filas.map(([ruta, nombre, apoyo]) => `<li><a class="fila" href="${ruta}"><span class="fila-texto"><strong>${nombre}</strong><small>${apoyo}</small></span></a></li>`).join("")}</ul>`;
}

export function marco(titulo: string, actual: string, contenido: string, conMenu = true): string {
  const vuelta = conMenu ? VUELTA[titulo] : undefined;
  const cuerpo = vuelta ? `<p class="volver"><a href="${vuelta[0]}">← ${vuelta[1]}</a></p>\n${contenido}` : contenido;
  const entradas: Array<[ruta: string, nombre: string, dibujo: string, clase: string]> = [
    ["/", "Inicio", "inicio", ""],
    ["/chat", "Chat", "chat", ""],
    ["/memoria", "Memoria", "memoria", ""],
    ["/agentes", "Agentes", "agentes", "solo-ancho"],
    ["/mejoras", "Mejoras", "mejoras", ""],
    ["/versiones", "Versiones", "versiones", "solo-ancho"],
    // En pantalla ancha a Ajustes se entra por la foto de la persona: dos botones para lo mismo sobran.
    ["/ajustes", "Ajustes", "ajustes", "solo-celular"],
  ];
  const madre = MADRE_EN_CELULAR[actual] ?? "";
  const menu = conMenu
    ? `${RITMO}<nav aria-label="Principal"><a class="logo" href="/" aria-label="Chatman, ir a Inicio"><img src="/logo.svg" alt="" width="40" height="40"></a><i class="destello" aria-hidden="true"></i><ul>${entradas
        .map(([ruta, nombre, dibujo, clase]) => {
          // La cápsula va una sola vez: en la pestaña de la página o, si la página no es pestaña del celular, en su madre.
          const atributos = ruta === actual ? ' aria-current="page"' : ruta === madre ? ' class="rama"' : "";
          // En pantalla ancha esa página sí es pestaña: lleva su propia cápsula, que en el celular no se dibuja.
          const capsula = ruta === madre || (ruta === actual && !madre) ? PASTILLA : ruta === actual ? PASTILLA_ANCHA : "";
          return `<li${clase ? ` class="${clase}"` : ""}><a href="${ruta}"${atributos}>${capsula}${icono(dibujo)}<span>${nombre}</span>${ruta === "/" ? HUECO_DE_AVISOS : ""}</a></li>`;
        })
        .join("")}</ul>${HUECO_DE_PERSONA}</nav>${FIN_RITMO}`
    : "";
  return `<!doctype html>
<html lang="es" data-tema="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#161718" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#ececea" media="(prefers-color-scheme: light)">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Chatman">
<link rel="manifest" href="/manifiesto.webmanifest">
<link rel="icon" href="/icono.svg" type="image/svg+xml">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<title>${h(titulo)} · Chatman</title>
<link rel="stylesheet" href="${RUTA_ESTILOS}">
</head>
<body>
${LENTES}
<header class="cabecera"><a class="marca" href="/">Chatman</a>${menu}</header>
<main>
${cuerpo.replace(/<details(?=[^>]* open)/g, "<details data-abierto")}
</main>${conMenu ? reflejo(cuerpo) : ""}
</body>
</html>`;
}

/**
 * En una pantalla donde se escribe, cada enlace del panel pasa a ser un botón del formulario: se ve igual, va al mismo
 * lugar, y antes deja guardado lo que se llevaba escrito. Los archivos y lo de fuera siguen siendo enlaces.
 */
export function llevandoLoEscrito(pagina: string, formulario: string): string {
  return pagina.replace(/<a ([^>]*?)href="(\/(?!media\/)[^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (_todo, antes: string, a: string, despues: string, dentro: string) => {
    const resto = `${antes}${despues}`;
    const conClase = /class="/.test(resto) ? resto.replace('class="', 'class="ir ') : `class="ir" ${resto}`;
    return `<button ${conClase.trim()} role="link" form="${formulario}" formmethod="post" formaction="/chat/ir" formenctype="application/x-www-form-urlencoded" formnovalidate name="a" value="${a}">${dentro}</button>`;
  });
}

/** El icono de la aplicación (para la pestaña y para «Agregar a la pantalla de inicio»). */

export const MANIFIESTO = JSON.stringify({
  name: "Chatman", short_name: "Chatman", lang: "es", start_url: "/", scope: "/", display: "standalone",
  background_color: "#161718", theme_color: "#161718",
  icons: [{ src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: "/icono.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
});

function chip(estado: Estado, detalle = ""): string {
  const titulo = detalle ? `${EXPLICACION[estado]} ${detalle}` : EXPLICACION[estado];
  return `<span class="chip ${estado}" title="${h(titulo)}"><span aria-hidden="true">${SIGNO_DE_ESTADO[estado]}</span> ${NOMBRE_DE_ESTADO[estado]}</span>`;
}

/** El estado de un sistema en una fila. Si es el único al día, no es «Igual» a nadie: es el que va adelante. */
function chipEn(fila: Fila, sistema: string): string {
  const c = fila.celdas[sistema];
  if (!c) return "";
  const solo = c.estado === "igual" && Object.values(fila.celdas).filter((x) => x.estado === "igual").length === 1;
  return solo ? `<span class="chip igual" title="Tiene la versión más nueva; los demás van detrás."><span aria-hidden="true">✓</span> La más nueva</span>` : chip(c.estado, c.motivo);
}

const PALABRAS: readonly (readonly [string, string])[] = [
  ["Módulo", "una pieza del sistema, como la caja, el inventario o el chat interno."],
  ["Herramienta", "algo que un asistente puede hacer dentro de un sistema, como buscar un producto."],
  ["Componente", "una de las partes grandes que van fuera del sistema, como el asistente de los clientes."],
  ["Reporte (o ficha)", "la lista de piezas que cada sistema le manda a Chatman. No lleva datos del negocio."],
  ["Commit", "un cambio guardado en el código. Su número raro sirve para encontrarlo."],
  ["Rama", "una copia aparte donde se trabaja sin tocar lo principal, que se llama main."],
  ["Versión estable", "una versión que se vio funcionar bien y se apuntó para poder volver a ella."],
  ["Propuesta de cambio (pull request)", "un trabajo terminado que espera que alguien lo revise y lo una."],
  ["Pendiente (issue)", "algo por hacer o una falla, anotado en GitHub."],
  ["Despliegue", "poner los cambios a funcionar de verdad, en vivo."],
];

/** Las palabras de quien programa, dichas para quien no. */
export function palabras(): string {
  return `<details class="leyenda palabras"><summary>Qué significa cada palabra</summary><dl>${PALABRAS.map(([p, q]) => `<dt>${p}</dt><dd>${q}</dd>`).join("")}</dl></details>`;
}

function leyenda(): string {
  return `<details class="leyenda"><summary>Qué significa cada color</summary><ul>${(Object.keys(NOMBRE_DE_ESTADO) as Estado[])
    .map((e) => `<li>${chip(e)} ${h(EXPLICACION[e])}</li>`)
    .join("")}</ul></details>`;
}

// ------------------------------------------------------------------ Entrar

export function paginaEntrar(mensaje = "", conGoogle = false, escrito = ""): string {
  const clave = `<form method="post" action="/entrar">
<label for="clave">Clave del panel</label>
<input id="clave" name="clave" type="password" autocomplete="current-password" required${conGoogle ? "" : " autofocus"}>
<button${conGoogle ? ' class="suave"' : ""}>Entrar con la clave</button>
</form>`;
  return marco(
    "Entrar",
    "",
    `<section class="tarjeta angosta">
<h1>Entrar</h1>
<p class="tenue">Este panel es solo para las personas invitadas.</p>
${mensaje ? `<p class="aviso" role="alert">${h(mensaje)}</p>` : ""}
${escrito ? `<label class="rescatado">Lo que escribiste <textarea readonly rows="6">${h(escrito)}</textarea></label>` : ""}
${conGoogle ? `<a class="boton" href="/entrar/google">${icono("google")}<span>Entrar con Google</span></a>
<details><summary>Entrada de emergencia</summary>${clave}</details>` : clave}
</section>`,
    false,
  );
}

/** Tras volver de Google: una página que lleva sola al panel (así la galleta nueva ya viaja en la siguiente visita). */
export function paginaEntrando(destino: string): string {
  return marco("Entrando", "", `<section class="tarjeta angosta"><h1>Entrando…</h1><p><a href="${h(destino)}">Seguir al panel</a></p></section>`, false).replace(
    "<title>",
    `<meta http-equiv="refresh" content="0;url=${h(destino)}">\n<title>`,
  );
}

export function paginaSinConfigurar(): string {
  return marco(
    "Sin configurar",
    "",
    `<section class="tarjeta angosta"><h1>Falta la clave del panel</h1>
<p>Chatman está desplegado, pero todavía no tiene la clave del panel (el secreto <code>CLAVE_PANEL</code>). Hasta que
se cargue, el panel no abre.</p></section>`,
    false,
  );
}

export function paginaFaltanFichas(actual: string): string {
  return marco(
    "Faltan fichas",
    "/versiones",
    `${actual === "/matriz" ? `${dosMiradas("comparar")}\n` : ""}<section class="tarjeta"><h1>Todavía no hay qué comparar</h1>
<p>Aquí sale una tabla: cada fila es una función y cada columna, un negocio. Así se ve qué le falta a uno que otro ya tiene.</p>
<p>Se llena con el reporte de al menos dos negocios, y aún no han llegado. En <a href="/">Inicio</a> se ve cuál falta.</p></section>`,
  );
}

export function paginaNoEncontrada(): string {
  return marco("No encontrada", "", `<section class="tarjeta angosta"><h1>Esa página no existe</h1><p class="tenue">Puede que se haya movido. Tócale a «Inicio», arriba, para seguir.</p></section>`);
}

// ------------------------------------------------------------------ Inicio

export interface DatosDeInicio {
  /** Lo que esta persona no ha visto: mensajes por tema, y cuánto en cada lista. */
  sinLeer?: ReadonlyMap<number, number>;
  novedades?: Novedades;
  sistemas: readonly Sistema[];
  fichas: readonly UltimaFicha[];
  salud: readonly Salud[];
  resumenes: Record<Tipo, Record<string, Resumen>>;
  /** Los que son los únicos de su clase: no hay con quién compararlos. */
  aparte?: ReadonlySet<string>;
  ahora: Date;
  /** Cómo va el chat de los agentes. */
  chat?: { vivos: number; urgentes: number; por_comprobar: number };
  /** Quién le preguntó algo a la persona que mira y sigue sin respuesta. */
  esperan?: readonly MencionPendiente[];
  agentes?: readonly Agente[];
  escribe?: boolean;
  /** Lo que los agentes le piden decidir a la persona dueña. */
  propuestas?: readonly Propuesta[];
  /** La propuesta que se acaba de contestar: se confirma y se puede cambiar. */
  contestada?: Propuesta;
  /** Los dibujos de Inicio: el mapa y las barras de ramas. */
  mapa?: DatosDelMapa;
  /** Lo que la persona dueña tiene que hacer con sus manos y todavía falta. */
  encargos?: readonly Encargo[];
  ramas?: { sistemas: readonly SistemaGuardado[]; todas: readonly RamasDe[] };
  /** Al agente de lo recién contestado se le despierta en el momento. */
  alMomento?: boolean;
  /** Quién vino hoy y quién falta. */
  asistencia?: readonly Asistencia[];
  semana?: SemanaDelEquipo;
  esDueno?: boolean;
  /** Solo para pantalla ancha. */
  movimiento?: readonly MovimientoDelDia[];
  ultimos?: readonly CambioDeRepo[];
}

const ESPERAN_A_LA_VISTA = 4;

function teEsperan(d: DatosDeInicio): string {
  const lista = d.esperan ?? [];
  if (!lista.length) return d.esperan && !d.propuestas?.length ? `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Nadie espera una respuesta tuya.</p>` : "";
  const cuantos = lista.length > 20 ? "Más de 20" : String(lista.length);
  return `<section class="tarjeta esperan"><h2>${lista.length === 1 ? "1 pregunta espera tu respuesta" : `${cuantos} preguntas esperan tu respuesta`}</h2><ul>${lista
    .slice(0, ESPERAN_A_LA_VISTA)
    .map((m) => {
      const persona = m.autor_oficio === "dueno";
      return `<li>${avatar(m.autor, persona ? undefined : d.agentes?.find((a) => a.nombre === m.autor), persona ? "humano" : "")}<div><p><strong>${h(m.autor)}</strong> <span class="tenue">${haceCuanto(m.cuando, d.ahora)}</span></p><p class="dice">${h(m.texto)}</p>
<p class="botones">${d.escribe ? `<a class="boton" href="/chat?traer=mensaje:${m.mensaje}#escribir">Contestar</a>` : ""}<a class="boton suave" href="/chat/hilo?id=${m.hilo}#m${m.mensaje}">Ver el tema</a></p></div></li>`;
    })
    .join("")}</ul>${lista.length > ESPERAN_A_LA_VISTA ? `<p><a href="/temas">Ver los demás →</a></p>` : ""}</section>`;
}

/** Si un negocio responde. Las dos señales que avisan al teléfono (src/avisos.ts) salen aquí: una falla nunca queda escondida. */
function comoEsta(sistema: Sistema, salud: Salud | undefined): [punto: string, texto: string] {
  if (!sistema.salud_url) return ["gris", "No se sabe si está en línea"];
  if (!salud) return ["gris", "Todavía no se ha revisado si está en línea"];
  const aMedias = salud.base_al_dia === "false" || Boolean(salud.humo && salud.humo !== "ok");
  if (salud.estado !== "ok") return ["rojo", "<strong>No está respondiendo bien</strong>"];
  return aMedias ? ["ambar", "<strong>Está en línea, pero su última actualización quedó a medias</strong>"] : ["verde", "En línea y responde bien"];
}

function lineaDeFicha(ficha: UltimaFicha | undefined, ahora: Date): string {
  if (!ficha) return `<p class="dato"><span class="punto gris" aria-hidden="true"></span> Todavía no ha mandado su reporte</p>`;
  const vieja = diasDesde(ficha.recibida, ahora) > DIAS_FICHA_VIEJA;
  return `<p class="dato"><span class="punto ${vieja ? "ambar" : "verde"}" aria-hidden="true"></span> Mandó su reporte ${h(haceCuanto(ficha.recibida, ahora))}${vieja ? " <strong>(está viejo)</strong>" : ""}</p>`;
}

/** Lo que solo le sirve a quien programa: al final de lo que se abre. */
function detalleTecnico(ficha: UltimaFicha | undefined, salud: Salud | undefined): string {
  const filas: string[] = [];
  if (salud) {
    if (salud.estado !== "ok") filas.push(`Lo que contestó: ${h(salud.estado)}`);
    if (salud.version) filas.push(`Versión en vivo: <code>${h(salud.version.slice(0, 8))}</code>`);
    if (salud.base_al_dia) filas.push(`Base al día: ${h(salud.base_al_dia)}`);
    if (salud.humo) filas.push(`Prueba de arranque: ${h(salud.humo)}`);
  }
  if (ficha) {
    filas.push(`Último reporte: commit <code>${h(ficha.commit_sha.slice(0, 8) || "desconocido")}</code>${ficha.rama ? ` de <code>${h(ficha.rama)}</code>` : ""}`);
    filas.push(`${ficha.n_modulos} módulos · ${ficha.n_herramientas} herramientas · ${ficha.n_pruebas} archivos de prueba`);
    if (ficha.quitados) filas.push(`El limpiador quitó ${ficha.quitados} datos con forma de teléfono, correo, monto o llave.`);
  }
  return filas.length ? `<div class="para-quien-programa"><h3>Para quien programa</h3><ul>${filas.map((f) => `<li>${f}</li>`).join("")}</ul></div>` : "";
}

/** Lo que distingue a un negocio de los demás, dicho con palabras. Lo que está igual no se nombra: no hay nada que mirar. */
const EN_PALABRAS: ReadonlyArray<[estado: Estado, una: string, varias: string]> = [
  ["falta", "Le falta 1", "Le faltan #"], ["atrasada", "1 en versión vieja", "# en versión vieja"], ["distinta", "1 con diferencias", "# con diferencias"], ["unica", "1 solo aquí", "# solo aquí"],
];

function lineaDeResumen(sistema: string, tipo: Tipo, nombre: string, resumen: Resumen | undefined, aparte = false): string {
  if (!resumen || !resumen.total) return "";
  if (aparte) return `<div class="resumen"><h3>${h(nombre)}: ${resumen.total}</h3></div>`;
  const tiene = resumen.total - resumen.porEstado.falta - resumen.porEstado.no_aplica;
  const partes = EN_PALABRAS.filter(([e]) => resumen.porEstado[e]).map(([e, una, varias]) => `<a href="/matriz${consulta({ tipo, sistema, estado: e })}">${resumen.porEstado[e] === 1 ? una : varias.replace("#", String(resumen.porEstado[e]))}</a>`);
  return `<div class="resumen"><h3>${h(nombre)}: tiene ${tiene} de ${resumen.total}</h3><p class="cuentas">${partes.length ? partes.join("") : `<span class="tenue">Todo igual que los demás</span>`}</p></div>`;
}

/** Un negocio en una fila: cómo está y cuánto le falta. Al tocarla, el resto. */
function filaDeNegocio(s: Sistema, d: DatosDeInicio): string {
  const ficha = d.fichas.find((f) => f.sistema === s.id);
  const salud = d.salud.find((x) => x.sistema === s.id);
  const [punto, texto] = comoEsta(s, salud);
  const suyos = TIPOS.map(([tipo]) => d.resumenes[tipo]?.[s.id]).filter((r): r is Resumen => !!r?.total);
  const total = (e: Estado): number => suyos.reduce((n, r) => n + r.porEstado[e], 0);
  const aplica = suyos.reduce((n, r) => n + r.total - r.porEstado.no_aplica, 0);
  const alDia = aplica ? Math.round(((total("igual") + total("unica")) * 100) / aplica) : 100;
  const vieja = ficha && diasDesde(ficha.recibida, d.ahora) > DIAS_FICHA_VIEJA;
  const frenos = frenosDe(s, d).length;
  // Todo lo de ese negocio, a un toque: lo que antes había que ir a buscar pantalla por pantalla.
  const puertas = `<p class="botones puertas"><a class="boton suave chico" href="/recorrido?negocio=${encodeURIComponent(s.id)}">Su recorrido</a><a class="boton suave chico" href="/chat?sala=${encodeURIComponent(s.id)}">Su chat</a><a class="boton suave chico" href="/ramas?sistema=${encodeURIComponent(s.id)}">Sus ramas</a>${s.repo ? `<a class="boton suave chico" href="https://github.com/${h(s.repo)}" target="_blank" rel="noopener noreferrer">En GitHub</a>` : ""}</p>`;
  const parecido = !suyos.length ? "" : d.aparte?.has(s.id) ? `<p class="dato">Hecho de otra manera: no se compara con las tiendas.</p>` : `<p class="dato"><b>${alDia}%</b> igual a los demás negocios. <a href="/matriz">Comparar</a></p>`;
  return filaQueSeAbre({
    id: `negocio-${h(s.id)}`,
    nombre: h(s.nombre),
    apoyo: `<span class="punto ${punto}" aria-hidden="true"></span> ${texto}${s.id === ID_DE_CHATMAN ? "Lo mejoran todos los agentes" : !ficha ? " · sin reporte todavía" : vieja ? " · <strong>su reporte está viejo</strong>" : ""}`,
    estado: frenos ? `<b class="alerta">${frenos}</b><br>con freno` : s.id === ID_DE_CHATMAN || ficha ? "Sin<br>frenos" : "",
    dentro: s.id === ID_DE_CHATMAN ? `${puertas}<p class="dato">Es esta misma aplicación. <a href="/rondas#plan-chatman">Ver quién lo trabaja y a qué hora</a></p>` : `${puertas}${parecido}<p class="dato">${salud && s.salud_url ? `Se revisó si está en línea ${h(haceCuanto(salud.cuando, d.ahora))}.` : s.salud_url ? "Se revisa cada hora." : `Para saber si está en línea, pon su dirección en <a href="/sistemas">Negocios</a>.`}</p>
${lineaDeFicha(ficha, d.ahora)}
${TIPOS.map(([tipo, nombre]) => lineaDeResumen(s.id, tipo, nombre, d.resumenes[tipo]?.[s.id], d.aparte?.has(s.id))).join("")}
${detalleTecnico(ficha, salud)}`,
  });
}

/**
 * Lo primero que se lee al entrar: qué pide algo de ti (en botones, solo si hay) y, en una línea tranquila, lo demás.
 * Antes eran seis cajas del mismo tamaño y ninguna mandaba.
 */
function deUnVistazo(d: DatosDeInicio): string {
  const conSalud = d.sistemas.filter((s) => s.salud_url);
  const bien = conSalud.filter((s) => comoEsta(s, d.salud.find((x) => x.sistema === s.id))[0] === "verde").length;
  const deben = (d.asistencia ?? []).length;
  const hoy = (d.asistencia ?? []).filter((a) => a.hoy || estaCerca(a.agente, d.ahora)).length;
  const aprobar = d.esDueno ? d.propuestas?.length ?? 0 : 0;
  const preguntas = d.esperan?.length ?? 0;
  const urgentes = d.chat?.urgentes ?? 0;
  const tareas = d.esDueno ? d.encargos?.length ?? 0 : 0;
  const piden: Array<[string, string, string]> = [
    ...(aprobar ? [["/propuestas", String(aprobar), "por aprobar"] as [string, string, string]] : []),
    ...(tareas ? [["/tareas", String(tareas), tareas === 1 ? "tarea tuya" : "tareas tuyas"] as [string, string, string]] : []),
    ...(preguntas ? [["/temas", preguntas > 20 ? "20+" : String(preguntas), preguntas === 1 ? "pregunta para ti" : "preguntas para ti"] as [string, string, string]] : []),
    ...(urgentes ? [["/temas", String(urgentes), urgentes === 1 ? "urgente" : "urgentes"] as [string, string, string]] : []),
  ];
  const calma: string[] = [
    ...(d.chat ? [`<a href="/temas"><b>${d.chat.vivos}</b> ${d.chat.vivos === 1 ? "tema abierto" : "temas abiertos"}</a>`] : []),
    ...(deben ? [`<a href="/agentes"><b>${hoy} de ${deben}</b> agentes vinieron hoy</a>`] : []),
    ...(conSalud.length ? [`<a href="/versiones"><b>${bien} de ${conSalud.length}</b> ${conSalud.length === 1 ? "negocio vigilado, en línea" : "negocios vigilados, en línea"}</a>`] : []),
  ];
  return `<div class="pulso llano" role="navigation" aria-label="De un vistazo">${piden.length ? `<p class="piden">${piden.map(([a, valor, nombre]) => `<a class="llama" href="${a}"><strong>${valor}</strong> ${nombre}</a>`).join("")}</p>` : `<p class="piden en-orden"><span class="punto verde" aria-hidden="true"></span> Nada espera por ti ahora.</p>`}
${calma.length ? `<p class="calma">${calma.join('<span aria-hidden="true"> · </span>')}</p>` : ""}</div>`;
}

/** Lo que solo puede hacer ella: la primera entera, y cuántas más hay. */
function tusTareas(d: DatosDeInicio): string {
  const lista = d.encargos ?? [];
  if (!lista.length || !d.esDueno) return "";
  return `<section class="tarjeta tus-tareas"><h2>${lista.length === 1 ? "1 tarea tuya" : `${lista.length} tareas tuyas`} <span class="tenue">· lo que solo puedes hacer tú</span></h2>
${tarjetaDeEncargo(lista[0], { agentes: d.agentes ?? [], sistemas: d.sistemas, esDueno: true, ahora: d.ahora }, "inicio")}
${lista.length > 1 ? `<p><a href="/tareas">Ver las otras ${lista.length - 1} →</a></p>` : ""}</section>`;
}

/** Lo que es de ella contestar ya sale en «Para decidir»: aquí va lo que frena a un agente. */
const frenosDe = (s: Sistema, d: DatosDeInicio): Cosa[] =>
  cosasDe({ negocio: s, propuestas: d.mapa?.propuestas ?? [], ramas: d.ramas?.todas.find((r) => r.sistema === s.id)?.ramas ?? [], temas: [], ahora: d.ahora }).filter((c) => c.freno && c.freno !== "Espera tu sí" && c.freno !== "Lo dejaste para después");

const MAX_FRENOS_EN_INICIO = 6;
/**
 * Lo frenado de TODOS los negocios, sin entrar a cada uno. Lo que de verdad frena (pruebas que fallan, un choque, algo
 * que no salió, un arreglo sin comprobar) va una por una; las ramas que solo están quietas se cuentan en un renglón por
 * negocio: una por una eran doce renglones iguales que tapaban lo grave.
 */
function loFrenado(d: DatosDeInicio): string {
  const todo = d.sistemas.flatMap((s) => frenosDe(s, d).map((c) => ({ s, c })));
  if (!todo.length) return "";
  const esQuieta = (c: Cosa): boolean => c.freno.startsWith("Quieta");
  const graves = todo.filter((x) => !esQuieta(x.c)).sort((a, b) => b.c.cuando.localeCompare(a.c.cuando));
  const quietas = d.sistemas.map((s) => ({ s, n: todo.filter((x) => x.s.id === s.id && esQuieta(x.c)).length })).filter((x) => x.n);
  return `<section class="tarjeta frenos" aria-label="Lo que está frenado"><h2><span class="punto ambar" aria-hidden="true"></span> ${todo.length === 1 ? "1 cosa frenada" : `${todo.length} cosas frenadas`}</h2><ul class="cosas">${graves
    .slice(0, MAX_FRENOS_EN_INICIO)
    .map(({ s, c }) => `<li><a class="cosa" href="/recorrido?negocio=${encodeURIComponent(s.id)}"><span class="cosa-nombre"><small>${h(s.nombre)} · ${h(c.de || "sin responsable")}</small><strong>${h(c.titulo)}</strong></span><span class="cosa-freno">${h(c.freno)}</span></a></li>`)
    .join("")}${quietas
    .map(({ s, n }) => `<li><a class="cosa" href="/recorrido?negocio=${encodeURIComponent(s.id)}"><span class="cosa-nombre"><small>${h(s.nombre)}</small><strong>${n === 1 ? "1 rama quieta" : `${n} ramas quietas`}</strong></span><span class="cosa-freno">Sin unir y nadie ${n === 1 ? "la" : "las"} toca hace una semana o más</span></a></li>`)
    .join("")}</ul>${graves.length > MAX_FRENOS_EN_INICIO ? `<p class="tenue">Y ${graves.length - MAX_FRENOS_EN_INICIO} más: entra al recorrido de cada negocio.</p>` : ""}</section>`;
}

const zona = (numero: number, nombre: string, apoyo: string): string => `<h2 class="zona"><b>${numero}</b><span>${nombre}</span><small>${apoyo}</small></h2>`;

/**
 * Inicio va en filas que llenan todo el ancho (el dueño, 2026-12-28: «elementos a la izquierda o a la derecha… no hay uniformidad»).
 * Cada fila reparte su ancho entre sus paneles y todos empiezan a la misma altura; un panel vacío no se dibuja y los demás toman
 * su lugar. No son cajas: la hoja sigue lisa (src/estilos/inicio.ts). En el celular van uno debajo del otro.
 */
const panel = (cual: string, dentro: string): string => (dentro.trim() ? `<div class="panel p-${cual}">${dentro}</div>` : "");
const fila = (...paneles: string[]): string => (paneles.some(Boolean) ? `<div class="fila-de-paneles">${paneles.join("")}</div>` : "");

/** Todo lo que llegó desde la última vez que miró, junto y con un toque para ir a verlo. */
function loNuevoParaTi(d: DatosDeInicio): string {
  if (!d.sinLeer || !d.novedades) return "";
  const mensajes = [...d.sinLeer.values()].reduce((a, b) => a + b, 0);
  const n = d.novedades;
  const fila = (cuantos: number, ruta: string, uno: string, varios: string, donde: string): Array<[string, string, string]> => (cuantos ? [[ruta, `${cuantos} ${cuantos === 1 ? uno : varios}`, donde]] : []);
  const filas = [
    ...fila(mensajes, "/chat", "mensaje sin leer", "mensajes sin leer", d.sinLeer.size === 1 ? "En el chat. Se abre donde quedaste" : `En ${d.sinLeer.size} conversaciones. El chat se abre donde quedaste`),
    ...fila(n.mejoras, "/mejoras", "mejora nueva", "mejoras nuevas", "Lo que proponen los agentes"),
    ...fila(n.memoria, "/memoria?vista=lista", "lección nueva", "lecciones nuevas", "Lo que aprendieron"),
    ...fila(n.incidentes, "/incidentes", "incidente nuevo", "incidentes nuevos", "Lo que falló y cómo se arregló"),
    ...fila(n.versiones, "/versiones#bitacora", "cambio nuevo", "cambios nuevos", "Lo que se hizo en tus negocios"),
  ];
  return filas.length ? `<section class="tarjeta lo-nuevo"><h2>Nuevo para ti</h2>${menu(filas)}</section>` : `<p class="nadie-espera"><span class="punto verde" aria-hidden="true"></span>Estás al día: ya viste todo lo nuevo.</p>`;
}

export function paginaInicio(d: DatosDeInicio): string {
  if (!d.sistemas.length) {
    return marco("Inicio", "/", `<section class="tarjeta"><h1>Todavía no hay sistemas</h1><p>Suma el primero y Chatman le da su llave para mandar su ficha.</p><a class="boton" href="/sistemas">Sumar un sistema</a></section>`);
  }
  return marco(
    "Inicio",
    "/",
    `<div class="tablero-de-inicio" role="region" aria-label="Inicio">
<h1 class="oculto">Inicio</h1>
${deUnVistazo(d)}
${zona(1, "Para decidir", "Lo que espera por ti")}
${fila(
      panel("decidir", `${recienContestada(d.contestada, d.alMomento)}
${d.mapa && d.esDueno ? caminoDeAprobaciones(cuentasDePropuestas(d.mapa.propuestas), "ninguno", true) : ""}
${d.propuestas?.length ? tarjetaDePropuesta({ propuestas: d.propuestas, sistemas: d.sistemas, agentes: d.agentes ?? [], esDueno: !!d.esDueno, ahora: d.ahora }) : ""}
${tusTareas(d)}
${teEsperan(d)}`),
      panel("nuevo", loNuevoParaTi(d)),
    )}
${zona(2, "Tu equipo, ahora", "Quién trabaja en qué")}
${fila(panel("frenos", loFrenado(d)), panel("mapa", d.mapa ? `<section class="tarjeta" aria-label="Tus negocios y sus agentes"><h2>El mapa</h2>${cuerpoDelMapa({ ...d.mapa, sinCamino: true })}</section>` : ""))}
${zona(3, "Tus negocios", "Cómo va cada uno")}
${fila(
      panel("negocios", `<section class="tarjeta negocios" aria-label="Tus negocios">
${d.sistemas.map((s) => filaDeNegocio(s, d)).join("\n")}
</section>`),
      panel("ramas", d.ramas ? ramasDeUnVistazo({ sistemas: d.ramas.sistemas, todas: d.ramas.todas, ahora: d.ahora, titulo: `<h2><a href="/ramas">Trabajo terminado y por unir</a></h2>` }) : ""),
    )}
${fila(panel("movimiento", movimiento(d.sistemas, d.movimiento ?? [], d.ahora)))}
${zona(4, "Tu gente", "Quién vino y qué se hizo")}
${fila(panel("equipo", d.asistencia ? equipoALaVista(d.asistencia, (a) => estaCerca(a, d.ahora), d.ahora, d.semana) : ""), panel("ultimo", loUltimo(d.ultimos ?? [], d.sistemas, d.ahora)))}
<section class="tarjeta ver-mas"><h2>Ver más</h2>${menu([
      ["/rondas", "Plan de trabajo", "Quién trabaja en cada negocio y a qué hora"],
      ["/historial", "Historial", "Todo lo que se ha hecho, desde el primer día"],
      ["/versiones", "Versiones", "Qué está funcionando y qué espera"],
      ["/matriz", "Comparar negocios", "Escoge dos o más y míralos lado a lado"],
    ])}</section>
</div>`,
  );
}

// ------------------------------------------------------------------ Matriz

export interface FiltrosDeMatriz {
  tipo: Tipo;
  ver: "todo" | "diferencias";
  sistema: string;
  estado: Estado | "";
  q: string;
  categoria: string;
}

function opciones(valores: ReadonlyArray<[string, string]>, actual: string): string {
  return valores.map(([valor, nombre]) => `<option value="${h(valor)}"${valor === actual ? " selected" : ""}>${h(nombre)}</option>`).join("");
}

export function filtrarFilas(filas: readonly Fila[], f: FiltrosDeMatriz): Fila[] {
  const q = f.q.trim().toLowerCase();
  return filas.filter((fila) => {
    if (f.ver === "diferencias" && !fila.diferencia) return false;
    if (f.categoria && fila.categoria !== f.categoria) return false;
    if (f.sistema && f.estado && fila.celdas[f.sistema]?.estado !== f.estado) return false;
    if (q && !fila.clave.toLowerCase().includes(q) && !fila.texto.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Por nombre de pieza: en cuántos archivos no son iguales los que la tienen, y de cuántos. */
export type Cambian = ReadonlyMap<string, { distintos: number; total: number }>;

const cuantosCambian = (n: number, total: number): string => (n ? `cambian ${n} de ${total} archivo${total === 1 ? "" : "s"}` : "los archivos son iguales");

/** Lo que no está igual primero, y de eso, lo que cambia en más archivos: ahí es donde hay más que mirar. */
const loMasDistintoPrimero = (filas: readonly Fila[], cambian: Cambian): Fila[] =>
  [...filas].sort((a, b) => Number(b.diferencia) - Number(a.diferencia) || (cambian.get(b.clave)?.distintos ?? 0) - (cambian.get(a.clave)?.distintos ?? 0));

/** Solo en el celular y solo si la tabla no cabe: que se note que hay más columnas a la derecha. */
const PISTA = `<p class="tenue pista">Desliza la tabla hacia los lados para ver todas las columnas →</p>`;

function tablaDe(sistemas: readonly Sistema[], tipo: Tipo, filas: readonly Fila[], cambian: Cambian): string {
  if (!filas.length) return `<p class="tarjeta">Nada coincide con esos filtros.</p>`;
  // Lo que está igual en todos no pide nada: se cuenta y se pliega, para llegar antes a lo que sí.
  const iguales = sistemas.length > 1 ? filas.filter((f) => !f.diferencia) : [];
  if (iguales.length > 5 && iguales.length < filas.length)
    return `${tablaDe(sistemas, tipo, filas.filter((f) => f.diferencia), cambian)}<details class="mas"><summary>${iguales.length} que no piden nada: están iguales en todos</summary>${tablaDe(sistemas, tipo, iguales, cambian)}</details>`;
  const cabecera = `<tr><th scope="col">${tipo === "herramienta" ? "Herramienta" : tipo === "modulo" ? "Módulo" : "Componente"}</th>${sistemas.map((s) => `<th scope="col">${h(s.nombre)}</th>`).join("")}</tr>`;
  const cuerpo = filas
    .map((fila) => {
      const celdas = sistemas
        .map((s) => {
          const c = fila.celdas[s.id];
          const otroNombre = c.nombre && c.nombre !== fila.clave ? `<br><span class="tenue">como <code>${h(c.nombre)}</code></span>` : "";
          const version = c.version ? ` <span class="tenue">${h(c.version)}</span>` : "";
          // Con un solo negocio no hay con qué comparar: «única» diría algo que no se sabe.
          return `<td>${sistemas.length > 1 ? chipEn(fila, s.id) : ""}${version}${otroNombre}</td>`;
        })
        .join("");
      const texto = fila.texto.length > 110 ? `${fila.texto.slice(0, 110)}…` : fila.texto;
      const cambia = fila.diferencia ? cambian.get(fila.clave) : undefined;
      return `<tr><th scope="row"><a href="/elemento${consulta({ tipo, nombre: fila.clave })}">${texto ? h(texto) : `<code>${h(fila.clave)}</code>`}</a>${texto ? `<code class="codigo">${h(fila.clave)}</code>` : ""}${cambia ? `<span class="cambian">${h(cuantosCambian(cambia.distintos, cambia.total))}</span>` : ""}</th>${celdas}</tr>`;
    })
    .join("\n");
  return `${sistemas.length < 4 ? "" : PISTA}<div class="desliza"><table class="matriz${sistemas.length < 4 ? " cabe" : ""}"><thead>${cabecera}</thead><tbody>${cuerpo}</tbody></table></div>`;
}

/** Qué es cada cosa, dicho donde se usa y no solo en la lista de palabras del final. */
const QUE_ES: Record<Tipo, string> = {
  modulo: "Las piezas de que está hecho cada sistema, como la caja o el inventario.",
  herramienta: "Es lo que cada asistente puede hacer dentro del sistema: las mismas que salen en su conector (MCP).",
  componente: "Las partes grandes que van fuera del sistema, como el asistente que atiende a los clientes.",
};

const enPalabras = (clave: string): string => { const t = clave.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

/** Las herramientas son cientos: van por área y con su nombre en palabras; solo se marca lo que no está igual en todos. */
function porAreas(sistemas: readonly Sistema[], filas: readonly Fila[]): string {
  const areas = new Map<string, Fila[]>();
  for (const f of filas) areas.set(f.categoria, [...(areas.get(f.categoria) ?? []), f]);
  const que = (f: Fila): string => {
    if (sistemas.length < 2) return "";
    const con = (e: Estado): string => sistemas.filter((s) => f.celdas[s.id].estado === e).map((s) => s.nombre).join(", ");
    const partes = [con("falta") && `Le falta a ${con("falta")}`, con("distinta") && "No es igual en todos"].filter(Boolean);
    return partes.length ? `<small class="alerta">${h(partes.join(" · "))}</small>` : "";
  };
  const enOrden = [...areas].sort((a, b) => a[0].localeCompare(b[0]));
  const ancla = (area: string): string => `area-${sistemas[0]?.id}-${encodeURIComponent(area || "otras")}`;
  const saltos = enOrden.length > 3 ? `<div class="salas" role="navigation" aria-label="Ir a un área">${enOrden.map(([area]) => `<a class="boton suave" href="#${h(ancla(area))}">${h(area ? enPalabras(area) : "Otras")}</a>`).join("")}</div>` : "";
  return `${saltos}<div class="areas">${enOrden
    .map(([area, suyas]) => `<section id="${h(ancla(area))}"><h3>${h(area ? enPalabras(area) : "Otras")} <span>${suyas.length}</span></h3><ul>${suyas.map((f) => `<li><a href="/elemento${consulta({ tipo: "herramienta", nombre: f.clave })}">${h(enPalabras(f.clave))}${que(f)}</a></li>`).join("")}</ul></section>`)
    .join("")}</div>`;
}

/** Unos negocios del mismo molde y sus piezas de un tipo, ya comparadas entre ellos. */
export interface GrupoComparado {
  sistemas: readonly Sistema[];
  filas: readonly Fila[];
  cambian: Cambian;
}

const enLista = (ss: readonly Sistema[]): string => ss.map((s) => s.nombre).join(", ").replace(/, ([^,]*)$/, " y $1");
/** Con varios moldes, cada uno lleva su título: así se entiende por qué no se comparan entre sí. */
const tituloDeGrupo = (g: readonly Sistema[], varios: boolean): string =>
  varios ? `<h2 class="seccion">${h(enLista(g))}</h2><p class="tenue">${g.some((s) => (s.molde || "odoo") === "odoo") ? "Hechos con Odoo: se comparan pieza por pieza." : `${g.length === 1 ? "Está hecho" : "Están hechos"} de otra manera, no con Odoo: sus piezas salen aparte.`}</p>` : "";

function atajosDeMatriz(actual: Tipo | "", cuantos: Partial<Record<Tipo, number>>, con: string): string {
  const uno = (a: string, texto: string, puesto: boolean): string => `<a class="boton${puesto ? "" : " suave"}" href="${a}"${puesto ? ' aria-current="true"' : ""}>${texto}</a>`;
  return `<div class="salas" role="navigation" aria-label="Qué piezas ver">${uno(`/matriz${con ? `?${con.replace("&amp;", "")}` : ""}`, "Todo", !actual)}${TIPOS.map(([t, nombre]) => uno(`/matriz?tipo=${t}${con}`, `${nombre}${cuantos[t] === undefined ? "" : ` ${cuantos[t]}`}`, actual === t)).join("")}<a class="boton suave" href="/diferencias">De dos en dos</a></div>`;
}

/** Comparar, de entrada: todo a la vista, sin escoger un filtro ni tocar «Aplicar». */
export function paginaMatrizEntera(d: { escoger: string; con: string; arriba: string; sinReporte: readonly Sistema[]; grupos: ReadonlyArray<{ sistemas: readonly Sistema[]; porTipo: Record<Tipo, GrupoComparado> }> }): string {
  const cuantas = Object.fromEntries(TIPOS.map(([t]) => [t, d.grupos.reduce((n, g) => n + g.porTipo[t].filas.length, 0)]));
  const deGrupo = ({ sistemas, porTipo }: (typeof d.grupos)[number]): string => {
    const tiene = (s: Sistema, t: Tipo): number => porTipo[t].filas.filter((f) => !["falta", "no_aplica"].includes(f.celdas[s.id].estado)).length;
    const deNegocio = (s: Sistema): string => {
      const cuenta = (e: Estado): number => TIPOS.reduce((n, [t]) => n + porTipo[t].filas.filter((f) => f.celdas[s.id].estado === e).length, 0);
      const [falta, atrasadas, distintas] = [cuenta("falta"), cuenta("atrasada"), cuenta("distinta")];
      const contra = [falta && `le ${falta === 1 ? "falta" : "faltan"} <b>${falta}</b>`, atrasadas && `<b>${atrasadas}</b> con versión vieja`, distintas && `<b>${distintas}</b> no ${distintas === 1 ? "es igual" : "son iguales"}`].filter(Boolean).join(", ");
      return `<div><strong>${h(s.nombre)}</strong><p><b>${tiene(s, "modulo")}</b> módulos y <b>${tiene(s, "herramienta")}</b> herramientas${sistemas.length < 2 ? "" : contra ? `<br>Frente a los demás: ${contra}` : "<br>Igual que los demás"}</p></div>`;
    };
    return `${tituloDeGrupo(sistemas, d.grupos.length > 1)}
<div class="quien-tiene">${sistemas.map(deNegocio).join("")}</div>
${TIPOS.filter(([t]) => porTipo[t].filas.length || d.grupos.length === 1).map(([t, nombre]) => {
      const { filas, cambian } = porTipo[t];
      return `<section class="tarjeta"><h2>${h(nombre)} (${filas.length})</h2><p class="tenue">${QUE_ES[t]}</p>${t === "herramienta" ? `${porAreas(sistemas, filas)}` : tablaDe(sistemas, t, loMasDistintoPrimero(filas, cambian), cambian)}</section>`;
    }).join("\n")}`;
  };
  return marco(
    "Comparar",
    "/versiones",
    `${dosMiradas("comparar")}
<h1>Comparar negocios</h1>
${d.escoger}
${d.arriba}
${d.sinReporte.length ? `<p class="aviso" role="status">${h(enLista(d.sinReporte))} todavía no ${d.sinReporte.length === 1 ? "manda su reporte" : "mandan su reporte"}: sus piezas saldrán aquí solas cuando llegue.</p>` : ""}
${d.grupos.length ? `<h2 class="seccion">Quién tiene qué</h2>${atajosDeMatriz("", cuantas, d.con)}` : ""}
${d.grupos.map(deGrupo).join("\n")}
${d.grupos.some((g) => g.sistemas.length > 1) ? leyenda() : ""}
${palabras()}`,
  );
}

export function paginaMatriz(grupos: readonly GrupoComparado[], f: FiltrosDeMatriz, elegidos: readonly Sistema[], escoger: string): string {
  const sistemas = grupos.flatMap((g) => g.sistemas);
  const todas = grupos.flatMap((g) => g.filas);
  const listos = grupos.map((g) => ({ ...g, filas: loMasDistintoPrimero(filtrarFilas(g.filas, f), g.cambian) }));
  const cuantas = listos.reduce((n, g) => n + g.filas.length, 0);
  const categorias = [...new Set(todas.map((x) => x.categoria).filter(Boolean))].sort();
  const filtrado = f.ver !== "todo" || !!f.sistema || !!f.estado || !!f.q || !!f.categoria;
  const con = elegidos.map((s) => `&amp;con=${encodeURIComponent(s.id)}`).join("");
  const formulario = `<details class="leyenda"${filtrado ? " open" : ""}><summary>Buscar o filtrar</summary><form class="filtros" method="get" action="/matriz">
<input type="hidden" name="tipo" value="${f.tipo}">${elegidos.map((s) => `<input type="hidden" name="con" value="${h(s.id)}">`).join("")}
<label>Buscar <input type="search" name="q" value="${h(f.q)}" placeholder="nombre o descripción"></label>
<label>Mostrar <select name="ver">${opciones([["todo", "Todo"], ["diferencias", "Solo diferencias"]], f.ver)}</select></label>
${categorias.length ? `<label>Área <select name="categoria">${opciones([["", "Todas"], ...categorias.map((c): [string, string] => [c, c])], f.categoria)}</select></label>` : ""}
<label>Negocio <select name="sistema">${opciones([["", "Cualquiera"], ...sistemas.map((s): [string, string] => [s.id, s.nombre])], f.sistema)}</select></label>
<label>con estado <select name="estado">${opciones([["", "Cualquiera"], ...(Object.entries(NOMBRE_DE_ESTADO) as Array<[string, string]>)], f.estado)}</select></label>
<button>Aplicar</button>
<a href="/matriz?tipo=${f.tipo}${con}">Quitar filtros</a>
</form></details>`;
  return marco(
    "Comparar",
    "/versiones",
    `${dosMiradas("comparar")}
<h1>Quién tiene qué</h1>
${escoger}
${atajosDeMatriz(f.tipo, {}, con)}
<p class="tenue">${QUE_ES[f.tipo]}</p>
${formulario}
<p class="entrada" role="status">Se muestran <strong>${cuantas}</strong> de ${todas.length}.</p>
${listos.length ? listos.map((g) => tituloDeGrupo(g.sistemas, listos.length > 1) + tablaDe(g.sistemas, f.tipo, g.filas, g.cambian)).join("\n") : `<p class="tarjeta">Los que escogiste todavía no mandan su reporte.</p>`}
${leyenda()}
${palabras()}`,
  );
}

// ------------------------------------------------------------------ Diferencias

export interface DatosDeDiferencias {
  sistemas: readonly Sistema[];
  tipo: Tipo;
  a: Sistema;
  b: Sistema;
  /** Matriz armada SOLO con los dos sistemas. */
  filas: readonly Fila[];
  /** En cuántos archivos cambia cada pieza, y de cuántos (solo módulos y componentes). */
  parecido: ReadonlyMap<string, { cambian: number; total: number }>;
  alias: ReadonlyArray<[string, string]>;
  escribe: boolean;
}

/** Primero lo que hace, en palabras; su nombre técnico va debajo, chico, para quien lo busque. */
function nombreDePieza(tipo: Tipo, f: Fila): string {
  const texto = f.texto.length > 90 ? `${f.texto.slice(0, 90)}…` : f.texto;
  return `<a href="/elemento${consulta({ tipo, nombre: f.clave })}">${texto ? h(texto) : `<code>${h(f.clave)}</code>`}</a>${texto ? ` <code class="codigo">${h(f.clave)}</code>` : ""}`;
}

function listaDeNombres(tipo: Tipo, filas: readonly Fila[]): string {
  if (!filas.length) return `<p class="tenue">Nada.</p>`;
  return `<ul class="nombres">${filas
    .map((f) => `<li>${nombreDePieza(tipo, f)}</li>`)
    .join("")}</ul>`;
}

export function paginaDiferencias(d: DatosDeDiferencias): string {
  const soloA = d.filas.filter((f) => f.celdas[d.b.id].estado === "falta" || f.celdas[d.b.id].estado === "no_aplica");
  const soloB = d.filas.filter((f) => f.celdas[d.a.id].estado === "falta" || f.celdas[d.a.id].estado === "no_aplica");
  const distintas = d.filas.filter((f) => !soloA.includes(f) && !soloB.includes(f) && f.diferencia).sort((x, y) => (d.parecido.get(y.clave)?.cambian ?? 0) - (d.parecido.get(x.clave)?.cambian ?? 0));
  const iguales = d.filas.length - soloA.length - soloB.length - distintas.length;
  const elegir = (nombre: string, actual: string): string =>
    `<select name="${nombre}">${opciones(d.sistemas.map((s): [string, string] => [s.id, s.nombre]), actual)}</select>`;
  const filaDistinta = (f: Fila): string => {
    const ca = f.celdas[d.a.id];
    const cb = f.celdas[d.b.id];
    const parecido = d.parecido.get(f.clave);
    return `<tr><th scope="row">${nombreDePieza(d.tipo, f)}${parecido ? `<span class="cambian">${h(cuantosCambian(parecido.cambian, parecido.total))}</span>` : ""}</th>
<td>${chipEn(f, d.a.id)} <span class="tenue">${h(ca.version)}</span></td><td>${chipEn(f, d.b.id)} <span class="tenue">${h(cb.version)}</span></td></tr>`;
  };
  // Primero si importa, en una frase; los nombres técnicos vienen después.
  const total = d.filas.length;
  const falta = (s: Sistema, n: number): string => (n ? `A ${h(s.nombre)} le ${n === 1 ? "falta" : "faltan"} <strong>${n}</strong>.` : "");
  const veredicto = !total
    ? "Ninguno de los dos tiene de esto todavía."
    : iguales === total
      ? `<span class="bien">Son iguales en todo:</span> <strong>${total}</strong> de ${total}.`
      : [`Son iguales en <strong>${iguales}</strong> de ${total}.`, falta(d.b, soloA.length), falta(d.a, soloB.length), distintas.length ? `<strong>${distintas.length}</strong> ${distintas.length === 1 ? "está en los dos, pero no es igual" : "están en los dos, pero no son iguales"}.` : ""].filter(Boolean).join(" ");
  const alias = d.alias.length
    ? `<section class="tarjeta"><h2>¿La misma cosa con otro nombre?</h2>
<p class="tenue">Nombres que se parecen en todo salvo una palabra. Es una sugerencia: hay que confirmarla.</p>
<ul class="nombres">${d.alias.map(([x, y]) => `<li><code>${h(x)}</code> en ${h(d.a.nombre)} ↔ <code>${h(y)}</code> en ${h(d.b.nombre)}${d.escribe ? `<form method="post" action="/decidir/unir"><input type="hidden" name="tipo" value="${d.tipo}"><input type="hidden" name="nombre" value="${h(x)}"><input type="hidden" name="otro" value="${h(y)}"><button class="suave">Son la misma</button></form>` : ""}</li>`).join("")}</ul></section>`
    : "";
  return marco(
    "Diferencias",
    "/versiones",
    `<h1>Comparar dos negocios</h1>
<p class="entrada"><a href="/matriz">Comparar más de dos a la vez →</a></p>
<form class="filtros" method="get" action="/diferencias">
<label>Comparar ${elegir("a", d.a.id)}</label><label>con ${elegir("b", d.b.id)}</label>
<label>en <select name="tipo">${opciones(TIPOS, d.tipo)}</select></label><button>Comparar</button>
</form>
<p class="veredicto" role="status">${veredicto}</p>
<p class="tenue">${QUE_ES[d.tipo]}</p>
<div class="rejilla dos">
<section class="tarjeta"><h2>Solo en ${h(d.a.nombre)} (${soloA.length})</h2>${listaDeNombres(d.tipo, soloA)}</section>
<section class="tarjeta"><h2>Solo en ${h(d.b.nombre)} (${soloB.length})</h2>${listaDeNombres(d.tipo, soloB)}</section>
</div>
<section class="tarjeta"><h2>En las dos, pero distintas (${distintas.length})</h2>
${distintas.length ? `<div class="desliza"><table class="matriz cabe"><thead><tr><th scope="col">Nombre</th><th scope="col">${h(d.a.nombre)}</th><th scope="col">${h(d.b.nombre)}</th></tr></thead><tbody>${distintas.map(filaDistinta).join("")}</tbody></table></div>` : `<p class="tenue">Nada.</p>`}
</section>
${alias}`,
  );
}

// ------------------------------------------------------------------ Elemento

function listaDeArchivos(titulo: string, rutas: readonly string[]): string {
  if (!rutas.length) return "";
  const visibles = rutas.slice(0, MAX_ARCHIVOS_A_LA_VISTA);
  const resto = rutas.length - visibles.length;
  return `<details><summary>${h(titulo)} (${rutas.length})</summary><ul class="archivos">${visibles.map((r) => `<li><code>${h(r)}</code></li>`).join("")}${resto > 0 ? `<li class="tenue">y ${resto} más</li>` : ""}</ul></details>`;
}

export function paginaPieza(tipo: Tipo, nombre: string, sistemas: readonly Sistema[], fila: Fila | undefined, piezas: readonly PiezaConArchivos[], decidir = ""): string {
  const de = (id: string): PiezaConArchivos | undefined => piezas.find((p) => p.sistema === id);
  const tabla = `${PISTA}<div class="desliza"><table class="matriz"><thead><tr><th scope="col">Sistema</th><th scope="col">Estado</th><th scope="col">Versión</th><th scope="col">Archivos</th><th scope="col">Pruebas</th><th scope="col">Migraciones</th></tr></thead><tbody>${sistemas
    .map((s) => {
      const p = de(s.id);
      const c = fila?.celdas[s.id];
      return `<tr><th scope="row">${h(s.nombre)}</th><td>${fila && c ? chipEn(fila, s.id) : ""}</td><td>${h(p?.version ?? "")}</td><td>${p ? p.n_archivos : ""}</td><td>${p ? p.n_pruebas : ""}</td><td>${p ? p.n_migraciones : ""}</td></tr>`;
    })
    .join("")}</tbody></table></div>`;
  const pares: string[] = [];
  for (let i = 0; i < sistemas.length; i += 1) {
    for (let j = i + 1; j < sistemas.length; j += 1) {
      const pa = de(sistemas[i].id);
      const pb = de(sistemas[j].id);
      if (!pa || !pb) continue;
      const c = compararArchivos(pa.archivos, pb.archivos);
      pares.push(`<section class="tarjeta"><h2>${h(sistemas[i].nombre)} y ${h(sistemas[j].nombre)}: ${c.porcentaje}% de los archivos iguales</h2>
<p class="tenue">${c.iguales} iguales · ${c.distintos.length} distintos · ${c.soloA.length} solo en ${h(sistemas[i].nombre)} · ${c.soloB.length} solo en ${h(sistemas[j].nombre)}</p>
${listaDeArchivos("Archivos distintos", c.distintos)}
${listaDeArchivos(`Solo en ${sistemas[i].nombre}`, c.soloA)}
${listaDeArchivos(`Solo en ${sistemas[j].nombre}`, c.soloB)}</section>`);
    }
  }
  const titulo = piezas.find((p) => p.titulo)?.titulo ?? "";
  const depende = [...new Set(piezas.flatMap((p) => p.depende))].sort();
  return marco(
    nombre,
    "/versiones",
    `<p class="volver"><a href="/matriz${consulta({ tipo })}">← Comparar</a></p>
<h1><code>${h(nombre)}</code></h1>
${titulo ? `<p class="entrada">${h(titulo)}</p>` : ""}
${piezas.length ? tabla : `<p class="tarjeta">Ningún sistema tiene esto.</p>`}
${depende.length ? `<p class="tenue">Depende de: ${depende.map((x) => `<code>${h(x)}</code>`).join(", ")}</p>` : ""}
${decidir}
${pares.join("\n")}`,
  );
}

/** Lo que una persona decide sobre un elemento: a quién no le hace falta, y si es lo mismo que otro con otro nombre. */
export function seccionDecidir(d: { tipo: Tipo; nombre: string; sistemas: readonly Sistema[]; fila: Fila; otros: readonly string[]; escribe: boolean; error?: string }): string {
  const oculto = `<input type="hidden" name="tipo" value="${d.tipo}"><input type="hidden" name="nombre" value="${h(d.nombre)}">`;
  const faltan = d.sistemas.filter((s) => d.fila.celdas[s.id]?.estado === "falta");
  const decididos = d.sistemas.filter((s) => d.fila.celdas[s.id]?.estado === "no_aplica");
  if (!faltan.length && !decididos.length && !d.otros.length && !d.error) return "";
  const no = decididos
    .map((s) => `<li><span><strong>${h(s.nombre)}</strong> no lo necesita<br><span class="tenue">${h(d.fila.celdas[s.id].motivo)}</span></span>${d.escribe ? `<form method="post" action="/decidir/si-aplica">${oculto}<input type="hidden" name="sistema" value="${h(s.id)}"><button class="suave">Sí lo necesita</button></form>` : ""}</li>`)
    .join("");
  const nombres = d.otros
    .map((o) => `<li><span>También es <code>${h(o)}</code></span>${d.escribe ? `<form method="post" action="/decidir/separar">${oculto}<input type="hidden" name="otro" value="${h(o)}"><button class="suave">Separar</button></form>` : ""}</li>`)
    .join("");
  const formularios = d.escribe && faltan.length
    ? `<form class="apilado" method="post" action="/decidir/no-aplica">${oculto}
<label>¿A quién no le hace falta? <select name="sistema">${faltan.map((s) => `<option value="${h(s.id)}">${h(s.nombre)}</option>`).join("")}</select></label>
<label>¿Por qué? <input name="motivo" required minlength="8" maxlength="200" placeholder="Por ejemplo: no vende por esa vía"></label>
<button>No lo necesita</button></form>
<form class="apilado" method="post" action="/decidir/unir">${oculto}
<label>¿Existe con otro nombre? <input name="otro" required maxlength="80" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="como sale en la Matriz"></label>
<button class="suave">Son la misma cosa</button></form>`
    : "";
  return `<section class="tarjeta"><h2>Decidir</h2>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}${no || nombres ? `<ul class="clases">${no}${nombres}</ul>` : ""}${formularios}</section>`;
}

export function paginaHerramienta(nombre: string, sistemas: readonly Sistema[], fila: Fila | undefined, herramientas: readonly HerramientaGuardada[], decidir = ""): string {
  const tarjetas = sistemas
    .map((s) => {
      const c = fila?.celdas[s.id];
      const x = herramientas.find((t) => t.sistema === s.id);
      if (!x) return `<section class="tarjeta"><h2>${h(s.nombre)}</h2><p>${c ? chip(c.estado, c.motivo) : chip("falta")}</p>${c?.motivo ? `<p>${h(c.motivo)}</p>` : ""}</section>`;
      return `<section class="tarjeta"><h2>${h(s.nombre)}</h2>
<p>${c ? chip(c.estado) : ""}${x.nombre !== nombre ? ` <span class="tenue">como <code>${h(x.nombre)}</code></span>` : ""}</p>
<p>${h(x.descripcion)}</p>
<dl><dt>Nivel</dt><dd>${h(x.nivel)}</dd><dt>Área</dt><dd>${h(x.categoria)}</dd><dt>Módulo</dt><dd><a href="/elemento${consulta({ tipo: "modulo", nombre: x.modulo })}"><code>${h(x.modulo)}</code></a></dd>
<dt>Parámetros</dt><dd>${x.parametros.length ? x.parametros.map((p) => `<code>${h(p)}</code>`).join(", ") : "ninguno"}</dd>
<dt>Abierta a agentes</dt><dd>${x.agentes ? "sí" : "no"}</dd></dl></section>`;
    })
    .join("\n");
  return marco(
    nombre,
    "/versiones",
    `<p class="volver"><a href="/matriz${consulta({ tipo: "herramienta" })}">← Comparar</a></p>
<h1><code>${h(nombre)}</code></h1>
<div class="rejilla">${tarjetas}</div>
${decidir}`,
  );
}
