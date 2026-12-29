/**
 * Cuánto espera la persona (o el agente) a la base antes de recibir su respuesta. En vivo cada viaje seguido son unos
 * 80 ms o más, y eso es lo que se siente al cambiar de pestaña.
 * Antes de `src/base_rapida.ts`: Inicio 3, un tema del chat 7, mi_turno 8, responder 13.
 *
 * Se mide como en vivo: el reloj avanza entre una visita y otra, y lo que se hace después de responder (o al lado, sin
 * frenar la respuesta) no cuenta como espera.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, espia, ficha, herramienta, modulo } from "./datos";
import { baseDePrueba, medidor } from "./d1";

// Como en vivo, ir a la base tarda: así una página armada de memoria sale antes de que vuelva la comprobación.
beforeAll(() => void (medidor.demora = 4));
afterAll(() => void (medidor.demora = 0));

const BASE = "https://chatman.example";
const TELEFONO = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", Accept: "text/html,application/xhtml+xml" };
/** Viajes que salen al lado de la respuesta y no la frenan. */
const AL_LADO = new Set(["compañía", "comprobación", "después de responder"]);

async function escenario() {
  const reloj = { t: AHORA.getTime() };
  const despues: Promise<unknown>[] = [];
  const cruda = baseDePrueba();
  const deps = depsDePrueba({ ahora: () => new Date(reloj.t), luego: (tarea) => void despues.push(tarea) }, cruda);
  /** Otro proceso sobre la misma base, con su propia memoria: en vivo hay varios, y un agente puede caer en cualquiera. */
  const otroProceso = depsDePrueba({ ahora: () => new Date(reloj.t) }, cruda);
  /** Deja terminar lo que se hace después de responder, y pasa medio minuto. */
  const asentar = async () => {
    await Promise.all(despues.splice(0));
    reloj.t += 30000;
  };
  /** Cuenta los viajes a la base que frenan la respuesta de `hacer`. Lo de después se deja terminar sin contarlo. */
  const viajes = async (hacer: () => Promise<unknown>): Promise<number> => {
    await asentar();
    let n = 0;
    espia.ver = (v) => void (v.every((x) => AL_LADO.has(x.motivo)) || n++);
    try {
      await hacer();
    } finally {
      espia.ver = undefined;
    }
    await Promise.all(despues.splice(0));
    return n;
  };
  const usar = async (llave: string, name: string, args: Record<string, unknown> = {}, donde = deps) => {
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), donde);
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
  /** Mira una pantalla como el teléfono. Devuelve lo que esperó a la base y la página que llegó. */
  const mirar = async (ruta: string, extra: Record<string, string> = {}, donde = deps) => {
    let pagina = "";
    const espero = await viajes(async () => {
      const r = await atender(new Request(BASE + ruta, { headers: { ...TELEFONO, ...extra, Cookie: [galleta, extra.Cookie].filter(Boolean).join("; ") } }), donde);
      expect(r.status, ruta).toBe(200);
      pagina = await r.text();
    });
    return { espero, pagina };
  };
  const ver = async (ruta: string) => (await mirar(ruta)).espero;
  const decir = async (texto: string) => {
    const f = new FormData();
    f.append("texto", texto);
    f.append("envio", crypto.randomUUID());
    let vuelta = "/chat";
    let recien = "";
    const alEnviar = await viajes(async () => {
      const r = await atender(new Request(`${BASE}/chat/decir`, { method: "POST", headers: { Cookie: galleta, Origin: BASE, ...TELEFONO }, body: f }), deps);
      expect(r.status).toBe(303);
      vuelta = r.headers.get("Location") ?? vuelta;
      recien = r.headers.getSetCookie().map((g) => g.split(";")[0]).find((g) => g.startsWith("recien=")) ?? "";
    });
    const alVolver = await mirar(vuelta, recien ? { Cookie: recien } : {});
    return { alEnviar, alVolver: alVolver.espero, recien, pagina: alVolver.pagina };
  };
  /** Un proceso recién despierto sobre la misma base: no recuerda nada. */
  const procesoNuevo = () => depsDePrueba({ ahora: () => new Date(reloj.t) }, cruda);
  return { deps, otroProceso, procesoNuevo, ana, beto, usar, ver, mirar, decir, viajes };
}

