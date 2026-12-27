import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { lector } from "../src/repos";
import { duracion } from "../src/paginas_ramas";
import { fallasDePruebas, leerEstables, repartir, resumenDePruebas, type Rama } from "../src/ramas";
import { estadoParaSesion, MAX_POR_LISTA, queSigue } from "../src/estado_ramas";
import { RUTA_DE_COPIAR } from "../src/guion_copiar";
import { revisarRamas } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba, pensadorDePrueba } from "./datos";
import { Alfred, MAX_RESUMEN } from "../src/alfred";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
const sha = (n: number): string => n.toString(16).padStart(40, "b");
const hace = (dias: number): string => new Date(AHORA.getTime() - dias * 86400000).toISOString();

interface R { sha: string; titulo?: string; dias?: number; adelante?: number; archivos?: string[]; pruebas?: Array<[string, string | null]> }
interface P { number: number; rama: string; sha: string; estado: "open" | "closed"; unida?: boolean; borrador?: boolean; choca?: boolean; contiene?: string[]; base?: string }
/** Un GitHub de mentira con ramas. */
class Github {
  principal = "main";
  ramas: Record<string, R> = { main: { sha: sha(1) } };
  pulls: P[] = [];
  archivo: string | null = null;
  etiquetas: Array<{ name: string; sha: string }> = [];
  otros: string[] = [];
  pedidos: string[] = [];
  paciencia = Infinity;
  /** Los archivos de la punta de la principal, con la huella de su contenido. `null`: GitHub no los da enteros. */
  arbol: Record<string, string> | null = {};
  /** La huella de un archivo en una rama («sha de la rama:archivo» → huella), cuando hace falta que sea igual a la de la principal. */
  huellas: Record<string, string> = {};
  private pull = (p: P) => ({ number: p.number, title: `Propuesta ${p.number}`, state: p.estado, draft: !!p.borrador, merged_at: p.unida ? hace(3) : null, updated_at: hace(1), base: { ref: p.base ?? this.principal }, head: { ref: p.rama, sha: p.sha }, mergeable_state: p.choca ? "dirty" : "clean" });
  traer = (async (u: any) => {
    const url = new URL(String(u));
    const ruta = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?/, "");
    this.pedidos.push(ruta + url.search);
    if (this.pedidos.length > this.paciencia) return new Response("{}", { status: 403 });
    const q = url.searchParams;
    const deSha = (s: string) => Object.values(this.ramas).find((r) => r.sha === s);
    if (ruta === "") return Response.json({ default_branch: this.principal });
    if (ruta === "branches") return Response.json(Object.entries(this.ramas).map(([name, r]) => ({ name, commit: { sha: r.sha } })));
    if (ruta === "tags") return Response.json(this.etiquetas.map((t) => ({ name: t.name, commit: { sha: t.sha } })));
    if (ruta.startsWith("contents/")) return this.archivo === null ? new Response("{}", { status: 404 }) : Response.json({ content: Buffer.from(this.archivo).toString("base64").replace(/(.{60})/g, "$1\n") });
    if (ruta === "commits") {
      const s = q.get("sha")!;
      const r = deSha(s);
      if (!r && !this.otros.includes(s)) return new Response("{}", { status: 404 });
      return Response.json([{ sha: s, parents: [], author: { login: "firma" }, commit: { message: r?.titulo ?? "Un cambio", committer: { date: hace(r?.dias ?? 0) } } }]);
    }
    if (ruta.startsWith("compare/")) {
      const r = deSha(ruta.split("...")[1])!;
      // La huella de cada archivo en la rama: su nombre y la punta de la rama, salvo que la prueba diga otra.
      return Response.json({ ahead_by: r.adelante ?? 3, behind_by: 1, ...(q.get("page") ? {} : { files: (r.archivos ?? ["src/a.ts"]).map((filename) => ({ filename, status: "modified", sha: this.huellas[`${r.sha}:${filename}`] ?? `${r.sha}:${filename}` })) }) });
    }
    if (ruta.startsWith("git/trees/")) return this.arbol === null ? Response.json({ truncated: true, tree: [] }) : Response.json({ truncated: false, tree: Object.entries(this.arbol).map(([path, sha]) => ({ path, sha, type: "blob" })) });
    let m = /^commits\/(\w+)\/pulls$/.exec(ruta);
    if (m) return Response.json(this.pulls.filter((p) => p.sha === m![1] || p.contiene?.includes(m![1])).map(this.pull));
    m = /^commits\/(\w+)\/check-runs$/.exec(ruta);
    if (m) return Response.json({ check_runs: (deSha(m[1])?.pruebas ?? []).map(([status, conclusion]) => ({ status, conclusion })) });
    m = /^pulls\/(\d+)$/.exec(ruta);
    if (m) return Response.json(this.pull(this.pulls.find((p) => p.number === Number(m![1]))!));
    if (ruta === "pulls") return Response.json(this.pulls.filter((p) => `cuenta:${p.rama}` === q.get("head")).map(this.pull));
    return new Response("{}", { status: 500 });
  }) as unknown as typeof fetch;
}

