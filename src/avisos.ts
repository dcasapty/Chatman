/**
 * Los avisos al teléfono de la persona dueña. Chatman decide QUÉ merece un aviso mirando lo que ya sabe (el chat, la
 * salud, las versiones, las conexiones); CÓMO sale lo pone `index.ts` (hoy, un bot de Telegram). Reglas:
 *   - Cada aviso tiene una clave: la misma cosa no se avisa dos veces.
 *   - Pocos y cortos: un tope por pasada, y lo viejo no se manda tarde.
 *   - Un aviso lleva el título del tema, nunca el cuerpo de lo que escribió un agente.
 *   - Si mandar falla, el resto de Chatman sigue igual.
 */
import type { Salud } from "./almacen";
import type { Agente, Hilo } from "./chat";
import type { Conexion } from "./oauth";
import type { FilaDeRespaldo } from "./respaldo";
import type { Sistema } from "./tipos";
import type { VersionDeSistema } from "./versiones";

export const CLASES_DE_AVISO = ["mensaje", "urgente", "mencion", "salud", "arranque", "conexion", "despliegue", "llave", "respaldo", "propuesta", "tarea", "ausente", "resumen"] as const;
export type ClaseDeAviso = (typeof CLASES_DE_AVISO)[number];

export const NOMBRE_DE_CLASE: Record<ClaseDeAviso, { titulo: string; cuando: string }> = {
  mensaje: { titulo: "Mensajes nuevos", cuando: `Un agente escribe en el chat. Los seguidos se juntan: uno cada ${10} minutos como mucho.` },
  urgente: { titulo: "Temas urgentes", cuando: "Un agente abre un tema marcado como urgente." },
  mencion: { titulo: "Te mencionan", cuando: "Un agente te menciona con «@Dueño» o con tu nombre y todavía no lo abriste. Una vez al día por tema." },
  salud: { titulo: "Un sistema no responde", cuando: "La revisión de cada hora encuentra un sistema que no contesta bien. Una vez al día por sistema." },
  arranque: { titulo: "Un despliegue quedó a medias", cuando: "Un sistema está en vivo pero dice que su base no se actualizó o que su prueba de arranque falló." },
  conexion: { titulo: "Aplicación conectada", cuando: "Alguien aprobó que una aplicación entre como un agente (inicio de sesión)." },
  despliegue: { titulo: "Cambios que esperan despliegue", cuando: `Un sistema lleva más de ${3} días con cambios recibidos que no están en vivo.` },
  llave: { titulo: "Llaves por vencer", cuando: "A la llave de un agente le quedan cinco días o menos." },
  propuesta: { titulo: "Un agente te propone algo", cuando: "Un agente pide tu sí o tu no (algo que le falta a Chatman, una herramienta que no le sirve a su cliente, o un permiso). Una vez por propuesta." },
  tarea: { titulo: "Te dejaron una tarea", cuando: "Un agente te deja algo que solo puedes hacer tú, con tus manos, o revisó una que ya marcaste y todavía falta algo. Una vez por cada cosa." },
  ausente: { titulo: "Un agente dejó de venir", cuando: "Un agente al que se espera todos los días o cada semana lleva más de lo debido sin pedir su turno. Una vez al día por agente." },
  resumen: { titulo: "Resumen del día", cuando: "Cada noche a las 7 (hora de Panamá): qué se cerró, qué espera por ti, qué se atascó y qué agente no pudo conectarse. Una vez al día." },
  respaldo: { titulo: "Problema con el respaldo", cuando: "Pasaron más de dos días sin un respaldo completo, o el último salió con mucho menos de lo normal." },
};

