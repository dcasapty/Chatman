/**
 * El Cerebro de Memoria en un navegador de verdad (2026-12-28): la red se dibuja, se filtra al instante, se busca, se
 * elige una lección y su ficha sale al lado; en el teléfono «Explorar» es una hoja. Los datos son inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type Page } from "playwright";
import { type Quien } from "../../src/chat";
import { AHORA, depsDePrueba } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const CAPTURAS = process.env.CAPTURAS;
const QUIENES: Quien[] = [
  { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" },
  { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" },
  { nombre: "Zoe de Zeta", sistema: "zeta", oficio: "programa" },
];
const PIEZAS = ["mod_adjuntos", "mod_avisos", "mod_reportes", "mod_tablero", "mod_base", "mod_cola", "mod_etiquetas"];
const COSAS = ["guardar los archivos en el depósito", "avisar cuando falta una migración", "armar el reporte por tandas", "pintar el tablero sin recargar", "arrancar con la variable puesta", "repartir la cola entre dos", "ordenar las etiquetas por uso"];
const despues = (minutos: number): Date => new Date(AHORA.getTime() + minutos * 60000);

let panel: Panel;
let navegador: Browser;
let compu: Page;
let celular: Page;

const foto = async (p: Page, nombre: string) => { if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${nombre}.png` }); };
const listo = (p: Page) => p.waitForSelector("body > main .mem-cerebro.con-guion .mem-region", { timeout: 15000 });
const tinta = (p: Page) => p.evaluate(`(() => { const c = document.querySelector("body > main .mem-lienzo"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; })()`);

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  const m = deps.memoria;
  let minuto = 60;
  for (let i = 0; i < 36; i++) {
    const quien = QUIENES[i % 3], pieza = PIEZAS[i % PIEZAS.length], cosa = COSAS[(i * 3) % COSAS.length];
    if (i % 4 === 1) await m.registrar(quien, { clase: "falla", titulo: `${pieza}: falla al ${cosa} (caso ${i})`, elemento: pieza, que_se_hizo: `Probé ${cosa} sin esperar.`, resultado: "fallo", donde_fallo: "odoo", sintoma: `ValueError: ${pieza} no pudo ${cosa.split(" ")[0]} en el paso ${i % 3}`, causa: "No se esperó a que terminara lo anterior.", arreglo: `Esperar y volver a ${cosa}.`, modelo: "modelo-grande" }, despues(minuto++));
    else if (i % 9 === 5) await m.registrar(quien, { clase: "regla", titulo: `Regla ${i}: antes de ${cosa} se revisa ${pieza}`, que_se_hizo: `Siempre se revisa ${pieza} antes de ${cosa}.`, resultado: "funciono", modelo: "modelo-grande" }, despues(minuto++));
    else await m.registrar(quien, { clase: "implementacion", titulo: `${pieza}: ${cosa} (paso ${i})`, elemento: pieza, que_se_hizo: `Para ${cosa} heredé el modelo de ${pieza} y probé con scripts/test.sh ${pieza}. Se apoya en ${PIEZAS[(i + 2) % PIEZAS.length]}.`, resultado: "funciono", commit: `abc12${String(i).padStart(2, "0")}f01`, modelo: "modelo-grande" }, despues(minuto++));
  }
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
  compu = await (await navegador.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce" })).newPage();
  celular = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true })).newPage();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe("el Cerebro, en computadora", () => {
  it("Memoria abre en el Cerebro: la red se dibuja y «Explorar» trae las regiones con sus cuentas", async () => {
    expect((await compu.goto(`${panel.url}/memoria`, { waitUntil: "load" }))?.status()).toBe(200);
    await listo(compu);
    // El primer cuadro llega cuando el navegador quiere: se espera a que haya dibujo, no un tiempo fijo.
    await expect.poll(() => tinta(compu), { timeout: 10000 }).toBeGreaterThan(2000);
    expect(await compu.locator("body > main .mem-region").count()).toBe(4);
    expect(await compu.locator("body > main [data-cuenta]").innerText()).toMatch(/^(\d+) DE \1 LECCIONES · \d+ CONEXIONES/i);
    expect(await compu.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await foto(compu, "cerebro-compu-1");
  });

  it("un filtro apaga lo demás al instante, sin recargar, y «Limpiar filtros» lo devuelve", async () => {
    const cuantas = async () => Number((await compu.locator("body > main [data-cuenta]").innerText()).split(" ")[0]);
    const todas = await cuantas();
    await compu.locator("body > main .mem-region", { hasText: "Beta" }).click();
    const deBeta = await cuantas();
    expect(deBeta).toBeGreaterThan(0);
    expect(deBeta).toBeLessThan(todas);
    await compu.locator("body > main .mem-gajos button", { hasText: "Fallas" }).click();
    await foto(compu, "cerebro-compu-1b-filtros");
    expect(await cuantas()).toBeLessThan(deBeta);
    await foto(compu, "cerebro-compu-1b-filtros");
    await compu.locator("body > main .mem-limpiar").click();
    expect(await cuantas()).toBe(todas);
  });

  it("buscar encuentra mientras se escribe y elegir un resultado abre su ficha al lado", async () => {
    await compu.locator("body > main [data-busca]").fill("tablero");
    await compu.waitForSelector("body > main .mem-hallados button");
    await compu.waitForTimeout(700);
    expect(await compu.locator("body > main .mem-hallados button").count()).toBeGreaterThan(1);
    await compu.locator("body > main .mem-hallados button").first().click();
    const ficha = compu.locator("body > main .mem-ficha");
    await expect.poll(() => ficha.isVisible()).toBe(true);
    expect((await ficha.innerText()).toLowerCase()).toContain("tablero");
    expect(await ficha.locator("a.boton", { hasText: "Abrir la lección" }).getAttribute("href")).toMatch(/^\/memoria\/leccion\?id=\d+$/);
    expect(await ficha.innerText()).toContain("reporte por comprobar");
    await foto(compu, "cerebro-compu-2-ficha");
    await compu.locator("body > main .mem-ficha button", { hasText: "Ver su vecindario" }).click();
    expect(await compu.locator("body > main [data-cuenta]").innerText()).not.toMatch(/^(\d+) DE \1 /i);
    await foto(compu, "cerebro-compu-3-vecindario");
  });

  it("tocar un punto del dibujo lo elige", async () => {
    await compu.goto(`${panel.url}/memoria?vista=mapa`, { waitUntil: "load" });
    await listo(compu);
    await compu.locator("body > main [data-busca]").fill("");
    const punto = (await compu.evaluate(`(() => { const r = document.querySelector("body > main .mem-lienzo").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`)) as { x: number; y: number; w: number; h: number };
    // Se barre el centro hasta dar con un punto: la red está ahí.
    let abierta = false;
    for (let dy = -120; dy <= 120 && !abierta; dy += 12) for (let dx = -160; dx <= 160 && !abierta; dx += 12) { await compu.mouse.click(punto.x + punto.w / 2 + 75 + dx, punto.y + punto.h / 2 + dy); abierta = await compu.locator("body > main .mem-ficha").isVisible(); }
    expect(abierta).toBe(true);
  });
});

describe("el Cerebro, en un teléfono", () => {
  it("cabe en el ancho, «Explorar» abre como hoja y lo que se toca mide lo que pide un dedo", async () => {
    await celular.goto(`${panel.url}/memoria`, { waitUntil: "load" });
    await celular.waitForSelector("body > main .mem-cerebro.con-guion");
    expect(await celular.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await expect.poll(() => tinta(celular), { timeout: 10000 }).toBeGreaterThan(1000);
    await foto(celular, "cerebro-celular-1");
    await celular.locator("body > main .mem-abrir").tap();
    await celular.waitForSelector("body > main .mem-explorar.abierto .mem-region");
    expect(await celular.evaluate("parseFloat(getComputedStyle(document.querySelector('body > main [data-busca]')).fontSize)")).toBeGreaterThanOrEqual(16);
    for (const b of await celular.locator("body > main .mem-region").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await foto(celular, "cerebro-celular-2-explorar");
    await celular.locator("body > main .mem-lista summary").tap();
    await celular.locator("body > main .mem-items button").first().tap();
    await expect.poll(() => celular.locator("body > main .mem-ficha").isVisible()).toBe(true);
    expect(await celular.locator("body > main .mem-explorar").isVisible()).toBe(false);
    await foto(celular, "cerebro-celular-3-ficha");
  });
});

describe("el editor de Memoria, en pantalla", () => {
  it("desde la ficha del Cerebro se llega a editar; el formulario cabe, sus cajas no bajan de 16 px y guarda", async () => {
    for (const [p, nombre] of [[compu, "compu"], [celular, "celular"]] as const) {
      await p.goto(`${panel.url}/memoria/editar?id=1`, { waitUntil: "load" });
      expect(await p.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
      const chicas = await p.evaluate("[...document.querySelectorAll('body > main .mem-editor :is(input:not([type=hidden]),select,textarea)')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length");
      expect(chicas).toBe(0);
      await foto(p, `editor-${nombre}-1-editar`);
      await p.goto(`${panel.url}/memoria/nueva`, { waitUntil: "load" });
      expect(await p.locator("body > main .mem-editor select[name=sistema] option").count()).toBeGreaterThan(1);
      await foto(p, `editor-${nombre}-2-nueva`);
    }
    await compu.goto(`${panel.url}/memoria/editar?id=1`, { waitUntil: "load" });
    await compu.locator("body > main .mem-editor input[name=titulo]").fill("mod_adjuntos: guardar los archivos, corregido en pantalla");
    await Promise.all([compu.waitForNavigation(), compu.locator("body > main .mem-editor button").click()]);
    expect(compu.url()).toContain("/memoria/leccion?id=1");
    expect(await compu.locator("body > main").textContent()).toContain("Corregida por");
  });
});

