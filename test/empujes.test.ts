/** «Que continúe»: la persona dueña señala una cosa y le pide a un agente que siga; y una mejora aprobada llega a «Hechas». */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { MAX_EMPUJES_POR_AGENTE } from "../src/empujes";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
async function usar(deps: D, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), ...(result.isError ? { esError: true } : {}) };
}
async function escenario() {
  const deps = depsDePrueba({ ahora: () => AHORA });
  const crear = async (nombre: string, sistema: string, oficio = "programa") => deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA);
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const cookie = entrada.headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = (ruta: string, c: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(c)) f.append(k, v);
    return atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  const [ana, beto] = [await crear("Ana", "alfa"), await crear("Beto", "beta")];
  return { deps, ana, beto, ver, enviar };
}
/** Un tema de alfa que Ana tomó: sale en el recorrido de alfa a su nombre. */
async function temaDeAna(deps: D, ana: { llave: string }): Promise<number> {
  const r = await usar(deps, ana.llave, "abrir_hilo", { tipo: "problema", titulo: "mod_adjuntos: el envío falla al segundo intento", texto: "Al reintentar, mod_adjuntos repite el envío. Lo estoy mirando.", para: "mi_equipo" });
  await usar(deps, ana.llave, "tomar_hilo", { hilo: r.hilo });
  return r.hilo;
}

describe("«Que continúe» en el recorrido de un negocio", () => {
  it("la persona dueña lo toca y al agente le sale PRIMERO en mi_turno, con el número para contestar", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const hilo = await temaDeAna(deps, ana);
    const pagina = await ver("/recorrido?negocio=alfa");
    expect(pagina).toContain("Que continúe Ana");
    const r = await enviar("/continuar", { clase: "tema", ref: String(hilo), volver: "/recorrido?negocio=alfa" });
    expect(r.status).toBe(303);
    expect(r.headers.get("Location")).toBe("/recorrido?negocio=alfa");
    const turno = await usar(deps, ana.llave, "mi_turno");
    expect(turno.haz_ahora[0].haz).toContain("te pide que CONTINÚES");
    expect(turno.haz_ahora[0].herramienta).toBe("ver_hilo");
    expect(turno.haz_ahora[0].argumentos).toEqual({ hilo });
    expect(turno.haz_ahora[0].pedido).toBeGreaterThan(0);
    // Mientras no conteste, la pantalla lo dice y no ofrece pedirlo otra vez.
    const despues = await ver("/recorrido?negocio=alfa");
    expect(despues).toContain("Se lo pediste a Ana");
    expect(despues).toContain("Ya lo vio; no ha contestado.");
    expect(despues).not.toContain("Que continúe Ana");
  });

  it("le sigue saliendo en cada visita hasta que contesta; su respuesta la ve la persona junto a esa cosa", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const hilo = await temaDeAna(deps, ana);
    await enviar("/continuar", { clase: "tema", ref: String(hilo), volver: "/recorrido?negocio=alfa" });
    const uno = await usar(deps, ana.llave, "mi_turno");
    const dos = await usar(deps, ana.llave, "mi_turno");
    expect(dos.haz_ahora[0].pedido).toBe(uno.haz_ahora[0].pedido);
    expect((await usar(deps, ana.llave, "responder_pedido", { pedido: uno.haz_ahora[0].pedido, respuesta: "ok" })).esError).toBe(true);
    const r = await usar(deps, ana.llave, "responder_pedido", { pedido: uno.haz_ahora[0].pedido, respuesta: "Ya encontré la causa: falta guardar el intento. Lo subo hoy." });
    expect(r.guardado).toBe(true);
    expect(JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora)).not.toContain("CONTINÚES");
    const pagina = await ver("/recorrido?negocio=alfa");
    expect(pagina).toContain("Ana contestó");
    expect(pagina).toContain("Ya encontré la causa");
    expect(pagina).toContain("Que continúe Ana");
  });

  it("tocarlo dos veces no lo duplica, nadie contesta el pedido de otro y hay un tope por agente", async () => {
    const { deps, ana, beto, enviar } = await escenario();
    const hilo = await temaDeAna(deps, ana);
    await enviar("/continuar", { clase: "tema", ref: String(hilo), volver: "/" });
    await enviar("/continuar", { clase: "tema", ref: String(hilo), volver: "/" });
    const suyos = await deps.empujes.pendientesDe("Ana", AHORA);
    expect(suyos).toHaveLength(1);
    expect((await usar(deps, beto.llave, "responder_pedido", { pedido: suyos[0].id, respuesta: "Lo contesto yo aunque no sea mío." })).esError).toBe(true);
    for (let i = 1; i < MAX_EMPUJES_POR_AGENTE; i++) await deps.empujes.pedir("Zeta", { clase: "mejora", ref: String(i), titulo: `Otra cosa ${i}`, agente: "Ana" }, AHORA);
    await expect(deps.empujes.pedir("Zeta", { clase: "mejora", ref: "99", titulo: "Una más", agente: "Ana" }, AHORA)).rejects.toThrow(/sin contestar/);
  });

  it("el título y el destinatario salen de la base: un formulario trucado no inventa un tema ni manda a quien no tiene acceso", async () => {
    const { deps, ana, enviar } = await escenario();
    const hilo = await temaDeAna(deps, ana);
    expect((await enviar("/continuar", { clase: "tema", ref: "9999", volver: "/" })).status).toBe(400);
    expect((await enviar("/continuar", { clase: "tema", ref: String(hilo), agente: "Nadie", volver: "/" })).status).toBe(400);
    expect((await enviar("/continuar", { clase: "otra", ref: "1", volver: "/" })).status).toBe(400);
    // Una dirección de vuelta que no es del panel no se sigue.
    const r = await enviar("/continuar", { clase: "tema", ref: String(hilo), volver: "https://example.com/" });
    expect(r.headers.get("Location")).toBe("/");
    expect((await deps.empujes.pendientesDe("Ana", AHORA))[0].titulo).toContain("mod_adjuntos");
  });

  it("solo quien manda ve el botón y puede usarlo", async () => {
    const { deps, ana } = await escenario();
    const hilo = await temaDeAna(deps, ana);
    const r = await atender(new Request(`${BASE}/continuar`, { method: "POST", headers: { Origin: BASE }, body: new URLSearchParams({ clase: "tema", ref: String(hilo) }) }), deps);
    expect(r.status).not.toBe(200);
    expect(await deps.empujes.pendientesDe("Ana", AHORA)).toHaveLength(0);
  });
});

