/** Alfred, etapas 0 y 1: el interruptor, el freno, el registro y un parte al día. El modelo es de mentira: ninguna prueba llama a Meta. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { Alfred, costoDe, diaDelParte, MAX_PARTE, MODELOS_APAGADOS, PRECIOS, resumenDeLaCasa, TOPE_AL_DIA } from "../src/alfred";
import { FalloDelPensador, meta, type Pensador } from "../src/alfred_meta";
import { atender, tareasDeCadaHora } from "../src/handler";
import { crearSesion, GALLETA } from "../src/sesion";
// @ts-expect-error: guion de Node, sin tipos.
import { revisarSecretos } from "../scripts/preparar_despliegue.mjs";
import { AHORA, CLAVE, depsDePrueba, pensadorDePrueba } from "./datos";

const BASE = "https://chatman.example";
/** Las 7:23 de la noche en Panamá: la primera pasada del cron después de las 00:00 UTC. Cierra el 21 de diciembre. */
const NOCHE = new Date("2026-12-22T00:23:00Z");
const LLAVE = "LLM_llave-inventada-de-prueba-0000";

async function casa(pensador: Pensador | null = pensadorDePrueba(), ahora = NOCHE) {
  const deps = depsDePrueba();
  const reloj = { ahora };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db as D1Database;
  deps.alfred = new Alfred(db, pensador ?? undefined);
  await deps.registro.cargar(AHORA);
  // Como lo crea la migración donde Chatman ya es un negocio: sin llave que abra el conector. Aquí su negocio es «alfa».
  await db.prepare("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, voz) VALUES ('ALFRED', 'alfa', 'programa', 'sin-llave:alfred', '', ?, '9999-12-31T00:00:00.000Z', 'xi-m-PRfCKe8kdrG3nuXOAnoH')").bind(AHORA.toISOString()).run();
  const suyos = async () => (await db.prepare("SELECT m.texto, m.quitados, h.para FROM mensajes m JOIN hilos h ON h.id = m.hilo WHERE m.autor = 'ALFRED' AND m.clase = 'mensaje' ORDER BY m.id LIMIT 20").all<{ texto: string; quitados: number; para: string }>()).results;
  const pasan = (min: number) => void (reloj.ahora = new Date(reloj.ahora.getTime() + min * 60000));
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const enviar = async (ruta: string, datos: Record<string, string> = {}, galleta = cookie, origen = BASE) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: galleta, Origin: origen }, body: f }), deps);
  };
  const ver = async (ruta: string, galleta = cookie) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: galleta } }), deps);
  return { deps, db, alfred: deps.alfred, suyos, pasan, enviar, ver, cookie };
}

