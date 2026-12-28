/**
 * Memoria en un teléfono de verdad (2026-12-28): la lista, el mapa y la biblioteca caben en el ancho, lo que se toca mide
 * lo que pide un dedo y tocar un punto del mapa abre su lección debajo. Los datos son inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import { type Quien } from "../../src/chat";
import { leerFicha } from "../../src/tipos";
import { AHORA, depsDePrueba, ficha } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const CAPTURAS = process.env.CAPTURAS;
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const ZOE: Quien = { nombre: "Zoe de Zeta", sistema: "zeta", oficio: "programa" };
const despues = (minutos: number): Date => new Date(AHORA.getTime() + minutos * 60000);
const ERROR = "psycopg2.errors.UndefinedColumn: column adj_destino of relation ir_attachment does not exist";

let panel: Panel;
let navegador: Browser;
let contexto: BrowserContext;
let pagina: Page;
let falla = 0;

const cabe = (p: Page) => p.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
const foto = async (p: Page, nombre: string, entera = false) => { if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: entera }); };

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  const m = deps.memoria;
  // Una pieza con historia: cómo se hizo, la falla que dio, quien la arregló después y quien copió la idea.
  const buena = (await m.registrar(ANA, { clase: "implementacion", titulo: "mod_adjuntos: guardar los archivos en el depósito", elemento: "mod_adjuntos", que_se_hizo: "1) Heredé el modelo en models/adjunto.py. 2) Añadí la variable al arranque. 3) Probé con scripts/test.sh mod_adjuntos.", resultado: "funciono", commit: "abc1234f01", modelo: "modelo-grande" }, despues(60))).leccion;
  falla = (await m.registrar(ANA, { clase: "falla", titulo: "mod_adjuntos: el arranque revienta si la migración no corrió", elemento: "mod_adjuntos", que_se_hizo: "Desplegué sin esperar la migración.", resultado: "fallo", donde_fallo: "odoo", sintoma: ERROR, causa: "El arranque no actualiza el módulo si la versión no sube.", arreglo: "Subir la versión del manifiesto para que corra la migración.", modelo: "modelo-grande" }, despues(61))).leccion.id;
  await m.registrar(BETO, { clase: "falla", titulo: "mod_adjuntos: la misma columna que falta, al copiarlo a beta", elemento: "mod_adjuntos", que_se_hizo: "Copié el módulo de alfa sin subir la versión.", resultado: "fallo", donde_fallo: "odoo", sintoma: ERROR, causa: "La migración no corre si la versión es la misma.", arreglo: "Subir la versión y volver a arrancar.", modelo: "modelo-grande" }, despues(62));
  const avisos = (await m.registrar(BETO, { clase: "implementacion", titulo: "mod_avisos: avisar cuando falta una migración", elemento: "mod_avisos", que_se_hizo: "Antes de arrancar comparo la versión del manifiesto con la instalada, igual que en mod_adjuntos, y aviso si la migración no corrió.", resultado: "funciono", commit: "abc1234f02", modelo: "modelo-grande" }, despues(63))).leccion;
  await m.registrar(ZOE, { clase: "implementacion", titulo: "mod_avisos: el aviso también llega al chat", elemento: "mod_avisos", que_se_hizo: "Sumé un mensaje al chat cuando falta una migración, encima de lo que ya hacía mod_avisos.", resultado: "funciono", commit: "abc1234f03", modelo: "modelo-grande" }, despues(64));
  await m.registrar(BETO, { clase: "regla", titulo: "Nunca se despliega con migraciones pendientes", que_se_hizo: "Se corre la lista de migraciones pendientes antes de cada despliegue y se espera a que termine.", resultado: "funciono", modelo: "modelo-grande" }, despues(65));
  await m.registrar(ZOE, { clase: "regla", titulo: "El depósito de archivos tiene un nombre por sistema", que_se_hizo: "Cada sistema usa su propio depósito para los archivos de mod_adjuntos: nunca se comparte entre negocios.", resultado: "funciono", modelo: "modelo-grande" }, despues(66));
  await m.registrar(ZOE, { clase: "falla", titulo: "mod_reportes: el reporte sale en blanco con muchas filas", elemento: "mod_reportes", que_se_hizo: "Pedí el reporte entero de una vez.", resultado: "fallo", donde_fallo: "odoo", sintoma: "MemoryError: el proceso se quedó sin memoria al armar el reporte", causa: "Se cargan todas las filas en memoria.", arreglo: "Armar el reporte por tandas de quinientas filas.", modelo: "modelo-grande" }, despues(67));
  // Dos quedan comprobadas por otro sistema y una, en duda.
  await m.confirmar(BETO, buena.id, { veredicto: "me_funciono", commit: "abc1234f04" }, despues(70));
  await m.confirmar(ANA, avisos.id, { veredicto: "me_funciono", commit: "abc1234f05" }, despues(71));
  await deps.almacen.guardarFicha(leerFicha({ ...ficha("beta", []), commits: [{ sha: "abc1234f04".padEnd(40, "0"), fecha: despues(72).toISOString() }] }), AHORA.toISOString());
  await deps.almacen.guardarFicha(leerFicha({ ...ficha("alfa", []), commits: [{ sha: "abc1234f05".padEnd(40, "0"), fecha: despues(72).toISOString() }] }), AHORA.toISOString());
  await m.revisarPruebas("beta");
  await m.revisarPruebas("alfa");
  await m.confirmar(ZOE, 3, { veredicto: "me_fallo", donde_fallo: "cloudflare", nota: "El despliegue no encontró el depósito." }, despues(73));
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
  contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: "dark", reducedMotion: "reduce", userAgent: IPHONE, hasTouch: true });
  pagina = await contexto.newPage();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe("Memoria, en un teléfono", () => {
  it("la lista cabe, la caja de buscar no baja de 16 px y las tres vistas se tocan con el dedo", async () => {
    expect((await pagina.goto(`${panel.url}/memoria?vista=lista`, { waitUntil: "load" }))?.status()).toBe(200);
    expect(await cabe(pagina)).toBe(true);
    expect(await pagina.evaluate("parseFloat(getComputedStyle(document.querySelector('body > main .mem-buscar input')).fontSize)")).toBeGreaterThanOrEqual(16);
    for (const caja of await pagina.locator("body > main .mem-vistas a").all()) expect((await caja.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await foto(pagina, "memoria-1-lista");
  });

  it("buscar con otras palabras encuentra, y pinta lo que encontró", async () => {
    await pagina.locator("body > main .mem-buscar input").fill("migraciones pendientes");
    await Promise.all([pagina.waitForNavigation(), pagina.locator("body > main .mem-buscar button").click()]);
    expect(await pagina.locator("body > main mark").count()).toBeGreaterThan(0);
    expect(await cabe(pagina)).toBe(true);
    await foto(pagina, "memoria-2-buscar");
  });

  it("sin el guion queda el mapa quieto: cabe, y tocar un punto abre su lección debajo con las que se conectan", async () => {
    // El Cerebro se mueve con su guion (test/navegador/cerebro.navegador.ts). A quien no lo corre le queda este dibujo.
    const quieto = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: "dark", reducedMotion: "reduce", userAgent: IPHONE, hasTouch: true, javaScriptEnabled: false });
    const pagina = await quieto.newPage();
    expect((await pagina.goto(`${panel.url}/memoria?vista=mapa`, { waitUntil: "load" }))?.status()).toBe(200);
    expect(await cabe(pagina)).toBe(true);
    const visibles = pagina.locator("body > main .mem-mapa svg:visible");
    expect(await visibles.count()).toBe(1);
    await foto(pagina, "memoria-3-mapa");
    const punto = pagina.locator(`body > main .mem-mapa svg:visible a[href*="id=${falla}#"]`);
    // El punto es chico; lo que se toca es su redondel invisible.
    expect((await punto.locator(".mem-toque").boundingBox())!.width).toBeGreaterThanOrEqual(30);
    await Promise.all([pagina.waitForNavigation(), punto.click({ force: true })]);
    expect(new URL(pagina.url()).searchParams.get("id")).toBe(String(falla));
    await expect.poll(() => pagina.locator("body > main #elegida").isVisible()).toBe(true);
    expect(await pagina.locator("body > main #elegida .mem-vecinas li").count()).toBeGreaterThan(0);
    expect(await cabe(pagina)).toBe(true);
    await foto(pagina, "memoria-4-mapa-elegida");
    await pagina.locator("body > main .mem-mapa").scrollIntoViewIfNeeded();
    await pagina.evaluate("document.querySelector('body > main .mem-mapa').scrollIntoView({ block: 'start' })");
    await foto(pagina, "memoria-4b-mapa-con-elegida");
    await quieto.close();
  });

  it("la biblioteca tiene un estante por pieza y abre sus lecciones", async () => {
    expect((await pagina.goto(`${panel.url}/memoria?vista=piezas`, { waitUntil: "load" }))?.status()).toBe(200);
    expect(await cabe(pagina)).toBe(true);
    await foto(pagina, "memoria-5-biblioteca");
    await Promise.all([pagina.waitForNavigation(), pagina.locator('body > main .mem-estante[href*="pieza=mod_adjuntos"]').click()]);
    expect((await pagina.locator("body > main").textContent())!.toLowerCase()).toContain("el arranque revienta");
    expect(await cabe(pagina)).toBe(true);
  });

  it("la lección dice con cuáles se conecta", async () => {
    expect((await pagina.goto(`${panel.url}/memoria/leccion?id=${falla}`, { waitUntil: "load" }))?.status()).toBe(200);
    expect(await pagina.locator("body > main").textContent()).toContain("Conectadas con esta");
    expect(await cabe(pagina)).toBe(true);
    await foto(pagina, "memoria-6-leccion", true);
  });

  it("en una pantalla ancha el mapa quieto usa el dibujo ancho", async () => {
    const ancha = await contexto.browser()!.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: "dark", reducedMotion: "reduce", javaScriptEnabled: false });
    await ancha.goto(`${panel.url}/memoria?vista=mapa&id=${falla}`, { waitUntil: "load" });
    expect(await ancha.locator("body > main .mem-mapa svg:visible").count()).toBe(1);
    expect((await ancha.locator("body > main .mem-mapa svg:visible").boundingBox())!.width).toBeGreaterThan(700);
    expect(await cabe(ancha)).toBe(true);
    await ancha.evaluate("document.querySelector('body > main .mem-vistas').scrollIntoView({ block: 'start' })");
    await foto(ancha, "memoria-7-mapa-ancho");
    await ancha.close();
  });
});