/** Los mensajes seguidos se juntan: entre un aviso de mensajes y el siguiente pasa al menos esto. */
export const JUNTAR_MENSAJES_MS = 10 * 60000;
export const DIAS_SIN_DESPLEGAR = 3;
export const DIAS_AVISO_DE_LLAVE = 5;
export const MAX_POR_PASADA = 8;
/** Un aviso que lleva más que esto sin salir ya no se manda: llegaría tarde y confundiría. */
const VIDA_MS = 24 * 3600000;
const MAX_INTENTOS = 3;

export interface Candidato {
  clave: string;
  clase: ClaseDeAviso;
  texto: string;
  ruta: string;
}

export interface Aviso extends Candidato {
  id: number;
  creado: string;
  enviado: string;
  intentos: number;
  error: string;
}

/** Lo mismo que el texto, por partes: una notificación lleva título, cuerpo y a dónde ir. */
export interface AvisoParaMandar {
  clase: string;
  titulo: string;
  texto: string;
  ruta: string;
}

/** Quien manda el mensaje. Lanza si no pudo. Nunca debe poner su secreto en el mensaje del error. */
export type Avisador = (texto: string, aviso?: AvisoParaMandar) => Promise<void>;

export interface MensajeReciente {
  id: number;
  hilo: number;
  titulo: string;
  autor: string;
}

/** Un solo aviso por todo lo que se escribió desde el anterior. Lleva quién y en qué tema, nunca lo que dijo. */
export function avisoDeMensajes(mensajes: readonly MensajeReciente[]): Candidato | null {
  if (!mensajes.length) return null;
  const autores = [...new Set(mensajes.map((m) => m.autor))];
  const temas = new Map(mensajes.map((m) => [m.hilo, m.titulo]));
  const quienes = autores.length > 3 ? `${autores.slice(0, 2).join(", ")} y ${autores.length - 2} más` : autores.length > 1 ? `${autores.slice(0, -1).join(", ")} y ${autores.at(-1)}` : autores[0];
  const [hilo, titulo] = [...temas][0]!;
  const donde = temas.size === 1 ? `en «${corto(titulo, 120)}»` : `en ${temas.size} temas`;
  const cuantos = mensajes.length === 1 ? "escribió" : `${autores.length > 1 ? "escribieron" : "escribió"} ${mensajes.length} mensajes`;
  return { clave: `mensaje:${Math.max(...mensajes.map((m) => m.id))}`, clase: "mensaje", texto: `${quienes} ${cuantos} ${donde}`, ruta: temas.size === 1 ? `/chat/hilo?id=${hilo}` : "/chat" };
}

const corto = (texto: string, tope: number): string => (texto.length > tope ? `${texto.slice(0, tope - 1)}…` : texto);
const dias = (desde: string, ahora: Date): number => Math.floor((ahora.getTime() - Date.parse(desde)) / 86400000);

