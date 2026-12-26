/** Que el agente empiece en el momento en que se le aprueba algo. */
import type { Agente } from "./chat";
import { avatar } from "./avatar";
import type { Despertador } from "./despertar";
import { filaQueSeAbre, h, haceCuanto, marco } from "./paginas";

/** Una frase sobre la última llamada, para el plan, lo aprobado y esta pantalla. */
export function comoVaLaLlamada(d: Despertador | undefined, ahora: Date): string {
  if (!d?.ultimo) return "";
  if (d.estado === "fallo") return `<span class="punto ambar" aria-hidden="true"></span> No se pudo despertar ${haceCuanto(d.ultimo, ahora)}: ${h(d.detalle)}`;
  return `<span class="punto verde" aria-hidden="true"></span> Lo desperté ${haceCuanto(d.ultimo, ahora)}${d.sesion ? ` · <a href="${h(d.sesion)}" target="_blank" rel="noopener noreferrer">Ver lo que hace</a>` : ""}`;
}

export function paginaDespertar(d: { agentes: readonly Agente[]; despertadores: readonly Despertador[]; ahora: Date; aviso?: string; error?: string; abierto?: number }): string {
  const activos = d.agentes.filter((a) => a.activo && a.oficio !== "lee");
  const fila = (a: Agente): string => {
    const suyo = d.despertadores.find((x) => x.agente_id === a.id);
    return filaQueSeAbre({
      id: `despertar-${a.id}`, cara: avatar(a.nombre, a), nombre: `<span class="quien">${h(a.nombre)}</span>`, abierta: d.abierto === a.id,
      apoyo: suyo ? comoVaLaLlamada(suyo, d.ahora).replace(/ · <a .*<\/a>/, "") || "Listo. Todavía no se le ha llamado" : "Empieza en su próxima hora",
      estado: suyo ? `<span class="chip ${suyo.estado === "fallo" ? "g-alta" : "e-comprobado"}">${suyo.estado === "fallo" ? "Revisar" : "Al momento"}</span>` : "",
      dentro: `${suyo ? `<p class="dato">${comoVaLaLlamada(suyo, d.ahora) || "Todavía no se le ha llamado."}</p>
<div class="botones"><form method="post" action="/despertar/ahora"><input type="hidden" name="agente" value="${a.id}"><button>Despertarlo ahora</button></form><form method="post" action="/despertar/quitar"><input type="hidden" name="agente" value="${a.id}"><button class="suave">Quitar</button></form></div>
<p class="tenue">Su llave termina en <code>${h(suyo.pista)}</code>. Para cambiarla, pega otra aquí abajo.</p>` : ""}
<form class="apilado" method="post" action="/despertar/guardar" autocomplete="off"><input type="hidden" name="agente" value="${a.id}">
<label>1. La dirección (Fire URL)<input name="direccion" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" required placeholder="https://api.anthropic.com/…/fire"></label>
<label>2. La llave (Token)<input name="llave" type="password" autocomplete="off" required placeholder="sk-ant-oat01-…"></label>
<button${suyo ? ' class="suave"' : ""}>${suyo ? "Cambiar" : "Guardar"}</button></form>`,
    });
  };
  return marco(
    "Despertar a los agentes",
    "/agentes",
    `<p class="volver"><a href="/agentes">← Agentes</a></p>
<h1>Que empiecen al momento</h1>
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}${d.aviso ? `<p class="aviso bien" role="status">${h(d.aviso)}</p>` : ""}
<p class="entrada">Cuando le dices que sí a un agente, Chatman lo despierta y empieza en ese instante. Se hace una sola vez por agente y solo sirve para los que son Claude. Los demás siguen en su hora de siempre.</p>
<section class="tarjeta"><h2>Cómo se consigue</h2>
<ol class="pasos"><li>Entra a <a href="https://claude.ai/code/routines" target="_blank" rel="noopener noreferrer">claude.ai/code/routines</a> <strong>con la cuenta de ese Claude</strong>.</li>
<li>Abre la tarea que llama a Chatman y toca <strong>Editar</strong>. Si la lista sale vacía, toca <strong>Mostrarlos</strong>: las que creó Claude salen escondidas.</li>
<li>En <strong>Activador</strong>, toca el <strong>+</strong> de la derecha y escoge <strong>API</strong>.</li>
<li>Copia la dirección, que empieza con https://api.anthropic.com, y pégala abajo, en su agente.</li>
<li>Toca <strong>Generar token</strong>, copia la llave y pégala también. Claude la muestra una sola vez.</li>
<li>Toca <strong>Guardar</strong> y luego <strong>Despertarlo ahora</strong>, para probar. «Ver lo que hace» se abre con la cuenta de ese Claude.</li></ol>
<p class="tenue">Esa llave solo sirve para arrancar esa tarea: no lee nada de esa cuenta. Aquí se guarda cifrada y no se vuelve a mostrar. Cada vez que despierta gasta del plan de ese Claude, como si lo abrieras tú.</p></section>
<section class="tarjeta"><h2>Tus agentes</h2>${activos.map(fila).join("\n") || "<p>Todavía no hay agentes.</p>"}</section>`,
  );
}
