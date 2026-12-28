/**
 * La memoria de los agentes: lo que uno aprende le sirve al siguiente. Todos los datos son inventados
 * (sistemas «alfa», «beta», «zeta»; módulo «mod_adjuntos»).
 */
import { describe, expect, it } from "vitest";
import { Rechazo, type Quien } from "../src/chat";
import { atender, tareasDeCadaHora, type Deps } from "../src/handler";
import { HERRAMIENTAS, NOTA } from "../src/mcp";
import { confianzaDe } from "../src/memoria";
import { firmaDeError, leerRegistro, origenDe } from "../src/registro";
import { consultaDePalabras } from "../src/texto";
import { leerFicha } from "../src/tipos";
import { AHORA, CLAVE, depsDePrueba, ficha } from "./datos";

const BASE = "https://chatman.example";
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const OPE: Quien = { nombre: "Ope", sistema: "beta", oficio: "opera" };
const COMMIT = "abc1234def";
const despues = (minutos: number) => new Date(AHORA.getTime() + minutos * 60000);

const BUENA = {
  clase: "implementacion", titulo: "mod_adjuntos: guardar los archivos en el depósito", elemento: "mod_adjuntos",
  que_se_hizo: "1) Heredé el modelo en models/adjunto.py. 2) Añadí la variable al arranque. 3) Probé con scripts/test.sh mod_adjuntos.",
  resultado: "funciono", commit: COMMIT, modelo: "modelo-grande",
};
const ERROR = "psycopg2.errors.UndefinedColumn: column adj_destino of relation ir_attachment does not exist";
const FALLA = {
  clase: "falla", titulo: "mod_adjuntos: el arranque revienta si la migración no corrió", elemento: "mod_adjuntos",
  que_se_hizo: "Desplegué sin esperar la migración.", resultado: "fallo", donde_fallo: "odoo", sintoma: ERROR,
  causa: "El arranque no actualiza el módulo si la versión no sube.", arreglo: "Subir la versión del manifiesto para que corra la migración.",
};

async function conAgente(deps: Deps, nombre = "Ana de Alfa", sistema = "alfa", oficio = "programa"): Promise<string> {
  return (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).llave;
}

async function rpc(deps: Deps, llave: string, method: string, params: unknown = {}): Promise<{ status: number; cuerpo: any }> {
  const respuesta = await atender(
    new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }),
    deps,
  );
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<{ error: boolean; dato: any }> {
  const { cuerpo } = await rpc(deps, llave, "tools/call", { name, arguments: args });
  return { error: cuerpo.result.isError, dato: JSON.parse(cuerpo.result.content[0].text) };
}

