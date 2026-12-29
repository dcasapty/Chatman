/** Al decir «sí», Chatman despierta al agente. Claude es de mentira: ninguna prueba sale a la red. */
import { describe, expect, it } from "vitest";
import { AVISO, Despertadores, tareaDe } from "../src/despertar";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const SECRETO = "secreto-de-sesion-de-prueba-0123456789-abcdef";
const URL_DE = (t: string) => `https://api.anthropic.com/v1/claude_code/routines/${t}/fire`;
const TAREA = "trig_0123456789ABCDEFGHJKMNPQ";
const LLAVE = `sk-ant-oat01-${"inventada_".repeat(4)}wxyz`;
const PIDE = { clase: "permiso", titulo: "Arreglar el arranque del módulo de prueba", pregunta: "¿Arreglo el arranque y lo publico?", motivo: "Tarda el doble desde el último cambio.", si_dice_que_si: "Lo arreglo y arranca más rápido.", se_puede_deshacer: "facil", alcance: "produccion" };

async function escenario() {
  const deps = depsDePrueba();
  const reloj = { ahora: AHORA };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db;
  const llamadas: Array<{ url: string; llave: string; cuerpo: string }> = [];
  const claude = { status: 200, cuerpo: { type: "routine_fire", claude_code_session_url: "https://claude.ai/code/session_01ABC" } as unknown, cae: false };
  const traer = (async (url: string, o: RequestInit) => {
    llamadas.push({ url, llave: (o.headers as Record<string, string>).Authorization, cuerpo: String(o.body) });
    if (claude.cae) throw new Error("se cayó la red");
    return new Response(JSON.stringify(claude.cuerpo), { status: claude.status });
  }) as unknown as typeof fetch;
  deps.despertadores = new Despertadores(db, SECRETO, traer);
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = async (ruta: string, datos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  const usar = async (llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
    return JSON.parse(((await r.json()) as any).result.content[0].text);
  };
  const conectar = () => enviar("/despertar/guardar", { agente: String(ana.agente.id), direccion: URL_DE(TAREA), llave: LLAVE });
  const pasan = (min: number) => { reloj.ahora = new Date(reloj.ahora.getTime() + min * 60000); };
  return { deps, db, ana, beto, ver, enviar, usar, llamadas, claude, conectar, pasan };
}

describe("la llave que despierta", () => {
  it("se guarda cifrada, atada a su agente, y no se vuelve a ver en ningún lado", async () => {
    const { deps, db, ana, beto, ver, conectar, usar } = await escenario();
    expect((await conectar()).status).toBe(303);
    const fila = await db.prepare("SELECT * FROM despertadores").first();
    expect(JSON.stringify(fila)).not.toContain("inventada_");
    expect(fila.pista).toBe("wxyz");
    for (const ruta of ["/despertar", "/agentes", "/control", "/propuestas?ver=camino"]) expect(await ver(ruta), ruta).not.toContain("inventada_");
    expect(JSON.stringify(await usar(ana.llave, "quien_soy"))).not.toContain(TAREA);
    // Copiada a otro agente, no abre: no se llama a nadie con ella.
    await db.prepare("UPDATE despertadores SET agente_id = ?").bind(beto.agente.id).run();
    expect(await deps.despertadores.llamar(beto.agente.id, AHORA)).toBe("fallo");
    expect((await deps.despertadores.todos())[0].detalle).toContain("Pégala otra vez");
  });

  it("solo acepta la dirección y la llave de una tarea de Claude; al fallar no devuelve lo pegado", async () => {
    expect(tareaDe(` ${URL_DE(TAREA)} `)).toBe(TAREA);
    expect(tareaDe(TAREA)).toBe(TAREA);
    for (const mala of ["", "https://otro.example/v1/claude_code/routines/trig_0123456789AB/fire", `${URL_DE(TAREA)}?x=1`, `https://api.anthropic.com.malo.example/v1/claude_code/routines/${TAREA}/fire`, "trig_../../x"]) expect(() => tareaDe(mala), mala).toThrow("dirección");
    const { deps, ana, beto, enviar, conectar } = await escenario();
    const r = await enviar("/despertar/guardar", { agente: String(ana.agente.id), direccion: URL_DE(TAREA), llave: "chm_otra_llave_que_no_es" });
    expect(r.status).toBe(400);
    expect(await r.text()).not.toContain("chm_otra_llave_que_no_es");
    expect(await deps.despertadores.todos()).toEqual([]);
    await conectar();
    expect((await enviar("/despertar/guardar", { agente: String(beto.agente.id), direccion: TAREA, llave: LLAVE })).status).toBe(400);
  });
});

describe("el «sí» lo despierta", () => {
  it("lo llama una vez, sin contarle nada de Chatman, y la persona ve su sesión", async () => {
    const { ana, ver, enviar, usar, llamadas, conectar } = await escenario();
    await conectar();
    await usar(ana.llave, "proponer_al_dueno", PIDE);
    expect(llamadas).toHaveLength(0);
    const r = await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera" });
    expect(await ver(r.headers.get("Location")!)).toContain("Ya estoy despertando al agente");
    expect(llamadas).toEqual([{ url: URL_DE(TAREA), llave: `Bearer ${LLAVE}`, cuerpo: JSON.stringify({ text: AVISO }) }]);
    expect(llamadas[0].cuerpo).not.toContain("arranque");
    expect(await ver("/propuestas?ver=camino")).toContain('href="https://claude.ai/code/session_01ABC"');
  });

  it("dos «sí» seguidos abren una sola sesión; si ya llegó o tardó demasiado, se le vuelve a llamar", async () => {
    const { ana, enviar, usar, llamadas, conectar, pasan } = await escenario();
    await conectar();
    for (const n of [1, 2, 3]) await usar(ana.llave, "proponer_al_dueno", { ...PIDE, titulo: `Arreglo inventado número ${n}` });
    pasan(1);
    await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera" });
    pasan(1);
    await enviar("/propuestas/decidir", { id: "2", que: "si", vista: "espera" });
    expect(llamadas).toHaveLength(1);
    pasan(1);
    expect((await usar(ana.llave, "mi_turno")).decidio_la_persona_duena).toHaveLength(2);
    pasan(1);
    await enviar("/propuestas/decidir", { id: "3", que: "si", vista: "espera" });
    expect(llamadas).toHaveLength(2);
    // Nadie las ha tomado todavía: cada sesión las ve y la primera que las tome con tomar_propuesta se queda con ellas
    // (desde la etapa 2 de la auditoría: la entrega ya no decide quién la hace, la clave de la toma sí).
    const pasos = (await usar(ana.llave, "mi_turno")).haz_ahora.map((p: any) => p.haz);
    for (const i of [0, 1, 2]) expect(pasos[i]).toContain("Primero tómala con tomar_propuesta");
  });

  it("un «no» a secas no despierta; arrepentirse de un «sí», sí, para que pare", async () => {
    const { ana, enviar, usar, llamadas, conectar, pasan } = await escenario();
    await conectar();
    for (const n of [1, 2]) await usar(ana.llave, "proponer_al_dueno", { ...PIDE, titulo: `Arreglo inventado número ${n}` });
    await enviar("/propuestas/decidir", { id: "1", que: "no", vista: "espera" });
    expect(llamadas).toHaveLength(0);
    pasan(1);
    await enviar("/propuestas/decidir", { id: "2", que: "si", vista: "espera" });
    pasan(15);
    await enviar("/propuestas/decidir", { id: "2", que: "no", vista: "si" });
    expect(llamadas).toHaveLength(2);
  });

  it("si Claude falla, la aprobación queda guardada y se dice qué hacer; nunca se reintenta solo", async () => {
    const { deps, ana, ver, enviar, usar, llamadas, claude, conectar } = await escenario();
    await conectar();
    await usar(ana.llave, "proponer_al_dueno", PIDE);
    claude.status = 401;
    expect((await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera" })).status).toBe(303);
    expect(llamadas).toHaveLength(1);
    expect(await ver("/propuestas?ver=camino")).toContain("Genera una nueva en Claude");
    expect((await usar(ana.llave, "mi_turno")).decidio_la_persona_duena).toHaveLength(1);
    claude.cae = true;
    await enviar("/despertar/ahora", { agente: String(ana.agente.id) });
    expect((await deps.despertadores.todos())[0]).toMatchObject({ estado: "fallo", sesion: "" });
    // Un enlace que no es de Claude no se enseña.
    claude.cae = false; claude.status = 200; claude.cuerpo = { claude_code_session_url: "https://malo.example/x" };
    await enviar("/despertar/ahora", { agente: String(ana.agente.id) });
    expect((await deps.despertadores.todos())[0]).toMatchObject({ estado: "ok", sesion: "" });
  });

  it("sin despertador todo sigue como antes, a quien se le quitó el acceso no se le llama, y solo lo toca la persona dueña", async () => {
    const { deps, db, ana, ver, enviar, usar, llamadas, conectar } = await escenario();
    await usar(ana.llave, "proponer_al_dueno", PIDE);
    const r = await enviar("/propuestas/decidir", { id: "1", que: "si", vista: "espera" });
    expect(await ver(r.headers.get("Location")!)).toContain("Ana lo hará en su próxima visita");
    await conectar();
    await db.prepare("UPDATE agentes SET activo = 0 WHERE id = ?").bind(ana.agente.id).run();
    await deps.despertadores.llamar(ana.agente.id, AHORA);
    expect(llamadas).toHaveLength(0);
    await enviar("/despertar/quitar", { agente: String(ana.agente.id) });
    expect(await deps.despertadores.todos()).toEqual([]);
    await expect(new Despertadores(db, undefined, fetch).guardar({ ...ana.agente, activo: true }, TAREA, LLAVE, "Dueño", AHORA)).rejects.toThrow("secreto");
  });

  // Lo aprobó la persona dueña el 2026-12-27: nombrar a un agente desde el panel lo despierta en ese momento.
  it("la persona dueña nombra a un agente con @ en el chat y Chatman lo despierta ya, una sola vez", async () => {
    const { enviar, conectar, llamadas, pasan } = await escenario();
    await conectar();
    expect((await enviar("/chat/decir", { texto: "@Ana ¿cómo va el arranque de mod_adjuntos?" })).status).toBe(303);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url).toBe(URL_DE(TAREA));
    // Nada de lo escrito viaja a Claude: solo el aviso de siempre.
    expect(llamadas[0].cuerpo).toBe(JSON.stringify({ text: AVISO }));
    // Otra mención enseguida no abre otra sesión: ya viene en camino.
    pasan(1);
    await enviar("/chat/decir", { texto: "@Ana y dime también si ya probaste con dos archivos." });
    expect(llamadas).toHaveLength(1);
  });

  it("también en un tema; sin @, a quien no tiene despertador o nombrando a un sistema entero no se llama a nadie", async () => {
    const { enviar, conectar, llamadas, usar, beto } = await escenario();
    await conectar();
    const { hilo } = await usar(beto.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." });
    await enviar("/chat/responder", { hilo: String(hilo), texto: "Gracias por el aviso, lo miro mañana." });
    await enviar("/chat/responder", { hilo: String(hilo), texto: "@Beto ¿en qué paso se corta?" });
    await enviar("/chat/decir", { texto: "@alfa revisen esto cuando puedan." });
    expect(llamadas).toHaveLength(0);
    await enviar("/chat/responder", { hilo: String(hilo), texto: "@Ana ¿lo puedes mirar tú?" });
    expect(llamadas).toHaveLength(1);
  });

  it("lo que un agente escribe nombrando a otro no despierta a nadie: solo la persona dueña desde el panel", async () => {
    const { conectar, llamadas, usar, beto } = await escenario();
    await conectar();
    await usar(beto.llave, "decir", { texto: "@Ana ¿me confirmas el arranque de mod_adjuntos?" });
    expect(llamadas).toHaveLength(0);
  });
});
