/**
 * Buscar por significado (2026-12-28): encontrar la lección que habla de lo mismo aunque no use las mismas palabras.
 *
 * De cada lección se guarda un vector hecho con la IA de Cloudflare (`@cf/baai/bge-m3`, entiende español). Al buscar se
 * hace el vector de la pregunta y se compara con los guardados, aquí, en el código: no hay otro servicio. Los vectores van
 * achicados (un byte por posición): caben mil en lo que pesa una foto.
 *
 * Nunca frena ni rompe nada: sin la IA, o si falla, la búsqueda sigue por palabras y nadie se entera. Lo que se manda a
 * la IA es texto que ya pasó por el limpiador (src/limpiador.ts) al guardarse.
 */
import type { Leccion } from "./memoria";

/** Lo mínimo que hace falta de Workers AI (así las pruebas usan una de mentira). */
export interface Pensante {
  run(modelo: string, pedido: Record<string, unknown>): Promise<unknown>;
}

export const MODELO_DE_SIGNIFICADO = "@cf/baai/bge-m3";
/** Cuántas lecciones se preparan por pasada (la de cada hora, y la que sigue a una lección nueva). */
export const POR_PASADA = 60;
/** Con cuántas lecciones se compara una pregunta: las más nuevas. */
export const MAX_VECTORES = 400;
/** Por debajo de este parecido (de 0 a 1) no se dice que «hablan de lo mismo». */
export const MINIMO_DE_SIGNIFICADO = 0.55;
/** Cuánto texto de cada lección se manda a la IA. */
const LARGO = 1200;

export interface Cercana {
  id: number;
  /** De 0 a 1: qué tan parecido es lo que dicen. */
  parecido: number;
}

/** Lo que se manda a la IA de una lección: lo que la distingue, sin el registro crudo. */
export function textoParaVector(l: Pick<Leccion, "titulo" | "elemento" | "que_se_hizo" | "sintoma" | "causa" | "arreglo">): string {
  return [l.titulo, l.elemento, l.sintoma, l.causa, l.arreglo, l.que_se_hizo].filter(Boolean).join("\n").slice(0, LARGO);
}

/** De números con coma a un byte por posición, con el largo en uno: así comparar dos es una suma de productos. */
export function achicar(vector: readonly number[]): string {
  const largo = Math.sqrt(vector.reduce((t, v) => t + v * v, 0)) || 1;
  const bytes = new Uint8Array(vector.length);
  for (let i = 0; i < vector.length; i++) bytes[i] = Math.max(-127, Math.min(127, Math.round((vector[i] / largo) * 127 * 4))) & 0xff;
  let texto = "";
  for (let i = 0; i < bytes.length; i += 0x8000) texto += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(texto);
}

export function agrandar(guardado: string): Int8Array {
  const texto = atob(guardado);
  const bytes = new Int8Array(texto.length);
  for (let i = 0; i < texto.length; i++) bytes[i] = (texto.charCodeAt(i) << 24) >> 24;
  return bytes;
}

/** El coseno entre dos vectores achicados. Si no miden lo mismo (cambió el modelo), no se parecen. */
export function parecido(a: Int8Array, b: Int8Array): number {
  if (a.length !== b.length || !a.length) return 0;
  let punto = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) (punto += a[i] * b[i]), (na += a[i] * a[i]), (nb += b[i] * b[i]);
  return na && nb ? punto / Math.sqrt(na * nb) : 0;
}

/** Lo que devuelve la IA, venga como venga: una lista de vectores. */
function vectoresDe(respuesta: unknown): number[][] {
  const r = respuesta as { data?: unknown; response?: unknown } | null;
  const lista = Array.isArray(r?.data) ? r.data : Array.isArray(r?.response) ? r.response : [];
  return (lista as unknown[]).filter((v): v is number[] => Array.isArray(v) && v.length > 0 && typeof v[0] === "number");
}

/**
 * Junta dos listas ordenadas (por palabras y por significado) en una: lo que sale arriba en las dos gana. Es la mezcla por
 * puesto de siempre: no hace falta que los puntajes de una y otra se puedan comparar.
 */
export function mezclarPorPuesto(porPalabras: readonly number[], porSignificado: readonly number[], limite: number): number[] {
  const puntos = new Map<number, number>();
  porPalabras.forEach((id, i) => puntos.set(id, (puntos.get(id) ?? 0) + 1 / (20 + i)));
  porSignificado.forEach((id, i) => puntos.set(id, (puntos.get(id) ?? 0) + 1 / (20 + i)));
  return [...puntos].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, limite).map(([id]) => id);
}