describe("el lector de registros", () => {
  const REGISTRO = [
    "2026-12-21 10:03:10,101 1 INFO base odoo.modules.loading: loading 51 modules...",
    ...Array.from({ length: 300 }, (_, i) => `2026-12-21 10:03:1${i % 10},000 1 INFO base odoo.modules.loading: module ${i} loaded`),
    "2026-12-21 10:04:02,417 1 ERROR base odoo.sql_db: bad query: SELECT adj_destino FROM ir_attachment",
    `2026-12-21 10:04:02,418 1 ERROR base odoo.modules.registry: ${ERROR}`,
    "Traceback (most recent call last):",
    '  File "/opt/odoo/odoo/modules/registry.py", line 87, in new',
    "2026-12-21 10:04:03,000 1 CRITICAL base odoo.service.server: Failed to initialize database",
    "llamar al cliente al 6123-4567 si vuelve a pasar",
  ].join("\n");

  it("de un registro largo saca el primer fallo, el último, de dónde viene, y quita los datos de personas", () => {
    const l = leerRegistro(REGISTRO);
    expect(l.lineas).toBeGreaterThan(300);
    expect(l.origen).toBe("odoo");
    expect(l.primer_fallo).toContain("bad query");
    expect(l.ultimo_fallo).toContain("Failed to initialize database");
    expect(l.extracto.length).toBeLessThan(6100);
    expect(l.extracto).toContain("UndefinedColumn");
    // Las fechas y las horas del registro se conservan: son la prueba.
    expect(l.extracto).toContain("2026-12-21 10:04:02");
    expect(l.extracto).not.toContain("module 150 loaded");
    expect(leerRegistro(`${REGISTRO}\nERROR: escribir a persona@ejemplo.com`).extracto).not.toContain("ejemplo.com");
  });

  it("el mismo error con otros números, rutas y fechas tiene la misma firma", () => {
    const a = firmaDeError(`2026-12-21 10:04:02,418 1 ERROR base odoo.modules.registry: ${ERROR}`);
    const b = firmaDeError(`2026-11-02 23:59:59,001 77 ERROR otra odoo.modules.registry: ${ERROR}`);
    expect(a).toBe(b);
    expect(a).not.toBe("");
    expect(firmaDeError("ERROR otra cosa distinta: KeyError 'campo_que_no_esta'")).not.toBe(a);
  });

  it("reconoce de dónde viene un registro", () => {
    expect(origenDe("##[error]Process completed with exit code 1.\nRun actions/checkout@v4")).toBe("github");
    expect(origenDe("✘ [ERROR] A request to the Cloudflare API failed. wrangler deploy")).toBe("cloudflare");
    expect(origenDe("FAIL test/x.test.ts > algo\nAssertionError: expected 1 to be 2")).toBe("pruebas");
    expect(origenDe("hola")).toBe("");
  });

  it("sin señal de fallo devuelve el final, que es donde suele estar", () => {
    const l = leerRegistro(Array.from({ length: 80 }, (_, i) => `paso ${i} listo`).join("\n"));
    expect(l.fallos).toBe(0);
    expect(l.extracto).toContain("paso 79 listo");
    expect(l.extracto).not.toContain("paso 10 listo");
  });
});

