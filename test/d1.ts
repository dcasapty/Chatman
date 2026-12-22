/** Un D1 de mentira sobre el SQLite de Node, para probar el SQL de verdad sin Cloudflare. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/** Como D1: cada escritura dice cuántas filas cambió. */
interface Resultado {
  success: true;
  meta: { changes: number };
}

class Sentencia {
  constructor(private readonly db: DatabaseSync, private readonly sql: string, private readonly valores: SQLInputValue[] = []) {}
  bind(...valores: SQLInputValue[]): Sentencia {
    return new Sentencia(this.db, this.sql, valores);
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.valores) as T[] };
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.valores) as T | undefined) ?? null;
  }
  async run(): Promise<Resultado> {
    return this.correr();
  }
  correr(): Resultado {
    return { success: true, meta: { changes: Number(this.db.prepare(this.sql).run(...this.valores).changes) } };
  }
}

export function baseDePrueba(): D1Database {
  const db = new DatabaseSync(":memory:");
  for (const archivo of readdirSync("migrations").sort()) db.exec(readFileSync(`migrations/${archivo}`, "utf8"));
  const falsa = {
    prepare: (sql: string) => new Sentencia(db, sql),
    // Como D1: todo el lote o nada.
    batch: async (sentencias: Sentencia[]) => {
      db.exec("BEGIN");
      try {
        const resultados = sentencias.map((s) => s.correr());
        db.exec("COMMIT");
        return resultados;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    exec: async (sql: string) => db.exec(sql),
  };
  return falsa as unknown as D1Database;
}