async function preparar(g: Github): Promise<D> {
  const deps = depsDePrueba({ traer: g.traer, llaveGithub: "x" });
  await deps.registro.cargar(AHORA);
  const s = deps.registro.activos.find((x) => x.id === "alfa")!;
  await deps.registro.editar("alfa", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
  return deps;
}
const leer = (deps: D, g: Github, tope = 40, ahora = AHORA) => deps.ramas.leer("alfa", "cuenta/alfa", lector("cuenta/alfa", g.traer, "x"), tope, ahora);
const ramas = async (deps: D): Promise<Record<string, Rama>> => Object.fromEntries((await deps.ramas.de(["alfa"]))[0].ramas.map((r) => [r.nombre, r]));
async function panel(deps: D, ruta: string): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(BASE + ruta, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}

/** Un repositorio con una rama de cada clase. */
function deTodo(): Github {
  const g = new Github();
  g.ramas = {
    main: { sha: sha(1) },
    "vieja/entro-entera": { sha: sha(2), adelante: 0, dias: 40 },
    "vieja/aplastada": { sha: sha(3), adelante: 240, dias: 9 },
    "vieja/dentro-de-otra": { sha: sha(4), adelante: 45, dias: 9 },
    "tarea/espera": { sha: sha(5), titulo: "Un cambio", pruebas: [["completed", "success"]] },
    "tarea/borrador": { sha: sha(6), pruebas: [["completed", "success"], ["completed", "failure"]] },
    "tarea/siguio": { sha: sha(7), titulo: "Algo después", dias: 1, archivos: ["docs/a.md", "LEEME.md"] },
    "tarea/solo-al-dia": { sha: sha(8), adelante: 3, archivos: [] },
    "tarea/suelta": { sha: sha(9), titulo: "Cosa sin proponer", dias: 2 },
    "tarea/olvidada": { sha: sha(10), titulo: "Cosa olvidada", dias: 20 },
    "tarea/descartada": { sha: sha(11), dias: 5 },
    "estable-2026-10-01": { sha: sha(12), dias: 60 },
    "dependabot/npm/x": { sha: sha(13) },
  };
  g.pulls = [
    { number: 30, rama: "vieja/aplastada", sha: sha(3), estado: "closed", unida: true },
    { number: 31, rama: "tarea/grande", sha: sha(90), estado: "closed", unida: true, contiene: [sha(4)] },
    { number: 32, rama: "tarea/espera", sha: sha(5), estado: "open", choca: true },
    { number: 33, rama: "tarea/borrador", sha: sha(6), estado: "open", borrador: true },
    { number: 34, rama: "tarea/siguio", sha: sha(91), estado: "closed", unida: true },
    { number: 35, rama: "tarea/solo-al-dia", sha: sha(92), estado: "closed", unida: true },
    { number: 36, rama: "tarea/descartada", sha: sha(11), estado: "closed" },
    { number: 37, rama: "dependabot/npm/x", sha: sha(13), estado: "open" },
    // Unida a otra rama, no a la principal: no cuenta como que ya entró.
    { number: 38, rama: "tarea/suelta", sha: sha(9), estado: "closed", unida: true, base: "otra" },
  ];
  return g;
}

describe("qué pasó con cada rama", () => {
  it("sabe cuáles entraron aunque GitHub las siga contando «adelante», y cuáles no", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g);
    const r = await ramas(deps);
    expect(Object.fromEntries(Object.entries(r).map(([n, x]) => [n, `${x.estado} ${x.propuesta}`.trim()]))).toEqual({
      "vieja/entro-entera": "unida", "vieja/aplastada": "unida 30", "vieja/dentro-de-otra": "unida 31", "tarea/espera": "espera 32", "tarea/borrador": "espera 33", "tarea/siguio": "siguio 34",
      "tarea/solo-al-dia": "unida 35", "tarea/suelta": "suelta", "tarea/olvidada": "suelta", "tarea/descartada": "cerrada 36", "estable-2026-10-01": "estable", "dependabot/npm/x": "espera 37",
    });
    expect(r["tarea/espera"]).toMatchObject({ titulo: "Propuesta 32", choca: 1, pruebas: "bien" });
    expect(r["tarea/borrador"]).toMatchObject({ borrador: 1, pruebas: "mal" });
    expect(r["tarea/siguio"]).toMatchObject({ archivos: 2, notas: 1 });
    const partes = repartir(Object.values(r), AHORA);
    expect(partes.quietas.map((x) => x.nombre)).toEqual(["tarea/olvidada"]);
    expect(partes.robot.map((x) => x.nombre)).toEqual(["dependabot/npm/x"]);
  });

  it("comprueba el CONTENIDO contra la principal: si lo que cambia ya está igual allá, no hay trabajo pendiente", async () => {
    const g = new Github();
    g.ramas = {
      main: { sha: sha(1) },
      // Su trabajo entró por otro pull request: sin el suyo, se ve «adelante» y suelta.
      "vieja/entro-por-otro-lado": { sha: sha(2), dias: 12, archivos: ["src/a.ts", "src/b.ts"] },
      // Lo mismo, pero con su pull request todavía abierto, y chocando.
      "vieja/abierta-y-ya-entro": { sha: sha(3), dias: 12, archivos: ["src/c.ts"], pruebas: [["completed", "failure"]] },
      // Uno de sus dos archivos todavía es distinto en la principal: sigue teniendo trabajo.
      "tarea/falta-un-archivo": { sha: sha(4), dias: 2, archivos: ["src/a.ts", "src/d.ts"] },
    };
    g.pulls = [{ number: 41, rama: "vieja/abierta-y-ya-entro", sha: sha(3), estado: "open", choca: true }];
    g.arbol = { "src/a.ts": "huella-a", "src/b.ts": "huella-b", "src/c.ts": "huella-c", "src/d.ts": "otra-cosa" };
    g.huellas = { [`${sha(2)}:src/a.ts`]: "huella-a", [`${sha(2)}:src/b.ts`]: "huella-b", [`${sha(3)}:src/c.ts`]: "huella-c", [`${sha(4)}:src/a.ts`]: "huella-a", [`${sha(4)}:src/d.ts`]: "huella-d" };
    const deps = await preparar(g);
    await leer(deps, g);
    const r = await ramas(deps);
    expect(r["vieja/entro-por-otro-lado"]).toMatchObject({ estado: "unida", ya_entro: 1 });
    expect(r["vieja/abierta-y-ya-entro"]).toMatchObject({ estado: "espera", propuesta: "41", choca: 1, ya_entro: 1 });
    expect(r["tarea/falta-un-archivo"]).toMatchObject({ estado: "suelta", ya_entro: 0 });
    // Los archivos de la principal se piden una sola vez por lectura, no una por rama.
    expect(g.pedidos.filter((x) => x.startsWith("git/trees/"))).toHaveLength(1);
    expect(queSigue(r["vieja/abierta-y-ya-entro"], AHORA)).toContain("su contenido ya está igual en la principal");
    // Si la principal cambia ese archivo después, deja de darse por entrada.
    g.arbol["src/c.ts"] = "cambio-nuevo";
    g.ramas.main = { sha: sha(20) };
    await leer(deps, g, 40, new Date(AHORA.getTime() + 3600000));
    expect((await ramas(deps))["vieja/abierta-y-ya-entro"]).toMatchObject({ estado: "espera", ya_entro: 0 });
  });

  it("si GitHub no da enteros los archivos de la principal, no se afirma que entró", async () => {
    const g = new Github();
    g.ramas = { main: { sha: sha(1) }, "tarea/x": { sha: sha(2), archivos: ["src/a.ts"] } };
    g.arbol = null;
    const deps = await preparar(g);
    await leer(deps, g);
    expect((await ramas(deps))["tarea/x"]).toMatchObject({ estado: "suelta", ya_entro: 0 });
  });

  it("una que va dentro del pull request de otra se dice, y no se queda con su título", async () => {
    const g = new Github();
    g.ramas["tarea/parte"] = { sha: sha(2), titulo: "La parte" };
    g.pulls = [{ number: 5, rama: "tarea/todo", sha: sha(9), estado: "open", contiene: [sha(2)] }];
    const deps = await preparar(g);
    await leer(deps, g);
    expect((await ramas(deps))["tarea/parte"]).toMatchObject({ estado: "espera", dentro: 1, titulo: "La parte", propuesta: "5" });
  });

  it("la principal no se da por hecho que se llama main, y no sale como una rama más", async () => {
    const g = new Github();
    g.principal = "tronco/base";
    g.ramas = { "tronco/base": { sha: sha(1) }, main: { sha: sha(2) } };
    const deps = await preparar(g);
    await leer(deps, g);
    expect(Object.keys(await ramas(deps))).toEqual(["main"]);
    expect((await deps.ramas.de(["alfa"]))[0].principal).toBe("tronco/base");
  });
});

