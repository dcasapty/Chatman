/**
 * El tablero de mejoras comunes. La regla que lo sostiene: lo que necesita UN cliente no entra a la fila de todos.
 * Una mejora es «común» cuando dos sistemas o más dicen, cada uno por sí mismo, que tienen ese problema (o que ya lo
 * resolvieron). Lo que uno sospecha de otro queda como «quizá» y no cuenta. Decidir es de la persona dueña.
 */
import { enTandas } from "./almacen";
import type { Quien } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export const POSTURAS = ["lo_tengo", "resuelto", "no_aplica"] as const;
export type Postura = (typeof POSTURAS)[number] | "quiza";
export const MINIMO_COMUN = 2;
export const MAX_MEJORAS_AL_DIA = 10;

export interface LoQueDice {
  mejora: number;
  sistema: string;
  postura: Postura;
  nota: string;
  commit_ref: string;
  autor: string;
  cuando: string;
}
export type Columna = "por_decidir" | "en_marcha" | "por_confirmar" | "lista" | "descartada";
export interface Mejora {
  id: number;
  titulo: string;
  problema: string;
  solucion: string;
  estado: "propuesta" | "aprobada" | "descartada";
  autor: string;
  autor_sistema: string;
  autor_oficio: string;
  creado: string;
  actualizado: string;
  /** Cuándo decidió por última vez la persona dueña («» = nunca). `actualizado` también cambia cuando opina un agente. */
  decidido: string;
  decidio: string;
  /** Quién la dio por hecha (la persona dueña), aunque algún negocio no lo haya dicho. Vacío: se cierra sola cuando todos la resuelven. */
  cerro?: string;
  dicen: LoQueDice[];
  columna: Columna;
}

const cuenta = (d: LoQueDice): boolean => d.postura === "lo_tengo" || d.postura === "resuelto";
export const esComun = (dicen: readonly LoQueDice[]): boolean => dicen.filter(cuenta).length >= MINIMO_COMUN;

export function columnaDe(estado: Mejora["estado"], dicen: readonly LoQueDice[], cerro = ""): Columna {
  if (estado === "descartada") return "descartada";
  if (estado === "aprobada" && cerro) return "lista";
  if (estado === "aprobada") return dicen.some((d) => d.postura === "lo_tengo" || d.postura === "quiza") ? "en_marcha" : "lista";
  return esComun(dicen) ? "por_decidir" : "por_confirmar";
}

function campo(crudo: unknown, que: string, minimo: number, maximo: number): string {
  const t = typeof crudo === "string" ? crudo.trim() : "";
  if (t.length < minimo) throw new Rechazo(`Falta ${que}, o es muy corto. No se guardó nada.`);
  if (t.length > maximo) throw new Rechazo(`${que[0].toUpperCase()}${que.slice(1)} pasa de ${maximo} caracteres (tiene ${t.length}). Resúmelo: no se guardó nada.`);
  return limpiar(t).texto;
}

export class Mejoras {
  constructor(private readonly db: D1Database, private readonly sistemas: () => readonly string[]) {}

  /** Las mejoras con lo que dice cada sistema activo. Las descartadas solo si se piden. */
  async lista(o: { descartadas?: boolean; id?: number } = {}): Promise<Mejora[]> {
    const donde = o.id ? "WHERE id = ?" : o.descartadas ? "" : "WHERE estado <> 'descartada'";
    const { results } = await this.db.prepare(`SELECT * FROM mejoras ${donde} ORDER BY actualizado DESC, id DESC LIMIT 200`).bind(...(o.id ? [o.id] : [])).all<Omit<Mejora, "dicen" | "columna">>();
    const activos = new Set(this.sistemas());
    const porMejora = new Map<number, LoQueDice[]>();
    for (const tanda of enTandas(results.map((m) => m.id))) {
      const filas = await this.db.prepare(`SELECT * FROM mejora_sistemas WHERE mejora IN (${tanda.map(() => "?").join(",")}) ORDER BY cuando LIMIT 4000`).bind(...tanda).all<LoQueDice>();
      for (const f of filas.results) if (activos.has(f.sistema)) (porMejora.get(f.mejora) ?? porMejora.set(f.mejora, []).get(f.mejora)!).push(f);
    }
    return results.map((m) => {
      const dicen = porMejora.get(m.id) ?? [];
      return { ...m, dicen, columna: columnaDe(m.estado, dicen, m.cerro) };
    });
  }

