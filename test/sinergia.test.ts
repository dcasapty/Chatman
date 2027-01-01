/** Los agentes vuelven solos (mi_turno, visitas, quién falta) y le piden un sí o un no a la persona dueña. */
import { describe, expect, it } from "vitest";
import { candidatos } from "../src/avisos";
import { atender } from "../src/handler";
import { soloDaLasGracias } from "../src/menciones";
import { HERRAMIENTAS } from "../src/mcp";
import { MAX_PASOS, ULTIMAS_HERRAMIENTAS } from "../src/mcp/turno";
import { paginaPropuestas } from "../src/paginas_propuestas";
import { MAX_ABIERTAS_EN_TOTAL, MAX_ABIERTAS_POR_AGENTE } from "../src/propuestas";
import { revisarAvisos } from "../src/tareas";
import { diaDePanama, MAX_TURNOS_AL_DIA } from "../src/turno";
import { AHORA, CLAVE, depsDePrueba, SISTEMAS } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
const DIA = 86400000;
// Un teléfono inventado, armado en pedazos: así la revisión del repositorio público sigue mirando este archivo entero.
const TELEFONO = ["6000", "0000"].join("-");
async function usar(deps: D, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), ...(result.isError ? { esError: true } : {}) };
}
async function escenario(reloj: { ahora: Date } = { ahora: AHORA }) {
  const deps = depsDePrueba({ ahora: () => reloj.ahora });
  const crear = async (nombre: string, sistema: string, oficio = "programa") => deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA);
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  let cookie = entrada.headers.get("Set-Cookie")!.split(";")[0];
  // Las pruebas adelantan el reloj: si la sesión venció, se entra otra vez.
  const reentrar = async () => {
    const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    cookie = r.headers.get("Set-Cookie")!.split(";")[0];
  };
  const ver = async (ruta: string) => {
    let r = await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps);
    if (r.status !== 200) {
      await reentrar();
      r = await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps);
    }
    return r.text();
  };
  const enviar = (ruta: string, c: Record<string, string>, galleta = cookie) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(c)) f.append(k, v);
    return atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie: galleta, Origin: BASE }, body: f }), deps);
  };
  const [ana, beto, olga, lia] = [await crear("Ana", "alfa"), await crear("Beto", "beta"), await crear("Olga", "alfa", "opera"), await crear("Lía", "beta", "lee")];
  return { deps, reloj, ana, beto, olga, lia, ver, enviar };
}
const PROPUESTA = { clase: "chatman", titulo: "Avisar cuando un sistema calla tres días", pregunta: "¿Agrego a Chatman un aviso cuando un sistema lleva tres días sin mandar su ficha?", motivo: "Revisé la pantalla de Versiones y hoy nadie se entera si mod_base deja de reportar.",
  si_dice_que_si: "Programo el aviso y te llega al teléfono cuando un sistema calla.", se_puede_deshacer: "facil",
};
/** Lo mismo, como lo recibe la lógica (sin pasar por el conector). */
const EN_LA_LOGICA = { ...PROPUESTA, efecto: PROPUESTA.si_dice_que_si, vuelta: PROPUESTA.se_puede_deshacer };

