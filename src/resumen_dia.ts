/**
 * El resumen diario para la persona dueña (auditoría de Chatman, etapa 5): qué se cerró hoy, qué espera por ella, qué se
 * atascó y qué agente no pudo conectarse. Lo arma el CÓDIGO con lo que ya está en la base: no llama a ningún modelo, así
 * sale aunque Alfred esté apagado o sin llave. Corto, para leerlo en el celular; nada se corta en silencio: cada lista
 * dice «y N más». No conoce Cloudflare: recibe la casa y se prueba con `node:sqlite`.
 */
import { DIAS_QUIETO, DIAS_SIN_COMPROBAR, type Bibliotecario } from "./alfred_casa";
import type { Salud } from "./almacen";
import { estadoVisible, type Chat, type Hilo } from "./chat";
import type { Despertador } from "./despertar";
import type { Encargo } from "./encargos";
import type { Propuesta } from "./propuestas";

/** Cuántas cosas de cada lista van con nombre; el resto se cuenta. */
export const A_LA_VISTA = 4;
/** El texto del resumen cabe en una pantalla de celular. */
export const TOPE_DEL_RESUMEN = 1200;

export interface Resumen {
  dia: string;
  cerrados: Array<{ hilo: number; titulo: string; como: string }>;
  esperan: {
    propuestas: Array<{ id: number; titulo: string; autor: string }>;
    tareas: Array<{ id: number; titulo: string; autor: string }>;
    temas: Array<{ hilo: number; titulo: string }>;
  };
  atascados: {
    sinComprobar: Array<{ hilo: number; titulo: string; por: string; dias: number }>;
    sinCumplir: Array<{ id: number; titulo: string; autor: string }>;
    caidos: Array<{ sistema: string; estado: string }>;
  };
  sinConectar: Array<{ agente: string; detalle: string; cuando: string }>;
}

export interface CasaDelResumen {
  chat: Chat;
  propuestas: { enEspera(ahora: Date): Promise<Propuesta[]>; sinCumplir(limite?: number): Promise<Propuesta[]> };
  encargos: { pendientes(limite?: number): Promise<Encargo[]> };
  despertadores: { todos(): Promise<Despertador[]> };
  almacen: { salud(): Promise<Salud[]> };
  orden: Pick<Bibliotecario, "sinNadie">;
  sistemas: ReadonlyArray<{ id: string; nombre: string; salud_url?: string }>;
}

const HORAS_DE_PANAMA = 5;
/** Las 00:00 de Panamá del día de `ahora`, en hora universal: desde ahí cuenta «hoy». */
export const comienzoDelDia = (ahora: Date): string => {
  const dia = new Date(ahora.getTime() - HORAS_DE_PANAMA * 3600000).toISOString().slice(0, 10);
  return new Date(Date.parse(`${dia}T00:00:00Z`) + HORAS_DE_PANAMA * 3600000).toISOString();
};
const diasDesde = (iso: string, ahora: Date): number => Math.max(0, Math.floor((ahora.getTime() - Date.parse(iso)) / 86400000));

/** Junta los datos. Cada lectura es una consulta con tope; si una falla, falla el resumen entero (no se inventa un hueco). */
export async function armarResumen(casa: CasaDelResumen, ahora: Date): Promise<Resumen> {
  const desde = comienzoDelDia(ahora);
  const agentes = await casa.chat.agentes();
  const [movidos, vivos, enEspera, sinCumplir, tareas, despertadores, salud, quietos] = await Promise.all([
    casa.chat.hilos({ desde, limite: 200 }),
    casa.chat.hilos({ vivos: true, limite: 200 }),
    casa.propuestas.enEspera(ahora),
    casa.propuestas.sinCumplir(),
    casa.encargos.pendientes(),
    casa.despertadores.todos(),
    casa.almacen.salud(),
    casa.orden.sinNadie(agentes.filter((a) => a.activo), ahora),
  ]);
  const cerrados = movidos
    .filter((h: Hilo) => h.estado === "comprobado" || h.archivo)
    .map((h: Hilo) => ({ hilo: h.id, titulo: h.titulo, como: estadoVisible(h) }));
  const nombreDe = (id: string): string => casa.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const hace24 = new Date(ahora.getTime() - 86400000).toISOString();
  return {
    dia: desde.slice(0, 10),
    cerrados,
    esperan: {
      propuestas: enEspera.map((p) => ({ id: p.id, titulo: p.titulo, autor: p.autor })),
      tareas: tareas.map((t) => ({ id: t.id, titulo: t.titulo, autor: t.autor })),
      // Lo quieto que no espera por ningún agente espera por ella (etapa 4: Alfred no le escribe en el tema).
      temas: quietos.filter((q) => !q.dijeron.length).map((q) => ({ hilo: q.hilo, titulo: q.titulo })),
    },
    atascados: {
      sinComprobar: vivos
        .filter((h: Hilo) => h.estado === "resuelto" && diasDesde(h.actualizado, ahora) >= DIAS_SIN_COMPROBAR)
        .map((h: Hilo) => ({ hilo: h.id, titulo: h.titulo, por: h.resuelto_por, dias: diasDesde(h.actualizado, ahora) })),
      sinCumplir: sinCumplir.filter((p) => diasDesde(p.decidido || p.creado, ahora) >= DIAS_QUIETO).map((p) => ({ id: p.id, titulo: p.titulo, autor: p.autor })),
      caidos: casa.sistemas
        .filter((s) => s.salud_url)
        .map((s) => ({ sistema: s.nombre, estado: salud.find((x) => x.sistema === s.id)?.estado ?? "" }))
        .filter((x) => x.estado && x.estado !== "ok")
        .map((x) => ({ sistema: nombreDe(x.sistema), estado: x.estado === "sin_respuesta" ? "sin respuesta" : x.estado })),
    },
    // Chatman lo llamó y no arrancó, en las últimas 24 horas. El detalle ya viene en palabras (`despertar.ts`).
    sinConectar: despertadores
      .filter((d) => d.estado === "fallo" && d.ultimo >= hace24)
      .map((d) => ({ agente: agentes.find((a) => a.id === d.agente_id)?.nombre ?? `agente ${d.agente_id}`, detalle: d.detalle, cuando: d.ultimo })),
  };
}

