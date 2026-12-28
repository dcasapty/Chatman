/**
 * Quinta tanda de la revisión de interfaz (2026-12-27): Versiones, Historial, Comparar, Avisos, Uso y la foto de un agente.
 * Se prueba lo que la persona lee y en qué orden; lo que mide un dedo va en `test/navegador/tanda5.navegador.ts`. Datos inventados.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, herramienta, LLAVES, modulo } from "./datos";

const BASE = "https://chatman.example";
const sha = (n: number, letra = "a"): string => letra + n.toString(16).padStart(39, "0");
const hace = (horas: number): string => new Date(AHORA.getTime() - horas * 3600000).toISOString();

let cookie = "";
async function ver(deps: Deps, ruta: string): Promise<string> {
  if (!cookie) {
    const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    cookie = r.headers.get("Set-Cookie")!.split(";")[0];
  }
  const r = await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
  expect(r.status, ruta).toBe(200);
  return r.text();
}
/** Lo que se lee, sin etiquetas. */
const texto = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const iguales = Array.from({ length: 8 }, (_, i) => modulo(`mod_comun_${i}`, "19.0.1.0", { "models/a.py": "igual" }));
async function casa(): Promise<Deps> {
  cookie = "";
  LLAVES.zeta ??= "llave-de-zeta-para-probar-123456";
  const deps = depsDePrueba();
  for (const s of ["alfa", "beta", "zeta"]) {
    const propio = modulo("mod_adjuntos", s === "beta" ? "19.0.2.0" : "19.0.1.0", { "models/a.py": s });
    expect((await atender(enviarFicha(deps, s, ficha(s, [...iguales, propio], [herramienta("buscar_cosa", "11111111")])), deps)).status).toBe(200);
  }
  await deps.registro.cargar(AHORA);
  const x = deps.registro.activos.find((s) => s.id === "alfa")!;
  await deps.registro.editar("alfa", { nombre: x.nombre, salud_url: x.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
  const cambio = (i: number, clase: "commit" | "propuesta" | "issue", titulo: string, estado = "") =>
    ({ clase, ref: clase === "commit" ? sha(i) : String(i), titulo, estado, commit_ref: "", cuando: hace(i * 5), autor: "cuenta", propuesta: "", padres: "" });
  await deps.repos.guardar("alfa", "cuenta/alfa", [
    ...Array.from({ length: 16 }, (_, i) => cambio(i + 1, "commit", `Cambio número ${i + 1} [skip ci]`)),
    cambio(40, "propuesta", "Que los adjuntos avisen", "abierta"), cambio(41, "issue", "La lista no carga", "abierto"),
  ] as never, AHORA.toISOString());
  await deps.registro.cargar(AHORA);
  return deps;
}

describe("Versiones", () => {
  let p = "";
  beforeAll(async () => void (p = await ver(await casa(), "/versiones")));

  it("cada negocio es una fila que se abre, y lo que falta se ve sin abrirla", () => {
    expect(p.match(/<details class="fila" id="version-/g)).toHaveLength(3);
    const beta = p.slice(p.indexOf('id="version-beta"'), p.indexOf("</summary>", p.indexOf('id="version-beta"')));
    expect(beta).toContain("Falta su repositorio");
  });
  it("si el último intento de publicar falló se ve sin abrir la fila, y se quita cuando otro sale bien", async () => {
    const deps = await casa();
    const publicar = (i: number, titulo: string, estado: string, horas: number) => ({ clase: "despliegue", ref: String(i), titulo, estado, commit_ref: sha(i), cuando: hace(horas), autor: "cuenta", propuesta: "", padres: "" });
    const fila = async (): Promise<string> => { const x = await ver(deps, "/versiones"); return x.slice(x.indexOf('id="version-alfa"'), x.indexOf('id="version-beta"')); };
    const cerrada = (x: string): string => x.slice(0, x.indexOf("</summary>"));
    await deps.repos.guardar("alfa", "cuenta/alfa", [publicar(90, "Produccion", "bien", 9), publicar(91, "Produccion", "fallo", 4), publicar(92, "Staging", "bien", 3), publicar(93, "Produccion", "en_curso", 2)] as never, AHORA.toISOString());
    expect(cerrada(await fila())).toContain("Falló al publicar");
    expect(texto(await fila())).toContain("El último intento de publicar falló hace 4 h");
    await deps.repos.guardar("alfa", "cuenta/alfa", [publicar(94, "Produccion", "bien", 1)] as never, AHORA.toISOString());
    expect(await fila()).not.toMatch(/Falló al publicar|El último intento de publicar falló/);
  });
  it("no habla en palabras de programador ni enseña marcas de la máquina", () => {
    const aLaVista = texto(p.slice(p.indexOf("<main"), p.indexOf("Qué significa cada palabra")));
    expect(aLaVista).not.toMatch(/pull request|\bissues?\b|\[skip ci\]/i);
    expect(p).toContain("1 propuesta de cambio abierta");
    expect(p).toContain("1 pendiente abierto");
  });
  it("la bitácora sale corta y dice cuántos más hay", () => {
    const bitacora = p.slice(p.indexOf('id="bitacora"'));
    expect(bitacora.slice(0, bitacora.indexOf('<details class="mas">')).match(/<li/g)).toHaveLength(12);
    expect(bitacora).toContain("Ver 6 más");
  });
});

describe("Historial", () => {
  it("agrupa por día de Panamá y no repite la fecha en cada cambio", async () => {
    const p = await ver(await casa(), "/historial");
    const dias = [...p.matchAll(/<section class="dia-de-cambios"[^>]*>\s*<h2>([^<]+)/g)].map((m) => m[1]);
    expect(dias.length).toBeGreaterThan(1);
    expect(dias[0]).toMatch(/^Hoy, /);
    expect(dias[1]).toMatch(/^Ayer, /);
    expect(new Set(dias).size).toBe(dias.length);
  });
});

describe("Comparar", () => {
  it("tres negocios caben en el celular sin deslizar; una tabla que no cabe lo avisa", async () => {
    const deps = await casa();
    const tres = await ver(deps, "/matriz");
    expect(tres).toContain('class="matriz cabe"');
    expect(tres).not.toContain('class="tenue pista"');
    const pieza = await ver(deps, "/elemento?tipo=modulo&nombre=mod_adjuntos");
    expect(pieza).toContain('class="matriz"');
    expect(pieza).toContain('class="tenue pista"');
  });
  it("explica qué es un módulo donde se usa y pliega lo que está igual en todos, sin perderlo", async () => {
    const p = await ver(await casa(), "/matriz");
    expect(p).toContain("Las piezas de que está hecho cada sistema");
    const pliegue = p.slice(p.indexOf('<details class="mas">'));
    expect(pliegue).toContain("8 que no piden nada");
    for (let i = 0; i < 8; i++) expect(pliegue).toContain(`mod_comun_${i}`);
    expect(p.indexOf("mod_adjuntos")).toBeLessThan(p.indexOf('<details class="mas">'));
  });
  it("si se filtra por un estado, lo pedido no sale plegado", async () => {
    const p = await ver(await casa(), "/matriz?estado=atrasada&sistema=alfa");
    expect(p).toContain("mod_adjuntos");
    expect(p).not.toContain("mod_comun_0");
  });
  it("entre dos, lo primero es la conclusión en una frase", async () => {
    const p = await ver(await casa(), "/diferencias?a=alfa&b=beta&tipo=modulo");
    expect(texto(p.slice(p.indexOf('class="veredicto"'), p.indexOf('class="veredicto"') + 300))).toContain("Son iguales en 8 de 9");
    expect(p.indexOf('class="veredicto"')).toBeLessThan(p.indexOf("mod_adjuntos"));
  });
});

describe("Avisos, uso y foto", () => {
  it("cada aviso es un interruptor con el nombre de lo que enciende, y cambia al tocarlo", async () => {
    const deps = await casa();
    const p = await ver(deps, "/avisos");
    const interruptores = [...p.matchAll(/role="switch" aria-checked="(true|false)" aria-label="([^"]+)"/g)];
    expect(interruptores.length).toBeGreaterThan(5);
    expect(new Set(interruptores.map((m) => m[2])).size).toBe(interruptores.length);
    expect(p).not.toContain(">Apagar<");
    const clase = p.match(/name="clase" value="([^"]+)"/)![1];
    const r = await atender(new Request(`${BASE}/avisos/clase`, { method: "POST", headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clase=${clase}&activo=0` }), deps);
    expect(r.status).toBe(303);
    expect(await ver(deps, "/avisos")).toMatch(new RegExp(`value="${clase}"><input[^>]+value="1"><button[^>]+aria-checked="false"`));
  });
  it("los negocios sin nada que contar van juntos en una línea", async () => {
    expect(texto(await ver(await casa(), "/control"))).toMatch(/Sin cambios ni consultas en estos 30 días: [^.]*Zeta/);
  });
  it("la foto es opcional: el botón de guardar no la exige en ninguna pantalla que la pide", async () => {
    const deps = await casa();
    const id = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente.id;
    for (const ruta of ["/ajustes", "/agentes", `/agentes/editar?id=${id}`]) {
      const p = await ver(deps, ruta);
      const formularios = [...p.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).filter((f) => f.includes('type="file"'));
      expect(formularios.length, ruta).toBeGreaterThan(0);
      for (const f of formularios) expect(f, ruta).toContain("<button formnovalidate>");
    }
  });
});