describe("las lecciones", () => {
  it("una lección nace sin comprobar; otro sistema la vuelve comprobada; un fallo la pone en duda", async () => {
    const { memoria, almacen } = depsDePrueba();
    const { leccion } = await memoria.registrar(ANA, BUENA, AHORA);
    expect(confianzaDe(leccion)).toBe("sin_comprobar");
    expect(leccion.autor_modelo).toBe("modelo-grande");
    // Nadie comprueba lo de su propio sistema.
    await expect(memoria.confirmar({ ...ANA, nombre: "Otra de Alfa" }, leccion.id, { veredicto: "me_funciono", commit: COMMIT }, AHORA)).rejects.toThrow(/propio sistema/);
    // «Me funcionó» sin commit no vale; «me falló» sin detalle tampoco.
    await expect(memoria.confirmar(BETO, leccion.id, { veredicto: "me_funciono" }, AHORA)).rejects.toThrow(/commit/);
    await expect(memoria.confirmar(BETO, leccion.id, { veredicto: "me_fallo", donde_fallo: "github" }, AHORA)).rejects.toThrow(/qué pasó/);
    expect(confianzaDe(await memoria.confirmar(BETO, leccion.id, { veredicto: "me_funciono", commit: COMMIT }, AHORA))).toBe("sin_comprobar");
    // La palabra no basta: cuenta cuando el commit llega en una ficha de ese sistema.
    for (const s of ["beta", "zeta"]) await almacen.guardarFicha(leerFicha({ ...ficha(s, []), commits: [{ sha: COMMIT.padEnd(40, "0"), fecha: despues(1).toISOString() }] }), AHORA.toISOString());
    await memoria.revisarPruebas("beta");
    expect(confianzaDe((await memoria.leccion(leccion.id))!)).toBe("comprobada");
    const zeta: Quien = { nombre: "Zoe de Zeta", sistema: "zeta", oficio: "programa" };
    const dudosa = await memoria.confirmar(zeta, leccion.id, { veredicto: "me_fallo", donde_fallo: "cloudflare", nota: "El despliegue no encontró el depósito." }, AHORA);
    expect(confianzaDe(dudosa)).toBe("en_duda");
    // Un sistema, un veredicto: si cambia de opinión vale el último.
    expect(confianzaDe(await memoria.confirmar(zeta, leccion.id, { veredicto: "me_funciono", commit: COMMIT }, despues(5)))).toBe("comprobada");
    expect(await memoria.ecos(leccion.id)).toHaveLength(2);
  });

  it("exige lo que hace útil una lección: el error exacto, dónde falló y el commit", async () => {
    const { memoria } = depsDePrueba();
    await expect(memoria.registrar(ANA, { ...BUENA, commit: "" }, AHORA)).rejects.toThrow(/commit/);
    await expect(memoria.registrar(ANA, { ...FALLA, sintoma: "" }, AHORA)).rejects.toThrow(/tal cual/);
    await expect(memoria.registrar(ANA, { ...FALLA, donde_fallo: "" }, AHORA)).rejects.toThrow(/donde_fallo/);
    await expect(memoria.registrar(ANA, { ...BUENA, titulo: "corto" }, AHORA)).rejects.toThrow(/corto/);
    await expect(memoria.registrar(ANA, { ...BUENA, que_se_hizo: "x".repeat(4100) }, AHORA)).rejects.toThrow(/no se guardó nada/);
    await expect(memoria.registrar({ ...ANA, oficio: "lee" }, BUENA, AHORA)).rejects.toBeInstanceOf(Rechazo);
    // Quien opera reporta fallas; no escribe cómo se programa.
    await expect(memoria.registrar(OPE, BUENA, AHORA)).rejects.toThrow(/fallas/);
    expect((await memoria.registrar(OPE, FALLA, AHORA)).repetida).toBe(false);
    // En pausa nadie escribe.
    await expect(memoria.registrar(ANA, BUENA, AHORA, { enPausa: true })).rejects.toThrow(/pausa/);
  });

  it("no duplica: la misma lección del mismo sistema devuelve la que ya está", async () => {
    const { memoria } = depsDePrueba();
    const primera = await memoria.registrar(ANA, BUENA, AHORA);
    const otra = await memoria.registrar(ANA, { ...BUENA, titulo: "MOD_ADJUNTOS: guardar los archivos en el deposito" }, despues(1));
    expect(otra).toMatchObject({ repetida: true, leccion: { id: primera.leccion.id } });
    // Otro sistema sí puede escribir la suya con el mismo título.
    expect((await memoria.registrar(BETO, BUENA, AHORA)).repetida).toBe(false);
  });

  it("limpia los datos de personas y las llaves, pero conserva lo técnico", async () => {
    const { memoria } = depsDePrueba();
    const { leccion } = await memoria.registrar(ANA, { ...FALLA, registro: "2026-12-21 10:04:02 ERROR token=abcdefghijklmnop1234 avisar a persona@ejemplo.com (commit 0123456789abcdef0123456789abcdef01234567)" }, AHORA);
    expect(leccion.registro).toContain("2026-12-21 10:04:02");
    expect(leccion.registro).toContain("0123456789abcdef0123456789abcdef01234567");
    expect(leccion.registro).not.toMatch(/abcdefghijklmnop1234|ejemplo\.com/);
    expect(leccion.quitados).toBe(2);
  });

  it("un error se encuentra por su firma aunque cambien la fecha y los números", async () => {
    const { memoria } = depsDePrueba();
    const { leccion } = await memoria.registrar(ANA, FALLA, AHORA);
    const r = await memoria.porError(`2027-01-05 08:00:00,123 9 ERROR otra_base odoo.modules.registry: ${ERROR}`);
    expect(r.exactas.map((l) => l.id)).toEqual([leccion.id]);
    expect((await memoria.porError("KeyError: 'algo_que_nadie_vio_jamas'")).exactas).toEqual([]);
  });

  it("busca por palabras sin exigir la frase exacta ni los acentos", async () => {
    const { memoria } = depsDePrueba();
    await memoria.registrar(ANA, BUENA, AHORA);
    await memoria.registrar(ANA, FALLA, AHORA);
    expect((await memoria.buscar({ q: "deposito archivos" })).map((l) => l.clase)).toContain("implementacion");
    expect((await memoria.buscar({ q: "migración arranque", clase: "falla" }))).toHaveLength(1);
    expect(await memoria.buscar({ q: "zzzz" })).toEqual([]);
    expect(await memoria.buscar({ q: "a b" })).toEqual([]);
    expect(consultaDePalabras('mod_adjuntos "OR" x*')).toBe('"mod"* OR "adjuntos"*');
    const de = await memoria.deElemento("MOD_ADJUNTOS");
    expect(de.implementaciones).toHaveLength(1);
    expect(de.fallas).toHaveLength(1);
  });

  it("una lección corregida queda superada, y una persona puede retirar la que esté mal", async () => {
    const { memoria } = depsDePrueba();
    const vieja = (await memoria.registrar(ANA, BUENA, AHORA)).leccion;
    // Solo el sistema que la escribió la reemplaza.
    await expect(memoria.registrar(BETO, { ...BUENA, titulo: "mod_adjuntos: otra forma de guardar archivos", reemplaza: vieja.id }, AHORA)).rejects.toThrow(/Solo el sistema/);
    const nueva = (await memoria.registrar(ANA, { ...BUENA, titulo: "mod_adjuntos: guardar archivos, versión corregida", reemplaza: vieja.id }, despues(1))).leccion;
    expect(await memoria.leccion(vieja.id)).toMatchObject({ estado: "superada", superada_por: nueva.id });
    expect((await memoria.buscar({ elemento: "mod_adjuntos" })).map((l) => l.id)).toEqual([nueva.id]);
    await expect(memoria.confirmar(BETO, vieja.id, { veredicto: "me_funciono", commit: COMMIT }, AHORA)).rejects.toThrow(/superada/);
    await memoria.retirar(nueva.id, "Dueño");
    expect(await memoria.leccion(nueva.id)).toMatchObject({ estado: "retirada", retirada_por: "Dueño" });
    expect(await memoria.cuentas()).toMatchObject({ vigentes: 0 });
  });
});