describe("el cliente de Meta", () => {
  it("pide por Chat Completions: lo fijo primero, salida con tope, razonamiento bajo, sin herramientas y sin «store»", async () => {
    const pedidos: Array<{ url: string; o: RequestInit }> = [];
    const traer = (async (url: string, o: RequestInit) => (pedidos.push({ url, o }), Response.json({ choices: [{ message: { content: "listo" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } }))) as unknown as typeof fetch;
    const r = await meta(LLAVE, traer).pensar({ modelo: "muse-ember-1.1", instrucciones: "Lo fijo.", mensajes: [{ rol: "user", texto: "Los datos." }], maxSalida: 200 });
    expect(r).toEqual({ texto: "listo", entrada: 12, salida: 3 });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].url).toBe("https://api.meta.ai/v1/chat/completions");
    expect((pedidos[0].o.headers as Record<string, string>).Authorization).toBe(`Bearer ${LLAVE}`);
    const cuerpo = JSON.parse(String(pedidos[0].o.body));
    expect(cuerpo).toEqual({
      model: "muse-ember-1.1",
      messages: [{ role: "system", content: "Lo fijo." }, { role: "user", content: "Los datos." }],
      max_completion_tokens: 200, reasoning_effort: "low", prompt_cache_key: "alfred",
    });
    // `store` y `max_output_tokens` son de Responses: en este formato no existen, y uno de más puede dar error 400.
    for (const campo of ["store", "max_output_tokens", "max_tokens", "tools", "tool_choice"]) expect(cuerpo).not.toHaveProperty(campo);
  });

  it("un fallo sale con su código corto: nunca la llave ni el texto que manda el otro lado", async () => {
    const con = (r: () => Response | Promise<Response>) => meta(LLAVE, (async () => r()) as unknown as typeof fetch).pensar({ modelo: "muse-ember-1.1", instrucciones: "x", mensajes: [], maxSalida: 10 });
    const fallo = async (r: () => Response | Promise<Response>) => con(r).then(() => "no falló", (e: unknown) => (expect(e).toBeInstanceOf(FalloDelPensador), (e as Error).message));
    expect(await fallo(() => Response.json({ error: { code: "invalid_api_key", message: `la llave ${LLAVE} no sirve, cliente de prueba` } }, { status: 401 }))).toBe("401 invalid_api_key");
    expect(await fallo(() => Response.json({ error: { code: `codigo raro con ${LLAVE}`, type: "rate_limit" } }, { status: 429 }))).toBe("429 rate_limit");
    expect(await fallo(() => new Response("<html>caído</html>", { status: 502 }))).toBe("502");
    expect(await fallo(() => Promise.reject(new Error(`no se pudo conectar con Bearer ${LLAVE}`)))).toBe("sin_respuesta");
    expect(await fallo(() => Promise.reject(Object.assign(new Error("se acabó"), { name: "TimeoutError" })))).toBe("tiempo");
    expect(await fallo(() => Response.json({ choices: [] }))).toBe("ilegible");
  });
});

describe("el freno y los precios", () => {
  it("la cuenta sale de los precios del plan, en millonésimas de dólar; el modelo más caro no tiene precio ni se llama", () => {
    expect(costoDe("muse-spark-1.3", 50_000, 2_500)).toBe(73_125);
    expect(costoDe("muse-ember-1.1", 50_000, 2_500)).toBe(4_375);
    expect(TOPE_AL_DIA).toBe(2_000_000);
    expect(MODELOS_APAGADOS).toContain("muse-wonder-1.0");
    expect(Object.keys(PRECIOS)).not.toContain("muse-wonder-1.0");
    expect(() => costoDe("muse-wonder-1.0", 1, 1)).toThrow("modelo_sin_precio");
  });

  it("aparta antes de llamar y deja solo lo que costó de verdad", async () => {
    let apartadoAlLlamar = 0;
    const m = await casa();
    const pensador: Pensador = { pensar: async () => ((apartadoAlLlamar = await m.alfred.gastado(NOCHE)), { texto: "listo", entrada: 40, salida: 5 }) };
    const alfred = new Alfred(m.db, pensador);
    const p = await alfred.probar(NOCHE);
    // Mientras el modelo piensa ya está apartado lo peor que puede costar: 200 tokens de salida y cada letra enviada.
    expect(apartadoAlLlamar).toBeGreaterThanOrEqual(Math.ceil(200 * 0.35));
    const real = costoDe("muse-ember-1.1", 40, 5);
    expect(p).toMatchObject({ motivo: "prueba", salio: "bien", modelo: "muse-ember-1.1", entrada: 40, salida: 5, micros: real });
    expect(apartadoAlLlamar).toBeGreaterThan(real);
    expect(await alfred.gastado(NOCHE)).toBe(real);
    expect((await alfred.estado(NOCHE)).llamadas).toBe(1);
  });

  it("si no alcanza, corta ANTES de llamar: no publica, lo anota y no toca lo gastado", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.alfred.encender(true, "Dueña", NOCHE);
    await m.db.prepare("INSERT INTO alfred_gasto (dia, micros) VALUES ('2026-12-22', ?)").bind(TOPE_AL_DIA - 100).run();
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("sin_presupuesto");
    expect(pensador.pedidos).toHaveLength(0);
    expect(await m.suyos()).toHaveLength(0);
    expect(await m.alfred.gastado(NOCHE)).toBe(TOPE_AL_DIA - 100);
    expect((await m.alfred.pasadas())[0]).toMatchObject({ motivo: "parte", salio: "sin_presupuesto", micros: 0 });
    expect(await (await m.ver("/alfred")).text()).toContain("Este tope lo pone Chatman, no Meta");
    // El día de gasto cambia a las 00:00 UTC: al día siguiente vuelve a haber cupo.
    expect(await m.alfred.gastado(new Date("2026-12-23T00:23:00Z"))).toBe(0);
  });

  it("un fallo del modelo no publica ni deja gasto apartado; se reintenta a la hora, y no más de tres veces en el día", async () => {
    let veces = 0;
    const m = await casa({ pensar: async () => (veces++, Promise.reject(new FalloDelPensador("429 rate_limit"))) });
    await m.alfred.encender(true, "Dueña", NOCHE);
    for (let i = 0; i < 4; i++) {
      await m.alfred.ronda(m.deps, m.deps.ahora());
      m.pasan(60);
    }
    expect(veces).toBe(3);
    expect(await m.suyos()).toHaveLength(0);
    expect(await m.alfred.gastado(NOCHE)).toBe(0);
    expect((await m.alfred.pasadas()).map((p) => p.salio)).toEqual(["429 rate_limit", "429 rate_limit", "429 rate_limit"]);
    expect(await m.db.prepare("SELECT estado, intentos FROM alfred_partes WHERE dia = '2026-12-21'").first()).toEqual({ estado: "fallo", intentos: 3 });
    expect(await (await m.ver("/alfred")).text()).toContain("El modelo falló con el código «429 rate_limit»");
  });
});

