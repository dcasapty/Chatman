/**
 * La barra del celular, probada en un navegador de verdad (`npm run test:navegador`).
 *
 * `test/barra.test.ts` comprueba que las reglas están ESCRITAS; esto comprueba que la barra se PORTA como quedó: dónde
 * cae, cuánto mide, cuándo se achica, que su agua calza con la página y que la cápsula viaja al cambiar de pestaña. Cada
 * prueba viene de una vuelta contada en docs/CONTEXTO_AGENTICO.md («El líquido no salía en el iPhone» en adelante).
 * Si una falla, no se «arregla la prueba»: se revisa la barra.
 *
 * El panel se sirve aquí mismo (`servidor.ts`), sin Cloudflare. Chromium recorre los dos caminos de la hoja de estilos:
 * el suyo, y el del iPhone (se presenta como iPhone para que le llegue la copia de la página, y a ese se le sirve la hoja
 * con la pregunta `@supports` que aparta a Safari cambiada). Con `NAVEGADOR=webkit` corre en el WebKit de Playwright, que
 * en una Mac toma ese camino solo y en Linux necesita el mismo disfraz (no es el Safari de Apple). La franja de abajo del iPhone (34) se finge en la hoja: ningún navegador de escritorio la tiene.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type BrowserContext, type Page } from "playwright";
import { ESTILOS, RUTA_ESTILOS } from "../../src/estilos";
import { AHORA, depsDePrueba } from "../datos";
import { aDondeVa, botonesDelPie, huecoAntesDelPie, acabado, asentar, bajarAlFinal, compararCopia, inicioDeLaHoja, medir, medirChat, mensajeDeTituloLargo, pestanas, piezasCortadas, ponerEn, recorrer, renglonesDeTema, ritmo, tocablesDelTexto, transicionTerminada, vigilarAnchoAlCargar,
  vigilarTransicion, yaBajo, type Caja } from "./en_pagina";
import { sembrar, servirPanel, type Panel } from "./servidor";

type Camino = "chromium" | "iphone";
const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const CAMINOS: Camino[] = MOTOR === "webkit" ? ["iphone"] : ["chromium", "iphone"];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";

/** Un iPhone de 390 de ancho con su franja de abajo de 34: las medidas salieron de ahí (décima vuelta). */
const ANCHO = 390;
const ALTO = 844;
const FRANJA = 34;
/** La franja de arriba: donde el iPhone pinta la hora, la señal y la batería (con la app en la pantalla de inicio). */
const ARRIBA = 59;
const BARRA: Caja = { x: 22, y: ALTO - 22 - 60, ancho: 346, alto: 60 };
const CHICA = 0.84;

const PESTANAS: Array<[ruta: string, nombre: string]> = [["/", "Inicio"], ["/chat", "Chat"], ["/memoria", "Memoria"], ["/mejoras", "Mejoras"], ["/ajustes", "Ajustes"]];
const OTRAS = ["/agentes", "/mapa", "/matriz", "/versiones", "/sistemas", "/historial", "/ramas", "/temas", "/diferencias", "/incidentes", "/control", "/avisos", "/chat/hilo?id=1", "/memoria/leccion?id=1", "/elemento?tipo=modulo&nombre=mod_comun_00"];
const TODAS = [...PESTANAS.map(([ruta]) => ruta), ...OTRAS];
/** En el chat nada pasa por debajo de la barra: no lleva copia, no baja la hoja y la barra no se achica. */
const CON_CHARLA = ["/chat"];
/** Sin la copia detrás de la barra: el chat, y Avisos y el Cerebro de Memoria porque llevan un guion (correría dos veces). Ahí queda el vidrio. */
const SIN_COPIA = [...CON_CHARLA, "/avisos", "/memoria"];
/** Pantallas largas con los datos sembrados: aquí sí hay qué bajar. */
const LARGAS = ["/", "/memoria?vista=lista", "/mejoras", "/ajustes", "/agentes", "/mapa", "/matriz", "/versiones", "/ramas", "/temas", "/chat/hilo?id=1"];
// Las que caben enteras: no hay nada que bajar, y la copia es más baja que la pantalla.
const CORTAS = ["/sistemas", "/propuestas", "/control"];

let panel: Panel;
let navegador: Browser;
const abiertos: BrowserContext[] = [];

/** La hoja de estilos como la vería un teléfono: con su franja de abajo y, para quien dice ser iPhone en Chromium, por el camino de Safari. */
function disfrazar(hoja: string, agente: string): string {
  const cambiar = (texto: string, de: string | RegExp, a: string): string => {
    if (typeof de === "string" ? !texto.includes(de) : !de.test(texto)) throw new Error(`La hoja de estilos ya no dice «${de}»: hay que poner al día el disfraz de test/navegador/barra.navegador.ts.`);
    return texto.replaceAll(de, a);
  };
  const conFranja = cambiar(cambiar(hoja, /env\(safe-area-inset-bottom(?:,0px)?\)/g, `${FRANJA}px`), /env\(safe-area-inset-top(?:,0px)?\)/g, `${ARRIBA}px`);
  // El WebKit de Linux (el del CI) tampoco entiende `-apple-system-body`: sin el disfraz se cree Chromium y esconde el agua.
  return agente.includes("iPhone") && (MOTOR === "chromium" || process.platform !== "darwin") ? cambiar(conFranja, "(not (font:-apple-system-body))", "(not (color:red))") : conFranja;
}

interface Perfil {
  camino: Camino;
  ancho: number;
  alto: number;
  menosMovimiento: boolean;
}

async function abrir(cambios: Partial<Perfil> = {}): Promise<Page> {
  const perfil: Perfil = { camino: "chromium", ancho: ANCHO, alto: ALTO, menosMovimiento: false, ...cambios };
  const contexto = await navegador.newContext({
    viewport: { width: perfil.ancho, height: perfil.alto },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: perfil.menosMovimiento ? "reduce" : "no-preference",
    ...(perfil.camino === "iphone" ? { userAgent: IPHONE } : {}),
  });
  abiertos.push(contexto);
  await contexto.addInitScript(vigilarTransicion);
  await contexto.addInitScript(vigilarAnchoAlCargar);
  return contexto.newPage();
}

async function ir(pagina: Page, ruta: string): Promise<void> {
  const respuesta = await pagina.goto(`${panel.url}${ruta}`, { waitUntil: "load" });
  expect(respuesta?.status(), `${ruta} no abrió`).toBe(200);
}

/** El nombre de una pestaña para quien no ve: puede seguirle lo que espera («Inicio 3 por aprobar»). */
const pestana = (nombre: string): RegExp => new RegExp(`^${nombre}( \\d.*)?$`);
const cerca = (valor: number, esperado: number, margen: number, que: string): void => expect(Math.abs(valor - esperado), `${que}: salió ${valor} y se esperaba ${esperado} (±${margen})`).toBeLessThanOrEqual(margen);
function cajaCerca(caja: Caja | null, esperada: Caja, que: string, margen = 0.25): void {
  expect(caja, `${que}: no está`).not.toBeNull();
  for (const lado of ["x", "y", "ancho", "alto"] as const) cerca(caja![lado], esperada[lado], margen, `${que}, ${lado}`);
}

/** Cuántas veces una serie cambia de sentido (de crecer a achicarse o al revés), sin contar el ruido menor que `ruido`. */
function vueltas(serie: readonly number[], ruido = 0.2): number {
  let sentido = 0;
  let cuenta = 0;
  let ancla = serie[0];
  for (const valor of serie) {
    if (Math.abs(valor - ancla) < ruido) continue;
    const ahora = Math.sign(valor - ancla);
    if (sentido && ahora !== sentido) cuenta++;
    sentido = ahora;
    ancla = valor;
  }
  return cuenta;
}
const todos = (serie: readonly number[], esperado: number, margen: number, que: string): void => {
  const peor = serie.reduce((a, b) => (Math.abs(b - esperado) > Math.abs(a - esperado) ? b : a), esperado);
  cerca(peor, esperado, margen, `${que} (${serie.length} cuadros)`);
};