describe("la lectura de cada hora", () => {
  it("por una rama ya unida no vuelve a preguntar; si le agregan algo, sí", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g);
    g.pedidos = [];
    await leer(deps, g);
    expect(g.pedidos.filter((p) => p.includes(sha(3)) || p.includes(sha(2)) || p.includes(sha(12)))).toEqual([]);
    g.ramas["vieja/aplastada"].sha = sha(50);
    await leer(deps, g);
    expect((await ramas(deps))["vieja/aplastada"]).toMatchObject({ estado: "siguio", propuesta: "30" });
    // Y cuando esa también entra, se nota sin que la rama se mueva.
    g.pulls.push({ number: 60, rama: "vieja/aplastada", sha: sha(50), estado: "closed", unida: true });
    await leer(deps, g);
    expect((await ramas(deps))["vieja/aplastada"]).toMatchObject({ estado: "unida", propuesta: "60" });
  });

  it("mira pocas a la vez y termina en las próximas; mientras, dice cuántas faltan", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g, 5);
    expect(await panel(deps, "/ramas?sistema=alfa")).toContain("Faltan 7 ramas por mirar");
    await leer(deps, g, 5);
    await leer(deps, g, 5);
    expect(repartir(Object.values(await ramas(deps)), AHORA).porMirar).toEqual([]);
  });

  it("si GitHub corta a la mitad, lo que ya se miró queda, y la pantalla dice que la lectura falló", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    g.paciencia = 34;
    await revisarRamas(deps);
    const r = Object.values(await ramas(deps));
    expect(r).toHaveLength(12);
    expect(r.some((x) => x.estado !== "por_mirar")).toBe(true);
    await deps.registro.cargar(AHORA);
    expect(await panel(deps, "/ramas")).toContain("La última lectura falló");
  });

  it("la que se borró en GitHub deja de salir, y sin cambios no se escribe nada de las ramas", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g);
    delete g.ramas["tarea/olvidada"];
    await leer(deps, g);
    expect((await ramas(deps))["tarea/olvidada"]).toBeUndefined();
    expect(Object.keys(await ramas(deps))).toHaveLength(11);
  });

  it("si le cambian el repositorio al negocio, lo del anterior se va", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g);
    const s = deps.registro.activos.find((x) => x.id === "alfa")!;
    await deps.registro.editar("alfa", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/nuevo" }, "Dueño", AHORA);
    expect((await deps.ramas.de(["alfa"]))[0]).toMatchObject({ principal: "", leido: "", ramas: [], estables: [] });
    // Una lectura que venía de antes ya no escribe.
    await leer(deps, g);
    expect(await ramas(deps)).toEqual({});
  });
});

