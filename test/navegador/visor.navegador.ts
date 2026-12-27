/**
 * El visor de imágenes en un navegador de verdad, con medidas de celular y de computadora: la imagen se abre en la misma ventana con
 * «Cerrar» a la vista, se pasa de una a otra tocando cada lado, y lo que se estaba escribiendo sigue ahí al volver. Datos inventados.
 */
import { deflateSync } from "node:zlib";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Quien } from "../../src/chat";
import { AHORA, depsDePrueba } from "../datos";
import { servirPanel, type Panel } from "./servidor";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const window: any;
declare function getComputedStyle(elemento: unknown): any;

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };

/** Un PNG de verdad, de un solo color: el navegador lo dibuja. */
function png(ancho: number, alto: number, [r, g, b]: [number, number, number]): Uint8Array {
  const tabla = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (datos: Buffer): number => {
    let c = 0xffffffff;
    for (const x of datos) c = tabla[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer): Buffer => {
    const cuerpo = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const suma = Buffer.alloc(4);
    suma.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([largo, cuerpo, suma]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera.set([8, 2, 0, 0, 0], 8);
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(ancho * 3, Buffer.from([r, g, b]))]);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo("IHDR", cabecera), trozo("IDAT", deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)))), trozo("IEND", Buffer.alloc(0))]));
}

let panel: Panel;
let navegador: Browser;
let hilo = 0;
const abiertos: BrowserContext[] = [];

async function abrir(ruta: string, celular = true): Promise<Page> {
  const contexto = await navegador.newContext(celular ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, reducedMotion: "reduce" } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  abiertos.push(contexto);
  const pagina = await contexto.newPage();
  expect((await pagina.goto(`${panel.url}${ruta}`, { waitUntil: "load" }))?.status(), `${ruta} no abrió`).toBe(200);
  return pagina;
}
const cual = (pagina: Page) => new URL(pagina.url()).searchParams.get("id");
/** Toca (o hace clic) en un punto de la pantalla, medido en partes de su ancho y de su alto. */
async function tocar(pagina: Page, x: number, y: number): Promise<void> {
  const { width, height } = pagina.viewportSize()!;
  await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.mouse.click(width * x, height * y)]);
}

