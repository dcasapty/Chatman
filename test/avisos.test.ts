/** Avisos al teléfono: qué se avisa, que no se repita, que no inunde y que un fallo no rompa nada. Datos inventados. */
import { describe, expect, it } from "vitest";
import { MAX_POR_PASADA } from "../src/avisos";
import { atender, revisarAvisos, tareasDeCadaHora, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, modulo } from "./datos";

const BASE = "https://chatman.example";
const HORA = 3600000;
const en = (deps: Deps, ms: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + ms) });

function conBuzon(cambios: Partial<Deps> = {}): { deps: Deps; buzon: string[] } {
  const buzon: string[] = [];
  return { deps: depsDePrueba({ avisador: async (texto) => void buzon.push(texto), ...cambios }), buzon };
}

async function agente(deps: Deps, nombre = "Ana de Alfa", oficio = "programa", dias?: number) {
  return deps.chat.crearAgente({ nombre, sistema: "alfa", oficio, ...(dias ? { dias } : {}) }, deps.ahora());
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  return JSON.parse(((await r.json()) as any).result.content[0].text);
}

const urgente = (titulo: string) => ({ tipo: "problema", gravedad: "urgente", titulo, texto: "El arranque falla después de actualizar el módulo; pasos y registro abajo para quien lo tome." });

async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>): Promise<Response> {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
}

describe("lo urgente sale al momento", () => {
  it("un tema urgente avisa enseguida, con el título y el enlace, y sin el cuerpo de lo que escribió el agente", async () => {
    const { deps, buzon } = conBuzon();
    const { llave } = await agente(deps);
    const r = await usar(deps, llave, "abrir_hilo", urgente("mod_base: el arranque falla tras actualizar"));
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("Chatman · Temas urgentes");
    expect(buzon[0]).toContain("Ana de Alfa (Alfa)");
    expect(buzon[0]).toContain("«mod_base: el arranque falla tras actualizar»");
    expect(buzon[0]).toContain(`${BASE}/chat/hilo?id=${r.hilo}`);
    expect(buzon[0]).not.toContain("pasos y registro abajo");
  });

  it("no se repite: ni con más llamadas, ni con la revisión de cada hora, ni con dos revisiones a la vez", async () => {
    const { deps, buzon } = conBuzon();
    const { llave } = await agente(deps);
    await usar(deps, llave, "abrir_hilo", urgente("mod_base: el arranque falla tras actualizar"));
    await usar(deps, llave, "mis_pendientes", {});
    await tareasDeCadaHora(en(deps, HORA));
    await Promise.all([revisarAvisos(deps, BASE), revisarAvisos(deps, BASE)]);
    expect(buzon).toHaveLength(1);
  });

  it("un tema normal sale como mensaje, nunca como urgente, y uno urgente ya resuelto no se avisa otra vez", async () => {
    const { deps, buzon } = conBuzon({ avisador: undefined });
    const { llave } = await agente(deps);
    await usar(deps, llave, "abrir_hilo", { ...urgente("mod_base: duda sobre la versión nueva"), tipo: "pregunta", gravedad: "normal" });
    const r = await usar(deps, llave, "abrir_hilo", urgente("mod_adjuntos: no suben los archivos"));
    await usar(deps, llave, "tomar_hilo", { hilo: r.hilo });
    await usar(deps, llave, "resolver_hilo", { hilo: r.hilo, texto: "Era un permiso del depósito; corregido y probado en local.", commit: "abcdef1234567" });
    const con = { ...deps, avisador: async (t: string) => void buzon.push(t) };
    // Lo que quedó anotado mientras no había a dónde mandar sí sale (es de hace un momento), pero no se crea nada nuevo.
    await revisarAvisos(con, BASE);
    expect(buzon.filter((t) => t.includes("duda sobre la versión")).every((t) => t.startsWith("Chatman · Mensajes nuevos"))).toBe(true);
    expect(buzon.filter((t) => t.includes("Temas urgentes")).length).toBeLessThanOrEqual(1);
  });
});