beforeAll(async () => {
  const deps = depsDePrueba();
  await sembrar(deps);
  // Si la hoja cambió y el disfraz ya no le calza, que se sepa aquí y no como veinte medidas raras.
  for (const agente of ["", IPHONE]) disfrazar(ESTILOS, agente);
  panel = await servirPanel(deps, disfrazar);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
});
afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((contexto) => contexto.close()));
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe.each(CAMINOS)("la barra del celular (camino de %s)", (camino) => {
  it("mide 346 × 60, a 22 de cada lado y a 22 del borde, y cae igual en todas las pantallas, chat incluido", async () => {
    const pagina = await abrir({ camino });
    for (const ruta of TODAS) {
      await ir(pagina, ruta);
      // Se mide quieta, no a medio asentarse.
      await pagina.evaluate(asentar);
      const m = await pagina.evaluate(medir);
      const donde = `${ruta} [${camino}]`;
      expect([m.ancho, m.alto]).toEqual([ANCHO, ALTO]);
      // Undécima vuelta: «el icono de chat deja la barra donde debe; los demás la suben».
      cajaCerca(m.barra, BARRA, `la barra en ${donde}`);
      expect(m.posicion, donde).toBe("fixed");
      expect(m.sobraDeAncho, `${donde}: el documento se sale de ancho`).toBeLessThanOrEqual(0);
      expect(m.sobraDeAnchoEnLaHoja, `${donde}: la página se sale de ancho`).toBeLessThanOrEqual(0);
      expect(m.marcaALaVista, `${donde}: en el celular no va el nombre arriba`).toBe(false);
      expect(m.animacionesSinFin, `${donde}: hay una animación sin fin`).toBe(0);
      expect([...new Set(m.nombresDeTransicion)].sort(), `${donde}: nombres de transición repetidos`).toEqual([...m.nombresDeTransicion].sort());
      if (camino === "iphone" && !SIN_COPIA.includes(ruta)) {
        // El agua es una capa aparte con la copia de la página: mismo sitio y mismo tamaño que la barra.
        // Margen: en reposo `--e` vale 0 o .001 (src/estilos.ts, .ritmo-c), y la barra y el agua no siempre caen en el mismo.
        // Son 346 × .16 × .001 = 0,055 puntos, que nadie ve; con 0,05 la prueba dependía de la suerte.
        cajaCerca(m.agua, m.barra!, `el agua en ${donde}`, 0.06);
        expect(m.fondoDeLaBarra, `${donde}: con la copia, la barra no desenfoca el fondo`).toBe("none");
      } else if (camino === "iphone") {
        expect(m.hayCopia, `${donde}: aquí no va la copia`).toBe(false);
        expect(m.fondoDeLaBarra, donde).toContain("blur(");
      } else {
        // A quien no es un iPhone no se le manda la copia (sexta vuelta), y Chromium dobla el fondo con el lente.
        expect(m.hayCopia, `${donde}: la copia solo va al iPhone`).toBe(false);
        expect(m.lenteDeLaBarra, donde).toContain("#lente");
      }
      // Duodécima vuelta: en la transición entre páginas solo entra la cápsula. La barra y el agua, con nombre propio, se
      // volvían una foto durante el cambio y no recibían toques.
      expect(m.nombresDeTransicion.filter((n) => n !== "pestana"), `${donde}: solo la cápsula tiene nombre de transición`).toEqual([]);
    }
  });

  it("baja la hoja y no el documento, y lo último de cada página queda por encima de la barra", async () => {
    const pagina = await abrir({ camino });
    for (const ruta of LARGAS) {
      await ir(pagina, ruta);
      const m = await pagina.evaluate(medir);
      const donde = `${ruta} [${camino}]`;
      // Octava vuelta: con el documento quieto, el iPhone no deja la barra a media pantalla.
      expect(m.documentoBaja, `${donde}: el documento no puede bajar`).toBe(0);
      expect(m.desbordeDelDocumento, donde).toEqual(["hidden", "hidden"]);
      expect(m.desbordeDeLaHoja, donde).toBe("auto");
      expect(m.hojaAlto, `${donde}: la hoja mide la pantalla`).toBe(ALTO);
      expect(m.hojaBaja, `${donde}: con los datos sembrados esta pantalla tiene que ser larga`).toBeGreaterThan(300);
      // La rueda (o el dedo) mueve la hoja; el documento se queda donde está.
      await pagina.mouse.move(ANCHO / 2, 300);
      await pagina.mouse.wheel(0, 400);
      await pagina.waitForFunction(yaBajo, { quien: "hoja" as const, minimo: 100 });
      const fin = await pagina.evaluate(bajarAlFinal);
      expect(fin.documento, `${donde}: el documento se movió`).toEqual([0, 0, 0]);
      expect(fin.bajado, donde).toBe(m.hojaBaja);
      expect(fin.finDeLoUltimo, `${donde}: lo último queda tapado por la barra`).toBeLessThanOrEqual(BARRA.y);
    }
    // En el chat la caja de escribir nunca queda bajo el menú.
    await ir(pagina, "/chat");
    expect((await pagina.evaluate(medirChat)).finDeLaCaja).toBeLessThanOrEqual(BARRA.y);
  });

  it("nada que se toca queda bajo la hora del teléfono: ni lo de arriba del chat ni el comienzo de cada pantalla", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    const chat = await pagina.evaluate(medirChat);
    // Lo de arriba del chat (el botón que abre temas, salas y agentes; antes eran las salas en fila) empieza debajo de la
    // franja de arriba, y se puede tocar.
    expect(chat.inicioDeLoDeArriba, "lo de arriba del chat queda bajo la hora del teléfono").toBeGreaterThanOrEqual(ARRIBA);
    expect(chat.loDeArribaSeToca, "algo tapa el botón de la lista").toBe(true);
    // Y el chat llega hasta la barra: ni la pisa ni deja un hueco muerto.
    expect(BARRA.y - chat.finDeLaCaja, "hueco entre la caja de escribir y la barra").toBeGreaterThanOrEqual(8);
    expect(BARRA.y - chat.finDeLaCaja, "hueco entre la caja de escribir y la barra").toBeLessThanOrEqual(16);
    for (const [ruta] of PESTANAS.filter(([r]) => !CON_CHARLA.includes(r))) {
      await ir(pagina, ruta);
      const primero = await pagina.evaluate(inicioDeLaHoja);
      expect(primero, `${ruta} empieza bajo la hora del teléfono`).toBeGreaterThanOrEqual(ARRIBA);
    }
  });

  it("al bajar se achica al 84 % desde su centro, se queda así al parar y vuelve al subir, sin esperar a llegar arriba", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/memoria?vista=lista");
    cerca(await pagina.evaluate(asentar), BARRA.ancho, 0.25, "la barra al abrir");
    const [bajando, frenando, parada, subiendo, deVuelta] = await pagina.evaluate(recorrer, {
      donde: "body>main",
      fases: [{ px: 7, ms: 800 }, { px: 0, ms: 400 }, { px: 0, ms: 1200 }, { px: -7, ms: 400 }, { px: 0, ms: 700 }],
    });
    const chica = BARRA.ancho * CHICA;
    // Bajar: de 346 a 291 de una sola pasada (la transición rebota un pelo al llegar: una vuelta, no más).
    expect(vueltas([...bajando.anchos, ...frenando.anchos]), `al bajar el tamaño va y viene: ${bajando.anchos.map((a) => a.toFixed(1)).join(" ")}`).toBeLessThanOrEqual(1);
    expect(Math.min(...bajando.anchos, ...frenando.anchos), "se achica de más").toBeGreaterThanOrEqual(chica - 3);
    cerca(frenando.anchos.at(-1)!, chica, 0.3, "recién parada");
    // Parada sigue chica (novena y décima vuelta: no vuelve sola al soltar), y se achicó desde el centro.
    todos(parada.anchos, chica, 0.3, "parada más de un segundo");
    cerca(parada.centro[0], BARRA.x + BARRA.ancho / 2, 0.3, "el centro, a lo ancho");
    cerca(parada.centro[1], BARRA.y + BARRA.alto / 2, 0.3, "el centro, a lo alto");
    cerca(parada.alto, BARRA.alto * CHICA, 0.3, "el alto de la barra chica");
    // Subir: vuelve entera aunque la página no haya llegado arriba.
    expect(vueltas([...subiendo.anchos, ...deVuelta.anchos]), `al subir el tamaño va y viene: ${subiendo.anchos.map((a) => a.toFixed(1)).join(" ")}`).toBeLessThanOrEqual(1);
    expect(Math.max(...subiendo.anchos, ...deVuelta.anchos), "crece de más").toBeLessThanOrEqual(BARRA.ancho + 3);
    cerca(deVuelta.anchos.at(-1)!, BARRA.ancho, 0.3, "tras subir");
    expect(deVuelta.bajado, "la página no llegó arriba y aun así la barra volvió").toBeGreaterThan(50);
    // El agua se recorta a la misma forma que la barra en cada cuadro.
    for (const fase of [bajando, frenando, parada, subiendo, deVuelta]) expect(fase.aguaIgual, "el agua no sigue a la barra").toBe(true);
  });

  it("con el dedo lento o tembloroso el tamaño no tiembla: es chica o entera, nunca a medias", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/memoria?vista=lista");
    await pagina.evaluate(asentar);
    const chica = BARRA.ancho * CHICA;
    const quieta = { px: 0, ms: 450 };
    const [lento, q1, masLento, q2, temblando, q3, aRatos, q4] = await pagina.evaluate(recorrer, {
      donde: "body>main",
      fases: [{ px: 1, ms: 900 }, quieta, { px: 1, cada: 3, ms: 900 }, quieta, { px: [6, 6, -1], ms: 900 }, quieta, { px: [1, 0, 3, 0, 0, 9, 1], ms: 900 }, quieta],
    });
    // Décima vuelta: con el tamaño atado a la velocidad, el dedo lento daba valores a medias.
    expect(vueltas([...lento.anchos, ...q1.anchos]), `bajando a 1 px por cuadro: ${lento.anchos.map((a) => a.toFixed(1)).join(" ")}`).toBeLessThanOrEqual(1);
    cerca(q1.anchos.at(-1)!, chica, 0.3, "tras bajar lento");
    // Ya chica, seguir bajando (más lento, a tirones, con el dedo temblando) no la mueve ni un píxel.
    for (const [fase, que] of [[masLento, "bajando a 1 px cada 3 cuadros"], [q2, "parada"], [temblando, "bajando con temblor"], [q3, "parada"], [aRatos, "bajando a tirones"], [q4, "parada"]] as const) todos(fase.anchos, chica, 0.3, que);
    // Subir pide más impulso que bajar (en iOS hacen falta más del doble de puntos): muy despacio se queda chica…
    const [subeMuyLento, s0] = await pagina.evaluate(recorrer, { donde: "body>main", fases: [{ px: -1, cada: 4, ms: 900 }, quieta] });
    todos(subeMuyLento.anchos, chica, 0.3, "subiendo muy despacio");
    todos(s0.anchos, chica, 0.3, "parada tras subir muy despacio");
    // …y con el dedo decidido vuelve entera, de una sola pasada y sin temblar después.
    const [subeLento, s1, subeTemblando, s2] = await pagina.evaluate(recorrer, { donde: "body>main", fases: [{ px: -3, ms: 700 }, quieta, { px: [-6, -6, 1], ms: 700 }, quieta] });
    expect(vueltas([...subeLento.anchos, ...s1.anchos]), `subiendo a 3 px por cuadro: ${subeLento.anchos.map((a) => a.toFixed(1)).join(" ")}`).toBeLessThanOrEqual(1);
    cerca(s1.anchos.at(-1)!, BARRA.ancho, 0.3, "tras subir");
    todos(subeTemblando.anchos, BARRA.ancho, 0.3, "subiendo con temblor");
    todos(s2.anchos, BARRA.ancho, 0.3, "parada tras subir");
    expect(s2.bajado, "la prueba se quedó sin página").toBeGreaterThan(50);
  });

  it("el ritmo sigue a la hoja que baja, y debajo de la barra se corta la herencia", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/memoria?vista=lista");
    for (const altura of [0, 250, 900]) {
      await pagina.evaluate(ponerEn, altura);
      await pagina.evaluate(asentar);
      const r = await pagina.evaluate(ritmo);
      expect(r.bajado).toBe(altura);
      // Octava vuelta: las animaciones siguen a `main` (--pagina), no al documento, que ya no baja.
      cerca(r.p, altura, 1, "--p (píxeles bajados)");
      // Décima vuelta: sin el corte, cada cuadro recalcula el estilo de toda la copia.
      expect(r.pDentro, "--p dentro de la barra").toBe(0);
      if (camino === "iphone") cerca(r.margenDeLaCopia!, BARRA.alto + (FRANJA - 12) - ALTO - altura, 1, "la copia sube un píxel por cada píxel bajado");
    }
  });

  it("en el chat la barra no se achica nunca", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    expect((await pagina.evaluate(medirChat)).sube, "con los datos sembrados el chat tiene que poder subir").toBeGreaterThan(200);
    const fases = await pagina.evaluate(recorrer, { donde: ".charla .ventana", fases: [{ px: -7, ms: 500 }, { px: 0, ms: 300 }, { px: 7, ms: 400 }, { px: 0, ms: 300 }] });
    expect(Math.abs(fases[0].bajado), "la ventana del chat no se movió").toBeGreaterThan(50);
    for (const fase of fases) todos(fase.anchos, BARRA.ancho, 0.01, "la barra en el chat");
    expect((await pagina.evaluate(medir)).transform).toBe("none");
  });

  it("a quien pide menos movimiento no se le achica la barra ni se le anima el cambio de página", async () => {
    const pagina = await abrir({ camino, menosMovimiento: true });
    await ir(pagina, "/memoria?vista=lista");
    const fases = await pagina.evaluate(recorrer, { donde: "body>main", fases: [{ px: 7, ms: 600 }, { px: 0, ms: 400 }, { px: -7, ms: 300 }, { px: 0, ms: 300 }] });
    // Solo para saber que la página se movió de verdad. En una máquina lenta hay menos cuadros y baja menos.
    expect(fases[0].bajado, "la página no se movió").toBeGreaterThan(50);
    for (const fase of fases) todos(fase.anchos, BARRA.ancho, 0.01, "la barra con menos movimiento");
    cajaCerca((await pagina.evaluate(medir)).barra, BARRA, "la barra con menos movimiento", 0.01);
    await pagina.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: pestana("Mejoras") }).click();
    await pagina.waitForURL("**/mejoras");
    const t = await (await pagina.waitForFunction(transicionTerminada)).jsonValue();
    expect(t!.hay).toBe(false);
  });

  it("tiene cinco pestañas de solo icono, una sola marcada en naranja sobre su cápsula, y todas con nombre para quien no ve", async () => {
    const pagina = await abrir({ camino });
    for (const [ruta, nombre] of PESTANAS) {
      await ir(pagina, ruta);
      const p = await pagina.evaluate(pestanas);
      expect(p.lista.map((x) => x.nombre), ruta).toEqual(PESTANAS.map(([, n]) => n));
      expect(p.lista.filter((x) => x.marcada).map((x) => x.nombre), ruta).toEqual([nombre]);
      for (const x of p.lista) {
        // A la vista queda solo el icono, con su trazo de siempre; el nombre sigue ahí para el lector de pantalla.
        expect(Math.max(x.nombreALaVista.ancho, x.nombreALaVista.alto), `${ruta}: el nombre «${x.nombre}» se ve`).toBeLessThanOrEqual(1);
        cerca(x.icono.ancho, 28, 0.05, `${ruta}: el ancho del icono de «${x.nombre}»`);
        cerca(x.icono.alto, 28, 0.05, `${ruta}: el alto del icono de «${x.nombre}»`);
        expect(x.trazo).toBe("1.7px");
        // Al alcance del pulgar: ningún botón de menos de 44.
        expect(Math.min(x.caja.ancho, x.caja.alto), `${ruta}: «${x.nombre}» es muy chico para el dedo`).toBeGreaterThanOrEqual(44);
        expect(x.caja.x, ruta).toBeGreaterThanOrEqual(BARRA.x);
        expect(x.caja.x + x.caja.ancho, ruta).toBeLessThanOrEqual(BARRA.x + BARRA.ancho);
        expect(x.color === p.naranja, `${ruta}: «${x.nombre}» ${x.marcada ? "va" : "no va"} en naranja`).toBe(x.marcada);
        expect(x.toque, `${ruta}: «${x.nombre}» sin tocar`).toBe("rgba(0, 0, 0, 0)");
        expect(await pagina.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: pestana(x.nombre) }).count(), `${ruta}: «${x.nombre}» sin nombre accesible`).toBe(1);
      }
      // La cápsula es una sola pieza, centrada en la pestaña marcada.
      expect(p.capsulas, ruta).toHaveLength(1);
      const marcada = p.lista.find((x) => x.marcada)!.caja;
      cajaCerca(p.capsulas[0], { x: marcada.x - 5, y: marcada.y + 6, ancho: marcada.ancho + 10, alto: marcada.alto - 12 }, `la cápsula en ${ruta}`, 0.3);
      // La copia del agua es solo dibujo: nadie llega a ella con el teclado ni con el lector.
      expect(await pagina.locator(".reflejo").getByRole("link").count(), ruta).toBe(0);
    }
    // Una pantalla que no es pestaña del celular marca a su madre: la cápsula nunca queda sin origen ni destino.
    for (const [ruta, madre] of [["/agentes", "Ajustes"], ["/sistemas", "Ajustes"], ["/matriz", "Inicio"], ["/versiones", "Inicio"], ["/historial", "Inicio"]] as const) {
      await ir(pagina, ruta);
      const fuera = await pagina.evaluate(pestanas);
      expect(fuera.lista.map((x) => x.nombre), ruta).toEqual(PESTANAS.map(([, n]) => n));
      expect(fuera.lista.filter((x) => x.color === fuera.naranja).map((x) => x.nombre), `${ruta}: la pestaña madre va en naranja`).toEqual([madre]);
      expect(fuera.capsulas, ruta).toHaveLength(1);
      const caja = fuera.lista.find((x) => x.nombre === madre)!.caja;
      cajaCerca(fuera.capsulas[0], { x: caja.x - 5, y: caja.y + 6, ancho: caja.ancho + 10, alto: caja.alto - 12 }, `la cápsula en ${ruta}`, 0.3);
    }
  });

  it("al tocar otra pestaña se enciende ahí una cápsula tenue, y solo cambia ese color", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/");
    // Se compara al píxel exacto: primero hay que dejar que la barra termine de asentarse tras cargar.
    await pagina.evaluate(asentar);
    const antes = await pagina.evaluate(pestanas);
    const barra = pagina.getByRole("navigation", { name: "Principal" });
    await barra.getByRole("link", { name: pestana("Memoria") }).hover();
    await expect.poll(async () => (await pagina.evaluate(pestanas)).lista[2].toque, { timeout: 5000 }).not.toBe("rgba(0, 0, 0, 0)");
    const durante = await pagina.evaluate(pestanas);
    // Si al tocar apareciera o se moviera algo, iOS pediría un segundo toque.
    // A la centésima de píxel: WebKit deja colas de diezmilésimas al terminar un movimiento, que nadie ve.
    const fina = (c: Caja) => [c.x, c.y, c.ancho, c.alto].map((n) => Math.round(n * 100) / 100);
    expect(durante.lista.map((x) => [fina(x.caja), fina(x.icono), x.marcada, x.color])).toEqual(antes.lista.map((x) => [fina(x.caja), fina(x.icono), x.marcada, x.color]));
    expect(durante.capsulas.map(fina)).toEqual(antes.capsulas.map(fina));
    expect(durante.lista.filter((x) => x.toque !== "rgba(0, 0, 0, 0)").map((x) => x.nombre)).toEqual(["Memoria"]);
    // La sombra del toque nunca se monta sobre la cápsula de la marcada, ni siquiera en la pestaña de al lado.
    const [capsula] = antes.capsulas;
    const alLado = antes.lista[1].cajaDelToque;
    expect(alLado.ancho).toBeGreaterThanOrEqual(44);
    expect(alLado.x, "la sombra del toque se monta sobre la cápsula de al lado").toBeGreaterThan(capsula.x + capsula.ancho);
    // La pestaña marcada ya tiene su cápsula: no se enciende otra encima.
    await barra.getByRole("link", { name: pestana("Inicio") }).hover();
    await expect.poll(async () => (await pagina.evaluate(pestanas)).lista[2].toque, { timeout: 5000 }).toBe("rgba(0, 0, 0, 0)");
    expect((await pagina.evaluate(pestanas)).lista[0].toque).toBe("rgba(0, 0, 0, 0)");
  });

  it("al cargar una página la barra sale entera desde el primer cuadro: no crece ni se achica sola", async () => {
    const pagina = await abrir({ camino });
    for (const ruta of ["/", "/memoria", "/chat"]) {
      await ir(pagina, ruta);
      await pagina.waitForTimeout(700);
      const anchos = (await pagina.evaluate("window.__anchosAlCargar")) as number[];
      expect(anchos.length, `${ruta} [${camino}]: no se midió ningún cuadro`).toBeGreaterThan(5);
      // Un cuarto de píxel de margen: al activarse el ritmo hay un ajuste de centésimas que no se ve. Crecer desde chica serían 55.
      todos(anchos, BARRA.ancho, 0.25, `el ancho de la barra al cargar ${ruta} [${camino}]`);
    }
  });

  it("de una pestaña a otra solo viaja la cápsula: ni la página ni la barra entran en la transición", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/");
    let desde = "/";
    for (const [ruta, nombre] of [...PESTANAS.slice(1), PESTANAS[0]]) {
      const capsulaAntes = (await pagina.evaluate(pestanas)).capsulas[0];
      await pagina.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: pestana(nombre) }).click();
      await pagina.waitForURL(`${panel.url}${ruta}`);
      const t = (await (await pagina.waitForFunction(transicionTerminada)).jsonValue())!;
      const paso = `${desde} → ${ruta} [${camino}]`;
      expect(t.error, paso).toBe("");
      expect([t.hay, t.lista, t.fin], `${paso}: no hubo transición`).toEqual([true, true, true]);
      const pieza = (cual: string) => t.piezas.find((x) => x.pieza === cual);
      // La cápsula sale de donde estaba en la página anterior y tarda 0,22 s. Nada más se anima.
      const capsula = pieza("::view-transition-group(pestana)");
      expect(capsula, `${paso}: la cápsula no viaja`).toBeDefined();
      expect(capsula!.dura, paso).toBe(220);
      const [x, y] = /matrix\([^)]*?, ([-\d.]+), ([-\d.]+)\)$/.exec(capsula!.desde)?.slice(1).map(Number) ?? [NaN, NaN];
      cerca(x, capsulaAntes.x, 1, `${paso}: de dónde sale la cápsula, a lo ancho`);
      cerca(y, capsulaAntes.y, 1, `${paso}: de dónde sale la cápsula, a lo alto`);
      expect(t.piezas.map((z) => z.pieza).filter((z) => !z.includes("(pestana)")), `${paso}: algo más que la cápsula entra en la transición`).toEqual([]);
      // Ya en la página nueva: la barra donde siempre, entera, y la cápsula en la pestaña nueva.
      const m = await pagina.evaluate(medir);
      cajaCerca(m.barra, BARRA, `la barra tras ${paso}`);
      const p = await pagina.evaluate(pestanas);
      expect(p.lista.filter((z) => z.marcada).map((z) => z.nombre), paso).toEqual([nombre]);
      expect(p.capsulas, paso).toHaveLength(1);
      expect(Math.abs(p.capsulas[0].x - capsulaAntes.x), `${paso}: la cápsula no cambió de pestaña`).toBeGreaterThan(40);
      desde = ruta;
    }
  });

  it("un toque en otra pestaña justo al llegar la página no se pierde", async () => {
    // Duodécima vuelta: con la página y la barra dentro de la transición, durante un tercio de segundo la barra era una
    // foto y el toque no llegaba. Aquí se toca sin esperar a que nada termine.
    const pagina = await abrir({ camino });
    await ir(pagina, "/");
    const barra = pagina.getByRole("navigation", { name: "Principal" });
    for (const [ruta, nombre] of [PESTANAS[2], PESTANAS[3], PESTANAS[4], PESTANAS[0]]) {
      await barra.getByRole("link", { name: pestana(nombre) }).click({ noWaitAfter: true, force: true });
      await pagina.waitForURL(`${panel.url}${ruta}`, { waitUntil: "commit", timeout: 5000 });
    }
  });

  it("en el chat, el título del tema cabe en un renglón y no ensancha nada", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    const renglones = await pagina.evaluate(renglonesDeTema);
    expect(renglones.length, "con los datos sembrados tiene que haber temas").toBeGreaterThan(3);
    expect(renglones.some((r) => r.cortado), "algún título tiene que ser más largo que el renglón").toBe(true);
    for (const r of renglones) {
      expect(r.alto, `«${r.texto}» ocupa más de un renglón`).toBeLessThanOrEqual(r.renglon * 1.5);
      expect(r.sobra, `«${r.texto}» se sale de la burbuja`).toBeLessThanOrEqual(0.5);
    }
  });

  it("en el chat, un nombre o un código dentro del texto se toca con el dedo y no separa los renglones", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    const tocables = await pagina.evaluate(tocablesDelTexto);
    expect(tocables.map((t) => t.texto)).toEqual(["@Ope de Beta", "#tema1"]);
    for (const t of tocables) {
      expect(t.alto, t.texto).toBeGreaterThanOrEqual(44);
      expect([t.arriba, t.abajo], `«${t.texto}» no recibe el toque en sus bordes`).toEqual([true, true]);
      expect(Math.abs(t.separa), `«${t.texto}» separó los renglones`).toBeLessThan(0.5);
    }
  });

  it("en el chat, «Leer N palabras más» no se pisa con la hora del mensaje", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    const huecos = await pagina.evaluate(huecoAntesDelPie);
    expect(huecos.length, "con los datos sembrados tiene que haber un mensaje largo").toBeGreaterThan(0);
    for (const hueco of huecos) expect(hueco).toBeGreaterThanOrEqual(2);
  });

  it("en el chat, «Escuchar» y «Copiar» se tocan con el dedo en cada mensaje, sin taparse entre ellos", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    await pagina.waitForSelector(".con-guion .hacer button");
    const botones = await pagina.evaluate(botonesDelPie);
    expect(new Set(botones.map((b) => b.nombre))).toEqual(new Set(["Escuchar", "Copiar"]));
    for (const b of botones) {
      expect(b.ancho, b.nombre).toBeGreaterThanOrEqual(44);
      expect(b.alto, b.nombre).toBeGreaterThanOrEqual(44);
      expect(b.recibe, `«${b.nombre}» no recibe el toque en sus bordes`).toEqual([true, true, true, true]);
      expect(b.izquierda, `«${b.nombre}» se sale de la pantalla`).toBeGreaterThanOrEqual(0);
      expect(b.pisaLeer, `«${b.nombre}» tapa «Leer N palabras más»`).toBeLessThanOrEqual(1);
    }
  });

  it("al responder en el chat, dónde cae la respuesta cabe en un renglón y «Quitar» se toca con el dedo", async () => {
    const pagina = await abrir({ camino });
    await ir(pagina, "/chat");
    const largo = await pagina.evaluate(mensajeDeTituloLargo);
    await ir(pagina, `/chat?traer=mensaje:${largo}`);
    const m = await pagina.evaluate(aDondeVa);
    expect(m.cortado, "el título de la prueba tiene que ser más largo que el renglón").toBe(true);
    expect(m.alto).toBeLessThanOrEqual(46);
    expect(m.quitar.alto).toBeGreaterThanOrEqual(44);
    expect(m.quitar.ancho).toBeGreaterThanOrEqual(44);
    expect(m.quitar.derecha).toBeLessThanOrEqual(ANCHO);
    expect(m.ancho).toBeLessThanOrEqual(ANCHO);
    // Quitar deja la caja de siempre.
    await pagina.locator(".a-donde > :last-child").click();
    await pagina.waitForSelector(".a-donde", { state: "detached" });
  });

  it("con el teclado abierto en el chat, la barra se quita y el alto es para escribir", async () => {
    const pagina = await abrir({ camino, alto: 400 });
    await ir(pagina, "/chat");
    expect(await pagina.locator("nav").isVisible()).toBe(false);
    await ir(pagina, "/memoria?vista=lista");
    expect(await pagina.locator("nav").isVisible()).toBe(true);
  });
});

