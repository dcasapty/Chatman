/** La pantalla «Sistemas»: sumar un cliente nuevo, darle su llave de fichas, archivarlo. */
import type { UltimaFicha } from "./almacen";
import type { Agente } from "./chat";
import { filaQueSeAbre, h, haceCuanto, marco } from "./paginas";
import { MAX_SISTEMAS, type EventoDeSistema, type SistemaGuardado } from "./sistemas";

export interface DatosDeSistemas {
  sistemas: readonly SistemaGuardado[];
  fichas: readonly UltimaFicha[];
  agentes: readonly Agente[];
  eventos: readonly EventoDeSistema[];
  ahora: Date;
  /** La dirección de este Chatman, para escribir los pasos con la dirección real. */
  origen: string;
  esDueno: boolean;
  /** ¿Este sistema tiene además una llave guardada como secreto de Cloudflare? */
  conSecreto: (id: string) => boolean;
  llave?: { sistema: SistemaGuardado; llave: string; nuevo: boolean };
  error?: string;
}

/** Los pasos que faltan después de crear un sistema, con sus datos ya puestos. */
function pasos(d: DatosDeSistemas, s: SistemaGuardado): string {
  const gh = s.repo ? `https://github.com/${s.repo}` : "";
  const enlace = (ruta: string, texto: string): string => (gh ? `<a href="${h(gh + ruta)}" target="_blank" rel="noopener">${texto}</a>` : `<strong>${texto}</strong>`);
  return `<ol class="pasos">
<li><strong>Guarda la llave.</strong> Abre ${enlace("/settings/secrets/actions/new", "«New repository secret»")} en GitHub. En <em>Name</em> escribe <code>CHATMAN_LLAVE</code>, en <em>Secret</em> pega la llave de arriba y toca <em>Add secret</em>.</li>
<li><strong>Pon la dirección.</strong> Abre ${enlace("/settings/variables/actions/new", "«New repository variable»")}. En <em>Name</em> escribe <code>CHATMAN_URL</code>, en <em>Value</em> pega <code>${h(d.origen)}</code> y toca <em>Add variable</em>.</li>
<li><strong>Manda el primer reporte.</strong> Abre ${enlace("/actions/workflows/chatman-ficha.yml", "«Ficha para Chatman»")} y toca <em>Run workflow</em>. Si esa página no existe, todavía le falta ese archivo: pídeselo a su agente.</li>
</ol>
<details class="mas"><summary>Para quien programa</summary><p class="tenue">El archivo se copia de <code>cliente/ejemplos/chatman-ficha.yml</code> a <code>.github/workflows/</code>, con <code>${h(s.id)}</code> como sistema (o en la variable <code>CHATMAN_SISTEMA</code>). Sirve también si no es Odoo. Lo que hace es:</p><pre class="registro">python3 ficha_chatman.py --sistema ${h(s.id)} --repo . --enviar ${h(d.origen)}/ingesta --contexto</pre></details>
<p class="tenue">Sus cambios, ramas y versiones se leen solos de su repositorio, sin llave. La llave es para saber qué tiene por dentro y compararlo con los demás.</p>`;
}

