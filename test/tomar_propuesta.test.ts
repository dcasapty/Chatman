/**
 * Etapa 2 de la auditoría: «la tomo yo» en lo aprobado. Las sesiones de un mismo agente comparten nombre, así que la toma
 * se guarda con una clave que solo tiene la sesión que la tomó, y con plazo. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { HORAS_DE_UNA_TOMA } from "../src/propuestas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PIDE = { clase: "chatman", titulo: "Que el chat avise cuando falta la migración", pregunta: "¿Agrego el aviso al chat y lo publico?", motivo: "Hoy el arranque se detiene sin decir por qué y hay que leer el registro entero.", si_dice_que_si: "Lo programo hoy y el aviso sale en el chat.", se_puede_deshacer: "facil", alcance: "produccion", negocio: "chatman" };

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  try { const j = JSON.parse(result.content[0].text); return { ...j, texto: j.no_se_hizo ?? "", esError: result.isError }; } catch { return { texto: result.content[0].text, esError: result.isError }; }
}

/** Una propuesta de Ana (alfa), aprobada por la persona dueña. Beto es de beta y no participa en alfa. */
async function aprobada() {
  const reloj = { ahora: AHORA };
  const deps = depsDePrueba();
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db;
  await db.prepare("INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso) VALUES ('chatman', 'Chatman', '', '2026-01-01', 'cuenta/chatman', 'otro', 5)").run();
  await deps.registro.cargar(reloj.ahora);
  deps.sistemas = deps.registro.activos;
  const de = async (nombre: string, sistema: string) => deps.chat.crearAgente({ nombre, sistema, oficio: "programa" }, reloj.ahora);
  const [ana, beto] = [await de("Ana", "alfa"), await de("Beto", "beta")];
  // Las dos sesiones de Ana entran con LA MISMA llave: Chatman no las distingue; solo la clave de la toma.
  const ana2 = ana;
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = async (ruta: string, datos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  const { propuesta } = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
  expect((await enviar("/propuestas/decidir", { id: String(propuesta), que: "si", vista: "espera" })).status).toBe(303);
  const pasan = (minutos: number) => { reloj.ahora = new Date(reloj.ahora.getTime() + minutos * 60000); };
  return { deps, ana, ana2, beto, ver, enviar, propuesta: propuesta as number, pasan };
}

describe("«la tomo yo» en una propuesta aprobada", () => {
  it("la primera sesión recibe una clave; la segunda, del mismo nombre, ve quién la tiene y cuánto le queda, y no la puede contar", async () => {
    const { deps, ana, ana2, propuesta } = await aprobada();
    const toma = await usar(deps, ana.llave, "tomar_propuesta", { propuesta });
    expect(toma).toMatchObject({ tomada: true, propuesta, minutos: HORAS_DE_UNA_TOMA * 60 });
    expect(toma.clave).toMatch(/^[a-z0-9]{6}$/);
    expect(toma.decision).toContain("SÍ");
    // Otra sesión de Ana (misma llave): no la toma, y mi_turno le dice que siga con lo demás.
    const otra = await usar(deps, ana2.llave, "tomar_propuesta", { propuesta });
    expect(otra.esError).toBe(true);
    expect(otra.texto).toContain("la tomó una sesión de Ana");
    expect(otra.texto).toContain(`le quedan ${HORAS_DE_UNA_TOMA * 60}`);
    const paso = (await usar(deps, ana2.llave, "mi_turno")).haz_ahora.find((p: any) => p.argumentos?.propuesta === propuesta);
    expect(paso.haz).toContain("no la hagas dos veces");
    expect(paso.herramienta).toBe("ver_decisiones");
    // Sin la clave, o con otra, nadie cuenta cómo quedó; con la clave, sí, y queda libre.
    for (const clave of [undefined, "zzzzzz"]) {
      const r = await usar(deps, ana2.llave, "informar_resultado", { propuesta, salio: "bien", resultado: "Quedó publicado en vivo con su prueba.", cambio: "https://github.com/cuenta/chatman/pull/9", commit: "abcdef1234567", clave });
      expect(r.esError).toBe(true);
      expect(r.texto).toContain("Solo esa sesión cuenta cómo quedó");
    }
    const bien = await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "bien", resultado: "Quedó publicado en vivo con su prueba.", cambio: "https://github.com/cuenta/chatman/pull/9", commit: "abcdef1234567", clave: toma.clave });
    expect(bien.guardado).toBe(true);
    const p = (await deps.propuestas.una(propuesta))!;
    expect([p.salio, p.tomada_por, p.tomada_clave]).toEqual(["bien", "", ""]);
    // Ya hecha: ni se toma ni se vuelve a contar.
    expect((await usar(deps, ana2.llave, "tomar_propuesta", { propuesta })).texto).toContain("ya está hecha");
  });

  it("sin tomarla, mi_turno manda a tomar_propuesta; la clave no sale en el panel, pero sí quién la está haciendo", async () => {
    const { deps, ana, ver, propuesta } = await aprobada();
    const paso = (await usar(deps, ana.llave, "mi_turno")).haz_ahora.find((p: any) => p.argumentos?.propuesta === propuesta);
    expect(paso).toMatchObject({ herramienta: "tomar_propuesta", argumentos: { propuesta } });
    expect(paso.haz).toContain("Primero tómala con tomar_propuesta");
    const { clave } = await usar(deps, ana.llave, "tomar_propuesta", { propuesta });
    const pagina = await ver("/propuestas?ver=camino");
    expect(pagina).toContain("La está haciendo <strong>Ana</strong>");
    expect(pagina).not.toContain(clave);
    expect((await usar(deps, ana.llave, "ver_decisiones", { propuesta })).la_tiene).toContain("la tomó una sesión de Ana");
    // La misma sesión que la tiene, al volver, ve que ya es suya.
    const otraVez = (await usar(deps, ana.llave, "mi_turno")).haz_ahora.find((p: any) => p.argumentos?.propuesta === propuesta);
    expect(otraVez.haz).toContain("Si esa sesión eres tú");
  });

  it("vencido el plazo, otra sesión la toma y la clave vieja ya no sirve; vencido y sin que nadie la tome, se cuenta sin clave", async () => {
    const { deps, ana, ana2, propuesta, pasan } = await aprobada();
    const vieja = (await usar(deps, ana.llave, "tomar_propuesta", { propuesta })).clave;
    pasan(HORAS_DE_UNA_TOMA * 60 - 1);
    expect((await usar(deps, ana2.llave, "tomar_propuesta", { propuesta })).esError).toBe(true);
    pasan(2);
    const paso = (await usar(deps, ana2.llave, "mi_turno")).haz_ahora.find((p: any) => p.argumentos?.propuesta === propuesta);
    expect(paso.haz).toContain("se le venció el plazo");
    const nueva = await usar(deps, ana2.llave, "tomar_propuesta", { propuesta });
    expect(nueva.tomada).toBe(true);
    expect(nueva.clave).not.toBe(vieja);
    expect((await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "mal", resultado: "Las pruebas del arranque no pasan todavía.", clave: vieja })).esError).toBe(true);
    // Se vence la segunda toma y nadie la retoma: la cuenta cualquiera del negocio, como antes.
    pasan(HORAS_DE_UNA_TOMA * 60 + 1);
    expect((await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "mal", resultado: "Las pruebas del arranque no pasan todavía." })).guardado).toBe(true);
    expect((await deps.propuestas.una(propuesta))!.tomada_por).toBe("");
  });

  it("soltarla pide su clave; cambiar la respuesta la suelta; y no la toma quien no es del negocio ni la persona dueña", async () => {
    const { deps, ana, ana2, beto, enviar, propuesta, pasan } = await aprobada();
    const { clave } = await usar(deps, ana.llave, "tomar_propuesta", { propuesta });
    expect((await usar(deps, ana2.llave, "tomar_propuesta", { propuesta, soltar: true, clave: "zzzzzz" })).texto).toContain("Esa clave no es");
    expect((await usar(deps, ana.llave, "tomar_propuesta", { propuesta, soltar: true, clave })).soltada).toBe(true);
    expect((await usar(deps, ana2.llave, "tomar_propuesta", { propuesta, soltar: true, clave })).texto).toContain("no la tiene tomada nadie");
    // Ahora la toma la otra sesión; la persona dueña cambia de opinión y la toma se deshace.
    expect((await usar(deps, ana2.llave, "tomar_propuesta", { propuesta })).tomada).toBe(true);
    pasan(1);
    expect((await enviar("/propuestas/decidir", { id: String(propuesta), que: "no", vista: "si" })).status).toBe(303);
    expect((await deps.propuestas.una(propuesta))!.tomada_por).toBe("");
    // Beto no participa en alfa ni en la propuesta; y algo sin sí no se toma.
    expect((await usar(deps, beto.llave, "tomar_propuesta", { propuesta })).esError).toBe(true);
    expect((await usar(deps, ana.llave, "tomar_propuesta", { propuesta })).texto).toContain("no tiene un sí");
    await expect(deps.propuestas.tomar({ nombre: "Dueña", sistema: "", oficio: "dueno" } as any, propuesta, deps.ahora())).rejects.toThrow("no la persona dueña");
  });
});
