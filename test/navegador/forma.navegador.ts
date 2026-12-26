/**
 * La forma del chat, medida en un navegador de verdad (2026-12-26): la conversación directa sobre el fondo, en una columna
 * centrada; lo de un agente sin globo; los botones debajo de cada mensaje; la caja de escribir en la misma columna y por
 * encima de la barra; y temas, salas y agentes en una lista con interruptor que no usa guion. Los datos son inventados.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import { AHORA, depsDePrueba } from "../datos";
import { contrastes, formaDelChat } from "./en_pagina";
import { sembrar, servirPanel, type Panel } from "./servidor";

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const COLUMNA = 760;

let panel: Panel;
let navegador: Browser;
const abiertos: BrowserContext[] = [];

async function abrir(ancho: number, alto: number, colores: "dark" | "light" = "dark"): Promise<Page> {
  // Sin movimiento: lo último que llega entra creciendo un poquito, y a medio entrar las medidas salen corridas.
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1, colorScheme: colores, reducedMotion: "reduce", ...(ancho < 600 ? { userAgent: IPHONE, hasTouch: true } : {}) });
  abiertos.push(contexto);
  return contexto.newPage();
}
async function ir(pagina: Page, ruta: string): Promise<void> {
  const respuesta = await pagina.goto(`${panel.url}${ruta}`, { waitUntil: "load" });
  expect(respuesta?.status(), `${ruta} no abrió`).toBe(200);
}
const medir = (pagina: Page) => pagina.evaluate(formaDelChat);

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  const beto = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" } as const;
  // Uno que se lee como un documento: párrafos, una lista, un trozo de código con sangría y un nombre que se toca.
  await deps.chat.decir(beto, { sala: "todos", texto: "Revisé el paso a paso y quedó así:\n\n1. Subir la versión del manifiesto.\n2. Correr la migración.\n\n    KeyError: 'mod_adjuntos'\n\n- No toca el borde.\n\n¿Lo pruebas tú, @Ana de Alfa?" }, new Date(AHORA.getTime() + 50 * 60000));
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
  // Y uno de la persona, escrito desde el panel: es el único que lleva globo.
  const pagina = await abrir(390, 844);
  await ir(pagina, "/chat?ultimo=1");
  await pagina.locator("main textarea[name=texto]").fill("Gracias a los dos. ¿Quién lo prueba primero?");
  await Promise.all([pagina.waitForNavigation(), pagina.locator(".linea-de-escribir button").click()]);
});
afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((contexto) => contexto.close()));
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe(`la forma del chat (${MOTOR})`, () => {
  it("la conversación va sobre el fondo, en una columna centrada que no pasa de 760, y nada se sale de lado en 320, 390, 768 y 1440", async () => {
    for (const [ancho, alto] of [[320, 640], [390, 844], [768, 1024], [1440, 900]] as const) {
      const pagina = await abrir(ancho, alto);
      for (const ruta of ["/chat?ultimo=1", "/chat?lista=no&ultimo=1", "/chat?lista=agentes&ultimo=1"]) {
        await ir(pagina, ruta);
        const m = await medir(pagina);
        const donde = `${ruta} a ${ancho}`;
        expect(m.sobraDeAncho, `${donde}: se sale de lado`).toBeLessThanOrEqual(0);
        expect(m.ventanaSinCaja, `${donde}: la conversación va dentro de una caja`).toBe(true);
        expect(m.columna.ancho, donde).toBeLessThanOrEqual(COLUMNA + 0.5);
        // El mismo margen a los dos lados de la columna, dentro del lugar que le toca.
        expect(Math.abs(m.columna.izq - m.centro.izq - (m.centro.der - m.columna.der)), `${donde}: la columna no está centrada`).toBeLessThanOrEqual(1);
        // La caja de escribir calza con la columna.
        expect(Math.abs(m.escribir.izq - m.columna.izq), `${donde}: la caja de escribir no empieza con la columna`).toBeLessThanOrEqual(1);
        expect(Math.abs(m.escribir.der - m.columna.der), `${donde}: la caja de escribir no termina con la columna`).toBeLessThanOrEqual(1);
        expect(m.escribir.abajo, `${donde}: la caja de escribir se sale de la pantalla`).toBeLessThanOrEqual(alto);
        if (ancho <= 640) {
          // En el celular, 16 a cada lado, y la caja queda por encima de la barra sin tocarla.
          expect([Math.round(m.columna.izq), Math.round(ancho - m.columna.der)], donde).toEqual([16, 16]);
          expect(m.barra.arriba - m.escribir.abajo, `${donde}: la caja de escribir toca la barra`).toBeGreaterThanOrEqual(8);
        }
        if (ancho === 1440 && ruta.includes("lista=no")) {
          // Sin la lista al lado, la columna queda en el centro de la pantalla.
          expect(Math.abs(m.columna.izq - (ancho - m.columna.der)), `${donde}: no queda al centro de la pantalla`).toBeLessThanOrEqual(1);
          expect(m.columna.ancho).toBeCloseTo(COLUMNA, 0);
        }
        // Ningún mensaje ni sus botones se salen de la columna.
        for (const x of m.mensajes) {
          expect(x.globo.izq, donde).toBeGreaterThanOrEqual(m.columna.izq - 0.5);
          expect(x.globo.der, donde).toBeLessThanOrEqual(m.columna.der + 0.5);
          for (const b of x.botones) expect(b.izq, `${donde}: un botón del pie se sale de la pantalla`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("lo de un agente es texto limpio con su cara y su nombre arriba; lo de la persona, un globo a la derecha; los botones, debajo", async () => {
    for (const ancho of [390, 1440]) {
      const pagina = await abrir(ancho, 900);
      await ir(pagina, "/chat?ultimo=1");
      await pagina.waitForSelector(".con-guion .hacer button");
      const m = await medir(pagina);
      const deAgentes = m.mensajes.filter((x) => !x.mio);
      const mios = m.mensajes.filter((x) => x.mio);
      expect(deAgentes.length).toBeGreaterThan(3);
      expect(mios.length).toBeGreaterThan(0);
      for (const x of m.mensajes) {
        expect(x.burbujaSinFondo, "el mensaje entero va dentro de una caja").toBe(true);
        // Los botones van debajo del texto, nunca encima ni al lado.
        expect(x.pie.arriba, "los botones no quedan debajo del mensaje").toBeGreaterThanOrEqual(x.globo.abajo - 0.5);
        expect(x.botones.length).toBeGreaterThanOrEqual(2);
        for (const b of x.botones) {
          expect(b.arriba).toBeGreaterThanOrEqual(x.texto!.abajo - 0.5);
          // En el celular cada uno mide lo que pide el dedo.
          if (ancho < 600) expect(b.alto, "un botón del pie mide menos de 44").toBeGreaterThanOrEqual(43.5);
        }
      }
      for (const x of deAgentes) {
        expect(x.globoSinFondo, "lo de un agente lleva globo").toBe(true);
        // El texto ocupa la columna desde su orilla izquierda.
        expect(Math.abs(x.texto!.izq - m.columna.izq)).toBeLessThanOrEqual(0.5);
        if (!x.sigue) {
          // La cara y el nombre, en un renglón, arriba del texto.
          expect(x.cara!.abajo).toBeLessThanOrEqual(x.texto!.arriba + 0.5);
          expect(x.nombre!.izq).toBeGreaterThan(x.cara!.der);
          expect(Math.abs(x.cara!.izq - m.columna.izq)).toBeLessThanOrEqual(0.5);
        }
        // Y sus botones empiezan por la izquierda.
        expect(x.botones[0].izq).toBeLessThan(m.columna.izq + 60);
      }
      for (const x of mios) {
        expect(x.globoSinFondo, "lo de la persona no lleva globo").toBe(false);
        expect(x.cara, "lo propio no lleva cara").toBeNull();
        expect(Math.abs(x.globo.der - m.columna.der), "el globo no va pegado a la derecha").toBeLessThanOrEqual(0.5);
        expect(x.globo.izq - m.columna.izq, "el globo ocupa todo el ancho").toBeGreaterThan(m.columna.ancho * 0.1);
        expect(x.botones.at(-1)!.der).toBeGreaterThan(m.columna.der - 60);
      }
    }
  });

  it("un mensaje largo se lee como un documento: los renglones en blanco, la lista y la sangría del código se respetan", async () => {
    const pagina = await abrir(1440, 900);
    await ir(pagina, "/chat?ultimo=1");
    const estilo = (await pagina.evaluate(`(() => { const p = [...document.querySelectorAll(".charla .cuerpo")].find((x) => x.textContent.startsWith("Revisé el paso a paso")); const e = getComputedStyle(p); return { blancos: e.whiteSpace, renglon: parseFloat(e.lineHeight) / parseFloat(e.fontSize), letra: parseFloat(e.fontSize), alto: p.getBoundingClientRect().height, ancho: p.getBoundingClientRect().width }; })()`)) as { blancos: string; renglon: number; letra: number; alto: number; ancho: number };
    expect(estilo.blancos).toBe("pre-wrap");
    expect(estilo.renglon).toBeGreaterThanOrEqual(1.5);
    expect(estilo.letra).toBeGreaterThanOrEqual(15);
    // Diez renglones (seis escritos y cuatro en blanco): no se juntaron en un párrafo.
    expect(Math.round(estilo.alto / (estilo.renglon * estilo.letra))).toBe(10);
    expect(estilo.ancho).toBeLessThanOrEqual(COLUMNA);
  });

  it("en el celular la lista no ocupa lugar al leer: se abre con el botón de arriba sin recargar, se cambia de lista y al elegir sala se cierra sola", async () => {
    const pagina = await abrir(390, 844);
    await ir(pagina, "/chat?ultimo=1");
    let m = await medir(pagina);
    expect(m.lado.visible).toBe(false);
    expect([m.abre, m.pliega]).toEqual([true, false]);
    expect(m.donde).toBe("Todo");
    // Lo que se llevaba escrito sigue ahí en cada paso.
    await pagina.locator("main textarea[name=texto]").fill("A medio escribir");
    const cargas: string[] = [];
    pagina.on("load", () => cargas.push(pagina.url()));
    await pagina.locator(".chat-arriba .abre-lista").click();
    m = await medir(pagina);
    expect(cargas, "abrir la lista recargó la página").toEqual([]);
    expect(m.lado.visible).toBe(true);
    expect(m.lado.tapaLaConversacion).toBe(true);
    // La lista no pisa la barra ni se sale de la pantalla.
    expect(m.lado.caja!.abajo).toBeLessThanOrEqual(m.barra.arriba);
    expect(m.sobraDeAncho).toBeLessThanOrEqual(0);
    expect(m.opciones.map((o) => [o.nombre, o.marcada])).toEqual([["Temas", false], ["Salas", true], ["Agentes", false]]);
    for (const o of m.opciones) expect(o.alto, `«${o.nombre}» mide menos de 44`).toBeGreaterThanOrEqual(44);
    expect(m.filas.map((f) => f.texto).slice(0, 3)).toEqual(["Todo", "General", "Alfa"]);
    for (const f of m.filas) expect(f.alto, `«${f.texto}» mide menos de 44`).toBeGreaterThanOrEqual(44);
    // Otra lista: la página vuelve con la lista abierta y esa opción marcada.
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".interruptor > *", { hasText: "Agentes" }).click()]);
    m = await medir(pagina);
    expect(m.lado.visible).toBe(true);
    expect(m.opciones.filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Agentes"]);
    expect(m.filas[0].texto).toContain("Ana de Alfa");
    for (const f of m.filas) {
      expect(f.alto, `«${f.texto}» mide menos de 44`).toBeGreaterThanOrEqual(44);
      expect(f.der, `«${f.texto}» se sale de lado`).toBeLessThanOrEqual(390);
    }
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".interruptor > *", { hasText: "Temas" }).click()]);
    m = await medir(pagina);
    expect(m.opciones.filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Temas"]);
    expect(m.filas.length).toBeGreaterThan(3);
    for (const f of m.filas) expect(f.der, `«${f.texto}» se sale de lado`).toBeLessThanOrEqual(390);
    // Cerrar no recarga.
    cargas.length = 0;
    await pagina.locator(".cierra-lista").click();
    m = await medir(pagina);
    expect(cargas).toEqual([]);
    expect(m.lado.visible).toBe(false);
    // Elegir una sala la cierra y lleva lo escrito.
    await pagina.locator(".chat-arriba .abre-lista").click();
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".interruptor > *", { hasText: "Salas" }).click()]);
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".charla .lado .salas > *", { hasText: "Alfa" }).click()]);
    m = await medir(pagina);
    expect(m.lado.visible).toBe(false);
    expect(m.donde).toBe("Alfa");
    expect(await pagina.locator("main textarea[name=texto]").inputValue()).toBe("A medio escribir");
  });

  it("en pantalla ancha la lista va en una columna a la izquierda, se esconde y vuelve, y la conversación sigue centrada", async () => {
    const pagina = await abrir(1440, 900);
    await ir(pagina, "/chat?ultimo=1");
    let m = await medir(pagina);
    expect(m.lado.visible).toBe(true);
    expect([m.abre, m.pliega]).toEqual([false, true]);
    expect(m.lado.caja!.der).toBeLessThanOrEqual(m.centro.izq);
    expect(m.lado.caja!.ancho).toBeLessThanOrEqual(300);
    expect(m.lado.tapaLaConversacion).toBe(false);
    expect(m.opciones.filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Salas"]);
    const conLista = m.columna;
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".chat-arriba .pliega-lista").click()]);
    m = await medir(pagina);
    expect(m.lado.visible).toBe(false);
    expect(m.columna.izq).toBeLessThan(conLista.izq);
    expect(Math.abs(m.columna.izq - (1440 - m.columna.der))).toBeLessThanOrEqual(1);
    expect(await pagina.locator(".chat-arriba .pliega-lista").getAttribute("aria-label")).toBe("Mostrar la lista de temas, salas y agentes");
    // Escondida, sigue escondida al cambiar de página dentro del chat.
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".mas-viejo > *", { hasText: "Actualizar" }).click()]);
    expect((await medir(pagina)).lado.visible).toBe(false);
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".chat-arriba .pliega-lista").click()]);
    m = await medir(pagina);
    expect(m.lado.visible).toBe(true);
    expect(Math.abs(m.columna.izq - conLista.izq)).toBeLessThanOrEqual(1);
  });

  it("el foco se ve en el interruptor y en la caja de escribir, y la letra contrasta (AA) en el tema oscuro y en el claro", async () => {
    for (const colores of ["dark", "light"] as const) {
      const pagina = await abrir(1440, 900, colores);
      await ir(pagina, "/chat?ultimo=1");
      await pagina.waitForSelector(".con-guion .hacer button");
      const letras = [".interruptor > *", ".charla .lado .salas > *", ".chat-donde strong", ".charla .firma strong", ".charla .firma span:not(.avatar)", ".charla .cuerpo", ".charla .mia .cuerpo", ".charla .en-tema", ".charla .pie", ".charla .pie :is(a,button)", ".charla .hacer button", ".charla .sin-respuesta", ".chat-arriba > :is(a,button)", ".charla .mas-viejo"];
      for (const c of await pagina.evaluate(contrastes, letras)) {
        expect(c.cuantos, `${c.selector} no está en la página (${colores})`).toBeGreaterThan(0);
        expect(c.contraste, `${c.selector} en ${colores}`).toBeGreaterThanOrEqual(4.5);
      }
      await ir(pagina, "/chat?lista=agentes&ultimo=1");
      for (const c of await pagina.evaluate(contrastes, [".interruptor > *", ".charla .lado .gente > *"])) expect(c.contraste, `${c.selector} en ${colores}`).toBeGreaterThanOrEqual(4.5);
      // Con el teclado: la opción del interruptor y la caja de escribir enseñan dónde está el foco.
      await pagina.locator(".interruptor > *").first().focus();
      await pagina.keyboard.press("Tab");
      const aro = (selector: string) => pagina.evaluate(`(() => { const e = getComputedStyle(document.querySelector(${JSON.stringify(selector)})); return [e.outlineStyle, parseFloat(e.outlineWidth)]; })()`);
      expect(await aro(".interruptor > :focus-visible")).toEqual(["solid", 2]);
      await pagina.locator("main textarea[name=texto]").focus();
      expect(await aro(".linea-de-escribir")).toEqual(["solid", 2]);
    }
  });
});
