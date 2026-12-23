import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { CON_LLAVE, fechaCorta, Historial, limitesDelDia, piezaDe, type Topes } from "../src/historial";
import { lector, Repos } from "../src/repos";
import { cargarHistorial, revisarRepos } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
const sha = (n: number, letra = "a"): string => letra + n.toString(16).padStart(39, "0");
const TODO: Topes = CON_LLAVE;

interface Commit { sha: string; parents: string[]; mensaje: string; fecha: string; archivos?: Array<{ filename: string; status: string; previous_filename?: string }>; login?: string }
/** Un GitHub de mentira con páginas de verdad. `rama` va de lo más nuevo a lo más viejo. */
class Github {
  rama: Commit[] = [];
  propuestas: any[] = [];
  despliegues: Array<{ id: number; sha: string; environment: string; created_at: string; estado: string }> = [];
  pedidos: string[] = [];
  /** Cuántas contesta antes de pedir que esperen. */
  paciencia = Infinity;
  porPagina = 100;
  agregar(n: number, extra: Partial<Commit> = {}): Commit {
    const c: Commit = { sha: sha(n), parents: this.rama[0] ? [this.rama[0].sha] : [], mensaje: `Cambio ${n}`, fecha: new Date(Date.UTC(2026, 10, 1, n)).toISOString(), archivos: [{ filename: "addons/mod_base/a.py", status: "modified" }], ...extra };
    this.rama.unshift(c);
    return c;
  }
  private dar(c: Commit) {
    return { sha: c.sha, parents: c.parents.map((s) => ({ sha: s })), author: c.login ? { login: c.login } : null, commit: { message: c.mensaje, author: { name: "Firma" }, committer: { date: c.fecha } } };
  }
  traer = (async (u: any) => {
    const url = new URL(String(u));
    const ruta = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\//, "");
    this.pedidos.push(ruta + url.search);
    if (this.pedidos.length > this.paciencia) return new Response("{}", { status: 403 });
    const tope = Math.min(this.porPagina, Number(url.searchParams.get("per_page") ?? 30));
    const n = Number(url.searchParams.get("page") ?? 1);
    const hoja = (lista: any[], envolver = (x: any[]): any => x) => Response.json(envolver(lista.slice((n - 1) * tope, n * tope)), { headers: lista.length > n * tope ? { Link: '<https://api.github.com/x>; rel="next"' } : {} });
    if (ruta === "commits") {
      const desde = url.searchParams.get("sha");
      const i = desde ? this.todos.findIndex((c) => c.sha === desde) : -1;
      if (desde && i < 0) return new Response("{}", { status: 404 });
      return hoja((desde ? this.rama.slice(this.rama.findIndex((c) => c.sha === desde)) : this.rama).map((c) => this.dar(c)));
    }
    if (ruta.startsWith("compare/")) {
      const [a, b] = ruta.slice(8).split("...");
      const ia = this.rama.findIndex((c) => c.sha === a);
      const ib = this.rama.findIndex((c) => c.sha === b);
      if (ia < 0) return Response.json({ status: "diverged", commits: [], total_commits: 0 });
      const nuevos = this.rama.slice(ib, ia).reverse().map((c) => this.dar(c));
      return hoja(nuevos, (commits) => ({ status: "ahead", total_commits: nuevos.length, commits }));
    }
    if (ruta.startsWith("commits/")) {
      const c = this.rama.find((x) => x.sha === ruta.slice(8));
      if (!c) return new Response("{}", { status: 422 });
      const archivos = c.archivos ?? [];
      return Response.json({ ...this.dar(c), files: archivos.slice((n - 1) * 300, n * 300) }, { headers: archivos.length > n * 300 ? { Link: '<x>; rel="next"' } : {} });
    }
    if (ruta === "pulls") return hoja(this.propuestas);
    if (ruta === "issues") return hoja([]);
    if (ruta === "deployments") return hoja(this.despliegues);
    const m = /^deployments\/(\d+)\/statuses$/.exec(ruta);
    if (m) return Response.json([{ state: this.despliegues.find((d) => d.id === Number(m[1]))!.estado }]);
    return new Response("{}", { status: 500 });
  }) as unknown as typeof fetch;
  get todos(): Commit[] {
    return this.rama;
  }
}