describe("las versiones estables", () => {
  const LISTA = JSON.stringify({
    "estable-1": { desde: "2026-10-16 07:27 UTC (Desplegar 9)", que_trae: "Lo primero", app_version: sha(70) }, "estable-2": { desde: "2026-11-05 21:45 UTC", que_trae: "Lo segundo, con <b>eñe</b>", app_version: sha(71) },
    pendiente: { desde: "PENDIENTE", que_trae: "PENDIENTE", app_version: "PENDIENTE" },
  });

  it("las que vinieron en la copia de otro negocio no se ofrecen para volver", async () => {
    const g = new Github();
    g.archivo = LISTA;
    g.otros = [sha(71)];
    const deps = await preparar(g);
    await leer(deps, g);
    const [{ estables }] = await deps.ramas.de(["alfa"]);
    expect(estables.map((e) => [e.nombre, e.fecha, e.propia])).toEqual([["estable-2", "2026-11-05", 1], ["estable-1", "2026-10-16", 0]]);
    const t = await panel(deps, "/ramas");
    expect(t).toContain("Estable 2");
    expect(t).toContain("Lo segundo, con &lt;b&gt;eñe&lt;/b&gt;");
    expect(t).not.toContain("Estable 1");
    expect(t).toContain("Su lista trae 1 versión de otro negocio");
  });

  it("una etiqueta «estable» cuenta aunque no esté en la lista; un «PENDIENTE» o un archivo roto, no", async () => {
    expect(leerEstables("no es json")).toEqual([]);
    expect(leerEstables("[1]")).toEqual([]);
    expect(leerEstables(LISTA)).toHaveLength(2);
    const g = new Github();
    g.etiquetas = [{ name: "estable-5", sha: sha(80) }, { name: "v1", sha: sha(81) }];
    g.otros = [sha(80)];
    const deps = await preparar(g);
    await leer(deps, g);
    expect((await deps.ramas.de(["alfa"]))[0].estables.map((e) => e.nombre)).toEqual(["estable-5"]);
  });

  it("dice cuánto estuvo en vivo cada versión, y volver a sacar la misma no cuenta como otra", async () => {
    const deps = await preparar(new Github());
    const sale = (id: number, commit: string, dias: number, estado = "bien", titulo = "production") => ({ clase: "despliegue" as const, ref: String(id), titulo, estado, commit_ref: commit, cuando: hace(dias), autor: "", propuesta: "", padres: "" });
    await deps.repos.guardar("alfa", "cuenta/alfa", [sale(1, sha(1), 10), sale(2, sha(2), 6), sale(3, sha(2), 5), sale(4, sha(3), 4, "fallo"), sale(5, sha(4), 3, "bien", "staging"), sale(6, sha(5), 1)], AHORA.toISOString());
    expect((await deps.ramas.salidas("alfa")).map((s) => [s.commit, s.desde, s.hasta])).toEqual([[sha(5), hace(1), ""], [sha(2), hace(6), hace(1)], [sha(1), hace(10), hace(6)]]);
    expect([duracion(hace(6), hace(1)), duracion(hace(1), hace(0.9)), duracion(hace(1), hace(0.99))]).toEqual(["5 días", "2 horas", "14 minutos"]);
  });
});

