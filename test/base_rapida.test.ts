/**
 * La base con memoria (src/base_rapida.ts): junta, recuerda, sella, se adelanta y acompaña. Lo que estas pruebas
 * cuidan por encima de todo: que NUNCA se muestre algo viejo por ahorrar un viaje.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analizar, baseRapida, MAX_CONFIANZA_MS, MAX_EDAD_MS, MAX_POR_LOTE, nuevaDespensa, type Despensa } from "../src/base_rapida";
import { baseDePrueba, medidor } from "./d1";

/** Una base de verdad (SQLite) y, encima, una o varias capas: cada capa hace de «un proceso» distinto. */
function escenario() {
  const cruda = baseDePrueba();
  const reloj = { t: 1_000_000 };
  const capa = (despensa: Despensa = nuevaDespensa()) => {
    const viajes: Array<Array<{ sql: string; motivo: string }>> = [];
    const db = baseRapida(cruda, despensa, () => reloj.t, (v) => viajes.push(v));
    return { db, viajes, despensa };
  };
  return { cruda, reloj, capa };
}
const leer = (db: D1Database, clave: string) => db.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(clave).first<{ valor: string }>();
/**
 * Lee `clave` DESPUÉS de otra lectura. La primera lectura de una visita siempre viaja a la base; es la segunda la que
 * puede salir de lo recordado, así que es la que prueba que no se sirve nada viejo.
 */
async function leerDespues(db: D1Database, clave: string): Promise<string | undefined> {
  await leer(db, "otra cosa");
  return (await leer(db, clave))?.valor;
}
const poner = (db: D1Database, clave: string, valor: string) => db.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(clave, valor).run();

describe("junta y recuerda", () => {
  it("las lecturas que salen a la vez van en un solo viaje", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    a.viajes.length = 0;
    const [x, y, z] = await Promise.all([leer(a.db, "uno"), leer(a.db, "dos"), a.db.prepare("SELECT COUNT(*) AS n FROM ajustes").first<{ n: number }>()]);
    expect([x?.valor, y, z?.n]).toEqual(["1", null, 1]);
    expect(a.viajes).toHaveLength(1);
    expect(a.viajes[0]).toHaveLength(3);
  });

  it("dos lecturas iguales a la vez se piden una sola vez, y cada quien recibe la suya", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    a.viajes.length = 0;
    const [x, y] = await Promise.all([a.db.prepare("SELECT * FROM ajustes").all<{ valor: string }>(), a.db.prepare("SELECT * FROM ajustes").all<{ valor: string }>()]);
    expect(a.viajes[0]).toHaveLength(1);
    x.results[0].valor = "tocado";
    expect(y.results[0].valor).toBe("1");
  });

  it("lo ya leído no vuelve a viajar; y en la visita siguiente basta un viaje para comprobar los sellos", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await leer(a.db, "uno");
    a.viajes.length = 0;
    expect((await leer(a.db, "uno"))?.valor).toBe("1");
    expect(a.viajes).toHaveLength(0);
    a.db.visita();
    expect((await leer(a.db, "uno"))?.valor).toBe("1");
    expect((await leer(a.db, "uno"))?.valor).toBe("1");
    expect(a.viajes).toHaveLength(1);
  });

  it("quien recibe una lectura puede cambiarla sin estropear lo recordado", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    const primera = await a.db.prepare("SELECT * FROM ajustes").all<{ valor: string }>();
    primera.results[0].valor = "tocado";
    primera.results.push({ valor: "de más" });
    const segunda = await a.db.prepare("SELECT * FROM ajustes").all<{ valor: string }>();
    expect(segunda.results).toEqual([{ clave: "uno", valor: "1" }]);
  });

  it("más lecturas de las que caben en un viaje salen en varios, a la vez, y todas llegan", async () => {
    const { capa } = escenario();
    const a = capa();
    const n = MAX_POR_LOTE + 5;
    const todas = await Promise.all(Array.from({ length: n }, (_, i) => leer(a.db, `c${i}`)));
    expect(todas.every((x) => x === null)).toBe(true);
    expect(a.viajes).toHaveLength(2);
  });

  it("una consulta mal escrita falla ella sola: las que viajaban con ella llegan", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    const [buena, mala] = await Promise.allSettled([leer(a.db, "uno"), a.db.prepare("SELECT no_existe FROM ajustes").all()]);
    expect(buena.status === "fulfilled" && buena.value?.valor).toBe("1");
    expect(mala.status).toBe("rejected");
  });
});

