/** Chatman como negocio, las rondas de cada agente y un «sí» que dice hasta dónde llega. Datos inventados. */
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { revisarAvisos } from "../src/tareas";
import { diaDeLaSemana, enDoce, rondaDeAhora } from "../src/rondas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  try { return { ...JSON.parse(result.content[0].text), esError: result.isError }; } catch { return { texto: result.content[0].text, esError: result.isError }; }
}
async function escenario(reloj = { ahora: AHORA }) {
  const deps = depsDePrueba();
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db;
  await db.prepare("INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso) VALUES ('chatman', 'Chatman', '', '2026-01-01', 'cuenta/chatman', 'otro', 5)").run();
  await deps.registro.cargar(reloj.ahora);
  deps.sistemas = deps.registro.activos;
  const de = async (nombre: string, sistema: string) => deps.chat.crearAgente({ nombre, sistema, oficio: "programa" }, reloj.ahora);
  const [ana, beto] = [await de("Ana", "alfa"), await de("Beto", "beta")];
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = async (ruta: string, datos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  return { deps, db, ana, beto, ver, enviar };
}
const PIDE = { clase: "permiso", titulo: "Arreglar el arranque del módulo de prueba", pregunta: "¿Arreglo el arranque y lo publico?", motivo: "Tarda el doble desde el último cambio que se subió.", si_dice_que_si: "Lo arreglo hoy y arranca más rápido.", se_puede_deshacer: "facil" };

describe("Chatman es un negocio más", () => {
  it("quien se crea ya está en su equipo, escribe en su sala, y no sale en la comparación", async () => {
    const { deps, ana, beto, ver } = await escenario();
    expect(ana.agente.invitado).toEqual(["chatman"]);
    expect((await usar(deps, ana.llave, "decir", { sala: "chatman", texto: "El chat tarda al abrir." })).publicado).toBe(true);
    expect((await deps.chat.pendientes(beto.agente)).length).toBe(1);
    expect((await deps.chat.corriente({ sala: "entre" })).mensajes).toEqual([]);
    const inicio = await ver("/");
    expect(inicio).toContain("Lo mejoran todos los agentes");
    expect(await ver("/matriz")).not.toContain("Chatman todavía");
    expect(await ver("/matriz")).not.toMatch(/con=chatman/);
  });

  it("lo resuelto en Chatman insiste en mi_turno aunque ya se haya leído: ningún agente es «de» Chatman", async () => {
    const { deps, ana, beto } = await escenario();
    const { hilo } = await usar(deps, beto.llave, "abrir_hilo", { tipo: "problema", para: "chatman", titulo: "El chat tarda mucho al abrir", texto: "Pasa al entrar desde el celular." });
    await usar(deps, beto.llave, "resolver_hilo", { hilo, texto: "Ya abre rápido.", commit: "abc1234" });
    await usar(deps, ana.llave, "ver_hilo", { hilo });
    expect(JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora)).toContain("lo compruebe");
  });
});

