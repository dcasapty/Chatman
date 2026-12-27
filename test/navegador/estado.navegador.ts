/**
 * «Copiar el estado para una sesión nueva», en un navegador de verdad (2026-12-27): el botón aparece, mide lo que pide un
 * dedo, copia el texto entero y la pantalla no se sale del teléfono. Los datos son inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, webkit, type Browser, type Page } from "playwright";
import { Alfred } from "../../src/alfred";
import { AHORA, depsDePrueba, pensadorDePrueba } from "../datos";
import { sembrar, servirPanel, type Panel } from "./servidor";

const MOTOR = process.env.NAVEGADOR === "webkit" ? "webkit" : "chromium";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const CAPTURAS = process.env.CAPTURAS;

let panel: Panel;
let navegador: Browser;
let pagina: Page;

beforeAll(async () => {
  const deps = depsDePrueba();
  deps.alfred = new Alfred((deps.alfred as any).db, pensadorDePrueba("Empieza por tarea/arranque-en-frio: su pull request 41 no pasa «pruebas del panel» ni «revisar datos». Después tarea/adjuntos-grandes, que choca con la principal. El pull request 43 está listo y solo espera el «sí». De tarea/idea-vieja no se sabe por qué se frenó: pregunta antes de seguirla."));
  await sembrar(deps);
  // Un repositorio con de todo: una propuesta que falla, otra que choca, una lista y una rama olvidada.
  const sha = (n: number): string => n.toString(16).padStart(40, "d");
  const ramas: Record<string, { n: number; dias: number; titulo: string; pull?: number; choca?: boolean; falla?: string[] }> = {
    "tarea/arranque-en-frio": { n: 2, dias: 0, titulo: "El arranque ya no se detiene en frío", pull: 41, falla: ["pruebas del panel", "revisar datos"] },
    "tarea/adjuntos-grandes": { n: 3, dias: 1, titulo: "Partir en trozos los adjuntos grandes", pull: 42, choca: true },
    "tarea/aviso-de-migracion": { n: 4, dias: 2, titulo: "Avisar cuando falta una migración", pull: 43 },
    "tarea/limpieza-del-arranque": { n: 5, dias: 3, titulo: "Limpieza del arranque, a medias" },
    "tarea/idea-vieja": { n: 6, dias: 19, titulo: "Una idea que se quedó a medias" },
  };
  const de = (s: string) => Object.entries(ramas).find(([, r]) => sha(r.n) === s);
  const pull = (nombre: string, r: (typeof ramas)[string]) => ({ number: r.pull, title: r.titulo, state: "open", draft: false, merged_at: null, updated_at: AHORA.toISOString(), base: { ref: "main" }, head: { ref: nombre, sha: sha(r.n) }, mergeable_state: r.choca ? "dirty" : "clean" });
  await deps.ramas.leer("alfa", "cuenta/alfa", async (ruta) => {
    const dato = (d: unknown) => ({ dato: d, sigue: false });
    if (!ruta) return dato({ default_branch: "main" });
    if (ruta.startsWith("branches")) return dato([{ name: "main", commit: { sha: sha(1) } }, ...Object.entries(ramas).map(([name, r]) => ({ name, commit: { sha: sha(r.n) } }))]);
    let m = /^commits\?sha=(\w+)/.exec(ruta);
    if (m) { const r = de(m[1])![1]; return dato([{ sha: m[1], parents: [], commit: { message: r.titulo, committer: { date: new Date(AHORA.getTime() - r.dias * 86400000).toISOString() } } }]); }
    if (ruta.startsWith("compare/")) return dato({ ahead_by: 2, files: [{ filename: "src/a.ts" }, { filename: "src/b.ts" }] });
    m = /^commits\/(\w+)\/pulls/.exec(ruta);
    if (m) { const [nombre, r] = de(m[1])!; return dato(r.pull ? [pull(nombre, r)] : []); }
    m = /^commits\/(\w+)\/check-runs/.exec(ruta);
    if (m) { const r = de(m[1])![1]; return dato({ check_runs: r.falla ? r.falla.map((name) => ({ name, status: "completed", conclusion: "failure" })) : r.pull ? [{ name: "pruebas", status: "completed", conclusion: "success" }] : [] }); }
    m = /^pulls\/(\d+)$/.exec(ruta);
    if (m) { const [nombre, r] = Object.entries(ramas).find(([, x]) => x.pull === Number(m![1]))!; return dato(pull(nombre, r)); }
    return dato([]);
  }, 40, AHORA);
  panel = await servirPanel(deps);
  navegador = await (MOTOR === "webkit" ? webkit : chromium).launch();
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: "dark", reducedMotion: "reduce", userAgent: IPHONE, hasTouch: true, ...(MOTOR === "chromium" ? { permissions: ["clipboard-read", "clipboard-write"] } : {}) });
  pagina = await contexto.newPage();
});
afterAll(async () => {
  await navegador?.close();
  await panel?.cerrar();
});

describe("copiar el estado de las ramas, en un teléfono", () => {
  it("desde Ramas se llega al estado, y la pantalla cabe en el ancho del teléfono", async () => {
    expect((await pagina.goto(`${panel.url}/ramas?sistema=alfa`, { waitUntil: "load" }))?.status()).toBe(200);
    if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/ramas.png` });
    await Promise.all([pagina.waitForNavigation(), pagina.locator('body > main a[href^="/ramas/estado"]').click()]);
    expect(new URL(pagina.url()).pathname).toBe("/ramas/estado");
    expect(await pagina.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });

  it("el botón aparece con el guion, mide lo que pide un dedo y copia el texto entero", async () => {
    const boton = pagina.locator("body > main button[data-copia]");
    await expect.poll(() => boton.isVisible()).toBe(true);
    const caja = (await boton.boundingBox())!;
    expect(caja.height).toBeGreaterThanOrEqual(44);
    const texto = await pagina.locator("body > main #estado-texto").inputValue();
    expect(texto).toContain("Vas a continuar el trabajo del repositorio cuenta/alfa");
    expect(texto).toContain("Pruebas: FALLAN (pruebas del panel, revisar datos).");
    expect(texto).toContain("CHOCA con la principal.");
    expect(texto).toContain("Rama tarea/idea-vieja");
    if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/estado.png` });
    // Solo Chromium deja dar el permiso del portapapeles desde una prueba; en Safari lo da el toque de la persona.
    if (MOTOR !== "chromium") return;
    await boton.click();
    await expect.poll(() => boton.textContent()).toBe("Copiado");
    expect(await pagina.evaluate("navigator.clipboard.readText()")).toBe(texto);
    if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/estado-copiado.png` });
  });

  it("al pedirle el resumen a Alfred, sale arriba del texto y el botón de copiar sigue ahí", async () => {
    await Promise.all([pagina.waitForNavigation(), pagina.locator('body > main form[action="/ramas/resumen"] button').click()]);
    const texto = await pagina.locator("body > main #estado-texto").inputValue();
    expect(texto.startsWith("RESUMEN DE ALFRED")).toBe(true);
    expect(texto).toContain("Vas a continuar el trabajo del repositorio cuenta/alfa");
    await expect.poll(() => pagina.locator("body > main button[data-copia]").isVisible()).toBe(true);
    expect(await pagina.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/estado-con-resumen.png` });
  });
});
