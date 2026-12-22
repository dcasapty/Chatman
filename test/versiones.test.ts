/** Versiones: qué hay en vivo, qué espera despliegue y quién va atrás. Datos inventados («alfa», «beta»). */
import { describe, expect, it } from "vitest";
import { atender, revisarSalud, type Deps } from "../src/handler";
import { lineaDeTiempo, mismoCommit } from "../src/versiones";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, modulo } from "./datos";

const BASE = "https://chatman.example";
const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const en = (deps: Deps, ms: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + ms) });
const HORA = 3600000;

async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function mandar(deps: Deps, sistema: string, sha: string, modulos: unknown[]): Promise<void> {
  const r = await atender(enviarFicha(deps, sistema, { ...ficha(sistema, modulos), commit: { sha, fecha: "2026-12-21T13:00:00Z", rama: "main" } }), deps);
  expect(r.status).toBe(200);
}

/** La salud de cada sistema: `vivos` dice qué commit reporta cada uno (o un error). */
function conSalud(deps: Deps, vivos: Record<string, string | Error>): Deps {
  return {
    ...deps,
    sistemas: deps.sistemas.map((s) => ({ ...s, salud_url: `https://${s.id}.example/__edge/health` })),
    traer: async (entrada) => {
      const id = new URL(String(entrada)).hostname.split(".")[0];
      const v = vivos[id];
      if (v instanceof Error) throw v;
      return new Response(JSON.stringify({ borde: "ok", odoo: "ok", detalle: JSON.stringify({ ok: true, version: v ?? "", base_al_dia: true, humo: "ok" }) }));
    },
  };
}