describe.runIf(CAMINOS.includes("iphone"))("el agua del iPhone: la copia de la página dentro de la píldora", () => {
  it("calza con la página en todas las pantallas, a varias alturas, con la barra entera y achicada", async () => {
    const pagina = await abrir({ camino: "iphone" });
    for (const ruta of [...LARGAS, "/historial", "/diferencias", ...CORTAS]) {
      await ir(pagina, ruta);
      let comparadas = 0;
      // Arriba, a media página (la barra se va achicando), al final, y de vuelta hacia arriba (la barra va creciendo).
      for (const altura of [0, 137, 480, "fin", 61] as const) {
        const c = await pagina.evaluate(compararCopia, altura);
        expect(c, `${ruta}: no hay agua`).not.toBeNull();
        const donde = `${ruta} bajado ${c!.bajado} (barra al ${Math.round(c!.escala * 100)} %)`;
        // Todo lo que cambie de alto descuadra la copia: fotos sin alto fijo, botones ocultos, desplegables.
        expect(c!.piezasEnCopia, `${donde}: la copia no tiene las mismas piezas`).toBe(c!.piezasEnPagina);
        if (CORTAS.includes(ruta)) expect(c!.altoDeLaCopia, `${donde}: el alto de la copia`).toBeLessThanOrEqual(c!.altoDeLaPagina + 1);
        else cerca(c!.altoDeLaCopia, c!.altoDeLaPagina, 1, `${donde}: el alto de la copia`);
        // Con la barra quieta, al píxel. Mientras cambia de tamaño (dos décimas de segundo) el motor de Safari mide la
        // barra y la copia en instantes que no siempre coinciden, aun congelando el movimiento: en una máquina lenta se
        // vio hasta 1,6 px de diferencia sin que nada estuviera mal. Ahí se admite un poco más.
        expect(c!.peor, `${donde}: la copia no calza en ${c!.donde}`).toBeLessThanOrEqual(c!.enMarcha ? 2.5 : 1);
        // Las tres trampas de Safari: el filtro va sobre la capa del agua, a medio tamaño, y adentro no hay capas.
        expect(c!.conCapa, `${donde}: hay capas propias dentro de la copia`).toBe(0);
        expect(c!.sueltos, `${donde}: algo se mueve o va suelto dentro de la copia`).toEqual([]);
        expect(c!.filtro, donde).toContain("#lente-tercio");
        expect(c!.hayLente, `${donde}: falta el filtro #lente-tercio en la página`).toBe(true);
        expect(c!.inerte, `${donde}: la copia tiene que ser solo dibujo`).toBe(true);
        comparadas += c!.comparadas;
      }
      if (!CORTAS.includes(ruta)) expect(comparadas, `${ruta}: nada pasó por detrás de la barra, la prueba no midió nada`).toBeGreaterThan(5);
    }
  });

  it("en Inicio el equipo entero se ve sin deslizar y ningún aro sale cortado", async () => {
    const pagina = await abrir({ camino: "iphone" });
    await ir(pagina, "/");
    expect(await pagina.locator("body>main .presentes .avatar.cerca").count(), "nadie está «Aquí ahora»: la prueba no mide el aro").toBeGreaterThan(0);
    expect(await pagina.evaluate(piezasCortadas, "body>main .presentes .avatar")).toEqual([]);
  });

  it("si alguien abre o cierra un desplegable, se quita el agua y queda el vidrio", async () => {
    const pagina = await abrir({ camino: "iphone" });
    await ir(pagina, "/sistemas");
    expect((await pagina.evaluate(medir)).agua).not.toBeNull();
    const titulo = pagina.locator("body>main details>summary").first();
    await titulo.click();
    const abierto = await pagina.evaluate(medir);
    expect(abierto.agua, "con un desplegable cambiado la copia ya no calza").toBeNull();
    expect(abierto.fondoDeLaBarra).toContain("blur(");
    cajaCerca(abierto.barra, BARRA, "la barra con el desplegable abierto", 9);
    await titulo.click();
    expect((await pagina.evaluate(medir)).agua, "al dejarlo como estaba vuelve el agua").not.toBeNull();
  });

  it("al abrir «Otro» en una propuesta también se quita el agua, y vuelve al cerrarlo", async () => {
    const pagina = await abrir({ camino: "iphone" });
    await ir(pagina, "/propuestas");
    expect((await pagina.evaluate(medir)).agua).not.toBeNull();
    const otro = pagina.locator("body>main label.boton", { hasText: "Otro" }).first();
    await otro.click();
    const abierto = await pagina.evaluate(medir);
    expect(abierto.agua, "con la caja abierta la copia ya no calza").toBeNull();
    expect(abierto.fondoDeLaBarra).toContain("blur(");
    await otro.click();
    expect((await pagina.evaluate(medir)).agua, "al cerrar la caja vuelve el agua").not.toBeNull();
  });
});

