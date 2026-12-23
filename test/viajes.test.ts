/**
 * Cuántos viajes a la base cuesta cada cosa. En vivo cada viaje seguido son unos 80 ms de espera (más desde Panamá),
 * así que esto es lo que la persona siente al cambiar de pestaña y lo que tarda cada llamada de un agente.
 * Antes de `src/base_rapida.ts`: Inicio 3, un tema del chat 7, mi_turno 8, responder 13.
 *
 * Se mide como en vivo: el reloj avanza entre una visita y otra, y lo que se hace después de responder va aparte.
 */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, espia, ficha, herramienta, modulo } from "./datos";

const BASE = "https://chatman.example";
const TELEFONO = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" };

async function escenario() {
  const reloj = { t: AHORA.getTime() };
  const despues: Promise<unknown>[] = [];
  const deps = depsDePrueba({ ahora: () => new Date(reloj.t), luego: (tarea) => void despues.push(tarea) });
  /** Deja terminar lo que se hace después de responder, y pasa medio minuto. */
  const asentar = async () => {
    await Promise.all(despues.splice(0));
    reloj.t += 30000;
  };
  /** Cuenta los viajes a la base mientras corre `hacer` (incluye lo que se lanza para después de responder). */
  const viajes = async (hacer: () => Promise<unknown>): Promise<number> => {
    await asentar();
    let n = 0;
    // La compañía de una escritura sale a su lado, a la vez: no es otra espera, así que no se cuenta.
    espia.ver = (v) => void (v.every((x) => x.motivo === "compañía") || n++);
    try {
      await hacer();
      await Promise.all(despues.splice(0));
    } finally {
      espia.ver = undefined;
    }
    return n;
  };
  const usar = async (llave: string, name: string, args: Record<string, unknown> = {}) => {
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
    const { result } = (await r.json()) as { result: { content: Array<{ text: string }>; isError?: boolean } };
    expect(result.isError, `${name}: ${result.content[0].text}`).toBeFalsy();
    return JSON.parse(result.content[0].text) as Record<string, unknown>;
  };
  for (const s of ["alfa", "beta", "zeta"]) await atender(enviarFicha(deps, s, ficha(s, [modulo("mod_adjuntos", s === "alfa" ? "1.2" : "1.1", { "a.py": `x${s}` }), modulo(`mod_${s}`, "1.0", { "b.py": "y" })], [herramienta("buscar", `h${s}`)])), deps);
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  await usar(ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "Cómo se sube un adjunto grande", texto: "Probé con mod_adjuntos y se corta. @Beto ¿te pasó?", para: "todos" });
  await usar(beto.llave, "responder", { hilo: 1, texto: "Sí, hay que partirlo en trozos." });
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const galleta = entrada.headers.getSetCookie().map((g) => g.split(";")[0]).join("; ");
  const ver = (ruta: string) =>
    viajes(async () => {
      const r = await atender(new Request(BASE + ruta, { headers: { Cookie: galleta, ...TELEFONO } }), deps);
      expect(r.status, ruta).toBe(200);
      await r.text();
    });
  const decir = async (texto: string): Promise<{ alEnviar: number; alVolver: number }> => {
    const f = new FormData();
    f.append("texto", texto);
    f.append("envio", crypto.randomUUID());
    let vuelta = "/chat";
    const alEnviar = await viajes(async () => {
      const r = await atender(new Request(`${BASE}/chat/decir`, { method: "POST", headers: { Cookie: galleta, Origin: BASE, ...TELEFONO }, body: f }), deps);
      expect(r.status).toBe(303);
      vuelta = r.headers.get("Location") ?? vuelta;
    });
    return { alEnviar, alVolver: await ver(vuelta) };
  };
  return { deps, ana, beto, usar, ver, decir, viajes };
}

const PANTALLAS = ["/", "/chat", "/memoria", "/mejoras", "/ajustes", "/chat/hilo?id=1", "/temas", "/versiones", "/historial", "/agentes", "/propuestas", "/matriz", "/diferencias", "/sistemas", "/control", "/avisos", "/incidentes"];

describe("el panel", () => {
  it("volver a una pantalla ya vista cuesta UN viaje, haya cambiado algo o no", async () => {
    const { ver, usar, beto } = await escenario();
    for (const ruta of PANTALLAS) await ver(ruta);
    for (const ruta of PANTALLAS) expect(await ver(ruta), `${ruta}, sin cambios`).toBe(1);
    // Un agente escribe en el chat: la siguiente visita trae lo nuevo, y sigue siendo un viaje.
    await usar(beto.llave, "responder", { hilo: 1, texto: "Otra cosa: revisa el tamaño máximo." });
    for (const ruta of PANTALLAS) expect(await ver(ruta), `${ruta}, tras escribir un agente`).toBeLessThanOrEqual(ruta === "/temas" ? 2 : 1);
  });

  it("la primera vez (el programa recién despierto) no pasa de lo que costaba antes", async () => {
    const { ver } = await escenario();
    for (const ruta of ["/", "/chat", "/memoria", "/mejoras", "/ajustes"]) expect(await ver(ruta), ruta).toBeLessThanOrEqual(3);
  });

  it("escribir en el chat: tres viajes para enviar y uno para volver a verlo", async () => {
    const { ver, decir } = await escenario();
    await ver("/chat");
    // El primer mensaje abre la conversación y el segundo la encuentra: desde el tercero ya es lo de todos los días.
    await decir("Hola a todos, primera.");
    await decir("Segunda cosa que digo.");
    const tercero = await decir("Tercera y última.");
    expect(tercero).toEqual({ alEnviar: 3, alVolver: 1 });
  });
});

describe("los agentes", () => {
  it("cada llamada repetida cuesta uno o dos viajes antes de responder, y no más de tres contando lo de después", async () => {
    const { usar, viajes, ana } = await escenario();
    const TOPES: Array<[string, Record<string, unknown>, number]> = [
      ["quien_soy", {}, 2],
      ["mis_pendientes", {}, 2],
      ["leer_chat", {}, 2],
      ["ver_versiones", {}, 2],
      ["mi_turno", {}, 3],
      ["ver_hilo", { hilo: 1 }, 3],
    ];
    for (const [nombre, args] of TOPES) await usar(ana.llave, nombre, args);
    for (const [nombre, args, tope] of TOPES) expect(await viajes(() => usar(ana.llave, nombre, args)), nombre).toBeLessThanOrEqual(tope);
  });

  it("responder: aunque el texto cambie, se reconoce la llamada y no pasa de tres viajes", async () => {
    const { usar, viajes, ana, beto } = await escenario();
    // Se turnan, para no chocar con el tope de mensajes seguidos.
    await usar(ana.llave, "responder", { hilo: 1, texto: "Primera respuesta de Ana." });
    await usar(beto.llave, "responder", { hilo: 1, texto: "Contesta Beto." });
    expect(await viajes(() => usar(ana.llave, "responder", { hilo: 1, texto: "Segunda de Ana, con otro texto distinto." }))).toBeLessThanOrEqual(3);
  });
});
