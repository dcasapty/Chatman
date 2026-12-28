/**
 * Lo que la auditoría de rendimiento del 2026-12-27 dejó arreglado, medido en un navegador de verdad (docs/PLAN_RENDIMIENTO.md):
 * que abrir Inicio en el celular no gaste en animar lo que no se ve, y que lo que se toca mida 44.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser } from "playwright";
import { depsDePrueba } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const getComputedStyle: any;

const MOTOR = process.env.NAVEGADOR === "webkit" ? webkit : chromium;
const CELULAR = { width: 390, height: 844 };
let panel: Panel;
let navegador: Browser;

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  panel = await servirPanel(deps);
  navegador = await MOTOR.launch();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

/** Los nombres de las animaciones que corren ahora mismo en la página (sin la copia de la barra, que no anima nada). */
const animando = () => [...new Set(document.getAnimations().map((a: any) => String(a.animationName ?? "")))].filter(Boolean);

/** Lo más chico que mide, de alto y de ancho, lo que casa con `selector` y está a la vista. */
function menor(selector: string) {
  const cajas = [...document.querySelectorAll(selector)].filter((e: any) => !e.closest(".reflejo")).map((e: any) => e.getBoundingClientRect()).filter((r: any) => r.width > 1 && r.height > 1);
  return { cuantos: cajas.length, alto: Math.min(...cajas.map((r: any) => r.height)), ancho: Math.min(...cajas.map((r: any) => r.width)) };
}

describe("Inicio no anima lo que no se ve", () => {
  it("en el celular las barras quedan tres pantallas abajo: no crecen al cargar; en pantalla ancha sí", async () => {
    for (const [tamano, crecen] of [[CELULAR, false], [{ width: 1280, height: 900 }, true]] as const) {
      const contexto = await navegador.newContext({ viewport: tamano });
      const pagina = await contexto.newPage();
      await pagina.goto(`${panel.url}/`);
      // Hay barras que animar, y están donde se dijo: en el celular, más abajo de lo que se ve.
      const barras = await pagina.evaluate(() => ({ n: document.querySelectorAll("body>main .barras i").length, y: document.querySelector("body>main .barras")?.getBoundingClientRect().top ?? 0 }));
      expect(barras.n).toBeGreaterThan(10);
      if (!crecen) expect(barras.y).toBeGreaterThan(CELULAR.height);
      expect((await pagina.evaluate(animando)).includes("crecer"), `${tamano.width} de ancho`).toBe(crecen);
      await contexto.close();
    }
  });
});

describe("lo que se toca mide 44", () => {
  const CASOS: Array<[ruta: string, selector: string, que: string]> = [
    ["/chat", ".charla .de-tema", "el título del tema en cada mensaje"],
    ["/chat/hilo?id=1", ".conversacion .pie :is(a,button)", "«Responder» y «Citar»"],
    ["/", ".pulso a:not(.calma a)", "las cifras de lo que espera por ti"],
    ["/recorrido?negocio=alfa", "details.cosa-pide>summary", "«Pedírselo a alguien»"],
    // Fase 5: la fila medía 48 pero el enlace de adentro, que es lo que recibe el toque, 32.
    ["/", ".presentes.en-filas a", "cada agente de «Tu equipo»"],
    ["/", ".tarjeta>h2>a", "el título que lleva a las ramas"],
    ["/mapa", ".mapa-lista li>a", "los enlaces de la lista del mapa"],
  ];
  for (const [ruta, selector, que] of CASOS) {
    it(`${que} (${ruta})`, async () => {
      const contexto = await navegador.newContext({ viewport: CELULAR, hasTouch: true });
      const pagina = await contexto.newPage();
      await pagina.goto(panel.url + ruta);
      // El alto que cuenta es el de la caja que recibe el toque: con relleno y margen negativo, más alta que su renglón.
      const medida = await pagina.evaluate(menor, selector);
      expect(medida.cuantos, selector).toBeGreaterThan(0);
      expect(medida.alto, `alto de ${que}`).toBeGreaterThanOrEqual(44);
      expect(medida.ancho, `ancho de ${que}`).toBeGreaterThanOrEqual(44);
      await contexto.close();
    });
  }
});

describe("los títulos van en orden, para quien usa lector de pantalla", () => {
  /** Los niveles de los títulos de la página, en el orden en que salen (sin la copia de la barra). */
  const niveles = () => [...document.querySelectorAll("body>main :is(h1,h2,h3,h4,h5,h6)")].filter((e: any) => !e.closest(".reflejo")).map((e: any) => Number(e.tagName[1]));
  for (const ruta of ["/", "/propuestas"]) {
    it(`${ruta}: un solo título principal, primero, y ningún salto de nivel`, async () => {
      const contexto = await navegador.newContext({ viewport: CELULAR });
      const pagina = await contexto.newPage();
      await pagina.goto(panel.url + ruta);
      const n: number[] = await pagina.evaluate(niveles);
      expect(n[0], "empieza con el título principal").toBe(1);
      expect(n.filter((x) => x === 1).length, "un solo título principal").toBe(1);
      n.forEach((x, i) => { if (i) expect(x - n[i - 1]!, `del título ${i} al ${i + 1}`).toBeLessThanOrEqual(1); });
      await contexto.close();
    });
  }

  it("el título principal de Inicio no ocupa lugar ni se ve, en el celular y en pantalla ancha", async () => {
    for (const tamano of [CELULAR, { width: 1280, height: 900 }]) {
      const contexto = await navegador.newContext({ viewport: tamano });
      const pagina = await contexto.newPage();
      await pagina.goto(`${panel.url}/`);
      const caja = await pagina.evaluate(() => { const e = document.querySelector("body>main h1"); const c = e.getBoundingClientRect(); return { texto: e.textContent, ancho: c.width, alto: c.height, fuera: getComputedStyle(e).position }; });
      expect(caja).toEqual({ texto: "Inicio", ancho: 1, alto: 1, fuera: "absolute" });
      await contexto.close();
    }
  });
});