async function preparar(g: Github, sistema = "alfa") {
  const deps = depsDePrueba({ traer: g.traer, llaveGithub: "x" });
  await deps.registro.cargar(AHORA);
  await ponerRepo(deps, sistema);
  return deps;
}
async function ponerRepo(deps: D, sistema: string) {
  const s = deps.registro.activos.find((x) => x.id === sistema)!;
  await deps.registro.editar(sistema, { nombre: s.nombre, salud_url: s.salud_url, repo: `cuenta/${sistema}` }, "Dueño", AHORA);
}
const cargar = (deps: D, g: Github, topes = TODO, sistema = "alfa") => deps.historial.cargar(sistema, `cuenta/${sistema}`, lector(`cuenta/${sistema}`, g.traer, "x"), topes, AHORA);
async function usar(deps: D, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), ...(result.isError ? { esError: true } : {}) };
}
async function panel(deps: D, ruta: string): Promise<{ estado: number; t: string }> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const r = await atender(new Request(BASE + ruta, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps);
  return { estado: r.status, t: await r.text() };
}
const cuentaDe = async (deps: D, sistema = "alfa") => (await deps.historial.cobertura([sistema]))[0];

describe("la carga del historial", () => {
  it("trae todo desde el primero, por páginas, y dice hasta dónde llega mientras tanto", async () => {
    const g = new Github();
    for (let n = 1; n <= 250; n++) g.agregar(n);
    const deps = await preparar(g);
    await cargar(deps, g, { paginas: 1, estados: 0, detalles: 0 });
    expect(await cuentaDe(deps)).toMatchObject({ completo: false, cambios: 100 });
    // Lo que entra a mitad de la carga no corre las páginas ni se pierde.
    for (let n = 251; n <= 255; n++) g.agregar(n);
    await cargar(deps, g, TODO);
    await cargar(deps, g, TODO);
    expect(await cuentaDe(deps)).toMatchObject({ completo: true, cambios: 255, desde: g.rama.at(-1)!.fecha });
  });

  it("si GitHub corta a la mitad, sigue donde iba: ni repite ni pierde", async () => {
    const g = new Github();
    for (let n = 1; n <= 230; n++) g.agregar(n);
    const deps = await preparar(g);
    g.paciencia = 3;
    await expect(cargar(deps, g)).rejects.toThrow("GitHub pidió esperar");
    expect((await cuentaDe(deps)).cambios).toBe(200);
    g.paciencia = Infinity;
    g.pedidos = [];
    for (let i = 0; i < 3; i++) await cargar(deps, g);
    expect(g.pedidos.filter((p) => p.startsWith("commits?sha="))).toEqual([expect.stringContaining("page=3")]);
    expect(await cuentaDe(deps)).toMatchObject({ completo: true, cambios: 230, sinArchivos: 0 });
    // Cada cambio se leyó una sola vez.
    expect(new Set(g.pedidos.filter((p) => p.startsWith("commits/"))).size).toBe(230);
    expect(g.pedidos.filter((p) => p.startsWith("commits/"))).toHaveLength(230);
  });

  it("un cambio con fecha vieja que entra en una unión también llega, y la unión no se cuenta como quien lo tocó", async () => {
    const g = new Github();
    for (let n = 1; n <= 80; n++) g.agregar(n);
    const deps = await preparar(g);
    await cargar(deps, g);
    const vieja = g.agregar(900, { fecha: "2026-11-01T00:30:00Z", mensaje: "Vieja de otra rama", archivos: [{ filename: "addons/mod_raro/x.py", status: "added" }] });
    g.agregar(901, { parents: [sha(80), vieja.sha], mensaje: "Merge branch 'x'", archivos: [{ filename: "addons/mod_raro/x.py", status: "added" }] });
    await cargar(deps, g);
    const lista = await deps.repos.cambios({ piezas: ["mod_raro"] });
    expect(lista.map((c) => c.ref)).toEqual([vieja.sha]);
  });

  it("si reescriben la rama, lo viejo no se borra: se marca, y se vuelve a leer entera", async () => {
    const g = new Github();
    for (let n = 1; n <= 10; n++) g.agregar(n);
    const deps = await preparar(g);
    await cargar(deps, g);
    g.rama = g.rama.slice(3);
    g.agregar(500, { mensaje: "Otra historia" });
    await cargar(deps, g);
    expect(await cuentaDe(deps)).toMatchObject({ completo: true, cambios: 8 });
    const fuera = (await deps.repos.cambios({ sistema: "alfa", clase: "commit", limite: 50 })).filter((c) => c.fuera);
    expect(fuera.map((c) => c.ref).sort()).toEqual([sha(8), sha(9), sha(10)]);
  });

  it("una pasada cabe de sobra en lo que Cloudflare deja consultar por tarea", async () => {
    const g = new Github();
    for (let n = 1; n <= 400; n++) g.agregar(n);
    g.despliegues = Array.from({ length: 120 }, (_, i) => ({ id: 120 - i, sha: sha(1), environment: "production", created_at: new Date(Date.UTC(2026, 10, 2, i)).toISOString(), estado: "success" }));
    const deps = await preparar(g);
    const base = (deps.historial as any).db;
    let consultas = 0;
    const contar = (s: any): any => new Proxy(s, { get: (o, k) => (k === "bind" ? (...v: any[]) => contar(o.bind(...v)) : ["all", "first", "run"].includes(String(k)) ? (...v: any[]) => (consultas++, o[k](...v)) : typeof o[k] === "function" ? o[k].bind(o) : o[k]) });
    const vigilada = { prepare: (q: string) => contar(base.prepare(q)), batch: (l: any[]) => (consultas++, base.batch(l)) } as unknown as D1Database;
    await new Historial(vigilada, new Repos(vigilada)).cargar("alfa", "cuenta/alfa", lector("cuenta/alfa", g.traer, "x"), TODO, AHORA);
    expect(consultas).toBeLessThan(120);
  });

  it("dos pasadas a la vez no estropean la cuenta", async () => {
    const g = new Github();
    for (let n = 1; n <= 150; n++) g.agregar(n);
    const deps = await preparar(g);
    await Promise.all([cargar(deps, g), cargar(deps, g)]);
    await cargar(deps, g);
    expect(await cuentaDe(deps)).toMatchObject({ completo: true, cambios: 150, sinArchivos: 0 });
  });

  it("lo que comparten dos hermanos que nacieron de una copia no se lee dos veces", async () => {
    const g = new Github();
    for (let n = 1; n <= 20; n++) g.agregar(n);
    const deps = await preparar(g);
    await ponerRepo(deps, "beta");
    await cargar(deps, g);
    g.pedidos = [];
    await cargar(deps, g, TODO, "beta");
    expect(g.pedidos.filter((p) => p.startsWith("commits/"))).toHaveLength(0);
    expect(await cuentaDe(deps, "beta")).toMatchObject({ cambios: 20, sinArchivos: 0 });
  });

  it("un cambio de más de 300 archivos se lee entero, y uno que GitHub no enseña no frena a los demás", async () => {
    const g = new Github();
    g.agregar(1, { archivos: Array.from({ length: 700 }, (_, i) => ({ filename: `addons/mod_gordo/f${i}.py`, status: "added" })) });
    g.agregar(2);
    const deps = await preparar(g);
    const roto = (async (u: any) => (String(u).endsWith(`commits/${sha(2)}`) ? new Response("{}", { status: 500 }) : g.traer(u))) as typeof fetch;
    await deps.historial.cargar("alfa", "cuenta/alfa", lector("cuenta/alfa", roto, "x"), TODO, AHORA);
    expect(await cuentaDe(deps)).toMatchObject({ cambios: 2, sinArchivos: 1 });
    expect((await deps.repos.cambios({ piezas: ["mod_gordo"] }))[0].archivos).toBe(700);
  });

  it("cambiar de repositorio empieza de cero, y lo que se estaba leyendo del anterior no entra", async () => {
    const g = new Github();
    for (let n = 1; n <= 5; n++) g.agregar(n);
    const deps = await preparar(g);
    await cargar(deps, g);
    await deps.registro.editar("alfa", { nombre: "Alfa", salud_url: "", repo: "cuenta/nuevo" }, "Dueño", AHORA);
    expect(await cuentaDe(deps)).toMatchObject({ completo: false, cambios: 0, sinArchivos: 0 });
    await expect(cargar(deps, g)).rejects.toThrow("cambió");
    expect((await cuentaDe(deps)).cambios).toBe(0);
  });

  it("la pasada de cada hora no borra cómo acabó un despliegue ni lo viejo, y si GitHub falla lo dice", async () => {
    const g = new Github();
    for (let n = 1; n <= 210; n++) g.agregar(n);
    g.despliegues = Array.from({ length: 30 }, (_, i) => ({ id: 30 - i, sha: sha(30 - i), environment: "production", created_at: new Date(Date.UTC(2026, 10, 20, 30 - i)).toISOString(), estado: "success" }));
    const deps = await preparar(g);
    await revisarRepos(deps);
    await cargarHistorial(deps);
    await cargarHistorial(deps);
    await revisarRepos(deps);
    expect(await cuentaDe(deps)).toMatchObject({ completo: true, cambios: 210, desplieguesSinDato: 0 });
    g.pedidos = [];
    g.paciencia = 0;
    await cargarHistorial(deps);
    await deps.registro.cargar(AHORA);
    expect(deps.registro.activos.find((s) => s.id === "alfa")!.repo_fallo).toContain("GitHub pidió esperar");
  });
});