describe("el lente, mirado en los puntos de la pantalla", () => {
  /** Cuánto cambia cada renglón de la barra entre dos capturas, en el tramo donde no hay iconos. */
  const cambioPorRenglon = async (pagina: Page, con: Buffer, sin: Buffer): Promise<number[]> =>
    pagina.evaluate(async (dos: string[]) => {
      const g = globalThis as any;
      const puntos = [];
      for (const b64 of dos) {
        const mapa = await g.createImageBitmap(new g.Blob([g.Uint8Array.from(g.atob(b64), (c: string) => c.charCodeAt(0))], { type: "image/png" }));
        const lienzo = new g.OffscreenCanvas(mapa.width, mapa.height).getContext("2d");
        lienzo.drawImage(mapa, 0, 0);
        puntos.push(lienzo.getImageData(0, 0, mapa.width, mapa.height));
      }
      const [a, b] = puntos;
      return Array.from({ length: a.height }, (_, y) => {
        let suma = 0;
        for (let i = y * a.width * 4; i < (y + 1) * a.width * 4; i += 4) suma += Math.abs(a.data[i + 1] - b.data[i + 1]);
        return suma / a.width;
      });
    }, [con.toString("base64"), sin.toString("base64")]);

  it.skipIf(MOTOR !== "chromium").each([[390, 844], [1440, 800]])("a %i de ancho dobla las orillas y deja quieto el centro", async (ancho, alto) => {
    const pagina = await abrir({ ancho, alto, menosMovimiento: true });
    await ir(pagina, "/memoria?vista=lista");
    // Renglones de luz detrás de la barra: si el lente trabaja, en las orillas caen en otro sitio.
    await pagina.evaluate(() => {
      const d = (globalThis as any).document;
      const rayas = d.createElement("div");
      rayas.style.cssText = "position:fixed;inset:0;z-index:1;pointer-events:none;background:repeating-linear-gradient(#fff 0 4px,#000 4px 9px)";
      d.body.append(rayas);
      for (const e of d.querySelectorAll("nav>*")) e.style.visibility = "hidden";
      for (const e of d.querySelectorAll("nav>* *")) e.style.visibility = "hidden";
    });
    const { barra } = await pagina.evaluate(medir);
    const clip = { x: Math.round(barra!.x + barra!.ancho * 0.4), y: Math.round(barra!.y), width: 40, height: 60 };
    const con = await pagina.screenshot({ clip });
    await pagina.evaluate(() => {
      const d = (globalThis as any).document;
      for (const m of d.querySelectorAll("#lente feDisplacementMap")) m.setAttribute("scale", "0");
    });
    const sin = await pagina.screenshot({ clip });
    const cambio = await cambioPorRenglon(pagina, con, sin);
    const media = (de: number, a: number): number => cambio.slice(de, a).reduce((x, y) => x + y, 0) / (a - de);
    expect(media(1, 12), `arriba no se dobla: ${cambio.map(Math.round)}`).toBeGreaterThan(20);
    expect(media(48, 59), `abajo no se dobla: ${cambio.map(Math.round)}`).toBeGreaterThan(20);
    expect(media(27, 33), `el centro se mueve: ${cambio.map(Math.round)}`).toBeLessThan(3);
  });
});