it("las pruebas de una rama se resumen en una palabra", () => {
  const con = (...c: Array<[string, string | null]>) => resumenDePruebas({ check_runs: c.map(([status, conclusion]) => ({ status, conclusion })) });
  expect([con(), con(["completed", "skipped"]), con(["completed", "success"], ["completed", "skipped"]), con(["in_progress", null], ["completed", "success"]), con(["in_progress", null], ["completed", "failure"]), resumenDePruebas(undefined)]).toEqual(["", "", "bien", "corren", "mal", ""]);
});

describe("la pantalla y la herramienta", () => {
  it("la pantalla lo cuenta sin palabras de programador y no ofrece borrar ni unir", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    await leer(deps, g);
    const t = await panel(deps, "/ramas?sistema=alfa");
    for (const x of ['<span class="cuenta">6 sin unir</span>', "<b>1</b> quieta", "<b>4</b> ya unidas", "<b>4 de 12</b> ya se unieron (33 %)", "Choca con la principal", "Sus pruebas fallan", "Solo cambia documentos", "De mantenimiento", "no une ni borra"]) expect(t, x).toContain(x);
    // Lo único que se manda desde aquí es «Leer ahora», que vuelve a mirar GitHub: nada une ni borra una rama.
    expect([...t.matchAll(/action="([^"]*)"/g)].map((x) => x[1]).filter((a) => a.includes("ramas"))).toEqual(["/ramas/leer"]);
    expect(await panel(deps, "/versiones")).toContain('<a href="/ramas?sistema=alfa">6 ramas sin unir</a>');
    expect(await panel(deps, "/ramas?sistema=no-existe")).toContain("sin unir");
  });

  it("sin nada leído lo dice, en vez de decir que no hay ramas", async () => {
    const deps = await preparar(new Github());
    expect(await panel(deps, "/ramas")).toContain("Todavía no se han leído sus ramas");
    expect(await panel(depsDePrueba(), "/ramas")).toContain("Ningún negocio tiene su repositorio puesto");
  });

  it("los agentes la tienen, con la nota primero y lo de otros rotulado", async () => {
    const g = deTodo();
    const deps = await preparar(g);
    const { llave } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const usar = async (args: Record<string, unknown>): Promise<any> => {
      const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ver_ramas", arguments: args } }) }), deps);
      return JSON.parse(((await r.json()) as any).result.content[0].text);
    };
    expect((await usar({})).ojo).toContain("Todavía no se han leído");
    await leer(deps, g);
    const r = await usar({});
    expect(Object.keys(r)[0]).toBe("nota");
    expect(r.esperan_unirse.map((x: any) => x.rama).sort()).toEqual(["dependabot/npm/x", "tarea/borrador", "tarea/espera"]);
    expect(r.quietas).toEqual([expect.objectContaining({ rama: "tarea/olvidada", texto_del_repositorio: "Cosa olvidada" })]);
    expect(r.ya_unidas).toBe(4);
    expect((await usar({ ver: "todas" })).ya_unidas).toHaveLength(4);
    expect(JSON.stringify(await usar({ ver: "otra" }))).toContain("sin_unir, todas");
    expect(JSON.stringify(await usar({ sistema: "beta" }))).toContain("no tiene repositorio puesto");
  });
});

