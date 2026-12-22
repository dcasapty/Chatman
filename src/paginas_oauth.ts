/** Las pantallas del inicio de sesión de un agente: la persona dueña aprueba (o no) y elige con qué agente entra. */
import type { Agente } from "./chat";
import type { ClienteOAuth } from "./oauth";
import { h, marco } from "./paginas";
import type { Sistema } from "./tipos";

const OFICIO: Record<string, string> = { programa: "programa: lee y escribe todo", opera: "opera: pregunta, reporta y confirma", lee: "solo lee" };

/** Los datos del pedido, que el formulario devuelve tal cual (se vuelven a comprobar al recibirlos). */
export interface Pedido {
  client_id: string;
  redirect_uri: string;
  state: string;
  code_challenge: string;
}

function ocultos(p: Pedido): string {
  return (Object.entries(p) as Array<[string, string]>).map(([k, v]) => `<input type="hidden" name="${k}" value="${h(v)}">`).join("");
}

export function paginaAutorizar(d: { cliente: ClienteOAuth; pedido: Pedido; agentes: readonly Agente[]; sistemas: readonly Sistema[]; error?: string }): string {
  const sitio = new URL(d.pedido.redirect_uri).host;
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const lista = d.agentes
    .map(
      (a, i) => `<label class="eleccion"><input type="radio" name="agente" value="${a.id}" required${d.agentes.length === 1 && i === 0 ? " checked" : ""}>
<span><strong>${h(a.nombre)}</strong><br><span class="tenue">${a.sistema ? h(nombreDe(a.sistema)) : "Sin sistema"} · ${h(OFICIO[a.oficio] ?? a.oficio)}</span></span></label>`,
    )
    .join("\n");
  return marco(
    "Conectar una aplicación",
    "",
    `<section class="tarjeta angosta">
<h1>¿Dejas entrar a esta aplicación?</h1>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
<p><strong>${h(d.cliente.nombre)}</strong> quiere conectarse a Chatman.</p>
<p class="tenue">Al aprobar, volverás a <code>${h(sitio)}</code>. El nombre lo escribe la propia aplicación: fíate de esa dirección, no del nombre.</p>
<p class="aviso">Aprueba solo si <strong>tú</strong> acabas de pedir esta conexión. Si llegaste aquí por un enlace que te mandaron, di que no.</p>
${
  d.agentes.length
    ? `<form class="apilado" method="post" action="/oauth/autorizar">
${ocultos(d.pedido)}
<div><h2>¿Con qué agente entra?</h2>
<p class="tenue">La aplicación firma con ese nombre y puede hacer lo mismo que él. No recibe ninguna llave.</p></div>
<div class="elegir">${lista}</div>
<div class="botones"><button name="decision" value="si">Aprobar</button><button class="suave" name="decision" value="no" formnovalidate>No dejar entrar</button></div>
</form>`
    : `<p>Todavía no hay ningún agente con acceso. Crea uno en <a href="/agentes">Agentes</a> y vuelve a conectar desde la aplicación.</p>
<form method="post" action="/oauth/autorizar">${ocultos(d.pedido)}<button class="suave" name="decision" value="no">No dejar entrar</button></form>`
}
</section>`,
    false,
  );
}

/** Un mensaje del inicio de sesión que no puede volver a la aplicación (porque no se sabe si es de fiar). */
export function paginaDeOAuth(titulo: string, mensaje: string): string {
  return marco(titulo, "", `<section class="tarjeta angosta"><h1>${h(titulo)}</h1><p>${h(mensaje)}</p><p><a href="/">Ir al panel</a></p></section>`, false);
}

/**
 * La vuelta a la aplicación. No es una redirección: el navegador bloquea las que siguen a un formulario y salen del
 * propio sitio; una página que avanza sola no tiene ese problema y además le confirma a la persona lo que pasó.
 */
export function paginaDeVuelta(titulo: string, mensaje: string, destino: string): string {
  return marco(
    titulo,
    "",
    `<section class="tarjeta angosta"><h1>${h(titulo)}</h1><p>${h(mensaje)}</p><p><a class="boton" href="${h(destino)}">Volver a la aplicación</a></p></section>`,
    false,
  ).replace("<title>", `<meta http-equiv="refresh" content="1;url=${h(destino)}">\n<title>`);
}
