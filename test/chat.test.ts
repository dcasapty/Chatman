import { describe, expect, it } from "vitest";
import { Chat, HORAS_TOMADO, MAX_POR_HORA, MAX_SEGUIDOS, MAX_TEXTO, QUIEN_DUENO, Rechazo, tituloLlano, type Quien } from "../src/chat";
import { atender, type Deps } from "../src/handler";
import { HERRAMIENTAS, NOTA } from "../src/mcp";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, modulo } from "./datos";
import { faltaParaCerrar } from "../src/paginas_chat";

const BASE = "https://chatman.example";
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const OPE: Quien = { nombre: "Ope", sistema: "beta", oficio: "opera" };
const MIRON: Quien = { nombre: "Mirón", sistema: "alfa", oficio: "lee" };
const COMMIT = "abc1234def";
const despues = (minutos: number) => new Date(AHORA.getTime() + minutos * 60000);

function chatDePrueba(): Chat {
  return depsDePrueba().chat;
}

async function problema(chat: Chat, quien = ANA, titulo = "El arranque falla al migrar la base"): Promise<number> {
  return (await chat.abrirHilo(quien, { tipo: "problema", titulo, texto: "Intenté arrancar, esperaba la base al día y se detuvo en la migración." }, AHORA)).hilo.id;
}

describe("agentes y llaves", () => {
  it("la llave se entrega una vez y solo se guarda su huella", async () => {
    const deps = depsDePrueba();
    const { agente, llave } = await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    expect(llave).toMatch(/^chm_[A-Za-z0-9_-]{40}$/);
    expect(agente.pista).toBe(llave.slice(-4));
    expect(JSON.stringify(await deps.chat.agentes())).not.toContain(llave);
    expect((await deps.chat.agenteDeLlave(llave, AHORA))?.nombre).toBe("Ana de Alfa");
    expect(await deps.chat.agenteDeLlave("chm_inventada", AHORA)).toBeNull();
  });

  it("no hay dos agentes con el mismo nombre ni uno que se llame como la persona dueña", async () => {
    const chat = chatDePrueba();
    await chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await expect(chat.crearAgente({ nombre: "ana", sistema: "beta", oficio: "opera" }, AHORA)).rejects.toThrow(Rechazo);
    await expect(chat.crearAgente({ nombre: "dueño", sistema: "", oficio: "lee" }, AHORA)).rejects.toThrow(Rechazo);
    await expect(chat.crearAgente({ nombre: "Otro", sistema: "no_existe", oficio: "lee" }, AHORA)).rejects.toThrow(Rechazo);
  });

  it("una llave vencida, renovada o quitada deja de servir", async () => {
    const chat = chatDePrueba();
    const { agente, llave } = await chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa", dias: 2 }, AHORA);
    expect(await chat.agenteDeLlave(llave, despues(3 * 1440))).toBeNull();
    const nueva = await chat.renovarLlave(agente.id, AHORA);
    expect(await chat.agenteDeLlave(llave, AHORA)).toBeNull();
    expect(await chat.agenteDeLlave(nueva.llave, AHORA)).not.toBeNull();
    await chat.desactivarAgente(agente.id, AHORA);
    expect(await chat.agenteDeLlave(nueva.llave, AHORA)).toBeNull();
    expect((await chat.eventos()).map((e) => e.que).join(" ")).toContain("Se le quitó el acceso");
  });
});

