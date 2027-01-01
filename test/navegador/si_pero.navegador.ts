/**
 * «Sí, pero…» y «No, pero…» (pedido de la persona dueña, 2026-12-31), en un navegador de verdad: lo hace la hoja, sin
 * JavaScript, y una prueba de texto no ve si los botones cambian. Datos inventados.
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

it("al escribir, los botones dicen «pero», y «Enter» no manda un sí", async () => {
  const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "dark" })).newPage();
  await p.goto(`${panel.url}/propuestas`);
  const caso = p.locator("section.propuesta").first();
  const boton = (que: string) => caso.locator(`button[value=${que}]`);
  expect(await boton("si").innerText()).toBe("Sí");
  await caso.locator("textarea[name=nota]").fill("no uses el teléfono de noche");
  expect(await boton("si").innerText()).toBe("Sí, pero…");
  expect(await boton("no").innerText()).toBe("No, pero…");
  expect(await boton("despues").innerText()).toBe("Después");
  await caso.locator("textarea[name=nota]").press("Enter");
  await p.waitForTimeout(300);
  expect(p.url()).toBe(`${panel.url}/propuestas`);
  // Los tres caben en la pantalla, en un solo renglón.
  const cajas = await Promise.all(["si", "no", "despues"].map((q) => boton(q).boundingBox()));
  expect(new Set(cajas.map((c) => Math.round(c!.y))).size).toBe(1);
  for (const c of cajas) expect(c!.x + c!.width).toBeLessThanOrEqual(390);
  if (process.env.FOTO) { await boton("si").scrollIntoViewIfNeeded(); await p.mouse.wheel(0, 160); await p.waitForTimeout(300); await p.screenshot({ path: process.env.FOTO }); }
  await boton("no").click();
  await p.waitForURL(/contestada/);
  expect(await p.locator(".contestada").innerText()).toContain("Dijiste que no");
  expect(await p.locator(".contestada").innerText()).toContain("no uses el teléfono de noche");
});
