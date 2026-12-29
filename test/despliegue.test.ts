/** El despliegue de un botón, contra un Cloudflare de mentira. Todo inventado. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: guion de Node, sin tipos.
import { cliente, leerJsonc, preparar } from "../scripts/preparar_despliegue.mjs";
// @ts-expect-error: guion de Node, sin tipos.
import { comprobar } from "../scripts/comprobar_en_vivo.mjs";
// @ts-expect-error: guion de Node, sin tipos.
import { listarVoces, probarVoces } from "../scripts/probar_voces.mjs";
import { atender } from "../src/handler";
import { depsDePrueba } from "./datos";

const config = leerJsonc(readFileSync("wrangler.jsonc", "utf8"));
const CLAVE = "una-clave-inventada-larga";

function nube(inicial: { bases?: string[]; cubetas?: string[]; secretos?: string[] | null; sub?: string } = {}) {
  const e = { bases: inicial.bases ?? [], cubetas: inicial.cubetas ?? [], secretos: inicial.secretos ?? null, sub: "sub" in inicial ? inicial.sub : "cuenta-zeta" };
  const cambios: string[] = [];
  const api = async (metodo: string, ruta: string, _permiso: string, cuerpo?: { name: string }): Promise<unknown> => {
    if (metodo === "POST") {
      cambios.push(`${ruta} ${cuerpo!.name}`);
      if (ruta === "/d1/database") return { uuid: "11111111-2222-3333-4444-555555555555", name: cuerpo!.name };
      return {};
    }
    if (ruta.includes("/secrets")) return e.secretos?.map((name) => ({ name })) ?? null;
    if (ruta === "/workers/subdomain") return e.sub ? { subdomain: e.sub } : null;
    if (ruta.startsWith("/d1/database/uuid-de-")) return { running_in_region: "ENAM", read_replication: { mode: "disabled" } };
    if (ruta.startsWith("/d1/")) return e.bases.map((name) => ({ name, uuid: `uuid-de-${name}` }));
    return e.cubetas.includes(ruta.split("/").pop()!) ? {} : null;
  };
  return { api, cambios };
}
const pedir = (modo: string, env: Record<string, string>, n: ReturnType<typeof nube>) => preparar({ modo, env, config, api: n.api, azar: () => "azar".repeat(16) });

describe("el despliegue", () => {
  it("lee la configuración con comentarios sin romper las direcciones", () => {
    expect(JSON.parse(config.vars.SISTEMAS)[0].salud_url).toMatch(/^https:\/\//);
    expect(config.triggers.crons).toHaveLength(1);
  });

  it("la primera vez crea base, depósito y secreto de sesiones; «revisar» no crea nada", async () => {
    const mira = nube();
    expect(await pedir("revisar", { CLAVE_PANEL: CLAVE }, mira)).toMatchObject({ listo: true });
    expect(mira.cambios).toEqual([]);
    const n = nube();
    const r = await pedir("preparar", { CLAVE_PANEL: CLAVE, GITHUB_SHA: "abcdef0123456789" }, n);
    expect(n.cambios).toEqual(["/d1/database chatman", "/r2/buckets chatman-media"]);
    expect(r.secretos).toEqual({ CLAVE_PANEL: CLAVE, SECRETO_SESION: "azar".repeat(16) });
    expect(r.config.d1_databases[0].database_id).toMatch(/^1{8}-/);
    expect(r.config.vars).toMatchObject({ APP_VERSION: "abcdef012345", URL_PUBLICA: "https://chatman.cuenta-zeta.workers.dev" });
    // La configuración se escribe en disco: ahí no va ningún secreto.
    expect(JSON.stringify(r.config)).not.toContain(CLAVE);
  });

  it("repetirlo no duplica nada ni cambia el secreto de las sesiones (sacaría a todo el mundo)", async () => {
    const n = nube({ bases: ["chatman"], cubetas: ["chatman-media"], secretos: ["CLAVE_PANEL", "SECRETO_SESION"] });
    const r = await pedir("preparar", {}, n);
    expect(n.cambios).toEqual([]);
    expect(r.secretos).toEqual({});
    expect(r.config.d1_databases[0].database_id).toBe("uuid-de-chatman");
  });

  it("el programa no se clava lejos de quien lo usa: se midió y toda visita pagaba un viaje de más", () => {
    expect(config.placement).toEqual({ mode: "smart" });
  });

  it("dice en qué región vive la base: el programa tiene que correr cerca de ella", async () => {
    const n = nube({ bases: ["chatman"], cubetas: ["chatman-media"], secretos: ["CLAVE_PANEL", "SECRETO_SESION"] });
    const r = await pedir("revisar", {}, n);
    expect(r.hecho.join(" ")).toContain("vive en la región ENAM");
    expect(n.cambios).toEqual([]);
  });

  it("si ya está en vivo y la base no aparece, no crea una vacía encima", async () => {
    const n = nube({ cubetas: ["chatman-media"], secretos: ["CLAVE_PANEL", "SECRETO_SESION"] });
    const r = await pedir("preparar", {}, n);
    expect(r.listo).toBe(false);
    expect(r.faltan[0]).toContain("No se crea una vacía");
    expect(n.cambios).toEqual([]);
  });

  it("dice qué falta, todo junto, sin repetir ningún valor", async () => {
    const n = nube({ sub: undefined });
    const r = await pedir("preparar", { CLAVE_PANEL: "corta", GOOGLE_CLIENT_ID: "un-id-inventado", DUENO_CORREO: "sin-arroba" }, n);
    expect(r.listo).toBe(false);
    const todo = r.faltan.join("\n");
    for (const x of ["CLAVE_PANEL es muy corto", "falta GOOGLE_CLIENT_SECRET", "DUENO_CORREO no parece", "workers.dev"]) expect(todo).toContain(x);
    for (const x of ["corta\n", "un-id-inventado", "sin-arroba"]) expect(todo).not.toContain(x);
    expect(n.cambios).toEqual([]);
  });

  it("con dominio propio hay una sola dirección", async () => {
    const r = await pedir("preparar", { CLAVE_PANEL: CLAVE, CHATMAN_DOMINIO: "chatman.zeta.example" }, nube());
    expect(r.config).toMatchObject({ workers_dev: false, routes: [{ pattern: "chatman.zeta.example", custom_domain: true }] });
    await expect(pedir("preparar", { CLAVE_PANEL: CLAVE, CHATMAN_DOMINIO: "https://x.example/" }, nube())).rejects.toThrow(/sin https/);
  });

  it("una clave de Cloudflare sin permiso dice cuál falta y nunca enseña la clave", async () => {
    const api = cliente("cuenta", "clave-secretísima", async () => new Response(JSON.stringify({ success: false, errors: [{ code: 10000 }] }), { status: 403 }));
    const error: Error = await api("GET", "/d1/database", "D1: Edit").catch((e: Error) => e);
    expect(error.message).toContain("D1: Edit");
    expect(error.message).not.toContain("secretísima");
  });

  it("la comprobación final pasa con el Chatman de verdad y falla si es otra versión o una puerta quedó abierta", async () => {
    const deps = { ...depsDePrueba(), version: "abc" };
    const traer = (u: string, o: RequestInit) => atender(new Request(u, o), deps);
    expect(await comprobar("https://chatman.example", "abc", traer, async () => {}, 2)).toEqual([]);
    expect((await comprobar("https://chatman.example", "otra", traer, async () => {}, 2))[0]).toContain("versión abc");
    const abierto = (u: string, o: RequestInit) => (u.endsWith("/mcp") ? Promise.resolve(new Response("{}")) : traer(u, o));
    expect(await comprobar("https://chatman.example", "abc", abierto, async () => {}, 2)).toEqual(["El conector atiende SIN llave: contestó 200."]);
  });
});

describe("probar la llave de las voces", () => {
  const LLAVE = "llave-inventada-de-voces";
  const red = async (url: string) => {
    if (url.includes("/voices/")) return Response.json({ name: url.endsWith("una") ? "Tomás" : "Lía", labels: { gender: "male", accent: "mexican" } });
    if (url.includes("/voices")) return Response.json({ voices: [] });
    return url.includes("/una") ? new Response(new Uint8Array(900)) : Response.json({ detail: { status: "payment_required", message: `no con ${LLAVE}` } }, { status: 402 });
  };

  it("dice cuál sale, cuánto tarda y cuál no, sin enseñar la llave ni el texto que mandó el otro lado", async () => {
    const dice = await probarVoces(LLAVE, ["una", "otra"], red, () => 0);
    expect(dice).toEqual(["La llave sirve para ver las voces.", "Tomás (male, mexican): SÍ sale: 0 ms, 0 ms, empieza a llegar en 0 ms.", "Lía (male, mexican): NO sale: 402 payment_required."]);
    expect(dice.join()).not.toContain(LLAVE);
  });

  it("sin llave no pregunta nada", async () => {
    expect(await probarVoces("", ["una"], () => { throw new Error("no debía preguntar"); })).toHaveLength(1);
  });
});

it("el nombre de la corrida dice si publica, si vuelve atrás o si solo revisa", () => {
  const flujo = readFileSync(".github/workflows/desplegar.yml", "utf8");
  expect(flujo).toMatch(/^run-name: .*inputs\.accion == 'desplegar' && 'DESPLEGAR \(publica\)' \|\| inputs\.accion == 'volver' && 'VOLVER a la versión anterior' \|\| 'Revisar \(no publica nada\)'/m);
});

it("buscar una voz enseña las guardadas y las de la biblioteca, nunca la llave", async () => {
  const red = (async (url: string) =>
    url.includes("shared-voices")
      ? Response.json({ voices: [{ name: "Leo", accent: "mexican", age: "middle_aged", voice_id: "leo1", public_owner_id: "due1", free_users_allowed: true }] })
      : Response.json({ voices: [{ name: "Tomás", voice_id: "tom1", labels: { gender: "male" } }, { name: "De fábrica", category: "premade", voice_id: "x" }] })) as unknown as typeof fetch;
  const dice = (await listarVoces("llave-inventada-larga", "elegante", red)).join("\n");
  expect(dice).toContain("Guardada: Tomás");
  expect(dice).toContain("Biblioteca (elegante): Leo · mexican");
  expect(dice).not.toMatch(/De fábrica|llave-inventada/);
});