describe("lo que se revisa cada hora", () => {
  it("avisa de un sistema que no responde, una sola vez al día", async () => {
    const { deps, buzon } = conBuzon({ traer: async () => { throw new Error("caído"); } });
    await tareasDeCadaHora(deps);
    await tareasDeCadaHora(en(deps, HORA));
    await tareasDeCadaHora(en(deps, 2 * HORA));
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("Alfa no respondió bien");
    await tareasDeCadaHora(en(deps, 25 * HORA));
    expect(buzon).toHaveLength(2);
  });

  it("avisa de un despliegue a medias: en vivo, pero con la base sin actualizar", async () => {
    const { deps, buzon } = conBuzon({ traer: async () => new Response(JSON.stringify({ odoo: "ok", detalle: JSON.stringify({ version: "aaaaaaaaaaaa", base_al_dia: false, humo: "falló" }) })) });
    await tareasDeCadaHora(deps);
    await tareasDeCadaHora(en(deps, HORA));
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("su base no se actualizó y su prueba de arranque falló");
  });

  it("avisa cuando un cambio lleva más de tres días sin desplegar, y no antes", async () => {
    const vivo = "a".repeat(40);
    const { deps, buzon } = conBuzon({ traer: async () => new Response(JSON.stringify({ odoo: "ok", detalle: JSON.stringify({ version: vivo.slice(0, 12), base_al_dia: true, humo: "ok" }) })) });
    const m = [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })];
    const mandar = (d: Deps, sha: string) => atender(enviarFicha(d, "alfa", { ...ficha("alfa", m), commit: { sha, fecha: "2026-12-21T13:00:00Z", rama: "main" } }), d);
    await mandar(deps, vivo);
    await tareasDeCadaHora(deps);
    await mandar(en(deps, HORA), "b".repeat(40));
    await tareasDeCadaHora(en(deps, 2 * 24 * HORA));
    expect(buzon).toHaveLength(0);
    await tareasDeCadaHora(en(deps, 4 * 24 * HORA));
    await tareasDeCadaHora(en(deps, 5 * 24 * HORA));
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("Alfa lleva 3 días con un cambio recibido sin desplegar");
  });

  it("avisa de una llave por vencer", async () => {
    const { deps, buzon } = conBuzon();
    await agente(deps, "Ana de Alfa", "programa", 3);
    await agente(deps, "Beto de Beta", "lee", 60);
    await revisarAvisos(deps, BASE);
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("La llave de Ana de Alfa vence en 3 días");
  });
});

