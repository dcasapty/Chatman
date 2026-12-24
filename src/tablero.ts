/**
 * El tablero de Inicio: las cifras de arriba, cuánto se movió cada negocio, el equipo a la vista y lo último que se hizo. Es el
 * mismo en el celular y en pantalla ancha; en el celular, más junto (la persona dueña lo echó de menos ahí).
 */
import { avatar } from "./avatar";
import { diaDePanama, type Agente } from "./chat";
import { h, haceCuanto } from "./paginas";
import type { Asistencia } from "./turno";
import type { CambioDeRepo, MovimientoDelDia } from "./repos";
import type { Sistema } from "./tipos";

export const DIAS_DEL_TABLERO = 14;

export const diasDeLaSemana = (ahora: Date): string[] => diasDelTablero(ahora).slice(-7);

/** Qué días vino cada agente y cuánto escribió, para dibujar su semana. */
export interface SemanaDelEquipo {
  vinieron: ReadonlyArray<{ agente_id: number; dia: string }>;
  escritos: ReadonlyArray<{ autor: string; dia: string; n: number }>;
}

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
  return `<div class="pulso" role="navigation" aria-label="De un vistazo">${lista
    .map((c) => `<a href="${h(c.a)}"${c.llama ? ' class="llama"' : ""}><strong>${h(c.valor)}</strong><span>${h(c.nombre)}</span></a>`)
    .join("")}</div>`;
}

const corto = (dia: string): string => `${Number(dia.slice(8))}/${Number(dia.slice(5, 7))}`;

/** Una gráfica pequeña por negocio, todas con la misma escala: así se comparan sin repartir colores. */
export function movimiento(sistemas: readonly Sistema[], filas: readonly MovimientoDelDia[], ahora: Date): string {
  const dias = diasDelTablero(ahora);
  const de = new Map(filas.map((f) => [`${f.sistema} ${f.dia}`, f.n]));
  const tope = Math.max(1, ...dias.flatMap((d) => sistemas.map((s) => de.get(`${s.id} ${d}`) ?? 0)));
  return `<section class="tarjeta movimiento"><h2>Cuánto se ha trabajado en cada negocio</h2><p class="tenue">Cambios por día, últimos ${DIAS_DEL_TABLERO} días. Todas usan la misma escala.</p><div class="negocios-en-fila">${sistemas
    .map((s) => {
      const cuentas = dias.map((d) => de.get(`${s.id} ${d}`) ?? 0);
      const total = cuentas.reduce((a, b) => a + b, 0);
      return `<figure><figcaption><a href="/historial?sistema=${encodeURIComponent(s.id)}"><strong>${h(s.nombre)}</strong></a><span><b>${total}</b> ${total === 1 ? "cambio" : "cambios"}</span><span>hoy ${cuentas.at(-1)}</span></figcaption>
<div class="barras" role="img" aria-label="${h(s.nombre)}: ${h(dias.map((d, i) => `${corto(d)}, ${cuentas[i]}`).join("; "))}">${cuentas
        .map((n, i) => `<span class="dia-de-barra"><i class="b${Math.ceil((n / tope) * 20)}"></i><em>${corto(dias[i])}: ${n}</em></span>`)
        .join("")}</div><p class="eje" aria-hidden="true"><span>${corto(dias[0])}</span><span>hoy</span></p></figure>`;
    })
    .join("")}</div></section>`;
}

const INICIAL = ["D", "L", "M", "M", "J", "V", "S"] as const;
const NOMBRE_DEL_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
const diaDeLaSemana = (dia: string): number => new Date(`${dia}T12:00:00Z`).getUTCDay();

