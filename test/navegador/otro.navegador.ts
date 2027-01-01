/**
 * Sí, No u Otro (pedido de la persona dueña, 2026-12-31), en un navegador de verdad: «Otro» abre la caja con la hoja, sin
 * JavaScript, y una prueba de texto no ve si se abre. Datos inventados.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { chromium, webkit, type Browser } from "playwright";
import { depsDePrueba } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

let panel: Panel;
let navegador: Browser;
beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  panel = await servirPanel(deps);
  navegador = await (process.env.NAVEGADOR === "webkit" ? webkit : chromium).launch();
}, 60000);
afterAll(async () => { await navegador?.close(); await panel?.cerrar(); });

it("«Otro» abre la caja, «Enter» no manda nada y la respuesta se guarda con sus palabras", async () => {
  const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "dark" })).newPage();
  const foto = async (n: string) => { if (process.env.FOTO) { await p.waitForTimeout(300); await p.screenshot({ path: `${process.env.FOTO}-${n}.png` }); } };
  await p.goto(`${panel.url}/propuestas`);
  const caso = p.locator("section.propuesta").first();
  const tres = [caso.locator("button[value=si]"), caso.locator("button[value=no]"), caso.locator("label.boton")];
  expect(await Promise.all(tres.map((b) => b.innerText()))).toEqual(["Sí", "No", "Otro"]);
  // Los tres en un renglón, del mismo tamaño y dentro de la pantalla.
  const cajas = (await Promise.all(tres.map((b) => b.boundingBox()))).map((c) => c!);
  expect(new Set(cajas.map((c) => `${Math.round(c.y)} ${Math.round(c.height)} ${Math.round(c.width)}`)).size).toBe(1);
  expect(cajas[2].x + cajas[2].width).toBeLessThanOrEqual(390);
  const caja = caso.locator("textarea[name=nota]");
  expect(await caja.isVisible()).toBe(false);
  await foto("cerrado");
  await tres[2].click();
  expect(await caja.isVisible()).toBe(true);
  await caja.fill("Hazlo, pero que no suene de noche");
  await foto("abierto");
  await caja.press("Enter");
  await p.waitForTimeout(300);
  expect(p.url()).toBe(`${panel.url}/propuestas`);
  await caso.locator("button[value=otro]").click();
  await p.waitForURL(/contestada/);
  const aviso = await p.locator(".contestada").innerText();
  expect(aviso).toContain("Contestaste otra cosa");
  expect(aviso).toContain("que no suene de noche");
  await foto("enviado");
});