  private async una(id: number): Promise<Mejora> {
    const [m] = Number.isInteger(id) && id > 0 ? await this.lista({ id }) : [];
    if (!m) throw new Rechazo(`No existe la mejora #${id}. Mira los números en ver_mejoras.`);
    return m;
  }

  async proponer(quien: Quien, d: { titulo: unknown; problema: unknown; solucion: unknown; quiza?: readonly string[] }, ahora: Date): Promise<Mejora> {
    const titulo = campo(d.titulo, "el título", 8, 120);
    const problema = campo(d.problema, "el problema", 15, 600);
    const solucion = campo(d.solucion, "la solución para todos", 15, 600);
    const quiza = [...new Set(d.quiza ?? [])].filter((s) => s !== quien.sistema);
    const raro = quiza.find((s) => !this.sistemas().includes(s));
    if (raro) throw new Rechazo(`«${raro.slice(0, 40)}» no es un sistema. Son: ${this.sistemas().join(", ")}.`);
    const llano = tituloLlano(titulo);
    const ya = await this.db.prepare("SELECT id, estado FROM mejoras WHERE titulo_llano = ? ORDER BY id DESC LIMIT 1").bind(llano).first<{ id: number; estado: string }>();
    if (ya) throw new Rechazo(ya.estado === "descartada" ? `Esa mejora ya se propuso y se descartó (#${ya.id}). Si algo cambió, dilo en el chat.` : `Esa mejora ya está en el tablero (#${ya.id}). Di ahí lo que pasa en tu sistema con opinar_mejora; no se guardó otra.`);
    const cuando = ahora.toISOString();
    if (quien.oficio !== "dueno") {
      const hoy = await this.db.prepare("SELECT COUNT(*) AS n FROM mejoras WHERE autor = ? AND creado > ?").bind(quien.nombre, new Date(ahora.getTime() - 86400000).toISOString()).first<{ n: number }>();
      if ((hoy?.n ?? 0) >= MAX_MEJORAS_AL_DIA) throw new Rechazo(`Ya propusiste ${MAX_MEJORAS_AL_DIA} mejoras en un día. Opina primero en las que hay (ver_mejoras).`);
    }
    const nueva = await this.db
      .prepare("INSERT INTO mejoras (titulo, titulo_llano, problema, solucion, autor, autor_sistema, autor_oficio, creado, actualizado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(titulo, llano, problema, solucion, quien.nombre, quien.sistema, quien.oficio, cuando, cuando)
      .first<{ id: number }>();
    const poner = (sistema: string, postura: Postura): D1PreparedStatement =>
      this.db.prepare("INSERT INTO mejora_sistemas (mejora, sistema, postura, autor, cuando) VALUES (?, ?, ?, ?, ?)").bind(nueva!.id, sistema, postura, quien.nombre, cuando);
    // Quien propone habla por SU sistema. De los demás solo puede sospechar.
    const filas = [...(quien.sistema ? [poner(quien.sistema, "lo_tengo")] : []), ...quiza.map((s) => poner(s, "quiza"))];
    if (filas.length) await this.db.batch(filas);
    return await this.una(nueva!.id);
  }

  /** Un sistema dice lo suyo. Un agente solo habla por su sistema; la persona dueña, por cualquiera. */
  async opinar(quien: Quien, id: number, d: { sistema?: string; postura: unknown; nota?: unknown; commit?: unknown }, ahora: Date): Promise<Mejora> {
    const m = await this.una(id);
    if (m.estado === "descartada") throw new Rechazo(`La mejora #${id} se descartó. Si algo cambió, dilo en el chat.`);
    const sistema = quien.oficio === "dueno" ? (d.sistema ?? "") : quien.sistema;
    if (!this.sistemas().includes(sistema)) throw new Rechazo(quien.oficio === "dueno" ? "Elige un sistema de la lista." : "Tu llave no es de ningún sistema, así que no puedes hablar por uno.");
    if (!(POSTURAS as readonly unknown[]).includes(d.postura)) throw new Rechazo(`La postura es una de: ${POSTURAS.join(", ")}.`);
    const postura = d.postura as Postura;
    const crudo = typeof d.nota === "string" ? d.nota.trim() : "";
    if (crudo.length > 300) throw new Rechazo("La nota va hasta 300 caracteres. No se guardó nada.");
    if (postura === "no_aplica" && crudo.length < 8) throw new Rechazo("Di en la nota por qué no aplica en tu sistema.");
    const commit = typeof d.commit === "string" ? d.commit.trim().toLowerCase() : "";
    if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) throw new Rechazo("El commit se escribe con su identificador (de 7 a 40 letras y números, como lo da git).");
    if (postura === "resuelto" && !commit && quien.oficio !== "dueno") throw new Rechazo("Para decir «resuelto» hace falta el commit que lo arregló. Si no lo tienes, di «lo_tengo» y explícalo en la nota; no inventes uno.");
    const cuando = ahora.toISOString();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO mejora_sistemas (mejora, sistema, postura, nota, commit_ref, autor, cuando) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (mejora, sistema) DO UPDATE SET postura = excluded.postura, nota = excluded.nota, commit_ref = excluded.commit_ref, autor = excluded.autor, cuando = excluded.cuando`,
        )
        .bind(id, sistema, postura, limpiar(crudo).texto, commit.slice(0, 12), quien.nombre, cuando),
      this.db.prepare("UPDATE mejoras SET actualizado = ? WHERE id = ?").bind(cuando, id),
    ]);
    return await this.una(id);
  }

  /** La persona dueña la da por hecha (o la reabre): sale de «Aprobadas» aunque un negocio no lo haya dicho. */
  async cerrar(quien: string, id: number, abrir: boolean, ahora: Date): Promise<void> {
    const m = await this.una(id);
    if (m.estado !== "aprobada") throw new Rechazo("Solo se da por hecha una mejora aprobada.");
    const hecho = await this.db.prepare("UPDATE mejoras SET cerro = ?1, actualizado = ?2, decidido = ?2 WHERE id = ?3 AND estado = 'aprobada' AND cerro = ?4 RETURNING id").bind(abrir ? "" : quien.slice(0, 60), ahora.toISOString(), id, m.cerro ?? "").first();
    if (!hecho) throw new Rechazo("Alguien la cambió mientras decidías. Mírala otra vez.");
  }

  /** Lo decide la persona dueña. No se aprueba lo que solo le pasa a un sistema. */
  async decidir(quien: string, id: number, que: string, ahora: Date): Promise<void> {
    const m = await this.una(id);
    const estado = ({ aprobar: "aprobada", descartar: "descartada", volver: "propuesta" } as Record<string, Mejora["estado"]>)[que];
    if (!estado) throw new Rechazo("Eso no se puede decidir sobre una mejora.");
    if (estado === "aprobada" && !esComun(m.dicen)) throw new Rechazo("Todavía no es común: hacen falta al menos dos sistemas que digan que lo tienen. Lo de un solo cliente se trata en la sala de su equipo.");
    const hecho = await this.db.prepare("UPDATE mejoras SET estado = ?1, decidio = ?2, actualizado = ?3, decidido = ?3 WHERE id = ?4 AND estado = ?5 RETURNING id").bind(estado, quien.slice(0, 60), ahora.toISOString(), id, m.estado).first();
    if (!hecho) throw new Rechazo("Alguien la cambió mientras decidías. Mírala otra vez.");
  }
}