describe("el parte del día", () => {
  it("apagado (como nace) no llama al modelo ni escribe; lo anota una sola vez", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    expect(await m.alfred.encendido()).toBe(false);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("apagado");
    m.pasan(60);
    expect(await m.alfred.ronda(m.deps, m.deps.ahora())).toBe("apagado");
    expect(pensador.pedidos).toHaveLength(0);
    expect(await m.suyos()).toHaveLength(0);
    expect((await m.alfred.pasadas()).map((p) => p.salio)).toEqual(["apagado"]);
  });

  it("sin llave del modelo no falla nada: lo dice y sigue", async () => {
    const m = await casa(null);
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("sin_llave");
    expect(await m.suyos()).toHaveLength(0);
    const pagina = await (await m.ver("/alfred")).text();
    expect(pagina).toContain("No hay llave del modelo");
    expect(pagina).not.toContain('action="/alfred/probar"');
  });

  it("fuera de su hora no hace nada, ni un viaje a la base", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.alfred.encender(true, "Dueña", AHORA);
    expect(diaDelParte(AHORA)).toBe("");
    expect(diaDelParte(NOCHE)).toBe("2026-12-21");
    expect(diaDelParte(new Date("2026-12-22T05:23:00Z"))).toBe("");
    expect(await new Alfred(null as unknown as D1Database, pensador).ronda(m.deps, AHORA)).toBe("no_toca");
    expect(pensador.pedidos).toHaveLength(0);
  });

  it("encendido, a su hora publica UN parte en la sala de su negocio, con el modelo del parte y solo con datos de la casa", async () => {
    const pensador = pensadorDePrueba("Hoy se cerró: nada.\nSigue abierto: 1 tema (#tema1).");
    const m = await casa(pensador);
    const ana = await m.deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await m.deps.chat.abrirHilo({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, { tipo: "problema", titulo: "mod_adjuntos: el arranque no abre", texto: "Se detiene en la migración del módulo." }, new Date(AHORA.getTime() - 5 * 86400000));
    await m.deps.turnos.anotar(ana.agente, NOCHE);
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("bien");
    expect(await m.suyos()).toEqual([{ texto: "Hoy se cerró: nada.\nSigue abierto: 1 tema (#tema1).", quitados: 0, para: "alfa" }]);
    expect(pensador.pedidos).toHaveLength(1);
    const pedido = pensador.pedidos[0];
    expect(pedido.modelo).toBe("muse-spark-1.3");
    expect(pedido.instrucciones).toContain("Solo lo que está en los DATOS");
    expect(pedido.mensajes).toHaveLength(1);
    expect(pedido.mensajes[0].texto).toContain("DATOS DEL DÍA 2026-12-21");
    expect(pedido.mensajes[0].texto).toContain("#tema1 «mod_adjuntos: el arranque no abre», 5 días, nadie lo lleva");
    expect(pedido.mensajes[0].texto).toContain("Agentes que vinieron hoy: 1 (Ana)");
    const estado = await m.alfred.estado(NOCHE);
    expect(estado.parte).toMatchObject({ dia: "2026-12-21", estado: "publicado", texto: "Hoy se cerró: nada.\nSigue abierto: 1 tema (#tema1)." });
    expect(estado.pasadas[0]).toMatchObject({ motivo: "parte", salio: "bien", entrada: 900, salida: 60, micros: costoDe("muse-spark-1.3", 900, 60) });
    expect(estado.gastado).toBe(costoDe("muse-spark-1.3", 900, 60));
  });

  it("uno por día: ni aunque el cron corra dos veces, ni dos a la vez; y al día siguiente, otro", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.alfred.encender(true, "Dueña", NOCHE);
    const juntas = await Promise.all([m.alfred.ronda(m.deps, NOCHE), new Alfred(m.db, pensador).ronda(m.deps, NOCHE)]);
    expect(juntas.sort()).toEqual(["bien", "ya_estaba"]);
    m.pasan(60);
    await tareasDeCadaHora(m.deps);
    m.pasan(60);
    await tareasDeCadaHora(m.deps);
    expect(await m.suyos()).toHaveLength(1);
    expect(pensador.pedidos).toHaveLength(1);
    m.pasan(22 * 60);
    await tareasDeCadaHora(m.deps);
    expect(await m.suyos()).toHaveLength(2);
    expect((await m.db.prepare("SELECT dia FROM alfred_partes ORDER BY dia LIMIT 5").all<{ dia: string }>()).results.map((p) => p.dia)).toEqual(["2026-12-21", "2026-12-22"]);
  });

  it("si una pasada publicó y se cortó antes de anotarlo, la siguiente no escribe otro", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.alfred.encender(true, "Dueña", NOCHE);
    await m.alfred.ronda(m.deps, NOCHE);
    await m.db.prepare("UPDATE alfred_partes SET estado = 'empezado', mensaje = 0 WHERE dia = '2026-12-21'").run();
    m.pasan(60);
    expect(await m.alfred.ronda(m.deps, m.deps.ahora())).toBe("ya_publicado");
    expect(await m.suyos()).toHaveLength(1);
    expect(pensador.pedidos).toHaveLength(1);
  });

  it("lo que escribe pasa por el limpiador, y no le deja una mención a nadie", async () => {
    const m = await casa(pensadorDePrueba("Te toca a ti: escribirle a cliente@negocio.example, llamar al 6123-4567 y avisar a @Ana."));
    await m.deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("bien");
    const [dicho] = await m.suyos();
    expect(dicho.texto).toBe("Te toca a ti: escribirle a [quitado], llamar al [quitado] y avisar a Ana.");
    expect((await m.alfred.estado(NOCHE)).parte?.texto).toBe(dicho.texto);
    expect((await m.db.prepare("SELECT COUNT(*) AS n FROM menciones").first<{ n: number }>())?.n).toBe(0);
  });

  it("los datos que viajan al modelo también pasan por el limpiador", async () => {
    const m = await casa();
    await m.db.prepare("INSERT INTO encargos (titulo, titulo_llano, pasos, autor, autor_sistema, creado) VALUES ('Avisar a cliente@negocio.example del cambio', 'avisar', 'Pasos inventados de prueba, largos.', 'Ana', 'alfa', ?)").bind(AHORA.toISOString()).run();
    const datos = await resumenDeLaCasa(m.deps, NOCHE);
    expect(datos).toContain("Tareas que la persona dueña tiene pendientes: 1 («Avisar a [quitado] del cambio»)");
    expect(datos).not.toContain("@negocio");
  });

  it("un parte largo no se publica cortado: se pide otra vez, más corto, una sola vez", async () => {
    const respuestas = ["Demasiado largo. ".repeat(100), "Hoy la casa está en orden."];
    const pedidos: number[] = [];
    const m = await casa({ pensar: async (p) => (pedidos.push(p.mensajes.length), { texto: respuestas[pedidos.length - 1], entrada: 100, salida: 10 }) });
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("bien");
    // La segunda vez lleva lo que escribió y el pedido de acortar.
    expect(pedidos).toEqual([1, 3]);
    expect((await m.suyos()).map((x) => x.texto)).toEqual(["Hoy la casa está en orden."]);
    expect((await m.alfred.pasadas())[0]).toMatchObject({ salio: "bien", entrada: 200, salida: 20 });
  });

  it("y si vuelve a salir largo, no se publica: queda anotado y lo gastado se cuenta", async () => {
    let veces = 0;
    const m = await casa({ pensar: async () => (veces++, { texto: "x".repeat(MAX_PARTE + 1), entrada: 100, salida: 400 }) });
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("muy_largo");
    expect(veces).toBe(2);
    expect(await m.suyos()).toHaveLength(0);
    expect(await m.alfred.gastado(NOCHE)).toBe(2 * costoDe("muse-spark-1.3", 100, 400));
    expect(await (await m.ver("/alfred")).text()).toContain("No se publicó cortado");
  });

  it("con la escritura de los agentes en pausa no llama al modelo", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.alfred.encender(true, "Dueña", NOCHE);
    await m.deps.chat.ponerPausa(true, NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("chat_en_pausa");
    expect(pensador.pedidos).toHaveLength(0);
  });

  it("la llave no aparece en ningún error, registro ni tabla", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const traer = (async () => Response.json({ error: { code: "invalid_api_key", message: `la llave ${LLAVE} no sirve` } }, { status: 401 })) as unknown as typeof fetch;
    const m = await casa(meta(LLAVE, traer));
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("401 invalid_api_key");
    await m.enviar("/alfred/probar");
    const pagina = await (await m.ver("/alfred?probada=1")).text();
    expect(pagina).toContain("El modelo falló con el código «401 invalid_api_key»");
    const cruda = new DatabaseSync(":memory:");
    for (const a of readdirSync("migrations").sort()) cruda.exec(readFileSync(`migrations/${a}`, "utf8"));
    const tablas = (cruda.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_buscar%'").all() as Array<{ name: string }>).map((t) => t.name);
    let todo = pagina + JSON.stringify(consola.mock.calls);
    for (const tabla of tablas) todo += JSON.stringify((await m.db.prepare(`SELECT * FROM ${tabla} LIMIT 500`).all()).results);
    expect(todo).toContain("401 invalid_api_key");
    expect(todo).not.toContain(LLAVE);
    expect(todo).not.toContain("no sirve");
    consola.mockRestore();
  });
});

