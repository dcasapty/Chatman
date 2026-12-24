/** Subir un archivo con un enlace de un solo uso, y que la entrada de un agente no recargue pantallas. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { MAX_ENLACES_VIVOS, MINUTOS_DE_SUBIDA } from "../src/subidas";
import { baseDePrueba } from "./d1";
import { AHORA, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);

async function usar(d: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), d);
  const { result } = (await r.json()) as any;
  return { mal: result.isError, ...JSON.parse(result.content[0].text) };
}

async function escenario(cambios: Partial<Deps> = {}) {
  const d = depsDePrueba(cambios);
  const ana = await d.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
  const { hilo } = await usar(d, ana.llave, "abrir_hilo", { tipo: "problema", titulo: "El arranque falla al migrar", texto: "Sale un error." });
  const pedir = async (nombre = "inicio-390.png", texto = "Inicio en 390.") => {
    const r = await usar(d, ana.llave, "pedir_enlace_de_subida", { hilo, nombre, texto });
    return { ...r, enlace: /'(https:[^']+)'/.exec(r.comando ?? "")?.[1] ?? "" };
  };
  const mandar = async (enlace: string, cuerpo: BodyInit = PNG, extra: RequestInit = {}, deps = d) => {
    const r = await atender(new Request(enlace, { method: "PUT", body: cuerpo, ...extra }), deps);
    return { estado: r.status, ...((await r.json()) as any) };
  };
  return { d, ana, hilo: Number(hilo), pedir, mandar };
}

describe("subir con un enlace de un solo uso", () => {
  it("el agente pide el enlace, manda el archivo sin llave y sale en el tema a su nombre", async () => {
    const { d, hilo, pedir, mandar } = await escenario();
    const p = await pedir();
    expect(p.comando).toMatch(/^curl -sS -T 'inicio-390\.png' 'https:\/\/chatman\.example\/subir\/[0-9a-f]{64}'$/);
    const r = await mandar(p.enlace);
    expect(r).toMatchObject({ estado: 200, guardado: true, hilo });
    const [a] = await d.media.deHilo(hilo);
    expect(a).toMatchObject({ nombre: "inicio-390.png", tipo: "image/png", autor: "Ana de Alfa", mensaje: r.mensaje });
    expect((await d.chat.hilo(hilo))!.mensajes.at(-1)).toMatchObject({ autor: "Ana de Alfa", texto: "Inicio en 390." });
  });

  it("sirve una sola vez, también si llegan dos a la vez", async () => {
    const { d, hilo, pedir, mandar } = await escenario();
    const { enlace } = await pedir();
    const dos = await Promise.all([mandar(enlace), mandar(enlace)]);
    expect(dos.map((x) => x.estado).sort()).toEqual([200, 404]);
    expect((await mandar(enlace)).estado).toBe(404);
    expect(await d.media.deHilo(hilo)).toHaveLength(1);
  });

  it("vence, y uno inventado no sirve", async () => {
    const { d, pedir, mandar, hilo } = await escenario();
    const { enlace } = await pedir();
    const tarde = { ...d, ahora: () => new Date(AHORA.getTime() + (MINUTOS_DE_SUBIDA + 1) * 60000) };
    expect((await mandar(enlace, PNG, {}, tarde)).estado).toBe(404);
    expect((await mandar(`${BASE}/subir/${"a".repeat(64)}`)).estado).toBe(404);
    expect((await mandar(`${BASE}/subir/corto`)).estado).toBe(404);
    expect(await d.media.deHilo(hilo)).toHaveLength(0);
  });

  it("si el archivo no se acepta no se publica nada, y el enlace sigue sirviendo", async () => {
    const { d, hilo, pedir, mandar } = await escenario();
    const { enlace } = await pedir();
    const antes = (await d.chat.hilo(hilo))!.total;
    expect(await mandar(enlace, "<html>")).toMatchObject({ estado: 400, no_se_hizo: expect.stringContaining("no es de los que se aceptan") });
    expect((await mandar(enlace, new Uint8Array(0))).estado).toBe(400);
    const f = new FormData();
    f.set("a", new File([PNG], "a.png"));
    expect(await mandar(enlace, f)).toMatchObject({ estado: 400, no_se_hizo: expect.stringContaining("curl -T") });
    expect((await atender(new Request(enlace), d)).status).toBe(405);
    expect((await d.chat.hilo(hilo))!.total).toBe(antes);
    expect((await mandar(enlace)).estado).toBe(200);
  });

  it("si al agente se le quita el acceso, su enlace deja de servir", async () => {
    const { d, ana, hilo, pedir, mandar } = await escenario();
    const { enlace } = await pedir();
    await d.chat.desactivarAgente(ana.agente.id, AHORA);
    expect((await mandar(enlace)).estado).toBe(403);
    expect(await d.media.deHilo(hilo)).toHaveLength(0);
  });

  it("quien solo lee no lo pide, un tema que no existe se rechaza y hay tope de enlaces sin usar", async () => {
    const { d, ana, hilo, pedir } = await escenario();
    const lee = await d.chat.crearAgente({ nombre: "Visita", sistema: "alfa", oficio: "lee" }, AHORA);
    expect((await usar(d, lee.llave, "pedir_enlace_de_subida", { hilo, nombre: "a.png" })).mal).toBe(true);
    expect((await usar(d, ana.llave, "pedir_enlace_de_subida", { hilo: 999, nombre: "a.png" })).no_se_hizo).toContain("No existe el tema");
    for (let i = 0; i < MAX_ENLACES_VIVOS; i++) expect((await pedir()).mal).toBe(false);
    expect((await pedir()).no_se_hizo).toContain("enlaces sin usar");
  });

  it("el enlace no queda escrito en la base, y la explicación pasa por el limpiador", async () => {
    const { d, pedir } = await escenario();
    const { enlace } = await pedir("../x'; rm.png", "Escribe a persona@correo.example");
    const db = (d.chat as unknown as { db: D1Database }).db;
    const filas = JSON.stringify((await db.prepare("SELECT * FROM subidas LIMIT 9").all()).results);
    expect(filas).not.toContain(enlace.split("/").pop());
    expect(filas).not.toContain("persona@correo.example");
    await d.subidas.limpieza(new Date(AHORA.getTime() + 3 * 86400000));
    expect((await db.prepare("SELECT huella FROM subidas LIMIT 9").all()).results).toHaveLength(0);
  });

  it("el nombre no puede salirse de sus comillas en el comando", async () => {
    const { pedir } = await escenario();
    expect((await pedir("x'; rm -rf y.png")).comando.match(/'/g)).toHaveLength(4);
  });
});

describe("la entrada de un agente no es una novedad", () => {
  it("queda anotada, sin tocar la tabla de agentes ni recargar la página de quien mira en otro proceso", async () => {
    // Dos procesos sobre la misma base. La comprobación tarda, como en vivo: la página sale antes de que vuelva.
    const cruda = baseDePrueba();
    const lenta = { prepare: (sql: string) => cruda.prepare(sql), batch: async (l: D1PreparedStatement[]) => (await new Promise((listo) => setTimeout(listo, 5)), cruda.batch(l)) } as unknown as D1Database;
    const [entra, mira] = [depsDePrueba({}, cruda), depsDePrueba({}, lenta)];
    const { agente } = await entra.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const deMemoria = async (): Promise<{ vio: string; recarga: boolean }> => {
      mira.visita!(true);
      const vio = (await mira.chat.agentes())[0].ultimo_uso;
      return { vio, recarga: await mira.comprobar!() };
    };
    mira.visita!(false);
    await mira.chat.agentes();
    const luego = new Date(AHORA.getTime() + 3600000);
    await entra.chat.anotarUso(agente, luego);
    expect(await deMemoria()).toEqual({ vio: "", recarga: false });
    // La vez siguiente ya sale la hora nueva, sin haber recargado nada.
    expect((await deMemoria()).vio).toBe(luego.toISOString());
    // Un cambio de verdad en la ficha del agente sí recarga.
    await entra.chat.desactivarAgente(agente.id, luego);
    expect((await deMemoria()).recarga).toBe(true);
  });

  it("el agente ve qué herramientas debería tener", async () => {
    const { d, ana } = await escenario();
    const yo = await usar(d, ana.llave, "quien_soy");
    expect(yo.herramientas_que_deberias_ver).toContain("pedir_enlace_de_subida");
    expect((await usar(d, ana.llave, "mi_turno")).herramientas).toContain(String(yo.herramientas_que_deberias_ver.length));
  });
});