describe("nunca muestra algo viejo", () => {
  it("lo que escribe la misma visita se ve enseguida", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    expect((await leer(a.db, "uno"))?.valor).toBe("1");
    await poner(a.db, "uno", "2");
    expect((await leer(a.db, "uno"))?.valor).toBe("2");
    await a.db.batch([a.db.prepare("UPDATE ajustes SET valor = '3' WHERE clave = 'uno'"), a.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('dos', 'x')")]);
    expect([(await leer(a.db, "uno"))?.valor, (await leer(a.db, "dos"))?.valor]).toEqual(["3", "x"]);
  });

  it("lo que escribe OTRO proceso se ve en la visita siguiente, aunque aquí estuviera recordado", async () => {
    const { capa } = escenario();
    const a = capa();
    const b = capa();
    await poner(a.db, "uno", "1");
    expect(await leerDespues(b.db, "uno")).toBe("1");
    b.viajes.length = 0;
    b.db.visita();
    expect(await leerDespues(b.db, "uno")).toBe("1");
    // Nada cambió: bastó el viaje que comprueba los sellos.
    expect(b.viajes).toHaveLength(1);
    await poner(a.db, "uno", "2");
    b.db.visita();
    expect(await leerDespues(b.db, "uno")).toBe("2");
    // Y al revés, borrando.
    await leerDespues(a.db, "uno");
    await b.db.prepare("DELETE FROM ajustes WHERE clave = ?").bind("uno").run();
    a.db.visita();
    expect(await leerDespues(a.db, "uno")).toBeUndefined();
  });

  it("dos visitas del mismo proceso comparten lo recordado, y la escritura de una la ve la otra", async () => {
    const { capa } = escenario();
    const despensa = nuevaDespensa();
    const a = capa(despensa);
    const b = capa(despensa);
    await poner(a.db, "uno", "1");
    await leer(a.db, "uno");
    expect(await leerDespues(b.db, "uno")).toBe("1");
    await poner(a.db, "uno", "2");
    b.db.visita();
    expect(await leerDespues(b.db, "uno")).toBe("2");
  });

  it("un trabajo largo vuelve a pedir los sellos cada poco: no se fía de los que trajo al empezar", async () => {
    const { capa, reloj } = escenario();
    const a = capa();
    const b = capa();
    await poner(a.db, "uno", "1");
    await leerDespues(b.db, "uno");
    await poner(a.db, "uno", "2");
    // Sin visita nueva y sin que pase el tiempo, el trabajo sigue con lo que trajo al empezar...
    expect(await leerDespues(b.db, "uno")).toBe("1");
    // ...pero pasado el rato de confianza vuelve a preguntar.
    reloj.t += MAX_CONFIANZA_MS + 1;
    expect(await leerDespues(b.db, "uno")).toBe("2");
  });

  it("si alguien toca la base por fuera (a mano), lo recordado caduca solo", async () => {
    const { capa, cruda, reloj } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await leer(a.db, "uno");
    await cruda.prepare("UPDATE ajustes SET valor = 'a mano' WHERE clave = 'uno'").run();
    // La primera lectura de cada visita siempre viaja; es en las siguientes donde lo recordado podría quedarse viejo.
    const visitar = () => (a.db.visita(), leerDespues(a.db, "uno"));
    expect(await visitar()).toBe("1");
    reloj.t += MAX_EDAD_MS;
    expect(await visitar()).toBe("a mano");
  });

  it("una escritura cuya tabla no se entiende hace olvidar todo", async () => {
    const { capa } = escenario();
    const a = capa();
    const b = capa();
    await poner(a.db, "uno", "1");
    await leerDespues(b.db, "uno");
    expect(analizar("WITH x AS (SELECT 1) UPDATE ajustes SET valor = '9'")).toEqual({ lee: false, tabla: "*" });
    await a.db.prepare("WITH x AS (SELECT 1) UPDATE ajustes SET valor = '9'").run();
    b.db.visita();
    expect(await leerDespues(b.db, "uno")).toBe("9");
  });

  it("la restauración cambia el sello general: nada recordado se da por bueno", async () => {
    const { capa, cruda } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await leerDespues(a.db, "uno");
    await cruda.prepare("UPDATE ajustes SET valor = 'restaurado' WHERE clave = 'uno'").run();
    a.db.visita();
    expect(await leerDespues(a.db, "uno")).toBe("1");
    await cruda.prepare("INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n").run();
    a.db.visita();
    expect(await leerDespues(a.db, "uno")).toBe("restaurado");
  });

  it("las búsquedas de texto no se recuerdan (las alimenta un disparador, no una escritura con nombre)", () => {
    const a = analizar("SELECT rowid FROM hilos_buscar WHERE hilos_buscar MATCH ?");
    expect(a.lee && a.recordable).toBe(false);
    const b = analizar("SELECT * FROM hilos WHERE id IN (SELECT rowid FROM chat_buscar WHERE chat_buscar MATCH ?)");
    expect(b.lee && b.recordable).toBe(false);
  });

  it("lo que mira el reloj de la propia base tampoco", () => {
    for (const sql of ["SELECT * FROM avisos WHERE creado > datetime('now')", "SELECT strftime('%s', 'now') AS t", "SELECT random() AS r", "SELECT CURRENT_TIMESTAMP AS t"]) {
      const a = analizar(sql);
      expect(a.lee && a.recordable, sql).toBe(false);
    }
  });

  it("un dato que no es texto ni número (un archivo) no se recuerda ni se confunde con otro", async () => {
    const { capa } = escenario();
    const a = capa();
    const [x, y] = await Promise.all([
      a.db.prepare("SELECT length(?) AS n").bind(new Uint8Array([1, 2, 3])).first<{ n: number }>(),
      a.db.prepare("SELECT length(?) AS n").bind(new Uint8Array([1, 2, 3, 4, 5])).first<{ n: number }>(),
    ]);
    expect([x?.n, y?.n]).toEqual([3, 5]);
    expect(a.despensa.entradas.size).toBe(0);
  });

  it("las tablas de una consulta son todas sus palabras: sobra alguna, nunca falta", () => {
    const a = analizar("SELECT m.*, h.titulo FROM mensajes m JOIN hilos h ON h.id = m.hilo WHERE m.id IN (SELECT mensaje FROM menciones WHERE visto = '')");
    expect(a.lee && ["mensajes", "hilos", "menciones"].every((t) => a.palabras.includes(t))).toBe(true);
  });

  it("escribir se reconoce por su tabla", () => {
    expect(analizar("INSERT OR IGNORE INTO avisos (clave) VALUES (?)")).toEqual({ lee: false, tabla: "avisos" });
    expect(analizar("  update hilos SET estado = ? WHERE id = ?")).toEqual({ lee: false, tabla: "hilos" });
    expect(analizar("DELETE FROM borradores WHERE persona = ?")).toEqual({ lee: false, tabla: "borradores" });
    expect(analizar("INSERT INTO envios (clave) VALUES (?) ON CONFLICT (clave) DO NOTHING RETURNING clave")).toEqual({ lee: false, tabla: "envios" });
  });

  it("los disparadores de la base solo escriben en los buscadores, y no hay borrados en cascada", () => {
    // Si un día un disparador escribe en otra tabla, esa tabla cambiaría sin que su sello cambie: hay que enseñárselo
    // a src/base_rapida.ts antes de agregarlo.
    const sql = readdirSync("migrations").sort().map((f) => readFileSync(`migrations/${f}`, "utf8")).join("\n");
    const disparadores = sql.match(/CREATE TRIGGER[\s\S]*?END;/gi) ?? [];
    expect(disparadores.length).toBeGreaterThan(0);
    for (const d of disparadores) {
      const destinos = [...d.matchAll(/(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+([a-z_]+)/gi)].map((m) => m[1]);
      expect(destinos.length, d).toBeGreaterThan(0);
      for (const destino of destinos) expect(destino, d).toMatch(/_buscar$/);
    }
    expect(sql).not.toMatch(/ON\s+(DELETE|UPDATE)\s+(CASCADE|SET)/i);
  });
});

describe("se adelanta y acompaña", () => {
  it("la segunda visita a la misma pantalla manda en el primer viaje lo que leyó la primera", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await poner(a.db, "dos", "2");
    const pantalla = async () => {
      a.db.visita();
      a.db.repetir("GET /ejemplo");
      // Una lectura detrás de otra, como hace el código de una pantalla.
      const uno = await leer(a.db, "uno");
      const dos = await leer(a.db, "dos");
      const cuantos = await a.db.prepare("SELECT COUNT(*) AS n FROM ajustes").first<{ n: number }>();
      return [uno?.valor, dos?.valor, cuantos?.n];
    };
    a.viajes.length = 0;
    expect(await pantalla()).toEqual(["1", "2", 2]);
    a.viajes.length = 0;
    expect(await pantalla()).toEqual(["1", "2", 2]);
    expect(a.viajes).toHaveLength(1);
    // Otro proceso cambia algo: sigue siendo un solo viaje, y llega lo nuevo.
    const b = capa();
    await poner(b.db, "dos", "22");
    await poner(b.db, "tres", "3");
    a.viajes.length = 0;
    expect(await pantalla()).toEqual(["1", "22", 3]);
    expect(a.viajes).toHaveLength(1);
  });

  it("lo que ya va camino a la base no se pide otra vez: lo adelantado y lo que el código pide un instante después son un solo viaje", async () => {
    const { capa } = escenario();
    const despensa = nuevaDespensa();
    const a = capa(despensa);
    const b = capa(despensa);
    await poner(a.db, "uno", "1");
    await poner(a.db, "dos", "2");
    const pantalla = async (fiarse: boolean) => {
      b.db.visita(fiarse);
      b.db.repetir("GET /ejemplo");
      // Como en vivo: el código de la pantalla llega a sus lecturas cuando lo adelantado ya salió y todavía no vuelve.
      await new Promise((r) => setTimeout(r, 1));
      const [uno, dos] = await Promise.all([leer(b.db, "uno"), leer(b.db, "dos")]);
      return [uno?.valor, dos?.valor];
    };
    medidor.demora = 8;
    try {
      await pantalla(false);
      await pantalla(false);
      // El mismo proceso atiende a un agente que escribe: desde ahí sabe que lo recordado de esa tabla ya no sirve.
      await poner(a.db, "dos", "22");
      b.viajes.length = 0;
      expect(await pantalla(true)).toEqual(["1", "22"]);
      expect(b.viajes.filter((v) => v.some((x) => x.motivo !== "comprobación"))).toHaveLength(1);
      // Y sin fiarse de la memoria, igual.
      await poner(a.db, "uno", "11");
      b.viajes.length = 0;
      expect(await pantalla(false)).toEqual(["11", "22"]);
      expect(b.viajes).toHaveLength(1);
    } finally {
      medidor.demora = 0;
    }
  });

  it("lo que salió antes de una escritura no se le da a quien lee después de ella", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    medidor.demora = 8;
    try {
      a.db.visita();
      const antes = leer(a.db, "uno");
      await new Promise((r) => setTimeout(r, 1));
      const escrito = poner(a.db, "uno", "2");
      const despues = escrito.then(() => leer(a.db, "uno"));
      expect((await antes)?.valor).toBe("1");
      expect((await despues)?.valor).toBe("2");
    } finally {
      medidor.demora = 0;
    }
  });

  it("adelantarse no cambia qué se lee: otra pantalla no recibe las lecturas de esta", async () => {
    const { capa } = escenario();
    const a = capa();
    a.db.visita();
    a.db.repetir("GET /una");
    await leer(a.db, "uno");
    a.viajes.length = 0;
    a.db.visita();
    a.db.repetir("GET /otra");
    await leer(a.db, "dos");
    // Un viaje busca si hay una instantánea guardada de esa pantalla (no la hay) y otro lee lo que pidió: nada de la otra.
    expect(a.viajes.map((v) => v[0].motivo)).toEqual(["instantánea", "nueva"]);
    expect(a.viajes[1].map((x) => x.sql)).toHaveLength(1);
  });

  it("al escribir, lo que la pantalla leyó de esa tabla la vez anterior vuelve fresco en el mismo viaje", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    const accion = async (valor: string) => {
      a.db.visita();
      a.db.repetir("POST /guardar");
      await poner(a.db, "uno", valor);
      return (await leer(a.db, "uno"))?.valor;
    };
    expect(await accion("2")).toBe("2");
    a.viajes.length = 0;
    expect(await accion("3")).toBe("3");
    // Un viaje con lo adelantado, la escritura y, a su lado, su compañía. La lectura de después no hizo otro viaje.
    expect(a.viajes.map((v) => v[0].motivo).sort()).toEqual(["compañía", "escritura", "primer viaje"]);
  });

  it("una lectura de compañía que falla no tumba la escritura", async () => {
    const { capa, cruda } = escenario();
    const a = capa();
    a.db.visita();
    a.db.repetir("POST /guardar");
    await a.db.prepare("SELECT clase FROM avisos_apagados WHERE quien IN (SELECT valor FROM ajustes) LIMIT 5").all();
    // La tabla que esa lectura usaba desaparece por fuera: la próxima vez, de compañía, fallará.
    await cruda.exec("DROP TABLE avisos_apagados");
    a.db.visita();
    a.db.repetir("POST /guardar");
    await poner(a.db, "uno", "escrito");
    expect((await cruda.prepare("SELECT valor FROM ajustes WHERE clave = 'uno'").first<{ valor: string }>())?.valor).toBe("escrito");
    expect((await leer(a.db, "uno"))?.valor).toBe("escrito");
  });

  it("la escritura sale una sola vez, tal cual: la compañía va en otro lote", async () => {
    const { capa, cruda } = escenario();
    const lotes: string[][] = [];
    const espiada = { ...cruda, prepare: (sql: string) => cruda.prepare(sql), batch: (l: D1PreparedStatement[]) => (lotes.push(l.map((x) => (x as unknown as { sql: string }).sql)), cruda.batch(l)) } as unknown as D1Database;
    const db = baseRapida(espiada, nuevaDespensa(), () => 0);
    for (const valor of ["1", "2"]) {
      db.visita();
      db.repetir("POST /guardar");
      lotes.length = 0;
      await poner(db, "uno", valor);
      await leer(db, "uno");
    }
    const conEscritura = lotes.filter((l) => l.some((sql) => /^INSERT INTO ajustes/.test(sql)));
    expect(conEscritura).toHaveLength(1);
    // En el lote de la escritura van ella y su sello, y nada más.
    expect(conEscritura[0].filter((sql) => /^SELECT/.test(sql))).toEqual([]);
  });

  it("una escritura que falla, falla igual que siempre, y no deja nada a medias", async () => {
    const { capa, cruda } = escenario();
    const a = capa();
    a.db.visita();
    a.db.repetir("POST /guardar");
    await leer(a.db, "uno");
    a.db.visita();
    a.db.repetir("POST /guardar");
    await expect(a.db.batch([a.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('a', '1')"), a.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('a', '2')")])).rejects.toThrow();
    expect(await cruda.prepare("SELECT COUNT(*) AS n FROM ajustes").first<{ n: number }>()).toEqual({ n: 0 });
  });
});