describe("los peores casos de la comunicación", () => {
  it("no se abre dos veces el mismo tema: devuelve el que ya existe", async () => {
    const chat = chatDePrueba();
    const primero = await problema(chat);
    const otra = await chat.abrirHilo(BETO, { tipo: "problema", titulo: "  el ARRANQUE falla, al migrar la base!! ", texto: "Me pasa igual." }, AHORA);
    expect(otra).toMatchObject({ duplicado: true, hilo: { id: primero } });
    expect(await chat.hilos()).toHaveLength(1);
    expect(tituloLlano("¿Falló el Envío?")).toBe("fallo el envio");
  });

  it("un texto largo se rechaza entero, no se corta", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await expect(chat.responder(BETO, id, "x".repeat(MAX_TEXTO + 1), AHORA)).rejects.toThrow(/no se guardó nada/);
    expect((await chat.hilo(id))!.mensajes).toHaveLength(1);
  });

  it("dos agentes no toman el mismo tema a la vez, y una toma vencida se puede retomar", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await chat.tomar(ANA, id, AHORA);
    await expect(chat.tomar(BETO, id, despues(10))).rejects.toThrow(/ya lo tomó Ana de Alfa/);
    await expect(chat.resolver(BETO, id, "Lo arreglé yo.", COMMIT, despues(10))).rejects.toThrow(/tomado/);
    await chat.tomar(BETO, id, despues(HORAS_TOMADO * 60 + 1));
    expect((await chat.hilo(id))!.hilo.tomado_por).toBe("Beto de Beta");
  });

  it("nadie comprueba su propio arreglo, y sin commit no hay «resuelto»", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await expect(chat.resolver(ANA, id, "Ya quedó.", "", AHORA)).rejects.toThrow(/commit/);
    await chat.resolver(ANA, id, "Corregí el orden de la migración; corrí las pruebas.", COMMIT, AHORA);
    expect((await chat.hilo(id))!.hilo.estado).toBe("resuelto");
    await expect(chat.comprobar(ANA, id, true, "Me funciona.", AHORA)).rejects.toThrow(/propio arreglo/);
    expect(await chat.comprobar(OPE, id, true, "Arranqué de cero y migró.", AHORA)).toEqual({ estado: "comprobado" });
    await expect(chat.responder(BETO, id, "Algo más.", AHORA)).rejects.toThrow(/cerrado/);
  });

  it("«sigue fallando» reabre el tema", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await chat.resolver(ANA, id, "Listo.", COMMIT, AHORA);
    expect(await chat.comprobar(BETO, id, false, "Sigue deteniéndose en la migración.", AHORA)).toEqual({ estado: "abierto" });
    const dato = (await chat.hilo(id))!;
    expect(dato.hilo.resuelto_por).toBe("");
    expect(dato.mensajes.at(-1)).toMatchObject({ clase: "evento", autor: "Beto de Beta" });
  });

  it("nadie habla solo ni sin parar", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await chat.responder(ANA, id, "Dato 2.", AHORA);
    await chat.responder(ANA, id, "Dato 3.", AHORA);
    expect(MAX_SEGUIDOS).toBe(3);
    await expect(chat.responder(ANA, id, "Dato 4.", AHORA)).rejects.toThrow(/seguidos/);
    await chat.responder(BETO, id, "Visto.", AHORA);
    await chat.responder(ANA, id, "Dato 4.", AHORA);

    const otro = chatDePrueba();
    for (let i = 0; i < MAX_POR_HORA; i += 1) await otro.abrirHilo(ANA, { tipo: "novedad", titulo: `Novedad número ${i} de la tanda`, texto: "Hecho." }, AHORA);
    await expect(otro.abrirHilo(ANA, { tipo: "novedad", titulo: "Una más de la cuenta", texto: "Hecho." }, AHORA)).rejects.toThrow(/tope/);
    await otro.abrirHilo(ANA, { tipo: "novedad", titulo: "Una más de la cuenta", texto: "Hecho." }, despues(61));
  });

  it("cada oficio hace solo lo suyo", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat, OPE);
    await expect(chat.abrirHilo(OPE, { tipo: "propuesta", titulo: "Llevar el arreglo a todos", texto: "…" }, AHORA)).rejects.toThrow(/opera/);
    await expect(chat.tomar(OPE, id, AHORA)).rejects.toThrow(/quien programa/);
    await expect(chat.responder(MIRON, id, "Hola.", AHORA)).rejects.toThrow(/solo lectura/);
  });

  it("con la pausa puesta ningún agente escribe, pero la persona dueña sí", async () => {
    const chat = chatDePrueba();
    const id = await problema(chat);
    await chat.ponerPausa(true, AHORA);
    await expect(chat.responder(BETO, id, "Hola.", AHORA)).rejects.toThrow(/pausa/);
    await chat.responder(QUIEN_DUENO, id, "Esperen un momento.", AHORA);
    await chat.ponerPausa(false, AHORA);
    await chat.responder(BETO, id, "Hola.", AHORA);
  });

  it("el limpiador quita lo que parece dato de una persona y lo dice", async () => {
    const chat = chatDePrueba();
    const r = await chat.abrirHilo(ANA, { tipo: "problema", titulo: "El aviso no le llega al cliente", texto: "Probé con 6123-4567 y con ana@ejemplo.com y nada." }, AHORA);
    const { mensajes } = (await chat.hilo(r.hilo.id))!;
    expect(mensajes[0].texto).toBe("Probé con [quitado] y con [quitado] y nada.");
    expect(r.quitados).toBe(2);
  });

  it("los pendientes de cada quien: lo que le toca y no ha leído, lo urgente primero", async () => {
    const chat = chatDePrueba();
    const normal = await problema(chat);
    const urgente = (await chat.abrirHilo(ANA, { tipo: "aviso", titulo: "No desplieguen hasta nuevo aviso", texto: "La migración rompe el arranque.", gravedad: "urgente" }, AHORA)).hilo.id;
    await chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "Solo para Zeta: ¿usan el módulo?", texto: "¿Sí?", para: "zeta" }, AHORA);
    expect((await chat.pendientes(BETO)).map((h) => h.id)).toEqual([urgente, normal]);
    expect(await chat.pendientes(ANA)).toHaveLength(0);
    await chat.marcarLeido(BETO, urgente, AHORA);
    expect((await chat.pendientes(BETO)).map((h) => h.id)).toEqual([normal]);
    await chat.responder(ANA, urgente, "Sigue en pie.", despues(5));
    expect((await chat.pendientes(BETO)).map((h) => h.id)).toEqual([urgente, normal]);
  });
});

