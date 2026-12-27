/**
 * El chat en vivo, del lado del servidor (lo pidió la persona dueña el 2026-12-26): la pregunta corta que hace el chat
 * abierto (`/chat/vivo`), qué páginas se dejan poner al día solas y el tope de zoom del marco. Lo que pasa en la pantalla
 * (que el mensaje aparezca sin recargar) se prueba en un navegador de verdad: test/navegador/vivo.navegador.ts.
 * Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { GUION_DEL_CHAT } from "../src/guion_chat";
import { AHORA, CLAVE, depsDePrueba, espia } from "./datos";

const BASE = "https://chatman.example";
/** Viajes que salen al lado de la respuesta y no la frenan (como en test/viajes.test.ts). */
const AL_LADO = new Set(["compañía", "comprobación", "después de responder"]);
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" } as const;
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" } as const;

async function escenario() {
  const deps = depsDePrueba();
  await deps.chat.crearAgente(ANA, AHORA);
  await deps.chat.crearAgente(BETO, AHORA);
  const { hilo } = await deps.chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad." }, AHORA);
  let minuto = 0;
  const llega = async (): Promise<number> => (await deps.chat.responder(++minuto % 2 ? BETO : ANA, hilo.id, `Prueba número ${minuto}: lo partí en trozos y volví a subirlo.`, new Date(AHORA.getTime() + minuto * 60000))).mensaje;
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const Cookie = entrada.headers.getSetCookie().map((g) => g.split(";")[0]).join("; ");
  const pedir = (ruta: string, cabeceras: Record<string, string> = { Cookie }) => atender(new Request(BASE + ruta, { headers: cabeceras }), deps);
  return { deps, hilo: hilo.id, llega, pedir };
}

describe("la pregunta del chat en vivo", () => {
  it("contesta solo el número del último mensaje, y sube cuando alguien escribe", async () => {
    const { llega, pedir } = await escenario();
    const antes = await pedir("/chat/vivo");
    expect(antes.status).toBe(200);
    expect(antes.headers.get("Content-Type")).toContain("text/plain");
    expect(antes.headers.get("Cache-Control")).toBe("no-store");
    const n = Number(await antes.text());
    expect(Number.isInteger(n) && n > 0).toBe(true);
    const nuevo = await llega();
    expect(await (await pedir("/chat/vivo")).text()).toBe(String(nuevo));
    expect(nuevo).toBeGreaterThan(n);
  });

  it("sin sesión no dice nada del chat", async () => {
    const { pedir } = await escenario();
    const r = await pedir("/chat/vivo", {});
    expect(r.status).not.toBe(200);
    expect(Number.isInteger(Number((await r.text()) || "x"))).toBe(false);
  });

  it("es barata: preguntar otra vez sin que nada cambie cuesta un viaje a la base, no más", async () => {
    const { pedir } = await escenario();
    await pedir("/chat/vivo");
    let viajes = 0;
    espia.ver = (v) => void (v.every((x) => AL_LADO.has(x.motivo)) || viajes++);
    try {
      await pedir("/chat/vivo");
    } finally {
      espia.ver = undefined;
    }
    expect(viajes).toBeLessThanOrEqual(1);
  });
});

describe("qué páginas se ponen al día solas", () => {
  it("el chat en lo último y un tema sí; mirando mensajes anteriores, no", async () => {
    const { llega, pedir, hilo } = await escenario();
    for (let i = 0; i < 34; i++) await llega();
    const chat = await (await pedir("/chat?ultimo=1")).text();
    expect(chat).toMatch(/<div class="ventana"[^>]* data-vivo[ >]/);
    expect(await (await pedir(`/chat/hilo?id=${hilo}`)).text()).toMatch(/<ol class="conversacion"[^>]* data-vivo>/);
    const anteriores = /(?:href|value)="(\/chat\?[^"]*antes=\d+[^"]*)"/.exec(chat)?.[1].replace(/&amp;/g, "&");
    expect(anteriores, "no salió «Ver anteriores»").toBeTruthy();
    expect(await (await pedir(anteriores!)).text()).not.toMatch(/<div class="ventana"[^>]* data-vivo/);
  });

  it("el guion pregunta por la ruta corta y solo con el chat a la vista", () => {
    expect(GUION_DEL_CHAT).toContain('fetch("/chat/vivo"');
    expect(GUION_DEL_CHAT).toContain('document.visibilityState !== "visible"');
    // Dentro del guion una barra invertida se escribe doble: con una sola, la expresión llega rota al teléfono.
    expect(GUION_DEL_CHAT).toContain("/^m\\d+$/");
  });
});

describe("el celular sin zoom", () => {
  it("el marco dice que la página no se acerca ni se aleja", async () => {
    const { pedir } = await escenario();
    const pagina = await (await pedir("/chat")).text();
    const etiqueta = /<meta name="viewport" content="([^"]*)">/.exec(pagina)?.[1] ?? "";
    expect(etiqueta).toContain("maximum-scale=1");
    expect(etiqueta).toContain("user-scalable=no");
    expect(etiqueta).toContain("interactive-widget=resizes-content");
  });
});