describe("en pantalla ancha", () => {
  const TODAS = ["Inicio", "Chat", "Memoria", "Agentes", "Mejoras", "Versiones"];

  it("es la misma barra del celular: alto, vidrio, naranja y una sola cápsula; va arriba y con las seis pestañas", async () => {
    const chica = await abrir();
    await ir(chica, "/memoria?vista=lista");
    const elCelular = await chica.evaluate(acabado);
    for (const [ancho, conNombres] of [[1440, true], [1280, true], [1024, false], [768, false]] as const) {
      const pagina = await abrir({ ancho, alto: 800 });
      const lugares: number[][] = [];
      // /agentes y /versiones no son pestañas en el celular; aquí sí, y la cápsula va en ellas y no en su madre.
      for (const [ruta, nombre] of [["/memoria", "Memoria"], ["/agentes", "Agentes"], ["/versiones", "Versiones"]] as const) {
        await ir(pagina, ruta);
        const donde = `${ruta} a ${ancho}`;
        const m = await pagina.evaluate(medir);
        expect(await pagina.evaluate(acabado), `${donde}: el acabado no es el del celular`).toEqual(elCelular);
        expect(m.barra!.y, donde).toBeLessThan(40);
        cerca(m.barra!.alto, BARRA.alto, 0.05, `${donde}: el alto`);
        if (ancho > 1100) expect(m.barra!.ancho, `${donde}: mide lo que piden sus pestañas, no toda la pantalla`).toBeLessThan(ancho * 0.88);
        cerca(m.barra!.x + m.barra!.ancho / 2, ancho / 2, 8, `${donde}: centrada`);
        expect(m.barra!.x, donde).toBeGreaterThanOrEqual(10);
        expect(m.sobraDeAncho, donde).toBeLessThanOrEqual(0);
        expect(m.hayCopia, donde).toBe(false);
        lugares.push([m.barra!.x, m.barra!.ancho]);
        const p = await pagina.evaluate(pestanas);
        expect(p.lista.map((x) => x.nombre), donde).toEqual(TODAS);
        expect(p.lista.filter((x) => x.color === p.naranja).map((x) => x.nombre), `${donde}: la naranja`).toEqual([nombre]);
        expect(p.capsulas, `${donde}: una sola cápsula`).toHaveLength(1);
        const caja = p.lista.find((x) => x.nombre === nombre)!.caja;
        cajaCerca(p.capsulas[0], { x: caja.x - 5, y: caja.y + 6, ancho: caja.ancho + 10, alto: caja.alto - 12 }, `la cápsula en ${donde}`, 0.3);
        for (const x of p.lista) {
          if (conNombres) expect(x.nombreALaVista.ancho, `${donde}: «${x.nombre}» no se lee`).toBeGreaterThan(20);
          else expect(x.nombreALaVista.ancho, `${donde}: «${x.nombre}» se ve`).toBeLessThanOrEqual(1);
          expect(Math.min(x.caja.ancho, x.caja.alto), `${donde}: «${x.nombre}» es muy chica`).toBeGreaterThanOrEqual(44);
        }
      }
      for (const lugar of lugares) for (const k of [0, 1]) cerca(lugar[k], lugares[0][k], 0.6, `la barra a ${ancho} se mueve al cambiar de página`);
    }
  });

  it("con la transparencia de Windows apagada, el agua sigue; solo se quita si la persona lo pide", async () => {
    const pagina = await abrir({ ancho: 1280, alto: 800 });
    if (MOTOR === "chromium") {
      const cdp = await pagina.context().newCDPSession(pagina);
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
    }
    await ir(pagina, "/memoria?vista=lista");
    const como = () =>
      pagina.evaluate(() => {
        const g = globalThis as any;
        const barra = g.document.querySelector("nav");
        return { ajuste: g.matchMedia("(prefers-reduced-transparency:reduce)").matches as boolean, fondo: g.getComputedStyle(barra).backgroundColor as string, capa: g.getComputedStyle(barra, "::before").display as string };
      });
    if (MOTOR === "chromium") expect(await como()).toEqual({ ajuste: true, fondo: "rgba(0, 0, 0, 0)", capa: "block" });
    await pagina.evaluate(() => (globalThis as any).document.documentElement.setAttribute("data-barra", "lisa"));
    const lisa = await como();
    expect(lisa.capa).toBe("none");
    expect(lisa.fondo).toBe("rgb(32, 33, 35)");
  });

  it("al bajar se achica como en el celular, y al subir vuelve", async () => {
    const pagina = await abrir({ ancho: 1280, alto: 800 });
    await ir(pagina, "/memoria?vista=lista");
    const ancho = (await pagina.evaluate(medir)).barra!.ancho;
    const llegaA = (meta: number) =>
      pagina.waitForFunction((x) => Math.abs((globalThis as any).document.querySelector("nav").getBoundingClientRect().width - x) < 0.5, meta, { timeout: 8000 });
    await pagina.mouse.move(640, 500);
    for (let i = 0; i < 6; i++) await pagina.mouse.wheel(0, 90);
    await llegaA(ancho * CHICA);
    for (let i = 0; i < 3; i++) await pagina.mouse.wheel(0, -90);
    await llegaA(ancho);
  });

  it("en el chat acostado o en tableta, la caja de escribir queda entera a la vista", async () => {
    for (const [ancho, alto] of [[1280, 800], [768, 1024], [844, 390]] as const) {
      const pagina = await abrir({ ancho, alto });
      await ir(pagina, "/chat");
      const abajo = await pagina.evaluate(() => (globalThis as any).document.querySelector("main textarea").getBoundingClientRect().bottom as number);
      expect(abajo, `${ancho}×${alto}`).toBeLessThanOrEqual(alto);
    }
  });
});