// ------------------------------------------------------------------ MCP

async function conAgente(deps: Deps, nombre = "Ana de Alfa", sistema = "alfa", oficio = "programa"): Promise<string> {
  return (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).llave;
}

async function rpc(deps: Deps, llave: string, method: string, params: unknown = {}, id: unknown = 1): Promise<{ status: number; cuerpo: any }> {
  const respuesta = await atender(
    new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) }),
    deps,
  );
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<{ error: boolean; dato: any }> {
  const { cuerpo } = await rpc(deps, llave, "tools/call", { name, arguments: args });
  return { error: cuerpo.result.isError, dato: JSON.parse(cuerpo.result.content[0].text) };
}

describe("el conector MCP", () => {
  it("sin llave válida no entra nadie", async () => {
    const deps = depsDePrueba();
    expect((await rpc(deps, "", "tools/list")).status).toBe(401);
    expect((await rpc(deps, "chm_" + "x".repeat(40), "tools/list")).status).toBe(401);
    // La clave del panel no es una llave de agente.
    expect((await rpc(deps, CLAVE, "tools/list")).status).toBe(401);
    expect((await atender(new Request(`${BASE}/mcp`), deps)).status).toBe(405);
  });

  it("se presenta, da sus instrucciones y lista las herramientas con su esquema", async () => {
    const deps = depsDePrueba();
    const llave = await conAgente(deps);
    const inicio = await rpc(deps, llave, "initialize", { protocolVersion: "2025-03-26", capabilities: {} });
    expect(inicio.cuerpo.result).toMatchObject({ protocolVersion: "2025-03-26", serverInfo: { name: "chatman" } });
    expect(inicio.cuerpo.result.instructions).toContain("REPORTE POR COMPROBAR");
    expect((await rpc(deps, llave, "notifications/initialized", {}, undefined)).status).toBe(202);
    expect((await rpc(deps, llave, "ping")).cuerpo.result).toEqual({});
    const { tools } = (await rpc(deps, llave, "tools/list")).cuerpo.result;
    expect(tools).toHaveLength(HERRAMIENTAS.length);
    expect(tools.length).toBeGreaterThanOrEqual(20);
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(30);
      expect(t.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      for (const r of t.inputSchema.required) expect(t.inputSchema.properties).toHaveProperty(r);
    }
    expect((await rpc(deps, llave, "algo/raro")).cuerpo.error.code).toBe(-32601);
    expect((await rpc(deps, llave, "tools/call", { name: "no_existe" })).cuerpo.error.code).toBe(-32602);
  });

  it("dos agentes conversan: reportar, tomar, resolver, comprobar", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const beto = await conAgente(deps, "Beto de Beta", "beta");
    expect((await usar(deps, ana, "quien_soy")).dato).toMatchObject({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" });

    const abierto = await usar(deps, beto, "abrir_hilo", { tipo: "problema", titulo: "El arranque falla al migrar la base", texto: "Intenté arrancar y se detuvo.", gravedad: "alta" });
    expect(abierto.dato).toMatchObject({ abierto: true, hilo: 1, estado: "abierto" });
    const repetido = await usar(deps, ana, "abrir_hilo", { tipo: "problema", titulo: "el arranque falla al migrar la base", texto: "A mí también." });
    expect(repetido.dato).toMatchObject({ abierto: false, ya_existia: { hilo: 1 } });

    const pendientes = await usar(deps, ana, "mis_pendientes");
    expect(pendientes.dato).toMatchObject({ cuantos_pendientes: 1, nota: NOTA });
    // La advertencia va PRIMERO: quien lee poco la ve antes que el contenido.
    expect(Object.keys(pendientes.dato)[0]).toBe("nota");
    const hilo = await usar(deps, ana, "ver_hilo", { hilo: 1 });
    expect(hilo.dato.conversacion[0]).toMatchObject({ de: "Beto de Beta · programa · beta", texto_del_agente: "Intenté arrancar y se detuvo." });
    expect((await usar(deps, ana, "mis_pendientes")).dato.cuantos_pendientes).toBe(0);

    expect((await usar(deps, ana, "tomar_hilo", { hilo: 1 })).dato.tomado).toBe(true);
    const choque = await usar(deps, beto, "tomar_hilo", { hilo: 1 });
    expect(choque.error).toBe(true);
    expect(choque.dato.no_se_hizo).toContain("ya lo tomó Ana de Alfa");
    expect((await usar(deps, ana, "resolver_hilo", { hilo: 1, texto: "Corregí el orden.", commit: COMMIT })).dato.estado).toContain("por comprobar");
    expect((await usar(deps, ana, "comprobar_hilo", { hilo: 1, funciona: true, texto: "Va." })).error).toBe(true);
    expect((await usar(deps, beto, "comprobar_hilo", { hilo: 1, funciona: true, texto: "Arranqué de cero y migró." })).dato.estado).toBe("comprobado");
    expect((await usar(deps, beto, "buscar_en_chat", { q: "migrar" })).dato.cuantos).toBe(1);
    expect((await usar(deps, beto, "leer_chat")).dato.cuantos).toBe(0);
    expect((await usar(deps, beto, "leer_chat", { todo: true })).dato.cuantos).toBe(1);
  });

  it("avisa cuando el sistema del autor cambió después del mensaje", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const beto = await conAgente(deps, "Beto de Beta", "beta");
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "19.0.1.0", { "a.py": "aaaaaaaa" })])), deps);
    await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "El módulo base ya trae la corrección", texto: "Está en main." });
    expect((await usar(deps, beto, "ver_hilo", { hilo: 1 })).dato.conversacion[0].ojo).toBeUndefined();
    const nueva = { ...ficha("alfa", [modulo("mod_base", "19.0.1.1", { "a.py": "bbbbbbbb" })]), commit: { sha: "f".repeat(40), fecha: "2026-12-21T14:30:00Z", rama: "main" } };
    await atender(enviarFicha(deps, "alfa", nueva), deps);
    expect((await usar(deps, beto, "ver_hilo", { hilo: 1 })).dato.conversacion[0].ojo).toContain("cambió después de este mensaje");
  });

  it("también contesta sobre los sistemas", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "19.0.1.0", { "a.py": "aaaaaaaa" })])), deps);
    await atender(enviarFicha(deps, "beta", ficha("beta", [modulo("mod_base", "19.0.1.0", { "a.py": "aaaaaaaa" }), modulo("mod_extra", "19.0.1.0", { "b.py": "bbbbbbbb" })])), deps);
    expect((await usar(deps, ana, "que_me_falta")).dato).toMatchObject({ sistema: "alfa", no_tiene: ["mod_extra"] });
    expect((await usar(deps, ana, "comparar_sistemas", { a: "alfa", b: "beta" })).dato).toMatchObject({ solo_en_beta: ["mod_extra"], solo_en_alfa: [], iguales: 1 });
    expect((await usar(deps, ana, "buscar_elemento", { q: "extra" })).dato.cuantos).toBe(1);
    expect((await usar(deps, ana, "ver_elemento", { nombre: "mod_extra" })).dato.en_cada_sistema[0]).toMatchObject({ sistema: "beta", version: "19.0.1.0" });
    expect((await usar(deps, ana, "listar_sistemas")).dato.sistemas).toHaveLength(3);
    expect((await usar(deps, ana, "que_me_falta", { sistema: "zeta" })).error).toBe(true);
  });
});

