/**
 * Lo de la quinta tanda que solo se sabe midiendo (2026-12-27): el interruptor cabe en el dedo, la primera columna se queda quieta al
 * deslizar la tabla, los enlaces del Historial y de Versiones se tocan bien, y un formulario con foto se envía aunque no se elija una.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type Page } from "playwright";
import { AHORA, depsDePrueba, enviarFicha, ficha, LLAVES, modulo } from "../datos";
import { atender } from "../../src/handler";
import { sembrar, servirPanel, type Panel } from "./servidor";

/** Lo poco de la página que se usa aquí: el `tsconfig` no trae los tipos del navegador (chocan con los del Worker). */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
declare const document: any;
declare const innerWidth: number;
declare function getComputedStyle(elemento: unknown): { backgroundColor: string };

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
let panel: Panel;
let navegador: Browser;
let pagina: Page;
const ir = async (ruta: string): Promise<void> => expect((await pagina.goto(`${panel.url}${ruta}`, { waitUntil: "load" }))?.status(), ruta).toBe(200);

beforeAll(async () => {
  LLAVES.zeta ??= "llave-de-zeta-para-probar-123456";
  const deps = depsDePrueba();
  await sembrar(deps);
  expect((await atender(enviarFicha(deps, "zeta", ficha("zeta", [modulo("mod_adjuntos", "19.0.0.9", { "models/a.py": "z" })])), deps)).status).toBe(200);
  await deps.registro.cargar(AHORA);
  const alfa = deps.registro.activos.find((s) => s.id === "alfa")!;
  await deps.registro.editar("alfa", { nombre: alfa.nombre, salud_url: alfa.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
  await deps.repos.guardar("alfa", "cuenta/alfa", Array.from({ length: 4 }, (_, i) => ({ clase: "commit", ref: `a${i}`.padEnd(40, "0"), titulo: `Cambio ${i}`, estado: "", commit_ref: "", cuando: new Date(AHORA.getTime() - (i + 1) * 3600000).toISOString(), autor: "cuenta", propuesta: "", padres: "" })) as never, AHORA.toISOString());
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
  pagina = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" })).newPage();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe(`la quinta tanda, medida (${MOTOR})`, () => {
  it("el interruptor mide 44 de alto y su perilla se mueve al apagarlo", async () => {
    await ir("/avisos");
    const paso = pagina.locator("button.paso").first();
    const lugar = async (): Promise<number> => (await paso.locator("i").boundingBox())!.x - (await paso.boundingBox())!.x;
    expect((await paso.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const encendido = await lugar();
    await Promise.all([pagina.waitForNavigation(), paso.click()]);
    expect(await pagina.locator("button.paso").first().getAttribute("aria-checked")).toBe("false");
    expect(encendido - (await lugar())).toBeGreaterThan(15);
  });

  it("los enlaces del Historial y de la bitácora se tocan con el dedo, y nada se sale de lado", async () => {
    for (const [ruta, enlaces] of [["/historial", ".cambio h3 a"], ["/versiones", ".bitacora a"]] as const) {
      await ir(ruta);
      const altos = await pagina.locator(enlaces).evaluateAll((x) => x.map((e) => e.getBoundingClientRect().height));
      expect(altos.length, ruta).toBeGreaterThan(0);
      expect(Math.min(...altos), ruta).toBeGreaterThanOrEqual(44);
      expect(await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth), ruta).toBeLessThanOrEqual(0);
    }
  });

  it("al deslizar una tabla que no cabe, el nombre del negocio se queda quieto y tapa lo que pasa por debajo", async () => {
    await ir("/elemento?tipo=modulo&nombre=mod_adjuntos");
    const r = await pagina.evaluate(() => {
      const caja = document.querySelector(".desliza")!;
      const nombre = caja.querySelector("tbody th")!;
      const antes = nombre.getBoundingClientRect().left;
      caja.scrollLeft = 200;
      return { corrio: caja.scrollLeft, movio: Math.abs(nombre.getBoundingClientRect().left - antes), fondo: getComputedStyle(nombre).backgroundColor };
    });
    expect(r.corrio).toBeGreaterThan(50);
    expect(r.movio).toBeLessThan(2);
    expect(r.fondo).not.toMatch(/, 0\)$|transparent/);
  });

  it("guardar el perfil sin elegir foto funciona, y al elegirla se dice", async () => {
    await ir("/ajustes");
    const formulario = pagina.locator("form", { has: pagina.locator("input[type=file]") }).first();
    if ((await formulario.count()) === 0) throw new Error("no salió el campo de la foto");
    await pagina.evaluate(() => document.querySelectorAll("details").forEach((d: { open: boolean }) => (d.open = true)));
    const lista = formulario.locator(".foto-lista");
    expect(await lista.isVisible()).toBe(false);
    await formulario.locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("no importa") });
    expect(await lista.isVisible()).toBe(true);
    await formulario.locator("input[type=file]").setInputFiles([]);
    await Promise.all([pagina.waitForNavigation(), formulario.locator("button[formnovalidate]").click()]);
    expect(await pagina.locator("main").innerText()).not.toContain("algo falló");
  });
});
