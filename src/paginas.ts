/** Las pantallas del panel: HTML armado en el servidor, sin JavaScript. Todo texto que viene de fuera se escapa. */
import { LENTES } from "./estilos";
import type { HerramientaGuardada, PiezaConArchivos, Salud, UltimaFicha } from "./almacen";
import { compararArchivos, type Estado, type Fila, type Resumen } from "./comparar";
import type { Sistema } from "./tipos";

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

export function marco(titulo: string, actual: string, cuerpo: string, conMenu = true): string {
  const entradas: Array<[string, string]> = [
    ["/", "Inicio"],
    ["/chat", "Chat"],
    ["/agentes", "Agentes"],
    ["/matriz", "Matriz"],
    ["/diferencias", "Diferencias"],
  ];
  const menu = conMenu
    ? `<nav aria-label="Principal"><ul>${entradas
        .map(([ruta, nombre]) => `<li><a href="${ruta}"${ruta === actual ? ' aria-current="page"' : ""}>${nombre}</a></li>`)
        .join("")}</ul><form method="post" action="/salir"><button class="enlace">Salir</button></form></nav>`
    : "";
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#161718">
<title>${h(titulo)} · Chatman</title>
<link rel="stylesheet" href="/estilos.css">
</head>
<body>
${LENTES}
<header class="cabecera"><a class="marca" href="/">Chatman</a>${menu}</header>
<main>
${cuerpo}
</main>
</body>
</html>`;
}

function chip(estado: Estado, detalle = ""): string {
  const titulo = detalle ? `${EXPLICACION[estado]} ${detalle}` : EXPLICACION[estado];
  return `<span class="chip ${estado}" title="${h(titulo)}"><span aria-hidden="true">${SIGNO_DE_ESTADO[estado]}</span> ${NOMBRE_DE_ESTADO[estado]}</span>`;
}

function leyenda(): string {
  return `<details class="leyenda"><summary>Qué significa cada color</summary><ul>${(Object.keys(NOMBRE_DE_ESTADO) as Estado[])
    .map((e) => `<li>${chip(e)} ${h(EXPLICACION[e])}</li>`)
    .join("")}</ul></details>`;
}

// ------------------------------------------------------------------ Entrar

export function paginaEntrar(mensaje = ""): string {
  return marco(
    "Entrar",
    "",
    `<section class="tarjeta angosta">
<h1>Entrar</h1>
<p>Este panel es solo para quien administra los sistemas.</p>
${mensaje ? `<p class="aviso" role="alert">${h(mensaje)}</p>` : ""}
<form method="post" action="/entrar">
<label for="clave">Clave del panel</label>
<input id="clave" name="clave" type="password" autocomplete="current-password" required autofocus>
<button>Entrar</button>
</form>
</section>`,
    false,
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
    actual,
    `<section class="tarjeta"><h1>Todavía no hay qué comparar</h1>
<p>Para comparar hacen falta las fichas de al menos dos sistemas, y aún no han llegado. En <a href="/">Inicio</a> se ve cuál falta.</p></section>`,
  );
}

export function paginaNoEncontrada(): string {
  return marco("No encontrada", "", `<section class="tarjeta angosta"><h1>Esa página no existe</h1><p><a href="/">Volver al inicio</a></p></section>`);
}

// ------------------------------------------------------------------ Inicio

export interface DatosDeInicio {
  sistemas: readonly Sistema[];
  fichas: readonly UltimaFicha[];
  salud: readonly Salud[];
  resumenes: Record<Tipo, Record<string, Resumen>>;
  ahora: Date;
  /** Cómo va el chat de los agentes. */
  chat?: { vivos: number; urgentes: number; por_comprobar: number };
}

function lineaDeSalud(sistema: Sistema, salud: Salud | undefined, ahora: Date): string {
  if (!sistema.salud_url) return `<p class="dato"><span class="punto gris" aria-hidden="true"></span> En vivo: sin vigilar todavía</p>`;
  if (!salud) return `<p class="dato"><span class="punto gris" aria-hidden="true"></span> En vivo: aún sin la primera lectura</p>`;
  const bien = salud.estado === "ok";
  const partes = [bien ? "responde bien" : `no está bien (${h(salud.estado)})`];
  if (salud.version) partes.push(`versión <code>${h(salud.version.slice(0, 8))}</code>`);
  if (salud.base_al_dia) partes.push(`base al día: ${h(salud.base_al_dia)}`);
  if (salud.humo) partes.push(`prueba de humo: ${h(salud.humo)}`);
  return `<p class="dato"><span class="punto ${bien ? "verde" : "rojo"}" aria-hidden="true"></span> En vivo: ${partes.join(" · ")} <span class="tenue">(${h(haceCuanto(salud.cuando, ahora))})</span></p>`;
}

function lineaDeFicha(ficha: UltimaFicha | undefined, ahora: Date): string {
  if (!ficha) return `<p class="dato"><span class="punto gris" aria-hidden="true"></span> Ficha: todavía no ha llegado ninguna</p>`;
  const vieja = diasDesde(ficha.recibida, ahora) > DIAS_FICHA_VIEJA;
  const rama = ficha.rama ? ` de <code>${h(ficha.rama)}</code>` : "";
  return `<p class="dato"><span class="punto ${vieja ? "ambar" : "verde"}" aria-hidden="true"></span> Ficha: commit <code>${h(ficha.commit_sha.slice(0, 8) || "desconocido")}</code>${rama}, llegó ${h(haceCuanto(ficha.recibida, ahora))}${vieja ? " <strong>(está vieja)</strong>" : ""}</p>`;
}

function bloqueDeResumen(sistema: string, tipo: Tipo, nombre: string, resumen: Resumen | undefined): string {
  if (!resumen || !resumen.total) return "";
  const enlace = (estado: Estado): string =>
    resumen.porEstado[estado]
      ? `<a class="cuenta" href="/matriz${consulta({ tipo, sistema, estado })}">${chip(estado)} <strong>${resumen.porEstado[estado]}</strong></a>`
      : "";
  const tiene = resumen.total - resumen.porEstado.falta - resumen.porEstado.no_aplica;
  return `<div class="resumen">
<h3>${h(nombre)}: tiene ${tiene} de ${resumen.total}</h3>
<p class="paridad"><b>${resumen.paridad}%</b> <span class="tenue">de paridad: lo que tiene sin diferencias, de todo lo conocido</span></p>
<progress max="100" value="${resumen.paridad}" aria-label="Paridad ${resumen.paridad} por ciento"></progress>
<p class="cuentas">${(["igual", "unica", "atrasada", "distinta", "falta", "no_aplica"] as Estado[]).map(enlace).join("")}</p>
</div>`;
}

export function paginaInicio(d: DatosDeInicio): string {
  if (!d.sistemas.length) {
    return marco("Inicio", "/", `<section class="tarjeta"><h1>Todavía no hay sistemas</h1><p>Falta declarar los sistemas hermanos en la variable <code>SISTEMAS</code>.</p></section>`);
  }
  const tarjetas = d.sistemas
    .map((s) => {
      const ficha = d.fichas.find((f) => f.sistema === s.id);
      const cifras = ficha
        ? `<p class="cifras"><span><strong>${ficha.n_modulos}</strong> módulos</span><span><strong>${ficha.n_herramientas}</strong> herramientas</span><span><strong>${ficha.n_pruebas}</strong> archivos de prueba</span></p>`
        : "";
      const quitados = ficha && ficha.quitados ? `<p class="tenue">El limpiador quitó ${ficha.quitados} datos con forma de teléfono, correo, monto o llave.</p>` : "";
      return `<section class="tarjeta">
<h2>${h(s.nombre)}</h2>
${lineaDeSalud(s, d.salud.find((x) => x.sistema === s.id), d.ahora)}
${lineaDeFicha(ficha, d.ahora)}
${cifras}
${TIPOS.map(([tipo, nombre]) => bloqueDeResumen(s.id, tipo, nombre, d.resumenes[tipo]?.[s.id])).join("")}
${quitados}
</section>`;
    })
    .join("\n");
  return marco(
    "Inicio",
    "/",
    `<h1>¿Están todos bien y a la par?</h1>
<p class="entrada">Cada tarjeta es un sistema. Los números son enlaces: llevan a la lista de donde salen.</p>
${d.chat ? `<a class="tarjeta franja" href="/chat"><span><strong>${d.chat.vivos}</strong> temas vivos en el chat</span><span class="${d.chat.urgentes ? "alerta" : ""}"><strong>${d.chat.urgentes}</strong> urgentes</span><span><strong>${d.chat.por_comprobar}</strong> por comprobar</span><span class="ir">Abrir el chat →</span></a>` : ""}
<div class="rejilla">${tarjetas}</div>
${leyenda()}`,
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

export function paginaMatriz(sistemas: readonly Sistema[], todas: readonly Fila[], f: FiltrosDeMatriz): string {
  const filas = filtrarFilas(todas, f);
  const categorias = [...new Set(todas.map((x) => x.categoria).filter(Boolean))].sort();
  const formulario = `<form class="filtros" method="get" action="/matriz">
<label>Qué comparar <select name="tipo">${opciones(TIPOS, f.tipo)}</select></label>
<label>Mostrar <select name="ver">${opciones([["todo", "Todo"], ["diferencias", "Solo diferencias"]], f.ver)}</select></label>
${categorias.length ? `<label>Área <select name="categoria">${opciones([["", "Todas"], ...categorias.map((c): [string, string] => [c, c])], f.categoria)}</select></label>` : ""}
<label>Sistema <select name="sistema">${opciones([["", "Cualquiera"], ...sistemas.map((s): [string, string] => [s.id, s.nombre])], f.sistema)}</select></label>
<label>con estado <select name="estado">${opciones([["", "Cualquiera"], ...(Object.entries(NOMBRE_DE_ESTADO) as Array<[string, string]>)], f.estado)}</select></label>
<label>Buscar <input type="search" name="q" value="${h(f.q)}" placeholder="nombre o descripción"></label>
<button>Aplicar</button>
<a href="/matriz${consulta({ tipo: f.tipo })}">Quitar filtros</a>
</form>`;
  const cabecera = `<tr><th scope="col">${f.tipo === "herramienta" ? "Herramienta" : f.tipo === "modulo" ? "Módulo" : "Componente"}</th>${sistemas.map((s) => `<th scope="col">${h(s.nombre)}</th>`).join("")}</tr>`;
  const cuerpo = filas
    .map((fila) => {
      const celdas = sistemas
        .map((s) => {
          const c = fila.celdas[s.id];
          const otroNombre = c.nombre && c.nombre !== fila.clave ? `<br><span class="tenue">como <code>${h(c.nombre)}</code></span>` : "";
          const version = c.version ? ` <span class="tenue">${h(c.version)}</span>` : "";
          return `<td>${chip(c.estado, c.motivo)}${version}${otroNombre}</td>`;
        })
        .join("");
      return `<tr><th scope="row"><a href="/elemento${consulta({ tipo: f.tipo, nombre: fila.clave })}"><code>${h(fila.clave)}</code></a>${fila.texto ? `<br><span class="tenue">${h(fila.texto.slice(0, 110))}${fila.texto.length > 110 ? "…" : ""}</span>` : ""}</th>${celdas}</tr>`;
    })
    .join("\n");
  return marco(
    "Matriz",
    "/matriz",
    `<h1>¿Quién tiene qué?</h1>
${formulario}
<p class="entrada" role="status">Se muestran <strong>${filas.length}</strong> de ${todas.length}.</p>
${filas.length ? `<div class="desliza"><table class="matriz"><thead>${cabecera}</thead><tbody>${cuerpo}</tbody></table></div>` : `<p class="tarjeta">Nada coincide con esos filtros.</p>`}
${leyenda()}`,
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
  /** % de archivos iguales por nombre de pieza (solo módulos y componentes). */
  parecido: ReadonlyMap<string, number>;
  alias: ReadonlyArray<[string, string]>;
}

function listaDeNombres(tipo: Tipo, filas: readonly Fila[]): string {
  if (!filas.length) return `<p class="tenue">Nada.</p>`;
  return `<ul class="nombres">${filas
    .map((f) => `<li><a href="/elemento${consulta({ tipo, nombre: f.clave })}"><code>${h(f.clave)}</code></a>${f.texto ? ` <span class="tenue">${h(f.texto.slice(0, 90))}${f.texto.length > 90 ? "…" : ""}</span>` : ""}</li>`)
    .join("")}</ul>`;
}

export function paginaDiferencias(d: DatosDeDiferencias): string {
  const soloA = d.filas.filter((f) => f.celdas[d.b.id].estado === "falta" || f.celdas[d.b.id].estado === "no_aplica");
  const soloB = d.filas.filter((f) => f.celdas[d.a.id].estado === "falta" || f.celdas[d.a.id].estado === "no_aplica");
  const distintas = d.filas.filter((f) => !soloA.includes(f) && !soloB.includes(f) && f.diferencia);
  const iguales = d.filas.length - soloA.length - soloB.length - distintas.length;
  const elegir = (nombre: string, actual: string): string =>
    `<select name="${nombre}">${opciones(d.sistemas.map((s): [string, string] => [s.id, s.nombre]), actual)}</select>`;
  const filaDistinta = (f: Fila): string => {
    const ca = f.celdas[d.a.id];
    const cb = f.celdas[d.b.id];
    const parecido = d.parecido.get(f.clave);
    return `<tr><th scope="row"><a href="/elemento${consulta({ tipo: d.tipo, nombre: f.clave })}"><code>${h(f.clave)}</code></a></th>
<td>${chip(ca.estado)} <span class="tenue">${h(ca.version)}</span></td><td>${chip(cb.estado)} <span class="tenue">${h(cb.version)}</span></td>
${d.tipo === "herramienta" ? "" : `<td>${parecido === undefined ? "" : `${parecido}% de los archivos iguales`}</td>`}</tr>`;
  };
  const alias = d.alias.length
    ? `<section class="tarjeta"><h2>¿La misma cosa con otro nombre?</h2>
<p class="tenue">Nombres que se parecen en todo salvo una palabra. Es una sugerencia: hay que confirmarla.</p>
<ul class="nombres">${d.alias.map(([x, y]) => `<li><code>${h(x)}</code> en ${h(d.a.nombre)} ↔ <code>${h(y)}</code> en ${h(d.b.nombre)}</li>`).join("")}</ul></section>`
    : "";
  return marco(
    "Diferencias",
    "/diferencias",
    `<h1>¿Qué separa a estos dos?</h1>
<form class="filtros" method="get" action="/diferencias">
<label>Comparar ${elegir("a", d.a.id)}</label><label>con ${elegir("b", d.b.id)}</label>
<label>en <select name="tipo">${opciones(TIPOS, d.tipo)}</select></label><button>Comparar</button>
</form>
<p class="entrada" role="status">Iguales: <strong>${iguales}</strong> · Distintas: <strong>${distintas.length}</strong> · Solo en ${h(d.a.nombre)}: <strong>${soloA.length}</strong> · Solo en ${h(d.b.nombre)}: <strong>${soloB.length}</strong></p>
<div class="rejilla dos">
<section class="tarjeta"><h2>Solo en ${h(d.a.nombre)} (${soloA.length})</h2>${listaDeNombres(d.tipo, soloA)}</section>
<section class="tarjeta"><h2>Solo en ${h(d.b.nombre)} (${soloB.length})</h2>${listaDeNombres(d.tipo, soloB)}</section>
</div>
<section class="tarjeta"><h2>En las dos, pero distintas (${distintas.length})</h2>
${distintas.length ? `<div class="desliza"><table class="matriz"><thead><tr><th scope="col">Nombre</th><th scope="col">${h(d.a.nombre)}</th><th scope="col">${h(d.b.nombre)}</th>${d.tipo === "herramienta" ? "" : `<th scope="col">Parecido</th>`}</tr></thead><tbody>${distintas.map(filaDistinta).join("")}</tbody></table></div>` : `<p class="tenue">Nada.</p>`}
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

export function paginaPieza(tipo: Tipo, nombre: string, sistemas: readonly Sistema[], fila: Fila | undefined, piezas: readonly PiezaConArchivos[]): string {
  const de = (id: string): PiezaConArchivos | undefined => piezas.find((p) => p.sistema === id);
  const tabla = `<div class="desliza"><table class="matriz"><thead><tr><th scope="col">Sistema</th><th scope="col">Estado</th><th scope="col">Versión</th><th scope="col">Archivos</th><th scope="col">Pruebas</th><th scope="col">Migraciones</th></tr></thead><tbody>${sistemas
    .map((s) => {
      const p = de(s.id);
      const c = fila?.celdas[s.id];
      return `<tr><th scope="row">${h(s.nombre)}</th><td>${c ? chip(c.estado, c.motivo) : ""}</td><td>${h(p?.version ?? "")}</td><td>${p ? p.n_archivos : ""}</td><td>${p ? p.n_pruebas : ""}</td><td>${p ? p.n_migraciones : ""}</td></tr>`;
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
    "/matriz",
    `<p><a href="/matriz${consulta({ tipo })}">← Matriz</a></p>
<h1><code>${h(nombre)}</code></h1>
${titulo ? `<p class="entrada">${h(titulo)}</p>` : ""}
${piezas.length ? tabla : `<p class="tarjeta">Ningún sistema tiene esto.</p>`}
${depende.length ? `<p class="tenue">Depende de: ${depende.map((x) => `<code>${h(x)}</code>`).join(", ")}</p>` : ""}
${pares.join("\n")}`,
  );
}

export function paginaHerramienta(nombre: string, sistemas: readonly Sistema[], fila: Fila | undefined, herramientas: readonly HerramientaGuardada[]): string {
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
    "/matriz",
    `<p><a href="/matriz${consulta({ tipo: "herramienta" })}">← Matriz</a></p>
<h1><code>${h(nombre)}</code></h1>
<div class="rejilla">${tarjetas}</div>`,
  );
}