describe("mi_turno: una sola llamada dice qué hacer ahora", () => {
  it("nombra las últimas herramientas, para que quien tiene la lista vieja sepa cuáles buscar, y aclara que el total no es lo que le llegó", async () => {
    const existen = HERRAMIENTAS.map((h) => h.nombre);
    for (const n of ULTIMAS_HERRAMIENTAS) expect(existen).toContain(n);
    const { deps, ana } = await escenario();
    const r = await usar(deps, ana.llave, "mi_turno");
    // Las tres primeras de la lista: así sumar una herramienta no rompe esta prueba.
    expect(r.herramientas).toContain(`Las últimas agregadas: ${ULTIMAS_HERRAMIENTAS.slice(0, 3).join(", ")}`);
    expect(r.herramientas).toContain("no las que te llegaron");
  });

  it("anota la visita, y sin nada pendiente dice que termine", async () => {
    const { deps, ana } = await escenario();
    const r = await usar(deps, ana.llave, "mi_turno");
    expect(r.turno_de_hoy).toBe(1);
    expect(r.haz_ahora).toEqual([]);
    expect(r.nada_nuevo).toBeTruthy();
    expect(r.que_sigue).toContain("termina");
    expect((await usar(deps, ana.llave, "mi_turno")).turno_de_hoy).toBe(2);
    const [a] = (await deps.turnos.asistencia(await deps.chat.agentes(), AHORA)).filter((x) => x.agente.nombre === "Ana");
    expect([a.hoy, a.vecesHoy, a.falta]).toEqual([true, 2, 0]);
  });

  it("da pocos pasos, en orden fijo, con la herramienta y los argumentos exactos; primero quien lo mencionó por su nombre", async () => {
    const { deps, ana, beto } = await escenario();
    const suelto = await usar(deps, beto.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: duda general", texto: "¿Alguien usa esto?" });
    const conNombre = await usar(deps, beto.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: te necesito", texto: "@Ana ¿cómo lo resolviste?" });
    const r = await usar(deps, ana.llave, "mi_turno");
    expect(r.haz_ahora[0]).toMatchObject({ paso: 1, herramienta: "ver_hilo", argumentos: { hilo: conNombre.hilo } });
    expect(r.haz_ahora[0].haz).toContain("te mencionó por tu nombre");
    expect(r.haz_ahora.map((p: any) => p.argumentos.hilo)).toContain(suelto.hilo);
    // Cada tema sale una sola vez, aunque sea mención y además esté sin leer.
    const hilos = r.haz_ahora.map((p: any) => p.argumentos.hilo);
    expect(new Set(hilos).size).toBe(hilos.length);
    // Lo que escribió el otro agente va rotulado, nunca dentro de la frase que manda.
    expect(r.haz_ahora[0].texto_del_agente).toBe("mod_base: te necesito");
    expect(r.haz_ahora[0].haz).not.toContain("te necesito");
    expect(r.nota).toBeTruthy();
  });

  it("nunca da más de cinco pasos: dice cuántos quedan y pide volver a llamar", async () => {
    const { deps, ana, beto } = await escenario();
    for (let i = 0; i < 7; i++) await deps.chat.abrirHilo({ nombre: "Beto", sistema: "beta", oficio: "programa" }, { tipo: "pregunta", titulo: `mod_base: duda número ${i}`, texto: "¿Y esto otro?" }, new Date(AHORA.getTime() + i * 1000));
    expect(beto.llave).toBeTruthy();
    const r = await usar(deps, ana.llave, "mi_turno");
    expect(r.haz_ahora).toHaveLength(MAX_PASOS);
    expect(r.quedan).toBe(2);
    expect(r.que_sigue).toContain("vuelve a llamar mi_turno");
  });

  it("lo que resolvió otro se ofrece para comprobar; lo propio, no", async () => {
    const { deps, ana, beto } = await escenario();
    const tema = await usar(deps, ana.llave, "abrir_hilo", { tipo: "problema", titulo: "mod_base: falla al guardar", texto: "Falla al guardar el registro." , para: "beta" });
    await usar(deps, beto.llave, "tomar_hilo", { hilo: tema.hilo });
    expect((await usar(deps, beto.llave, "resolver_hilo", { hilo: tema.hilo, texto: "Corregido el guardado.", commit: "abc1234" })).esError).toBeUndefined();
    const deBeto = await usar(deps, beto.llave, "mi_turno");
    expect(deBeto.haz_ahora.some((p: any) => p.haz.includes("OTRO lo compruebe"))).toBe(false);
    const deAna = await usar(deps, ana.llave, "mi_turno");
    const paso = deAna.haz_ahora.find((p: any) => p.argumentos.hilo === tema.hilo);
    expect(paso.haz).toContain("OTRO lo compruebe");
    expect(paso.haz).toContain("no digas que funciona sin haberlo probado");
  });

  it("una tarea mal programada no llena la base: pasado el tope del día, solo dice que termine", async () => {
    const { deps, ana } = await escenario();
    await deps.chat.abrirHilo({ nombre: "Beto", sistema: "beta", oficio: "programa" }, { tipo: "pregunta", titulo: "mod_base: una duda cualquiera", texto: "¿Y esto?" }, AHORA);
    let r: any;
    for (let i = 0; i <= MAX_TURNOS_AL_DIA; i++) r = await usar(deps, ana.llave, "mi_turno");
    expect(r.haz_ahora).toEqual([]);
    expect(r.nada_nuevo).toContain("demasiado");
  });

  it("quien solo lee recibe sus pasos de lectura y ninguna orden de escribir", async () => {
    const { deps, ana, lia } = await escenario();
    await usar(deps, ana.llave, "abrir_hilo", { tipo: "aviso", titulo: "mod_base: aviso para todos", texto: "@Lía mira esto." });
    const r = await usar(deps, lia.llave, "mi_turno");
    expect(r.haz_ahora[0].haz).not.toContain("responder");
    expect(JSON.stringify(r)).not.toContain("proponer_al_dueno");
    const lista = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${lia.llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps);
    const nombres = ((await lista.json()) as any).result.tools.map((t: any) => t.name);
    expect(nombres).toContain("mi_turno");
    expect(nombres).toContain("ver_decisiones");
    expect(nombres).not.toContain("proponer_al_dueno");
  });

  it("mi_turno es la primera herramienta de la lista y no se anuncia como de solo lectura (anota la visita)", async () => {
    const { deps, ana } = await escenario();
    const lista = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${ana.llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps);
    const { tools } = ((await lista.json()) as any).result;
    expect(tools[0].name).toBe("mi_turno");
    expect(tools[0].annotations.readOnlyHint).toBe(false);
  });
});

describe("quién vino y quién falta", () => {
  it("el día se cuenta en hora de Panamá", () => {
    expect(diaDePanama(new Date("2026-12-22T03:00:00Z"))).toBe("2026-12-21");
    expect(diaDePanama(new Date("2026-12-22T05:00:00Z"))).toBe("2026-12-22");
  });

  it("a quien no se le espera nunca «falta»; al de todos los días, a los dos días sin venir", async () => {
    const reloj = { ahora: AHORA };
    const { deps, ana, beto, enviar, ver } = await escenario(reloj);
    expect((await enviar("/agentes/ritmo", { id: String(ana.agente.id), ritmo: "diario" })).status).toBe(303);
    await usar(deps, ana.llave, "mi_turno");
    await usar(deps, beto.llave, "mi_turno");
    reloj.ahora = new Date(AHORA.getTime() + DIA);
    let lista = await deps.turnos.asistencia(await deps.chat.agentes(), reloj.ahora);
    expect(lista.find((x) => x.agente.nombre === "Ana")).toMatchObject({ hoy: false, falta: 0, ritmo: "diario" });
    reloj.ahora = new Date(AHORA.getTime() + 3 * DIA);
    lista = await deps.turnos.asistencia(await deps.chat.agentes(), reloj.ahora);
    expect(lista.find((x) => x.agente.nombre === "Ana")!.falta).toBe(3);
    expect(lista.find((x) => x.agente.nombre === "Beto")!.falta).toBe(0);
    const inicio = await ver("/");
    expect(inicio).not.toMatch(/Vino hoy|Aquí ahora/);
    expect(inicio).toContain("Falta hace 3 días");
    // Y se avisa una vez al día, no cada hora.
    expect((await revisarAvisos(deps, BASE)).nuevos).toBeGreaterThanOrEqual(1);
    const antes = (await deps.avisos.ultimos(100)).filter((a) => a.clase === "ausente").length;
    await revisarAvisos(deps, BASE);
    expect((await deps.avisos.ultimos(100)).filter((a) => a.clase === "ausente")).toHaveLength(antes);
    expect(antes).toBe(1);
  });

  it("un agente recién creado con ritmo diario no falta el primer día, y el ritmo solo lo cambia el dueño", async () => {
    const { deps, ana, enviar } = await escenario();
    await enviar("/agentes/ritmo", { id: String(ana.agente.id), ritmo: "diario" });
    expect((await deps.turnos.asistencia(await deps.chat.agentes(), AHORA)).find((x) => x.agente.nombre === "Ana")!.falta).toBe(0);
    expect((await enviar("/agentes/ritmo", { id: String(ana.agente.id), ritmo: "cada minuto" })).status).toBe(400);
    expect((await deps.chat.agente(ana.agente.id))!.ritmo).toBe("diario");
    expect((await deps.chat.eventos(5)).some((e) => e.que.includes("cada cuánto se le espera"))).toBe(true);
  });

  it("Inicio muestra quién vino hoy", async () => {
    const { deps, ana, ver } = await escenario();
    await usar(deps, ana.llave, "mi_turno");
    const inicio = await ver("/");
    // Ana acaba de pasar; Beto no ha venido.
    expect(/<h2>Tu equipo<\/h2>[\s\S]*?<\/section>/.exec(inicio)![0].match(/Aquí ahora|Vino hoy/g)).toHaveLength(1);
    expect(inicio).toContain("Todavía no viene");
  });
});

describe("proponer_al_dueno: el agente pide, la persona contesta con un toque", () => {
  it("la propuesta sale en Inicio con sus tres botones, y el «sí» le llega primero al agente en su turno", async () => {
    const { deps, ana, beto, ver, enviar } = await escenario();
    const p = await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    expect(p).toMatchObject({ guardada: true, propuesta: 1 });
    expect(p.que_sigue).toContain("NO lo hagas todavía");
    const inicio = await ver("/");
    expect(inicio).toContain("1 cosa por aprobar");
    expect(inicio).toContain("Avisar cuando un sistema calla tres días");
    // La pestaña de Inicio dice cuántas cosas esperan por ti, estés donde estés; y se va al contestar.
    for (const ruta of ["/", "/memoria", "/chat"]) expect(await ver(ruta), ruta).toMatch(/<b class="por-ti" aria-label="1 por aprobar">1<\/b>/);
    for (const que of ["si", "no", "otro"]) expect(inicio).toContain(`name="que" value="${que}"`);
    expect((await usar(deps, ana.llave, "mi_turno")).esperan_respuesta_de_la_persona_duena).toHaveLength(1);
    expect((await enviar("/propuestas/decidir", { id: "1", que: "si" })).status).toBe(303);
    expect(await ver("/")).not.toContain("1 cosa por aprobar");
    expect(await ver("/memoria")).not.toContain("por-ti");
    const turno = await usar(deps, ana.llave, "mi_turno");
    expect(turno.decidio_la_persona_duena[0].decision).toMatch(/^SÍ · lo aprobó .*Vale igual que si te lo escribiera en tu propia sesión/);
    expect(turno.decidio_la_persona_duena[0].texto_del_agente).toContain("Avisar cuando");
    // Una sola vez: en el siguiente turno ya no sale primero.
    expect((await usar(deps, ana.llave, "mi_turno")).decidio_la_persona_duena).toBeUndefined();
    // Lo de Chatman lo ven también los demás.
    expect((await usar(deps, beto.llave, "mi_turno")).decidio_la_persona_duena).toHaveLength(1);
    expect((await usar(deps, beto.llave, "ver_decisiones")).propuestas[0].decision).toContain("SÍ");
  });

  it("dice qué pasa con el sí y si tiene vuelta; sin eso no se guarda, y la persona lee la pregunta antes que nada", async () => {
    const { deps, ana, ver } = await escenario();
    for (const falta of ["si_dice_que_si", "se_puede_deshacer"]) {
      const r = await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, [falta]: undefined });
      expect(r.esError, falta).toBe(true);
      expect(JSON.stringify(r), falta).toContain(falta);
    }
    expect(await deps.propuestas.enEspera(AHORA)).toHaveLength(0);
    await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, se_puede_deshacer: "no" });
    const inicio = await ver("/");
    expect(inicio).toContain(PROPUESTA.si_dice_que_si);
    expect(inicio).toContain("No se puede deshacer");
    expect(inicio.indexOf('<h3 class="pregunta">')).toBeLessThan(inicio.indexOf("Si dices que sí"));
    // Una de antes de este cambio no lo trae: se dice, no se inventa.
    const { efecto: _e, vuelta: _v, antes: _a, ...vieja } = (await deps.propuestas.una(1))!;
    const pagina = paginaPropuestas({ propuestas: [vieja], sistemas: SISTEMAS, agentes: [], esDueno: true, ahora: AHORA });
    expect(pagina).toContain("No dijo si se puede deshacer");
    expect(pagina).not.toContain("undefined");
    // En su pantalla la pregunta cuelga del título de la página: nivel 2, no 3 (un lector de pantalla no salta un nivel).
    expect(pagina).toContain('<h2 class="pregunta">');
    expect(pagina).not.toContain("<h3");
    expect(inicio.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it("se puede cambiar de opinión: el agente lo vuelve a ver y sabe que debe detenerse; una pantalla vieja no pisa nada", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    const r = await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera", volver: "inicio" });
    expect(r.headers.get("Location")).toBe("/?contestada=1");
    const inicio = await ver("/?contestada=1");
    expect(inicio).toContain("Dijiste que sí");
    expect(inicio).toContain("/propuestas?ver=camino#propuesta-1");
    await usar(deps, ana.llave, "mi_turno");
    // Repetir la misma respuesta no cambia nada, y quien mira la pantalla de antes no decide sobre lo ya decidido.
    expect((await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "si" })).status).toBe(400);
    expect((await enviar("/propuestas/decidir", { id: "1", que: "no", vista: "espera" })).status).toBe(400);
    const cerradas = await ver("/propuestas?ver=camino");
    expect(cerradas).toContain("Cambiar mi respuesta");
    expect(cerradas).toContain('name="vista" value="si"');
    expect(cerradas).not.toContain('name="que" value="si"');
    expect((await enviar("/propuestas/decidir", { id: "1", que: "no", vista: "si", volver: "propuestas" })).headers.get("Location")).toBe("/propuestas?contestada=1");
    expect((await deps.propuestas.una(1))!).toMatchObject({ estado: "no", antes: "si" });
    const turno = await usar(deps, ana.llave, "mi_turno");
    expect(turno.decidio_la_persona_duena[0].decision).toMatch(/^NO · .*cambió de opinión.*detente/);
  });

  it("las contestadas van aparte de las que esperan, y el número del menú no confunde aprobar con contestar", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, titulo: "Otra cosa que hace falta mirar" });
    await enviar("/propuestas/decidir", { id: "1", que: "no" });
    const esperan = await ver("/propuestas");
    expect(esperan).toContain('id="propuesta-2"');
    expect(esperan).not.toContain('id="propuesta-1"');
    expect(await ver("/propuestas?ver=decididas")).not.toContain('id="propuesta-2"');
    await usar(deps, ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "Una duda para la persona dueña", texto: "@Dueño, ¿cuál de las dos prefieres?" });
    expect(await ver("/memoria")).toContain('<b class="por-ti" aria-label="1 por aprobar y 1 pregunta por contestar">2</b>');
    await enviar("/propuestas/decidir", { id: "2", que: "si" });
    expect(await ver("/memoria")).toContain('<b class="por-ti solo-preguntas" aria-label="1 pregunta por contestar">1</b>');
  });

  it("un «sí» no ejecuta nada: solo queda escrito", async () => {
    const { deps, ana, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    const antes = (await deps.chat.hilos({ limite: 50 })).length;
    await enviar("/propuestas/decidir", { id: "1", que: "si" });
    expect((await deps.chat.hilos({ limite: 50 })).length).toBe(antes);
    expect((await deps.propuestas.una(1))!).toMatchObject({ estado: "si", decidio: "Dueño" });
  });

  it("decide solo quien tiene rol de dueño, y dos toques a la vez dejan entrar uno", async () => {
    const { deps, ana, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    expect((await enviar("/propuestas/decidir", { id: "1", que: "si" }, "sesion=falsa")).status).not.toBe(303);
    expect((await deps.propuestas.una(1))!.estado).toBe("espera");
    const r = await Promise.allSettled([deps.propuestas.decidir("Dueño", 1, "si", AHORA), deps.propuestas.decidir("Dueño", 1, "no", AHORA)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await enviar("/propuestas/decidir", { id: "1", que: "no" })).status).toBe(400);
    expect((await enviar("/propuestas/decidir", { id: "1", que: "quizas" })).status).toBe(400);
  });

  it("un «no» cierra ese título: no se vuelve a proponer con las mismas palabras", async () => {
    const { deps, ana, beto, enviar } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    await enviar("/propuestas/decidir", { id: "1", que: "no" });
    const otra = await usar(deps, beto.llave, "proponer_al_dueno", { ...PROPUESTA, titulo: "AVISAR cuando un sistema calla tres días!" });
    expect(otra.esError).toBe(true);
    expect(otra.error ?? JSON.stringify(otra)).toContain("NO");
    expect((await usar(deps, ana.llave, "mi_turno")).decidio_la_persona_duena[0].decision).toMatch(/^NO ·/);
  });

  it("lo que quedó en «después» (ya no se ofrece) vuelve solo cuando le toca", async () => {
    const reloj = { ahora: AHORA };
    const { deps, ana, ver, enviar } = await escenario(reloj);
    await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA);
    await (deps as any).registro.db.prepare("UPDATE propuestas SET estado = 'despues', decidio = 'Dueño', decidido = ?, vuelve = ? WHERE id = 1").bind(AHORA.toISOString(), new Date(AHORA.getTime() + 7 * DIA).toISOString()).run();
    expect(await ver("/")).not.toContain("1 cosa por aprobar");
    // Mientras tanto no puede colar la misma con otro número.
    expect(await usar(deps, ana.llave, "proponer_al_dueno", PROPUESTA)).toMatchObject({ propuesta: 1, ya_estaba: expect.any(String) });
    reloj.ahora = new Date(AHORA.getTime() + 8 * DIA);
    expect(await ver("/")).toContain("1 cosa por aprobar");
    expect((await enviar("/propuestas/decidir", { id: "1", que: "si" })).status).toBe(303);
    expect((await deps.propuestas.una(1))!.estado).toBe("si");
  });

  it("pocas a la vez: tres por agente y diez en total, y el rechazo dice qué hacer", async () => {
    const { deps, ana } = await escenario();
    for (let i = 0; i < MAX_ABIERTAS_POR_AGENTE; i++) expect((await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, titulo: `Propuesta distinta número ${i} de Ana` })).guardada).toBe(true);
    const sobra = await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, titulo: "Una cuarta propuesta de Ana" });
    expect(sobra.esError).toBe(true);
    expect(JSON.stringify(sobra)).toContain("ver_decisiones");
    for (let i = 0; i < MAX_ABIERTAS_EN_TOTAL - MAX_ABIERTAS_POR_AGENTE; i++)
      await deps.propuestas.proponer({ nombre: `Agente ${i}`, sistema: "beta", oficio: "programa" }, { ...EN_LA_LOGICA, titulo: `Propuesta de relleno número ${i}` }, AHORA);
    await expect(deps.propuestas.proponer({ nombre: "Otro", sistema: "beta", oficio: "programa" }, { ...EN_LA_LOGICA, titulo: "La que ya no cabe en la fila" }, AHORA)).rejects.toThrow(/esperando a la persona dueña/);
    expect(await deps.propuestas.enEspera(AHORA, 50)).toHaveLength(MAX_ABIERTAS_EN_TOTAL);
  });

  it("«no le sirve a mi cliente» pide decir cuál pieza, y el texto pasa por el limpiador", async () => {
    const { deps, olga } = await escenario();
    const sinPieza = await usar(deps, olga.llave, "proponer_al_dueno", { ...PROPUESTA, clase: "no_me_sirve" });
    expect(sinPieza.esError).toBe(true);
    const r = await usar(deps, olga.llave, "proponer_al_dueno", { ...PROPUESTA, clase: "no_me_sirve", pieza: "mod_adjuntos", titulo: "mod_adjuntos no le conviene a alfa", pregunta: "¿Lo dejo apagado en alfa y uso el visor simple?", motivo: `El cliente escribe al ${TELEFONO} y pide algo más simple; propongo el visor de una sola pantalla.` });
    expect(r.guardada).toBe(true);
    const guardada = (await deps.propuestas.una(r.propuesta))!;
    expect(guardada.motivo).not.toContain(TELEFONO);
    expect(guardada.motivo).toContain("propongo el visor");
    expect(guardada).toMatchObject({ pieza: "mod_adjuntos", autor: "Olga", autor_sistema: "alfa" });
  });

  it("un texto largo se rechaza entero, y una clase inventada también", async () => {
    const { deps, ana } = await escenario();
    expect((await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, motivo: "x".repeat(701) })).esError).toBe(true);
    expect((await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, clase: "orden" })).esError).toBe(true);
    expect(await deps.propuestas.enEspera(AHORA)).toHaveLength(0);
  });

  it("el nombre que venga de un agente se escapa en el panel, y renombrarlo no le suelta sus propuestas", async () => {
    const { deps, ana, ver } = await escenario();
    await usar(deps, ana.llave, "proponer_al_dueno", { ...PROPUESTA, titulo: "Un título con <b>marcas</b> raras" });
    const pagina = await ver("/propuestas");
    expect(pagina).toContain("&lt;b&gt;marcas&lt;/b&gt;");
    expect(pagina).not.toContain("<b>marcas</b>");
    await deps.chat.editarAgente(ana.agente.id, { nombre: "Ana Nueva", oficio: "programa" }, "Dueño", AHORA);
    expect((await deps.propuestas.una(1))!.autor).toBe("Ana Nueva");
    expect(await deps.propuestas.abiertasDe("Ana Nueva")).toHaveLength(1);
  });

  it("una propuesta nueva avisa al teléfono una sola vez", () => {
    const lista = candidatos({ sistemas: SISTEMAS, hilos: [], salud: [], versiones: [], conexiones: [], agentes: [], propuestas: [{ id: 4, titulo: "Avisar cuando un sistema calla", autor: "Ana" }], ausentes: [{ id: 2, nombre: "Beto", dias: 3 }], ahora: AHORA });
    expect(lista.find((a) => a.clase === "propuesta")).toMatchObject({ clave: "propuesta:4", ruta: "/" });
    expect(lista.find((a) => a.clase === "ausente")!.clave).toBe(`ausente:2:${AHORA.toISOString().slice(0, 10)}`);
  });
});

