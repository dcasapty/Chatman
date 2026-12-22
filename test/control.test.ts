/** Los fallos críticos de la revisión del 2026-12-22 y sus peores casos. Datos inventados. */
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: es un guion de Node, sin tipos.
import { armarSql } from "../scripts/restaurar.mjs";
import { candidatos } from "../src/avisos";
import { atender, tareasDeCadaHora, type Deps } from "../src/handler";
import { Respaldo, TABLAS_CON_COPIA, TABLAS_SIN_COPIA } from "../src/respaldo";
import { AHORA, CLAVE, depositoDePrueba, depsDePrueba, enviarFicha, ficha, herramienta, LLAVES, modulo } from "./datos";
import { baseDePrueba } from "./d1";

const BASE = "https://chatman.example";
const SHA = "abc1234def5678900000000000000000000000aa";
const mas = (dias: number, minutos = 0) => new Date(AHORA.getTime() + dias * 86400000 + minutos * 60000);

function mundo() {
  let ahora = AHORA;
  const base = baseDePrueba();
  const deposito = depositoDePrueba();
  const deps = depsDePrueba({ ahora: () => ahora, respaldo: new Respaldo(base, deposito) });
  return { deps, base, deposito, irA: (d: Date) => void (ahora = d) };
}

async function crear(deps: Deps, nombre: string, sistema: string, oficio = "programa"): Promise<string> {
  return (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).llave;
}
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = (await r.json()) as any;
  return { ...JSON.parse(c.result.content[0].text), esError: c.result.isError === true };
}
async function mandar(deps: Deps, sistema: string, modulos: unknown[], extra: Record<string, unknown> = {}, herramientas: unknown[] = []) {
  const r = await atender(enviarFicha(deps, sistema, { ...ficha(sistema, modulos, herramientas), ...extra }), deps);
  expect(r.status).toBe(200);
}
async function mandarContexto(deps: Deps, sistema: string, incidentes: Array<{ titulo: string; texto: string }>) {
  const r = await atender(new Request(`${BASE}/ingesta/${sistema}/contexto`, { method: "POST", headers: { Authorization: `Bearer ${LLAVES[sistema]}` }, body: JSON.stringify({ contexto_version: 1, sistema, commit: SHA, incidentes: incidentes.map((i) => ({ seccion: "Fallas", cortado: false, ...i })) }) }), deps);
  expect(r.status).toBe(200);
}
async function panel(deps: Deps, ruta: string): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}
const V1 = [modulo("mod_adjuntos", "1.0", { "a.py": "aaaaaaaa" }), modulo("mod_ventas", "1.0", { "v.py": "bbbbbbbb" })];
const V2 = [modulo("mod_adjuntos", "1.1", { "a.py": "cccccccc" }), modulo("mod_ventas", "1.0", { "v.py": "bbbbbbbb" })];
const LECCION = { clase: "implementacion", titulo: "mod_adjuntos: guardar en el depósito", pieza: "mod_adjuntos", que_se_hizo: "Heredé el modelo y añadí la variable al arranque; probé con las pruebas del módulo.", resultado: "funciono", commit: "1234567" };

describe("los incidentes salen antes de tocar la pieza", () => {
  it("una pieza que ya falló en otro sistema nunca recibe «nadie ha escrito nada»", async () => {
    const { deps } = mundo();
    await mandar(deps, "alfa", V1);
    await mandarContexto(deps, "alfa", [
      { titulo: "Los archivos se perdían al reiniciar", texto: "El módulo mod_adjuntos guardaba en el disco del contenedor." },
      { titulo: "mod_adjuntos sin depósito", texto: "Faltaba la variable." },
      { titulo: "Otra cosa", texto: "mod_adjuntos_viejo no es la misma pieza, y adjuntos de mod sueltos tampoco." },
    ]);
    const llave = await crear(deps, "Beto de Beta", "beta");
    const r = await usar(deps, llave, "antes_de_empezar", { pieza: "mod_adjuntos" });
    // El que la nombra en el título va primero; el de nombre parecido no se cuela.
    expect(r.incidentes_que_la_nombran.map((i: any) => i.titulo)).toEqual(["mod_adjuntos sin depósito", "Los archivos se perdían al reiniciar"]);
    expect(r.que_sigue).toContain("ver_incidente ANTES de tocarla");
    expect(Object.keys(r)[0]).toBe("nota");
  });

  it("si el agente escribe mal el nombre, se le dice cuál es, en vez de darle un «no hay nada» falso", async () => {
    const { deps } = mundo();
    await mandar(deps, "alfa", V1);
    const llave = await crear(deps, "Beto de Beta", "beta");
    const r = await usar(deps, llave, "antes_de_empezar", { pieza: "modulo_adjuntos" });
    expect(r.ojo).toContain("mod_adjuntos");
    expect(r.ojo).toContain("VUELVE A LLAMARME");
    expect((await usar(deps, llave, "antes_de_empezar", { pieza: "mod_adjuntos" })).ojo).toBeUndefined();
  });
});