const corto = (t: string, n = 70): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const lista = <T>(todos: readonly T[], decir: (x: T) => string): string =>
  `${todos.slice(0, A_LA_VISTA).map(decir).join("; ")}${todos.length > A_LA_VISTA ? `; y ${todos.length - A_LA_VISTA} más` : ""}`;

/** El resumen en texto, para el aviso del teléfono y para el chat. Siempre las cuatro partes, aunque digan «nada». */
export function textoDelResumen(r: Resumen): string {
  const esperan = r.esperan.propuestas.length + r.esperan.tareas.length + r.esperan.temas.length;
  const atascados = r.atascados.sinComprobar.length + r.atascados.sinCumplir.length + r.atascados.caidos.length;
  const partes = [
    `Se cerró: ${r.cerrados.length ? lista(r.cerrados, (c) => `#tema${c.hilo} «${corto(c.titulo)}» (${c.como})`) : "nada hoy"}.`,
    `Espera por ti: ${
      esperan
        ? [
            r.esperan.propuestas.length ? `${r.esperan.propuestas.length} propuesta(s) sin decidir (${lista(r.esperan.propuestas, (p) => `«${corto(p.titulo, 50)}» de ${p.autor}`)})` : "",
            r.esperan.tareas.length ? `${r.esperan.tareas.length} tarea(s) tuya(s) (${lista(r.esperan.tareas, (t) => `«${corto(t.titulo, 50)}»`)})` : "",
            r.esperan.temas.length ? `${r.esperan.temas.length} tema(s) quieto(s) que solo tú puedes mover (${lista(r.esperan.temas, (t) => `#tema${t.hilo}`)})` : "",
          ]
            .filter(Boolean)
            .join("; ")
        : "nada"
    }.`,
    `Atascado: ${
      atascados
        ? [
            r.atascados.sinComprobar.length ? `resuelto sin que nadie lo compruebe: ${lista(r.atascados.sinComprobar, (h) => `#tema${h.hilo} (${h.por}, ${h.dias} día(s))`)}` : "",
            r.atascados.sinCumplir.length ? `con tu sí y sin hacerse hace ${DIAS_QUIETO} días o más: ${lista(r.atascados.sinCumplir, (p) => `«${corto(p.titulo, 50)}» (${p.autor})`)}` : "",
            r.atascados.caidos.length ? `sin responder bien: ${lista(r.atascados.caidos, (c) => `${c.sistema} (${c.estado})`)}` : "",
          ]
            .filter(Boolean)
            .join("; ")
        : "nada"
    }.`,
    `No pudo conectarse: ${r.sinConectar.length ? lista(r.sinConectar, (a) => `${a.agente} (${corto(a.detalle, 60)})`) : "ningún agente"}.`,
  ];
  const texto = partes.join("\n");
  // Un resumen más largo no cabe en el celular: se recorta la cantidad de nombres, nunca una frase a medias.
  return texto.length <= TOPE_DEL_RESUMEN ? texto : textoDelResumen(recortado(r));
}

/** El mismo resumen con un nombre menos en cada lista larga (las cuentas no cambian: «y N más» crece). */
function recortado(r: Resumen): Resumen {
  const menos = <T>(xs: T[]): T[] => (xs.length > 1 ? xs.slice(0, Math.max(1, Math.min(xs.length, A_LA_VISTA) - 1)).concat(xs.slice(A_LA_VISTA)) : xs);
  return {
    ...r,
    cerrados: menos(r.cerrados),
    esperan: { propuestas: menos(r.esperan.propuestas), tareas: menos(r.esperan.tareas), temas: menos(r.esperan.temas) },
    atascados: { sinComprobar: menos(r.atascados.sinComprobar), sinCumplir: menos(r.atascados.sinCumplir), caidos: menos(r.atascados.caidos) },
    sinConectar: menos(r.sinConectar),
  };
}

/** Una sola línea con las cuentas, para el aviso del teléfono. */
export function lineaDelResumen(r: Resumen): string {
  const esperan = r.esperan.propuestas.length + r.esperan.tareas.length + r.esperan.temas.length;
  const atascados = r.atascados.sinComprobar.length + r.atascados.sinCumplir.length + r.atascados.caidos.length;
  const n = (c: number, una: string, varias: string): string => `${c} ${c === 1 ? una : varias}`;
  return `${n(r.cerrados.length, "tema cerrado", "temas cerrados")} · ${n(esperan, "cosa espera por ti", "cosas esperan por ti")} · ${n(atascados, "atascado", "atascados")} · ${r.sinConectar.length ? `${n(r.sinConectar.length, "agente", "agentes")} sin poder conectarse` : "todos los agentes conectaron"}.`;
}
