/**
 * El chat en vivo y el celular sin zoom, en un navegador de verdad (lo pidió la persona dueña el 2026-12-26).
 *
 * En vivo: con el chat abierto, lo que otro escribe aparece solo, sin recargar la página ni tocar «Actualizar»; a quien lee más
 * arriba no se le mueve el renglón y le sale la línea de «Mensajes nuevos».
 * Sin zoom: la página dice que no se acerca, ninguna caja de escribir mide menos de 16 px (con menos, iOS acerca la pantalla al
 * tocarla) y ninguna pantalla es más ancha que el teléfono. Con `NAVEGADOR=webkit` corre en el motor de Safari.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import type { Quien } from "../../src/chat";
import { AHORA, depsDePrueba } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

// El `tsconfig` no trae los tipos del navegador (chocan con los del Worker): lo que corre dentro de la página va sin tipo.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const window: any;
declare function getComputedStyle(elemento: unknown): any;

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };

let panel: Panel;
let navegador: Browser;
let minuto = 500;
const abiertos: BrowserContext[] = [];

async function abrir(ruta: string): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, userAgent: IPHONE, hasTouch: true, reducedMotion: "reduce" });
  abiertos.push(contexto);
  const pagina = await contexto.newPage();
  const respuesta = await pagina.goto(`${panel.url}${ruta}`, { waitUntil: "load" });
  expect(respuesta?.status(), `${ruta} no abrió`).toBe(200);
  // Una marca en la página: si se recargara, se perdería.
  await pagina.evaluate(() => (window.sigoAqui = true));
  return pagina;
}
const sigueSinRecargar = (pagina: Page) => pagina.evaluate(() => window.sigoAqui === true);
/** Otro agente escribe en un tema, como lo haría por el conector. */
async function llega(hilo: number, texto: string): Promise<number> {
  return (await panel.deps.chat.responder(minuto % 2 ? BETO : ANA, hilo, texto, new Date(AHORA.getTime() + ++minuto * 60000))).mensaje;
}

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  // Más de una página de conversación: así existe «Ver anteriores».
  for (let i = 0; i < 14; i++) await deps.chat.responder(i % 2 ? BETO : ANA, 1 + (i % 12), `Seguimiento número ${i + 1} del arranque: volví a correr la migración y anoté el resultado.`, new Date(AHORA.getTime() + (100 + i) * 60000));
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