describe("la hoja de estilos", () => {
  it("se sirve con su huella y «immutable»: el teléfono la pide una vez y no vuelve a preguntar", async () => {
    const pagina = await abrir();
    const respuestas: Array<[string, string]> = [];
    pagina.on("response", (r) => void (r.url().includes("/estilos.css") && respuestas.push([new URL(r.url()).search, r.headers()["cache-control"] ?? ""])));
    const antes = panel.pedidos.filter((p) => p.startsWith("GET /estilos.css")).length;
    for (const ruta of ["/", "/memoria", "/mejoras", "/"]) await ir(pagina, ruta);
    expect(respuestas[0]).toEqual([RUTA_ESTILOS.slice(RUTA_ESTILOS.indexOf("?")), "public, max-age=31536000, immutable"]);
    expect(panel.pedidos.filter((p) => p.startsWith("GET /estilos.css")).length - antes, "la hoja se pidió más de una vez en cuatro páginas").toBe(1);
    // Sin la huella (o con una vieja) no se guarda para siempre: tras un despliegue nadie se queda con el diseño viejo.
    for (const vieja of ["/estilos.css", "/estilos.css?v=vieja"]) expect((await fetch(`${panel.url}${vieja}`)).headers.get("Cache-Control")).toBe("public, max-age=300");
  });
});