/** Lo que hoy merece un aviso. No escribe nada: solo mira. */
export function candidatos(d: {
  sistemas: readonly Sistema[];
  hilos: readonly Hilo[];
  salud: readonly Salud[];
  versiones: readonly VersionDeSistema[];
  conexiones: readonly Conexion[];
  agentes: readonly Agente[];
  /** Lo que un agente le escribió a quien es dueño y sigue sin abrir. */
  menciones?: ReadonlyArray<{ hilo: number; titulo: string; autor: string }>;
  /** Los últimos respaldos, el más nuevo primero. Sin este dato (no hay depósito) no se avisa. */
  respaldos?: readonly FilaDeRespaldo[];
  /** Lo que espera un sí o un no. Del aviso sale solo el título. */
  propuestas?: ReadonlyArray<{ id: number; titulo: string; autor: string }>;
  /** Lo aprobado que ya se hizo, o que no salió. */
  contadas?: ReadonlyArray<{ id: number; titulo: string; salio?: string; hecho?: string }>;
  /** Lo que solo la persona dueña puede hacer y sigue sin hacer. Del aviso sale solo el título: los pasos se leen en «Tus tareas». */
  encargos?: ReadonlyArray<{ id: number; titulo: string; autor: string; creado: string; revisado: string }>;
  /** Quién falta, según el ritmo que se le puso. */
  ausentes?: ReadonlyArray<{ id: number; nombre: string; dias: number }>;
  /** El resumen del día para la persona dueña, si ya es su hora: una línea con las cuentas. */
  resumen?: { dia: string; texto: string };
  ahora: Date;
}): Candidato[] {
  const lista: Candidato[] = [];
  const nombreDe = (id: string): string => d.sistemas.find((s) => s.id === id)?.nombre ?? id;
  const hoy = d.ahora.toISOString().slice(0, 10);
  const ayer = new Date(d.ahora.getTime() - VIDA_MS).toISOString();

  for (const h of d.hilos) {
    if (h.gravedad !== "urgente" || !["abierto", "tomado"].includes(h.estado)) continue;
    const de = h.autor_sistema ? ` (${nombreDe(h.autor_sistema)})` : "";
    lista.push({ clave: `urgente:${h.id}`, clase: "urgente", texto: `Tema urgente de ${h.autor}${de}: «${corto(h.titulo, 140)}»`, ruta: `/chat/hilo?id=${h.id}` });
  }
  for (const m of d.menciones ?? [])
    lista.push({ clave: `mencion:${m.hilo}:${hoy}`, clase: "mencion", texto: `${m.autor} te menciona en «${corto(m.titulo, 140)}»`, ruta: `/chat/hilo?id=${m.hilo}` });
  for (const s of d.sistemas) {
    const salud = d.salud.find((x) => x.sistema === s.id);
    if (!s.salud_url || !salud || salud.cuando < ayer) continue;
    if (salud.estado !== "ok") {
      lista.push({ clave: `salud:${s.id}:${hoy}`, clase: "salud", texto: `${s.nombre} no respondió bien en la última revisión (${salud.estado === "sin_respuesta" ? "sin respuesta" : `estado «${corto(salud.estado, 30)}»`}).`, ruta: "/" });
      continue;
    }
    const mal: string[] = [];
    if (salud.base_al_dia === "false") mal.push("su base no se actualizó");
    if (salud.humo && salud.humo !== "ok") mal.push("su prueba de arranque falló");
    if (mal.length) lista.push({ clave: `arranque:${s.id}:${salud.version || hoy}`, clase: "arranque", texto: `${s.nombre} está en vivo pero ${mal.join(" y ")}.`, ruta: "/versiones" });
  }
  for (const c of d.conexiones) {
    if (c.creada < ayer) continue;
    const agente = d.agentes.find((a) => a.id === c.agente_id);
    lista.push({ clave: `conexion:${c.id}`, clase: "conexion", texto: `${c.aprobo} aprobó que la aplicación «${corto(c.cliente_nombre, 60)}» entre como ${agente?.nombre ?? "un agente"}. Si no fuiste tú, córtala en Agentes.`, ruta: "/agentes" });
  }
  for (const v of d.versiones) {
    if (v.estado !== "por_desplegar" || !v.esperaDesde) continue;
    const n = dias(v.esperaDesde, d.ahora);
    if (n < DIAS_SIN_DESPLEGAR) continue;
    lista.push({ clave: `despliegue:${v.sistema.id}:${v.principal.slice(0, 12)}`, clase: "despliegue", texto: `${v.sistema.nombre} lleva ${n} días con ${v.fichasEnEspera === 1 ? "un cambio recibido" : `${v.fichasEnEspera} cambios recibidos`} sin desplegar.`, ruta: "/versiones" });
  }
  for (const a of d.agentes) {
    if (!a.activo || !a.vence) continue;
    const faltan = Math.ceil((Date.parse(a.vence) - d.ahora.getTime()) / 86400000);
    if (faltan < 0 || faltan > DIAS_AVISO_DE_LLAVE) continue;
    lista.push({ clave: `llave:${a.id}:${a.vence.slice(0, 10)}`, clase: "llave", texto: `La llave de ${a.nombre} vence ${faltan <= 0 ? "hoy" : faltan === 1 ? "mañana" : `en ${faltan} días`}. Se renueva en Agentes.`, ruta: "/agentes" });
  }
  for (const p of d.propuestas ?? []) lista.push({ clave: `propuesta:${p.id}`, clase: "propuesta", texto: `${p.autor} te propone: «${corto(p.titulo, 140)}». Se contesta con un toque.`, ruta: "/" });
  for (const p of d.contadas ?? []) lista.push({ clave: `contada:${p.id}:${p.salio}:${p.hecho ?? ""}`, clase: "propuesta", texto: p.salio === "bien" ? `Quedó hecho: «${corto(p.titulo, 140)}».` : `No ha salido: «${corto(p.titulo, 140)}». Toca para ver qué lo impide.`, ruta: `/propuestas?ver=${p.salio === "bien" ? "decididas" : "camino"}#propuesta-${p.id}` });
  for (const e of d.encargos ?? []) {
    const ruta = `/tareas#tarea-${e.id}`;
    // Un agente la revisó y todavía falta algo: cada revisión es otra novedad, aunque la nota diga lo mismo.
    if (e.revisado >= ayer) lista.push({ clave: `tarea:${e.id}:falta:${e.revisado}`, clase: "tarea", texto: `Todavía falta algo en tu tarea «${corto(e.titulo, 140)}». Toca para ver qué.`, ruta });
    // Una de hace días no es novedad: al encender esta clase no suenan de golpe todas las viejas.
    else if (!e.revisado && e.creado >= ayer) lista.push({ clave: `tarea:${e.id}`, clase: "tarea", texto: `${e.autor} te dejó una tarea: «${corto(e.titulo, 140)}». Toca para ver los pasos.`, ruta });
  }
  if (d.resumen) lista.push({ clave: `resumen:${d.resumen.dia}`, clase: "resumen", texto: d.resumen.texto, ruta: "/resumen" });
  for (const a of d.ausentes ?? []) lista.push({ clave: `ausente:${a.id}:${hoy}`, clase: "ausente", texto: `${a.nombre} no pide su turno desde hace ${a.dias} días. Puede que su tarea programada se haya detenido.`, ruta: "/" });
  if (d.respaldos?.length) {
    const bueno = d.respaldos.find((r) => r.estado === "completo");
    const limite = new Date(d.ahora.getTime() - 2 * VIDA_MS).toISOString().slice(0, 10);
    if (bueno ? bueno.dia < limite : d.respaldos[d.respaldos.length - 1].dia < limite)
      lista.push({ clave: `respaldo:${hoy}`, clase: "respaldo", texto: bueno ? `El último respaldo completo es del ${bueno.dia}.` : "Todavía no se ha podido hacer ningún respaldo completo.", ruta: "/control" });
    else if (bueno?.detalle) lista.push({ clave: `respaldo:menos:${bueno.dia}`, clase: "respaldo", texto: `El respaldo del ${bueno.dia} salió con menos de la mitad de lo normal. Puede que se haya perdido algo.`, ruta: "/control" });
  }
  return lista;
}