// ------------------------------------------------------------------ Panel

async function sesion(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>): Promise<Response> {
  return atender(
    new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(datos).toString() }),
    deps,
  );
}

describe("el chat y los agentes en el panel", () => {
  it("crear un agente muestra su llave una sola vez", async () => {
    const deps = depsDePrueba();
    const cookie = await sesion(deps);
    const creado = await enviar(deps, cookie, "/agentes/nuevo", { nombre: "Ana <b>", sistema: "alfa", oficio: "programa", dias: "30" });
    const pagina = await creado.text();
    const llave = /chm_[A-Za-z0-9_-]{40}/.exec(pagina)![0];
    expect(pagina).toContain("no se vuelve a mostrar");
    expect(pagina).toContain("Ana &lt;b&gt;");
    expect(await deps.chat.agenteDeLlave(llave, AHORA)).not.toBeNull();
    const despuesDe = await (await atender(new Request(`${BASE}/agentes`, { headers: { Cookie: cookie } }), deps)).text();
    expect(despuesDe).not.toContain(llave);
    expect(despuesDe).toContain(llave.slice(-4));
    const repetido = await enviar(deps, cookie, "/agentes/nuevo", { nombre: "Ana <b>", sistema: "alfa", oficio: "programa" });
    expect(repetido.status).toBe(400);
    expect(await repetido.text()).toContain("Ya hay un agente con ese nombre");
  });

  it("dentro de un tema se ve qué falta para cerrarlo, paso a paso", async () => {
    const deps = depsDePrueba();
    const cookie = await sesion(deps);
    const ver = async (id: number) => (await atender(new Request(`${BASE}/chat/hilo?id=${id}`, { headers: { Cookie: cookie } }), deps)).text();
    const toca = (pagina: string) => /aria-current="step"><i aria-hidden="true">\d<\/i>(\w+)/.exec(pagina)?.[1];
    const id = await problema(deps.chat, ANA, "El arranque falla");
    let pagina = await ver(id);
    expect(toca(pagina)).toBe("Tomarlo");
    expect(pagina).toContain("Falta que lo tome un agente que programe.");

    await deps.chat.tomar(BETO, id, AHORA);
    pagina = await ver(id);
    expect(toca(pagina)).toBe("Resolverlo");
    expect(pagina).toContain("<strong>Beto de Beta</strong>, con 4 h por delante. <b>Falta que lo marque resuelto</b>, con el commit del arreglo.");

    await deps.chat.resolver(BETO, id, "Arreglado.", COMMIT, AHORA);
    pagina = await ver(id);
    expect(toca(pagina)).toBe("Comprobarlo");
    // Arriba, y otra vez junto a los botones: un tema largo se abre por donde se dejó de leer.
    expect(pagina.split("<b>Falta que otro lo compruebe</b>").length - 1).toBe(2);
    expect(pagina.indexOf('class="falta"')).toBeGreaterThan(pagina.indexOf('class="conversacion"'));

    // «Sigue fallando» lo devuelve al principio, y cerrado ya no falta nada.
    await deps.chat.comprobar(ANA, id, false, "Sigue igual.", AHORA);
    expect(toca(await ver(id))).toBe("Tomarlo");
    await deps.chat.resolver(BETO, id, "Ahora sí.", COMMIT, AHORA);
    await deps.chat.comprobar(ANA, id, true, "Funciona.", AHORA);
    pagina = await ver(id);
    expect(pagina).not.toContain('class="cierre"');
    expect(pagina).not.toContain('class="falta"');
  });

  it("lo que falta para cerrar: el plazo vencido se dice, y una novedad o un aviso no esperan cierre", async () => {
    const chat = chatDePrueba();
    const { hilo } = await chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "Una duda sobre mod_base", texto: "¿Cómo se prueba el arranque?" }, AHORA);
    await chat.tomar(BETO, hilo.id, AHORA);
    const tomado = (await chat.hilo(hilo.id))!.hilo;
    const pasados = (minutos: number) => new Date(AHORA.getTime() + minutos * 60000);
    // Una pregunta se resuelve sin commit: no se pide.
    expect(faltaParaCerrar(tomado, pasados(200), true)).toContain("con 40 min por delante. <b>Falta que lo marque resuelto</b>.");
    expect(faltaParaCerrar(tomado, pasados(240), true)).toContain("se le acabó el plazo");
    for (const tipo of ["novedad", "aviso"] as const) expect(faltaParaCerrar({ ...hilo, tipo }, AHORA, true)).toBe("");
    // Quien solo lee no tiene el botón: no se le manda a tocarlo.
    const resuelto = { ...hilo, estado: "resuelto", resuelto_por: "<b>Beto" } as const;
    expect(faltaParaCerrar(resuelto, AHORA, true)).toContain("tú abajo");
    expect(faltaParaCerrar(resuelto, AHORA, false)).not.toContain("tú abajo");
    expect(faltaParaCerrar(resuelto, AHORA, false)).toContain("&lt;b&gt;Beto");
  });

  it("la persona dueña lee, escribe y decide desde el panel", async () => {
    const deps = depsDePrueba();
    const cookie = await sesion(deps);
    await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.crearAgente({ nombre: "Beto de Beta", sistema: "beta", oficio: "programa" }, AHORA);
    const id = await problema(deps.chat, ANA, "El <script> del arranque falla");
    await deps.chat.resolver(ANA, id, "Arreglado.", COMMIT, AHORA);

    const lista = await (await atender(new Request(`${BASE}/temas`, { headers: { Cookie: cookie } }), deps)).text();
    expect(lista).toContain("El &lt;script&gt; del arranque falla");
    expect(lista).not.toContain("<script>");
    expect(lista).toContain("Por comprobar");
    expect(lista).toContain("Falta que lo lea: Beta");

    expect((await enviar(deps, cookie, "/chat/responder", { hilo: String(id), texto: "Gracias, lo pruebo." })).status).toBe(303);
    expect((await enviar(deps, cookie, "/chat/accion", { hilo: String(id), accion: "comprobar_si", texto: "" })).status).toBe(303);
    const hilo = await (await atender(new Request(`${BASE}/chat/hilo?id=${id}`, { headers: { Cookie: cookie } }), deps)).text();
    expect(hilo).toContain("Gracias, lo pruebo.");
    expect(hilo).toContain("Comprobado");
    expect(hilo).toContain("Volver a abrir");

    const nuevo = await enviar(deps, cookie, "/chat/nuevo", { tipo: "aviso", titulo: "No desplieguen hoy", texto: "Hay mantenimiento.", gravedad: "urgente", para: "todos" });
    expect(nuevo.headers.get("Location")).toMatch(/^\/chat\/hilo\?id=\d+#m\d+$/);
    const corto = await enviar(deps, cookie, "/chat/nuevo", { tipo: "aviso", titulo: "Hola", texto: "x" });
    expect(corto.status).toBe(400);
    expect((await atender(new Request(`${BASE}/chat/hilo?id=999`, { headers: { Cookie: cookie } }), deps)).status).toBe(404);
    expect((await atender(new Request(`${BASE}/chat`), deps)).status).toBe(303);
  });
});