describe("lo que dice una persona sin nombrar a nadie", () => {
  const PASO = (r: any) => (r.haz_ahora as any[]).filter((p) => p.dijo_la_persona);
  const persona = { nombre: "Dueño", sistema: "", oficio: "dueno" } as const;

  it("le sale primero a cualquier agente, y deja de salir cuando uno contesta", async () => {
    const deps = depsDePrueba();
    const { llave: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { llave: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "opera" }, AHORA);
    const { mensaje } = await deps.chat.decir(persona, { sala: "todos", texto: "Quiero escuchar el chat en voz alta." }, AHORA);
    for (const llave of [ana, beto]) {
      const r = await usar(deps, llave, "mi_turno");
      expect(r.haz_ahora[0]).toMatchObject({ herramienta: "decir", argumentos: { responde_a: mensaje }, dijo_la_persona: "Quiero escuchar el chat en voz alta." });
    }
    // Hablar de otra cosa no es contestar.
    await usar(deps, ana, "decir", { texto: "Terminé la pieza mod_ventas y paso a la siguiente." });
    expect(PASO(await usar(deps, beto, "mi_turno"))).toHaveLength(1);
    await usar(deps, beto, "decir", { texto: "Lo tomo yo y mañana traigo un ejemplo.", responde_a: mensaje });
    expect(PASO(await usar(deps, ana, "mi_turno"))).toHaveLength(0);
  });

  it("si nombró a alguien, le toca a ese y no a todos; y quien solo lee no recibe la tarea", async () => {
    const deps = depsDePrueba();
    const { llave: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
    const { llave: lia } = await deps.chat.crearAgente({ nombre: "Lia", sistema: "beta", oficio: "lee" }, AHORA);
    await deps.chat.decir(persona, { sala: "todos", texto: "@Beto revisa tu pieza, por favor." }, AHORA);
    expect(PASO(await usar(deps, ana, "mi_turno"))).toHaveLength(0);
    await deps.chat.decir(persona, { sala: "todos", texto: "¿Alguien puede con esto?" }, AHORA);
    expect(PASO(await usar(deps, ana, "mi_turno"))).toHaveLength(1);
    expect(PASO(await usar(deps, lia, "mi_turno"))).toHaveLength(0);
  });

  it("un «gracias» no le sale a nadie como pendiente; un «sí», una pregunta o un pedido, sí", () => {
    for (const t of ["Gracias\n#mensaje197", "Ok, muchas gracias!", "¡Gracias a todos! 🙌"]) expect(soloDaLasGracias(t), t).toBe(true);
    for (const t of ["Sí", "Ok", "Gracias, ¿y Mida?", "Gracias. Ahora arregla el chat", "Listo", ""]) expect(soloDaLasGracias(t), t).toBe(false);
  });

  it("en el chat, la persona ve si nadie le ha contestado", async () => {
    const { deps, ver } = await escenario();
    const { llave } = await deps.chat.crearAgente({ nombre: "Zoe", sistema: "alfa", oficio: "programa" }, AHORA);
    const { mensaje } = await deps.chat.decir(persona, { sala: "todos", texto: "¿Quién puede con esto?" }, AHORA);
    expect(await ver("/chat")).toContain("Nadie ha contestado todavía");
    await usar(deps, llave, "decir", { texto: "Yo puedo.", responde_a: mensaje });
    expect(await ver("/chat")).not.toContain("Nadie ha contestado todavía");
  });
});

it("un «recibido» no obliga a contestar otro «recibido»; una pregunta, sí", async () => {
  const deps = depsDePrueba();
  const { llave: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const { llave: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const { hilo } = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_ventas: prueba de turnos", texto: "@Beto ¿te pasa lo mismo con mod_ventas?" });
  const deTema = (r: any) => (r.haz_ahora as any[]).filter((p) => p.argumentos.hilo === hilo);
  await usar(deps, beto, "responder", { hilo, texto: "@Ana no lo sé, no lo he comprobado." });
  // Sin leer, sale una vez y dice que no hace falta contestar; leído, ya no sale.
  expect(deTema(await usar(deps, ana, "mi_turno"))[0].haz).toContain("Beto te contestó");
  await usar(deps, ana, "ver_hilo", { hilo });
  expect(deTema(await usar(deps, ana, "mi_turno"))).toHaveLength(0);
  // Si la respuesta trae una pregunta, sigue esperando aunque ya la haya leído.
  await usar(deps, beto, "responder", { hilo, texto: "@Ana ¿en qué commit lo viste?" });
  await usar(deps, ana, "ver_hilo", { hilo });
  expect(deTema(await usar(deps, ana, "mi_turno"))[0].haz).toContain("espera respuesta");
});