export class Avisos {
  constructor(private readonly db: D1Database) {}

  async apagadas(): Promise<Set<string>> {
    const { results } = await this.db.prepare("SELECT clase FROM avisos_apagados LIMIT 50").all<{ clase: string }>();
    return new Set(results.map((r) => r.clase));
  }

  async encender(clase: string, activo: boolean, quien: string, ahora: Date): Promise<void> {
    if (!(CLASES_DE_AVISO as readonly string[]).includes(clase)) return;
    if (activo) await this.db.prepare("DELETE FROM avisos_apagados WHERE clase = ?").bind(clase).run();
    else await this.db.prepare("INSERT OR IGNORE INTO avisos_apagados (clase, quien, cuando) VALUES (?, ?, ?)").bind(clase, quien.slice(0, 60), ahora.toISOString()).run();
  }

  /** El último aviso de mensajes: hasta qué mensaje llegó y cuándo salió. */
  async ultimoDeMensajes(): Promise<{ hasta: number; cuando: string }> {
    const f = await this.db.prepare("SELECT clave, creado FROM avisos WHERE clase = 'mensaje' ORDER BY id DESC LIMIT 1").first<{ clave: string; creado: string }>();
    return { hasta: Number(f?.clave.split(":")[1] ?? 0) || 0, cuando: f?.creado ?? "" };
  }