async function pantalla(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/versiones`, { headers: { Cookie: await conClave(deps) } }), deps);
  expect(r.status).toBe(200);
  return r.text();
}

async function herramienta(deps: Deps, args: Record<string, unknown> = {}): Promise<any> {
  const llave = (await deps.chat.crearAgente({ nombre: `Lector ${Math.random()}`, sistema: "alfa", oficio: "lee" }, AHORA)).llave;
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ver_versiones", arguments: args } }) }), deps);
  const j = (await r.json()) as any;
  return { error: !!j.result.isError, dato: JSON.parse(j.result.content[0].text) };
}

describe("¿lo de la rama principal ya está en vivo?", () => {
  it("compara el commit completo de la ficha con el abreviado de la salud", () => {
    expect(mismoCommit(A, "aaaaaaaaaaaa")).toBe(true);
    expect(mismoCommit(A, "bbbbbbbbbbbb")).toBe(false);
    expect(mismoCommit(A, "aaa")).toBe(false); // demasiado corto para fiarse
    expect(mismoCommit("", "")).toBe(false);
  });

  it("al día cuando coincide; por desplegar cuando la rama principal va adelante", async () => {
    const deps = conSalud(depsDePrueba(), { alfa: A.slice(0, 12), beta: A.slice(0, 12) });
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await mandar(deps, "beta", B, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await revisarSalud(deps);
    const { dato } = await herramienta(deps);
    const de = (id: string) => dato.sistemas.find((s: any) => s.id === id);
    expect(de("alfa").estado).toBe("al_dia");
    expect(de("beta").estado).toBe("por_desplegar");
    expect(de("beta").sin_desplegar.cambios).toBe(1);
    expect(de("beta").en_vivo.commit).toBe(A.slice(0, 12));
    expect(dato.que_sigue).toContain("no digas que ya está en producción");
    const texto = await pantalla(deps);
    expect(texto).toContain("ya está en vivo");
    expect(texto).toContain("Un cambio sin desplegar");
  });

  it("cuenta cuántos cambios esperan y desde cuándo, sin contar dos veces la misma ficha reenviada", async () => {
    const deps = conSalud(depsDePrueba(), { alfa: A.slice(0, 12) });
    const m = [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })];
    await mandar(deps, "alfa", A, m);
    await revisarSalud(deps);
    await mandar(en(deps, 2 * HORA), "alfa", B, m);
    await mandar(en(deps, 3 * HORA), "alfa", B, m); // reenvío
    await mandar(en(deps, 26 * HORA), "alfa", C, m);
    const { dato } = await herramienta(en(deps, 27 * HORA), { sistema: "alfa" });
    expect(dato.sistemas).toHaveLength(1);
    expect(dato.sistemas[0].sin_desplegar.cambios).toBe(2);
    expect(dato.sistemas[0].sin_desplegar.espera_desde).toContain("1 día");
    expect(await pantalla(en(deps, 27 * HORA))).toContain("2 cambios sin desplegar desde hace 1 día");
  });

  it("no inventa: sin dirección de salud, sin respuesta o sin ficha lo dice tal cual", async () => {
    const sinSalud = depsDePrueba();
    await mandar(sinSalud, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await mandar(sinSalud, "beta", B, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]); // beta no tiene dirección de salud
    const uno = await herramienta(sinSalud);
    expect(uno.dato.sistemas.find((s: any) => s.id === "alfa").estado).toBe("sin_vivo");
    expect(uno.dato.sistemas.find((s: any) => s.id === "beta").estado).toBe("sin_vivo");
    expect(uno.dato.sistemas.find((s: any) => s.id === "zeta").estado).toBe("sin_ficha");
    expect(await pantalla(sinSalud)).toContain("no tiene dirección de salud");

    const caido = conSalud(depsDePrueba(), { alfa: new Error("caído") });
    await mandar(caido, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await revisarSalud(caido);
    expect((await herramienta(caido)).dato.sistemas.find((s: any) => s.id === "alfa").estado).toBe("sin_vivo");
    expect(await pantalla(caido)).toContain("no respondió con su versión");
  });

  it("una versión en vivo que no tiene forma de commit no se anota ni rompe la pantalla", async () => {
    const deps = conSalud(depsDePrueba(), { alfa: '<script>alert(1)</script>' });
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await revisarSalud(deps);
    expect(await deps.almacen.despliegues()).toHaveLength(0);
    expect(await pantalla(deps)).not.toContain("<script>alert");
  });
});

describe("la historia de despliegues", () => {
  it("anota un despliegue solo cuando la versión en vivo cambia", async () => {
    const vivos: Record<string, string> = { alfa: A.slice(0, 12) };
    const deps = conSalud(depsDePrueba(), vivos);
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await revisarSalud(deps);
    await revisarSalud(en(deps, HORA));
    await revisarSalud(en(deps, 2 * HORA));
    expect(await deps.almacen.despliegues()).toHaveLength(1);
    vivos.alfa = B.slice(0, 12);
    await Promise.all([revisarSalud(en(deps, 3 * HORA)), revisarSalud(en(deps, 3 * HORA))]); // dos revisiones a la vez
    const lista = await deps.almacen.despliegues();
    expect(lista.map((x) => x.version)).toEqual([B.slice(0, 12), A.slice(0, 12)]);
    // Volver a una versión anterior también es un despliegue.
    vivos.alfa = A.slice(0, 12);
    await revisarSalud(en(deps, 4 * HORA));
    expect(await deps.almacen.despliegues()).toHaveLength(3);
  });

  it("si el sistema se cae un rato y vuelve con lo mismo, no cuenta como despliegue", async () => {
    const vivos: Record<string, string | Error> = { alfa: A.slice(0, 12) };
    const deps = conSalud(depsDePrueba(), vivos);
    await revisarSalud(deps);
    vivos.alfa = new Error("caído");
    await revisarSalud(en(deps, HORA));
    vivos.alfa = A.slice(0, 12);
    await revisarSalud(en(deps, 2 * HORA));
    expect(await deps.almacen.despliegues()).toHaveLength(1);
  });

  it("la línea de tiempo junta fichas y despliegues, dice cuánto cambió y avisa si hay más", async () => {
    const vivos: Record<string, string> = { alfa: A.slice(0, 12) };
    const deps = conSalud(depsDePrueba(), vivos);
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await revisarSalud(en(deps, HORA));
    await mandar(en(deps, 2 * HORA), "alfa", B, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" }), modulo("mod_adjuntos", "19.0.1.0.0", { "b.py": "1" })]);
    vivos.alfa = B.slice(0, 12);
    await revisarSalud(en(deps, 3 * HORA));
    const texto = await pantalla(en(deps, 4 * HORA));
    expect(texto).toContain("Se desplegó");
    expect(texto).toContain("+1 módulo");
    expect(texto.indexOf("bbbbbbbb")).toBeLessThan(texto.lastIndexOf("aaaaaaaa"));

    const muchas = Array.from({ length: 70 }, (_, i) => ({ sistema: "alfa", version: i.toString(16).padStart(12, "0"), visto: new Date(AHORA.getTime() + i * HORA).toISOString() }));
    const tiempo = lineaDeTiempo([], muchas);
    expect(tiempo.sucesos).toHaveLength(60);
    expect(tiempo.hay_mas).toBe(true);
  });
});

describe("quién va atrás", () => {
  it("lista los módulos en que un sistema tiene una versión menor que una hermana, y quién tiene la mayor", async () => {
    const deps = depsDePrueba();
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.9", { "a.py": "1" }), modulo("mod_adjuntos", "19.0.2.0.0", { "b.py": "1" })]);
    await mandar(deps, "beta", B, [modulo("mod_base", "19.0.1.0.10", { "a.py": "2" }), modulo("mod_adjuntos", "19.0.2.0.0", { "b.py": "1" })]);
    const { dato } = await herramienta(deps);
    expect(dato.sistemas.find((s: any) => s.id === "alfa").modulos_atras).toEqual([{ modulo: "mod_base", aqui: "19.0.1.0.9", mayor: "19.0.1.0.10", la_tiene: ["beta"] }]);
    expect(dato.sistemas.find((s: any) => s.id === "beta").modulos_atras).toEqual([]);
    const texto = await pantalla(deps);
    expect(texto).toContain("aquí 19.0.1.0.9 → 19.0.1.0.10 en");
    expect(texto).toContain("Ningún módulo va atrás de sus hermanas");
  });

  it("la herramienta rechaza un sistema que no existe, y la pantalla pide sesión", async () => {
    const deps = depsDePrueba();
    expect((await herramienta(deps, { sistema: "no-existe" })).error).toBe(true);
    const r = await atender(new Request(`${BASE}/versiones`), deps);
    expect(r.status).toBe(303);
  });

  it("un sistema archivado no sale en la pantalla ni en la línea de tiempo", async () => {
    const deps = depsDePrueba();
    await mandar(deps, "alfa", A, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await mandar(deps, "beta", B, [modulo("mod_base", "19.0.1.0.0", { "a.py": "1" })]);
    await deps.registro.cargar(AHORA);
    await deps.registro.archivar("beta", "Dueño", AHORA);
    const texto = await pantalla(deps);
    expect(texto).not.toContain("bbbbbbbb");
    expect(texto).toContain("aaaaaaaa");
  });
});