beforeAll(async () => {
  const deps = depsDePrueba();
  await deps.chat.crearAgente({ nombre: ANA.nombre, sistema: "alfa", oficio: "programa" }, AHORA);
  await deps.chat.crearAgente({ nombre: BETO.nombre, sistema: "beta", oficio: "programa" }, AHORA);
  hilo = (await deps.chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío. Van las capturas." }, AHORA)).hilo.id;
  const colores: Array<[number, number, number]> = [[255, 140, 66], [31, 165, 149], [120, 120, 130]];
  for (let i = 0; i < 3; i++) {
    const quien = i % 2 ? ANA : BETO;
    const { mensaje } = await deps.chat.responder(quien, hilo, `Captura ${i + 1} de mod_adjuntos, tomada en la tienda de prueba.`, new Date(AHORA.getTime() + (i + 1) * 60000), { conAdjuntos: true });
    // Una alta, una ancha y una cuadrada: el visor tiene que enseñar entera cualquiera.
    await deps.media.guardar({ nombre: `pantalla-${i + 1}.png`, tipo: "image/png", contenido: png([600, 1600, 900][i]!, [1300, 500, 900][i]!, colores[i]!) }, { hilo, mensaje, autor: quien.nombre }, AHORA);
  }
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
});
afterEach(async () => {
  for (const c of abiertos.splice(0)) await c.close();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe("el visor de imágenes en el celular", () => {
  it("tocar una imagen la abre entera en la misma ventana, con Cerrar a la vista y sin la barra encima", async () => {
    const pagina = await abrir(`/chat/hilo?id=${hilo}`);
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator("body > main .adjunto .foto").first().click()]);
    expect(new URL(pagina.url()).pathname).toBe("/chat/imagen");
    expect(pagina.context().pages()).toHaveLength(1);
    const medidas = await pagina.evaluate(() => {
      const caja = (s: string) => document.querySelector(s)?.getBoundingClientRect();
      const imagen = document.querySelector(".visor img");
      const cerrar = caja(".visor .cerrar");
      return { cerrar: { x: cerrar.x, y: cerrar.y, alto: cerrar.height, ancho: cerrar.width }, lienzo: caja(".visor .lienzo").height, cargo: imagen.complete && imagen.naturalWidth > 0, barra: getComputedStyle(document.querySelector(".cabecera")).display, encima: document.elementFromPoint(cerrar.x + cerrar.width / 2, cerrar.y + cerrar.height / 2)?.className };
    });
    expect(medidas.cargo).toBe(true);
    expect(medidas.barra).toBe("none");
    expect(medidas.cerrar.y).toBeGreaterThanOrEqual(0);
    expect(medidas.cerrar.alto).toBeGreaterThanOrEqual(44);
    expect(medidas.encima).toBe("cerrar");
    expect(medidas.lienzo).toBeGreaterThan(600);
  });

  it("tocar la derecha pasa a la siguiente, tocar la izquierda a la anterior, y en los extremos no hay a dónde ir", async () => {
    const pagina = await abrir(`/chat/imagen?id=1&v=${encodeURIComponent(`/chat/hilo?id=${hilo}`)}`);
    expect(await pagina.locator(".visor .lado.antes").count()).toBe(0);
    await tocar(pagina, 0.8, 0.5);
    expect(cual(pagina)).toBe("2");
    expect(await pagina.locator(".visor .cuenta").innerText()).toBe("2 de 3");
    await tocar(pagina, 0.8, 0.7);
    expect(cual(pagina)).toBe("3");
    expect(await pagina.locator(".visor .lado.despues").count()).toBe(0);
    await tocar(pagina, 0.2, 0.3);
    expect(cual(pagina)).toBe("2");
    await tocar(pagina, 0.2, 0.5);
    expect(cual(pagina)).toBe("1");
  });

  it("Cerrar regresa al tema, al mensaje de esa imagen, aunque se haya pasado por varias", async () => {
    const pagina = await abrir(`/chat/imagen?id=1&v=${encodeURIComponent(`/chat/hilo?id=${hilo}`)}`);
    await tocar(pagina, 0.8, 0.5);
    const mensaje = await pagina.locator(".visor .cerrar").getAttribute("href");
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator(".visor .cerrar").click()]);
    expect(new URL(pagina.url()).pathname + new URL(pagina.url()).search).toBe(`/chat/hilo?id=${hilo}`);
    expect(new URL(pagina.url()).hash).toBe(mensaje!.slice(mensaje!.indexOf("#")));
  });

  it("lo que se estaba escribiendo sigue en la caja al volver de ver una imagen", async () => {
    const pagina = await abrir(`/chat/hilo?id=${hilo}`);
    await pagina.locator("body > main textarea[name=texto]").fill("Estaba escribiendo esto cuando abrí la captura.");
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator("body > main .adjunto .foto").first().click()]);
    expect(new URL(pagina.url()).pathname).toBe("/chat/imagen");
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator(".visor .cerrar").click()]);
    expect(await pagina.locator("body > main textarea[name=texto]").inputValue()).toBe("Estaba escribiendo esto cuando abrí la captura.");
    await pagina.locator("body > main textarea[name=texto]").fill("");
  });
});

describe("el visor de imágenes en la computadora", () => {
  it("las flechas de los bordes se ven y pasan de una a otra con un clic", async () => {
    const pagina = await abrir(`/chat/imagen?id=2&v=${encodeURIComponent(`/chat/hilo?id=${hilo}`)}`, false);
    const flechas = await pagina.evaluate(() => [...document.querySelectorAll(".visor .lado span")].map((f: any) => ({ ancho: f.getBoundingClientRect().width, x: f.getBoundingClientRect().x })));
    expect(flechas).toHaveLength(2);
    expect(flechas[0]!.ancho).toBeGreaterThanOrEqual(44);
    expect(flechas[0]!.x).toBeLessThan(100);
    expect(flechas[1]!.x).toBeGreaterThan(1100);
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator(".visor .lado.despues span").click()]);
    expect(cual(pagina)).toBe("3");
    await Promise.all([pagina.waitForNavigation({ waitUntil: "load" }), pagina.locator(".visor .lado.antes span").click()]);
    expect(cual(pagina)).toBe("2");
  });
});