async function conHistoria() {
  const g = new Github();
  g.agregar(1, { mensaje: "Primero", fecha: "2026-12-01T10:00:00Z", archivos: [{ filename: "addons/mod_viejo/__manifest__.py", status: "added" }] });
  g.agregar(2, { mensaje: "Entregas: el chofer ve sus entregas al cambiar la ruta (#7) [skip ci]\n\nPorque la lista filtraba por fecha.\nAvisar a " + ["6123", "4567"].join("-") + "\n\nCo-Authored-By: Alguien", fecha: "2026-12-05T10:00:00Z", login: "cuenta-uno", archivos: [{ filename: "addons/mod_viejo/lista.py", status: "modified" }] });
  g.agregar(3, { mensaje: "Cambia de nombre el módulo", fecha: "2026-12-10T10:00:00Z", archivos: [{ filename: "addons/mod_nuevo/__manifest__.py", previous_filename: "addons/mod_viejo/__manifest__.py", status: "renamed" }, { filename: "addons/mod_nuevo/lista.py", previous_filename: "addons/mod_viejo/lista.py", status: "renamed" }] });
  g.agregar(4, { mensaje: "Todavía sin salir", fecha: "2026-12-12T10:00:00Z" });
  g.propuestas = [{ number: 7, title: "Entregas", state: "closed", merged_at: "2026-12-05T10:00:00Z", merge_commit_sha: sha(2), user: { login: "cuenta-uno" } }];
  g.despliegues = [
    { id: 13, sha: sha(3), environment: "production", created_at: "2026-12-11T02:00:00Z", estado: "inactive" },
    { id: 12, sha: sha(4), environment: "production", created_at: "2026-12-10T20:00:00Z", estado: "failure" },
    { id: 11, sha: sha(2), environment: "production", created_at: "2026-12-06T15:00:00Z", estado: "inactive" },
    { id: 10, sha: sha(4), environment: "staging", created_at: "2026-12-06T14:00:00Z", estado: "success" },
  ];
  const deps = await preparar(g);
  await cargar(deps, g);
  const llave = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "lee" }, AHORA)).llave;
  return { g, deps, llave };
}

