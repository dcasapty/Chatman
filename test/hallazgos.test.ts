/** Hallazgos de la auditoría que quedaban abiertos: el commit citado, el nombre de un sistema archivado y la identidad. */
import { describe, expect, it } from "vitest";
import { juzgarCommit } from "../src/commits";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, modulo } from "./datos";

const BASE = "https://chatman.example";
const SHA_ALFA = "abc1234".padEnd(40, "0");
const SHA_BETA = "def5678".padEnd(40, "1");

async function conFichas(): Promise<Deps> {
  const deps = depsDePrueba();
  const m = [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })];
  for (const [sistema, sha] of [["alfa", SHA_ALFA], ["beta", SHA_BETA]] as const)
    expect((await atender(enviarFicha(deps, sistema, { ...ficha(sistema, m), commit: { sha, fecha: "2026-12-21T13:00:00Z", rama: "main" } }), deps)).status).toBe(200);
  return deps;
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  return JSON.parse(((await r.json()) as any).result.content[0].text);
}

async function panel(deps: Deps, ruta: string): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}

const TEXTO = "Se cambió la consulta para que lleve tope y se probó en local con la base de prueba.";

describe("el commit citado", () => {
  it("se juzga contra lo que llegó en las fichas", () => {
    const conocidos = [{ sistema: "alfa", commit_sha: SHA_ALFA, recibida: "2026-12-21T14:00:00Z" }];
    expect(juzgarCommit("abc1234", "alfa", conocidos).estado).toBe("visto");
    expect(juzgarCommit("ABC1234", "", conocidos).estado).toBe("visto");
    expect(juzgarCommit("abc1234", "beta", conocidos).estado).toBe("de_otro");
    expect(juzgarCommit("9999999", "alfa", conocidos).estado).toBe("no_visto");
    expect(juzgarCommit("abc", "alfa", conocidos).estado).toBe("no_visto");
  });

  it("al agente se le dice si Chatman lo vio, si es de otro sistema o si no lo conoce, sin afirmar de más", async () => {
    const deps = await conFichas();
    const { llave } = await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const abrir = (titulo: string, commit: string) => usar(deps, llave, "abrir_hilo", { tipo: "novedad", titulo, texto: TEXTO, commit });
    const visto = await usar(deps, llave, "ver_hilo", { hilo: (await abrir("mod_base: consulta con tope", "abc1234")).hilo });
    expect(visto.conversacion[0].commit_ojo).toContain("SÍ vio ese commit");
    expect(visto.conversacion[0].commit_ojo).toContain("no que arregle lo que dice");
    const ajeno = await usar(deps, llave, "ver_hilo", { hilo: (await abrir("mod_base: otro cambio de consulta", "def5678")).hilo });
    expect(ajeno.conversacion[0].commit_ojo).toContain("no de «alfa»");
    const nada = await usar(deps, llave, "ver_hilo", { hilo: (await abrir("mod_base: tercer cambio distinto", "7777777")).hilo });
    expect(nada.conversacion[0].commit_ojo).toContain("No quiere decir que no exista");
  });

  it("en el panel sale la marca junto al commit, en el tema y en la lección", async () => {
    const deps = await conFichas();
    const { llave } = await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const tema = await usar(deps, llave, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: consulta con tope", texto: TEXTO, commit: "abc1234" });
    expect(await panel(deps, `/chat/hilo?id=${tema.hilo}`)).toContain("(visto en una ficha de Alfa)");
    const leccion = await usar(deps, llave, "registrar_leccion", { clase: "implementacion", titulo: "mod_base: consulta con tope", pieza: "mod_base", que_se_hizo: TEXTO, resultado: "funciono", commit: "7777777" });
    expect(await panel(deps, `/memoria/leccion?id=${leccion.leccion}`)).toContain("(Chatman no lo ha visto)");
    const vista = await usar(deps, llave, "ver_leccion", { leccion: leccion.leccion });
    expect(vista.commit_ojo).toContain("Chatman no vio ese commit");
  });
});

describe("un sistema archivado", () => {
  it("lo que escribió sigue llevando su nombre, con la marca de archivado", async () => {
    const deps = depsDePrueba();
    const { llave } = await deps.chat.crearAgente({ nombre: "Beto de Beta", sistema: "beta", oficio: "programa" }, AHORA);
    const tema = await usar(deps, llave, "abrir_hilo", { tipo: "novedad", titulo: "mod_base: consulta con tope", texto: TEXTO });
    await deps.registro.archivar("beta", "Dueño", AHORA);
    const pagina = await panel(deps, `/chat/hilo?id=${tema.hilo}`);
    expect(pagina).toContain("Beta (archivado)");
    expect(await panel(deps, "/chat?estado=abierto")).toContain("Beta (archivado)");
  });
});

describe("la identidad de un agente", () => {
  it("un nombre no se vuelve a usar aunque el agente ya no tenga acceso: así nadie hereda lo que firmó otro", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.desactivarAgente(agente.id, AHORA);
    await expect(deps.chat.crearAgente({ nombre: "ana de alfa", sistema: "beta", oficio: "programa" }, AHORA)).rejects.toThrow("Los nombres no se repiten");
  });
});