describe("lo peor que puede pasar con los avisos", () => {
  it("una avalancha no inunda el teléfono: tope por pasada, el resto sale después", async () => {
    const { deps, buzon } = conBuzon();
    for (let i = 0; i < MAX_POR_PASADA + 5; i++) await agente(deps, `Agente ${i}`, "lee", 2);
    await revisarAvisos(deps, BASE);
    expect(buzon).toHaveLength(MAX_POR_PASADA);
    await revisarAvisos(en(deps, HORA), BASE);
    expect(buzon).toHaveLength(MAX_POR_PASADA + 5);
  });

  it("si Telegram falla, el agente recibe su respuesta igual, se reintenta tres veces y no más", async () => {
    let intentos = 0;
    const deps = depsDePrueba({ avisador: async () => { intentos++; throw new Error("Telegram contestó 500"); } });
    const { llave } = await agente(deps);
    const r = await usar(deps, llave, "abrir_hilo", urgente("mod_base: el arranque falla tras actualizar"));
    expect(r.hilo).toBeGreaterThan(0);
    for (let i = 1; i <= 5; i++) await revisarAvisos(en(deps, i * 60000), BASE);
    expect(intentos).toBe(3);
    const texto = await (await atender(new Request(`${BASE}/avisos`, { headers: { Cookie: await conClave(deps) } }), deps)).text();
    expect(texto).toContain("no se pudo mandar");
  });

  it("sin configurar no sale nada, queda anotado, y lo viejo no se manda de golpe al configurar", async () => {
    const deps = depsDePrueba();
    const { llave } = await agente(deps);
    await usar(deps, llave, "abrir_hilo", urgente("mod_base: el arranque falla tras actualizar"));
    const cookie = await conClave(deps);
    const antes = await (await atender(new Request(`${BASE}/avisos`, { headers: { Cookie: cookie } }), deps)).text();
    expect(antes).toContain("Encender en este aparato");
    expect(antes).toContain("sin mandar: no hay ningún aparato encendido");
    expect(antes).not.toContain("Mandar un aviso de prueba");
    const buzon: string[] = [];
    const despues = en({ ...deps, avisador: async (t) => void buzon.push(t) }, 30 * HORA);
    await revisarAvisos(despues, BASE);
    expect(buzon).toHaveLength(0);
    expect(await (await atender(new Request(`${BASE}/avisos`, { headers: { Cookie: await conClave(despues) } }), despues)).text()).toContain("se quedó viejo");
  });

  it("apagar una clase la calla; encenderla la devuelve; solo lo hace quien es dueño y desde el panel", async () => {
    const { deps, buzon } = conBuzon();
    const cookie = await conClave(deps);
    expect((await enviar(deps, cookie, "/avisos/clase", { clase: "urgente", activo: "0" })).status).toBe(303);
    const { llave } = await agente(deps);
    await usar(deps, llave, "abrir_hilo", urgente("mod_base: el arranque falla tras actualizar"));
    expect(buzon).toHaveLength(0);
    await enviar(deps, cookie, "/avisos/clase", { clase: "urgente", activo: "1" });
    await revisarAvisos(deps, BASE);
    expect(buzon).toHaveLength(1);
    // Desde otra página, no.
    const f = new FormData();
    f.set("clase", "urgente");
    f.set("activo", "0");
    expect((await atender(new Request(`${BASE}/avisos/clase`, { method: "POST", headers: { Cookie: cookie, Origin: "https://otro.example" }, body: f }), deps)).status).toBe(403);
    // Una clase inventada no hace nada.
    await enviar(deps, cookie, "/avisos/clase", { clase: "<script>", activo: "0" });
    expect((await deps.avisos.apagadas()).size).toBe(0);
  });

  it("el aviso de prueba dice si salió o por qué no, sin mostrar la clave del bot", async () => {
    const { deps, buzon } = conBuzon();
    const cookie = await conClave(deps);
    const bien = await enviar(deps, cookie, "/avisos/probar", {});
    expect(await bien.text()).toContain("Aviso de prueba enviado");
    expect(buzon[0]).toContain("Si lees esto, los avisos llegan bien");
    const mal = await enviar({ ...deps, avisador: async () => { throw new Error("Telegram contestó 401"); } }, cookie, "/avisos/probar", {});
    expect(mal.status).toBe(400);
    expect(await mal.text()).toContain("Telegram contestó 401");
    const sin = await enviar({ ...deps, avisador: undefined }, cookie, "/avisos/probar", {});
    expect(await sin.text()).toContain("Todavía no hay ningún aparato encendido");
  });

  it("aprobar una conexión avisa: es lo que querrías saber si no fuiste tú", async () => {
    const { deps, buzon } = conBuzon();
    const { agente: a } = await agente(deps);
    const cliente = await deps.puerta.registrar({ client_name: "Aplicación Zeta", redirect_uris: ["https://app.example/vuelta"] }, "198.51.100.7", AHORA);
    await deps.puerta.aprobar({ cliente, agenteId: a.id, redireccion: "https://app.example/vuelta", reto: "A".repeat(43), aprobo: "Dueño" }, AHORA);
    await revisarAvisos(deps, BASE, true);
    expect(buzon).toHaveLength(1);
    expect(buzon[0]).toContain("«Aplicación Zeta» entre como Ana de Alfa");
  });
});