describe("preguntarle al historial", () => {
  it("quién tocó una pieza: sigue el nombre que tuvo antes y dice desde cuándo está en vivo", async () => {
    const { deps, llave } = await conHistoria();
    const r = await usar(deps, llave, "historial_de_pieza", { pieza: "mod_nuevo" });
    expect(r.tambien_se_llamo).toEqual(["mod_viejo"]);
    expect(r.cambios.map((c: any) => c.ref)).toEqual([3, 2, 1].map((n) => sha(n).slice(0, 12)));
    expect(r.cambios[1]).toMatchObject({ firmo: "cuenta-uno", salio_de: "propuesta #7 de GitHub", en_produccion_desde: "2026-12-06T15:00:00.000Z" });
    expect(r.hasta_donde_llega.alfa).toContain("Completo: 4 cambios");
    expect(r.hasta_donde_llega.beta).toContain("Sin repositorio");
    const f = await usar(deps, llave, "historial_de_pieza", { archivo: "addons/mod_nuevo/lista.py" });
    expect(f.cambios).toHaveLength(2);
    expect((await usar(deps, llave, "historial_de_pieza", {})).esError).toBe(true);
    expect((await usar(deps, llave, "historial_de_pieza", { pieza: "mod_que_no_hay" })).que_significa).toContain("Mira hasta_donde_llega");
    expect((await usar(deps, llave, "antes_de_empezar", { pieza: "mod_nuevo" })).ultimos_cambios_en_los_repositorios).toHaveLength(3);
  });

  it("por qué se hizo: trae la explicación limpia, los archivos y la propuesta; y si GitHub no contesta lo dice", async () => {
    const { g, deps, llave } = await conHistoria();
    const r = await usar(deps, llave, "ver_cambio", { sistema: "alfa", commit: sha(2).slice(0, 40) });
    expect(r.explicacion.texto_del_repositorio).toContain("filtraba por fecha");
    expect(JSON.stringify(r)).not.toContain("6123");
    expect(r.archivos_por_pieza).toEqual({ mod_viejo: ["addons/mod_viejo/lista.py (cambiado)"] });
    expect(r.propuesta.ref).toBe("#7 de GitHub");
    expect((await usar(deps, llave, "ver_cambio", { sistema: "alfa", commit: "a0000000" })).no_se_hizo ?? "").toContain("más de un commit");
    expect((await usar(deps, llave, "ver_cambio", { sistema: "alfa", commit: "fffffff" })).no_se_hizo).toContain("no conoce");
    g.paciencia = 0;
    expect((await usar(deps, llave, "ver_cambio", { sistema: "alfa", commit: sha(2) })).explicacion.no_se_pudo).toContain("GitHub pidió esperar");
  });

  it("un agente que pide muchas explicaciones no deja al dueño sin leer", async () => {
    const { g, deps, llave } = await conHistoria();
    const sinLlave = { ...deps, llaveGithub: undefined };
    for (let i = 0; i < 8; i++) await usar(sinLlave, llave, "ver_cambio", { sistema: "alfa", commit: sha(2) });
    const antes = g.pedidos.length;
    expect((await usar(sinLlave, llave, "ver_cambio", { sistema: "alfa", commit: sha(2) })).explicacion.no_se_pudo).toContain("tope");
    expect(g.pedidos).toHaveLength(antes);
    expect((await panel(sinLlave, `/cambio?sistema=alfa&commit=${sha(2)}`)).t).toContain("filtraba por fecha");
  });

  it("una explicación larga viene por partes y sin perder nada", async () => {
    const g = new Github();
    const largo = `Título\n\n${Array.from({ length: 900 }, (_, i) => `línea ${i}`).join("\n")}\nFIN`;
    g.agregar(1, { mensaje: largo });
    const deps = await preparar(g);
    await cargar(deps, g);
    const llave = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "lee" }, AHORA)).llave;
    let junto = "";
    for (let parte = 1; ; parte++) {
      const { explicacion: e } = await usar(deps, llave, "ver_cambio", { sistema: "alfa", commit: sha(1), parte });
      junto += e.texto_del_repositorio;
      if (!e.hay_mas) break;
    }
    expect(junto).toBe(largo);
  });

  it("qué había en vivo un día: en hora de Panamá, sin contar el que falló ni el de pruebas", async () => {
    const { deps, llave } = await conHistoria();
    const dia = (d: string) => usar(deps, llave, "que_habia_en_vivo", { sistema: "alfa", dia: d });
    // El despliegue de las 02:00 universal del 11 fue la noche del 10 en Panamá.
    const diez = await dia("2026-12-10");
    expect(diez.al_empezar_el_dia.commit).toBe(sha(2).slice(0, 12));
    expect(diez.salieron_ese_dia.map((x: any) => x.commit)).toEqual([sha(3).slice(0, 12)]);
    expect((await dia("2026-12-11")).al_empezar_el_dia.commit).toBe(sha(3).slice(0, 12));
    expect((await dia("2026-12-02")).al_empezar_el_dia).toContain("no tiene");
    expect((await dia("2026-13-40")).esError).toBe(true);
    expect((await dia("2099-01-01")).no_se_hizo).toContain("todavía no llega");
  });

  it("quién lo hizo primero: el más viejo que se parece, sin atribuir a uno lo que venía en la copia", async () => {
    const { g, deps, llave } = await conHistoria();
    await ponerRepo(deps, "beta");
    const otro = new Github();
    otro.rama = [...g.rama.slice(2)];
    otro.agregar(70, { sha: sha(70, "b"), mensaje: "Trae las entregas del chofer cuando cambia la ruta", fecha: "2026-12-15T10:00:00Z" });
    await cargar(deps, otro, TODO, "beta");
    const r = await usar(deps, llave, "quien_lo_hizo_primero", { que: "chofer entregas ruta" });
    const [uno, dos] = r.candidatos;
    expect([uno.sistema, dos.sistema].sort()).toEqual(["alfa", "beta"]);
    expect(uno.cambios[0].es_el_mismo_en).toContain("misma copia");
    expect(r.que_significa).toContain("Por comprobar");
    expect((await usar(deps, llave, "quien_lo_hizo_primero", { que: "choferes, entrega" })).candidatos).toHaveLength(2);
    expect((await usar(deps, llave, "quien_lo_hizo_primero", { que: "el de la" })).esError).toBe(true);
    expect((await usar(deps, llave, "quien_lo_hizo_primero", { que: "impresora fiscal térmica" })).candidatos).toEqual([]);
  });

  it("la bitácora se pide por fechas y por páginas, y busca sin importar los acentos", async () => {
    const { deps, llave } = await conHistoria();
    const r = await usar(deps, llave, "ver_bitacora", { clase: "commit", desde: "2026-12-05", hasta: "2026-12-10", limite: 1 });
    expect(r).toMatchObject({ hay_mas: true, siguiente_pagina: 2 });
    const dos = await usar(deps, llave, "ver_bitacora", { clase: "commit", desde: "2026-12-05", hasta: "2026-12-10", limite: 1, pagina: 2 });
    expect([r.bitacora[0].ref, dos.bitacora[0].ref]).toEqual([sha(3).slice(0, 12), sha(2).slice(0, 12)]);
    expect((await usar(deps, llave, "ver_bitacora", { q: "MODULO" })).bitacora).toHaveLength(1);
    expect((await usar(deps, llave, "ver_bitacora", { desde: "2026-12-10", hasta: "2026-12-01" })).esError).toBe(true);
  });
});