describe("«comprobada» pide prueba", () => {
  async function conLeccion() {
    const m = mundo();
    const ana = await crear(m.deps, "Ana de Alfa", "alfa");
    const beto = await crear(m.deps, "Beto de Beta", "beta");
    const l = await usar(m.deps, ana, "registrar_leccion", LECCION);
    return { ...m, ana, beto, id: l.leccion as number };
  }

  it("con un commit inventado no sube, y se le explica; al llegar en la ficha, sube sola", async () => {
    const { deps, beto, id, irA } = await conLeccion();
    irA(mas(1));
    const dicho = await usar(deps, beto, "confirmar_leccion", { leccion: id, veredicto: "me_funciono", commit: SHA.slice(0, 9) });
    expect(dicho.confianza).toBe("sin_comprobar");
    expect(dicho.que_sigue).toContain("NO cuenta como comprobada");
    expect(dicho.a_otros).toContain("SIN prueba");
    await mandar(deps, "beta", V1, { commits: [{ sha: SHA, fecha: mas(0, 30).toISOString() }] });
    expect((await usar(deps, beto, "ver_leccion", { leccion: id })).confianza).toBe("comprobada");
  });

  it("no vale el commit de otro sistema ni uno anterior a la lección, aunque venga en otra zona horaria", async () => {
    const { deps, beto, id, irA } = await conLeccion();
    irA(mas(1));
    await usar(deps, beto, "confirmar_leccion", { leccion: id, veredicto: "me_funciono", commit: SHA.slice(0, 9) });
    await mandar(deps, "alfa", V1, { commits: [{ sha: SHA, fecha: mas(0, 30).toISOString() }] });
    expect((await usar(deps, beto, "ver_leccion", { leccion: id })).confianza).toBe("sin_comprobar");
    // Las 16:00 en +05:00 son las 11:00 universales: antes de las 15:00 de la lección, aunque el texto parezca mayor.
    await mandar(deps, "beta", V1, { commits: [{ sha: SHA, fecha: "2026-12-21T16:00:00+05:00" }] });
    expect((await usar(deps, beto, "ver_leccion", { leccion: id })).confianza).toBe("sin_comprobar");
  });

  it("«me falló» sí cuenta sin prueba (avisar de más es lo seguro), y una ficha vieja sin la lista sigue entrando", async () => {
    const { deps, beto, id } = await conLeccion();
    await mandar(deps, "beta", V1);
    await mandar(deps, "beta", V1, { commits: "esto no es una lista" });
    await mandar(deps, "beta", V1, { commits: [null, 7, { sha: "'; DROP TABLE ecos; --", fecha: "ayer" }] });
    expect((await usar(deps, beto, "confirmar_leccion", { leccion: id, veredicto: "me_fallo", donde_fallo: "github", nota: "El paso de pruebas no pasó." })).confianza).toBe("en_duda");
  });
});

