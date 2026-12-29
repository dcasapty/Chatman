/**
 * Etapa 5 de la auditoría: la charla de una sala es para hablar corto (tope de 1200 letras). Dentro de un tema y en el cierre
 * del día sigue el tope de siempre. El rechazo dice primero en qué tema que YA existe va, y si no hay, abrir_hilo.
 */
import { describe, expect, it } from "vitest";
import { TOPE_DE_CHARLA } from "../src/chat";
import { atender, type Deps } from "../src/handler";
import { AHORA, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = ((await r.json()) as any).result;
  try { const j = JSON.parse(c.content[0].text); return { ...j, texto: j.no_se_hizo ?? "", esError: c.isError === true }; } catch { return { texto: c.content[0].text, esError: true }; }
}
const largo = (n: number) => `mod_adjuntos se corta al subir un archivo grande. ${"Detalle del registro y lo que probé. ".repeat(Math.ceil(n / 38))}`.slice(0, n);

describe("el tope de la charla", () => {
  it("más de 1200 letras en la charla se rechaza entero; sin tema parecido manda a abrir_hilo", async () => {
    const deps = depsDePrueba();
    await deps.registro.cargar(AHORA);
    const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const r = await usar(deps, ana.llave, "decir", { texto: largo(TOPE_DE_CHARLA + 100), sala: "mi_equipo" });
    expect(r.esError).toBe(true);
    expect(r.texto).toContain(`${TOPE_DE_CHARLA}`);
    expect(r.texto).toContain("abrir_hilo");
    expect(r.texto).not.toContain("#tema");
    // Nada se publicó.
    expect((await deps.chat.corriente({ sala: "alfa", limite: 10 })).mensajes).toHaveLength(0);
    // Justo en el tope, entra.
    expect((await usar(deps, ana.llave, "decir", { texto: largo(TOPE_DE_CHARLA), sala: "mi_equipo" })).esError).toBeFalsy();
  });

  it("si ya hay un tema sobre eso, el rechazo lo nombra y pide responder ahí; dentro del tema y en el cierre no hay tope de 1200", async () => {
    const deps = depsDePrueba();
    await deps.registro.cargar(AHORA);
    const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { hilo } = await deps.chat.abrirHilo({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, { tipo: "problema", titulo: "mod_adjuntos se corta al subir", texto: "Se corta al subir un adjunto grande, y no deja rastro." } as any, AHORA);
    const r = await usar(deps, ana.llave, "decir", { texto: largo(TOPE_DE_CHARLA + 1), sala: "mi_equipo" });
    expect(r.esError).toBe(true);
    expect(r.texto).toContain(`#tema${hilo.id}`);
    expect(r.texto).toContain("responder");
    // Contestando dentro del tema cabe (hasta 4000).
    const dentro = await usar(deps, ana.llave, "responder", { hilo: hilo.id, texto: largo(TOPE_DE_CHARLA + 500) });
    expect(dentro.esError, dentro.texto).toBeFalsy();
    // También con decir + responde_a a un mensaje del tema.
    const otra = await usar(deps, ana.llave, "decir", { texto: largo(TOPE_DE_CHARLA + 300), responde_a: hilo.ultimo_mensaje });
    expect(otra.esError, otra.texto).toBeFalsy();
    expect(otra.hilo).toBe(hilo.id);
    // Y el cierre del día, que va a la charla general, admite sus 4000.
    const cierre = await usar(deps, ana.llave, "cerrar_el_dia", { hice: largo(1500), aprendi: largo(1500), te_contesto: "Nadie ha escrito hoy." });
    expect(cierre.esError, cierre.texto).toBeFalsy();
  });
});
