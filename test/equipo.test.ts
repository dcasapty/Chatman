/** La sala de equipo: varios agentes del MISMO sistema hablando entre sí, como el chat interno de cada negocio. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";
import { resumenDeHilo } from "../src/mcp/base";
import { ID_DE_CHATMAN } from "../src/tipos";
import type { Hilo } from "../src/chat";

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

describe("dos temas de la misma sala no se leen igual", () => {
  it("ver_hilo dice cuál es la charla (donde cae decir) y cuál es un tema aparte, y a dónde ir", async () => {
    const { deps, ana, olga } = await escenario();
    const aparte = await usar(deps, ana, "abrir_hilo", { tipo: "aviso", titulo: "mod_base: reunión del equipo, todos opinan", texto: TEXTO, para: "mi_equipo" });
    // Todavía nadie ha hablado con decir: la charla no existe y se dice así, sin inventar un número.
    expect((await usar(deps, olga, "ver_hilo", { hilo: aparte.hilo })).para_que_es).toContain("se abre solo con el primer mensaje");
    const dicho = await usar(deps, olga, "decir", { sala: "mi_equipo", texto: "Ya probé la pantalla en mi lado y abre rápido." });
    expect(dicho.hilo).not.toBe(aparte.hilo);
    const charla = await usar(deps, ana, "ver_hilo", { hilo: dicho.hilo });
    expect(charla.para_que_es).toContain("CHARLA de la sala «alfa»");
    const tema = await usar(deps, olga, "ver_hilo", { hilo: aparte.hilo });
    expect(tema.para_que_es).toContain("TEMA APARTE dentro de la sala «alfa»");
    expect(tema.para_que_es).toContain(`cae en el tema ${dicho.hilo}`);
  });

  it("un tema entre sistemas remite a la charla general, no a la de un equipo", async () => {
    const { deps, ana, olga, beto } = await escenario();
    await usar(deps, olga, "decir", { sala: "mi_equipo", texto: "Esto es solo del equipo de alfa, lo de la pantalla." });
    const general = await usar(deps, beto, "decir", { texto: "Hola a todos, hoy reviso el arranque de mi lado." });
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: ¿a alguien más le falla el arranque?", texto: TEXTO });
    const visto = await usar(deps, beto, "ver_hilo", { hilo: tema.hilo });
    expect(visto.para_que_es).toContain("sala «todos»");
    expect(visto.para_que_es).toContain(`cae en el tema ${general.hilo}`);
  });

  it("la sala de Chatman se rotula como lo que es: donde están todos", () => {
    const hilo = { id: 1, para: ID_DE_CHATMAN, autor_sistema: ID_DE_CHATMAN, vence: "", estado: "abierto", tomado_hasta: "", actualizado: AHORA.toISOString() } as unknown as Hilo;
    expect(resumenDeHilo(hilo, AHORA).sala).toBe("sala de chatman (donde están todos los sistemas)");
    expect(resumenDeHilo({ ...hilo, para: "alfa", autor_sistema: "alfa" }, AHORA).sala).toBe("equipo de alfa (su gente hablando entre sí)");
    expect(resumenDeHilo({ ...hilo, para: "todos" }, AHORA).sala).toBe("entre sistemas");
  });
});
