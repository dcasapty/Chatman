/** La pantalla de Avisos: qué te llega al teléfono, cómo se enciende y qué salió. */
import { CLASES_DE_AVISO, NOMBRE_DE_CLASE, type Aviso } from "./avisos";
import { h, haceCuanto, marco } from "./paginas";

function estadoDe(a: Aviso, configurado: boolean): string {
  if (a.enviado === "vencido") return `<span class="tenue">no se mandó (se quedó viejo)</span>`;
  if (a.enviado) return `<strong class="bien">enviado</strong>`;
  if (!configurado) return `<span class="tenue">sin mandar: falta configurar</span>`;
  if (a.intentos >= 3) return `<strong class="alerta">no se pudo mandar</strong>`;
  return a.intentos ? `<strong class="alerta">falló, se reintenta</strong>` : `<span class="tenue">por salir</span>`;
}

export function paginaAvisos(d: { configurado: boolean; apagadas: ReadonlySet<string>; ultimos: readonly Aviso[]; esDueno: boolean; ahora: Date; aviso?: string; error?: string }): string {
  const clases = CLASES_DE_AVISO.map((clase) => {
    const activo = !d.apagadas.has(clase);
    const boton = d.esDueno
      ? `<form method="post" action="/avisos/clase"><input type="hidden" name="clase" value="${clase}"><input type="hidden" name="activo" value="${activo ? "0" : "1"}"><button class="suave">${activo ? "Apagar" : "Encender"}</button></form>`
      : "";
    return `<li><span><strong class="${activo ? "bien" : "tenue"}">${activo ? "Encendido" : "Apagado"}</strong> · <strong>${h(NOMBRE_DE_CLASE[clase].titulo)}</strong><br><span class="tenue">${h(NOMBRE_DE_CLASE[clase].cuando)}</span></span>${boton}</li>`;
  }).join("");
  const estado = d.configurado
    ? `<p class="aviso bien">Los avisos salen por Telegram.</p>${d.esDueno ? `<form method="post" action="/avisos/probar"><button>Mandar un aviso de prueba</button></form>` : ""}`
    : `<p class="aviso">Todavía no hay a dónde mandarlos. Chatman ya anota lo que avisaría (abajo), pero no sale nada al teléfono.</p>
<details class="mas"><summary>Cómo se enciende</summary>
<ol class="pasos"><li>En Telegram, habla con <strong>@BotFather</strong>, escribe <code>/newbot</code> y sigue los pasos. Te da una clave del bot.</li>
<li>Escríbele cualquier mensaje a tu bot nuevo, para que pueda contestarte.</li>
<li>La clave del bot y el número de tu chat se guardan como secretos del Worker, <strong>nunca en un chat ni en un archivo</strong>: <code>TELEGRAM_TOKEN</code> y <code>TELEGRAM_CHAT_ID</code>. Los pasos exactos están en <code>docs/DESPLIEGUE.md</code>.</li>
<li>Vuelve aquí y usa «Mandar un aviso de prueba».</li></ol></details>`;
  return marco(
    "Avisos",
    "/ajustes",
    `<h1>Avisos al teléfono</h1>
<p class="entrada">Lo que no puede esperar a que abras el panel. Pocos y cortos: cada cosa se avisa una sola vez.</p>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}${d.aviso ? `<p class="aviso bien" role="status">${h(d.aviso)}</p>` : ""}
<section class="tarjeta"><h2>Estado</h2>${estado}</section>
<section class="tarjeta"><h2>Qué se avisa</h2><ul class="clases">${clases}</ul></section>
<section class="tarjeta"><h2>Los últimos avisos</h2>
${d.ultimos.length ? `<ul class="linea">${d.ultimos.map((a) => `<li><span class="tenue">${h(haceCuanto(a.creado, d.ahora))}</span><span>${a.ruta ? `<a href="${h(a.ruta)}">${h(a.texto)}</a>` : h(a.texto)}<br>${estadoDe(a, d.configurado)}</span></li>`).join("")}</ul>` : `<p class="tenue">Ninguno todavía.</p>`}
</section>
<details class="tarjeta nuevo"><summary>Lo que un aviso no hace</summary>
<ul><li>No trae el texto de lo que escribió un agente: solo el título del tema y un enlace al panel.</li>
<li>Los temas urgentes y las conexiones salen al momento; lo demás se revisa una vez por hora.</li>
<li>Si un aviso no pudo salir en un día, ya no se manda: llegaría tarde. Queda anotado aquí.</li></ul></details>`,
  );
}
