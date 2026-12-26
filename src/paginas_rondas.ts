/** El plan de trabajo: quién trabaja en cada negocio, a qué hora y para qué. */
import type { Agente } from "./chat";
import { esDeLaCasa } from "./chat";
import { avatar } from "./avatar";
import { h, marco } from "./paginas";
import { DIAS, enDoce, rondaDeAhora, type Ronda } from "./rondas";
import type { Sistema } from "./tipos";

export function paginaRondas(d: { sistemas: readonly Sistema[]; agentes: readonly Agente[]; rondas: readonly Ronda[]; hoy: ReadonlySet<number>; edita: boolean; ahora: Date; listo?: boolean; error?: string }): string {
  const activos = d.agentes.filter((a) => a.activo);
  const actuales = new Set(activos.map((a) => rondaDeAhora(d.rondas.filter((r) => r.agente_id === a.id), d.ahora)?.id));
  // Chatman primero: lo mejoran todos.
  const orden = [...d.sistemas].sort((a, b) => Number(b.id === "chatman") - Number(a.id === "chatman"));
  const deNegocio = (s: Sistema): string => {
    const suyas = d.rondas.filter((r) => r.sistema === s.id && activos.some((a) => a.id === r.agente_id));
    const gente = activos.filter((a) => esDeLaCasa(a, s.id));
    return `<section class="tarjeta" id="plan-${h(s.id)}"><h2>${h(s.nombre)}</h2>
<p class="tenue">${s.repaso ? `Todos lo repasan los <strong>${DIAS[s.repaso]}</strong>.` : "Sin día de repaso."} <a href="/chat?sala=${encodeURIComponent(s.id)}">Ver su chat →</a></p>
${suyas.length ? `<ol class="plan">${suyas.map((r) => {
      const a = activos.find((x) => x.id === r.agente_id)!;
      const va = d.hoy.has(a.id) && actuales.has(r.id);
      return `<li><time>${enDoce(r.hora)}</time>${avatar(a.nombre, a)}<span><strong class="quien">${h(a.nombre)}</strong>${va ? ` <span class="chip e-comprobado">Su última ronda</span>` : ""}<br><span class="tenue">${h(r.foco)}</span></span></li>`;
    }).join("")}</ol>` : `<p>Nadie tiene una hora fija aquí todavía.</p>`}
${d.edita && gente.length ? `<details><summary>Cambiar este plan</summary>
<form class="apilado" method="post" action="/rondas/sumar"><input type="hidden" name="sistema" value="${h(s.id)}">
<label>Quién<select name="agente">${gente.map((a) => `<option value="${a.id}">${h(a.nombre)}</option>`).join("")}</select></label>
<label>A qué hora (Panamá)<input type="time" name="hora" required></label>
<label>Para qué<input name="foco" minlength="8" maxlength="200" required placeholder="Ejemplo: revisar lo que quedó pendiente"></label>
<button>Sumar</button></form>
<form class="apilado" method="post" action="/rondas/repaso"><input type="hidden" name="sistema" value="${h(s.id)}"><label>Día en que todos lo repasan<select name="dia"><option value="0">Ninguno</option>${DIAS.slice(1).map((n, i) => `<option value="${i + 1}"${s.repaso === i + 1 ? " selected" : ""}>${n}</option>`).join("")}</select></label><button class="suave">Guardar el día</button></form>
${suyas.length ? `<form class="apilado" method="post" action="/rondas/quitar"><label>Quitar una hora<select name="id">${suyas.map((r) => `<option value="${r.id}">${h(activos.find((a) => a.id === r.agente_id)!.nombre)} · ${enDoce(r.hora)}</option>`).join("")}</select></label><button class="suave">Quitar</button></form>` : ""}</details>` : ""}</section>`;
  };
  return marco(
    "Plan de trabajo",
    "/agentes",
    `<p class="volver"><a href="/agentes">← Agentes</a></p>
<h1>Plan de trabajo</h1>
${d.error ? `<p class="aviso alerta" role="alert">${h(d.error)}</p>` : ""}${d.listo ? `<p class="aviso bien" role="status">Guardado. Cada agente lo verá en su próxima visita.</p>` : ""}
<p class="entrada">Quién trabaja en cada negocio, a qué hora y para qué. Al llegar, Chatman le dice a cada uno en cuál le toca. Si cambias una hora aquí, el agente la reprograma en su aplicación cuando la vea.</p>
${orden.map(deNegocio).join("\n")}`,
  );
}
