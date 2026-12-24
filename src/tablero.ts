/**
 * Lo que Inicio enseña solo en pantalla ancha: las cifras de arriba, cuánto se movió cada negocio y el equipo a la vista.
 * En el celular no se dibuja (ahí la pantalla es corta y manda lo que hay que decidir).
 */
import { avatar } from "./avatar";
import { diaDePanama, type Agente } from "./chat";
import { h, haceCuanto } from "./paginas";
import type { Asistencia } from "./turno";
import type { CambioDeRepo, MovimientoDelDia } from "./repos";
import type { Sistema } from "./tipos";

export const DIAS_DEL_TABLERO = 14;

export interface Cifra {
  valor: string;
  nombre: string;
  a: string;
  /** Pide algo de la persona: va en naranja. */
  llama?: boolean;
}

/** Los días del tablero, del más viejo a hoy, en el calendario de Panamá. */
export function diasDelTablero(ahora: Date): string[] {
  return Array.from({ length: DIAS_DEL_TABLERO }, (_, i) => diaDePanama(new Date(ahora.getTime() - (DIAS_DEL_TABLERO - 1 - i) * 86400000)));
}

export function cifras(lista: readonly Cifra[]): string {
  return `<div class="pulso solo-escritorio" role="navigation" aria-label="De un vistazo">${lista
    .map((c) => `<a href="${h(c.a)}"${c.llama ? ' class="llama"' : ""}><strong>${h(c.valor)}</strong><span>${h(c.nombre)}</span></a>`)
    .join("")}</div>`;
}

const corto = (dia: string): string => `${Number(dia.slice(8))}/${Number(dia.slice(5, 7))}`;

/** Una gráfica pequeña por negocio, todas con la misma escala: así se comparan sin repartir colores. */
export function movimiento(sistemas: readonly Sistema[], filas: readonly MovimientoDelDia[], ahora: Date): string {
  const dias = diasDelTablero(ahora);
  const de = new Map(filas.map((f) => [`${f.sistema} ${f.dia}`, f.n]));
  const tope = Math.max(1, ...dias.flatMap((d) => sistemas.map((s) => de.get(`${s.id} ${d}`) ?? 0)));
  return `<section class="tarjeta movimiento solo-escritorio"><h2>Cuánto se ha trabajado en cada negocio</h2><p class="tenue">Cambios por día, últimos ${DIAS_DEL_TABLERO} días. Todas usan la misma escala.</p><div class="negocios-en-fila">${sistemas
    .map((s) => {
      const cuentas = dias.map((d) => de.get(`${s.id} ${d}`) ?? 0);
      const total = cuentas.reduce((a, b) => a + b, 0);
      return `<figure><figcaption><a href="/historial?sistema=${encodeURIComponent(s.id)}"><strong>${h(s.nombre)}</strong></a><span><b>${total}</b> ${total === 1 ? "cambio" : "cambios"} · hoy ${cuentas.at(-1)}</span></figcaption>
<div class="barras" role="img" aria-label="${h(s.nombre)}: ${h(dias.map((d, i) => `${corto(d)}, ${cuentas[i]}`).join("; "))}">${cuentas
        .map((n, i) => `<span class="dia-de-barra"><i class="b${Math.ceil((n / tope) * 20)}"></i><em>${corto(dias[i])}: ${n}</em></span>`)
        .join("")}</div><p class="eje" aria-hidden="true"><span>${corto(dias[0])}</span><span>hoy</span></p></figure>`;
    })
    .join("")}</div></section>`;
}

/** El equipo entero a la vista: quién está ahora mismo, quién vino hoy y quién falta. */
export function equipoALaVista(asistencia: readonly Asistencia[], cerca: (a: Agente) => boolean, ahora: Date): string {
  if (!asistencia.length) return "";
  const orden = (a: Asistencia): number => (cerca(a.agente) ? 0 : a.hoy ? 1 : a.falta ? 3 : 2);
  return `<section class="tarjeta tu-equipo solo-escritorio"><h2>Tu equipo</h2><ul class="presentes">${[...asistencia]
    .sort((a, b) => orden(a) - orden(b) || a.agente.nombre.localeCompare(b.agente.nombre))
    .map((a) => {
      const aqui = cerca(a.agente);
      const como = aqui ? '<span class="bien">Aquí ahora</span>' : a.hoy ? "Vino hoy" : a.falta ? `<span class="alerta">Falta hace ${a.falta} días</span>` : a.ultima ? `Vino ${h(haceCuanto(a.ultima, ahora))}` : "Todavía no viene";
      return `<li${aqui ? ' class="aqui"' : a.hoy ? ' class="hoy"' : ""}><a class="pieza" href="/chat?de=${encodeURIComponent(a.agente.nombre)}">${avatar(a.agente.nombre, a.agente, aqui ? "cerca" : "")}<strong>${h(a.agente.nombre)}</strong><small>${como}</small></a></li>`;
    })
    .join("")}</ul></section>`;
}

/** Las marcas de GitHub («[skip ci]», «(#184)») no le dicen nada a quien no programa. */
const sinMarcas = (titulo: string): string => titulo.replace(/\s*\[skip ci\]\s*/gi, " ").replace(/\s*\(#\d+\)\s*$/, "").trim() || titulo;

export function loUltimo(cambios: readonly CambioDeRepo[], sistemas: readonly Sistema[], ahora: Date): string {
  if (!cambios.length) return "";
  const nombre = (id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
  return `<section class="tarjeta lo-ultimo solo-escritorio"><h2>Lo último que se hizo</h2><ol>${cambios
    .map((c) => `<li><a class="pieza" href="/cambio?sistema=${encodeURIComponent(c.sistema)}&amp;commit=${encodeURIComponent(c.ref.slice(0, 12))}"><span>${h(sinMarcas(c.titulo))}</span><small>${h(nombre(c.sistema))} · ${h(haceCuanto(c.cuando, ahora))}</small></a></li>`)
    .join("")}</ol><p><a href="/historial">Ver todo el historial →</a></p></section>`;
}