describe("la pantalla Historial", () => {
  it("enseña los cambios, la pieza, el día y avisa si falta por leer", async () => {
    const { deps } = await conHistoria();
    const todo = (await panel(deps, "/historial")).t;
    expect(todo).toContain("Entregas: el chofer ve sus entregas al cambiar la ruta</a>");
    expect(todo).toContain("En vivo desde el 6 dic");
    // Beta no tiene repositorio: no le falta nada por leer.
    expect(todo).not.toContain("Falta historial por leer");
    await ponerRepo(deps, "beta");
    expect((await panel(deps, "/historial")).t).toContain("Falta historial por leer de Beta");
    const pieza = (await panel(deps, "/historial?pieza=mod_nuevo")).t;
    expect(pieza).toContain("mod_viejo");
    expect(pieza).toContain("Quién fue primero");
    expect(pieza).not.toContain("Todavía sin salir");
    expect((await panel(deps, "/historial?de=alfa&dia=2026-12-10")).t).toContain("Cambia de nombre el módulo");
    const mal = await panel(deps, "/historial?desde=ayer&q=%3Cscript%3E");
    expect(mal.estado).toBe(400);
    expect(mal.t).toContain("año-mes-día");
    expect(mal.t).not.toContain("<script>");
  });

  it("un cambio dice por qué se hizo y qué tocó; uno que no existe, no", async () => {
    const { deps } = await conHistoria();
    const { t } = await panel(deps, `/cambio?sistema=alfa&commit=${sha(2)}`);
    expect(t).toContain("Porque la lista filtraba por fecha.");
    expect(t).not.toContain("6123");
    expect(t).not.toContain("Co-Authored-By");
    expect(t).toContain("addons/mod_viejo/lista.py");
    expect((await panel(deps, "/cambio?sistema=alfa&commit=ffffffff")).estado).toBe(404);
    expect((await panel(deps, "/cambio?sistema=nadie&commit=ffffffff")).estado).toBe(404);
  });
});

it("piezas, días y fechas", () => {
  expect(["addons/mod_a/x/y.py", "edge/src/a.ts", "README.md", "addons/suelto.txt"].map(piezaDe)).toEqual(["mod_a", "edge", "(raíz)", "addons"]);
  expect(limitesDelDia("2026-12-20")).toEqual({ desde: "2026-12-20T05:00:00.000Z", hasta: "2026-12-21T05:00:00.000Z" });
  expect(fechaCorta("2026-12-20T03:00:00Z", AHORA)).toBe("19 dic");
});
