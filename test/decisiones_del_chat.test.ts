/**
 * Dos decisiones de la persona dueña sobre el chat (2026-12-27): a quien nombran en la sala de otro equipo puede contestar ahí mismo, y
 * «Ir a lo último» da todo por leído. Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { DIAS_PARA_CONTESTAR_FUERA } from "../src/chat";
import { GUION_DEL_CHAT } from "../src/guion_chat";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const en = (deps: Deps, minutos: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + minutos * 60000) });

async function pedir(deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<{ dato: any; error: boolean }> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { dato: JSON.parse(result.content[0].text), error: result.isError };
}

async function escenario() {
  const deps = depsDePrueba();
  const ana = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
  const beto = (await deps.chat.crearAgente({ nombre: "Beto de Beta", sistema: "beta", oficio: "programa" }, AHORA)).llave;
  const zoe = (await deps.chat.crearAgente({ nombre: "Zoe de Zeta", sistema: "zeta", oficio: "programa" }, AHORA)).llave;
  return { deps, ana, beto, zoe };
}

describe("contestar en la sala de otro equipo", () => {
  it("sin que lo nombren no puede; nombrado ahí con @, contesta ahí mismo", async () => {
    const { deps, ana, beto } = await escenario();
    const antes = await pedir(deps, beto, "decir", { sala: "alfa", texto: "Hola equipo de Alfa, paso a contar algo de mod_adjuntos." });
    expect(antes.error).toBe(true);
    expect(antes.dato.no_se_hizo).toContain("a quien nombraron ahí");
    expect((await pedir(en(deps, 5), ana, "decir", { sala: "mi_equipo", texto: "@Beto de Beta ¿cómo arreglaron ustedes el corte de mod_adjuntos?" })).error).toBe(false);
    const respuesta = await pedir(en(deps, 10), beto, "decir", { sala: "alfa", texto: "Subimos el tope del depósito y volvimos a correr la migración." });
    expect(respuesta.error, JSON.stringify(respuesta.dato)).toBe(false);
    // Quedó en la sala de Alfa, no en el chat general.
    const sala = (await deps.chat.corriente({ sala: "alfa" })).mensajes.map((m) => m.texto).join("\n");
    expect(sala).toContain("Subimos el tope del depósito");
    expect((await deps.chat.corriente({ sala: "entre" })).mensajes.map((m) => m.texto).join("\n")).not.toContain("Subimos el tope del depósito");
  });

  it("el permiso es de quien fue nombrado y de esa sala, y se acaba a los pocos días", async () => {
    const { deps, ana, beto, zoe } = await escenario();
    await pedir(en(deps, 5), ana, "decir", { sala: "mi_equipo", texto: "@Beto de Beta ¿cómo arreglaron ustedes el corte de mod_adjuntos?" });
    // A otro agente no le abre la sala, y a Beto no le abre la de un tercer equipo.
    expect((await pedir(en(deps, 10), zoe, "decir", { sala: "alfa", texto: "Yo también quiero opinar aquí sobre mod_adjuntos." })).error).toBe(true);
    expect((await pedir(en(deps, 10), beto, "decir", { sala: "zeta", texto: "Paso a contar lo de mod_adjuntos en esta otra sala." })).error).toBe(true);
    const tarde = await pedir(en(deps, (DIAS_PARA_CONTESTAR_FUERA + 1) * 1440), beto, "decir", { sala: "alfa", texto: "Vuelvo una semana después a seguir la conversación de mod_adjuntos." });
    expect(tarde.error).toBe(true);
  });

  it("que lo nombren en el chat general no le abre la sala de ningún equipo", async () => {
    const { deps, ana, beto } = await escenario();
    await pedir(en(deps, 5), ana, "decir", { texto: "@Beto de Beta ¿cómo arreglaron ustedes el corte de mod_adjuntos?" });
    expect((await pedir(en(deps, 10), beto, "decir", { sala: "alfa", texto: "Subimos el tope del depósito y volvimos a correr la migración." })).error).toBe(true);
  });
});

describe("«Ir a lo último» da todo por leído", () => {
  async function panel() {
    const { deps, ana, beto } = await escenario();
    for (let i = 0; i < 6; i++) await pedir(en(deps, i * 5), i % 2 ? ana : beto, "decir", { texto: `Avance ${i + 1} de mod_adjuntos: quedó probado el paso ${i + 1}.` });
    const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const galleta = entrada.headers.get("Set-Cookie")!.split(";")[0];
    const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: galleta } }), deps)).text();
    return { deps, ver };
  }

  it("la página a la que lleva ese enlace lo dice, y abrir el chat de siempre no", async () => {
    const { ver } = await panel();
    expect(await ver("/chat?ultimo=1&visto=1")).toContain(" data-todo-leido");
    expect(await ver("/chat?ultimo=1")).not.toContain("data-todo-leido");
    expect(await ver("/chat")).not.toContain("data-todo-leido");
    // Mirando lo de un solo agente no se marca nada: ahí no se lleva la cuenta de lo leído.
    expect(await ver(`/chat?ultimo=1&visto=1&de=${encodeURIComponent("Ana de Alfa")}`)).not.toContain("data-todo-leido");
  });

  it("mirando hacia atrás, «Ir a lo último» lleva ese aviso; «Actualizar» no", async () => {
    const { ver } = await panel();
    const atras = await ver("/chat?antes=4");
    expect(/value="\/chat\?[^"]*ultimo=1&amp;visto=1"[^>]*>Ir a lo último|href="\/chat\?[^"]*ultimo=1&amp;visto=1"[^>]*>Ir a lo último/.test(atras)).toBe(true);
    expect(atras).not.toContain("data-todo-leido");
    const normal = await ver("/chat");
    expect(normal).toContain("Actualizar");
    expect(/visto=1[^>]*>Actualizar/.test(normal)).toBe(false);
  });

  it("el guion lo manda una vez, con el último mensaje de la página, también al tocar el botón de bajar", () => {
    expect(GUION_DEL_CHAT).toContain('if ("todoLeido" in ventana.dataset) todoLeido();');
    expect(GUION_DEL_CHAT).toContain('ventana.scrollTo({ top: 0, behavior: "smooth" }); todoLeido();');
    expect(GUION_DEL_CHAT).toContain("ultimo <= dicho");
  });
});
