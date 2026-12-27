/** La pantalla de Avisos: qué te llega al teléfono, cómo se enciende y qué salió. */
import { CLASES_DE_AVISO, NOMBRE_DE_CLASE, type Aviso } from "./avisos";
import { h, haceCuanto, marco } from "./paginas";
import type { Aparato } from "./push";

function estadoDe(a: Aviso, configurado: boolean): string {
  if (a.enviado === "vencido") return `<span class="tenue">no se mandó (se quedó viejo)</span>`;
  if (a.enviado) return `<strong class="bien">enviado</strong>`;
  if (!configurado) return `<span class="tenue">sin mandar: no hay ningún aparato encendido</span>`;
  if (a.intentos >= 3) return `<strong class="alerta">no se pudo mandar</strong>`;
  return a.intentos ? `<strong class="alerta">falló, se reintenta</strong>` : `<span class="tenue">por salir</span>`;
}

export function paginaAvisos(d: { telegram: boolean; aparatos: readonly Aparato[]; llave: string; apagadas: ReadonlySet<string>; ultimos: readonly Aviso[]; esDueno: boolean; ahora: Date; aviso?: string; error?: string }): string {
  const clases = CLASES_DE_AVISO.map((clase) => {
    const activo = !d.apagadas.has(clase);
    const { titulo, cuando } = NOMBRE_DE_CLASE[clase];
    // Un interruptor: su posición dice cómo está, y tocarlo lo cambia. Quien no manda lo lee en palabras.
    const paso = d.esDueno
      ? `<form method="post" action="/avisos/clase"><input type="hidden" name="clase" value="${clase}"><input type="hidden" name="activo" value="${activo ? "0" : "1"}"><button class="paso" role="switch" aria-checked="${activo}" aria-label="${h(titulo)}"><i aria-hidden="true"></i></button></form>`
      : `<span class="chip ${activo ? "e-comprobado" : ""}">${activo ? "Encendido" : "Apagado"}</span>`;
    return `<li><span><strong>${h(titulo)}</strong><br><span class="tenue">${h(cuando)}</span></span>${paso}</li>`;
  }).join("");
  const configurado = d.telegram || d.aparatos.length > 0;
  const lista = d.aparatos
    .map((a) => `<li><span><strong>${h(a.aparato)}</strong><br><span class="tenue">encendido ${h(haceCuanto(a.creado, d.ahora))}</span></span>${d.esDueno ? `<form method="post" action="/avisos/quitar"><input type="hidden" name="id" value="${a.id}"><button class="suave">Quitar</button></form>` : ""}</li>`)
    .join("");
  const estado = d.esDueno
    ? `<div id="push" data-llave="${h(d.llave)}" data-aparatos="${h(d.aparatos.map((a) => a.huella).join(" "))}"><p class="tenue" role="status">Mirando si este aparato puede recibirlos…</p><button hidden>Encender en este aparato</button></div>
<noscript><p class="aviso">Para encenderlas hace falta permitir JavaScript en esta pantalla.</p></noscript>
${lista ? `<ul class="clases">${lista}</ul>` : ""}${configurado ? `<form method="post" action="/avisos/probar"><button class="suave">Mandar un aviso de prueba</button></form>` : ""}
<p class="tenue">El sonido lo pone tu teléfono, el mismo de sus demás notificaciones: una página web no puede traer el suyo.</p>
<script src="/avisos.js" defer></script>`
    : `<p class="tenue">Los avisos le llegan a quien tiene rol de dueño.</p>`;
  return marco(
    "Avisos",
    "/ajustes",
    `<h1>Avisos al teléfono</h1>
<p class="entrada">Lo que no puede esperar a que abras el panel. Pocos y cortos: cada cosa se avisa una sola vez.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}${d.aviso ? `<p class="aviso bien" role="status">${h(d.aviso)}</p>` : ""}
<section class="tarjeta"><h2>Dónde te llegan</h2>${estado}</section>
<section class="tarjeta"><h2>Qué se avisa</h2><ul class="clases">${clases}</ul></section>
<section class="tarjeta"><h2>Los últimos avisos</h2>
${d.ultimos.length ? `<ul class="linea">${d.ultimos.map((a) => `<li><span class="tenue">${h(haceCuanto(a.creado, d.ahora))}</span><span>${a.ruta ? `<a href="${h(a.ruta)}">${h(a.texto)}</a>` : h(a.texto)}<br>${estadoDe(a, configurado)}</span></li>`).join("")}</ul>` : `<p class="tenue">Ninguno todavía.</p>`}
</section>
<details class="tarjeta nuevo"><summary>Lo que un aviso no hace</summary>
<ul><li>No trae el texto de lo que escribió un agente: solo el título del tema y un enlace al panel.</li>
<li>Los mensajes, los temas urgentes, las menciones, las propuestas, tus tareas y las conexiones salen al momento; lo demás se revisa una vez por hora.</li>
<li>Si un aviso no pudo salir en un día, ya no se manda: llegaría tarde. Queda anotado aquí.</li></ul></details>`,
  );
}
