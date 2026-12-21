/** Un D1 de mentira sobre el SQLite de Node, para probar el SQL de verdad sin Cloudflare. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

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
  async run(): Promise<{ success: true }> {
    this.db.prepare(this.sql).run(...this.valores);
    return { success: true };
  }
  correr(): void {
    this.db.prepare(this.sql).run(...this.valores);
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
        for (const s of sentencias) s.correr();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return [];
    },
    exec: async (sql: string) => db.exec(sql),
  };
  return falsa as unknown as D1Database;
}