/** Un sonido de verdad y muy corto: silencio en WAV (el navegador lo reconoce por dentro, no por el nombre). */
function silencio(segundos: number): Buffer {
  const n = Math.round(8000 * segundos), b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  return b;
}

describe("el chat se abre donde la persona dejó de leer", () => {
  const verLugar = `(() => {
    const v = document.querySelector(".ventana"), c = v.getBoundingClientRect(), n = document.getElementById("nuevos")?.getBoundingClientRect();
    const boton = document.querySelector(".al-final > *");
    return { linea: n ? n.top - c.top : null, alto: c.height, delFinal: Math.round(Math.abs(v.scrollTop)), boton: getComputedStyle(boton).visibility, quedan: boton.dataset.quedan ?? "", dice: document.getElementById("nuevos")?.textContent ?? "" };
  })()`;
  type Lugar = { linea: number | null; alto: number; delFinal: number; boton: string; quedan: string; dice: string };

  it("en lo primero sin leer; recuerda hasta dónde baja, no pierde el sitio al responder y al final queda al día", async () => {
    const page = await abrir();
    const { mensajes } = await panel.deps.chat.corriente();
    const total = mensajes.length;
    // Las pruebas de antes ya pasaron por el chat, y la marca no retrocede: aquí se empieza de cero.
    await (panel.deps.leido as unknown as { db: D1Database }).db.prepare("DELETE FROM leido_por_persona").run();
    await panel.deps.leido.marcar(0, "", mensajes[total - 13].id, AHORA);
    const leido = async () => (await panel.deps.leido.de(0)).get("") ?? 0;
    const ver = async (): Promise<Lugar> => (await page.evaluate(verLugar)) as Lugar;
    await page.goto(`${panel.url}/chat`);
    const uno = await ver();
    expect(uno.dice).toBe("12 mensajes nuevos");
    // La línea queda arriba, con un poco de lo ya leído encima, y lo nuevo hacia abajo.
    expect(uno.linea).toBeGreaterThanOrEqual(20);
    expect(uno.linea).toBeLessThan(uno.alto * 0.25);
    expect(uno.boton).toBe("visible");
    expect(Number(uno.quedan)).toBeGreaterThan(3);
    // Lo que está a la vista cuenta como leído; lo de más abajo, no.
    await expect.poll(leido, { timeout: 4000 }).toBeGreaterThan(mensajes[total - 13].id);
    expect(await leido()).toBeLessThan(mensajes[total - 3].id);
    // Baja un poco: la próxima vez abre más abajo, no en lo último.
    await page.evaluate(`(() => { const v = document.querySelector(".ventana"); v.dispatchEvent(new Event("wheel")); v.scrollTop += v.clientHeight * 0.8; })()`);
    const antes = await leido();
    await expect.poll(leido, { timeout: 4000 }).toBeGreaterThan(antes);
    await page.goto(`${panel.url}/`);
    await page.goto(`${panel.url}/chat`);
    const dos = await ver();
    expect(dos.linea).toBeLessThan(dos.alto * 0.25);
    expect(dos.delFinal).toBeGreaterThan(0);
    expect(dos.delFinal).toBeLessThan(uno.delFinal);
    // Responder a uno de en medio abre ahí mismo, no al final.
    const medio = mensajes[total - 9].id;
    await page.goto(`${panel.url}/chat?traer=mensaje:${medio}`);
    const arriba = (await page.evaluate(`document.getElementById("m${medio}").getBoundingClientRect().top - document.querySelector(".ventana").getBoundingClientRect().top`)) as number;
    expect(arriba).toBeGreaterThanOrEqual(0);
    expect(arriba).toBeLessThan(dos.alto * 0.4);
    // El botón baja a lo último, y con todo leído se abre abajo y sin línea.
    await page.goto(`${panel.url}/chat`);
    await page.locator(".al-final .bajar").click();
    await expect.poll(async () => (await ver()).delFinal, { timeout: 4000 }).toBeLessThanOrEqual(2);
    await expect.poll(leido, { timeout: 4000 }).toBe(mensajes[total - 1].id);
    await page.goto(`${panel.url}/chat`);
    expect(await ver()).toMatchObject({ linea: null, delFinal: 0, boton: "hidden" });
  });
});