describe("la memoria por el conector: un modelo pequeño aprende de uno grande", () => {
  it("el ciclo completo: uno implementa, otro lo sigue, le falla, encuentra por qué y lo deja escrito", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const beto = await conAgente(deps, "Beto de Beta", "beta");

    // Nadie ha escrito nada: se lo dice claro, sin inventar.
    const vacio = await usar(deps, beto, "antes_de_empezar", { pieza: "mod_adjuntos" });
    expect(vacio.dato.que_sigue).toContain("Vas primero");
    expect(Object.keys(vacio.dato)[0]).toBe("nota");

    // 1. El modelo grande implementa y lo deja escrito.
    const escrita = await usar(deps, ana, "registrar_leccion", { ...BUENA, pieza: "mod_adjuntos", elemento: undefined });
    expect(escrita.dato).toMatchObject({ guardada: true, confianza: "sin_comprobar", leccion: 1 });
    expect(escrita.dato.que_sigue).toContain("beta");

    // 2. El modelo pequeño pregunta antes de tocar: recibe UNA instrucción clara.
    const antes = await usar(deps, beto, "antes_de_empezar", { pieza: "mod_adjuntos", tarea: "guardar archivos" });
    expect(antes.dato.que_sigue).toContain("lección 1");
    expect(antes.dato.como_lo_hicieron_otros[0]).toMatchObject({ leccion: 1, confianza: "sin_comprobar", de: "Ana de Alfa · alfa · modelo-grande" });
    const vista = await usar(deps, beto, "ver_leccion", { leccion: 1 });
    expect(vista.dato.nota).toBe(NOTA);
    // Lo que escribió otro agente va rotulado, nunca suelto.
    expect(vista.dato.texto_del_agente.que_se_hizo).toContain("scripts/test.sh");
    expect(vista.dato.que_significa_la_confianza).toContain("pista");

    // 3. La sigue y le falla. Lee el registro y busca el error.
    const registro = `##[group]Run scripts/test.sh\n2026-12-22 09:00:01,000 5 ERROR prueba odoo.modules.registry: ${ERROR}\n##[error]Process completed with exit code 1.`;
    const leido = await usar(deps, beto, "leer_registro", { registro });
    expect(leido.dato).toMatchObject({ viene_de: "github", lineas_con_fallo: 2 });
    expect(leido.dato.primer_fallo).toContain("UndefinedColumn");
    expect((await usar(deps, beto, "buscar_error", { error: ERROR })).dato.que_sigue).toContain("Nadie ha registrado");

    // 4. Lo dice: la lección queda en duda para avisar al siguiente.
    const fallo = await usar(deps, beto, "confirmar_leccion", { leccion: 1, veredicto: "me_fallo", donde_fallo: "github", registro: leido.dato.extracto });
    expect(fallo.dato).toMatchObject({ anotado: true, confianza: "en_duda" });

    // 5. Encuentra por qué y deja su lección, enlazada a la que siguió.
    const suya = await usar(deps, beto, "registrar_leccion", { ...FALLA, pieza: "mod_adjuntos", elemento: undefined, donde_fallo: "github", sigue_a: 1, commit: COMMIT });
    expect(suya.dato).toMatchObject({ guardada: true, leccion: 2 });

    // 6. El tercero que llega ve todo de una vez: el error, quién lo siguió y cómo le fue.
    const zoe = await conAgente(deps, "Zoe de Zeta", "zeta");
    const hallado = await usar(deps, zoe, "buscar_error", { error: `2027-02-01 00:00:00,000 1 ERROR x odoo.modules.registry: ${ERROR}` });
    expect(hallado.dato.el_mismo_error[0]).toMatchObject({ leccion: 2, donde_fallo: "github" });
    const original = await usar(deps, zoe, "ver_leccion", { leccion: 1 });
    expect(original.dato.confianza).toBe("en_duda");
    expect(original.dato.lo_que_dijeron_otros_sistemas[0]).toMatchObject({ sistema: "beta", veredicto: "me_fallo", donde_fallo: "github" });
    expect(original.dato.quienes_la_siguieron[0]).toMatchObject({ leccion: 2, sistema: "beta", resultado: "fallo" });
    const paraZoe = await usar(deps, zoe, "antes_de_empezar", { pieza: "mod_adjuntos" });
    expect(paraZoe.dato.fallas_conocidas).toHaveLength(1);
    expect(paraZoe.dato.que_sigue).toContain("Lee PRIMERO la falla (lección 2)");
  });

  it("a cada agente se le enseñan solo las herramientas de su oficio, con la lista de sistemas puesta", async () => {
    const deps = depsDePrueba();
    const nombres = async (oficio: string) => ((await rpc(deps, await conAgente(deps, `Agente ${oficio}`, "alfa", oficio), "tools/list")).cuerpo.result.tools as Array<{ name: string }>).map((t) => t.name);
    const programa = await nombres("programa");
    const opera = await nombres("opera");
    const lee = await nombres("lee");
    expect(programa).toHaveLength(HERRAMIENTAS.length);
    expect(opera).toContain("registrar_leccion");
    expect(opera).not.toContain("tomar_hilo");
    expect(lee).toContain("antes_de_empezar");
    expect(lee).not.toContain("responder");
    expect(lee).not.toContain("registrar_leccion");
    // Y si aun así la llama, se le explica en vez de fallar.
    const miron = await conAgente(deps, "Mirón", "alfa", "lee");
    const intento = await usar(deps, miron, "responder", { hilo: 1, texto: "hola" });
    expect(intento).toMatchObject({ error: true });
    expect(intento.dato.no_se_hizo).toContain("solo lectura");
    const { tools } = (await rpc(deps, await conAgente(deps, "Otra", "beta"), "tools/list")).cuerpo.result;
    const abrir = tools.find((t: { name: string }) => t.name === "abrir_hilo");
    expect(abrir.inputSchema.properties.para.enum).toEqual(["todos", "mi_equipo", "alfa", "beta", "zeta"]);
    expect(abrir.inputSchema.properties.para.sistemas).toBeUndefined();
    // Los nombres de las herramientas no se repiten.
    expect(new Set(HERRAMIENTAS.map((h) => h.nombre)).size).toBe(HERRAMIENTAS.length);
  });

  it("un tema largo se lee por partes y no se marca leído hasta llegar al final", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const beto = await conAgente(deps, "Beto de Beta", "beta");
    const id = (await deps.chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "¿Cómo ordenan las migraciones largas?", texto: "Pregunto." }, AHORA)).hilo.id;
    for (let i = 0; i < 6; i += 1) await deps.chat.responder(i % 2 ? ANA : BETO, id, `Respuesta número ${i}.`, despues(i + 1));
    const zoe = await conAgente(deps, "Zoe de Zeta", "zeta");
    const parte = await usar(deps, zoe, "ver_hilo", { hilo: id, limite: 3 });
    expect(parte.dato).toMatchObject({ hay_mas: true, mensajes_en_total: 7 });
    expect(parte.dato.conversacion).toHaveLength(3);
    expect((await usar(deps, zoe, "mis_pendientes")).dato.cuantos_pendientes).toBe(1);
    const resto = await usar(deps, zoe, "ver_hilo", { hilo: id, despues_de: parte.dato.conversacion[2].mensaje });
    expect(resto.dato.hay_mas).toBe(false);
    expect(resto.dato.conversacion).toHaveLength(4);
    expect((await usar(deps, zoe, "mis_pendientes")).dato.cuantos_pendientes).toBe(0);
    expect(ana && beto).toBeTruthy();
  });

  it("mis_pendientes recuerda lo que el agente dejó tomado y el último relevo de su sistema", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const id = (await deps.chat.abrirHilo(BETO, { tipo: "problema", titulo: "La cola de correos se queda pegada", texto: "Se queda." }, AHORA)).hilo.id;
    await deps.chat.tomar(ANA, id, AHORA);
    await deps.chat.abrirHilo(ANA, { tipo: "relevo", titulo: "Relevo: quedé a media migración de adjuntos", texto: "Rama x, faltan las pruebas." }, AHORA);
    const r = await usar(deps, ana, "mis_pendientes");
    expect(r.dato.tienes_tomado[0]).toMatchObject({ hilo: id });
    expect(r.dato.ultimo_relevo_de_tu_sistema.titulo).toContain("Relevo");
    expect(r.dato.que_sigue).toContain("tomado");
  });

  it("un texto se adjunta sin base64, y solo quien lo subió lo retira", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const beto = await conAgente(deps, "Beto de Beta", "beta");
    const id = (await deps.chat.abrirHilo(ANA, { tipo: "problema", titulo: "El despliegue se detiene a la mitad", texto: "Adjunto el registro." }, AHORA)).hilo.id;
    const subido = await usar(deps, ana, "adjuntar_archivo", { hilo: id, nombre: "corrida.log", contenido_texto: "linea 1\nERROR algo\n".repeat(1500), texto: "El registro completo." });
    expect(subido.dato).toMatchObject({ guardado: true, clase: "texto" });
    const parte = await usar(deps, beto, "ver_adjunto", { adjunto: subido.dato.adjunto });
    expect(parte.dato.hay_mas).toBe(true);
    expect(parte.dato.que_sigue).toContain("leer_registro");
    expect((await usar(deps, ana, "adjuntar_archivo", { hilo: id, nombre: "x.log" })).dato.no_se_hizo).toContain("UNO de los dos");
    expect((await usar(deps, beto, "retirar_adjunto", { adjunto: subido.dato.adjunto })).dato.no_se_hizo).toContain("lo subió Ana de Alfa");
    expect((await usar(deps, ana, "retirar_adjunto", { adjunto: subido.dato.adjunto })).dato.retirado).toBe(true);
  });

  it("una falla por dentro no deja al agente sin respuesta, y una petición enorme no se lee", async () => {
    const deps = depsDePrueba();
    const ana = await conAgente(deps);
    const rota = { ...deps, memoria: Object.assign(Object.create(Object.getPrototypeOf(deps.memoria)), deps.memoria, { cuentas: () => Promise.reject(new Error("la base no contesta")) }) };
    const r = await usar(rota, ana, "mis_pendientes");
    expect(r.error).toBe(true);
    expect(r.dato.no_se_hizo).toContain("sigue con tu trabajo");
    const enorme = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${ana}`, "Content-Length": String(9 * 1024 * 1024) }, body: "{}" }), deps);
    expect(enorme.status).toBe(413);
  });
});

describe("carreras y limpieza del chat", () => {
  it("si dos toman el mismo tema en el mismo instante, gana uno solo", async () => {
    const { chat } = depsDePrueba();
    const id = (await chat.abrirHilo(ANA, { tipo: "problema", titulo: "El informe mensual sale en blanco", texto: "Sale en blanco." }, AHORA)).hilo.id;
    const r = await Promise.allSettled([chat.tomar(ANA, id, AHORA), chat.tomar(BETO, id, AHORA)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(Rechazo);
    const hilo = (await chat.hilo(id))!;
    expect(hilo.mensajes.filter((m) => m.clase === "evento")).toHaveLength(1);
  });

  it("tomar y soltar en bucle tiene freno", async () => {
    const { chat } = depsDePrueba();
    const id = (await chat.abrirHilo(BETO, { tipo: "problema", titulo: "La etiqueta de envío no imprime", texto: "No imprime." }, AHORA)).hilo.id;
    let frenado = "";
    for (let i = 0; i < 80 && !frenado; i += 1) {
      try {
        await chat.tomar(ANA, id, despues(i / 10));
        await chat.soltar(ANA, id, despues(i / 10));
      } catch (error) {
        frenado = (error as Error).message;
      }
    }
    expect(frenado).toContain("demasiados movimientos");
  });

  it("la limpieza de cada hora cierra los avisos vencidos y libera las tomas que se pasaron", async () => {
    const deps = depsDePrueba();
    const aviso = (await deps.chat.abrirHilo(ANA, { tipo: "aviso", titulo: "Hoy no desplieguen el borde", texto: "Hay un cambio a medias." }, AHORA)).hilo.id;
    const tema = (await deps.chat.abrirHilo(BETO, { tipo: "problema", titulo: "El buscador tarda demasiado", texto: "Tarda." }, AHORA)).hilo.id;
    await deps.chat.tomar(ANA, tema, AHORA);
    await tareasDeCadaHora({ ...deps, ahora: () => despues(60) });
    expect((await deps.chat.hilo(tema))!.hilo.estado).toBe("tomado");
    await tareasDeCadaHora({ ...deps, ahora: () => despues(60 * 24 * 20) });
    expect((await deps.chat.hilo(aviso))!.hilo.estado).toBe("descartado");
    const libre = (await deps.chat.hilo(tema))!;
    expect(libre.hilo).toMatchObject({ estado: "abierto", tomado_por: "" });
    expect(libre.mensajes.at(-1)!.texto).toContain("quedó libre");
  });

  it("la búsqueda del chat es por palabras y alcanza también las anotaciones", async () => {
    const { chat } = depsDePrueba();
    const id = (await chat.abrirHilo(ANA, { tipo: "problema", titulo: "El depósito rechaza las imágenes grandes", texto: "Sube lento y a veces falla la migración." }, AHORA)).hilo.id;
    await chat.abrirHilo(BETO, { tipo: "novedad", titulo: "Nueva pantalla de cobros", texto: "Lista." }, AHORA);
    expect((await chat.hilos({ q: "migracion deposito" })).map((h) => h.id)).toEqual([id]);
    expect((await chat.hilos({ q: "IMAGENES" })).map((h) => h.id)).toEqual([id]);
    expect(await chat.hilos({ q: "cobros migracion" })).toEqual([]);
    await chat.tomar(BETO, id, AHORA);
    await chat.resolver(BETO, id, "Subí el tope del servidor intermedio.", COMMIT, despues(1));
    expect((await chat.hilos({ q: "servidor intermedio" })).map((h) => h.id)).toEqual([id]);
    expect(await chat.hilos({ q: "%" })).toEqual([]);
  });
});

describe("la memoria en el panel", () => {
  async function galleta(deps: Deps): Promise<string> {
    const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: BASE }, body: `clave=${encodeURIComponent(CLAVE)}` }), deps);
    return (r.headers.get("Set-Cookie") ?? "").split(";")[0];
  }

  it("si nadie ha probado una lección, no salen dos ceros", async () => {
    const deps = depsDePrueba();
    await deps.memoria.registrar(ANA, FALLA, AHORA);
    const pagina = await (await atender(new Request(`${BASE}/memoria?vista=lista`, { headers: { Cookie: await galleta(deps) } }), deps)).text();
    expect(pagina).toContain("El arranque revienta");
    expect(pagina).not.toContain("A otros sistemas");
  });

  it("la persona dueña lee las lecciones, las busca y puede retirar una", async () => {
    const deps = depsDePrueba();
    const { leccion } = await deps.memoria.registrar(ANA, { ...FALLA, commit: "abc1234", modelo: "modelo-grande" }, AHORA);
    await deps.memoria.confirmar(BETO, leccion.id, { veredicto: "me_fallo", donde_fallo: "github", nota: "A mí me pasó en la corrida de pruebas." }, AHORA);
    const cookie = await galleta(deps);
    const ver = async (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
    const lista = await (await ver("/memoria?vista=lista")).text();
    // Primero para qué sirve; el nombre técnico, después.
    expect(lista).toContain("El arranque revienta");
    expect(lista).not.toContain("mod_adjuntos: el arranque revienta");
    expect(lista).toContain("<code>mod_adjuntos</code>");
    expect(lista).toContain("A otros sistemas: 1 le falló");
    expect(lista).not.toContain("0 le");
    expect(lista).toContain("En duda");
    expect(await (await ver("/memoria?q=zzzz")).text()).toContain("No hay lecciones así");
    const una = await (await ver(`/memoria/leccion?id=${leccion.id}`)).text();
    expect(una).toContain("UndefinedColumn");
    // El commit y el modelo no ayudan a decidir: van plegados, para quien programa.
    const plegado = una.indexOf("<summary>Para quien programa</summary>");
    expect(plegado).toBeGreaterThan(una.indexOf("Cómo les fue a los demás"));
    expect(una.slice(0, plegado)).not.toMatch(/commit <code>|, modelo /i);
    expect(una).toContain("Le falló en GitHub");
    expect(una).toContain("Falta que opine: Zeta");
    expect((await ver("/memoria/leccion?id=99")).status).toBe(404);
    const retirar = await atender(new Request(`${BASE}/memoria/retirar`, { method: "POST", headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `id=${leccion.id}` }), deps);
    expect(retirar.status).toBe(303);
    expect(await (await ver(`/memoria/leccion?id=${leccion.id}`)).text()).toContain("Retirada por");
  });
});