function tarjeta(d: DatosDeSistemas, s: SistemaGuardado): string {
  const ficha = d.fichas.find((f) => f.sistema === s.id);
  const agentes = d.agentes.filter((a) => a.sistema === s.id && a.activo).length;
  const tieneLlave = !!s.pista || d.conSecreto(s.id);
  const estado = !tieneLlave
    ? `<span class="chip g-alta">Falta su llave</span>`
    : ficha
      ? `<span class="chip e-comprobado">Conectado</span>`
      : `<span class="chip g-alta">Esperando su primera ficha</span>`;
  const llave = s.pista ? `llave que termina en <code>${h(s.pista)}</code>` : d.conSecreto(s.id) ? "llave guardada como secreto" : "sin llave";
  const acciones = d.esDueno
    ? `<div class="botones"><form method="post" action="/sistemas/llave"><input type="hidden" name="id" value="${h(s.id)}"><input type="hidden" name="vista" value="${h(s.pista)}"><button class="suave">${s.pista ? "Llave nueva" : "Crear su llave"}</button></form></div>
<details class="mas"><summary>Cambiar nombre, repositorio o salud</summary>
<form class="apilado" method="post" action="/sistemas/editar"><input type="hidden" name="id" value="${h(s.id)}">
<label>Nombre <input name="nombre" maxlength="60" required value="${h(s.nombre)}"></label>
<label class="ancho">Repositorio en GitHub <input name="repo" type="url" maxlength="200" required value="${s.repo ? `https://github.com/${h(s.repo)}` : ""}" placeholder="https://github.com/cuenta/nombre"></label>
<label>Dirección de salud (opcional) <input name="salud_url" type="url" maxlength="200" value="${h(s.salud_url)}" placeholder="https://…/__edge/health"></label>
<button class="suave">Guardar</button></form></details>
<details class="mas"><summary>Archivar</summary>
<form class="apilado" method="post" action="/sistemas/archivar"><input type="hidden" name="id" value="${h(s.id)}">
<p class="tenue">Deja de compararse, su llave deja de servir${agentes === 0 ? "" : agentes === 1 ? " y su agente pierde el acceso" : ` y sus ${agentes} agentes pierden el acceso`}. Su historial (fichas, chat y lecciones) se queda y se puede devolver después.</p>
<label>Para confirmar, escribe <code>${h(s.id)}</code> <input name="confirma" autocomplete="off" required></label>
<button class="suave">Archivar ${h(s.nombre)}</button></form></details>`
    : "";
  return filaQueSeAbre({
    id: `sistema-${h(s.id)}`,
    nombre: h(s.nombre),
    apoyo: `${ficha ? `Mandó su ficha ${haceCuanto(ficha.recibida, d.ahora)}` : "Todavía no ha mandado ninguna ficha"} · ${agentes === 0 ? "sin agentes" : agentes === 1 ? "1 agente" : `${agentes} agentes`}`,
    estado: s.repo ? estado : `${estado}<br><span class="alerta">Falta su repositorio</span>`,
    dentro: `<p class="tenue">Identificador <code>${h(s.id)}</code> · ${llave}</p>
${ficha ? `<p class="tenue">${ficha.n_modulos} módulos · ${ficha.n_herramientas} herramientas</p>` : ""}
<p class="tenue">${s.repo ? `Repositorio <a href="https://github.com/${h(s.repo)}" target="_blank" rel="noopener">${h(s.repo)}</a>` : `<span class="alerta">Falta su repositorio</span>`} · ${s.salud_url ? "salud en vivo cada hora" : "sin salud en vivo"}</p>
${acciones}`,
  });
}

export function paginaSistemas(d: DatosDeSistemas): string {
  const activos = d.sistemas.filter((s) => !s.archivado);
  const sueltos = d.agentes.filter((a) => a.activo && !a.sistema);
  const archivados = d.sistemas.filter((s) => s.archivado);
  const nombre = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const recien = d.llave
    ? `<section class="tarjeta llave" role="status">
<h2>${d.llave.nuevo ? `${h(d.llave.sistema.nombre)} ya existe` : `Llave nueva de ${h(d.llave.sistema.nombre)}`}</h2>
<p>Esta es su llave para mandar fichas. Cópiala ahora: <strong>no se vuelve a mostrar</strong>. Termina en <code>${h(d.llave.llave.slice(-4))}</code>.${d.llave.nuevo ? "" : " La anterior ya no sirve."}</p>
<p><code class="secreto">${h(d.llave.llave)}</code></p>
<h3>Lo que sigue</h3>
${pasos(d, d.llave.sistema)}
</section>`
    : "";
  const crear = d.esDueno
    ? `<details class="tarjeta nuevo"${activos.length || d.llave ? "" : " open"}${d.error ? " open" : ""}>
<summary>Sumar un negocio</summary>
<form method="post" action="/sistemas/nuevo">
<label class="ancho">Nombre del negocio <input name="nombre" maxlength="60" required placeholder="Como se va a ver en el panel"></label>
<label class="ancho">Repositorio en GitHub <input name="repo" type="url" maxlength="200" required placeholder="https://github.com/cuenta/nombre"></label>
<label>Identificador (opcional) <input name="id" maxlength="30" pattern="[a-z][a-z0-9_]{1,29}" placeholder="Sale solo del nombre" autocapitalize="none" autocomplete="off"></label>
<label>Dirección de salud (opcional) <input name="salud_url" type="url" maxlength="200" placeholder="https://…/__edge/health"></label>
${sueltos.length ? `<label class="ancho">Su agente (opcional) <select name="agente"><option value="">Ninguno por ahora</option>${sueltos.map((a) => `<option value="${a.id}">${h(a.nombre)}</option>`).join("")}</select></label>` : ""}
<button>Crear y ver su llave</button>
</form>
<p class="tenue">El repositorio es obligatorio: de ahí sale la bitácora (cambios, pull requests, issues y despliegues). Debe ser público; si es privado, Chatman no lo puede leer.</p>
<p class="tenue">El identificador es corto, en minúsculas y <strong>no se puede cambiar después</strong>: es como lo nombran los agentes. Hasta ${MAX_SISTEMAS} sistemas activos.</p>
</details>`
    : `<p class="tenue">Sumar o archivar un sistema lo hace quien tiene rol de dueño.</p>`;
  const sinNegocio =
    d.esDueno && sueltos.length && activos.length
      ? sueltos.map((a) => `<form class="aviso suelto" method="post" action="/sistemas/agente"><input type="hidden" name="agente" value="${a.id}"><p><strong class="quien">${h(a.nombre)}</strong> no tiene negocio. Si el suyo no está en la lista, súmalo aquí abajo.</p><label>Va en <select name="id" required><option value="">Escoge</option>${activos.map((s) => `<option value="${h(s.id)}">${h(s.nombre)}</option>`).join("")}</select></label><button class="suave">Ponerlo ahí</button></form>`).join("\n")
      : "";
  return marco(
    "Sistemas",
    "/sistemas",
    `<h1>Negocios</h1>
<p class="entrada">Toca uno para ver su llave o cambiar sus datos.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${recien}
${sinNegocio}
${crear}
${activos.map((s) => tarjeta(d, s)).join("\n") || `<section class="tarjeta"><p>Todavía no hay negocios. Suma el primero aquí arriba.</p></section>`}
${
  archivados.length
    ? `<section class="tarjeta"><h2>Archivados</h2><ul class="libro">${archivados
        .map(
          (s) =>
            `<li><strong>${h(s.nombre)}</strong> · <code>${h(s.id)}</code> · archivado ${haceCuanto(s.archivado, d.ahora)}${d.esDueno ? `<form class="enlinea" method="post" action="/sistemas/devolver"><input type="hidden" name="id" value="${h(s.id)}"><button class="suave">Devolver</button></form>` : ""}</li>`,
        )
        .join("")}</ul></section>`
    : ""
}
<section class="tarjeta"><h2>Lo que ha pasado con los sistemas</h2>
${d.eventos.length ? `<ul class="libro">${d.eventos.map((e) => `<li><strong>${h(nombre(e.sistema))}</strong> · ${h(e.que)} <span class="tenue">${h(e.quien)}, ${haceCuanto(e.cuando, d.ahora)}</span></li>`).join("")}</ul>` : `<p class="tenue">Nada todavía.</p>`}
</section>`,
  );
}
