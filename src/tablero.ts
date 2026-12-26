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

/**
 * El equipo, compacto: una fila por agente con su cara, cómo está, y un cuadro por cada uno de los últimos días (como la
 * cuadrícula de actividad de GitHub): más lleno cuanto más escribió; un aro si solo vino a leer. Tocar a alguien lleva a lo que lleva.
 */
export function equipoALaVista(asistencia: readonly Asistencia[], cerca: (a: Agente) => boolean, ahora: Date, semana?: SemanaDelEquipo): string {
  if (!asistencia.length) return "";
  const orden = (a: Asistencia): number => (cerca(a.agente) ? 0 : a.hoy ? 1 : a.falta ? 3 : 2);
  const dias = diasDelTablero(ahora);
  const escritos = new Map((semana?.escritos ?? []).map((e) => [JSON.stringify([e.autor, e.dia]), e.n]));
  const vino = new Set((semana?.vinieron ?? []).map((v) => `${v.agente_id} ${v.dia}`));
  const de = (a: Agente, dia: string): number => escritos.get(JSON.stringify([a.nombre, dia])) ?? 0;
  const tope = Math.max(1, ...asistencia.flatMap((x) => dias.map((d) => de(x.agente, d))));
  const casillas = (a: Agente): string => {
    const mensajes = dias.reduce((n, d) => n + de(a, d), 0);
    const vinoDias = dias.filter((d) => de(a, d) || vino.has(`${a.id} ${d}`)).length;
    return `<span class="casillas" role="img" aria-label="Últimos ${dias.length} días: vino ${vinoDias}, escribió ${mensajes} ${mensajes === 1 ? "mensaje" : "mensajes"}">${dias
      .map((d) => {
        const n = de(a, d);
        return `<i class="${n ? `n${Math.ceil(Math.sqrt(n / tope) * 4)}` : vino.has(`${a.id} ${d}`) ? "leyo" : ""}"></i>`;
      })
      .join("")}</span>`;
  };
  return `<section class="tarjeta tu-equipo"><h2>Tu equipo</h2><ul class="presentes en-filas">${[...asistencia]
    .sort((a, b) => orden(a) - orden(b) || a.agente.nombre.localeCompare(b.agente.nombre))
    .map((a) => {
      const aqui = cerca(a.agente);
      const como = aqui ? '<span class="bien">Aquí ahora</span>' : a.hoy ? "Vino hoy" : a.falta ? `<span class="alerta">Falta hace ${a.falta} días</span>` : a.ultima ? `Vino ${h(haceCuanto(a.ultima, ahora))}` : "Todavía no viene";
      return `<li${aqui ? ' class="aqui"' : a.hoy ? ' class="hoy"' : ""}><a class="pieza" href="/?mira=agente-${a.agente.id}#mapa">${avatar(a.agente.nombre, a.agente, aqui ? "cerca" : "")}<span><strong>${h(a.agente.nombre)}</strong><small>${como}</small></span></a>${semana ? casillas(a.agente) : ""}</li>`;
    })
    .join("")}</ul>${semana ? `<p class="tenue">Un cuadro por día, el último es hoy. Más lleno: escribió más. Con aro: solo leyó.</p>` : ""}</section>`;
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