export class Significado {
  constructor(private readonly db: D1Database, private readonly ia?: Pensante) {}

  /** Sin la IA conectada no hay búsqueda por significado, y todo sigue por palabras. */
  get encendida(): boolean {
    return Boolean(this.ia);
  }

  private async vectores(textos: readonly string[]): Promise<number[][]> {
    if (!this.ia || !textos.length) return [];
    const vectores = vectoresDe(await this.ia.run(MODELO_DE_SIGNIFICADO, { text: textos }));
    if (vectores.length !== textos.length) throw new Error(`la IA devolvió ${vectores.length} vectores para ${textos.length} textos`);
    return vectores;
  }

  /**
   * Prepara las lecciones que todavía no tienen vector, de a pocas. Devuelve cuántas hizo. Antes de escribir mira si hay
   * algo que hacer: casi siempre no lo hay.
   */
  async preparar(ahora: Date, limite = POR_PASADA): Promise<number> {
    if (!this.ia) return 0;
    const faltan = (
      await this.db
        .prepare(
          `SELECT l.id, l.titulo, l.elemento, substr(l.que_se_hizo, 1, ${LARGO}) AS que_se_hizo, substr(l.sintoma, 1, 400) AS sintoma, substr(l.causa, 1, 400) AS causa, substr(l.arreglo, 1, 400) AS arreglo
             FROM lecciones l LEFT JOIN lecciones_vector v ON v.leccion_id = l.id AND v.modelo = ?
            WHERE v.leccion_id IS NULL AND l.estado = 'vigente' ORDER BY l.id DESC LIMIT ?`,
        )
        .bind(MODELO_DE_SIGNIFICADO, limite)
        .all<Pick<Leccion, "id" | "titulo" | "elemento" | "que_se_hizo" | "sintoma" | "causa" | "arreglo">>()
    ).results;
    if (!faltan.length) return 0;
    const vectores = await this.vectores(faltan.map(textoParaVector));
    await this.db.batch(
      faltan.map((l, i) =>
        this.db.prepare("INSERT INTO lecciones_vector (leccion_id, modelo, vector, creado) VALUES (?, ?, ?, ?) ON CONFLICT (leccion_id) DO UPDATE SET modelo = excluded.modelo, vector = excluded.vector, creado = excluded.creado").bind(l.id, MODELO_DE_SIGNIFICADO, achicar(vectores[i]), ahora.toISOString()),
      ),
    );
    return faltan.length;
  }

  private async guardados(): Promise<Array<{ id: number; vector: Int8Array }>> {
    const filas = (await this.db.prepare("SELECT leccion_id, vector FROM lecciones_vector WHERE modelo = ? ORDER BY leccion_id DESC LIMIT ?").bind(MODELO_DE_SIGNIFICADO, MAX_VECTORES).all<{ leccion_id: number; vector: string }>()).results;
    return filas.map((f) => ({ id: f.leccion_id, vector: agrandar(f.vector) }));
  }

  /** Las lecciones que hablan de lo mismo que la pregunta, la más parecida primero. Si algo falla, ninguna. */
  async cercanas(pregunta: string, limite = 8): Promise<Cercana[]> {
    if (!this.ia || !pregunta.trim()) return [];
    try {
      const [guardados, [suyo]] = await Promise.all([this.guardados(), this.vectores([pregunta.slice(0, 400)])]);
      const mio = agrandar(achicar(suyo));
      return guardados
        .map((g) => ({ id: g.id, parecido: parecido(mio, g.vector) }))
        .filter((c) => c.parecido >= MINIMO_DE_SIGNIFICADO)
        .sort((a, b) => b.parecido - a.parecido || b.id - a.id)
        .slice(0, limite);
    } catch (error) {
      console.error("chatman: la búsqueda por significado falló; se sigue por palabras", error instanceof Error ? error.message : error);
      return [];
    }
  }

  /** Las que hablan de lo mismo que una lección ya guardada. No llama a la IA: compara vectores que ya están. */
  async vecinas(id: number, limite = 4): Promise<Cercana[]> {
    if (!this.ia) return [];
    const guardados = await this.guardados();
    const suyo = guardados.find((g) => g.id === id);
    if (!suyo) return [];
    return guardados
      .filter((g) => g.id !== id)
      .map((g) => ({ id: g.id, parecido: parecido(suyo.vector, g.vector) }))
      .filter((c) => c.parecido >= MINIMO_DE_SIGNIFICADO + 0.1)
      .sort((a, b) => b.parecido - a.parecido || b.id - a.id)
      .slice(0, limite);
  }
}