const PANTALLAS = ["/", "/tareas", "/recorrido?negocio=alfa", "/chat", "/memoria", "/mejoras", "/ajustes", "/chat/hilo?id=1", "/temas", "/temas/ordenar", "/versiones", "/ramas", "/ramas/estado", "/historial", "/agentes", "/propuestas", "/mapa", "/matriz", "/diferencias", "/sistemas", "/control", "/avisos", "/incidentes", "/alfred"];

describe("el panel", () => {
  it("abrir un tema por primera vez no son siete viajes en fila: lo que no depende de los mensajes viaja con ellos", async () => {
    const { ver, usar, ana } = await escenario();
    for (let i = 0; i < 2; i++) await usar(ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: `Otro tema con mod_adjuntos, el ${i}`, texto: `Como en #tema1, @Beto, parte ${i}.`, para: "todos" });
    await ver("/chat");
    await ver("/chat/hilo?id=1");
    // Su instantánea, todo lo del tema, y lo que citan sus mensajes.
    expect(await ver("/chat/hilo?id=3")).toBeLessThanOrEqual(3);
  });

  it("y si ese tema te mencionaba, la misma página ya dice que lo leíste", async () => {
    const { mirar, usar, ana } = await escenario();
    await usar(ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "Una pregunta sobre mod_adjuntos", texto: "@Dueño, ¿lo dejamos así?", para: "todos" });
    const { pagina } = await mirar("/chat/hilo?id=2");
    expect(pagina).toContain("lo leyó, no ha contestado");
    expect(pagina).not.toContain("no lo ha visto");
  });

  it("volver a una pantalla ya vista no espera a la base", async () => {
    const { ver } = await escenario();
    for (const ruta of PANTALLAS) await ver(ruta);
    for (const ruta of PANTALLAS) expect(await ver(ruta), ruta).toBe(0);
  });

  it("con ver UNA pantalla, las cinco del menú quedan listas: el primer toque en cada pestaña tampoco espera", async () => {
    const { ver } = await escenario();
    // La primera vuelta enseña qué lee cada pestaña (en vivo eso queda guardado en la base para el proceso siguiente).
    for (const ruta of ["/", "/chat", "/memoria", "/mejoras", "/ajustes"]) await ver(ruta);
    await ver("/historial");
    for (const ruta of ["/chat", "/memoria", "/mejoras", "/ajustes", "/"]) expect(await ver(ruta), ruta).toBe(0);
  });

  it("el mapa junta cinco lecturas (agentes, visitas, despertadores, propuestas y salas) y aun así espera lo que una pantalla cualquiera", async () => {
    const { ver, mirar, procesoNuevo } = await escenario();
    // La primera vez de todas: su persona y sus sistemas, y todo lo del mapa junto.
    expect(await ver("/mapa")).toBeLessThanOrEqual(4);
    expect(await ver("/mapa")).toBe(0);
    // Un proceso recién despierto la arma con su instantánea: un viaje.
    const vista = await mirar("/mapa", {}, procesoNuevo());
    expect(vista.espero).toBe(1);
    expect(vista.pagina).toContain('class="mapa-dibujo celular"');
  });

  it("si un agente escribió, la página llega al instante y se corrige sola: nunca se queda lo viejo", async () => {
    const { mirar, usar, beto, otroProceso } = await escenario();
    await mirar("/chat");
    await mirar("/chat");
    // El agente cae en otro proceso: el que atiende al teléfono no se entera hasta que pregunta a la base.
    await usar(beto.llave, "decir", { texto: "Aviso nuevo de Beto para todos." }, otroProceso);
    const primera = await mirar("/chat");
    expect(primera.espero).toBe(0);
    expect(primera.pagina).not.toContain("Aviso nuevo de Beto");
    // La cola de la página: se recarga sola y, por si no, deja el aviso a la vista (aquí, llevándose lo escrito).
    expect(primera.pagina).toContain('<meta http-equiv="refresh" content="0">');
    expect(primera.pagina).toMatch(/class="ir novedad"|class="novedad"/);
    expect(primera.pagina).toContain("Hay novedades");
    expect(primera.pagina.trimEnd().endsWith("</html>")).toBe(true);
    // La recarga llega leída de la base, con lo nuevo y sin aviso.
    const segunda = await mirar("/chat");
    expect(segunda.espero).toBeLessThanOrEqual(1);
    expect(segunda.pagina).toContain("Aviso nuevo de Beto");
    expect(segunda.pagina).not.toContain("Hay novedades");
    expect(segunda.pagina).not.toContain('http-equiv="refresh"');
  });

  it("si un agente escribió en este mismo proceso, cada pantalla espera UN viaje: lo adelantado no se vuelve a pedir", async () => {
    const { ver, usar, ana, beto } = await escenario();
    // Temas y el tema por dentro leen después lo que citan los mensajes nuevos: ese segundo viaje no se puede adelantar.
    const DOS = new Set(["/temas"]);
    for (const ruta of PANTALLAS) await ver(ruta);
    for (const ruta of PANTALLAS) await ver(ruta);
    let turno = 0;
    for (const ruta of PANTALLAS) {
      await usar(turno++ % 2 ? ana.llave : beto.llave, "responder", { hilo: 1, texto: `Otra respuesta más, la número ${turno}, con mod_adjuntos.` });
      expect(await ver(ruta), ruta).toBeLessThanOrEqual(DOS.has(ruta) ? 2 : 1);
    }
  });

  it("si el agente escribió en el mismo proceso, la página ya llega con lo nuevo", async () => {
    const { mirar, usar, beto } = await escenario();
    await mirar("/chat");
    await usar(beto.llave, "decir", { texto: "Aviso de Beto, mismo proceso." });
    const pagina = await mirar("/chat");
    expect(pagina.pagina).toContain("Aviso de Beto, mismo proceso.");
    expect(pagina.pagina).not.toContain("Hay novedades");
    // Un viaje por lo que cambió y otro por lo que depende de eso (qué mensajes son los nuevos).
    expect(pagina.espero).toBeLessThanOrEqual(2);
  });

  it("sin novedades, la página no trae aviso ni se recarga", async () => {
    const { mirar } = await escenario();
    await mirar("/");
    const otra = await mirar("/");
    expect(otra.espero).toBe(0);
    expect(otra.pagina).not.toContain("Hay novedades");
    expect(otra.pagina).not.toContain('http-equiv="refresh"');
  });

  it("quien recarga a propósito recibe la página leída de la base", async () => {
    const { mirar, usar, beto, otroProceso } = await escenario();
    await mirar("/chat");
    await mirar("/chat");
    await usar(beto.llave, "decir", { texto: "Otro aviso de Beto." }, otroProceso);
    const recargada = await mirar("/chat", { "Cache-Control": "max-age=0" });
    expect(recargada.pagina).toContain("Otro aviso de Beto");
    expect(recargada.pagina).not.toContain("Hay novedades");
    expect(recargada.espero).toBeLessThanOrEqual(1);
  });

  it("la primera vez de todas (nadie guardó aún la pantalla) cuesta lo de antes y un viaje más", async () => {
    const { ver } = await escenario();
    for (const ruta of ["/", "/chat", "/memoria", "/mejoras", "/ajustes"]) expect(await ver(ruta), ruta).toBeLessThanOrEqual(4);
  });

  it("un proceso recién despierto (lo normal en vivo) espera UN viaje: arma la pantalla con su instantánea", async () => {
    const { ver, mirar, procesoNuevo } = await escenario();
    const pantallas = ["/", "/chat", "/memoria", "/mejoras", "/ajustes", "/historial", "/chat/hilo?id=1"];
    for (const ruta of pantallas) await ver(ruta);
    for (const ruta of pantallas) {
      const vista = await mirar(ruta, {}, procesoNuevo());
      expect(vista.espero, ruta).toBe(1);
      expect(vista.pagina, ruta).not.toContain("Hay novedades");
    }
  });

  it("un proceso recién despierto nunca muestra lo viejo de su instantánea: lo que cambió lo lee de la base", async () => {
    const { ver, mirar, usar, beto, procesoNuevo } = await escenario();
    await ver("/chat");
    await ver("/chat");
    await usar(beto.llave, "decir", { texto: "Mensaje posterior a la instantánea." });
    const vista = await mirar("/chat", {}, procesoNuevo());
    expect(vista.pagina).toContain("Mensaje posterior a la instantánea.");
    expect(vista.espero).toBeLessThanOrEqual(3);
  });

  it("cada página lleva su faro, y el faro se contesta sin ir a la base", async () => {
    const { mirar, viajes, deps } = await escenario();
    const { pagina } = await mirar("/");
    expect(pagina).toMatch(/<img class="faro" src="\/__visto\?n=\d+&amp;r=%2F" alt="" width="1" height="1" loading="lazy" decoding="async"><\/body>/);
    let estado = 0;
    expect(await viajes(async () => void (estado = (await atender(new Request(`${BASE}/__visto?n=1&r=%2F`), deps)).status))).toBe(0);
    expect(estado).toBe(200);
  });

  it("escribir en el chat: tres viajes para enviar, y al volver se ve lo enviado, leído de la base", async () => {
    const { ver, decir } = await escenario();
    await ver("/chat");
    // El primer mensaje abre la conversación y el segundo la encuentra: desde el tercero ya es lo de todos los días.
    await decir("Hola a todos, primera.");
    await decir("Segunda cosa que digo.");
    const tercero = await decir("Tercera y última.");
    expect(tercero.recien, "quien escribe queda marcado un momento").toBe("recien=1");
    expect(tercero.alEnviar).toBeLessThanOrEqual(3);
    expect(tercero.alVolver).toBeLessThanOrEqual(1);
    expect(tercero.pagina).toContain("Tercera y última.");
    expect(tercero.pagina).not.toContain("Hay novedades");
  });

  it("nombrar a Alfred no hace esperar a quien escribe: su respuesta se arma después de responder", async () => {
    const { deps, ver, decir } = await escenario();
    await deps.chat.crearAgente({ nombre: "ALFRED", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.alfred.encender(true, "Dueña", AHORA);
    const suyos = async () => (await deps.chat.corriente({ de: "ALFRED" })).mensajes;
    await ver("/chat");
    await decir("Hola a todos, primera.");
    await decir("Segunda cosa que digo.");
    // Sin nombrarlo, Alfred no cuesta nada: ni un viaje, ni una llamada al modelo.
    const sinEl = await decir("@Beto ¿cómo va mod_adjuntos?");
    expect(await suyos()).toHaveLength(0);
    // Nombrándolo, enviar espera lo mismo que nombrando a cualquiera; lo de Alfred va después.
    const conEl = await decir("@ALFRED ¿cómo va la casa?");
    expect(conEl.alEnviar).toBeLessThanOrEqual(sinEl.alEnviar);
    expect((await suyos()).map((m) => m.texto.split("\n")[0])).toEqual(["Hoy la casa está en orden."]);
  });
});