describe("Ajustes › Alfred", () => {
  it("la persona dueña lo enciende y lo apaga; se ve lo gastado, si hay llave y lo último que hizo", async () => {
    const m = await casa();
    const antes = await (await m.ver("/alfred")).text();
    expect(antes).toContain("<strong>Apagado</strong>");
    expect(antes).toContain("Hay llave del modelo.");
    expect(antes).toContain("<strong>0.00</strong>de 2.00 USD hoy");
    expect(antes).not.toContain("<script");
    expect(await (await m.ver("/ajustes")).text()).toContain('href="/alfred"');
    const r = await m.enviar("/alfred/encender", { que: "1" });
    expect(r.status).toBe(303);
    expect(r.headers.get("Location")).toBe("/alfred");
    expect(await m.alfred.encendido()).toBe(true);
    expect(await (await m.ver("/alfred")).text()).toContain("<strong>Encendido</strong>");
    await m.enviar("/alfred/encender", { que: "0" });
    expect(await m.alfred.encendido()).toBe(false);
    // Un valor que no es encender ni apagar no cambia nada.
    expect((await m.enviar("/alfred/encender", { que: "quizá" })).status).not.toBe(303);
  });

  it("solo la persona dueña toca el interruptor o prueba la llave, y solo desde el propio panel", async () => {
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    const sofia = await m.deps.usuarios.invitar({ correo: "sofia@negocio.example", nombre: "Sofía", rol: "supervisor" }, AHORA);
    const suya = `${GALLETA}=${await crearSesion(m.deps.secretoSesion!, { uid: sofia.id, ver: sofia.sesiones }, NOCHE.getTime())}`;
    for (const [ruta, datos] of [["/alfred/encender", { que: "1" }], ["/alfred/probar", {}]] as const) {
      const r = await m.enviar(ruta, datos, suya);
      expect(r.status, ruta).not.toBe(303);
      expect(await r.text(), ruta).toContain("solo quien tiene rol de dueño");
    }
    expect((await m.ver("/alfred", suya)).status).toBe(303);
    expect(await (await m.ver("/ajustes", suya)).text()).not.toContain('href="/alfred"');
    // Desde otro sitio, ni con la sesión de la dueña.
    expect((await m.enviar("/alfred/encender", { que: "1" }, m.cookie, "https://otro.example")).status).toBe(403);
    expect((await m.enviar("/alfred/probar", {}, m.cookie, "https://otro.example")).status).toBe(403);
    expect(await m.alfred.encendido()).toBe(false);
    expect(pensador.pedidos).toHaveLength(0);
    expect(await m.alfred.pasadas()).toHaveLength(0);
  });

  it("«Probar la llave» hace UNA llamada al modelo más barato, aunque esté apagado: cuenta para el tope, queda anotada y se dice en palabras", async () => {
    const pensador = pensadorDePrueba("listo");
    const m = await casa(pensador);
    expect(await (await m.ver("/alfred")).text()).toContain('action="/alfred/probar"');
    const r = await m.enviar("/alfred/probar");
    expect(r.status).toBe(303);
    expect(r.headers.get("Location")).toBe("/alfred?probada=1");
    expect(pensador.pedidos).toHaveLength(1);
    expect(pensador.pedidos[0]).toMatchObject({ modelo: "muse-ember-1.1", maxSalida: 200 });
    expect(await m.alfred.encendido()).toBe(false);
    expect(await m.suyos()).toHaveLength(0);
    const estado = await m.alfred.estado(NOCHE);
    expect(estado.gastado).toBe(costoDe("muse-ember-1.1", 900, 60));
    expect(estado.pasadas[0]).toMatchObject({ motivo: "prueba", salio: "bien", modelo: "muse-ember-1.1" });
    const pagina = await (await m.ver("/alfred?probada=1")).text();
    expect(pagina).toMatch(/La llave sirve: el modelo contestó en \d+ milésimas de segundo\./);
    expect(pagina).toContain("Prueba de la llave");
  });

  it("y si el modelo no contesta bien, dice con qué código: nunca el texto ajeno", async () => {
    const m = await casa({ pensar: async () => Promise.reject(new FalloDelPensador("403 unsupported_country")) });
    await m.enviar("/alfred/probar");
    const pagina = await (await m.ver("/alfred?probada=1")).text();
    expect(pagina).toContain("El modelo falló con el código «403 unsupported_country».");
    expect(await m.alfred.gastado(NOCHE)).toBe(0);
  });

  it("sin llave no hay nada que probar", async () => {
    const m = await casa(null);
    const r = await m.enviar("/alfred/probar");
    expect(r.status).not.toBe(303);
    expect(await r.text()).toContain("No hay llave del modelo que probar");
    expect(await m.alfred.pasadas()).toHaveLength(0);
  });
});

