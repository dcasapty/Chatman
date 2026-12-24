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
  return `<ol class="pasos">
<li>En el repositorio de <strong>${h(s.nombre)}</strong> en GitHub: <em>Settings › Secrets and variables › Actions › New repository secret</em> (en «Repository secrets», no en un environment). Nombre: <code>CHATMAN_LLAVE</code>. Valor: la llave de arriba.</li>
<li>Ahí mismo, en la pestaña <em>Variables</em>: <code>CHATMAN_URL</code> con el valor <code>${h(d.origen)}</code>, y <code>CHATMAN_SISTEMA</code> con el valor <code>${h(s.id)}</code>. Hasta que existan, el envío está apagado.</li>
<li>Si el repositorio es copia de un sistema hermano, ya trae el flujo «Ficha para Chatman»: ábrelo en <em>Actions</em> y dale a <em>Run workflow</em>. Si no, se copia de <code>cliente/ejemplos/chatman-ficha.yml</code>. Lo que hace es:<pre class="registro">python3 ficha_chatman.py --sistema ${h(s.id)} --repo . --enviar ${h(d.origen)}/ingesta --contexto</pre></li>
<li>Cuando llegue la primera ficha, <strong>${h(s.nombre)}</strong> aparece solo en Inicio y en Comparar, ya comparado con los demás.</li>
<li>Crea sus agentes en <a href="/agentes">Agentes</a>: cada uno con su propia llave.</li>
</ol>`;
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
<button>Crear y ver su llave</button>
</form>
<p class="tenue">El repositorio es obligatorio: de ahí sale la bitácora (cambios, pull requests, issues y despliegues). Debe ser público; si es privado, Chatman no lo puede leer.</p>
<p class="tenue">El identificador es corto, en minúsculas y <strong>no se puede cambiar después</strong>: es como lo nombran los agentes. Hasta ${MAX_SISTEMAS} sistemas activos.</p>
</details>`
    : `<p class="tenue">Sumar o archivar un sistema lo hace quien tiene rol de dueño.</p>`;
  return marco(
    "Sistemas",
    "/sistemas",
    `<h1>Negocios</h1>
<p class="entrada">Toca uno para ver su llave o cambiar sus datos.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${recien}
${activos.map((s) => tarjeta(d, s)).join("\n") || `<section class="tarjeta"><p>Todavía no hay negocios. Suma el primero aquí abajo.</p></section>`}
${crear}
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
