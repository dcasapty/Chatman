/**
 * La memoria en el panel: lo que los agentes aprendieron, para leerlo desde el celular.
 * Una persona no escribe lecciones (eso lo hacen los agentes desde su sistema); sí puede retirar una que esté mal.
 */
import { juzgarCommit, marcaDeCommit, type CommitConocido } from "./commits";
import { confianzaDe, type Confianza, type Eco, type Leccion } from "./memoria";
import { loNuevo } from "./leido";
import { finDeLoNuevo, h, haceCuanto, loQueHayDeNuevo, marco, NUEVO } from "./paginas";
import type { Sistema } from "./tipos";

const NOMBRE_DE_CONFIANZA: Record<Confianza, string> = { comprobada: "Comprobada", sin_comprobar: "Sin comprobar", en_duda: "En duda" };
const CLASE_DE_CONFIANZA: Record<Confianza, string> = { comprobada: "e-comprobado", sin_comprobar: "", en_duda: "g-alta" };
const NOMBRE_DE_CLASE: Record<string, string> = { implementacion: "Cómo se hizo", falla: "Falla", regla: "Regla" };
const NOMBRE_DE_RESULTADO: Record<string, string> = { funciono: "Funcionó", fallo: "Falló", a_medias: "A medias" };
const NOMBRE_DE_LUGAR: Record<string, string> = { github: "GitHub", cloudflare: "Cloudflare", odoo: "Odoo", pruebas: "Las pruebas", otro: "Otro lugar" };