  async ultimos(limite = 30): Promise<Aviso[]> {
    const { results } = await this.db.prepare("SELECT * FROM avisos ORDER BY id DESC LIMIT ?").bind(limite).all<Aviso>();
    return results;
  }

  /** Anota lo nuevo (lo ya anotado se ignora por su clave). Devuelve cuántos eran nuevos. */
  async anotar(lista: readonly Candidato[], ahora: Date): Promise<number> {
    const apagadas = await this.apagadas();
    let nuevos = 0;
    for (const c of lista.filter((x) => !apagadas.has(x.clase)).slice(0, 60)) {
      const fila = await this.db
        .prepare("INSERT OR IGNORE INTO avisos (clave, clase, texto, ruta, creado) VALUES (?, ?, ?, ?, ?) RETURNING id")
        .bind(c.clave.slice(0, 120), c.clase, c.texto.slice(0, 400), c.ruta.slice(0, 200), ahora.toISOString())
        .first();
      if (fila) nuevos++;
    }
    return nuevos;
  }

  /**
   * Manda lo que falta, hasta el tope. Cada aviso se «toma» con condición antes de mandarlo, así dos pasadas a la vez
   * no lo mandan dos veces; si el envío falla, se suelta para reintentar (tres veces como mucho).
   */
  async mandar(avisador: Avisador | undefined, origen: string, ahora: Date): Promise<{ enviados: number; fallidos: number; quedan: number }> {
    const cuando = ahora.toISOString();
    const limite = new Date(ahora.getTime() - VIDA_MS).toISOString();
    // Lo que se quedó viejo sin salir ya no se manda.
    await this.db.prepare("UPDATE avisos SET enviado = 'vencido' WHERE enviado = '' AND creado < ?").bind(limite).run();
    if (!avisador) return { enviados: 0, fallidos: 0, quedan: 0 };
    const { results } = await this.db.prepare("SELECT * FROM avisos WHERE enviado = '' AND intentos < ? ORDER BY id LIMIT ?").bind(MAX_INTENTOS, MAX_POR_PASADA + 1).all<Aviso>();
    let enviados = 0;
    let fallidos = 0;
    for (const aviso of results.slice(0, MAX_POR_PASADA)) {
      const mio = await this.db.prepare("UPDATE avisos SET enviado = ?, intentos = intentos + 1 WHERE id = ? AND enviado = '' RETURNING id").bind(cuando, aviso.id).first();
      if (!mio) continue;
      try {
        const titulo = NOMBRE_DE_CLASE[aviso.clase as ClaseDeAviso]?.titulo ?? "Aviso";
        await avisador(`Chatman · ${titulo}\n${aviso.texto}${origen && aviso.ruta ? `\n${origen}${aviso.ruta}` : ""}`, { clase: aviso.clase, titulo, texto: aviso.texto, ruta: aviso.ruta });
        enviados++;
      } catch (error) {
        fallidos++;
        const motivo = error instanceof Error ? error.message : "error";
        await this.db.prepare("UPDATE avisos SET enviado = '', error = ? WHERE id = ?").bind(motivo.slice(0, 120), aviso.id).run();
      }
    }
    return { enviados, fallidos, quedan: Math.max(0, results.length - MAX_POR_PASADA) };
  }
}
