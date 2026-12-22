/** La pantalla de Versiones: qué hay en vivo, qué espera despliegue y quién va atrás. */
import { h, haceCuanto, marco } from "./paginas";
import type { Sistema } from "./tipos";
import type { Suceso, VersionDeSistema } from "./versiones";

const corto = (commit: string): string => `<code>${h(commit.slice(0, 8) || "desconocido")}</code>`;

function signo(n: number, uno: string, varios: string): string {
  return n ? `${n > 0 ? "+" : "−"}${Math.abs(n)} ${Math.abs(n) === 1 ? uno : varios}` : "";
}

function titular(v: VersionDeSistema, ahora: Date): string {
  if (v.estado === "sin_ficha") return `<p class="estado-version tenue">Todavía no ha mandado su ficha.</p>`;
  if (v.estado === "al_dia") return `<p class="estado-version bien">Lo último que mandó ya está en vivo.</p>`;
  if (v.estado === "por_desplegar") {
    const cuantas = v.fichasEnEspera > 1 ? `${v.fichasEnEspera} cambios` : "Un cambio";
    const desde = v.esperaDesde ? ` desde ${h(haceCuanto(v.esperaDesde, ahora))}` : "";
    return `<p class="estado-version alerta">${cuantas} sin desplegar${desde}.</p>`;
  }
  return `<p class="estado-version tenue">No se sabe qué hay en vivo: ${v.sistema.salud_url ? "el sistema no respondió con su versión" : "este sistema no tiene dirección de salud"}.</p>`;
}

function tarjeta(v: VersionDeSistema, nombreDe: (id: string) => string, ahora: Date): string {
  const salud: string[] = [];
  if (v.saludEstado && v.saludEstado !== "ok") salud.push(`responde «${h(v.saludEstado)}»`);
  if (v.baseAlDia) salud.push(v.baseAlDia === "true" ? "base al día" : "<strong>base sin actualizar</strong>");
  if (v.humo) salud.push(v.humo === "ok" ? "prueba de humo bien" : `<strong>prueba de humo: ${h(v.humo)}</strong>`);
  const vivo = v.vivo
    ? `<p class="dato"><span class="rotulo">En vivo</span>${corto(v.vivo)}${v.vivoDesde ? ` · visto por primera vez ${h(haceCuanto(v.vivoDesde, ahora))}` : ""}${salud.length ? ` · ${salud.join(" · ")}` : ""}</p>`
    : v.estado === "sin_ficha" ? "" : `<p class="dato"><span class="rotulo">En vivo</span>sin dato${v.saludLeida ? ` <span class="tenue">(se intentó ${h(haceCuanto(v.saludLeida, ahora))})</span>` : ""}</p>`;
  const principal = v.principal
    ? `<p class="dato"><span class="rotulo">Recibido</span>${corto(v.principal)} · rama <code>${h(v.rama || "desconocida")}</code> · llegó ${h(haceCuanto(v.fichaLlego, ahora))}</p>`
    : "";
  const atrasos = v.atrasos.length
    ? `<details class="mas"><summary><strong class="alerta">${v.atrasos.length}</strong> ${v.atrasos.length === 1 ? "módulo va" : "módulos van"} atrás de una hermana</summary>
<ul class="atrasos">${v.atrasos
        .slice(0, 80)
        .map((a) => `<li><a href="/elemento?tipo=modulo&amp;nombre=${encodeURIComponent(a.modulo)}">${h(a.modulo)}</a><span class="tenue">aquí ${h(a.aqui || "sin versión")} → ${h(a.mayor)} en ${h(a.quienes.map(nombreDe).join(", "))}</span></li>`)
        .join("")}</ul>${v.atrasos.length > 80 ? `<p class="tenue">Son ${v.atrasos.length}; se muestran 80. El resto está en la <a href="/matriz?estado=atrasada&amp;sistema=${encodeURIComponent(v.sistema.id)}">Matriz</a>.</p>` : ""}</details>`
    : v.estado === "sin_ficha" ? "" : `<p class="dato"><span class="punto verde" aria-hidden="true"></span>Ningún módulo va atrás de sus hermanas.</p>`;
  return `<section class="tarjeta">
<h2>${h(v.sistema.nombre)}</h2>
${titular(v, ahora)}
${vivo}
${principal}
${atrasos}
</section>`;
}

