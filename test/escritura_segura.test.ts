/**
 * Lo que se escribe desde el panel no se pierde ni sale dos veces (auditoría del chat, 2026-12-27): el mismo mensaje otra vez,
 * un tema que se cierra mientras se escribe, los botones de decidir, un archivo que no se pudo guardar y un envío demasiado pesado.
 * Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { MAX_BYTES_ENVIO } from "../src/http";
import { GUION_DEL_CHAT } from "../src/guion_chat";
import { Media } from "../src/media";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" } as const;
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" } as const;

async function escenario(cambios: Parameters<typeof depsDePrueba>[0] = {}) {
  let hora = AHORA;
  const deps = depsDePrueba({ ahora: () => hora, ...cambios });
  const galletas = new Map<string, string>();
  const pedir = async (ruta: string, cuerpo?: Record<string, string> | FormData, extra: Record<string, string> = {}) => {
    const armada = new Request(BASE + ruta, { method: cuerpo ? "POST" : "GET", body: cuerpo instanceof FormData || !cuerpo ? cuerpo : new URLSearchParams(cuerpo) });
    const bytes = cuerpo ? await armada.arrayBuffer() : undefined;
    const r = await atender(new Request(BASE + ruta, { method: cuerpo ? "POST" : "GET", body: bytes, headers: { Cookie: [...galletas].map(([k, v]) => `${k}=${v}`).join("; "), Origin: BASE, ...(bytes ? { "Content-Type": armada.headers.get("Content-Type")!, "Content-Length": String(bytes.byteLength) } : {}), ...extra } }), deps);
    for (const g of r.headers.getSetCookie()) {
      const [par] = g.split(";");
      galletas.set(par.slice(0, par.indexOf("=")), par.slice(par.indexOf("=") + 1));
    }
    return { estado: r.status, a: r.headers.get("Location"), texto: await r.text() };
  };
  await pedir("/entrar", { clave: CLAVE });
  await deps.chat.crearAgente(ANA, AHORA);
  await deps.chat.crearAgente(BETO, AHORA);
  const { hilo } = await deps.chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad." }, AHORA);
  const mensajes = async () => (await deps.chat.corriente({ sala: "", de: "" })).mensajes.filter((m) => m.clase === "mensaje");
  return { deps, pedir, hilo: hilo.id, mensajes, pasan: (minutos: number) => (hora = new Date(hora.getTime() + minutos * 60000)) };
}
const numero = (pagina: string) => /name="envio" value="([^"]+)"/.exec(pagina)![1];
const caja = (pagina: string) => /<textarea name="texto"[^>]*>([^<]*)<\/textarea>/.exec(pagina)?.[1];

describe("el mismo mensaje no sale dos veces", () => {
  it("volver atrás y enviar otra vez (otro número de envío, mismo texto, mismo lugar) deja un solo mensaje", async () => {
    const { pedir, mensajes, pasan } = await escenario();
    const antes = (await mensajes()).length;
    await pedir("/chat/decir", { sala: "", texto: "Hagan el respaldo hoy", envio: numero((await pedir("/chat")).texto) });
    pasan(1);
    const otra = await pedir("/chat/decir", { sala: "", texto: "Hagan el respaldo hoy", envio: numero((await pedir("/chat")).texto) });
    expect(otra.estado).toBe(303);
    expect((await mensajes()).length).toBe(antes + 1);
    // Pasado un rato, decir lo mismo otra vez sí es otro mensaje: ya no es un reintento.
    pasan(10);
    await pedir("/chat/decir", { sala: "", texto: "Hagan el respaldo hoy", envio: numero((await pedir("/chat")).texto) });
    expect((await mensajes()).length).toBe(antes + 2);
  });

  it("un agente que reintenta recibe el mismo número, con el aviso; y no gasta su tope de tres seguidos", async () => {
    const { deps, hilo, mensajes } = await escenario();
    const antes = (await mensajes()).length;
    const uno = await deps.chat.responder(BETO, hilo, "Hay que partirlo en trozos.", AHORA);
    const dos = await deps.chat.responder(BETO, hilo, "Hay que partirlo en trozos.", new Date(AHORA.getTime() + 5000));
    expect(dos.mensaje).toBe(uno.mensaje);
    expect(dos.repetido).toBe(true);
    expect((await mensajes()).length).toBe(antes + 1);
    // Si otro ya contestó en medio, repetirlo sí es decirlo de nuevo.
    await deps.chat.responder(ANA, hilo, "¿De qué tamaño?", new Date(AHORA.getTime() + 10000));
    expect((await deps.chat.responder(BETO, hilo, "Hay que partirlo en trozos.", new Date(AHORA.getTime() + 15000))).repetido).toBeUndefined();
  });
});

describe("lo escrito no se pierde al decidir sobre un tema", () => {
  it("si el tema se cerró mientras se escribía, la respuesta queda a la vista para copiarla y guardada como borrador", async () => {
    const { deps, pedir, hilo } = await escenario();
    const pagina = (await pedir(`/chat/hilo?id=${hilo}`)).texto;
    await deps.chat.descartar({ nombre: "Dueño", sistema: "", oficio: "dueno" }, hilo, "Ya no hace falta.", AHORA);
    const rechazo = await pedir("/chat/responder", { hilo: String(hilo), texto: "Esta corrección no se puede perder", envio: numero(pagina) });
    expect(rechazo.texto).toContain("está cerrado");
    expect(rechazo.texto).toContain("Esto quedó sin enviar porque el tema se cerró");
    expect(rechazo.texto).toMatch(/<textarea readonly[^>]*>Esta corrección no se puede perder<\/textarea>/);
    // Y sigue ahí al volver a entrar, y en la caja al reabrir el tema.
    expect((await pedir(`/chat/hilo?id=${hilo}`)).texto).toContain("Esta corrección no se puede perder");
    await pedir("/chat/accion", { hilo: String(hilo), accion: "reabrir" });
    expect(caja((await pedir(`/chat/hilo?id=${hilo}`)).texto)).toBe("Esta corrección no se puede perder");
  });

  it("un botón de decidir se lleva lo que había en la caja de responder", async () => {
    const { pedir, hilo } = await escenario();
    expect((await pedir(`/chat/hilo?id=${hilo}`)).texto).toContain('<input type="hidden" name="borrador" value="">');
    const hecho = await pedir("/chat/accion", { hilo: String(hilo), accion: "descartar", texto: "Duplicado.", borrador: "Lo que estaba escribiendo" });
    expect(hecho.estado).toBe(303);
    expect((await pedir(`/chat/hilo?id=${hilo}`)).texto).toMatch(/<textarea readonly[^>]*>Lo que estaba escribiendo<\/textarea>/);
    // El guion es quien pone ese campo antes de salir.
    expect(GUION_DEL_CHAT).toContain('f.querySelector("input[name=borrador]")');
  });

  it("si una decisión se rechaza, la caja conserva el borrador guardado", async () => {
    const { pedir, hilo } = await escenario();
    await pedir("/chat/ir", { a: `/chat/hilo?id=${hilo}`, hilo: String(hilo), texto: "A medias" });
    const rechazo = await pedir("/chat/accion", { hilo: String(hilo), accion: "soltar" });
    expect(rechazo.estado).toBe(400);
    expect(caja(rechazo.texto)).toBe("A medias");
  });
});

describe("los archivos", () => {
  it("si el depósito falla, el mensaje queda publicado una sola vez y la página lo dice", async () => {
    const roto = { put: async () => { throw new Error("depósito caído"); }, get: async () => null, delete: async () => undefined } as never;
    const base = depsDePrueba();
    const { pedir, mensajes } = await escenario({ media: new Media((base.media as unknown as { db: never }).db, roto) });
    const antes = (await mensajes()).length;
    const enviar = async () => {
      const f = new FormData();
      f.set("sala", "");
      f.set("texto", "Va la captura del error");
      f.set("envio", numero((await pedir("/chat")).texto));
      f.set("archivos", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], "captura.png", { type: "image/png" }));
      return pedir("/chat/decir", f);
    };
    const r = await enviar();
    expect(r.texto).toContain("Tu mensaje SÍ se publicó, pero un archivo no se pudo guardar");
    expect((await mensajes()).length).toBe(antes + 1);
  });

  it("un envío demasiado pesado vuelve a la pantalla de donde salió, y el guion lo frena antes con el mismo tope", async () => {
    const { deps, hilo } = await escenario();
    const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const Cookie = entrada.headers.getSetCookie().map((g) => g.split(";")[0]).join("; ");
    const r = await atender(new Request(`${BASE}/chat/responder`, { method: "POST", body: "x", headers: { Cookie, Origin: BASE, Referer: `${BASE}/chat/hilo?id=${hilo}`, "Content-Type": "multipart/form-data; boundary=x", "Content-Length": String(MAX_BYTES_ENVIO + 1) } }), deps);
    const pagina = await r.text();
    expect(pagina).toContain("El envío pesa demasiado y no se envió nada");
    expect(pagina).toContain("mod_adjuntos: cómo se sube un archivo grande");
    expect(GUION_DEL_CHAT).toContain(`const TOPE = ${MAX_BYTES_ENVIO};`);
  });
});