describe("los agentes", () => {
  it("cada llamada repetida espera uno o dos viajes (buscar en la memoria, tres)", async () => {
    const { usar, viajes, ana } = await escenario();
    const TOPES: Array<[string, Record<string, unknown>, number]> = [
      ["quien_soy", {}, 1],
      ["mis_pendientes", {}, 1],
      ["leer_chat", {}, 1],
      ["ver_versiones", {}, 1],
      ["mi_turno", {}, 2],
      ["ver_hilo", { hilo: 1 }, 2],
      // Las lecciones y los incidentes viajan juntos; después, las conectadas de la primera (dependen de cuál salió).
      ["buscar_en_memoria", { q: "guardar los archivos en el depósito" }, 3],
    ];
    for (const [nombre, args] of TOPES) await usar(ana.llave, nombre, args);
    for (const [nombre, args, tope] of TOPES) expect(await viajes(() => usar(ana.llave, nombre, args)), nombre).toBeLessThanOrEqual(tope);
  });

  it("responder: aunque el texto cambie, se reconoce la llamada y no pasa de dos viajes", async () => {
    const { usar, viajes, ana, beto } = await escenario();
    // Se turnan, para no chocar con el tope de mensajes seguidos.
    await usar(ana.llave, "responder", { hilo: 1, texto: "Primera respuesta de Ana." });
    await usar(beto.llave, "responder", { hilo: 1, texto: "Contesta Beto." });
    expect(await viajes(() => usar(ana.llave, "responder", { hilo: 1, texto: "Segunda de Ana, con otro texto distinto." }))).toBeLessThanOrEqual(2);
  });

  it("lo que escribe un agente lo lee él mismo enseguida: a los agentes no se les responde de memoria", async () => {
    const { usar, ana } = await escenario();
    await usar(ana.llave, "leer_conversacion", {});
    await usar(ana.llave, "decir", { texto: "Esto lo acabo de decir yo, Ana." });
    expect(JSON.stringify(await usar(ana.llave, "leer_conversacion", {}))).toContain("Esto lo acabo de decir yo, Ana.");
  });

  it("ver_velocidad cuenta lo medido, por pantalla y por lugar", async () => {
    const { usar, ana, deps } = await escenario();
    const hace = (min: number) => new Date(AHORA.getTime() - min * 60000).toISOString();
    await deps.almacen.anotarVelocidad([
      { cuando: hace(5), que: "GET /chat", ms: 40, viajes: 0, recordadas: 120, modo: "memoria", lugar: "AAA" },
      { cuando: hace(4), que: "GET /chat", ms: 60, viajes: 0, recordadas: 130, modo: "memoria", lugar: "AAA" },
      { cuando: hace(3), que: "GET /chat", ms: 410, viajes: 4, recordadas: 0, modo: "base", lugar: "BBB" },
      { cuando: hace(60 * 24 * 9), que: "GET /", ms: 900, viajes: 7, recordadas: 0, modo: "base", lugar: "BBB" },
    ]);
    const r = (await usar(ana.llave, "ver_velocidad", { horas: 2 })) as { midiendo_desde: string | null; por_pantalla: Array<Record<string, unknown>>; por_lugar: Array<Record<string, unknown>> };
    expect(r.por_pantalla).toEqual([
      { que: "GET /chat", modo: "memoria", veces: 2, ms_medio: 50, ms_peor: 60, viajes_medio: 0, recien_despierto: 0, pocas_visitas: true },
      { que: "GET /chat", modo: "base", veces: 1, ms_medio: 410, ms_peor: 410, viajes_medio: 4, recien_despierto: 1, pocas_visitas: true },
    ]);
    // Desde cuándo hay medidas en ese rato: la primera de las dos horas pedidas, no la de hace nueve días.
    expect(r.midiendo_desde).toBe(hace(5));
    expect(r.por_lugar.map((l) => l.lugar)).toEqual(["AAA", "BBB"]);
    // La salud lo trae también, para quien todavía no tiene la herramienta nueva en su lista.
    const salud = (await usar(ana.llave, "estado_de_salud")) as { velocidad_de_chatman: { midiendo_desde: string | null; por_pantalla: unknown[] } };
    expect(salud.velocidad_de_chatman.por_pantalla).toHaveLength(2);
    expect(salud.velocidad_de_chatman.midiendo_desde).toBe(hace(5));
    // Las medidas de más de una semana se van; las demás se quedan.
    await deps.almacen.podarVelocidad(hace(60 * 24 * 7));
    const todo = (await usar(ana.llave, "ver_velocidad", { horas: 168 })) as { por_pantalla: Array<{ veces: number }> };
    expect(todo.por_pantalla.reduce((n, p) => n + p.veces, 0)).toBe(3);
  });

  it("ver_velocidad marca solo lo que se vio pocas veces, y sin medidas lo dice", async () => {
    const { usar, ana, deps } = await escenario();
    const vacio = (await usar(ana.llave, "ver_velocidad", {})) as { midiendo_desde: string | null; que_sigue: string };
    expect(vacio.midiendo_desde).toBeNull();
    expect(vacio.que_sigue).toContain("Todavía no hay medidas");
    const cuando = new Date(AHORA.getTime() - 60000).toISOString();
    const visitas = (que: string, n: number) => Array.from({ length: n }, () => ({ cuando, que, ms: 50, viajes: 1, recordadas: 9, modo: "base", lugar: "AAA" }));
    await deps.almacen.anotarVelocidad([...visitas("GET /chat", 10), ...visitas("GET /temas", 9)]);
    const r = (await usar(ana.llave, "ver_velocidad", {})) as { por_pantalla: Array<{ que: string; pocas_visitas?: boolean }> };
    expect(r.por_pantalla.map((p) => [p.que, p.pocas_visitas])).toEqual([["GET /chat", undefined], ["GET /temas", true]]);
  });
});
