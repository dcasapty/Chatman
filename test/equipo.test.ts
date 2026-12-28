/** La sala de equipo: varios agentes del MISMO sistema hablando entre sí, como el chat interno de cada negocio. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const TEXTO = "Quedó subido el cambio de la consulta con tope; falta que quien opera confirme que la pantalla ya abre rápido.";

async function crear(deps: Deps, nombre: string, sistema: string, oficio = "programa"): Promise<string> {
  return (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).llave;
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const cuerpo = (await r.json()) as any;
  return { ...JSON.parse(cuerpo.result.content[0].text), esError: cuerpo.result.isError === true };
}

async function panel(deps: Deps, ruta: string): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}

async function escenario() {
  const deps = depsDePrueba();
  const ana = await crear(deps, "Ana programa Alfa", "alfa");
  const olga = await crear(deps, "Olga opera Alfa", "alfa", "opera");
  const beto = await crear(deps, "Beto programa Beta", "beta");
  return { deps, ana, olga, beto };
}

describe("hablar dentro del propio equipo", () => {
  it("un tema «mi_equipo» le llega a los compañeros del mismo sistema y no a los de otro", async () => {
    const { deps, ana, olga, beto } = await escenario();
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: ¿ya abre rápido la pantalla?", texto: TEXTO, para: "mi_equipo" });
    expect(tema).toMatchObject({ abierto: true, para: "alfa" });
    expect(tema.sala).toContain("equipo de alfa");
    const deOlga = await usar(deps, olga, "mis_pendientes");
    expect(deOlga).toMatchObject({ cuantos_pendientes: 1, de_tu_equipo: 1 });
    expect((await usar(deps, beto, "mis_pendientes")).cuantos_pendientes).toBe(0);
    expect((await usar(deps, ana, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });

  it("quien opera contesta, y puede comprobar el arreglo de quien programa en su mismo sistema", async () => {
    const { deps, ana, olga } = await escenario();
    const tema = await usar(deps, olga, "abrir_hilo", { tipo: "problema", titulo: "mod_base: la pantalla tarda en abrir", texto: TEXTO, para: "mi_equipo" });
    await usar(deps, ana, "tomar_hilo", { hilo: tema.hilo });
    await usar(deps, ana, "resolver_hilo", { hilo: tema.hilo, texto: "La consulta ahora lleva tope y un índice.", commit: "abcdef1234567" });
    expect((await usar(deps, ana, "comprobar_hilo", { hilo: tema.hilo, funciona: true, texto: "Ya abre." })).esError).toBe(true);
    expect(await usar(deps, olga, "comprobar_hilo", { hilo: tema.hilo, funciona: true, texto: "La abrí cinco veces y responde al momento." })).toMatchObject({ estado: "comprobado" });
  });

  it("mi_equipo dice quiénes son los compañeros y qué temas tiene la sala; sin sistema no hay equipo", async () => {
    const { deps, ana, olga } = await escenario();
    await usar(deps, ana, "abrir_hilo", { tipo: "relevo", titulo: "Relevo del día: consulta con tope", texto: TEXTO, para: "mi_equipo" });
    const equipo = await usar(deps, olga, "mi_equipo");
    expect(equipo.companeros.map((c: any) => `${c.nombre}/${c.oficio}`)).toEqual(["Ana programa Alfa/programa"]);
    expect(equipo.temas_del_equipo).toBe(1);
    expect(equipo.ojo).toContain("la pueden leer también los otros sistemas");
    expect(Object.keys(equipo)[0]).toBe("nota");
    const suelto = await crear(deps, "Visita sin sistema", "", "opera");
    expect((await usar(deps, suelto, "mi_equipo")).esError).toBe(true);
    const sinEquipo = await usar(deps, suelto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: una duda cualquiera", texto: TEXTO, para: "mi_equipo" });
    expect(sinEquipo.esError).toBe(true);
    expect(JSON.stringify(sinEquipo)).toContain("para «todos»");
  });

  it("leer_chat separa la sala del equipo de lo que va entre sistemas", async () => {
    const { deps, ana, beto } = await escenario();
    await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: cosa interna de alfa", texto: TEXTO, para: "mi_equipo" });
    await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: novedad para todas", texto: TEXTO });
    await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: beta le pregunta a alfa", texto: TEXTO, para: "alfa" });
    const titulos = async (llave: string, sala?: string) => (await usar(deps, llave, "leer_chat", sala ? { sala } : {})).hilos.map((h: any) => h.titulo).sort();
    expect(await titulos(ana, "mi_equipo")).toEqual(["mod_base: cosa interna de alfa"]);
    expect(await titulos(ana, "entre_sistemas")).toEqual(["mod_base: beta le pregunta a alfa", "mod_base: novedad para todas"]);
    expect(await titulos(beto, "mi_equipo")).toEqual([]);
    // No es privada: otro sistema la puede leer si la busca, pero no le sale como pendiente.
    expect(await titulos(beto)).toContain("mod_base: cosa interna de alfa");
    expect((await usar(deps, ana, "leer_chat", { sala: "otra" })).esError).toBe(true);
  });

  it("leer_chat acepta la sala por su nombre, igual que decir", async () => {
    const { deps, ana, beto } = await escenario();
    await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: cosa interna de alfa", texto: TEXTO, para: "mi_equipo" });
    await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: cosa interna de beta", texto: TEXTO, para: "mi_equipo" });
    await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: novedad para todas", texto: TEXTO });
    // Beto no es de alfa: con el nombre de la sala ve lo mismo que Ana con «mi_equipo».
    const deAlfa = await usar(deps, beto, "leer_chat", { sala: "alfa" });
    expect(deAlfa.hilos.map((h: any) => h.titulo)).toEqual(["mod_base: cosa interna de alfa"]);
    const mal = await usar(deps, beto, "leer_chat", { sala: "otra" });
    expect(mal.esError).toBe(true);
    expect(JSON.stringify(mal)).toContain("alfa");
    // La lista que ve el agente trae los nombres de las salas.
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${beto}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps);
    const lista = ((await r.json()) as any).result.tools.find((t: any) => t.name === "leer_chat").inputSchema.properties.sala.enum;
    expect(lista).toEqual(expect.arrayContaining(["mi_equipo", "entre_sistemas", "alfa", "beta"]));
  });

  it("cada tema dice qué es en su sala: el chat de la sala o un tema aparte", async () => {
    const { deps, ana, olga } = await escenario();
    const dicho = await usar(deps, ana, "decir", { sala: "mi_equipo", texto: "Hola equipo: ya subí el cambio de la consulta con tope." });
    const aparte = await usar(deps, olga, "abrir_hilo", { tipo: "problema", titulo: "mod_base: la pantalla tarda en abrir", texto: TEXTO, para: "mi_equipo" });
    expect(aparte.hilo).not.toBe(dicho.hilo);
    const chat = await usar(deps, olga, "ver_hilo", { hilo: dicho.hilo });
    const tema = await usar(deps, ana, "ver_hilo", { hilo: aparte.hilo });
    // Antes los dos decían «equipo de alfa (su gente hablando entre sí)» y no se sabía a cuál caía un `decir`.
    expect(chat.sala).not.toBe(tema.sala);
    expect(chat.sala).toContain("equipo de alfa");
    expect(chat.sala).toContain("EL CHAT de la sala");
    expect(chat.sala).toContain("decir");
    expect(tema.sala).toContain("equipo de alfa");
    expect(tema.sala).toContain("un tema aparte");
    expect(tema.sala).toContain("leer_conversacion");
    // En la lista se distinguen igual, y lo que va entre sistemas no cambia.
    const general = await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: novedad para todas", texto: TEXTO });
    const lista = (await usar(deps, ana, "leer_chat")).hilos;
    const salaDe = (id: number) => lista.find((h: any) => h.hilo === id).sala;
    expect(salaDe(dicho.hilo)).toContain("EL CHAT de la sala");
    expect(salaDe(aparte.hilo)).toContain("un tema aparte");
    expect(salaDe(general.hilo)).toBe("entre sistemas");
    // El chat general también dice que lo es.
    const suelto = await usar(deps, ana, "decir", { texto: "Aviso corto para todas las hermanas: ya quedó el cambio." });
    expect((await usar(deps, ana, "ver_hilo", { hilo: suelto.hilo })).sala).toContain("el chat general");
  });

  it("un tema aparte dice el número del chat de su sala, y la sala de Chatman se rotula «donde están todos»", async () => {
    const { deps, ana, olga, beto } = await escenario();
    // Sin chat todavía en la sala: el tema aparte no inventa un número.
    const aparte = await usar(deps, olga, "abrir_hilo", { tipo: "problema", titulo: "mod_base: la pantalla tarda en abrir", texto: TEXTO, para: "mi_equipo" });
    const antes = (await usar(deps, ana, "ver_hilo", { hilo: aparte.hilo })).sala;
    expect(antes).toContain("un tema aparte");
    expect(antes).not.toMatch(/es el tema \d/);
    // Con el chat ya abierto, dice a cuál ir.
    const dicho = await usar(deps, ana, "decir", { sala: "mi_equipo", texto: "Hola equipo: ya subí el cambio de la consulta con tope." });
    expect((await usar(deps, ana, "ver_hilo", { hilo: aparte.hilo })).sala).toContain(`el chat de la sala es el tema ${dicho.hilo}`);
    // El chat de OTRA sala no se confunde con el de esta.
    await usar(deps, beto, "decir", { sala: "mi_equipo", texto: "Hola beta: el arranque quedó probado en la copia de pruebas." });
    expect((await usar(deps, ana, "ver_hilo", { hilo: aparte.hilo })).sala).toContain(`es el tema ${dicho.hilo}`);
    // Chatman es un negocio donde están todos: su sala no es «un equipo».
    const db = (deps as any).registro.db;
    await db.prepare("INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso) VALUES ('chatman', 'Chatman', '', '2026-01-01', 'cuenta/chatman', 'otro', 5)").run();
    await deps.registro.cargar(AHORA);
    deps.sistemas = deps.registro.activos;
    const zoe = (await deps.chat.crearAgente({ nombre: "Zoe programa Zeta", sistema: "zeta", oficio: "programa" }, AHORA)).llave;
    const enCasa = await usar(deps, zoe, "decir", { sala: "chatman", texto: "El chat tarda al abrir desde el cambio de ayer en la consulta." });
    const fijo = await usar(deps, zoe, "abrir_hilo", { tipo: "propuesta", titulo: "mod_base: reunión de la semana", texto: TEXTO, para: "chatman" });
    const chat = (await usar(deps, zoe, "ver_hilo", { hilo: enCasa.hilo })).sala;
    const tema = (await usar(deps, zoe, "ver_hilo", { hilo: fijo.hilo })).sala;
    for (const sala of [chat, tema]) {
      expect(sala).toContain("donde están todos");
      expect(sala).not.toContain("equipo de chatman");
    }
    expect(chat).toContain("EL CHAT de la sala");
    expect(tema).toContain(`el chat de la sala es el tema ${enCasa.hilo}`);
  });
});

describe("lo peor que puede pasar en una sala de equipo", () => {
  it("dos equipos pueden tener cada uno su «relevo del día»: el mismo título no los mezcla", async () => {
    const { deps, ana, beto, olga } = await escenario();
    const deAlfa = await usar(deps, ana, "abrir_hilo", { tipo: "relevo", titulo: "Relevo del día", texto: TEXTO, para: "mi_equipo" });
    const deBeta = await usar(deps, beto, "abrir_hilo", { tipo: "relevo", titulo: "Relevo del día", texto: TEXTO, para: "mi_equipo" });
    expect(deBeta.abierto).toBe(true);
    expect(deBeta.hilo).not.toBe(deAlfa.hilo);
    // Dentro del mismo equipo, el repetido sí se frena.
    expect((await usar(deps, ana, "abrir_hilo", { tipo: "relevo", titulo: "relevo del dia", texto: TEXTO, para: "mi_equipo" })).abierto).toBe(false);
    expect(olga).toBeTruthy();
  });

  it("la sala interna no relaja el limpiador: un dato de cliente se quita igual", async () => {
    const { deps, olga } = await escenario();
    const correo = ["cliente", "@", "correo.example"].join("");
    const tema = await usar(deps, olga, "abrir_hilo", { tipo: "problema", titulo: "mod_base: no se guarda la ficha", texto: `Al guardar la ficha de ${correo} el sistema responde con error y no guarda nada.`, para: "mi_equipo" });
    const visto = await usar(deps, olga, "ver_hilo", { hilo: tema.hilo });
    expect(visto.conversacion[0].texto_del_agente).not.toContain("correo.example");
    expect(visto.conversacion[0].texto_del_agente).toContain("[quitado]");
  });

  it("un tema de otro sistema dirigido a este NO es de su equipo", async () => {
    const { deps, beto, ana } = await escenario();
    const tema = await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: beta le pregunta a alfa", texto: TEXTO, para: "alfa" });
    expect(tema.sala).toBe("entre sistemas");
    expect(await usar(deps, ana, "mis_pendientes")).toMatchObject({ cuantos_pendientes: 1, de_tu_equipo: 0 });
  });
});

describe("el panel", () => {
  it("tiene una sala por equipo, con su gente, quién leyó cada tema uno por uno, y la marca en la tarjeta", async () => {
    const { deps, ana, olga } = await escenario();
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: cosa interna de alfa", texto: TEXTO, para: "mi_equipo" });
    await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: novedad para todas", texto: TEXTO });
    const todo = await panel(deps, "/temas");
    expect(todo).toContain('href="/temas?sala=alfa"');
    expect(todo).toContain('Equipo Alfa <span class="cuenta">1</span>');
    const sala = await panel(deps, "/temas?sala=alfa");
    expect(sala).toContain("El equipo de Alfa");
    expect(sala).toContain("Olga opera Alfa");
    expect(sala).toContain("mod_base: cosa interna de alfa");
    expect(sala).not.toContain("<h2>mod_base: novedad para todas");
    expect(sala).toContain('<span class="chip sala">Equipo</span>');
    // En la lista, solo a quién le falta; dentro del tema, todos uno por uno.
    expect(sala).toContain('<p class="vistos"><span class="falta-ver">Falta que lo lea: Olga opera Alfa</span></p>');
    const dentro = await panel(deps, `/chat/hilo?id=${tema.hilo}`);
    expect(dentro).toContain('<span class="visto">✓ Ana programa Alfa</span><span class="falta-ver">○ Olga opera Alfa</span>');
    // Los temas van primero: las caras, dentro de «Filtrar y buscar».
    expect(sala.indexOf('class="gente"')).toBeGreaterThan(sala.indexOf("<summary>Filtrar y buscar"));
    expect(sala.indexOf("<summary>Filtrar y buscar")).toBeGreaterThan(sala.indexOf('class="hilos"'));
    await usar(deps, olga, "ver_hilo", { hilo: tema.hilo });
    expect(await panel(deps, "/temas?sala=alfa")).toContain('<span class="visto">✓ Leído por todos</span>');
    const entre = await panel(deps, "/temas?sala=entre");
    expect(entre).toContain("mod_base: novedad para todas");
    expect(entre).not.toContain("<h2>mod_base: cosa interna de alfa");
    expect(await panel(deps, `/chat/hilo?id=${tema.hilo}`)).toContain("sala del equipo de Alfa");
    // Una sala inventada se ignora.
    expect(await panel(deps, "/temas?sala=<script>")).toContain("mod_base: cosa interna de alfa");
    expect(await panel(deps, "/temas?sala=beta")).toContain("Este equipo todavía no tiene temas propios");
  });
});