describe("el chat en vivo", () => {
  it("lo que otro escribe aparece solo, sin recargar, y la conversación sigue abajo", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    const id = await llega(1, "Ya subí el arreglo del paso 1: pruébenlo cuando puedan.");
    await pagina.locator(`#m${id}`).waitFor({ state: "attached", timeout: 15000 });
    expect(await sigueSinRecargar(pagina)).toBe(true);
    expect(await pagina.locator(`#m${id}`).innerText()).toContain("Ya subí el arreglo del paso 1");
    // Estaba al final: lo nuevo queda a la vista, sin línea de «nuevos» (lo vio llegar).
    const medidas = await pagina.evaluate((n) => {
      const caja = document.querySelector(".ventana")!.getBoundingClientRect(), fila = document.getElementById(`m${n}`)!.getBoundingClientRect();
      return { dentro: fila.bottom <= caja.bottom + 2 && fila.top >= caja.top - 2, lineas: document.querySelectorAll("li.nuevos").length, repetidos: document.querySelectorAll(`[id="m${n}"]`).length };
    }, id);
    expect(medidas).toEqual({ dentro: true, lineas: 0, repetidos: 1 });
    // Y el siguiente también entra, una sola vez.
    const otro = await llega(1, "Confirmado de mi lado.");
    await pagina.locator(`#m${otro}`).waitFor({ state: "attached", timeout: 15000 });
    expect(await pagina.locator(`[id="m${otro}"]`).count()).toBe(1);
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("a quien lee más arriba no se le mueve el renglón: le sale «Mensajes nuevos» y cuántos tiene abajo", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    await pagina.evaluate(() => {
      const caja = document.querySelector(".ventana")!;
      caja.dispatchEvent(new Event("pointerdown"));
      caja.scrollTop = -700;
    });
    await pagina.waitForTimeout(300);
    const guia = await pagina.evaluate(() => {
      const caja = document.querySelector(".ventana")!.getBoundingClientRect();
      const fila = [...document.querySelectorAll("li[id^=m]")].find((li) => li.getBoundingClientRect().top > caja.top + 40)!;
      return { id: fila.id, top: fila.getBoundingClientRect().top };
    });
    const id = await llega(2, "Esto llegó mientras leías lo de arriba.");
    await pagina.locator(`#m${id}`).waitFor({ state: "attached", timeout: 15000 });
    await pagina.waitForTimeout(200);
    const despues = await pagina.evaluate((g) => ({
      top: document.getElementById(g)!.getBoundingClientRect().top,
      linea: document.querySelector("li.nuevos")?.textContent ?? "",
      quedan: document.querySelector(".al-final > *")?.dataset.quedan ?? "",
    }), guia.id);
    expect(Math.abs(despues.top - guia.top), "el renglón que leía se movió").toBeLessThanOrEqual(2);
    expect(despues.linea).toBe("Mensajes nuevos");
    expect(despues.quedan).toBe("1");
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("dentro de un tema también llega solo, y lo que se llevaba escrito no se pierde", async () => {
    const pagina = await abrir("/chat/hilo?id=3");
    await pagina.locator("main textarea[name=texto]").fill("Estoy escribiendo esto");
    const id = await llega(3, "Respuesta que entra con el tema abierto.");
    await pagina.locator(`#m${id}`).waitFor({ state: "attached", timeout: 15000 });
    expect(await pagina.locator("main textarea[name=texto]").inputValue()).toBe("Estoy escribiendo esto");
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("mirando mensajes anteriores no se pregunta nada: esa página no es la última", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    // Donde se escribe, ese enlace es un botón que se lleva lo escrito: la dirección va en su valor.
    const anteriores = await pagina.locator(".mas-viejo :is(a, button)", { hasText: "Ver anteriores" }).evaluate((x) => x.getAttribute("href") ?? x.getAttribute("value"));
    expect(anteriores).toBeTruthy();
    await pagina.close();
    const vieja = await abrir(anteriores!);
    panel.pedidos.length = 0;
    await vieja.waitForTimeout(5000);
    expect(panel.pedidos.filter((p) => p.includes("/chat/vivo"))).toEqual([]);
  });
});

describe("el chat en vivo, cuando algo falla (auditoría del 2026-12-27)", () => {
  it("unas fallas seguidas no lo apagan: lo dice arriba, sigue intentando y al volver la señal llega lo que faltaba", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    await pagina.route("**/chat/vivo", (ruta) => ruta.fulfill({ status: 503, body: "caído" }));
    const id = await llega(4, "Esto se publicó mientras el servidor tropezaba.");
    await pagina.locator('.novedad[data-de="caido"]').waitFor({ state: "attached", timeout: 45000 });
    expect(await pagina.locator(`#m${id}`).count()).toBe(0);
    await pagina.unroute("**/chat/vivo");
    // Volver a mirar la pantalla pregunta de una vez, sin esperar la vuelta larga.
    await pagina.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await pagina.locator(`#m${id}`).waitFor({ state: "attached", timeout: 15000 });
    expect(await pagina.locator('.novedad[data-de="caido"]').count()).toBe(0);
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("si la página falla una vez al traerla, el mensaje no se pierde: entra en el intento siguiente", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    let fallar = true;
    await pagina.route(/\/chat\?ultimo=1$/, (ruta) => {
      if (!fallar) return ruta.continue();
      fallar = false;
      return ruta.fulfill({ status: 503, body: "caído" });
    });
    const id = await llega(5, "Este llegó justo cuando la página falló una vez.");
    await pagina.locator(`#m${id}`).waitFor({ state: "attached", timeout: 30000 });
    expect(fallar).toBe(false);
    expect(await pagina.locator(`[id="m${id}"]`).count()).toBe(1);
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("con la sesión vencida lo dice, y el letrero se lleva lo que se estaba escribiendo", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    await pagina.locator("main textarea[name=texto]").fill("Esto no se puede perder");
    await pagina.route("**/chat/vivo", (ruta) => ruta.fulfill({ status: 403, body: "sin sesión" }));
    const letrero = pagina.locator('.novedad[data-de="sesion"] button');
    await letrero.waitFor({ state: "attached", timeout: 15000 });
    expect(await letrero.innerText()).toContain("Tu sesión venció");
    expect(await letrero.getAttribute("formaction")).toBe("/chat/ir");
    await pagina.unroute("**/chat/vivo");
    await Promise.all([pagina.waitForNavigation(), letrero.click()]);
    expect(await pagina.locator("main textarea[name=texto]").inputValue()).toBe("Esto no se puede perder");
  });

  it("si llegan más de los que caben, «Actualizar» no borra lo que se estaba escribiendo", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    await pagina.locator("main textarea[name=texto]").fill("Borrador a medias");
    let ultimo = 0;
    // Cada tema recibe tres, de autores alternados: nadie puede llevar tres seguidos en un tema.
    for (let i = 0; i < 34; i++) ultimo = (await panel.deps.chat.responder((i + Math.floor(i / 12)) % 2 ? BETO : ANA, 1 + (i % 12), `Mensaje de la tanda grande, número ${i + 1}.`, new Date(AHORA.getTime() + ++minuto * 60000))).mensaje;
    const letrero = pagina.locator('.novedad[data-de="nuevos"] button');
    await letrero.waitFor({ state: "attached", timeout: 15000 });
    await Promise.all([pagina.waitForNavigation(), letrero.click()]);
    expect(await pagina.locator("main textarea[name=texto]").inputValue()).toBe("Borrador a medias");
    expect(await pagina.locator(`#m${ultimo}`).count()).toBe(1);
  });

  it("una sala vacía también está en vivo: el primer mensaje aparece solo", async () => {
    const pagina = await abrir("/chat?sala=beta");
    expect(await pagina.locator("li[id^=m]").count()).toBe(0);
    // Si quedó un borrador de otra prueba, se quita: con algo a medio escribir no se recarga sola, ofrece «Actualizar».
    await pagina.locator("main textarea[name=texto]").fill("");
    const { mensaje } = await panel.deps.chat.decir({ nombre: "Ope de Beta", sistema: "beta", oficio: "opera" }, { sala: "beta", texto: "Primer mensaje del equipo de Beta." }, new Date(AHORA.getTime() + ++minuto * 60000));
    await pagina.locator(`#m${mensaje}`).waitFor({ state: "attached", timeout: 15000 });
  });
});

describe("antes de enviar (auditoría del 2026-12-27)", () => {
  it("un envío de más de 40 MB no sale: lo dice ahí mismo y el texto sigue en la caja", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    await pagina.locator("main textarea[name=texto]").fill("Instrucción larga con un video");
    // Un archivo de mentira de 42 MB: lo único que mira el guion es cuánto pesa.
    await pagina.evaluate(() => Object.defineProperty(document.querySelector("form#escribir input[type=file]"), "files", { value: [{ size: 42 * 1024 * 1024 }], configurable: true }));
    panel.pedidos.length = 0;
    await pagina.evaluate(() => document.querySelector("form#escribir").requestSubmit());
    await pagina.locator("form#escribir .muy-pesado").waitFor({ state: "attached", timeout: 5000 });
    expect(await pagina.locator("form#escribir .muy-pesado").innerText()).toContain("pesan 42 MB y el tope es 40 MB");
    await pagina.waitForTimeout(300);
    expect(panel.pedidos.filter((x) => x.startsWith("POST /chat/decir"))).toEqual([]);
    expect(await pagina.locator("main textarea[name=texto]").inputValue()).toBe("Instrucción larga con un video");
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("un botón de decidir sobre el tema se lleva lo que había en la caja de responder", async () => {
    const pagina = await abrir("/chat/hilo?id=7");
    await pagina.locator("form#responder textarea[name=texto]").fill("Respuesta a medio escribir");
    await Promise.all([pagina.waitForNavigation(), pagina.locator('button[name=accion][value=descartar]').click()]);
    expect(await pagina.locator("body > main .quedo textarea[readonly]").inputValue()).toBe("Respuesta a medio escribir");
  });
});

describe("un tema del chat", () => {
  it("la firma de cada mensaje mide un renglón: no deja un hueco entre el nombre y el texto", async () => {
    const pagina = await abrir("/chat/hilo?id=3");
    const altos = await pagina.evaluate(() => [...document.querySelectorAll("ol.conversacion .firma")].map((f: any) => Math.round(f.getBoundingClientRect().height)));
    expect(altos.length).toBeGreaterThan(0);
    expect(Math.max(...altos), `altos de las firmas: ${altos.join(", ")}`).toBeLessThanOrEqual(64);
  });
});

describe("el celular sin zoom", () => {
  const PANTALLAS = ["/", "/chat", "/chat/hilo?id=1", "/temas", "/memoria", "/mejoras", "/ajustes", "/agentes", "/ramas", "/propuestas", "/tareas", "/alfred"];

  it("la página dice que no se acerca, ni con dos dedos ni con dos toques", async () => {
    const pagina = await abrir("/chat");
    const dicho = await pagina.evaluate(() => ({ etiqueta: document.querySelector("meta[name=viewport]")!.content, toque: getComputedStyle(document.documentElement).touchAction }));
    expect(dicho.etiqueta).toContain("maximum-scale=1");
    expect(dicho.etiqueta).toContain("user-scalable=no");
    expect(dicho.toque).toBe("pan-x pan-y");
  });

  it("ninguna caja de escribir mide menos de 16 px, y ninguna pantalla es más ancha que el teléfono", async () => {
    for (const ruta of PANTALLAS) {
      const pagina = await abrir(ruta);
      const visto = await pagina.evaluate(() => ({
        chicas: [...document.querySelectorAll("main input:not([type=hidden],[type=checkbox],[type=radio],[type=file]), main textarea, main select")]
          .filter((c) => parseFloat(getComputedStyle(c).fontSize) < 16)
          .map((c) => `${c.tagName.toLowerCase()}[name=${c.getAttribute("name")}] ${getComputedStyle(c).fontSize}`),
        ancho: document.documentElement.scrollWidth,
        pantalla: document.documentElement.clientWidth,
      }));
      expect(visto.chicas, `${ruta}: cajas con letra chica`).toEqual([]);
      expect(visto.ancho, `${ruta}: la pantalla se sale por un lado`).toBeLessThanOrEqual(visto.pantalla);
    }
  });
});

describe("«Ir a lo último» da todo por leído", () => {
  const marca = async () => (await panel.deps.leido.de(0)).get("") ?? 0;
  // Horas después de las otras pruebas, que ya gastaron el tope de mensajes por hora.
  const llegaLuego = (hilo: number, texto: string): Promise<number> => ((minuto += 180), llega(hilo, texto));

  it("llegar con ese enlace marca hasta el último mensaje, sin bajar ni tocar nada", async () => {
    const ultimo = await llegaLuego(3, "Uno más, para que haya algo sin leer al final.");
    expect(await marca()).toBeLessThan(ultimo);
    const pagina = await abrir("/chat?ultimo=1&visto=1");
    await expect.poll(marca, { timeout: 5000 }).toBe(ultimo);
    expect(await sigueSinRecargar(pagina)).toBe(true);
  });

  it("el botón de bajar también: lo que llegó mientras leía arriba queda leído al tocarlo", async () => {
    const pagina = await abrir("/chat?ultimo=1");
    const ultimo = await llegaLuego(5, "Esto llega con el chat abierto y la persona leyendo más arriba.");
    await pagina.waitForSelector(`body > main #m${ultimo}`, { state: "attached", timeout: 15000 });
    expect(await marca()).toBeLessThan(ultimo);
    await pagina.evaluate(() => document.querySelector("body > main .bajar").click());
    await expect.poll(marca, { timeout: 5000 }).toBe(ultimo);
  });
});

