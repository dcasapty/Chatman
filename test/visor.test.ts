/**
 * El visor de imágenes del chat (lo pidió el dueño el 2026-12-27): una imagen nunca se abre suelta (en el celular dejaba a la persona
 * sin botón para volver), «Cerrar» regresa a donde estaba y se pasa de una a otra. Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PNG = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, n]);
const ANA = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" } as const;
const BETO = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" } as const;

async function escenario() {
  const deps: Deps = depsDePrueba();
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const galleta = entrada.headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => {
    const r = await atender(new Request(BASE + ruta, { headers: { Cookie: galleta } }), deps);
    return { estado: r.status, texto: await r.text() };
  };
  await deps.chat.crearAgente(ANA, AHORA);
  await deps.chat.crearAgente(BETO, AHORA);
  const { hilo } = await deps.chat.abrirHilo(ANA, { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." }, AHORA);
  const sube = async (nombre: string, n: number, tema = hilo.id, contenido: Uint8Array = PNG(n)) => {
    const quien = n % 2 ? BETO : ANA;
    const { mensaje } = await deps.chat.responder(quien, tema, `Va la captura ${n} de mod_adjuntos.`, new Date(AHORA.getTime() + n * 60000), { conAdjuntos: true });
    return deps.media.guardar({ nombre, tipo: nombre.endsWith(".log") ? "text/plain" : "image/png", contenido }, { hilo: tema, mensaje, autor: quien.nombre }, AHORA);
  };
  return { deps, ver, hilo: hilo.id, sube };
}

describe("el visor de imágenes", () => {
  it("en un tema la imagen abre el visor, no el archivo suelto ni otra pestaña", async () => {
    const { ver, hilo, sube } = await escenario();
    const a = await sube("pantalla-1.png", 1);
    const { texto } = await ver(`/chat/hilo?id=${hilo}`);
    // En una pantalla donde se escribe, el enlace es un botón que antes guarda lo escrito (`llevandoLoEscrito`).
    expect(texto).toContain(`formaction="/chat/ir" formenctype="application/x-www-form-urlencoded" formnovalidate name="a" value="/chat/imagen?id=${a.id}&amp;v=${encodeURIComponent(`/chat/hilo?id=${hilo}`)}"`);
    expect(texto).not.toContain(`href="/media/${a.id}" target="_blank"`);
    expect(texto).toContain(`<img src="/media/${a.id}"`);
  });

  it("muestra la imagen entera, con Cerrar de vuelta al mensaje y sin ningún guion", async () => {
    const { ver, hilo, sube } = await escenario();
    const a = await sube("pantalla-1.png", 1);
    const r = await ver(`/chat/imagen?id=${a.id}&v=${encodeURIComponent(`/chat/hilo?id=${hilo}`)}`);
    expect(r.estado).toBe(200);
    expect(r.texto).toContain(`<img src="/media/${a.id}" alt="pantalla-1.png">`);
    expect(r.texto).toContain(`<a class="cerrar" href="/chat/hilo?id=${hilo}#m${a.mensaje}">`);
    expect(r.texto).not.toContain("<script");
    // Sola en su tema: no hay a dónde pasar, y no se ofrece.
    expect(r.texto).not.toContain('class="lado');
  });

  it("pasa a la anterior y a la siguiente del mismo tema, saltando lo que no es imagen y lo retirado, y sin perder a dónde vuelve", async () => {
    const { deps, ver, hilo, sube } = await escenario();
    const uno = await sube("pantalla-1.png", 1);
    await sube("arranque.log", 2, hilo, new TextEncoder().encode("línea de registro"));
    const retirada = await sube("pantalla-3.png", 3);
    const cuatro = await sube("pantalla-4.png", 4);
    const cinco = await sube("pantalla-5.png", 5);
    await deps.media.retirar(retirada.id, "Ana de Alfa", AHORA);
    const v = `&amp;v=${encodeURIComponent("/chat?sala=alfa")}`;
    const medio = (await ver(`/chat/imagen?id=${cuatro.id}&v=${encodeURIComponent("/chat?sala=alfa")}`)).texto;
    expect(medio).toContain("2 de 3");
    expect(medio).toContain(`<a class="lado antes" href="/chat/imagen?id=${uno.id}${v}" aria-label="Imagen anterior">`);
    expect(medio).toContain(`<a class="lado despues" href="/chat/imagen?id=${cinco.id}${v}" aria-label="Imagen siguiente">`);
    expect(medio).toContain(`<a class="cerrar" href="/chat?sala=alfa#m${cuatro.mensaje}">`);
    const primera = (await ver(`/chat/imagen?id=${uno.id}`)).texto;
    expect(primera).not.toContain("lado antes");
    expect(primera).toContain("lado despues");
    const ultima = (await ver(`/chat/imagen?id=${cinco.id}`)).texto;
    expect(ultima).toContain("lado antes");
    expect(ultima).not.toContain("lado despues");
    expect((await ver(`/chat/imagen?id=${retirada.id}`)).estado).toBe(404);
  });

  it("no pasa a las imágenes de otro tema", async () => {
    const { deps, ver, sube } = await escenario();
    const aqui = await sube("pantalla-1.png", 1);
    const otro = await deps.chat.abrirHilo(BETO, { tipo: "pregunta", titulo: "mod_base: el arranque tarda de más", texto: "El arranque de mod_base tarda el doble desde ayer." }, AHORA);
    await sube("pantalla-2.png", 2, otro.hilo.id);
    expect((await ver(`/chat/imagen?id=${aqui.id}`)).texto).not.toContain('class="lado');
  });

  it("Cerrar solo regresa al chat o a un tema del panel: una dirección de fuera o rara se ignora", async () => {
    const { ver, hilo, sube } = await escenario();
    const a = await sube("pantalla-1.png", 1);
    for (const mala of ["https://malo.example/", "//malo.example", "/ajustes", "/chat/hilo?id=1\"><b>", "javascript:alert(1)"]) {
      const { texto } = await ver(`/chat/imagen?id=${a.id}&v=${encodeURIComponent(mala)}`);
      expect(texto, mala).toContain(`<a class="cerrar" href="/chat/hilo?id=${hilo}#m${a.mensaje}">`);
      expect(texto, mala).not.toContain("malo.example");
    }
  });

  it("lo que no es imagen o no existe no abre el visor", async () => {
    const { ver, hilo, sube } = await escenario();
    const registro = await sube("arranque.log", 2, hilo, new TextEncoder().encode("línea de registro"));
    expect((await ver(`/chat/imagen?id=${registro.id}`)).estado).toBe(404);
    expect((await ver("/chat/imagen?id=9999")).estado).toBe(404);
    expect((await ver("/chat/imagen?id=abc")).estado).toBe(404);
  });

  it("sin sesión no se ve nada", async () => {
    const { deps, sube } = await escenario();
    const a = await sube("pantalla-1.png", 1);
    const r = await atender(new Request(`${BASE}/chat/imagen?id=${a.id}`), deps);
    expect(r.status).not.toBe(200);
  });
});
