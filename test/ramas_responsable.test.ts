/**
 * Quién lleva cada rama (el agente de Chatman, no la cuenta de GitHub) y el resumen de un vistazo, en los casos más
 * enredados. Todo inventado: «alfa», «beta», «Ana», «Beto».
 */
import { describe, expect, it } from "vitest";
import type { Quien } from "../src/chat";
import { atender } from "../src/handler";
import { MAX_FILAS } from "../src/paginas_ramas";
import { MAX_SIN_LEER, type Rama } from "../src/ramas";
import type { Pedir } from "../src/repos";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
/** Empieza por el número: así los primeros 12 (lo que se cita en el chat) son de una sola rama. */
const sha = (n: number): string => `a${n.toString(16).padStart(5, "0")}`.padEnd(40, "c");
const hace = (dias: number): string => new Date(AHORA.getTime() - dias * 86400000).toISOString();
const ANA: Quien = { nombre: "Ana", sistema: "alfa", oficio: "programa" };

interface R { n: number; como?: "unida" | "espera" | "suelta" | "cerrada"; dias?: number; pull?: number }
/** Un GitHub de mentira: lo justo para que cada rama caiga en su estado. */
function github(ramas: Record<string, R>): Pedir {
  const todas: Record<string, R> = { main: { n: 1 }, ...ramas };
  const de = (s: string): [string, R] | undefined => Object.entries(todas).find(([, r]) => sha(r.n) === s);
  const pull = (nombre: string, r: R) => ({ number: r.pull ?? r.n, title: `Propuesta ${r.pull ?? r.n}`, state: r.como === "espera" ? "open" : "closed", draft: false, merged_at: null, updated_at: hace(1), base: { ref: "main" }, head: { ref: nombre, sha: sha(r.n) } });
  return async (ruta) => {
    const lista = Object.entries(todas);
    let m: RegExpExecArray | null;
    if (!ruta) return { dato: { default_branch: "main" }, sigue: false };
    if ((m = /^branches\?per_page=100&page=(\d+)/.exec(ruta))) return { dato: lista.slice((+m[1] - 1) * 100, +m[1] * 100).map(([name, r]) => ({ name, commit: { sha: sha(r.n) } })), sigue: lista.length > +m[1] * 100 };
    if ((m = /^commits\?sha=(\w+)/.exec(ruta))) return { dato: [{ sha: m[1], parents: [], author: { login: "cuenta-que-firma" }, commit: { message: `Un cambio de prueba ${de(m[1])?.[1].n}`, committer: { date: hace(de(m[1])?.[1].dias ?? 0) } } }], sigue: false };
    if ((m = /^compare\/\w+\.\.\.(\w+)/.exec(ruta))) return { dato: { ahead_by: de(m[1])?.[1].como === "unida" ? 0 : 2, files: [{ filename: "src/a.ts" }] }, sigue: false };
    if ((m = /^commits\/(\w+)\/pulls/.exec(ruta))) { const x = de(m[1]); return { dato: x && x[1].como === "espera" ? [pull(...x)] : [], sigue: false }; }
    if ((m = /^pulls\?state=all&head=[^&]*%3A([^&]+)/.exec(ruta))) { const nombre = decodeURIComponent(m[1]); const r = todas[nombre]; return { dato: r?.como === "cerrada" ? [pull(nombre, r)] : [], sigue: false }; }
    if (/^pulls\/\d+$/.test(ruta)) return { dato: { mergeable_state: "clean" }, sigue: false };
    if (/check-runs/.test(ruta)) return { dato: { check_runs: [] }, sigue: false };
    return { dato: [], sigue: false };
  };
}

const UNA_DE_CADA: Record<string, R> = {
  "tarea/lista": { n: 2, como: "unida", dias: 30 },
  "tarea/otra-lista": { n: 3, como: "unida", dias: 12 },
  "tarea/espera": { n: 4, como: "espera", pull: 32 },
  "tarea/en-eso": { n: 5, dias: 1 },
  "tarea/olvidada": { n: 6, dias: 20 },
  "tarea/descartada": { n: 7, como: "cerrada", dias: 5 },
  "dependabot/npm/x": { n: 8, como: "espera", pull: 40 },
  dev: { n: 9, dias: 2 },
};

