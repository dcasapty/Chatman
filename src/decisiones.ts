/**
 * Lo que una persona decide sobre la comparación: «este sistema no lo necesita» y «estas dos son la misma cosa con otro
 * nombre». Sin esto la paridad castiga a un sistema por algo que no le hace falta.
 */
import type { Almacen } from "./almacen";
import { Rechazo } from "./chat";
import { limpiar } from "./limpiador";
import type { Tipo } from "./paginas";

export const MAX_MOTIVO = 200;

export class Decisiones {
  constructor(private readonly db: D1Database, private readonly almacen: Almacen) {}

  /** Los nombres que hoy existen, agrupados por su nombre principal, con los sistemas que tienen cada uno. */
  private async grupos(tipo: Tipo, activos: ReadonlySet<string>): Promise<{ principal: (n: string) => string; sistemas: Map<string, Set<string>> }> {
    const [elementos, alias] = await Promise.all([this.almacen.elementos(tipo), this.almacen.alias(tipo)]);
    const principal = (n: string): string => alias.get(n) ?? n;
    const sistemas = new Map<string, Set<string>>();
    for (const e of elementos) {
      if (!activos.has(e.sistema)) continue;
      const clave = principal(e.nombre);
      (sistemas.get(clave) ?? sistemas.set(clave, new Set()).get(clave)!).add(e.sistema);
    }
    return { principal, sistemas };
  }

  async noAplica(d: { tipo: Tipo; nombre: string; sistema: string; motivo: string }, activos: ReadonlySet<string>, quien: string, ahora: Date): Promise<void> {
    if (!activos.has(d.sistema)) throw new Rechazo("Ese sistema no existe o está archivado.");
    const crudo = d.motivo.trim();
    if (crudo.length < 8) throw new Rechazo("Escribe por qué no lo necesita (una frase corta). Dentro de unos meses nadie se va a acordar.");
    if (crudo.length > MAX_MOTIVO) throw new Rechazo(`El motivo es muy largo: hasta ${MAX_MOTIVO} letras.`);
    const g = await this.grupos(d.tipo, activos);
    const nombre = g.principal(d.nombre);
    const tienen = g.sistemas.get(nombre);
    if (!tienen) throw new Rechazo("Ningún sistema tiene eso.");
    if (tienen.has(d.sistema)) throw new Rechazo("Ese sistema sí lo tiene: no se puede marcar como que no le hace falta.");
    await this.db
      .prepare(
        `INSERT INTO no_aplica (tipo, nombre, sistema, motivo, cuando, quien) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (tipo, nombre, sistema) DO UPDATE SET motivo = excluded.motivo, cuando = excluded.cuando, quien = excluded.quien`,
      )
      .bind(d.tipo, nombre, d.sistema, limpiar(crudo).texto, ahora.toISOString(), quien.slice(0, 60))
      .run();
  }

  /** Deshace un «no lo necesita», se haya escrito con el nombre principal o con otro del mismo grupo. */
  async siAplica(tipo: Tipo, nombre: string, sistema: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM no_aplica WHERE tipo = ?1 AND sistema = ?3 AND (nombre = ?2 OR nombre IN (SELECT nombre FROM alias WHERE tipo = ?1 AND canonico = ?2))")
      .bind(tipo, nombre, sistema)
      .run();
  }

  /** `otro` pasa a contarse como `nombre`. Si algún sistema tiene los dos, no pueden ser la misma cosa. */
  async unir(tipo: Tipo, nombre: string, otro: string, activos: ReadonlySet<string>, quien: string, ahora: Date): Promise<string> {
    const g = await this.grupos(tipo, activos);
    const a = g.principal(nombre.trim());
    const b = g.principal(otro.trim());
    if (!g.sistemas.has(a)) throw new Rechazo(`Ningún sistema tiene «${nombre.slice(0, 80)}».`);
    if (!g.sistemas.has(b)) throw new Rechazo(`Ningún sistema tiene «${otro.slice(0, 80)}». Escríbelo tal como sale en la Matriz.`);
    if (a === b) throw new Rechazo("Ya cuentan como la misma.");
    const los_dos = [...g.sistemas.get(a)!].filter((s) => g.sistemas.get(b)!.has(s));
    if (los_dos.length) throw new Rechazo("Hay un sistema que tiene las dos a la vez, así que son cosas distintas.");
    await this.db.batch([
      this.db.prepare("UPDATE alias SET canonico = ? WHERE tipo = ? AND canonico = ?").bind(a, tipo, b),
      this.db
        .prepare("INSERT INTO alias (tipo, nombre, canonico, quien, cuando) VALUES (?, ?, ?, ?, ?) ON CONFLICT (tipo, nombre) DO UPDATE SET canonico = excluded.canonico, quien = excluded.quien, cuando = excluded.cuando")
        .bind(tipo, b, a, quien.slice(0, 60), ahora.toISOString()),
    ]);
    return a;
  }

  async separar(tipo: Tipo, nombre: string): Promise<void> {
    await this.db.prepare("DELETE FROM alias WHERE tipo = ? AND nombre = ?").bind(tipo, nombre).run();
  }

  /** Los otros nombres que cuentan como este. */
  async otrosNombres(tipo: Tipo, principal: string): Promise<string[]> {
    const { results } = await this.db.prepare("SELECT nombre FROM alias WHERE tipo = ? AND canonico = ? ORDER BY nombre LIMIT 50").bind(tipo, principal).all<{ nombre: string }>();
    return results.map((r) => r.nombre);
  }
}
