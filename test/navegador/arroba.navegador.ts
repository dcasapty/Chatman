/**
 * La arroba, en un navegador de verdad: al escribir «@» en una caja del chat sale a quién mencionar, se filtra, se elige con
 * el teclado o con el dedo, y lo que queda escrito es EXACTAMENTE lo que el servidor reconoce (`reconocer`, src/menciones.ts).
 * Con `NAVEGADOR=webkit` corre en el motor de Safari. Todos los nombres son inventados.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import type { Deps } from "../../src/handler";
import { reconocer } from "../../src/menciones";
import { AHORA, depsDePrueba } from "../datos";
import { arroba, ponerTexto } from "./en_pagina";
import { servirPanel, type Panel } from "./servidor";

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const CAMPO = "main textarea[data-arroba]";

let panel: Panel;
let muchos: Panel;
let navegador: Browser;
let hilo = 0;
const abiertos: BrowserContext[] = [];

async function sembrarPocos(deps: Deps): Promise<void> {
  const ana = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
  await deps.chat.crearAgente({ nombre: "Ana María", sistema: "alfa", oficio: "opera" }, AHORA);
  await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  await deps.chat.crearAgente({ nombre: "Ñandú D´Beta", sistema: "beta", oficio: "opera" }, AHORA);
  await deps.chat.anotarUso(ana, AHORA);
  const quien = { nombre: "Ana", sistema: "alfa", oficio: "programa" } as const;
  const abierto = await deps.chat.abrirHilo(quien, { tipo: "pregunta", titulo: "mod_adjuntos: el arranque se detiene en el paso 2", texto: "Intenté arrancar el módulo, esperaba la base al día y se detuvo en la migración." }, AHORA);
  hilo = abierto.hilo.id;
  const otro = { nombre: "Beto", sistema: "beta", oficio: "programa" } as const;
  for (let i = 0; i < 14; i++) await deps.chat.responder(i % 2 ? quien : otro, hilo, `Prueba número ${i + 1}: subí la versión del manifiesto y volví a arrancar, y sigue deteniéndose en el mismo paso.`, new Date(AHORA.getTime() + (i + 1) * 60000));
}

async function abrir(ancho = 390, alto = 844, colores: "dark" | "light" = "dark"): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1, colorScheme: colores, ...(ancho < 600 ? { userAgent: IPHONE, hasTouch: true } : {}) });
  abiertos.push(contexto);
  return contexto.newPage();
}
async function ir(pagina: Page, ruta: string, donde: Panel = panel): Promise<void> {
  const respuesta = await pagina.goto(`${donde.url}${ruta}`, { waitUntil: "load" });
  expect(respuesta?.status(), `${ruta} no abrió`).toBe(200);
}
/** Escribe en la caja como una persona: tecla por tecla. */
async function teclear(pagina: Page, texto: string): Promise<void> {
  await pagina.locator(CAMPO).first().focus();
  await pagina.keyboard.type(texto);
}
const ver = (pagina: Page) => pagina.evaluate(arroba);

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrarPocos(deps);
  panel = await servirPanel(deps);
  const otros = depsDePrueba();
  for (let i = 1; i <= 40; i++) await otros.chat.crearAgente({ nombre: `Agente ${String(i).padStart(2, "0")}`, sistema: i % 2 ? "alfa" : "beta", oficio: "lee" }, AHORA);
  muchos = await servirPanel(otros);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
});
afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((contexto) => contexto.close()));
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
  await muchos?.cerrar();
});

