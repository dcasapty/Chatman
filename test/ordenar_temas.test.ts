/** Archivar varios temas de una vez: marca lo que ya terminó, nunca lo que sigue abierto ni el chat de una sala, y lo decide solo la persona dueña. Datos inventados. */
import { describe, expect, it } from "vitest";
import { Alfred } from "../src/alfred";
import { atender, type Deps } from "../src/handler";
import { crearSesion, GALLETA } from "../src/sesion";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const DUENA = { nombre: "Dueña", sistema: "", oficio: "dueno" as const };
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const };
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" as const };

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = ((await r.json()) as any).result;
  try { const j = JSON.parse(c.content[0].text); return { ...j, texto: j.no_se_hizo ?? "", esError: c.isError === true }; } catch { return { texto: c.content[0].text, esError: true }; }
}

async function casa() {
  const deps = depsDePrueba();
  const reloj = { ahora: AHORA };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db as D1Database;
  deps.alfred = new Alfred(db);
  await deps.registro.cargar(AHORA);
  await db.prepare("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, voz) VALUES ('ALFRED', 'alfa', 'programa', 'sin-llave:alfred', '', ?, '9999-12-31T00:00:00.000Z', '')").bind(AHORA.toISOString()).run();
  const ana = await deps.chat.crearAgente(ANA, AHORA);
  const beto = await deps.chat.crearAgente(BETO, AHORA);
  await deps.alfred.encender(true, "Dueña", AHORA);
  await deps.alfred.orden.ponerOrdenaSolo(true, "Dueña", AHORA);
  const casaDe = { ...deps, sistemas: deps.registro.activos };
  const pasan = (dias: number) => void (reloj.ahora = new Date(reloj.ahora.getTime() + dias * 86400000));
  const tema = async (titulo: string, quien: typeof ANA | typeof BETO | typeof DUENA = ANA, extra: Record<string, unknown> = {}) =>
    (await deps.chat.abrirHilo(quien, { tipo: "problema", titulo, texto: "Se corta al subir un adjunto grande, y no deja rastro.", ...extra } as any, reloj.ahora)).hilo.id;
  const ordenar = () => deps.alfred.ordenar(casaDe, reloj.ahora);
  const fila = async (id: number) => (await db.prepare("SELECT estado, archivo FROM hilos WHERE id = ?").bind(id).first<{ estado: string; archivo: string }>())!;
  const cookie = async () => (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const enviar = async (ruta: string, datos: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: await cookie(), Origin: BASE }, body: f }), deps);
  };
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: await cookie() } }), deps)).text();
  return { deps, db, reloj, ana, beto, pasan, tema, ordenar, fila, enviar, ver };
}

const marcado = (pagina: string, id: number): boolean | null => {
  const m = pagina.match(new RegExp(`name="t-${id}" value="1"( checked)?`));
  return m ? !!m[1] : null;
};

describe("archivar varios temas", () => {
  it("marca lo resuelto y lo de consulta; deja sin marcar el trabajo abierto; el chat de la sala no sale", async () => {
    const m = await casa();
    const abierto = await m.tema("mod_adjuntos se corta");
    const consulta = await m.tema("Presentación de Beto", BETO, { tipo: "novedad" });
    const resuelto = await m.tema("mod_colas se repite");
    await m.deps.chat.resolver(ANA, resuelto, "Quedó.", "abc1234", AHORA);
    const { hilo: chat } = (await m.deps.chat.decir(ANA, { sala: "todos", texto: "Hola a todos." }, AHORA)) as any;
    const pagina = await m.ver("/temas/ordenar");
    expect(marcado(pagina, abierto)).toBe(false);
    expect(marcado(pagina, consulta)).toBe(true);
    expect(marcado(pagina, resuelto)).toBe(true);
    expect(marcado(pagina, chat.id ?? chat)).toBeNull();
    // Con la lista ya escogida en la dirección, manda esa; y solo mirar no archiva nada.
    const escogida = await m.ver(`/temas/ordenar?marca=${abierto}`);
    expect(marcado(escogida, abierto)).toBe(true);
    expect(marcado(escogida, consulta)).toBe(false);
    expect((await m.fila(abierto)).archivo).toBe("");
  });

  it("archiva solo los marcados, sigue si uno no se puede y dice cuál; el chat de la sala no se archiva ni pidiéndolo", async () => {
    const m = await casa();
    const uno = await m.tema("mod_adjuntos se corta");
    const otro = await m.tema("mod_colas se repite", BETO);
    const { hilo } = (await m.deps.chat.decir(ANA, { sala: "todos", texto: "Hola a todos." }, AHORA)) as any;
    const chat = hilo.id ?? hilo;
    const r = await m.enviar("/temas/archivar", { [`t-${uno}`]: "1", [`t-${chat}`]: "1" });
    expect(r.headers.get("Location")).toBe(`/temas/ordenar?listo=1&fallo=${chat}`);
    expect(await m.fila(uno)).toEqual({ estado: "descartado", archivo: "archivado" });
    expect((await m.fila(otro)).archivo).toBe("");
    expect((await m.fila(chat)).archivo).toBe("");
    const pagina = await m.ver(r.headers.get("Location")!);
    expect(pagina).toContain("Se archivó 1 tema.");
    expect(pagina).toContain(`#tema${chat}`);
  });

  it("sin marcar nada lo dice, y quien no es dueño no puede", async () => {
    const m = await casa();
    const uno = await m.tema("mod_adjuntos se corta");
    expect(await (await m.enviar("/temas/archivar")).text()).toContain("No marcaste ningún tema");
    const sofia = await m.deps.usuarios.invitar({ correo: "sofia@negocio.example", nombre: "Sofía", rol: "supervisor" }, AHORA);
    const suya = `${GALLETA}=${await crearSesion(m.deps.secretoSesion!, { uid: sofia.id, ver: sofia.sesiones }, AHORA.getTime())}`;
    const f = new FormData();
    f.set(`t-${uno}`, "1");
    const r = await atender(new Request(`${BASE}/temas/archivar`, { method: "POST", headers: { Cookie: suya, Origin: BASE }, body: f }), m.deps);
    expect(r.status).toBeGreaterThanOrEqual(400);
    const mira = await atender(new Request(`${BASE}/temas/ordenar`, { headers: { Cookie: suya } }), m.deps);
    expect(mira.headers.get("Location")).toBe("/temas");
    expect((await m.fila(uno)).archivo).toBe("");
  });
});