describe("responde de memoria y lo comprueba después", () => {
  const sinLoDeAlLado = <T extends { motivo: string }>(viajes: T[][]): T[][] => viajes.filter((v) => !v.every((x) => x.motivo === "comprobación" || x.motivo === "después de responder"));

  it("un proceso que todavía no vio la base no se fía de nada", async () => {
    const { capa } = escenario();
    const a = capa();
    a.db.visita(true);
    expect(a.db.deMemoria()).toBe(false);
    expect(await a.db.comprobar()).toBe(false);
  });

  it("lo ya visto se sirve sin esperar a la base, y la comprobación dice que no cambió nada", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await leerDespues(a.db, "uno");
    a.viajes.length = 0;
    a.db.visita(true);
    expect(a.db.deMemoria()).toBe(true);
    expect(await leerDespues(a.db, "uno")).toBe("1");
    expect(sinLoDeAlLado(a.viajes)).toHaveLength(0);
    expect(await a.db.comprobar()).toBe(false);
    expect(a.viajes.map((v) => v[0].motivo)).toEqual(["comprobación"]);
  });

  it("si otro proceso escribió, lo servido era viejo: la comprobación lo dice y la visita siguiente llega exacta", async () => {
    const { capa, cruda, reloj } = escenario();
    const a = capa();
    // Como en vivo, la base de este proceso tarda en contestar: la página sale antes de que vuelva la comprobación.
    const lenta = { ...cruda, prepare: (sql: string) => cruda.prepare(sql), batch: async (l: D1PreparedStatement[]) => (await new Promise((listo) => setTimeout(listo, 5)), cruda.batch(l)) } as unknown as D1Database;
    const b = { db: baseRapida(lenta, nuevaDespensa(), () => reloj.t) };
    await poner(a.db, "uno", "1");
    await leerDespues(b.db, "uno");
    await poner(a.db, "uno", "2");
    b.db.visita(true);
    expect(await leerDespues(b.db, "uno")).toBe("1");
    expect(await b.db.comprobar()).toBe(true);
    // En la misma visita, lo que se lea después de comprobar ya es exacto.
    expect(await leerDespues(b.db, "uno")).toBe("2");
    // Y durante un momento no se responde de memoria: la página que se recarga sola llega leída de la base.
    b.db.visita(true);
    expect(b.db.deMemoria()).toBe(false);
    expect(await leerDespues(b.db, "uno")).toBe("2");
    reloj.t += 5000;
    b.db.visita(true);
    expect(b.db.deMemoria()).toBe(true);
    expect(await leerDespues(b.db, "uno")).toBe("2");
    expect(await b.db.comprobar()).toBe(false);
  });

  it("lo que escribió este mismo proceso nunca se sirve viejo, ni de memoria", async () => {
    const { capa } = escenario();
    const despensa = nuevaDespensa();
    const a = capa(despensa);
    const b = capa(despensa);
    await poner(a.db, "uno", "1");
    await leerDespues(b.db, "uno");
    await poner(a.db, "uno", "2");
    b.db.visita(true);
    expect(await leerDespues(b.db, "uno")).toBe("2");
    expect(await b.db.comprobar()).toBe(false);
  });

  it("si la base no contesta a la comprobación, no se da nada más por bueno", async () => {
    const { capa, cruda } = escenario();
    const rota = { caida: false };
    const frente = { ...cruda, prepare: (sql: string) => cruda.prepare(sql), batch: (l: D1PreparedStatement[]) => (rota.caida ? Promise.reject(new Error("sin base")) : cruda.batch(l)) } as unknown as D1Database;
    const db = baseRapida(frente, nuevaDespensa(), () => 0);
    void capa;
    await poner(db, "uno", "1");
    await leerDespues(db, "uno");
    rota.caida = true;
    db.visita(true);
    expect(await leerDespues(db, "uno")).toBe("1");
    expect(await db.comprobar()).toBe(false);
    // Vuelve la base, con un cambio hecho por fuera: como ya no se fía de nada, lo lee de ella.
    rota.caida = false;
    await cruda.prepare("UPDATE ajustes SET valor = 'por fuera' WHERE clave = 'uno'").run();
    expect((await leer(db, "uno"))?.valor).toBe("por fuera");
  });

  it("los guiones de las pantallas se guardan, y un proceso recién despierto deja listas todas con ver una", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    await poner(a.db, "dos", "2");
    const pantalla = async (c: ReturnType<typeof capa>, clave: string, lee: string, fiarse = false) => {
      c.db.visita(fiarse);
      c.db.repetir(clave);
      const valor = await leerDespues(c.db, lee);
      await c.db.despues("7", ["GET / 7", "GET /chat 7"]);
      return valor;
    };
    await pantalla(a, "GET / 7", "uno");
    await pantalla(a, "GET /chat 7", "dos");
    // Otro proceso, recién despierto: ve una sola pantalla...
    const b = capa();
    expect(await pantalla(b, "GET / 7", "uno")).toBe("1");
    // ...y la otra ya está lista sin haberla abierto nunca aquí.
    b.viajes.length = 0;
    expect(await pantalla(b, "GET /chat 7", "dos", true)).toBe("2");
    expect(sinLoDeAlLado(b.viajes)).toHaveLength(0);
    // Lo de otra persona no se trae ni se mezcla.
    const c = capa();
    c.db.visita();
    await c.db.despues("8", ["GET / 8"]);
    c.viajes.length = 0;
    c.db.visita(true);
    c.db.repetir("GET / 8");
    await leerDespues(c.db, "uno");
    expect(sinLoDeAlLado(c.viajes).length).toBeGreaterThan(0);
  });

  it("un guion guardado que no se entiende no rompe nada", async () => {
    const { capa, cruda } = escenario();
    await cruda.prepare("INSERT INTO guiones (clave, grupo, pasos) VALUES ('GET / 7', '7', 'esto no es una lista'), ('GET /chat 7', '7', '[{\"sql\":\"SELECT no_existe FROM nada\",\"valores\":[]},{\"sql\":\"DELETE FROM ajustes\",\"valores\":[]}]')").run();
    const a = capa();
    await poner(a.db, "uno", "1");
    a.db.visita();
    await a.db.despues("7", ["GET / 7", "GET /chat 7"]);
    // Ni se cayó, ni corrió lo que no era una lectura.
    expect(await leerDespues(a.db, "uno")).toBe("1");
  });

  it("un proceso recién despierto arma la pantalla con su instantánea: un viaje, y solo vuelve a leer lo que cambió", async () => {
    const { capa } = escenario();
    const a = capa();
    await poner(a.db, "uno", "1");
    const pantalla = async (c: ReturnType<typeof capa>) => {
      c.db.visita();
      c.db.repetir("GET /ejemplo 7");
      // Lecturas seguidas, una detrás de otra, como en una pantalla de verdad: sin ayuda serían tres viajes.
      const uno = (await leer(c.db, "uno"))?.valor;
      const cuantos = (await c.db.prepare("SELECT COUNT(*) AS n FROM ajustes").first<{ n: number }>())?.n;
      const apagados = (await c.db.prepare("SELECT COUNT(*) AS n FROM avisos_apagados").first<{ n: number }>())?.n;
      await c.db.despues("7", []);
      return [uno, cuantos, apagados];
    };
    expect(await pantalla(a)).toEqual(["1", 1, 0]);
    // Otro proceso, sin nada en memoria.
    const b = capa();
    expect(await pantalla(b)).toEqual(["1", 1, 0]);
    expect(sinLoDeAlLado(b.viajes).map((v) => v[0].motivo)).toEqual(["instantánea"]);
    // Alguien cambia una tabla: el siguiente proceso recién despierto usa lo que sigue valiendo y lee lo demás.
    await poner(a.db, "dos", "2");
    const c = capa();
    expect(await pantalla(c)).toEqual(["1", 2, 0]);
    const viajes = sinLoDeAlLado(c.viajes);
    expect(viajes.map((v) => v[0].motivo)).toEqual(["instantánea", "nueva"]);
    // Lo de la tabla que no cambió (avisos_apagados) no se volvió a pedir.
    expect(viajes[1].some((x) => x.sql.includes("avisos_apagados"))).toBe(false);
  });

  it("una instantánea guardada con un sello que ya no es el de hoy no se usa", async () => {
    const { capa, cruda } = escenario();
    const a = capa();
    await poner(a.db, "uno", "de verdad");
    const paso = { sql: "SELECT valor FROM ajustes WHERE clave = ?", valores: ["uno"], sellos: [["*", ""], ["ajustes", "un-sello-viejo"]], filas: [{ valor: "guardado viejo" }] };
    await cruda.prepare("INSERT INTO guiones (clave, grupo, pasos) VALUES ('GET /ejemplo 7', '7', ?)").bind(JSON.stringify([paso, { ...paso, sellos: [["ajustes", "x"]] }, { ...paso, sellos: "mal" }])).run();
    const b = capa();
    b.db.visita();
    b.db.repetir("GET /ejemplo 7");
    expect((await leer(b.db, "uno"))?.valor).toBe("de verdad");
  });
});
