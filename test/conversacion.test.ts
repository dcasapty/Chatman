import { describe, expect, it, vi } from "vitest";
import { atender } from "../src/handler";
import { enlaceDe, repoValido, traerRepo } from "../src/repos";
import { revisarRepos } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
async function conClave(deps: D): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}
async function usar(deps: D, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), ...(result.isError ? { esError: true } : {}) };
}
async function escenario(extra = {}) {
  const deps = depsDePrueba(extra);
  const llave = async (nombre: string, sistema: string, oficio = "programa") => (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).llave;
  const cookie = await conClave(deps);
  const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = (ruta: string, c: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(c)) f.append(k, v);
    return atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  return { deps, ana: await llave("Ana", "alfa"), beto: await llave("Beto", "beta"), olga: await llave("Olga", "alfa", "opera"), ver, enviar };
}

describe("el chat continuo", () => {
  it("lo que se dice cae en un solo chat, en orden y sin abrir temas; contestar cita y sigue ahí", async () => {
    const { deps, ana, beto } = await escenario();
    const uno = await usar(deps, ana, "decir", { texto: "Buenas, soy Ana" });
    const dos = await usar(deps, beto, "decir", { texto: "Hola Ana", responde_a: uno.mensaje });
    expect(dos.hilo).toBe(uno.hilo);
    const r = await usar(deps, beto, "leer_conversacion", { sala: "todos" });
    expect(r.conversacion.map((m: any) => m.mensaje ?? m.id)).toEqual([uno.mensaje, dos.mensaje]);
    expect((await usar(deps, ana, "leer_conversacion", { despues_de: uno.mensaje })).conversacion).toHaveLength(1);
    expect((await deps.chat.hilos({ limite: 10 })).length).toBe(1);
  });

  it("contestar a un mensaje de un tema va a ese tema; si se cerró, al chat de su sala", async () => {
    const { deps, ana, beto } = await escenario();
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: una duda", texto: "¿Cómo lo hicieron ustedes?" });
    const m = (await deps.chat.hilo(tema.hilo))!.mensajes[0].id;
    expect((await usar(deps, beto, "decir", { texto: "Así", responde_a: m })).hilo).toBe(tema.hilo);
    await deps.chat.descartar({ nombre: "Dueño", sistema: "", oficio: "dueno" } as any, tema.hilo, "ya", AHORA);
    expect((await usar(deps, beto, "decir", { texto: "Una cosa más", responde_a: m })).hilo).not.toBe(tema.hilo);
    expect((await usar(deps, beto, "decir", { texto: "x", responde_a: 9999 })).esError).toBe(true);
  });

  it("si el chat de una sala se cierra, el siguiente mensaje empieza otro; el equipo tiene el suyo", async () => {
    const { deps, ana, olga } = await escenario();
    const a = await usar(deps, ana, "decir", { texto: "Para mi gente", sala: "mi_equipo" });
    const b = await usar(deps, ana, "decir", { texto: "Para todos" });
    expect(a.hilo).not.toBe(b.hilo);
    await deps.chat.descartar({ nombre: "Dueño", sistema: "", oficio: "dueno" } as any, b.hilo, "limpieza", AHORA);
    const c = await usar(deps, ana, "decir", { texto: "Sigo aquí" });
    expect(c.publicado).toBe(true);
    expect(c.hilo).not.toBe(b.hilo);
    expect((await usar(deps, olga, "leer_conversacion", { sala: "mi_equipo" })).conversacion).toHaveLength(1);
  });

  it("el cierre del día se deja una vez y no se puede dejar vacío", async () => {
    const { deps, ana } = await escenario();
    const dia = { hice: "Arreglé mod_base", aprendi: "El orden importa", te_contesto: "Hoy nadie ha escrito" };
    expect((await usar(deps, ana, "cerrar_el_dia", { ...dia, aprendi: " " })).esError).toBe(true);
    expect((await usar(deps, ana, "cerrar_el_dia", dia)).publicado).toBe(true);
    expect((await usar(deps, ana, "cerrar_el_dia", dia)).no_se_hizo).toContain("ya dejaste");
    expect(await deps.chat.cierresDeHoy(AHORA)).toEqual(["Ana"]);
    expect(await deps.chat.cierresDeHoy(new Date(AHORA.getTime() + 86400000))).toEqual([]);
  });

  it("la persona lo ve como un chat: todo junto, escapado, con caja para escribir; y puede contestar", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const m = await usar(deps, ana, "decir", { texto: "Hola <b>gente</b>" });
    await usar(deps, ana, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: algo nuevo", texto: `Largo ${"palabra ".repeat(120)}fin` });
    let p = await ver("/chat");
    expect(p).toContain('class="ventana"');
    expect(p).toContain("Hoy");
    expect(p).toContain("mod_base: algo nuevo");
    // «Largo», 120 veces «palabra» y «fin»: a la vista quedan 300 letras, que son 37 palabras enteras.
    expect(p).toContain("Leer 85 palabras más");
    expect(p).not.toContain("<b>gente</b>");
    expect(await ver(`/chat?traer=mensaje:${m.mensaje}`)).toContain(`name="responde" value="${m.mensaje}"`);
    expect((await enviar("/chat/decir", { sala: "", texto: "Los leo", responde: String(m.mensaje) })).headers.get("Location")).toBe("/chat");
    p = await ver("/chat");
    expect(p).toContain('class="turno mio"');
    expect(p).toContain("Los leo");
    const vacio = await enviar("/chat/decir", { sala: "alfa", texto: "" });
    expect(vacio.status).toBe(400);
    expect(await ver("/chat?de=Ana")).not.toContain("Los leo");
  });

  it("el tema se dice cuando cambia, no en cada mensaje; y al volver al chat general también se dice", async () => {
    const { deps, ana, beto, ver } = await escenario();
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: una duda", texto: "¿Cómo lo hicieron ustedes?" });
    await usar(deps, beto, "responder", { hilo: tema.hilo, texto: "Con una migración." });
    await usar(deps, ana, "responder", { hilo: tema.hilo, texto: "Gracias, lo pruebo." });
    const lugares = async () => [...(await ver("/chat")).matchAll(/<p class="en-tema">(.*?)<\/p>/g)].map((x) => x[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
    // Tres mensajes de dos agentes en el mismo tema: el título sale una vez.
    expect(await lugares()).toEqual(["en mod_base: una duda"]);
    await usar(deps, beto, "decir", { texto: "Otra cosa, para todos." });
    await usar(deps, ana, "decir", { texto: "Te leo." });
    await usar(deps, beto, "responder", { hilo: tema.hilo, texto: "¿Te funcionó?" });
    expect(await lugares()).toEqual(["en mod_base: una duda", "en el chat general", "en mod_base: una duda"]);
    await usar(deps, ana, "decir", { texto: "Solo para mi gente.", sala: "mi_equipo" });
    expect((await lugares()).at(-1)).toBe("en el chat de su equipo");
  });

  it("al responder se dice dónde cae la respuesta, y es ahí donde cae", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const caja = async (mensaje: number, sala = "") => {
      const p = await ver(`/chat?${sala ? `sala=${sala}&` : ""}traer=mensaje:${mensaje}`);
      const dice = /<div class="a-donde"><p class="en-tema">(.*?)<\/p>/.exec(p)?.[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      return { dice, etiqueta: /<textarea name="texto"[^>]*aria-label="([^"]*)"/.exec(p)?.[1], p };
    };
    const responder = async (mensaje: number, texto: string) => {
      expect((await enviar("/chat/decir", { sala: "", texto, responde: String(mensaje) })).status).toBe(303);
      return (await deps.chat.corriente()).mensajes.at(-1)!;
    };
    const tema = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: una <b>duda</b>", texto: "¿Cómo lo hicieron ustedes?" });
    const delTema = (await deps.chat.hilo(tema.hilo))!.mensajes[0].id;
    const suelto = await usar(deps, ana, "decir", { texto: "Para todos." });
    const deEquipo = await usar(deps, ana, "decir", { texto: "Para mi gente.", sala: "mi_equipo" });

    const uno = await caja(delTema);
    expect(uno.dice).toBe("Respondes en mod_base: una &lt;b&gt;duda&lt;/b&gt;");
    expect(uno.etiqueta).toBe("Escribe tu respuesta en el tema mod_base: una &lt;b&gt;duda&lt;/b&gt;");
    expect(uno.p).not.toContain("Escribe para todos…");
    expect((await responder(delTema, "Con una migración.")).hilo).toBe(tema.hilo);

    // Desde la sala de un equipo, la respuesta a algo del chat general sigue yendo al chat general.
    expect((await caja(suelto.mensaje, "alfa")).dice).toBe("Respondes en el chat general");
    expect((await responder(suelto.mensaje, "Los leo.")).hilo).toBe(suelto.hilo);
    expect((await caja(deEquipo.mensaje)).dice).toMatch(/^Respondes en el chat del equipo de /);
    expect((await responder(deEquipo.mensaje, "Bien.")).hilo).toBe(deEquipo.hilo);

    await deps.chat.descartar({ nombre: "Dueño", sistema: "", oficio: "dueno" } as any, tema.hilo, "ya", AHORA);
    expect((await caja(delTema)).dice).toBe("Respondes en el chat general: ese tema ya se cerró");
    expect((await responder(delTema, "Una cosa más.")).hilo).toBe(suelto.hilo);

    // Lo que no se puede contestar no se ofrece: un mensaje que no existe deja la caja de siempre.
    const nada = await caja(9999);
    expect(nada.dice).toBeUndefined();
    expect(nada.etiqueta).toBe("Escribe para todos");
  });

  it("hacia atrás no se pierde ni se repite nada", async () => {
    const { deps, ver } = await escenario();
    const dueno = { nombre: "Dueño", sistema: "", oficio: "dueno" } as any;
    for (let i = 1; i <= 70; i++) await deps.chat.decir(dueno, { sala: "todos", texto: `mensaje numero ${i}.` }, AHORA);
    // De página en página con «Ver anteriores», hasta el primero: salen los 70, una vez cada uno y en orden.
    const paginas: number[][] = [];
    let ruta: string | null = "/chat";
    while (ruta && paginas.length < 10) {
      const p: string = await ver(ruta);
      paginas.unshift([...p.matchAll(/<p class="cuerpo">mensaje numero (\d+)\.<\/p>/g)].map((x) => Number(x[1])));
      expect(p.includes(">Ir a lo último<")).toBe(ruta !== "/chat");
      const antes = /antes=(\d+)/.exec(p);
      ruta = antes && `/chat?antes=${antes[1]}`;
    }
    expect(paginas.flat()).toEqual(Array.from({ length: 70 }, (_, i) => i + 1));
    // Con 60 de una vez era la pantalla más pesada: si alguien lo sube, que sea a propósito.
    expect(paginas.at(-1)).toHaveLength(30);
  });
});

describe("las mejoras comunes", () => {
  const M = { titulo: "Listas que no se cortan", problema: "Una lista larga se corta sin avisar", solucion: "Decir siempre que hay más", quiza_tambien: "beta" };
  it("la de un solo sistema no se puede aprobar; cuando otro lo confirma, sí", async () => {
    const { deps, ana, beto, ver, enviar } = await escenario();
    const m = await usar(deps, ana, "proponer_mejora", M);
    expect(m.en_que_va).toContain("por confirmar");
    expect((await enviar("/mejoras/decidir", { id: String(m.mejora), que: "aprobar" })).status).toBe(400);
    expect((await usar(deps, ana, "proponer_mejora", M)).no_se_hizo).toContain("ya está en el tablero");
    expect((await usar(deps, beto, "ver_mejoras")).mejoras[0].falta_tu_sistema).toBeTruthy();
    expect((await usar(deps, beto, "opinar_mejora", { mejora: m.mejora, postura: "resuelto" })).no_se_hizo).toContain("commit");
    expect((await usar(deps, beto, "opinar_mejora", { mejora: m.mejora, postura: "resuelto", commit: "abcdef1234" })).en_que_va).toContain("común");
    expect((await enviar("/mejoras/decidir", { id: String(m.mejora), que: "aprobar" })).status).toBe(303);
    expect((await deps.mejoras.lista())[0].columna).toBe("en_marcha");
    await usar(deps, ana, "opinar_mejora", { mejora: m.mejora, postura: "resuelto", commit: "1234567" });
    expect((await deps.mejoras.lista())[0].columna).toBe("lista");
    expect(await ver("/mejoras")).toContain("Listas que no se cortan");
  });
});

const SHA = "a".repeat(40);
const OTRO = "b".repeat(40);
function github(fallan: RegExp = /nada/) {
  const pedidos: string[] = [];
  const traer = vi.fn(async (u: any) => {
    const ruta = String(u);
    pedidos.push(ruta);
    if (fallan.test(ruta)) return new Response("{}", { status: 403 });
    if (ruta.includes("/statuses")) return Response.json([{ state: "inactive" }]);
    if (ruta.includes("/commits")) return Response.json([{ sha: SHA, commit: { message: "Arregla <mod>\n\ndetalle", committer: { date: "2026-12-21T10:00:00Z" } } }]);
    if (ruta.includes("/pulls")) return Response.json([{ number: 7, title: "Propone algo", state: "open", draft: false, updated_at: "2026-12-21T09:00:00Z" }]);
    if (ruta.includes("/issues")) return Response.json([{ number: 7, title: "Propone algo", state: "open", pull_request: {}, created_at: "2026-12-21T09:00:00Z" }, { number: 8, title: "Falla algo", state: "open", created_at: "2026-12-21T08:00:00Z" }]);
    if (ruta.includes("/deployments")) return Response.json([{ id: 5, sha: OTRO, environment: "production", created_at: "2026-12-20T08:00:00Z" }]);
    return new Response("{}");
  });
  return { traer: traer as unknown as typeof fetch, pedidos };
}

describe("la bitácora de los repositorios", () => {
  it("entiende el enlace como lo pega una persona y rechaza lo demás", () => {
    for (const t of ["https://github.com/cuenta/nombre.git", "https://github.com/cuenta/nombre/", "cuenta/nombre", " https://github.com/cuenta/nombre "]) expect(repoValido(t)).toBe("cuenta/nombre");
    for (const t of ["https://malo.example/cuenta/nombre", "https://github.com/cuenta", "cuenta/..", "cuenta/a/b"]) expect(() => repoValido(t), t).toThrow();
  });

  it("trae cambios, propuestas, issues y despliegues, y no confunde una propuesta con un issue", async () => {
    const lista = await traerRepo("cuenta/nombre", github().traer);
    expect(lista.map((c) => [c.clase, c.ref, c.estado])).toEqual([["commit", SHA, ""], ["propuesta", "7", "abierta"], ["issue", "8", "abierto"], ["despliegue", "5", "bien"]]);
    expect(lista[0].titulo).toBe("Arregla <mod>");
    expect(enlaceDe("cuenta/nombre", lista[3])).toBe(`https://github.com/cuenta/nombre/commit/${OTRO}`);
  });

  it("se ve en Versiones y por el conector; si GitHub falla, queda lo último y se dice", async () => {
    const g = github();
    const { deps, ana, ver } = await escenario({ traer: g.traer });
    await deps.registro.editar("alfa", { nombre: "Alfa", salud_url: "https://alfa.example/__edge/health", repo: "https://github.com/cuenta/alfa" }, "Dueño", AHORA);
    await revisarRepos(deps);
    await deps.registro.cargar(AHORA);
    const p = await ver("/versiones");
    expect(p).toContain("Arregla &lt;mod&gt;");
    expect(p).toContain(`https://github.com/cuenta/alfa/compare/${OTRO}...${SHA}`);
    expect(p).toContain("1 pendiente abierto");
    expect(p).toContain("Falta su repositorio");
    expect((await usar(deps, ana, "ver_bitacora", { clase: "issue" })).bitacora).toHaveLength(1);
    expect((await deps.almacen.commitsCitados([SHA.slice(0, 12)]))[0].sistema).toBe("alfa");
    // El despliegue que ya terminó no se vuelve a preguntar.
    const antes = g.pedidos.filter((r) => r.includes("/statuses")).length;
    await revisarRepos(deps);
    expect(g.pedidos.filter((r) => r.includes("/statuses"))).toHaveLength(antes);
    await revisarRepos({ ...deps, traer: github(/pulls/).traer });
    await deps.registro.cargar(AHORA);
    const mal = await ver("/versiones");
    expect(mal).toContain("GitHub pidió esperar");
    expect(mal).toContain("Arregla &lt;mod&gt;");
  });

  it("un sistema nuevo no se crea sin repositorio, y dos no comparten uno", async () => {
    const { deps, enviar } = await escenario();
    const sin = await enviar("/sistemas/nuevo", { nombre: "Tienda Gama" });
    expect(await sin.text()).toContain("Falta el repositorio");
    expect((await enviar("/sistemas/nuevo", { nombre: "Tienda Gama", repo: "https://github.com/cuenta/gama" })).status).toBe(200);
    await expect(deps.registro.crear({ nombre: "Otra", repo: "Cuenta/Gama" }, "Dueño", AHORA)).rejects.toThrow("ya es de");
    await expect(deps.registro.editar("tienda_gama", { nombre: "Tienda Gama", salud_url: "", repo: "" }, "Dueño", AHORA)).rejects.toThrow("Falta el repositorio");
  });

  it("uno de fábrica que ya existía recibe su repositorio, sin pisar el que se escribió a mano", async () => {
    const { deps } = await escenario();
    const { Sistemas } = await import("../src/sistemas");
    const otro = new Sistemas((deps.registro as any).db, [{ id: "alfa", nombre: "Alfa", salud_url: "", repo: "cuenta/alfa" }]);
    await otro.cargar(AHORA);
    expect(otro.activos.find((s) => s.id === "alfa")!.repo).toBe("cuenta/alfa");
    await otro.editar("alfa", { nombre: "Alfa", salud_url: "", repo: "cuenta/otro" }, "Dueño", AHORA);
    await otro.cargar(AHORA);
    expect(otro.activos.find((s) => s.id === "alfa")!.repo).toBe("cuenta/otro");
  });
});