describe("las rondas", () => {
  it("cae en la última que ya empezó hoy, en hora de Panamá; quien llega un poco antes ya está en la suya", () => {
    const r = (id: number, hora: string) => ({ id, agente_id: 1, sistema: "alfa", hora, foco: "x" });
    const suyas = [r(2, "14:20"), r(1, "08:20"), r(3, "20:20")];
    const a = (hora: string) => rondaDeAhora(suyas, new Date(`2026-12-22T${hora}:00Z`))!.id;
    expect(a("06:00")).toBe(1); // la 1 a. m.: todavía no empieza ninguna
    expect(a("13:19")).toBe(1);
    expect(a("19:05")).toBe(2); // 2:05 p. m.
    expect(a("23:00")).toBe(2);
    expect(rondaDeAhora([], AHORA)).toBeUndefined();
    expect(diaDeLaSemana(new Date("2026-12-28T03:00:00Z"))).toBe(7); // domingo en Panamá, lunes en Londres
    expect(diaDeLaSemana(new Date("2026-12-28T12:00:00Z"))).toBe(1);
    expect([enDoce("00:05"), enDoce("12:30"), enDoce("19:10")]).toEqual(["12:05 a. m.", "12:30 p. m.", "7:10 p. m."]);
  });

  it("mi_turno dice en qué negocio trabajar, con quién y qué día es, y sin pendientes no manda a terminar", async () => {
    const reloj = { ahora: new Date("2026-12-25T19:20:00Z") }; // viernes, 2:20 p. m.
    const { deps, ana, beto } = await escenario(reloj);
    await deps.rondas.sumar({ agente: ana.agente, sistema: "alfa", hora: "08:20", foco: "Lo pendiente de Alfa." });
    await deps.rondas.sumar({ agente: ana.agente, sistema: "chatman", hora: "14:20", foco: "Programar una mejora de Chatman." });
    await deps.rondas.sumar({ agente: beto.agente, sistema: "chatman", hora: "15:30", foco: "Revisar lo de Ana." });
    const t = await usar(deps, ana.llave, "mi_turno");
    expect(t.tu_ronda).toMatchObject({ negocio: "Chatman", sala: "chatman", hora: "14:20", la_comparten: ["Beto"] });
    expect(t.tus_horas).toContain("08:20 Alfa · 14:20 Chatman");
    expect(t.que_sigue).toContain("tu_ronda");
    expect(t.que_sigue).not.toContain("Si no, termina la sesión");
    expect(t.repaso_de_hoy).toBeUndefined(); // hoy toca Chatman y ya está en él
    reloj.ahora = new Date("2026-12-25T13:20:00Z");
    expect((await usar(deps, ana.llave, "mi_turno")).repaso_de_hoy).toMatchObject({ sala: "chatman" });
    // Sin rondas, todo sigue como antes.
    const { deps: otra, ana: sola } = await escenario();
    expect((await usar(otra, sola.llave, "mi_turno")).que_sigue).toContain("termina la sesión");
  });

  it("la persona dueña suma, quita y cambia el día; no se le da una ronda a quien no participa, ni dos a la misma hora", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const id = String(ana.agente.id);
    expect((await enviar("/rondas/sumar", { agente: id, sistema: "chatman", hora: "14:20", foco: "Programar una mejora." })).status).toBe(303);
    expect(await ver("/rondas")).toContain("2:20 p. m.");
    for (const mal of [{ sistema: "beta", hora: "15:00", foco: "Programar algo." }, { sistema: "alfa", hora: "14:20", foco: "Programar algo." }, { sistema: "alfa", hora: "25:00", foco: "Programar algo." }, { sistema: "alfa", hora: "15:00", foco: "algo" }])
      expect((await enviar("/rondas/sumar", { agente: id, ...mal })).status, JSON.stringify(mal)).toBe(400);
    expect(await deps.rondas.todas()).toHaveLength(1);
    expect((await enviar("/rondas/repaso", { sistema: "alfa", dia: "3" })).status).toBe(303);
    expect(await ver("/rondas")).toContain("los <strong>miércoles</strong>");
    expect((await enviar("/rondas/quitar", { id: String((await deps.rondas.todas())[0].id) })).status).toBe(303);
    expect(await deps.rondas.todas()).toHaveLength(0);
  });
});

describe("un «sí» que se entiende y se cumple", () => {
  it("dice hasta dónde llega; el agente lo ve en cada visita hasta que cuenta cómo quedó, y la persona lo ve hecho", async () => {
    const { deps, ana, beto, ver, enviar } = await escenario();
    expect((await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, alcance: "todo" })).esError).toBe(true);
    await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, alcance: "produccion" });
    expect(await ver("/")).toContain("lo publique en vivo");
    await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera" });
    const t1 = await usar(deps, ana.llave, "mi_turno");
    expect(t1.decidio_la_persona_duena[0].decision).toContain("PUBLICARLO EN PRODUCCIÓN");
    expect(t1.decidio_la_persona_duena[0].decision).toContain("no se lo vuelvas a preguntar");
    // La sesión se cayó sin hacer nada: en la siguiente visita vuelve a salir.
    for (let i = 0; i < 2; i++) expect((await usar(deps, ana.llave, "mi_turno")).haz_ahora[0]).toMatchObject({ herramienta: "tomar_propuesta", argumentos: { propuesta: 1 } });
    expect(await ver("/propuestas?ver=camino")).toContain("Falta hacerlo");
    // Lo cuenta quien lo pidió o quien está en ese negocio; Beto no está en Alfa.
    expect((await usar(deps, beto.llave, "informar_resultado", { propuesta: 1, salio: "bien", resultado: "Quedó publicado en vivo." })).esError).toBe(true);
    await usar(deps, ana.llave, "informar_resultado", { propuesta: 1, salio: "mal", resultado: "Las pruebas del arranque no pasan todavía." });
    expect(await ver("/propuestas?ver=camino")).toContain("Las pruebas del arranque no pasan todavía.");
    expect((await usar(deps, ana.llave, "mi_turno")).haz_ahora[0].haz).toContain("salió mal");
    await usar(deps, ana.llave, "informar_resultado", { propuesta: 1, salio: "bien", resultado: "Ya está en vivo y arranca en la mitad." });
    expect((await usar(deps, ana.llave, "mi_turno")).haz_ahora).toEqual([]);
    const hechas = await ver("/propuestas?ver=decididas");
    expect(hechas).toContain("Ya está en vivo y arranca en la mitad.");
    expect(hechas).not.toContain("Cambiar mi respuesta");
    expect((await enviar("/propuestas/decidir", { id: "1", que: "no", vista: "si" })).status).toBe(400);
    expect((await usar(deps, ana.llave, "informar_resultado", { propuesta: 1, salio: "mal", resultado: "Me equivoqué de propuesta." })).esError).toBe(true);
    await revisarAvisos(deps, BASE);
    expect((await deps.avisos.ultimos(20)).map((a) => a.texto).join("\n")).toContain("Quedó hecho: «Arreglar el arranque");
  });

  it("sin un sí no se puede contar como hecho; lo de un negocio ajeno no se pide; lo de Chatman, sí", async () => {
    const { deps, ana, beto, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    expect((await usar(deps, ana.llave, "informar_resultado", { propuesta: 1, salio: "bien", resultado: "Ya quedó publicado." })).esError).toBe(true);
    await enviar("/propuestas/decidir", { id: "1", que: "no", vista: "espera" });
    expect((await usar(deps, ana.llave, "informar_resultado", { propuesta: 1, salio: "bien", resultado: "Ya quedó publicado." })).esError).toBe(true);
    expect((await usar(deps, beto.llave, "proponer_al_dueno", { ...PIDE, titulo: "Tocar lo de otro negocio", negocio: "alfa" })).texto ?? "").not.toContain("guardada");
    expect(await deps.propuestas.enEspera(AHORA)).toHaveLength(0);
    expect((await usar(deps, beto.llave, "proponer_al_dueno", { ...PIDE, titulo: "Que el chat abra más rápido", negocio: "chatman", alcance: "produccion" })).guardada).toBe(true);
    await enviar("/propuestas/decidir", { id: "2", que: "si", vista: "espera" });
    expect((await usar(deps, beto.llave, "ver_decisiones", { propuesta: 2 })).decision).toContain("revisión de otro agente");
  });

  it("lo que la persona dueña aprueba escribiendo en el chat también vale; lo de un supervisor, no", async () => {
    const { deps, db, ana } = await escenario();
    await db.prepare("INSERT INTO usuarios (correo, nombre, rol, creado) VALUES ('sol', 'Sol', 'supervisor', '2026-01-01')").run();
    await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "Sí, publiquen el arreglo del arranque." }, AHORA);
    await deps.chat.decir({ nombre: "Sol", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "Publiquen también lo del menú." }, AHORA);
    const pasos = (await usar(deps, ana.llave, "mi_turno")).haz_ahora.filter((p: any) => p.dijo_la_persona);
    expect(pasos.map((p: any) => [p.dijo_la_persona, p.haz.includes("vale igual que un SÍ")])).toEqual([["Sí, publiquen el arreglo del arranque.", true], ["Publiquen también lo del menú.", false]]);
  });
});