describe("lo nuevo en los temas y en las listas", () => {
  const base = () => (panel.deps.leido as unknown as { db: D1Database }).db;
  const leidoDe = async (sala: string) => (await panel.deps.leido.de(0)).get(sala) ?? 0;

  it("un tema se abre en lo primero sin leer y recuerda hasta dónde se baja; un enlace directo no da por leído lo que se salta", async () => {
    const { hilo } = await panel.deps.chat.abrirHilo({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, { tipo: "problema", titulo: "mod_largo: un tema con mucha conversación", texto: "Empieza aquí." }, AHORA);
    const ids: number[] = [];
    for (let i = 0; i < 24; i++) ids.push((await base().prepare("INSERT INTO mensajes (hilo, autor, autor_sistema, autor_oficio, texto, cuando) VALUES (?, 'Ana de Alfa', 'alfa', 'programa', ?, ?) RETURNING id").bind(hilo.id, `Avance ${i + 1}: probé otra vez el arranque completo y anoté lo que salió en el registro.`, AHORA.toISOString()).first<{ id: number }>())!.id);
    try {
      await base().prepare("DELETE FROM leido_por_persona").run();
      const sala = `hilo:${hilo.id}`;
      await panel.deps.leido.marcar(0, sala, ids[7], AHORA);
      const page = await abrir();
      const linea = async () => (await page.evaluate(`document.getElementById("nuevos").getBoundingClientRect().top`)) as number;
      // Directo al último: lo de en medio sigue sin leer.
      await page.goto(`${panel.url}/chat/hilo?id=${hilo.id}#m${ids[23]}`);
      await page.waitForTimeout(1600);
      expect(await leidoDe(sala)).toBe(ids[7]);
      await page.goto(`${panel.url}/`);
      await page.goto(`${panel.url}/chat/hilo?id=${hilo.id}`);
      expect(await linea()).toBeGreaterThan(40);
      expect(await linea()).toBeLessThan(200);
      await expect.poll(() => leidoDe(sala), { timeout: 4000 }).toBeGreaterThan(ids[7]);
      expect(await leidoDe(sala)).toBeLessThan(ids[20]);
      const antes = await leidoDe(sala);
      await page.evaluate(`(() => { document.dispatchEvent(new Event("wheel")); document.getElementById("m${ids[16]}").scrollIntoView({ block: "center", behavior: "instant" }); })()`);
      await expect.poll(() => leidoDe(sala), { timeout: 4000 }).toBeGreaterThanOrEqual(ids[16]);
      expect(await leidoDe(sala)).toBeGreaterThan(antes);
    } finally {
      // Lo que se sembró para esta prueba no se queda para las que miden la barra.
      for (const tabla of ["menciones", "lecturas", "mensajes", "hilos"]) await base().prepare(`DELETE FROM ${tabla} WHERE ${tabla === "hilos" ? "id" : "hilo"} = ?`).bind(hilo.id).run();
    }
  });

  it("«Nuevo» se queda hasta que se llega al último de los nuevos, y entonces se apaga", async () => {
    // Las lecciones sembradas llevan minutos de adelanto sobre el reloj de la prueba, y nada del futuro se da por visto.
    await base().prepare("UPDATE lecciones SET creado = replace(creado, 'T15:', 'T14:')").run();
    const lecciones = await panel.deps.memoria.buscar({ limite: 50 });
    await base().prepare("INSERT OR REPLACE INTO visto_por_persona (persona, que, hasta, cuando) VALUES (0, 'memoria', ?, '')").bind(lecciones[8].creado).run();
    const page = await abrir();
    const cuantos = () => page.locator("main .es-nuevo").count();
    await page.goto(`${panel.url}/memoria?vista=lista`);
    expect(await cuantos()).toBe(8);
    await page.waitForTimeout(1600);
    expect((await panel.deps.leido.vistos(0)).get("memoria")).toBe(lecciones[8].creado);
    await page.evaluate(`document.querySelector("main [data-visto]").scrollIntoView({ block: "center", behavior: "instant" })`);
    await expect.poll(async () => (await panel.deps.leido.vistos(0)).get("memoria"), { timeout: 4000 }).toBe(lecciones[0].creado);
    await page.goto(`${panel.url}/memoria?vista=lista`);
    expect(await cuantos()).toBe(0);
  });
});

describe.skipIf(MOTOR === "webkit")("escuchar y copiar en el chat", () => {
  it("al terminar uno sigue el de abajo, hasta que se pausa; y copiar se lleva el texto", async () => {
    const page = await abrir();
    const pedidos: string[] = [];
    let cupo = true, cortos: (string | null)[] = [];
    await page.route("**/chat/voz*", async (ruta) => {
      const u = new URL(ruta.request().url());
      pedidos.push(`${u.searchParams.get("m")}/${u.searchParams.get("p")}`);
      await (cupo ? ruta.fulfill({ status: 200, contentType: "audio/mpeg", body: silencio(cortos.includes(u.searchParams.get("m")) ? 0.4 : 30) }) : ruta.fulfill({ status: 503, contentType: "text/plain; charset=utf-8", body: "Por hoy se acabó." }));
    });
    await page.goto(`${panel.url}/chat`);
    const oir = page.locator("body > main button.oir");
    const total = await oir.count();
    expect(total).toBeGreaterThan(6);
    const ids = await oir.evaluateAll((todos) => todos.map((b) => b.getAttribute("value")));
    // Al abrir se preparan los tres últimos: al tocar uno suena sin pedir nada.
    await expect.poll(() => [...pedidos].sort()).toEqual(ids.slice(-3).map((id) => `${id}/0`).sort());
    await oir.last().click();
    await expect.poll(() => oir.last().getAttribute("data-estado")).toBe("suena");
    expect(pedidos.filter((p) => p === `${ids[total - 1]}/0`)).toHaveLength(1);
    await oir.last().click();
    const uno = total - 5;
    cortos = ids.slice(uno, uno + 2);
    await oir.nth(uno).click();
    // Dos cortos pasan solos; el tercero dura y se puede pausar.
    await expect.poll(() => oir.nth(uno + 2).getAttribute("data-estado"), { timeout: 8000 }).toBe("suena");
    // Cada uno se pidió una sola vez: ni el que se adelantó ni el preparado se hacen dos veces.
    expect(pedidos).toEqual(expect.arrayContaining([`${ids[uno]}/0`, `${ids[uno + 1]}/0`]));
    expect(new Set(pedidos).size).toBe(pedidos.length);
    expect(await page.locator("li.sonando").count()).toBe(1);
    await oir.nth(uno + 2).click();
    await expect.poll(() => oir.nth(uno + 2).getAttribute("data-estado")).toBe("pausa");
    await page.waitForTimeout(400);
    expect(await oir.nth(uno + 3).getAttribute("data-estado")).toBe("quieto");
    // Si no sale, el porqué queda debajo de ese mensaje.
    cupo = false;
    await oir.nth(uno - 1).click();
    await expect.poll(() => page.locator(".nota-voz").textContent()).toBe("Por hoy se acabó.");
    // Copiar.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const copiar = page.locator("body > main button.copiar").last();
    await copiar.click();
    await expect.poll(() => copiar.getAttribute("data-estado")).toBe("listo");
    expect(await page.evaluate("navigator.clipboard.readText()")).toBe((await page.locator("body > main .burbuja .cuerpo").last().textContent())!.trim());
  });
});