describe("el agente ALFRED", () => {
  const hasta = (n: number): DatabaseSync => {
    const db = new DatabaseSync(":memory:");
    for (const a of readdirSync("migrations").sort().filter((x) => Number(x.slice(0, 4)) <= n)) db.exec(readFileSync(`migrations/${a}`, "utf8"));
    return db;
  };

  it("la migración lo crea donde Chatman ya es un negocio: escribe, tiene su voz y ninguna llave abre con él", async () => {
    const db = hasta(42);
    db.exec("INSERT INTO sistemas (id, nombre, salud_url, creado) VALUES ('chatman', 'Chatman', '', '2026-12-25T00:00:00.000Z')");
    db.exec(readFileSync("migrations/0043_alfred.sql", "utf8"));
    const fila = db.prepare("SELECT * FROM agentes WHERE nombre = 'ALFRED'").get() as Record<string, unknown>;
    expect(fila).toMatchObject({ sistema: "chatman", oficio: "programa", voz: "xi-m-PRfCKe8kdrG3nuXOAnoH", activo: 1, llave_pista: "" });
    // La huella de una llave son 64 letras en hexadecimal: esto no lo es, así que ninguna llave da con él.
    expect(String(fila.llave_hash)).not.toMatch(/^[0-9a-f]{64}$/);
    expect(db.prepare("SELECT valor FROM alfred_ajustes WHERE clave = 'encendido'").get()).toBeUndefined();
    // Correrla otra vez sobre lo mismo no crea otro (por si alguien ya lo había creado a mano).
    db.exec("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence) SELECT 'x', 'chatman', 'lee', 'h', 'p', 'c', 'v' WHERE 0");
    expect((db.prepare("SELECT COUNT(*) AS n FROM agentes").get() as { n: number }).n).toBe(1);
  });

  it("una instalación nueva empieza vacía, y Alfred lo dice en vez de fallar", async () => {
    expect((hasta(43).prepare("SELECT COUNT(*) AS n FROM agentes").get() as { n: number }).n).toBe(0);
    const pensador = pensadorDePrueba();
    const m = await casa(pensador);
    await m.db.prepare("DELETE FROM agentes WHERE nombre = 'ALFRED'").run();
    await m.alfred.encender(true, "Dueña", NOCHE);
    expect(await m.alfred.ronda(m.deps, NOCHE)).toBe("sin_agente");
    expect(pensador.pedidos).toHaveLength(0);
  });

  it("en Agentes no se le ofrece una llave: no entra por el conector", async () => {
    const m = await casa();
    const pagina = await (await m.ver("/agentes")).text();
    expect(pagina).toContain("No tiene llave: escribe desde dentro de Chatman.");
    expect(pagina).not.toContain('action="/agentes/renovar"');
  });
});

describe("la llave viaja como las demás", () => {
  it("del entorno de GitHub al paso que arma los secretos, y de ahí al Worker; corta no pasa", () => {
    const flujo = readFileSync(".github/workflows/desplegar.yml", "utf8");
    const paso = flujo.slice(flujo.indexOf("- name: Qué hay y qué falta"), flujo.indexOf("- name: Probar la llave de las voces"));
    expect(paso).toContain("META_API_KEY: ${{ secrets.META_API_KEY }}");
    expect(revisarSecretos({ META_API_KEY: LLAVE }, new Set(["CLAVE_PANEL"])).poner).toEqual({ META_API_KEY: LLAVE });
    expect(revisarSecretos({ META_API_KEY: "LLM_corta" }, new Set(["CLAVE_PANEL"])).faltan.join(" ")).toContain("META_API_KEY es muy corto");
  });
});
