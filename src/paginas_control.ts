/** La pantalla de Control: si los agentes preguntan antes de tocar, y si hay respaldo. */
import type { Agente } from "./chat";
import { h, haceCuanto, marco } from "./paginas";
import type { FilaDeRespaldo } from "./respaldo";
import type { Sistema } from "./tipos";
import type { CambioDePieza, UsoDeAgente, UsoDeSistema } from "./uso";

const QUE: Record<CambioDePieza["que"], string> = { nueva: "pieza nueva", cambio: "cambió", quitada: "se quitó" };
export const MAX_SIN_PREGUNTAR = 20;

export interface DatosDeControl {
  sistemas: readonly Sistema[];
  conFicha: ReadonlySet<string>;
  dias: number;
  uso: readonly UsoDeSistema[];
  agentes: readonly Agente[];
  porAgente: readonly UsoDeAgente[];
  sinPreguntar: readonly CambioDePieza[];
  respaldos: readonly FilaDeRespaldo[];
  hayDeposito: boolean;
  ahora: Date;
}

function tamano(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function paginaControl(d: DatosDeControl): string {
  const nombre = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const usoDe = (id: string): Pick<UsoDeSistema, "cambios" | "preguntados" | "consultas"> => d.uso.find((x) => x.sistema === id) ?? { cambios: 0, preguntados: 0, consultas: 0 };
  // Los que no tienen nada que contar no pesan lo mismo que los demás: van juntos, en un renglón.
  const sinReporte = d.sistemas.filter((s) => !d.conFicha.has(s.id) && !usoDe(s.id).consultas);
  const callados = d.sistemas.filter((s) => d.conFicha.has(s.id) && !usoDe(s.id).cambios && !usoDe(s.id).consultas);
  const juntos = (ss: readonly Sistema[], que: string): string => (ss.length ? `<p class="tenue">${que}: ${h(ss.map((s) => s.nombre).join(", "))}.</p>` : "");
  const tarjetas = d.sistemas
    .filter((s) => !sinReporte.includes(s) && !callados.includes(s))
    .map((s) => {
      const u = usoDe(s.id);
      const sin = u.cambios - u.preguntados;
      const frase = !d.conFicha.has(s.id)
        ? `<p class="tenue">Todavía no ha mandado su ficha: no se puede saber.</p>`
        : !u.cambios
          ? `<p class="tenue">No se vieron cambios en estos ${d.dias} días.</p>`
          : `<p><strong class="${sin ? "alerta" : "bien"}">${u.preguntados} de ${u.cambios}</strong> cambios con pregunta antes</p>`;
      return `<section class="tarjeta"><h2>${h(s.nombre)}</h2>${frase}<p class="tenue">${u.consultas} ${u.consultas === 1 ? "consulta" : "consultas"} de sus agentes</p></section>`;
    })
    .join("");
  const activos = d.agentes.filter((a) => a.activo && a.oficio === "programa");
  const gente = activos
    .map((a) => ({ a, u: d.porAgente.find((x) => x.agente === a.nombre) }))
    .sort((x, y) => (x.u?.consultas ?? 0) - (y.u?.consultas ?? 0))
    .map(({ a, u }) => `<li><span><strong class="quien">${h(a.nombre)}</strong> <span class="tenue">· ${h(nombre(a.sistema))}</span><br>${u ? `<span class="tenue">${u.consultas} ${u.consultas === 1 ? "consulta" : "consultas"} · la última ${haceCuanto(u.ultima, d.ahora)}</span>` : `<strong class="alerta">no ha preguntado nada</strong>`}</span></li>`)
    .join("");
  const cambios = d.sinPreguntar
    .slice(0, MAX_SIN_PREGUNTAR)
    .map((c) => `<li><span class="tenue">${haceCuanto(c.cuando, d.ahora)}</span><span><code>${h(c.nombre)}</code> · ${h(nombre(c.sistema))} · ${QUE[c.que]}</span></li>`)
    .join("");
  const bueno = d.respaldos.find((r) => r.estado === "completo");
  const ultimo = d.respaldos[0];
  const viejo = !bueno || Date.parse(`${bueno.dia}T23:59:59Z`) < d.ahora.getTime() - 2 * 86400000;
  const respaldo = !d.hayDeposito
    ? `<p class="aviso">No hay depósito de archivos configurado, así que no se está haciendo respaldo.</p>`
    : `${bueno ? `<p><strong class="${viejo ? "alerta" : "bien"}">El último completo es del ${h(bueno.dia)}</strong></p><p class="tenue">${bueno.filas} filas · ${tamano(bueno.bytes)}</p>` : `<p><strong class="alerta">Todavía no hay ninguno completo.</strong></p>`}
${bueno?.detalle ? `<p class="aviso">${h(bueno.detalle)}</p>` : ""}${ultimo?.estado === "fallo" ? `<p class="aviso">El del ${h(ultimo.dia)} falló: ${h(ultimo.detalle)}. Se reintenta cada hora.</p>` : ""}`;
  return marco(
    "Control",
    "/ajustes",
    `<h1>Uso y respaldo</h1>
<p class="entrada">Quién preguntó antes de tocar algo, en los últimos ${d.dias} días, y cómo va la copia diaria.</p>
${tarjetas ? `<div class="rejilla">${tarjetas}</div>` : ""}
${juntos(callados, `Sin cambios ni consultas en estos ${d.dias} días`)}${juntos(sinReporte, "Todavía no han mandado su ficha: no se puede saber")}
<section class="tarjeta"><h2>Cambiaron sin preguntar</h2>
${cambios ? `<ul class="linea">${cambios}</ul>${d.sinPreguntar.length > MAX_SIN_PREGUNTAR ? `<p class="tenue">Hay más: se muestran los ${MAX_SIN_PREGUNTAR} últimos.</p>` : ""}` : `<p class="tenue">Ninguno.</p>`}</section>
<section class="tarjeta"><h2>Quién pregunta</h2>${gente ? `<ul class="clases">${gente}</ul>` : `<p class="tenue">Todavía no hay agentes que programen.</p>`}</section>
<section class="tarjeta"><h2>Respaldo</h2>${respaldo}<p class="tenue">Uno por día, con el chat, la memoria, los agentes y las personas. No incluye las capturas ni los videos.</p></section>
<details class="tarjeta nuevo"><summary>Cómo leer estos números</summary>
<ul><li>Que un agente haya preguntado no prueba que hiciera caso a la respuesta.</li>
<li>Un cambio sin pregunta no es una falla: puede ser algo pequeño, o hecho por una persona.</li>
<li>Se cuenta por pieza y por sistema: vale que preguntara cualquier agente de ese sistema en los 14 días anteriores.</li></ul></details>`,
  );
}