describe("saber quién pregunta antes de tocar", () => {
  it("anota el cambio con quien preguntó, o sin nadie, y se lo dice al siguiente agente de ese sistema", async () => {
    const { deps, irA } = mundo();
    const ana = await crear(deps, "Ana de Alfa", "alfa");
    const beto = await crear(deps, "Beto de Beta", "beta");
    await mandar(deps, "alfa", V1);
    // La primera ficha no cuenta: todo sería «nuevo».
    expect(await deps.uso.porSistema(30, AHORA)).toEqual([]);
    // Que pregunte otro sistema no vale por este.
    await usar(deps, beto, "antes_de_empezar", { pieza: "mod_adjuntos" });
    irA(mas(1));
    await mandar(deps, "alfa", V2);
    await mandar(deps, "alfa", V2);
    expect((await deps.uso.sinPreguntar({ dias: 30, limite: 10 }, mas(1))).map((c) => `${c.nombre}/${c.que}`)).toEqual(["mod_adjuntos/cambio"]);
    expect((await usar(deps, ana, "mis_pendientes")).tu_sistema_cambio_sin_preguntar[0]).toContain("mod_adjuntos");
    expect((await usar(deps, beto, "mis_pendientes")).tu_sistema_cambio_sin_preguntar).toBeUndefined();
    await usar(deps, ana, "antes_de_empezar", { pieza: "mod_adjuntos" });
    irA(mas(3));
    await mandar(deps, "alfa", V1);
    expect((await deps.uso.porSistema(30, mas(3))).find((u) => u.sistema === "alfa")).toMatchObject({ cambios: 2, preguntados: 1 });
    // Una pregunta de hace un mes ya no vale.
    irA(mas(40));
    await mandar(deps, "alfa", V2);
    expect((await deps.uso.sinPreguntar({ sistema: "alfa", dias: 5, limite: 10 }, mas(40))).length).toBe(1);
  });

  it("preguntar por una herramienta vale por el módulo donde vive; una pieza quitada también se ve", async () => {
    const { deps, irA } = mundo();
    const ana = await crear(deps, "Ana de Alfa", "alfa");
    await mandar(deps, "alfa", V1, {}, [herramienta("ver_archivo", "11111111", { modulo: "mod_adjuntos" })]);
    await usar(deps, ana, "antes_de_empezar", { pieza: "ver_archivo" });
    irA(mas(1));
    await mandar(deps, "alfa", [V2[0]]);
    expect((await deps.uso.sinPreguntar({ dias: 30, limite: 10 }, mas(1))).map((c) => `${c.nombre}/${c.que}`)).toEqual(["mod_ventas/quitada"]);
  });

  it("un agente en bucle no llena la tabla, y un texto libre no se guarda como pieza", async () => {
    const { deps } = mundo();
    const ana = await crear(deps, "Ana de Alfa", "alfa");
    for (let i = 0; i < 5; i++) await usar(deps, ana, "antes_de_empezar", { pieza: "mod_adjuntos" });
    await usar(deps, ana, "antes_de_empezar", { pieza: "el cliente Pérez del portón azul" });
    const agente = (await deps.uso.porAgente(30, AHORA))[0];
    expect(agente.consultas).toBe(6);
    expect(await deps.uso.quienPregunto("alfa", "el cliente pérez del portón azul", AHORA)).toBe("");
  });

  it("si medir falla, el agente recibe su respuesta y la ficha entra igual", async () => {
    const { deps } = mundo();
    const roto = { ...deps, uso: Object.assign(Object.create(Object.getPrototypeOf(deps.uso)), deps.uso, { anotar: async () => { throw new Error("x"); }, compararFicha: async () => { throw new Error("x"); } }) } as Deps;
    const ana = await crear(roto, "Ana de Alfa", "alfa");
    expect((await usar(roto, ana, "antes_de_empezar", { pieza: "mod_adjuntos" })).esError).toBe(false);
    await mandar(roto, "alfa", V1);
    expect(await roto.almacen.ultimasFichas()).toHaveLength(1);
  });

  it("la pantalla de Control lo enseña y no acusa a quien todavía no mandó ficha", async () => {
    const { deps, irA } = mundo();
    await crear(deps, "Ana de Alfa", "alfa");
    await mandar(deps, "alfa", V1);
    irA(mas(1));
    await mandar(deps, "alfa", V2);
    const p = await panel(deps, "/control");
    expect(p).toContain("0 de 1");
    expect(p).toContain("<code>mod_adjuntos</code>");
    expect(p).toContain("no ha preguntado nada");
    expect(p).toContain("no se puede saber");
    expect(p).toContain("Todavía no hay ninguno completo");
    expect(p).not.toContain("Zeta <b>");
  });
});