describe("el estado para una sesión nueva", () => {
  const conFallas = (): Github => {
    const g = deTodo();
    // GitHub da el nombre de cada prueba: con eso se dice cuál falló.
    const base = g.traer;
    g.traer = (async (u: any) => {
      const r = await base(u);
      if (!/check-runs/.test(String(u))) return r;
      const dato = (await r.json()) as { check_runs: Array<Record<string, unknown>> };
      return Response.json({ check_runs: dato.check_runs.map((c, i) => ({ ...c, name: c.conclusion === "failure" ? "pruebas del panel" : `otra ${i}` })) });
    }) as unknown as typeof fetch;
    return g;
  };

  it("guarda cuáles pruebas fallan, y dice cuántas más si no caben", async () => {
    const g = conFallas();
    const deps = await preparar(g);
    await leer(deps, g);
    expect((await ramas(deps))["tarea/borrador"]).toMatchObject({ pruebas: "mal", falla: "pruebas del panel" });
    expect((await ramas(deps))["tarea/espera"].falla).toBe("");
    const muchas = { check_runs: Array.from({ length: 8 }, (_, i) => ({ status: "completed", conclusion: "failure", name: `prueba ${i}` })) };
    expect(fallasDePruebas(muchas)).toBe("prueba 0, prueba 1, prueba 2, prueba 3, prueba 4 y 3 más");
    expect(fallasDePruebas({ check_runs: [{ status: "completed", conclusion: "success", name: "bien" }] })).toBe("");
  });

  it("la pantalla trae el texto entero, el botón de copiar y su guion; las demás siguen sin guion", async () => {
    const g = conFallas();
    const deps = await preparar(g);
    await leer(deps, g);
    const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const galleta = e.headers.get("Set-Cookie")!.split(";")[0];
    const r = await atender(new Request(`${BASE}/ramas/estado?sistema=alfa`, { headers: { Cookie: galleta } }), deps);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
    const pagina = await r.text();
    expect(pagina).toContain(`<script src="${RUTA_DE_COPIAR}" defer></script>`);
    expect(pagina).toContain('data-copia="estado-texto"');
    const texto = /<textarea id="estado-texto"[^>]*>([\s\S]*?)<\/textarea>/.exec(pagina)![1];
    expect(texto).toContain("Vas a continuar el trabajo del repositorio cuenta/alfa");
    expect(texto).toContain("No unas nada a la principal ni despliegues a producción sin el «sí» de la persona dueña");
    expect(texto).toContain("ESPERAN UNIRSE: tienen pull request abierto (2)");
    expect(texto).toContain("pull request #33 · https://github.com/cuenta/alfa/pull/33");
    expect(texto).toContain("Pruebas: FALLAN (pruebas del panel).");
    expect(texto).toContain("CHOCA con la principal.");
    expect(texto).toContain("Qué sigue: ponerla al día con la principal y resolver el choque");
    expect(texto).toContain("SE QUEDARON QUIETAS");
    expect(texto).toContain("Rama tarea/olvidada");
    // Lo ya unido no es trabajo pendiente: no va.
    expect(texto).not.toContain("vieja/aplastada");
    const guion = await atender(new Request(BASE + RUTA_DE_COPIAR), deps);
    expect(guion.headers.get("Content-Type")).toContain("text/javascript");
    expect(await guion.text()).toContain("navigator.clipboard.writeText");
    const lista = await atender(new Request(`${BASE}/ramas?sistema=alfa`, { headers: { Cookie: galleta } }), deps);
    expect(lista.headers.get("Content-Security-Policy")).not.toContain("script-src");
    const cuerpo = await lista.text();
    expect(cuerpo).toContain('href="/ramas/estado?sistema=alfa"');
    expect(cuerpo).toContain("Sus pruebas fallan (pruebas del panel)");
    expect(cuerpo).not.toContain("<script");
  });

  it("cuenta lo frenado por una decisión y los temas abiertos, entre comillas, y corta diciendo cuántas faltan", () => {
    const rama = (n: number, r: Partial<Rama> = {}): Rama => ({ sistema: "alfa", nombre: `tarea/${n}`, sha: sha(n), titulo: `Cosa ${n}`, autor: "", cuando: hace(1), estado: "suelta", propuesta: "", dentro: 0, borrador: 0, pruebas: "", falla: "", choca: 0, archivos: 2, notas: 0, ya_entro: 0, responsable: "", responsable_por: "", responsable_desde: "", responsable_antes: "", ...r });
    const texto = estadoParaSesion({
      sistema: { id: "alfa", nombre: "Alfa", repo: "cuenta/alfa" },
      ramas: { sistema: "alfa", principal: "main", leido: hace(0), ramas: Array.from({ length: MAX_POR_LISTA + 3 }, (_, i) => rama(i + 20)), estables: [] },
      salidas: [{ commit: sha(1), titulo: "Lo de ahora", desde: hace(2), hasta: "" }],
      propuestas: [
        { id: 7, titulo: "Subir el arreglo del arranque", autor: "Ana", autor_sistema: "alfa", estado: "espera", creado: hace(1) } as any,
        { id: 8, titulo: "Limpiar ramas viejas", autor: "Ana", autor_sistema: "alfa", estado: "si", alcance: "unir", salio: "", creado: hace(3) } as any,
      ],
      temas: [{ id: 4, titulo: "El arranque falla en frío", estado: "tomado", tomado_por: "Ana", resuelto_por: "", actualizado: hace(1) } as any],
      entra: () => true,
      ahora: AHORA,
    });
    expect(texto).toContain(`CON TRABAJO SIN PROPONER: nadie abrió su pull request (${MAX_POR_LISTA + 3})`);
    expect(texto).toContain("Hay 3 más que no caben aquí: https://github.com/cuenta/alfa/branches");
    expect(texto).toContain("En producción: commit bbbbbbbbbb «Lo de ahora»");
    expect(texto).toContain("FRENADO POR UNA DECISIÓN: la persona dueña todavía no contesta (1)");
    expect(texto).toContain("Propuesta 7 de Ana: «Subir el arreglo del arranque»");
    expect(texto).toContain("Propuesta 8 de Ana: «Limpiar ramas viejas». El «sí» llega hasta: unir. Nadie ha informado el resultado.");
    expect(texto).toContain("Tema 4: «El arranque falla en frío». Lo tiene Ana.");
    expect(queSigue(rama(1, { estado: "espera", propuesta: "5", pruebas: "bien" }), AHORA)).toContain("pedir a la persona dueña el «sí»");
    expect(queSigue(rama(1, { estado: "espera", propuesta: "5", pruebas: "mal", falla: "x" }), AHORA)).toContain("no saltarse la prueba");
    const vacio = estadoParaSesion({ sistema: { id: "alfa", nombre: "Alfa", repo: "cuenta/alfa" }, ramas: { sistema: "alfa", principal: "main", leido: hace(0), ramas: [], estables: [] }, salidas: [], propuestas: [], temas: [], entra: () => true, ahora: AHORA });
    expect(vacio).toContain("No hay trabajo sin unir: todo está en la principal.");
  });

  it("«Leer ahora» lo hace solo quien manda, vuelve a GitHub al momento y no deja repetirlo enseguida", async () => {
    const g = deTodo();
    const reloj = { t: AHORA.getTime() };
    const deps = depsDePrueba({ traer: g.traer, llaveGithub: "x", ahora: () => new Date(reloj.t) });
    await deps.registro.cargar(AHORA);
    const s = deps.registro.activos.find((x) => x.id === "alfa")!;
    await deps.registro.editar("alfa", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
    const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const galleta = e.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
    const tocar = (cuerpo: string) => atender(new Request(`${BASE}/ramas/leer`, { method: "POST", headers: { Origin: BASE, Cookie: galleta, "Content-Type": "application/x-www-form-urlencoded" }, body: cuerpo }), deps);
    const uno = await tocar("sistema=alfa&vuelve=estado");
    expect(uno.status).toBe(303);
    expect(uno.headers.get("Location")).toBe("/ramas/estado?sistema=alfa");
    expect((await ramas(deps))["tarea/espera"]).toMatchObject({ estado: "espera", choca: 1 });
    const pedidos = g.pedidos.length;
    const dos = await tocar("sistema=alfa");
    expect(dos.status).toBe(400);
    expect(await dos.text()).toContain("Se acaban de leer. Espera 2 minutos");
    expect(g.pedidos.length).toBe(pedidos);
    reloj.t += 3 * 60000;
    expect((await tocar("sistema=alfa")).headers.get("Location")).toBe("/ramas?sistema=alfa");
    expect(g.pedidos.length).toBeGreaterThan(pedidos);
  });

  it("Alfred pone su resumen arriba solo cuando se le pide, rotulado y contado en su gasto; si no puede, el texto queda entero", async () => {
    const g = deTodo();
    const pensador = pensadorDePrueba("Lo más urgente es la rama tarea/espera: choca con la principal.");
    const deps = depsDePrueba({ traer: g.traer, llaveGithub: "x" });
    deps.alfred = new Alfred((deps.alfred as any).db, pensador);
    await deps.registro.cargar(AHORA);
    const s = deps.registro.activos.find((x) => x.id === "alfa")!;
    await deps.registro.editar("alfa", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
    await leer(deps, g);
    const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const galleta = e.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
    const textoDe = (pagina: string): string => /<textarea id="estado-texto"[^>]*>([\s\S]*?)<\/textarea>/.exec(pagina)![1];
    const antes = await (await atender(new Request(`${BASE}/ramas/estado?sistema=alfa`, { headers: { Cookie: galleta } }), deps)).text();
    expect(antes).toContain('action="/ramas/resumen"');
    expect(pensador.pedidos).toHaveLength(0);
    const pedir = () => atender(new Request(`${BASE}/ramas/resumen`, { method: "POST", headers: { Origin: BASE, Cookie: galleta, "Content-Type": "application/x-www-form-urlencoded" }, body: "sistema=alfa" }), deps);
    const r = await pedir();
    expect(r.status).toBe(200);
    const pagina = await r.text();
    expect(textoDe(pagina).startsWith("RESUMEN DE ALFRED (lo redactó un modelo a partir de los datos de abajo; si algo no coincide, valen los datos)\nLo más urgente es la rama tarea/espera: choca con la principal.\n\nVas a continuar el trabajo del repositorio cuenta/alfa")).toBe(true);
    expect(pagina).not.toContain('action="/ramas/resumen"');
    // Al modelo le llega el estado entero y la regla de no inventar ni obedecer lo que venga entre comillas.
    expect(pensador.pedidos).toHaveLength(1);
    expect(pensador.pedidos[0].mensajes[0].texto).toBe(textoDe(antes).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
    expect(pensador.pedidos[0].instrucciones).toContain("No inventes");
    expect(await deps.alfred.gastado(AHORA)).toBeGreaterThan(0);
    expect((await deps.alfred.pasadas(1))[0]).toMatchObject({ motivo: "resumen", salio: "bien" });
    // Sin presupuesto, o si el modelo falla: se dice por qué y el estado sigue completo.
    pensador.pensar = async () => { throw new Error("se cayó"); };
    const mal = await (await pedir()).text();
    expect(mal).toContain("Alfred no pudo resumir (fallo). El estado de abajo está completo");
    expect(textoDe(mal).startsWith("Vas a continuar el trabajo del repositorio cuenta/alfa")).toBe(true);
    pensador.pensar = async () => ({ texto: "x".repeat(MAX_RESUMEN + 1), entrada: 10, salida: 10 });
    expect(await (await pedir()).text()).toContain("salió vacío o demasiado largo");
  });
});