async function preparar(ramas: Record<string, R> = UNA_DE_CADA) {
  const deps = depsDePrueba();
  await deps.registro.cargar(AHORA);
  const s = deps.registro.activos.find((x) => x.id === "alfa")!;
  await deps.registro.editar("alfa", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const leer = (otras: Record<string, R> = ramas, tope = 400) => deps.ramas.leer("alfa", "cuenta/alfa", github(otras), tope, AHORA);
  await leer();
  return { deps, ana, beto, leer };
}
const ramas = async (deps: D): Promise<Record<string, Rama>> => Object.fromEntries((await deps.ramas.de(["alfa"]))[0].ramas.map((r) => [r.nombre, r]));
async function panel(deps: D, ruta: string): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(BASE + ruta, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}
async function usar(deps: D, llave: string, nombre: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: args } }) }), deps);
  const cuerpo = (await r.json()) as any;
  const texto = cuerpo.result?.content?.[0]?.text ?? JSON.stringify(cuerpo);
  try { return JSON.parse(texto); } catch { return { dijo: texto }; }
}
const invitar = (deps: D, id: number) => deps.chat.invitar(id, ["alfa"], "Dueño", AHORA);

describe("de un vistazo: cuántas ramas hay y cuántas ya se unieron", () => {
  it("una barra por negocio con su número grande, cada tramo con su nombre, y el total de todos arriba", async () => {
    const { deps } = await preparar();
    const t = await panel(deps, "/ramas");
    for (const x of ["En todos: <b>8 ramas</b>, <b>2 ya unidas</b>", "<strong>25 %</strong>", "<b>2 de 8</b> ya se unieron (25 %)", '<span class="s-unida"><b>2</b> ya unidas</span>', '<span class="s-espera"><b>2</b> esperan unirse</span>',
      '<span class="s-trabajo"><b>2</b> en trabajo</span>', '<span class="s-quieta"><b>1</b> quieta</span>', '<span class="s-cerrada"><b>1</b> cerrada sin unir</span>', '<a class="avance" href="/ramas?sistema=alfa#sus-ramas" aria-current="true">']) expect(t, x).toContain(x);
    // La barra es solo dibujo: lo que dice está escrito debajo. Sus tramos suman el total y ninguno queda en cero.
    const pesos = [.../<span class="apilada" aria-hidden="true">(.*?)<\/span>/.exec(t)![1].matchAll(/peso(\d+)/g)].map((x) => Number(x[1]));
    expect(pesos).toEqual([25, 25, 25, 13, 13]);
    expect(t).not.toMatch(/<script|style="/);
  });

  it("el negocio que todavía no se ha leído lo dice, y no entra en la cuenta como si tuviera cero", async () => {
    const { deps } = await preparar();
    const s = deps.registro.activos.find((x) => x.id === "beta")!;
    await deps.registro.editar("beta", { nombre: s.nombre, salud_url: s.salud_url, repo: "cuenta/beta" }, "Dueño", AHORA);
    const t = await panel(deps, "/ramas");
    expect(t).toContain("Falta leer 1 negocio: no entra en la cuenta.");
    expect(t).toMatch(/href="\/ramas\?sistema=beta#sus-ramas"><span class="avance-nombre"><strong>Beta<\/strong><\/span><span class="claves">Todavía no se han leído sus ramas/);
    expect(t).toContain("En todos: <b>8 ramas</b>");
    expect(await panel(deps, "/ramas?sistema=beta")).toContain("Todavía no se han leído sus ramas. Se leen solas cada hora.");
  });

  it("un repositorio sin ninguna rama aparte no divide entre cero", async () => {
    const { deps } = await preparar({});
    const t = await panel(deps, "/ramas");
    expect(t).toContain("Sin ramas aparte: todo está en la principal.");
    expect(t).toContain("<strong>0 %</strong>");
    expect(t).not.toContain("NaN");
  });
});

describe("el responsable se deduce del chat cuando nadie lo declaró", () => {
  it("por el commit que citó, por el nombre de la rama o por el número de su pull request; lo más reciente gana", async () => {
    const { deps, beto, leer } = await preparar();
    await invitar(deps, beto.agente.id);
    const BETO: Quien = { nombre: "Beto", sistema: "beta", oficio: "programa", invitado: ["alfa"] };
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Dejé el arreglo de mod_adjuntos listo para revisar.", commit: sha(5).slice(0, 12) }, AHORA);
    await deps.chat.decir(BETO, { sala: "alfa", texto: "Sigo yo con tarea/olvidada, que nadie tocaba." }, AHORA);
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Ya abrí el pull request 32 con lo de mod_adjuntos." }, AHORA);
    // Nada de esto cuenta: un «#40» suelto es un tema del chat, «dev» sale en cualquier frase, y un nombre más largo no es esta rama.
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Mira el #40 y el modo dev; también existe tarea/descartada-vieja." }, AHORA);
    // Lo de otro negocio tampoco: Beta puede tener una rama que se llame igual.
    await deps.chat.decir({ nombre: "Beto", sistema: "beta", oficio: "programa" }, { sala: "beta", texto: "En Beta trabajo en tarea/espera." }, AHORA);
    await leer();
    const r = await ramas(deps);
    expect(Object.fromEntries(Object.values(r).map((x) => [x.nombre, `${x.responsable}/${x.responsable_por}`]))).toEqual({
      "tarea/en-eso": "Ana/chat", "tarea/olvidada": "Beto/chat", "tarea/espera": "Ana/chat",
      "tarea/lista": "/", "tarea/otra-lista": "/", "tarea/descartada": "/", "dependabot/npm/x": "/", dev: "/",
    });
    const t = await panel(deps, "/ramas");
    for (const x of ["Parece que la lleva Ana · ", "Parece que la lleva Beto: habló de ella en el chat. Nadie lo ha confirmado.", "Sin responsable. El último cambio lo firmó la cuenta cuenta-que-firma de GitHub.", "Robot de GitHub", "La abrió un robot de GitHub: no la lleva ningún agente.", 'title="Ana"']) expect(t, x).toContain(x);

    // Quien habló de último se la queda; lo que un agente declaró no se pisa.
    await deps.chat.decir(BETO, { sala: "alfa", texto: "Tomo también tarea/en-eso y el pull request 32." }, AHORA);
    await deps.ramas.llevar(ANA, "alfa", "tarea/espera", false, AHORA);
    await leer();
    expect((await ramas(deps))["tarea/en-eso"]).toMatchObject({ responsable: "Beto", responsable_por: "chat" });
    expect((await ramas(deps))["tarea/espera"]).toMatchObject({ responsable: "Ana", responsable_por: "dicho" });
  });

  it("deducir no cuesta viajes al mirar: la pantalla y la herramienta leen lo ya guardado", async () => {
    const { deps, ana, leer } = await preparar();
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Sigo con tarea/olvidada." }, AHORA);
    await leer();
    const antes = JSON.stringify(await ramas(deps));
    // Otro mensaje, sin lectura de por medio: nada cambia hasta la próxima hora.
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Y también con tarea/en-eso." }, AHORA);
    await panel(deps, "/ramas");
    await usar(deps, ana.llave, "ver_ramas");
    expect(JSON.stringify(await ramas(deps))).toBe(antes);
  });
});

describe("llevar_rama: «esta la llevo yo»", () => {
  it("quien la declara queda de responsable, y ver_ramas lo dice", async () => {
    const { deps, ana } = await preparar();
    const r = await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso" });
    expect(r).toMatchObject({ la_llevas: true, sistema: "alfa", rama: "tarea/en-eso" });
    expect(r.que_sigue).toContain("soltar: true");
    expect(await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso" })).toMatchObject({ la_llevas: true, ya_era_tuya: true });
    const v = await usar(deps, ana.llave, "ver_ramas");
    expect(v.con_trabajo_sin_unir.find((x: any) => x.rama === "tarea/en-eso")).toMatchObject({ responsable: "Ana", responsable_como: "lo declaró con llevar_rama" });
    expect(v.quietas[0].sin_responsable).toContain("Sin responsable");
    expect(v.en_resumen).toContain("8 ramas además de la principal; 2 ya se unieron (25 %)");
    expect((await usar(deps, ana.llave, "ver_ramas", { responsable: "ana" })).con_trabajo_sin_unir.map((x: any) => x.rama)).toEqual(["tarea/en-eso"]);
    expect((await usar(deps, ana.llave, "ver_ramas", { responsable: "nadie" })).con_trabajo_sin_unir.map((x: any) => x.rama)).toEqual(["dev"]);
    expect(await panel(deps, "/ramas")).toContain("La lleva Ana: lo dijo.");
  });

  it("dos dicen llevar la misma: gana el último, y queda anotado a quién relevó", async () => {
    const { deps, ana, beto } = await preparar();
    await invitar(deps, beto.agente.id);
    await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso" });
    const r = await usar(deps, beto.llave, "llevar_rama", { sistema: "alfa", rama: "tarea/en-eso" });
    expect(r).toMatchObject({ la_llevas: true, relevaste_a: "Ana" });
    expect(r.ojo).toContain("Avísale en el chat");
    expect((await ramas(deps))["tarea/en-eso"]).toMatchObject({ responsable: "Beto", responsable_por: "dicho", responsable_antes: "Ana" });
    expect(await panel(deps, "/ramas")).toContain("La lleva Beto: lo dijo. Antes la llevaba Ana.");
    // La que ya no es suya no la puede soltar.
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso", soltar: true }))).toContain("la lleva Beto");
    expect((await ramas(deps))["tarea/en-eso"].responsable).toBe("Beto");
  });

  it("si llegan los dos a la vez, queda uno solo y ninguno se pierde sin aviso", async () => {
    const { deps, beto } = await preparar();
    await invitar(deps, beto.agente.id);
    const [a, b] = await Promise.all([deps.ramas.llevar(ANA, "alfa", "tarea/en-eso", false, AHORA), deps.ramas.llevar({ nombre: "Beto" }, "alfa", "tarea/en-eso", false, AHORA)]);
    const queda = (await ramas(deps))["tarea/en-eso"];
    expect(["Ana", "Beto"]).toContain(queda.responsable);
    // El que quedó sabe a quién relevó, o el otro llegó primero y no relevó a nadie.
    const [gano, perdio] = queda.responsable === "Ana" ? [a, "Beto"] : [b, "Ana"];
    expect(gano.relevo).toBe(perdio);
    expect(queda.responsable_antes).toBe(perdio);
  });

  it("soltarla la deja sin responsable, y el chat viejo no se la vuelve a poner sola", async () => {
    const { deps, ana, leer } = await preparar();
    await deps.chat.decir(ANA, { sala: "alfa", texto: "Sigo con tarea/olvidada." }, AHORA);
    await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/olvidada" });
    expect(await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/olvidada", soltar: true })).toMatchObject({ soltada: true, rama: "tarea/olvidada" });
    await leer();
    expect((await ramas(deps))["tarea/olvidada"]).toMatchObject({ responsable: "", responsable_por: "suelta", responsable_antes: "Ana" });
    expect(await panel(deps, "/ramas")).toContain("Sin responsable: Ana la soltó.");
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/olvidada", soltar: true }))).toContain("no hay nada que soltar");
  });

  it("solo en un negocio donde está, solo quien programa, y nunca la principal ni un nombre que no es de rama", async () => {
    const { deps, ana, beto } = await preparar();
    expect(JSON.stringify(await usar(deps, beto.llave, "llevar_rama", { sistema: "alfa", rama: "tarea/en-eso" }))).toContain("donde trabajas o estás invitado");
    expect(JSON.stringify(await usar(deps, beto.llave, "llevar_rama", { rama: "tarea/en-eso" }))).toContain("no tiene repositorio puesto");
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", { rama: "main" }))).toContain("Esa es la rama principal");
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", { rama: "una rama con espacios" }))).toContain("no parece el nombre de una rama");
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/x", soltar: "si" }))).toContain("true o false");
    expect(JSON.stringify(await usar(deps, ana.llave, "llevar_rama", {}))).toMatch(/rama/);
    expect(Object.values(await ramas(deps)).every((x) => !x.responsable)).toBe(true);
    const opera = await deps.chat.crearAgente({ nombre: "Olga", sistema: "alfa", oficio: "opera" }, AHORA);
    const lista = (await (await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${opera.llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps)).json()) as any;
    const nombres = lista.result.tools.map((x: any) => x.name);
    expect(nombres).toContain("ver_ramas");
    expect(nombres).not.toContain("llevar_rama");
  });

  it("una rama recién creada que Chatman no ha visto se apunta; la lectura la completa o, si no existe, la quita", async () => {
    const { deps, ana, leer } = await preparar();
    const r = await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/nueva" });
    expect(r.ojo).toContain("todavía no ha visto esa rama");
    await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/inventada" });
    expect(await panel(deps, "/ramas")).toContain("Faltan 2 ramas por mirar");
    await leer({ ...UNA_DE_CADA, "tarea/nueva": { n: 20 } });
    const ahora = await ramas(deps);
    expect(ahora["tarea/nueva"]).toMatchObject({ responsable: "Ana", responsable_por: "dicho", estado: "suelta", sha: sha(20) });
    expect(ahora["tarea/inventada"]).toBeUndefined();
    // Y no se puede llenar la lista de nombres que no existen.
    for (let i = 0; i < MAX_SIN_LEER; i++) await deps.ramas.llevar(ANA, "alfa", `tarea/fantasma-${i}`, false, AHORA);
    await expect(deps.ramas.llevar(ANA, "alfa", "tarea/una-mas", false, AHORA)).rejects.toThrow(/todavía no ha visto/);
  });
});

describe("los casos enredados se dicen claro", () => {
  it("el responsable que ya no tiene acceso: «la llevaba X, que ya no entra»", async () => {
    const { deps, ana, beto } = await preparar();
    await invitar(deps, beto.agente.id);
    await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso" });
    await deps.chat.desactivarAgente(ana.agente.id, AHORA);
    const t = await panel(deps, "/ramas");
    expect(t).toContain('<span class="alerta">La llevaba Ana, que ya no entra</span>');
    expect(t).toContain("La llevaba Ana, que ya no entra a Chatman. Hay que darle otro responsable.");
    expect(t).toContain("Ana (ya no entra)");
    const v = await usar(deps, beto.llave, "ver_ramas", { sistema: "alfa" });
    expect(v.con_trabajo_sin_unir.find((x: any) => x.rama === "tarea/en-eso")).toMatchObject({ responsable: "Ana", responsable_como: "ya no entra a Chatman: hay que darle otro responsable" });
  });

  it("la rama ya unida cuyo responsable sigue puesto no se cuenta como trabajo suyo pendiente", async () => {
    const { deps, ana, leer } = await preparar();
    await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/en-eso" });
    await leer({ ...UNA_DE_CADA, "tarea/en-eso": { n: 5, como: "unida" } });
    expect((await ramas(deps))["tarea/en-eso"]).toMatchObject({ estado: "unida", responsable: "Ana" });
    const t = await panel(deps, "/ramas");
    expect(t).toContain("<code>tarea/en-eso</code> · la llevó Ana");
    expect(t).toContain("<b>3 de 8</b> ya se unieron (38 %)");
    const v = await usar(deps, ana.llave, "ver_ramas", { ver: "todas" });
    expect(v.ya_unidas.find((x: any) => x.rama === "tarea/en-eso")).toMatchObject({ responsable: "Ana" });
    expect((await usar(deps, ana.llave, "llevar_rama", { rama: "tarea/lista" })).ojo).toContain("ya se unió");
  });

  it("230 ramas en un repositorio: la cuenta es de todas y lo que no cabe se dice, en la pantalla y en la herramienta", async () => {
    const muchas: Record<string, R> = Object.fromEntries(Array.from({ length: 230 }, (_, i) => [`tarea/numero-${String(i).padStart(3, "0")}`, { n: i + 2, dias: 1, ...(i < 50 ? { como: "unida" as const } : {}) }]));
    const { deps, ana } = await preparar(muchas);
    const t = await panel(deps, "/ramas");
    expect(t).toContain("<b>50 de 230</b> ya se unieron (22 %)");
    expect(t).toContain(`Son 180; aquí van las ${MAX_FILAS} que se movieron de último.`);
    expect(t.match(/<details class="fila"><summary><span class="avatar/g)).toHaveLength(MAX_FILAS);
    const v = await usar(deps, ana.llave, "ver_ramas", { ver: "todas" });
    expect(v.con_trabajo_sin_unir).toHaveLength(100);
    expect(v.hay_mas).toBe("Van 100 por lista (página 1). Siguen en la página 2: con_trabajo_sin_unir (180).");
    const dos = await usar(deps, ana.llave, "ver_ramas", { ver: "todas", pagina: 2 });
    expect(dos.con_trabajo_sin_unir).toHaveLength(80);
    expect(dos.hay_mas).toBeUndefined();
    expect(dos.con_trabajo_sin_unir[0].rama).not.toBe(v.con_trabajo_sin_unir[0].rama);
  });

  it("un nombre de rama larguísimo llega entero, y se puede filtrar por responsable sin quedarse con la pantalla vacía", async () => {
    const larga = `tarea/${"un-nombre-que-no-se-acaba-nunca-".repeat(7)}fin`;
    const { deps, ana } = await preparar({ ...UNA_DE_CADA, [larga]: { n: 30, dias: 1 } });
    expect(larga.length).toBeGreaterThan(220);
    await usar(deps, ana.llave, "llevar_rama", { rama: larga });
    const t = await panel(deps, `/ramas?sistema=alfa&de=Ana`);
    expect(t).toContain(`<code>${larga}</code>`);
    expect(t).toContain("Solo las de Ana: 1 de 9.");
    expect(t.match(/<details class="fila"><summary><span class="avatar/g)).toHaveLength(1);
    expect(t).toContain('href="/ramas?sistema=alfa&amp;de=Ana#sus-ramas" aria-current="true">Ana <span class="cuenta">1</span>');
    expect(t).toContain('href="/ramas?sistema=alfa&amp;de=-#sus-ramas">Sin responsable <span class="cuenta">8</span>');
    // El resumen de arriba no se filtra: sigue contando todas.
    expect(t).toContain("<b>2 de 9</b> ya se unieron (22 %)");
    expect((await panel(deps, "/ramas?sistema=alfa&de=-")).match(/<details class="fila"><summary><span class="avatar/g)).toHaveLength(5);
    // Un nombre que ya no lleva ninguna (una dirección guardada de antes): se ven todas.
    expect((await panel(deps, "/ramas?sistema=alfa&de=Nadie%20Asi")).match(/<details class="fila"><summary><span class="avatar/g)).toHaveLength(6);
  });
});

describe("un agente que cambia de nombre sigue llevando sus ramas", () => {
  it("la rama pasa a su nombre nuevo, también donde decía quién la llevaba antes", async () => {
    const deps = depsDePrueba();
    const ana = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const db = (deps.chat as unknown as { db: D1Database }).db;
    await db.prepare("INSERT INTO ramas (sistema, nombre, sha, estado, responsable, responsable_por, responsable_antes, cuando) VALUES ('alfa', 'tarea/a', ?, 'siguio', 'Ana', 'dicho', '', ?), ('alfa', 'tarea/b', ?, 'siguio', 'Beto', 'dicho', 'Ana', ?)").bind(sha(7), hace(1), sha(8), hace(1)).run();
    await deps.chat.editarAgente(ana.id, { nombre: "Ana Dos", oficio: "programa" }, "Dueño", AHORA);
    const { results } = await db.prepare("SELECT nombre, responsable, responsable_antes FROM ramas WHERE sistema = 'alfa' ORDER BY nombre LIMIT 5").all();
    expect(results).toEqual([{ nombre: "tarea/a", responsable: "Ana Dos", responsable_antes: "" }, { nombre: "tarea/b", responsable: "Beto", responsable_antes: "Ana Dos" }]);
  });
});