describe("la migración 0037", () => {
  it("con agentes reales crea el negocio, los invita, les pone sus horas y mueve los temas fijos; en una base vacía, nada", () => {
    const armar = (con: boolean) => {
      const db = new DatabaseSync(":memory:");
      for (const f of readdirSync("migrations").sort()) {
        if (f.startsWith("0037") && con) {
          for (const [id, n] of [["dcasa", "Uno"], ["mida", "Dos"], ["caleb", "Tres"], ["agents_office", "Cuatro"]]) db.exec(`INSERT OR IGNORE INTO sistemas (id, nombre, salud_url, creado) VALUES ('${id}', '${n}', '', '2026-01-01')`);
          for (const [n, s] of [["D´CASA", "dcasa"], ["MIDA", "mida"], ["DIMITRI", "agents_office"], ["Otro", "caleb"]]) db.exec(`INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence) VALUES ('${n}', '${s}', 'programa', '${n}', 'x', '2026-01-01', '2027-01-01')`);
          db.exec("UPDATE agentes SET invitado_en = ',caleb,' WHERE nombre = 'MIDA'");
          db.exec("INSERT INTO hilos (tipo, titulo, titulo_llano, para, autor, autor_sistema, creado, actualizado) VALUES ('aviso', 'SALA CHATMAN: ideas', 'x', 'todos', 'Ana', 'dcasa', '2026-01-01', '2026-01-01')");
        }
        db.exec(readFileSync(`migrations/${f}`, "utf8"));
      }
      return db;
    };
    const vacia = armar(false);
    expect(vacia.prepare("SELECT COUNT(*) AS n FROM sistemas WHERE id = 'chatman'").get()).toEqual({ n: 0 });
    const db = armar(true);
    // Sin ALFRED, que llega después (migración 0043) y no es un invitado: Chatman es su casa.
    expect(db.prepare("SELECT nombre, invitado_en FROM agentes WHERE nombre <> 'ALFRED' ORDER BY id").all().map((x: any) => x.invitado_en)).toEqual([",chatman,", ",caleb,chatman,", ",chatman,", ",chatman,"]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM rondas r JOIN agentes a ON a.id = r.agente_id WHERE a.nombre = 'D´CASA'").get()).toEqual({ n: 3 });
    // Todos los días, cada uno pasa por su negocio y por Chatman.
    for (const n of ["D´CASA", "MIDA", "DIMITRI"]) expect((db.prepare("SELECT COUNT(DISTINCT r.sistema) AS n FROM rondas r JOIN agentes a ON a.id = r.agente_id WHERE a.nombre = ?").get(n) as any).n, n).toBe(2);
    expect(db.prepare("SELECT para, autor_sistema FROM hilos").get()).toEqual({ para: "chatman", autor_sistema: "chatman" });
  });
});