function suceso(s: Suceso, nombreDe: (id: string) => string, ahora: Date): string {
  const cambio = s.cambio ? [signo(s.cambio.modulos, "módulo", "módulos"), signo(s.cambio.herramientas, "herramienta", "herramientas"), signo(s.cambio.pruebas, "archivo de prueba", "archivos de prueba")].filter(Boolean).join(", ") : "";
  const que = s.clase === "despliegue" ? `<strong class="bien">Se desplegó</strong> ${corto(s.commit)}` : `Mandó su ficha con ${corto(s.commit)}${cambio ? ` <span class="tenue">(${h(cambio)})</span>` : ""}`;
  return `<li><span class="tenue">${h(haceCuanto(s.cuando, ahora))}</span><span><strong>${h(nombreDe(s.sistema))}</strong> · ${que}</span></li>`;
}

export function paginaVersiones(d: { versiones: readonly VersionDeSistema[]; sucesos: readonly Suceso[]; hayMas: boolean; sistemas: readonly Sistema[]; ahora: Date }): string {
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const esperan = d.versiones.filter((v) => v.estado === "por_desplegar").length;
  const atras = d.versiones.filter((v) => v.atrasos.length).length;
  const cuerpo = d.versiones.length
    ? `<p class="tarjeta franja"><span class="${esperan ? "alerta" : ""}"><strong>${esperan}</strong> con cambios sin desplegar</span><span class="${atras ? "alerta" : ""}"><strong>${atras}</strong> con módulos atrás</span><span><strong>${d.versiones.filter((v) => v.estado === "al_dia").length}</strong> al día</span></p>
<div class="rejilla">${d.versiones.map((v) => tarjeta(v, nombreDe, d.ahora)).join("\n")}</div>
<section class="tarjeta">
<h2>Lo que fue pasando</h2>
${d.sucesos.length ? `<ul class="linea">${d.sucesos.map((s) => suceso(s, nombreDe, d.ahora)).join("")}</ul>${d.hayMas ? `<p class="tenue">Hay más: aquí salen los 60 más recientes.</p>` : ""}` : `<p class="tenue">Nada todavía. Aparece cuando un sistema manda su ficha o Chatman ve un despliegue.</p>`}
</section>`
    : `<section class="tarjeta"><p>Todavía no hay sistemas.</p><a class="boton" href="/sistemas">Sumar un sistema</a></section>`;
  return marco(
    "Versiones",
    "/versiones",
    `<h1>¿Qué hay en vivo y qué espera?</h1>
<p class="entrada">Por cada sistema: lo que está en vivo, lo último que mandó y los módulos en que va atrás de sus hermanas.</p>
${cuerpo}
<details class="tarjeta nuevo"><summary>Cómo leer esta pantalla</summary>
<ul><li><strong>En vivo</strong> lo dice el propio sistema; Chatman le pregunta una vez por hora. «Visto por primera vez» es cuándo Chatman lo notó, no la hora exacta del despliegue.</li>
<li><strong>Recibido</strong> es el último cambio que mandó su ficha, y de qué rama salió. Lo normal es que sea la principal (<code>main</code>).</li>
<li><strong>Va atrás</strong> quiere decir que una hermana tiene ese mismo módulo con un número de versión mayor. Que vaya atrás no obliga a traerlo: lo decides tú.</li>
<li>Chatman <strong>no ve</strong> las ramas que aún no se unen ni despliega nada: solo muestra.</li></ul>
</details>`,
  );
}
