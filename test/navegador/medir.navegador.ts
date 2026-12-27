/**
 * La regla de medir: cuánto trabaja un celular para abrir y deslizar cada pantalla (docs/PLAN_RENDIMIENTO.md). No comprueba
 * nada, solo mide, así que no corre con las demás: se pide a propósito con
 *   MEDIR=1 RUTAS=/,/chat npx vitest run --config vitest.navegador.config.ts test/navegador/medir.navegador.ts
 * Un celular de 390 con el procesador frenado cuatro veces, por los dos caminos de la hoja (Chromium y el del iPhone).
 * `PRUEBAS` compara variantes: un objeto JSON de nombre → reglas CSS que se agregan al final de la hoja, por ejemplo
 *   PRUEBAS='{"hoy":"","sin_barras":".barras i{animation:none!important}"}'
 * Da, en milésimas: estilo, acomodo y trabajo total del primer segundo, y trabajo y estilo por cuadro al deslizar.
 */
import { it } from "vitest";
import { chromium } from "playwright";
import { depsDePrueba } from "../datos";
import { sembrar, servirPanel } from "./servidor";
declare const document: any; declare function requestAnimationFrame(f: (t: number) => void): number;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const PRUEBAS: Record<string, string> = JSON.parse(process.env.PRUEBAS ?? '{"hoy":""}') as Record<string, string>;
const RUTAS = (process.env.RUTAS ?? "/").split(",");
const VECES = Number(process.env.VECES ?? 3);
/* eslint-disable @typescript-eslint/no-explicit-any */
it.skipIf(!process.env.MEDIR)("cuánto cuesta abrir y deslizar cada pantalla", async () => {
  const filas: any[] = [];
  for (const [nombre, extra] of Object.entries(PRUEBAS)) {
    const deps = depsDePrueba(); await sembrar(deps);
    const panel = await servirPanel(deps, (hoja, agente) => { const f = hoja.replaceAll(/env\(safe-area-inset-bottom(?:,0px)?\)/g, "34px").replaceAll(/env\(safe-area-inset-top(?:,0px)?\)/g, "59px"); return (agente.includes("iPhone") ? f.replaceAll("(not (font:-apple-system-body))", "(not (color:red))") : f) + extra; });
    const nav = await chromium.launch();
    for (const camino of (process.env.CAMINOS ?? "chromium,iphone").split(",")) {
      for (const ruta of RUTAS) {
        const sumas: Record<string, number> = {};
        for (let v = 0; v < VECES; v++) {
          const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: camino === "iphone" ? IPHONE : undefined }); const p = await ctx.newPage();
          const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Performance.enable");
          await p.goto(panel.url + "/sistemas", { waitUntil: "load" });
          const m = (x: any, n: string) => x.metrics.find((q: any) => q.name === n)?.value ?? 0;
          const a = await cdp.send("Performance.getMetrics");
          await p.goto(panel.url + ruta, { waitUntil: "load" }); await p.waitForTimeout(900);
          const c0 = await cdp.send("Performance.getMetrics");
          await p.evaluate(() => new Promise<void>((listo) => { let n = 0; const paso = () => { const hoja = document.querySelector("body>main"); hoja.scrollTop += 40; if (++n < 60) requestAnimationFrame(paso); else listo(); }; requestAnimationFrame(paso); }));
          const c1 = await cdp.send("Performance.getMetrics");
          const suma = (k: string, x: number) => (sumas[k] = (sumas[k] ?? 0) + x);
          // Si la página nueva corre en otro proceso, el contador empieza en cero: se toma el valor entero.
          const d = (n: string) => (m(c0, n) >= m(a, n) ? m(c0, n) - m(a, n) : m(c0, n)) * 1000;
          suma("carga_estilo", d("RecalcStyleDuration")); suma("carga_acomodo", d("LayoutDuration")); suma("carga_tarea", d("TaskDuration"));
          suma("desl_tarea", ((m(c1, "TaskDuration") - m(c0, "TaskDuration")) * 1000) / 60); suma("desl_estilo", ((m(c1, "RecalcStyleDuration") - m(c0, "RecalcStyleDuration")) * 1000) / 60);
          await ctx.close();
        }
        filas.push({ nombre, camino, ruta, ...Object.fromEntries(Object.entries(sumas).map(([k, x]) => [k, +(x / VECES).toFixed(1)])) });
      }
    }
    await nav.close(); await panel.cerrar();
  }
  console.table(filas);
}, 900000);