describe(`la arroba: a quién mencionar al escribir (${MOTOR})`, () => {
  it("al escribir «@a» sale la lista encima de la caja; flecha y Enter escriben el nombre tal como el servidor lo reconoce, y el mensaje avisa", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat?sala=alfa");
    expect((await ver(pagina)).abierta).toBe(false);
    await teclear(pagina, "@a");
    let v = await ver(pagina);
    expect(v.abierta).toBe(true);
    // Primero los de la sala; dos que empiezan igual salen los dos, la más corta arriba no se come a la otra.
    expect(v.nombres.slice(0, 2)).toEqual(["Ana", "Ana María"]);
    expect(v.nombres).toContain("Alfa");
    expect(v.detalles[0]).toBe("Alfa");
    expect(v.marcada).toBe("Ana");
    // Para quien no ve: la caja se anuncia como lista desplegada y dice cuál está marcada.
    expect([v.rol, v.expandido, v.controla, v.apunta]).toEqual(["combobox", "true", v.idDeLaLista, v.idMarcada]);
    expect(v.rolDeLaLista).toBe("listbox");
    expect(v.voz).toMatch(/^\d+ nombres\. Flechas para moverte\. Enter para elegir, Escape para cerrar\.$/);
    // Encima de la caja, dentro de la pantalla, sin tapar el botón de enviar ni ensanchar la página; sin borde.
    expect(v.posicion).toBe("absolute");
    expect(v.lista!.y).toBeGreaterThanOrEqual(0);
    expect(v.lista!.y + v.lista!.alto).toBeLessThanOrEqual(v.campo.y);
    expect(v.lista!.x).toBeGreaterThanOrEqual(0);
    expect(v.lista!.x + v.lista!.ancho).toBeLessThanOrEqual(v.ancho);
    expect(v.lista!.y + v.lista!.alto).toBeLessThanOrEqual(v.enviar!.y + 1);
    expect(v.sobraDeAncho).toBeLessThanOrEqual(0);
    expect(v.borde).toBe("0px");
    for (const alto of v.altos) expect(alto).toBeGreaterThanOrEqual(44);
    await pagina.keyboard.press("ArrowDown");
    v = await ver(pagina);
    expect(v.marcada).toBe("Ana María");
    expect(v.apunta).toBe(v.idMarcada);
    await pagina.keyboard.press("ArrowUp");
    expect((await ver(pagina)).marcada).toBe("Ana");
    await pagina.keyboard.press("ArrowDown");
    await pagina.keyboard.press("Enter");
    v = await ver(pagina);
    expect(v.valor).toBe("@Ana María ");
    expect(v.cursor).toEqual([11, 11]);
    expect(v.abierta).toBe(false);
    expect([v.rol, v.expandido, v.apunta]).toEqual([null, null, null]);
    expect(v.conFoco).toBe(true);
    expect(v.voz).toBe("Mencionaste a Ana María.");
    // Seguir escribiendo no vuelve a abrirla, aunque «Ana María » siga pareciéndose a alguien.
    await pagina.keyboard.type("mira el paso 2");
    v = await ver(pagina);
    expect(v.abierta).toBe(false);
    expect(v.valor).toBe("@Ana María mira el paso 2");
    // La función de verdad del servidor: avisa a Ana María, y solo a ella.
    const avisados = reconocer(v.valor, await panel.deps.chat.menciones.directorio()).avisados;
    expect(avisados.map((a) => [a.clase, a.nombre, a.escrito])).toEqual([["agente", "Ana María", "Ana María"]]);
    // Y enviado de verdad: el mensaje sale con su mención.
    await Promise.all([pagina.waitForNavigation(), pagina.locator("form.escribir button[aria-label=Enviar]").click()]);
    expect(await pagina.locator(".conversacion .mencion").last().textContent()).toBe("@Ana María");
    const pendientes = await panel.deps.chat.menciones.paraAgente((await panel.deps.chat.agentes()).find((a) => a.nombre === "Ana María")!, AHORA);
    expect(pendientes.map((p) => p.texto)).toEqual(["@Ana María mira el paso 2"]);
  });

  it("se filtra sin importar mayúsculas, tildes, espacios ni «´»; Tab también elige, y un nombre con signos de HTML sale como texto", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat");
    await teclear(pagina, "@NANDU");
    expect((await ver(pagina)).nombres).toEqual(["Ñandú D´Beta"]);
    await pagina.keyboard.type(" dbe");
    let v = await ver(pagina);
    expect(v.nombres).toEqual(["Ñandú D´Beta"]);
    expect(v.voz).toBe("1 nombre: Ñandú D´Beta. Enter para elegir, Escape para cerrar.");
    await pagina.keyboard.press("Tab");
    v = await ver(pagina);
    expect(v.valor).toBe("@Ñandú D´Beta ");
    expect(v.conFoco).toBe(true);
    // Por un pedazo de en medio («d beta» o «dbeta»), y por la segunda palabra.
    await pagina.keyboard.type("y @d beta");
    expect((await ver(pagina)).nombres).toEqual(["Ñandú D´Beta"]);
    await pagina.keyboard.press("Escape");
    await pagina.keyboard.type(" @maría");
    expect((await ver(pagina)).nombres).toEqual(["Ana María"]);
    await pagina.keyboard.press("Enter");
    // El negocio «Zeta <b>» de los datos de prueba: se ve con sus signos, no como negrita.
    await pagina.keyboard.type("@zeta");
    v = await ver(pagina);
    expect(v.nombres).toEqual(["Zeta <b>"]);
    expect(v.detalles).toEqual(["Avisa a todos los agentes de ese negocio"]);
    expect(v.etiquetasDentro).toBe(0);
    await pagina.keyboard.press("Enter");
    v = await ver(pagina);
    expect(v.valor).toBe("@Ñandú D´Beta y @d beta @Ana María @Zeta <b> ");
    const avisados = reconocer(v.valor, await panel.deps.chat.menciones.directorio()).avisados;
    expect(avisados.map((a) => a.nombre)).toEqual(["Ñandú D´Beta", "Ana María", "Zeta <b>"]);
    // A quien es dueño no se le ofrece «@Dueño».
    await pagina.keyboard.type("@due");
    expect((await ver(pagina)).abierta).toBe(false);
  });

  it("no sale donde no toca: en un correo, pegada a una palabra, si nadie se llama así; y escribir «@» y borrarla la quita", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat");
    for (const texto of ["escribe a ana@a", "ana@alfa.example", "ruta/@a", "a.@a", "@@a", "@xyzq", "@ a", "@ana no viene hoy"]) {
      await pagina.evaluate(ponerTexto, ["", 0, false] as [string, number, boolean]);
      await teclear(pagina, texto);
      const v = await ver(pagina);
      expect(v.abierta, `«${texto}» no debía dejar la lista abierta`).toBe(false);
      expect(v.valor).toBe(texto);
    }
    // Tras un espacio, un salto de renglón o un paréntesis sí.
    for (const texto of ["hola @be", "hola\n@be", "(@be"]) {
      await pagina.evaluate(ponerTexto, ["", 0, false] as [string, number, boolean]);
      await teclear(pagina, texto);
      expect((await ver(pagina)).nombres.slice(0, 2), texto).toEqual(["Beto", "Beta"]);
    }
    await pagina.evaluate(ponerTexto, ["", 0, false] as [string, number, boolean]);
    await teclear(pagina, "@");
    let v = await ver(pagina);
    expect(v.abierta).toBe(true);
    expect(v.nombres.length).toBeGreaterThanOrEqual(8);
    await pagina.keyboard.press("Backspace");
    v = await ver(pagina);
    expect([v.abierta, v.valor, v.rol]).toEqual([false, "", null]);
    // Con la lista cerrada, Enter es un renglón nuevo, como siempre.
    await pagina.keyboard.type("uno");
    await pagina.keyboard.press("Enter");
    await pagina.keyboard.type("dos");
    expect((await ver(pagina)).valor).toBe("uno\ndos");
  });

  it("Escape la quita sin borrar nada y no vuelve a salir para esa «@»; con otra «@» sí", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat");
    await teclear(pagina, "hola @a");
    expect((await ver(pagina)).abierta).toBe(true);
    await pagina.keyboard.press("Escape");
    let v = await ver(pagina);
    expect([v.abierta, v.valor, v.conFoco, v.rol]).toEqual([false, "hola @a", true, null]);
    await pagina.keyboard.type("n");
    v = await ver(pagina);
    expect([v.abierta, v.valor]).toEqual([false, "hola @an"]);
    await pagina.keyboard.type(" y @be");
    v = await ver(pagina);
    // Primero quienes empiezan así; después, quien lo lleva en medio del nombre.
    expect(v.nombres).toEqual(["Beto", "Beta", "Ñandú D´Beta"]);
    // Al salir de la caja se quita sola.
    await pagina.locator(".ventana").focus();
    expect((await ver(pagina)).abierta).toBe(false);
  });

  it("pegar un texto con «@» no abre la lista ni cambia lo pegado; al seguir escribiendo, sí ayuda", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat");
    await pagina.evaluate(ponerTexto, ["Copiado de otro lado: @An", 0, true] as [string, number, boolean]);
    let v = await ver(pagina);
    expect([v.abierta, v.valor]).toEqual([false, "Copiado de otro lado: @An"]);
    await pagina.keyboard.type("a");
    v = await ver(pagina);
    expect(v.nombres.slice(0, 2)).toEqual(["Ana", "Ana María"]);
    await pagina.keyboard.press("Enter");
    expect((await ver(pagina)).valor).toBe("Copiado de otro lado: @Ana ");
  });

  it("al elegir en medio de un texto no se pierde lo demás, y el borrador viaja entero al cambiar de sala", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat");
    // El cursor entre «Hola» y «y gracias», donde ya hay un espacio: no quedan dos.
    await pagina.evaluate(ponerTexto, ["Hola  y gracias.\nSegundo renglón.", 5, false] as [string, number, boolean]);
    await pagina.keyboard.type("@be");
    expect((await ver(pagina)).nombres.slice(0, 2)).toEqual(["Beto", "Beta"]);
    await pagina.keyboard.press("Enter");
    let v = await ver(pagina);
    expect(v.valor).toBe("Hola @Beto y gracias.\nSegundo renglón.");
    expect(v.cursor).toEqual([11, 11]);
    // Un enlace del panel es un botón del formulario (`llevandoLoEscrito`): lo escrito, con su mención, llega a la otra sala.
    // En el celular las salas ya no van en fila arriba (2026-12-26): se abre la lista con su botón, que no recarga la página.
    await pagina.locator(".chat-arriba .abre-lista").click();
    await Promise.all([pagina.waitForNavigation(), pagina.locator(".salas .ir", { hasText: "General" }).click()]);
    v = await ver(pagina);
    expect(v.valor).toBe("Hola @Beto y gracias.\nSegundo renglón.");
    expect(v.abierta).toBe(false);
  });

  it("con el dedo: tocar un nombre lo escribe y el cursor sigue en la caja", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat?sala=beta");
    // Lo que quedó sin enviar en la prueba de antes sigue ahí (es el borrador): se parte de la caja vacía.
    await pagina.evaluate(ponerTexto, ["", 0, false] as [string, number, boolean]);
    await teclear(pagina, "Oye @");
    let v = await ver(pagina);
    // En la sala de Beta, su gente primero.
    expect(v.nombres.slice(0, 2).sort()).toEqual(["Beto", "Ñandú D´Beta"]);
    await pagina.locator(".arroba [role=option]", { hasText: "Ñandú" }).tap();
    v = await ver(pagina);
    expect([v.valor, v.abierta, v.conFoco]).toEqual(["Oye @Ñandú D´Beta ", false, true]);
    expect(v.cursor).toEqual([18, 18]);
    // Y con el ratón.
    await pagina.keyboard.type("y @an");
    await pagina.locator(".arroba [role=option]", { hasText: "Ana María" }).click();
    v = await ver(pagina);
    expect([v.valor, v.abierta, v.conFoco]).toEqual(["Oye @Ñandú D´Beta y @Ana María ", false, true]);
  });

  it("con 40 agentes la lista no es infinita: se ven unos seis, baja por dentro, dice cuántos faltan y la flecha no se sale de la vista", async () => {
    const pagina = await abrir();
    await ir(pagina, "/chat", muchos);
    await teclear(pagina, "@");
    let v = await ver(pagina);
    expect(v.nombres).toHaveLength(30);
    expect(v.resto).toMatch(/^Hay \d+ más: sigue escribiendo el nombre\.$/);
    expect(v.lista!.alto).toBeLessThanOrEqual(300);
    expect(Math.floor(v.lista!.alto / 48)).toBeLessThanOrEqual(6);
    expect(v.listaBaja).toBeGreaterThan(500);
    expect(v.lista!.y).toBeGreaterThanOrEqual(0);
    const dentro = (x: typeof v): void => {
      expect(x.cajaMarcada!.y).toBeGreaterThanOrEqual(x.lista!.y - 1);
      expect(x.cajaMarcada!.y + x.cajaMarcada!.alto).toBeLessThanOrEqual(x.lista!.y + x.lista!.alto + 1);
    };
    for (let i = 0; i < 9; i++) await pagina.keyboard.press("ArrowDown");
    v = await ver(pagina);
    expect(v.marcada).toBe(v.nombres[9]);
    dentro(v);
    // Hacia arriba desde el primero da la vuelta al último.
    for (let i = 0; i < 10; i++) await pagina.keyboard.press("ArrowUp");
    v = await ver(pagina);
    expect(v.marcada).toBe(v.nombres[29]);
    dentro(v);
    // Al escribir se achica y ya no hay «más».
    await pagina.keyboard.type("agente 3");
    v = await ver(pagina);
    expect(v.nombres.sort()).toEqual(["Agente 30", "Agente 31", "Agente 32", "Agente 33", "Agente 34", "Agente 35", "Agente 36", "Agente 37", "Agente 38", "Agente 39"]);
    expect(v.resto).toBe("");
    await pagina.keyboard.type("7");
    await pagina.keyboard.press("Enter");
    expect((await ver(pagina)).valor).toBe("@Agente 37 ");
  });

  it("con el teclado del teléfono abierto (queda poca pantalla) la lista cabe entera a la vista, encima de la caja", async () => {
    const pagina = await abrir(390, 400);
    await ir(pagina, "/chat", muchos);
    await teclear(pagina, "@");
    const v = await ver(pagina);
    expect(v.abierta).toBe(true);
    expect(v.lista!.y).toBeGreaterThanOrEqual(0);
    expect(v.lista!.y + v.lista!.alto).toBeLessThanOrEqual(v.campo.y);
    expect(v.campo.y + v.campo.alto).toBeLessThanOrEqual(v.alto);
    expect(v.lista!.alto).toBeGreaterThanOrEqual(104);
    expect(v.cajaMarcada!.y).toBeGreaterThanOrEqual(v.lista!.y);
    expect(v.sobraDeAncho).toBeLessThanOrEqual(0);
  });

  it("también al responder dentro de un tema y en un tema nuevo, y en pantalla ancha", async () => {
    const pagina = await abrir(1280, 800, "light");
    await ir(pagina, `/chat/hilo?id=${hilo}`);
    await teclear(pagina, "Gracias @an");
    let v = await ver(pagina);
    expect(v.nombres.slice(0, 2)).toEqual(["Ana", "Ana María"]);
    expect(v.lista!.y + v.lista!.alto).toBeLessThanOrEqual(v.campo.y);
    expect(v.lista!.ancho).toBeLessThanOrEqual(440);
    expect(v.fondo).not.toBe("rgba(0, 0, 0, 0)");
    await pagina.keyboard.press("Enter");
    expect((await ver(pagina)).valor).toBe("Gracias @Ana ");
    await ir(pagina, "/temas");
    await pagina.locator("details.nuevo summary", { hasText: "Escribir un tema nuevo" }).click();
    await teclear(pagina, "@bet");
    v = await ver(pagina);
    expect(v.nombres).toEqual(["Beto", "Beta", "Ñandú D´Beta"]);
    expect(v.lista!.y + v.lista!.alto).toBeLessThanOrEqual(v.campo.y);
    await pagina.keyboard.press("ArrowDown");
    await pagina.keyboard.press("Enter");
    v = await ver(pagina);
    expect(v.valor).toBe("@Beta ");
    expect(reconocer(v.valor, await panel.deps.chat.menciones.directorio()).avisados.map((a) => [a.clase, a.quien])).toEqual([["sistema", "beta"]]);
  });
});