/** La semana dibujada: un círculo por día, más grande cuanto más escribió. Así se ve de un golpe quién viene seguido y quién no. */
export function semanaDelEquipo(agentes: readonly Agente[], s: SemanaDelEquipo, ahora: Date): string {
  const dias = diasDeLaSemana(ahora);
  const escritos = new Map(s.escritos.map((e) => [JSON.stringify([e.autor, e.dia]), e.n]));
  const vino = new Set(s.vinieron.map((v) => `${v.agente_id} ${v.dia}`));
  const de = (a: Agente, dia: string): number => escritos.get(JSON.stringify([a.nombre, dia])) ?? 0;
  const tope = Math.max(1, ...agentes.flatMap((a) => dias.map((d) => de(a, d))));
  return `<h3>La semana de cada uno</h3><table class="semana"><thead><tr><th scope="col">Agente</th>${dias
    .map((d, i) => `<th scope="col" aria-label="${i === 6 ? "hoy" : NOMBRE_DEL_DIA[diaDeLaSemana(d)]}">${i === 6 ? "hoy" : INICIAL[diaDeLaSemana(d)]}</th>`)
    .join("")}</tr></thead><tbody>${agentes
    .map(
      (a) =>
        `<tr><th scope="row">${h(a.nombre)}</th>${dias
          .map((d) => {
            const n = de(a, d);
            if (n) return `<td><b class="t${Math.ceil(Math.sqrt(n / tope) * 4)}">${n}</b></td>`;
            return vino.has(`${a.id} ${d}`) ? '<td><i class="leyo" role="img" aria-label="Vino a leer"></i></td>' : '<td><i role="img" aria-label="No vino"></i></td>';
          })
          .join("")}</tr>`,
    )
    .join("")}</tbody></table><p class="tenue">El número son los mensajes que escribió ese día. Un aro: vino a leer. Un punto: no vino.</p>`;
}

/** El equipo entero a la vista: quién está ahora mismo, quién vino hoy y quién falta. */
export function equipoALaVista(asistencia: readonly Asistencia[], cerca: (a: Agente) => boolean, ahora: Date, semana?: SemanaDelEquipo): string {
  if (!asistencia.length) return "";
  const orden = (a: Asistencia): number => (cerca(a.agente) ? 0 : a.hoy ? 1 : a.falta ? 3 : 2);
  return `<section class="tarjeta tu-equipo"><h2>Tu equipo</h2><ul class="presentes">${[...asistencia]
    .sort((a, b) => orden(a) - orden(b) || a.agente.nombre.localeCompare(b.agente.nombre))
    .map((a) => {
      const aqui = cerca(a.agente);
      const como = aqui ? '<span class="bien">Aquí ahora</span>' : a.hoy ? "Vino hoy" : a.falta ? `<span class="alerta">Falta hace ${a.falta} días</span>` : a.ultima ? `Vino ${h(haceCuanto(a.ultima, ahora))}` : "Todavía no viene";
      return `<li${aqui ? ' class="aqui"' : a.hoy ? ' class="hoy"' : ""}><a class="pieza" href="/chat?de=${encodeURIComponent(a.agente.nombre)}">${avatar(a.agente.nombre, a.agente, aqui ? "cerca" : "")}<strong>${h(a.agente.nombre)}</strong><small>${como}</small></a></li>`;
    })
    .join("")}</ul>${semana ? semanaDelEquipo([...asistencia].sort((a, b) => orden(a) - orden(b) || a.agente.nombre.localeCompare(b.agente.nombre)).map((a) => a.agente), semana, ahora) : ""}</section>`;
}

/** Las marcas de GitHub («[skip ci]», «(#184)») no le dicen nada a quien no programa. */
const sinMarcas = (titulo: string): string => titulo.replace(/\s*\[skip ci\]\s*/gi, " ").replace(/\s*\(#\d+\)\s*$/, "").trim() || titulo;

export function loUltimo(cambios: readonly CambioDeRepo[], sistemas: readonly Sistema[], ahora: Date): string {
  if (!cambios.length) return "";
  const nombre = (id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
  return `<section class="tarjeta lo-ultimo"><h2>Lo último que se hizo</h2><ol>${cambios
    .map((c) => `<li><a class="pieza" href="/cambio?sistema=${encodeURIComponent(c.sistema)}&amp;commit=${encodeURIComponent(c.ref.slice(0, 12))}"><span>${h(sinMarcas(c.titulo))}</span><small>${h(nombre(c.sistema))} · ${h(haceCuanto(c.cuando, ahora))}</small></a></li>`)
    .join("")}</ol><p><a href="/historial">Ver todo el historial →</a></p></section>`;
}