describe("el respaldo", () => {
  async function conDatos() {
    const base = baseDePrueba();
    const deposito = depositoDePrueba();
    const llenar = async (n: number) => {
      for (let i = 0; i < n; i++) await base.prepare("INSERT INTO eventos_agente (agente, que, cuando) VALUES (?, ?, ?)").bind("Ana", `cosa ${i}`, AHORA.toISOString()).run();
    };
    return { base, deposito, llenar, respaldo: new Respaldo(base, deposito) };
  }

  it("toda tabla de la base está en la lista de las que se copian o en la de las que no", () => {
    const db = new DatabaseSync(":memory:");
    for (const a of readdirSync("migrations").sort()) db.exec(readFileSync(`migrations/${a}`, "utf8"));
    const tablas = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_buscar%'").all() as Array<{ name: string }>).map((t) => t.name).sort();
    expect([...TABLAS_CON_COPIA, ...Object.keys(TABLAS_SIN_COPIA)].sort()).toEqual(tablas);
  });

  it("ida y vuelta: la base restaurada tiene lo mismo, y el chat y la memoria se pueden buscar", async () => {
    const m = depsDePrueba();
    const base = (m.chat as unknown as { db: D1Database }).db;
    const deposito = depositoDePrueba();
    const deps = { ...m, respaldo: new Respaldo(base, deposito) };
    const ana = await crear(deps, "Ana de Alfa", "alfa");
    const beto = await crear(deps, "Beto de Beta", "beta");
    const t = await usar(deps, ana, "abrir_hilo", { tipo: "problema", titulo: "mod_adjuntos: l'arranque no abre", texto: "Tiene 'comillas'; punto y coma;\ny otra línea -- con guiones, y un acento: depósito." });
    await usar(deps, beto, "responder", { hilo: t.hilo, texto: "Lo miro en mi sistema y te cuento." });
    const l = await usar(deps, ana, "registrar_leccion", LECCION);
    await usar(deps, ana, "registrar_leccion", { ...LECCION, titulo: "mod_adjuntos: guardar en el depósito, corregida", que_se_hizo: "Lo mismo, pero con la variable puesta antes de arrancar el sistema.", reemplaza: l.leccion });
    // Una fila en CADA tabla que se copia y quedó vacía: una columna rara en una sola tumbaría toda la restauración.
    for (const tabla of TABLAS_CON_COPIA) {
      if ((await base.prepare(`SELECT 1 FROM ${tabla} LIMIT 1`).first()) !== null) continue;
      const columnas = (await base.prepare(`SELECT name, type, pk, dflt_value FROM pragma_table_info('${tabla}')`).all<{ name: string; type: string; pk: number; dflt_value: string | null }>()).results;
      const valores = columnas.map((c) => (c.name === "rol" ? "lector" : c.name === "veredicto" ? "me_fallo" : c.name === "postura" ? "lo_tengo" : c.name === "clase" && tabla === "menciones" ? "agente" : c.name === "que" && tabla === "cambios_de_pieza" ? "nueva" : ["mensaje", "hilo", "leccion"].includes(c.name) ? 1 : c.type === "INTEGER" ? 1 : (c.dflt_value ?? "'x'").replace(/'/g, "")));
      await base.prepare(`INSERT INTO ${tabla} (${columnas.map((c) => c.name).join(", ")}) VALUES (${columnas.map(() => "?").join(", ")})`).bind(...valores).run();
    }
    await tareasDeCadaHora(deps);
    expect((await deps.respaldo.ultimos())[0]).toMatchObject({ estado: "completo", dia: "2026-12-21" });

    const indice = JSON.parse(new TextDecoder().decode(deposito.objetos.get("respaldos/2026-12-21/indice.json")!));
    expect(new Set(indice.archivos.map((a: any) => a.tabla))).toEqual(new Set(TABLAS_CON_COPIA));
    const r = armarSql((n: string) => deposito.objetos.get(`respaldos/2026-12-21/${n}`)!);
    const nueva = new DatabaseSync(":memory:");
    for (const a of readdirSync("migrations").sort()) nueva.exec(readFileSync(`migrations/${a}`, "utf8"));
    nueva.exec("PRAGMA foreign_keys = ON; BEGIN;");
    nueva.exec(r.sql);
    nueva.exec("COMMIT;");
    for (const tabla of TABLAS_CON_COPIA) {
      const antes = (await base.prepare(`SELECT * FROM ${tabla} ORDER BY rowid`).all()).results;
      expect(nueva.prepare(`SELECT * FROM ${tabla} ORDER BY rowid`).all(), tabla).toEqual(antes);
    }
    expect(nueva.prepare("SELECT rowid FROM lecciones_buscar WHERE lecciones_buscar MATCH 'deposito adjuntos'").all().length).toBe(2);
    expect(nueva.prepare("SELECT rowid FROM chat_buscar WHERE chat_buscar MATCH 'comillas'").all().length).toBe(1);
    // Sobre una base que ya tiene datos no entra: no pisa nada.
    expect(() => nueva.exec(r.sql)).toThrow();
  });

  it("si un archivo está dañado o falta, la restauración no arma nada", async () => {
    const { deposito, respaldo, llenar } = await conDatos();
    await llenar(3);
    await respaldo.hacer(AHORA);
    const leer = (n: string) => deposito.objetos.get(`respaldos/2026-12-21/${n}`)!;
    expect(() => armarSql((n: string) => (n === "indice.json" ? leer(n) : new TextEncoder().encode("[]")))).toThrow(/dañado/);
    expect(() => armarSql((n: string) => { if (n !== "indice.json") throw new Error("no está"); return leer(n); })).toThrow(/no está/);
  });

  it("si R2 falla a la mitad no hay índice, queda como fallo y se reintenta; dos pasadas no lo repiten", async () => {
    const { base, deposito, llenar } = await conDatos();
    await llenar(3);
    const malo = new Respaldo(base, { ...deposito, put: async () => { throw new Error("R2 no contestó"); } });
    expect(await malo.hacer(AHORA)).toBe("fallo");
    expect(deposito.objetos.has("respaldos/2026-12-21/indice.json")).toBe(false);
    const bueno = new Respaldo(base, deposito);
    expect(await bueno.hacer(mas(0, 60))).toBe("hecho");
    expect(await bueno.hacer(mas(0, 61))).toBe("ya_estaba");
    expect(await new Respaldo(base, undefined).hacer(mas(1))).toBe("sin_deposito");
  });

  it("más de 500 filas van en varios archivos sin perder ninguna", async () => {
    const { deposito, respaldo, llenar } = await conDatos();
    await llenar(1201);
    await respaldo.hacer(AHORA);
    const indice = JSON.parse(new TextDecoder().decode(deposito.objetos.get("respaldos/2026-12-21/indice.json")!));
    expect(indice.archivos.map((a: any) => a.filas)).toEqual([500, 500, 201]);
  });

  it("si la base se vacía, avisa, y los respaldos vacíos nunca borran el bueno", async () => {
    const { base, deposito, respaldo, llenar } = await conDatos();
    await llenar(60);
    await respaldo.hacer(AHORA);
    await base.prepare("DELETE FROM eventos_agente").run();
    await respaldo.hacer(mas(1));
    const [ultimo] = await respaldo.ultimos();
    expect(ultimo.detalle).toContain("60 filas");
    const nada = { sistemas: [], hilos: [], salud: [], versiones: [], conexiones: [], agentes: [] };
    expect(candidatos({ ...nada, respaldos: await respaldo.ultimos(), ahora: mas(1) }).map((c) => c.clase)).toEqual(["respaldo"]);
    for (let d = 2; d < 45; d++) await respaldo.hacer(mas(d));
    expect(deposito.objetos.has("respaldos/2026-12-21/indice.json")).toBe(true);
    // Los vacíos viejos sí se van.
    expect(deposito.objetos.has("respaldos/2026-12-23/indice.json")).toBe(false);
    // Y si deja de hacerse, avisa a los dos días.
    expect(candidatos({ ...nada, respaldos: await respaldo.ultimos(), ahora: mas(45) })).toEqual([]);
    expect(candidatos({ ...nada, respaldos: await respaldo.ultimos(), ahora: mas(48) })[0].texto).toContain("último respaldo completo");
  });
});