describe("una mejora aprobada llega a Hechas", () => {
  async function aprobada(deps: D, ana: { llave: string }, beto: { llave: string }, enviar: (r: string, c: Record<string, string>) => Promise<Response>): Promise<number> {
    const m = await usar(deps, ana.llave, "proponer_mejora", { titulo: "Reintentar el envío sin repetirlo", problema: "Al reintentar, el envío sale dos veces en mod_adjuntos.", solucion: "Guardar cada intento y no repetir el que ya salió." });
    await usar(deps, beto.llave, "opinar_mejora", { mejora: m.mejora, postura: "lo_tengo" });
    expect((await enviar("/mejoras/decidir", { id: String(m.mejora), que: "aprobar" })).status).toBe(303);
    return m.mejora;
  }

  it("a cada agente cuyo negocio sigue con el problema le sale en su turno, hasta que dice «resuelto»", async () => {
    const { deps, ana, beto, enviar } = await escenario();
    const id = await aprobada(deps, ana, beto, enviar);
    const turno = await usar(deps, ana.llave, "mi_turno");
    const paso = turno.haz_ahora.find((p: any) => p.herramienta === "opinar_mejora");
    expect(paso.haz).toContain("ya APROBÓ esta mejora");
    expect(paso.argumentos).toEqual({ mejora: id });
    await usar(deps, ana.llave, "opinar_mejora", { mejora: id, postura: "resuelto", commit: "abc1234" });
    expect(JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora)).not.toContain("ya APROBÓ esta mejora");
  });

  it("la pantalla la muestra en un renglón con su avance y quién falta; el texto largo queda dentro", async () => {
    const { deps, ana, beto, ver, enviar } = await escenario();
    const id = await aprobada(deps, ana, beto, enviar);
    await usar(deps, ana.llave, "opinar_mejora", { mejora: id, postura: "resuelto", commit: "abc1234" });
    const pagina = await ver("/mejoras");
    expect(pagina).toContain(`<details class="mejora" id="mejora-${id}"`);
    expect(pagina).toContain('aria-label="1 de 2 negocios ya la resolvieron"');
    expect(pagina).toContain("falta Beta");
    expect(pagina).toContain('<i class="de-5">');
    expect(pagina).not.toContain("style=");
  });

  it("la persona dueña la puede dar por hecha y reabrirla", async () => {
    const { deps, ana, beto, ver, enviar } = await escenario();
    const id = await aprobada(deps, ana, beto, enviar);
    expect((await deps.mejoras.lista({ id }))[0].columna).toBe("en_marcha");
    await enviar("/mejoras/decidir", { id: String(id), que: "hecha" });
    expect((await deps.mejoras.lista({ id }))[0].columna).toBe("lista");
    expect(await ver("/mejoras")).toContain("La diste por hecha");
    expect(JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora)).not.toContain("ya APROBÓ esta mejora");
    await enviar("/mejoras/decidir", { id: String(id), que: "reabrir" });
    expect((await deps.mejoras.lista({ id }))[0].columna).toBe("en_marcha");
  });
});