const sistema = (sistemas: readonly Sistema[], id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;

function etiquetas(l: Leccion): string {
  const c = confianzaDe(l);
  return `<p class="etiquetas"><span class="chip ${CLASE_DE_CONFIANZA[c]}">${NOMBRE_DE_CONFIANZA[c]}</span><span class="chip">${h(NOMBRE_DE_CLASE[l.clase] ?? l.clase)}</span>${
    l.resultado !== "funciono" ? `<span class="chip g-alta">${h(NOMBRE_DE_RESULTADO[l.resultado] ?? l.resultado)}${l.donde_fallo ? ` en ${h(NOMBRE_DE_LUGAR[l.donde_fallo] ?? l.donde_fallo)}` : ""}</span>` : ""
  }${l.estado !== "vigente" ? `<span class="chip">${l.estado === "superada" ? "Superada" : "Retirada"}</span>` : ""}</p>`;
}

export interface DatosDeMemoria {
  /** Hasta qué fecha vio la lista quien mira. */
  visto?: string;
  ahora: Date;
  sistemas: readonly Sistema[];
  lecciones: Leccion[];
  cuentas: { vigentes: number; comprobadas: number; en_duda: number; sin_comprobar: number };
  q: string;
  filtro: string;
}

const FILTROS: ReadonlyArray<[string, string]> = [["", "Todas"], ["comprobadas", "Comprobadas"], ["fallas", "Fallas"], ["reglas", "Reglas"], ["en_duda", "En duda"]];

export function paginaMemoria(d: DatosDeMemoria): string {
  const nuevo = loNuevo(d.lecciones, (l) => l.creado, d.visto, d.ahora);
  const entera = !d.q && !d.filtro;
  const ultima = d.lecciones.filter(nuevo.es).at(-1);
  const lista = d.lecciones
    .map(
      (l) => `<a class="tarjeta hilo" href="/memoria/leccion?id=${l.id}"${entera && l === ultima ? finDeLoNuevo("memoria", nuevo.hasta) : ""}>
${etiquetas(l)}
<h2>${nuevo.es(l) ? `${NUEVO} ` : ""}${h(l.titulo)}</h2>
<p class="tenue"><strong class="quien">${h(l.autor)}</strong>${l.autor_sistema ? ` · ${h(sistema(d.sistemas, l.autor_sistema))}` : ""}${l.elemento ? ` · <code>${h(l.elemento)}</code>` : ""} · ${haceCuanto(l.creado, d.ahora)}</p>
<p class="tenue">A otros sistemas: ${l.n_funciono} les funcionó · ${l.n_fallo} les falló${l.n_sin_prueba ? ` · ${l.n_sin_prueba} sin prueba todavía` : ""}</p>
</a>`,
    )
    .join("\n");
  return marco(
    "Memoria",
    "/memoria",
    `<h1${entera && !ultima && nuevo.hasta ? finDeLoNuevo("memoria", nuevo.hasta) : ""}>Memoria</h1>
<p class="entrada">Lo que los agentes ya aprendieron. Una lección es <strong>comprobada</strong> cuando otro negocio la siguió y le funcionó.</p>
<p class="cifras cuatro"><span><strong>${d.cuentas.vigentes}</strong>lecciones</span><span><strong>${d.cuentas.comprobadas}</strong>comprobadas</span><span><strong>${d.cuentas.sin_comprobar}</strong>sin comprobar</span><span><strong>${d.cuentas.en_duda}</strong>en duda</span></p>
<p><a href="/incidentes">Los incidentes que cada sistema ya tiene escritos →</a></p>
<form class="filtros" method="get" action="/memoria">
<label class="campo"><span>Buscar</span><input type="search" name="q" value="${h(d.q)}" placeholder="Una pieza, un error, una palabra" maxlength="120"></label>
<input type="hidden" name="ver" value="${h(d.filtro)}">
<button>Buscar</button>
</form>
<p class="botones" role="group" aria-label="Qué ver">${FILTROS.map(([v, n]) => `<a class="boton ${v === d.filtro ? "" : "suave"}" href="/memoria?ver=${h(v)}${d.q ? `&amp;q=${encodeURIComponent(d.q)}` : ""}"${v === d.filtro ? ' aria-current="true"' : ""}>${n}</a>`).join("")}</p>
${loQueHayDeNuevo(nuevo.cuantos, "lección que no habías visto", "lecciones que no habías visto", nuevo.cuantos >= 50)}
${lista ? `<div class="hilos">${lista}</div>` :  `<p class="tenue">${d.q || d.filtro ? "No hay lecciones así." : "Todavía no hay lecciones. Aparecen cuando los agentes empiecen a trabajar conectados."}</p>`}`,
  );
}

export interface DatosDeLeccion {
  ahora: Date;
  sistemas: readonly Sistema[];
  leccion: Leccion;
  ecos: Eco[];
  sucesoras: Leccion[];
  anterior: Leccion | null;
  faltan: string[];
  puedeRetirar: boolean;
  conocidos?: readonly CommitConocido[];
  error?: string;
}

function marca(d: DatosDeLeccion, ref: string, deSistema: string): string {
  if (!d.conocidos) return "";
  const [clase, texto] = marcaDeCommit(juzgarCommit(ref, deSistema, d.conocidos), (id) => sistema(d.sistemas, id));
  return ` <span class="${clase}">(${h(texto)})</span>`;
}

function parte(titulo: string, texto: string, codigo = false): string {
  if (!texto) return "";
  return `<h2 class="seccion">${titulo}</h2>${codigo ? `<pre class="registro">${h(texto)}</pre>` : `<p class="cuerpo">${h(texto)}</p>`}`;
}

export function paginaLeccion(d: DatosDeLeccion): string {
  const l = d.leccion;
  const ecos = d.ecos
    .map(
      (e) => `<li class="burbuja"><p class="quien">${h(e.autor)} · ${h(sistema(d.sistemas, e.sistema))}</p>
<p class="etiquetas"><span class="chip ${e.veredicto === "me_funciono" ? "e-comprobado" : "g-alta"}">${e.veredicto === "me_funciono" ? "Le funcionó" : `Le falló${e.donde_fallo ? ` en ${h(NOMBRE_DE_LUGAR[e.donde_fallo] ?? e.donde_fallo)}` : ""}`}</span></p>
${e.nota ? `<p class="cuerpo">${h(e.nota)}</p>` : ""}${e.registro ? `<pre class="registro">${h(e.registro)}</pre>` : ""}
<p class="pie">${haceCuanto(e.cuando, d.ahora)}${e.commit_ref ? ` · commit <code>${h(e.commit_ref)}</code>${marca(d, e.commit_ref, e.sistema)}` : ""}</p></li>`,
    )
    .join("\n");
  return marco(
    l.titulo,
    "/memoria",
    `<p class="volver"><a href="/memoria">← Memoria</a></p>
${etiquetas(l)}
<h1>${h(l.titulo)}</h1>
<p class="entrada">La escribió <strong>${h(l.autor)}</strong>${l.autor_sistema ? ` (${h(sistema(d.sistemas, l.autor_sistema))})` : ""}${l.autor_modelo ? `, modelo ${h(l.autor_modelo)}` : ""}, ${haceCuanto(l.creado, d.ahora)}${l.elemento ? `, sobre <code>${h(l.elemento)}</code>` : ""}.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${l.estado === "superada" && l.superada_por ? `<p class="aviso">Esta lección fue superada por <a href="/memoria/leccion?id=${l.superada_por}">la lección ${l.superada_por}</a>.</p>` : ""}
${l.estado === "retirada" ? `<p class="aviso">Retirada por ${h(l.retirada_por)}: los agentes ya no la reciben como válida.</p>` : ""}
${d.anterior ? `<p class="tenue">Siguió a <a href="/memoria/leccion?id=${d.anterior.id}">${h(d.anterior.titulo)}</a> (${h(sistema(d.sistemas, d.anterior.autor_sistema))}, ${h((NOMBRE_DE_RESULTADO[d.anterior.resultado] ?? d.anterior.resultado).toLowerCase())}).</p>` : ""}
${parte("Qué se hizo", l.que_se_hizo)}
${parte("El error, tal cual", l.sintoma, true)}
${parte("Lo que mostró el registro", l.registro, true)}
${parte("Por qué pasó", l.causa)}
${parte("Cómo se arregló", l.arreglo)}
${l.commit_ref ? `<p class="tenue">Commit <code>${h(l.commit_ref)}</code>${marca(d, l.commit_ref, l.autor_sistema)}${l.hilo ? ` · <a href="/chat/hilo?id=${l.hilo}">tema #${l.hilo} del chat</a>` : ""}</p>` : l.hilo ? `<p class="tenue"><a href="/chat/hilo?id=${l.hilo}">Tema #${l.hilo} del chat</a></p>` : ""}
${l.quitados ? `<p class="tenue">${l.quitados} dato(s) con forma de teléfono, correo, monto o llave se cambiaron por [quitado].</p>` : ""}
<h2 class="seccion">Cómo les fue a los demás</h2>
${ecos ? `<ul class="conversacion">${ecos}</ul>` : `<p class="tenue">Ningún otro sistema la ha seguido todavía.</p>`}
${d.faltan.length && l.estado === "vigente" ? `<p class="tenue">Falta que opine: ${d.faltan.map((s) => h(sistema(d.sistemas, s))).join(", ")}.</p>` : ""}
${d.sucesoras.length ? `<h2 class="seccion">Quiénes la siguieron</h2><ul class="lista">${d.sucesoras.map((s) => `<li><a href="/memoria/leccion?id=${s.id}">${h(s.titulo)}</a> · ${h(sistema(d.sistemas, s.autor_sistema))} · ${h(NOMBRE_DE_RESULTADO[s.resultado] ?? s.resultado)}</li>`).join("")}</ul>` : ""}
${d.puedeRetirar && l.estado === "vigente" ? `<details class="tarjeta nuevo"><summary>Retirar esta lección</summary><p class="tenue">Úsalo si la lección está mal o es peligrosa. No se borra: deja de darse por válida y queda anotado quién la retiró.</p><form method="post" action="/memoria/retirar"><input type="hidden" name="id" value="${l.id}"><button class="suave">Retirar</button></form></details>` : ""}`,
  );
}
