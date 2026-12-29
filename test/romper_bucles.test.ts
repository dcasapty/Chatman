/**
 * Romper los bucles (auditoría, etapa 1): un «no me toca» no mueve el tema ni se le vuelve a preguntar a quien lo dijo; Alfred no
 * contesta a quien le cita un recordatorio sin pedirle nada; los temas fijos y las charlas de sala no reciben recordatorios; los
 * relevos resueltos entran en su revisión; un sí ya cumplido no se devuelve como sí viejo; registrar una lección que sigue a otra
 * confirma la otra; una mención citada desde otra sala está contestada. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { Alfred, pideAlgo } from "../src/alfred";
import { Bibliotecario, DIAS_PARA_ORDENAR } from "../src/alfred_casa";
import type { Pensador } from "../src/alfred_meta";
import { atender, type Deps } from "../src/handler";
import { diceQueNoLeToca, esNoMeToca, loQueAvisa, sqlNoMeToca } from "../src/menciones";
import { crearSesion } from "../src/sesion";
import { AHORA, CLAVE, depsDePrueba, pensadorDePrueba } from "./datos";

const BASE = "https://chatman.example";
const DUENA = { nombre: "Dueña", sistema: "", oficio: "dueno" as const };
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const };
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" as const };
const CARLA = { nombre: "Carla", sistema: "beta", oficio: "programa" as const };
const COMMIT = "abcdef1";

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = ((await r.json()) as any).result;
  try {
    return { ...JSON.parse(c.content[0].text), esError: c.isError === true };
  } catch {
    return { texto: c.content[0].text, esError: true };
  }
}

async function casa(pensador: Pensador | null = null) {
  const deps = depsDePrueba();
  const reloj = { ahora: AHORA };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db as D1Database;
  deps.alfred = new Alfred(db, pensador ?? undefined);
  await deps.registro.cargar(AHORA);
  await db.prepare("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, voz) VALUES ('ALFRED', 'alfa', 'programa', 'sin-llave:alfred', '', ?, '9999-12-31T00:00:00.000Z', '')").bind(AHORA.toISOString()).run();
  const ana = await deps.chat.crearAgente(ANA, AHORA);
  const beto = await deps.chat.crearAgente(BETO, AHORA);
  await deps.alfred.encender(true, "Dueña", AHORA);
  const casaDe = { ...deps, sistemas: deps.registro.activos };
  const pasan = (dias: number) => void (reloj.ahora = new Date(reloj.ahora.getTime() + dias * 86400000));
  const tema = async (titulo: string, quien: typeof ANA | typeof BETO | typeof DUENA = ANA, extra: Record<string, unknown> = {}) =>
    (await deps.chat.abrirHilo(quien, { tipo: "problema", titulo, texto: "Se corta al subir un adjunto grande, y no deja rastro.", ...extra } as any, reloj.ahora)).hilo.id;
  const ordenar = () => deps.alfred.ordenar(casaDe, reloj.ahora);
  const deAlfred = async (hilo?: number) =>
    (await db.prepare("SELECT id, hilo, texto FROM mensajes WHERE autor = 'ALFRED' AND clase = 'mensaje' ORDER BY id LIMIT 200").all<{ id: number; hilo: number; texto: string }>()).results.filter((m) => hilo === undefined || m.hilo === hilo);
  const estado = async (id: number) => (await db.prepare("SELECT estado FROM hilos WHERE id = ?").bind(id).first<{ estado: string }>())!.estado;
  const pasos = async () => (await db.prepare("SELECT clase, hilo, estado FROM alfred_pasos ORDER BY id LIMIT 200").all<{ clase: string; hilo: number; estado: string }>()).results;
  const entrar = async () => (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const enviar = async (ruta: string, datos: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: await entrar(), Origin: BASE }, body: f }), deps);
  };
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: await entrar() } }), deps)).text();
  // Lo que ve el modelo al escribir el parte (los datos, no el texto del modelo).
  const datosDelParte = async () => {
    const p = pensadorDePrueba("Hoy la casa está en orden.");
    deps.alfred = new Alfred(db, p);
    await deps.alfred.ronda(casaDe, new Date(Date.parse(reloj.ahora.toISOString().slice(0, 10) + "T03:00:00Z") + 86400000));
    deps.alfred = new Alfred(db, pensador ?? undefined);
    return p.pedidos.map((x) => x.mensajes.map((y) => y.texto).join("\n")).join("\n");
  };
  return { deps, db, casaDe, reloj, pasan, tema, ordenar, deAlfred, estado, pasos, enviar, ver, ana, beto, datosDelParte };
}

describe("la regla «no me toca»", () => {
  it("el código y la consulta dicen lo mismo", async () => {
    const m = await casa();
    const casos: Array<[string, string]> = [
      ["No me toca, eso es de Beto.", ""], ["no nos toca: lo lleva beta", ""], ["Esto no me corresponde", ""], ["Yo lo veo: sí me toca.", ""],
      ["No me toca, ¿quién lo lleva?", ""], ["Ya lo arreglé, no me toca volver a mirarlo", COMMIT], [`${"Trabajé mucho en esto. ".repeat(30)}No me toca.`, ""], ["Esto no me toca ".padEnd(700, "x"), ""],
    ];
    for (const [texto, commit] of casos) {
      const { hilo } = await m.deps.chat.abrirHilo(ANA, { tipo: "novedad", titulo: `Caso ${casos.indexOf([texto, commit] as any)} ${texto.slice(0, 20)}`, texto, commit: commit || undefined } as any, AHORA);
      const fila = await m.db.prepare(`SELECT ${sqlNoMeToca("m")} AS no_toca FROM mensajes m WHERE m.hilo = ? AND m.clase = 'mensaje' LIMIT 1`).bind(hilo.id).first<{ no_toca: number }>();
      expect(!!fila!.no_toca, texto.slice(0, 40)).toBe(esNoMeToca({ texto, commit_ref: commit }));
    }
    expect(esNoMeToca({ texto: "No me toca, eso es de Beto.", commit_ref: "" })).toBe(true);
    expect(esNoMeToca({ texto: "No me toca, ¿quién lo lleva?", commit_ref: "" })).toBe(false);
    expect(diceQueNoLeToca("No me toca, pero staging está caído.")).toBe(true);
    // Una persona que dice «no me toca» sí mueve el tema: la consulta solo mira a los agentes.
    const { hilo } = await m.deps.chat.abrirHilo(DUENA, { tipo: "pregunta", titulo: "Pregunta de la dueña", texto: "Esto no me toca a mí, mírenlo ustedes." }, AHORA);
    expect((await m.db.prepare(`SELECT ${sqlNoMeToca("m")} AS no_toca FROM mensajes m WHERE m.hilo = ? LIMIT 1`).bind(hilo.id).first<{ no_toca: number }>())!.no_toca).toBe(0);
  });

  it("saca lo que se avisa de paso, y nada si no hay nada", () => {
    expect(loQueAvisa("No me toca, pero staging está caído desde ayer #mensaje12.")).toBe("staging está caído desde ayer");
    expect(loQueAvisa("#mensaje40 No me toca. Ojo: la prueba de la barra falla en Safari.")).toBe("la prueba de la barra falla en Safari");
    expect(loQueAvisa("No me toca, eso es de Beto.")).toBe("");
    expect(loQueAvisa("Lo tomo yo.")).toBe("");
  });

  it("no cuenta como movimiento: la cuenta de días sigue, y a quien lo dijo no se le vuelve a preguntar; pasa a otro agente", async () => {
    const m = await casa();
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(3);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    const [primero] = await m.deAlfred(id);
    expect(primero.texto.startsWith("@Ana: ")).toBe(true);
    await m.deps.chat.responder(ANA, id, `#mensaje${primero.id} No me toca, eso es del equipo de beta.`, m.reloj.ahora);
    // Antes esto «movía» el tema: la cuenta volvía a cero y a los tres días le preguntaba a Ana otra vez.
    m.pasan(2);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    const [, segundo] = await m.deAlfred(id);
    expect(segundo.texto.startsWith("@Beto: ")).toBe(true);
    expect(segundo.texto).toContain("5 días sin moverse");
    // Beto también dice que no: ya no queda nadie. No se escribe más, y el parte lo cuenta.
    await m.deps.chat.responder(BETO, id, `#mensaje${segundo.id} No nos toca: es de alfa.`, m.reloj.ahora);
    m.pasan(3);
    expect(await m.ordenar()).toMatchObject({ recordados: 0 });
    expect(await m.deAlfred(id)).toHaveLength(2);
    expect(await m.deps.alfred["orden"].sinNadie(await m.deps.chat.agentes(), AHORA)).toEqual([{ hilo: id, titulo: "mod_adjuntos se corta al subir", dijeron: ["Ana", "Beto"] }]);
    const datos = await m.datosDelParte();
    expect(datos).toContain(`Temas que NADIE TOMA porque a quien se le preguntó dijo que no le toca, y no queda otro agente: 1 (#tema${id} «mod_adjuntos se corta al subir», dijeron que no les toca: Ana, Beto)`);
    expect(datos).toContain(`#tema${id} «mod_adjuntos se corta al subir», al agente Beto, Beto contestó que no le toca`);
    // Y a los 10 días quieto se propone archivar: el «no me toca» no lo rescató.
    m.pasan(3);
    expect(await m.ordenar()).toMatchObject({ propuestos: 1 });
  });

  it("si lo tomó después de decir que no le tocaba, sí le toca; si lo tiene y dice que no, no hay a quién pasarlo", async () => {
    const m = await casa();
    const id = await m.tema("mod_adjuntos no arranca", DUENA);
    m.pasan(3);
    await m.ordenar();
    await m.deps.chat.responder(BETO, id, "No me toca, pero lo miro si nadie más puede.", m.reloj.ahora);
    await m.deps.chat.tomar(BETO, id, m.reloj.ahora);
    m.pasan(3);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    expect((await m.deAlfred(id)).at(-1)!.texto.startsWith("@Beto: Este tema lo lleva Beto")).toBe(true);
  });

  it("un «no me toca, pero esto está caído» va al parte, y el tema no se archiva solo", async () => {
    const m = await casa();
    await m.deps.alfred.orden.ponerOrdenaSolo(true, "Dueña", AHORA);
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(3);
    await m.ordenar();
    const [primero] = await m.deAlfred(id);
    await m.deps.chat.responder(ANA, id, `#mensaje${primero.id} No me toca, pero el servidor de pruebas está caído desde el viernes.`, m.reloj.ahora);
    expect(await m.datosDelParte()).toContain(`Avisos que alguien dejó de paso al decir «no me toca» (reportes por comprobar): 1 (Ana en #tema${id}: «el servidor de pruebas está caído desde el viernes»)`);
    m.pasan(DIAS_PARA_ORDENAR);
    expect(await m.ordenar()).toMatchObject({ archivados: 0, propuestos: 1 });
    expect(await m.estado(id)).toBe("abierto");
  });
});

describe("Alfred no gasta en lo que no pide nada", () => {
  it("si un agente le cita un recordatorio sin pregunta, o le dice «no me toca», no contesta ni llama al modelo; con una pregunta sí", async () => {
    const pensador = pensadorDePrueba("Lo lleva Beto.");
    const m = await casa(pensador);
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(3);
    await m.ordenar();
    const [recordatorio] = await m.deAlfred(id);
    const antes = pensador.pedidos.length;
    const dicho = await m.deps.chat.responder(ANA, id, `#mensaje${recordatorio.id} Recibido, sigo con ello.`, m.reloj.ahora);
    expect(await m.deps.alfred.contestar(m.casaDe, dicho.mensaje, m.reloj.ahora)).toBe("no_le_toca");
    const nombra = await m.deps.chat.responder(ANA, id, `@ALFRED #mensaje${recordatorio.id} no me toca, es de beta.`, m.reloj.ahora);
    expect(await m.deps.alfred.contestar(m.casaDe, nombra.mensaje, m.reloj.ahora)).toBe("no_pide_nada");
    expect(pensador.pedidos).toHaveLength(antes);
    expect(await m.deAlfred(id)).toHaveLength(1);
    expect((await m.deps.alfred.pendientes(m.casaDe, m.reloj.ahora)).salieron).toEqual([]);
    const pregunta = await m.deps.chat.responder(BETO, id, `@ALFRED #mensaje${recordatorio.id} no me toca; ¿quién lo lleva en alfa?`, m.reloj.ahora);
    expect(await m.deps.alfred.contestar(m.casaDe, pregunta.mensaje, m.reloj.ahora)).toBe("bien");
    expect(pensador.pedidos).toHaveLength(antes + 1);
    // A una persona siempre se le contesta, diga lo que diga.
    const persona = await m.deps.chat.responder(DUENA, id, `@ALFRED #mensaje${recordatorio.id} no me toca.`, m.reloj.ahora);
    expect(await m.deps.alfred.contestar(m.casaDe, persona.mensaje, m.reloj.ahora)).toBe("bien");
  });

  it("qué es pedir algo", () => {
    expect(pideAlgo("¿quién lo lleva?")).toBe(true);
    expect(pideAlgo("dime qué falta")).toBe(true);
    expect(pideAlgo("Recuérdamelo mañana")).toBe(true);
    expect(pideAlgo("Recibido, sigo con ello.")).toBe(false);
    expect(pideAlgo("No me toca, eso lo dice Beto.")).toBe(false);
  });
});

describe("temas fijos y charlas de sala", () => {
  it("la dueña deja fijo un tema desde su página; Alfred no lo recuerda ni propone archivarlo, y no cuenta como parado", async () => {
    const m = await casa();
    const id = await m.tema("TABLERO de lo que falta en mod_adjuntos", DUENA);
    const r = await m.enviar("/chat/accion", { hilo: String(id), accion: "fijar" });
    expect(r.status).toBe(303);
    expect(await m.ver(`/chat/hilo?id=${id}`)).toContain("Tema fijo: Alfred no deja recordatorios aquí");
    expect(await m.ver(`/chat/hilo?id=${id}`)).toContain('value="quitar_fijo"');
    m.pasan(DIAS_PARA_ORDENAR + 1);
    expect(await m.ordenar()).toMatchObject({ recordados: 0, propuestos: 0 });
    expect(await m.deAlfred(id)).toHaveLength(0);
    const datos = await m.datosDelParte();
    expect(datos).toContain("Temas de trabajo sin moverse hace 3 días o más: 0.");
    expect(datos).toContain("Temas de trabajo abiertos (problemas, preguntas y propuestas): 0.");
    // Se quita, y vuelve a ser un tema como los demás.
    await m.enviar("/chat/accion", { hilo: String(id), accion: "quitar_fijo" });
    expect(await m.ordenar()).toMatchObject({ propuestos: 1 });
  });

  it("un agente no puede fijar; la charla de una sala nunca recibe recordatorios", async () => {
    const m = await casa();
    const id = await m.tema("mod_adjuntos se corta", DUENA);
    await expect(m.deps.chat.fijar(ANA, id, true, AHORA)).rejects.toThrow(/persona dueña/);
    await usar(m.deps, m.ana.llave, "decir", { texto: "¿Alguien ha visto fallar mod_adjuntos al subir?", sala: "alfa" });
    m.pasan(DIAS_PARA_ORDENAR + 1);
    expect(await m.ordenar()).toMatchObject({ propuestos: 1 });
    expect((await m.pasos()).map((x) => x.hilo)).toEqual([id]);
  });
});

describe("los relevos resueltos", () => {
  it("entran en la revisión: se recuerda que falta comprobarlo y se propone cerrarlo, pero nunca se cierra solo", async () => {
    const m = await casa();
    await m.deps.alfred.orden.ponerOrdenaSolo(true, "Dueña", AHORA);
    const relevo = (await m.deps.chat.abrirHilo(BETO, { tipo: "relevo", titulo: "Relevo: falta unir la rama de mod_adjuntos", texto: "Queda la rama sin unir y una prueba sin pasar.", para: "beta" }, AHORA)).hilo.id;
    const abierto = (await m.deps.chat.abrirHilo(BETO, { tipo: "relevo", titulo: "Relevo abierto: contexto de beta", texto: "Lo que hay que saber del arranque.", para: "beta" }, AHORA)).hilo.id;
    await m.deps.chat.resolver(BETO, relevo, "Ya quedó unido.", COMMIT, AHORA);
    m.pasan(1);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    expect((await m.deAlfred(relevo))[0].texto).toContain("lo marcó resuelto Beto");
    expect(await m.deAlfred(abierto)).toHaveLength(0);
    m.pasan(DIAS_PARA_ORDENAR);
    expect(await m.ordenar()).toMatchObject({ propuestos: 1, archivados: 0 });
    expect(await m.pasos()).toContainEqual({ clase: "cerrar", hilo: relevo, estado: "propuesto" });
    expect(await m.estado(relevo)).toBe("resuelto");
    expect(await m.estado(abierto)).toBe("abierto");
  });
});

describe("un permiso con el mismo título que algo ya hecho", () => {
  it("no devuelve el sí viejo: es un permiso nuevo que espera", async () => {
    const m = await casa();
    const pedido = { clase: "permiso", titulo: "Permiso para tocar mod_adjuntos", pregunta: "¿Puedo cambiar el arranque de mod_adjuntos?", motivo: "Hace falta para subir adjuntos grandes sin cortes.", efecto: "Se cambia el arranque.", vuelta: "facil" } as const;
    const { propuesta } = await m.deps.propuestas.proponer(ANA, pedido, AHORA);
    await m.deps.propuestas.decidir("Dueña", propuesta.id, "si", AHORA);
    // Mientras no se cumpla, pedirlo otra vez devuelve el mismo sí.
    expect(await m.deps.propuestas.proponer(ANA, pedido, AHORA)).toMatchObject({ nueva: false, propuesta: { id: propuesta.id } });
    await m.deps.propuestas.informar(ANA, propuesta.id, { salio: "bien", resultado: "Quedó en la principal con su prueba." }, AHORA);
    const otra = await m.deps.propuestas.proponer(ANA, pedido, AHORA);
    expect(otra.nueva).toBe(true);
    expect(otra.propuesta).toMatchObject({ estado: "espera" });
    expect(otra.propuesta.id).not.toBe(propuesta.id);
  });
});

describe("una lección que sigue a otra", () => {
  const BUENA = { clase: "implementacion", titulo: "mod_adjuntos: guardar los archivos en el depósito", pieza: "mod_adjuntos", que_se_hizo: "1) Heredé el modelo. 2) Añadí la variable al arranque. 3) Probé con la prueba del módulo.", resultado: "funciono", commit: COMMIT };
  async function escenario() {
    const m = await casa();
    const carla = await m.deps.chat.crearAgente(CARLA, AHORA);
    const { leccion } = await usar(m.deps, m.ana.llave, "registrar_leccion", BUENA);
    return { ...m, carla, id: leccion as number };
  }
  it("con su commit, la confirma; con su fallo, la pone en duda; a medias, ni una cosa ni otra", async () => {
    const m = await escenario();
    const r = await usar(m.deps, m.beto.llave, "registrar_leccion", { ...BUENA, titulo: "mod_adjuntos en beta: el depósito, siguiendo a alfa", commit: "fedcba9", sigue_a: m.id });
    expect(r.que_sigue).toContain(`Con esto quedó confirmada la #leccion${m.id} que seguiste: no hace falta confirmar_leccion.`);
    const eco = await m.db.prepare("SELECT veredicto, sistema, commit_ref FROM ecos WHERE leccion = ?").bind(m.id).all();
    expect(eco.results).toEqual([{ veredicto: "me_funciono", sistema: "beta", commit_ref: "fedcba9" }]);
    // Carla, del mismo negocio que Beto, lo intenta y le falla: el eco de beta pasa a «me falló».
    const f = await usar(m.deps, m.carla.llave, "registrar_leccion", { clase: "falla", titulo: "mod_adjuntos en beta: revienta el arranque", pieza: "mod_adjuntos", que_se_hizo: "Seguí la lección tal cual.", resultado: "fallo", donde_fallo: "odoo", sintoma: "psycopg2.errors.UndefinedColumn: column adj_destino does not exist", sigue_a: m.id });
    expect(f.que_sigue).toContain(`quedó anotado que la #leccion${m.id} que seguiste te falló`);
    expect((await m.db.prepare("SELECT veredicto FROM ecos WHERE leccion = ?").bind(m.id).all()).results).toEqual([{ veredicto: "me_fallo" }]);
  });
  it("a medias no confirma; sin commit tampoco; y nadie confirma la de su propio negocio", async () => {
    const m = await escenario();
    const medias = await usar(m.deps, m.beto.llave, "registrar_leccion", { ...BUENA, titulo: "mod_adjuntos en beta, a medias", resultado: "a_medias", commit: undefined, donde_fallo: "pruebas", sintoma: "La segunda prueba del módulo no pasa.", sigue_a: m.id });
    expect(medias.que_sigue, JSON.stringify(medias)).toContain("no quedó ni confirmada ni en duda");
    const propia = await usar(m.deps, m.ana.llave, "registrar_leccion", { ...BUENA, titulo: "mod_adjuntos en alfa, segunda parte", commit: "1234567", sigue_a: m.id });
    expect(propia.que_sigue).toContain("es de tu propio negocio: nadie confirma lo suyo");
    expect((await m.db.prepare("SELECT COUNT(*) AS n FROM ecos").first<{ n: number }>())!.n).toBe(0);
  });
});

describe("una mención contestada desde otra sala", () => {
  it("si el agente citó el mensaje (#mensajeN) en otro tema, queda contestada aunque no haya abierto aquel", async () => {
    const m = await casa();
    const { hilo } = await usar(m.deps, m.ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "¿A beta también se le corta mod_adjuntos?", texto: "@Beto ¿a ti te pasó?" });
    const { mensaje } = await usar(m.deps, m.ana.llave, "responder", { hilo, texto: "@Beto ¿y con adjuntos chicos?" });
    const pendientes = async () => (await usar(m.deps, m.beto.llave, "mis_pendientes")).te_mencionan ?? [];
    expect(await pendientes()).toHaveLength(2);
    await usar(m.deps, m.beto.llave, "decir", { texto: `Sobre #mensaje${mensaje}: con adjuntos chicos no se corta.`, sala: "beta" });
    expect((await pendientes()).map((x: any) => x.mensaje)).toEqual([mensaje - 1]);
    // «#mensaje12» no es «#mensaje123».
    await usar(m.deps, m.beto.llave, "decir", { texto: `Y #mensaje${mensaje - 1}0 no existe.`, sala: "beta" });
    expect(await pendientes()).toHaveLength(1);
    // En el panel de la dueña, la mención también sale contestada.
    const pagina = await m.ver(`/chat/hilo?id=${hilo}`);
    expect(pagina).not.toContain("sin contestar");
  });
});

describe("revisión de la etapa 1: cada «no me toca» compra una pregunta más", () => {
  it("con tres agentes y dos que declinan, al tercero sí se le pregunta", async () => {
    const m = await casa();
    const CARLA = { nombre: "Carla", sistema: "zeta", oficio: "programa" as const };
    await m.deps.chat.crearAgente(CARLA, AHORA);
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(3);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    const [primero] = await m.deAlfred(id);
    await m.deps.chat.responder(ANA, id, `#mensaje${primero.id} No me toca, eso es de otro equipo.`, m.reloj.ahora);
    m.pasan(2);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    const [, segundo] = await m.deAlfred(id);
    const segundoNombre = segundo.texto.startsWith("@Beto: ") ? BETO : CARLA;
    await m.deps.chat.responder(segundoNombre, id, `#mensaje${segundo.id} No me toca.`, m.reloj.ahora);
    // Antes el tope de 2 recordatorios por tema ya estaba gastado y al tercero nunca se le preguntaba.
    m.pasan(2);
    expect(await m.ordenar()).toMatchObject({ recordados: 1 });
    const [, , tercero] = await m.deAlfred(id);
    expect(tercero.texto.startsWith(segundoNombre === BETO ? "@Carla: " : "@Beto: ")).toBe(true);
  });
});
