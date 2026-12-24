import { describe, expect, it } from "vitest";
import type { Quien } from "../src/chat";
import { atender } from "../src/handler";
import { LETRAS_AL_MES, LETRAS_POR_MENSAJE, paraOir, servirAudio, Voz, vozDe } from "../src/voz";
import { baseDePrueba } from "./d1";
import { AHORA, CLAVE, depositoDePrueba, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const CUENTA = { llave: "llave-de-prueba", region: "eastus" };
const audio = (n = 2000): Response => new Response(new Uint8Array(n).fill(1));

async function panel(deps: ReturnType<typeof depsDePrueba>) {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${encodeURIComponent(CLAVE)}` }), deps);
  const Cookie = r.headers.get("Set-Cookie")!.split(";")[0];
  return {
    ver: (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie } }), deps),
    mandar: (ruta: string, c: Record<string, string>) => atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(c).toString() }), deps),
  };
}

describe("lo que se gasta", () => {
  it("cada frase se pide una sola vez, y solo entonces cuenta", async () => {
    let veces = 0;
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), CUENTA, async () => (veces++, audio()));
    await voz.clip({ voz: "dalia", texto: "Hola a todos." }, AHORA);
    expect(await voz.clip({ voz: "dalia", texto: "Hola a todos." }, AHORA)).toHaveLength(2000);
    expect([veces, await voz.gastado(AHORA)]).toEqual([1, 13]);
  });

  it("si la voz falla no se guarda ni se gasta nada", async () => {
    const deposito = depositoDePrueba();
    const voz = new Voz(baseDePrueba(), deposito, CUENTA, async () => new Response("no", { status: 429 }));
    expect(await voz.clip({ voz: "dalia", texto: "Hola a todos." }, AHORA)).toBeNull();
    expect([deposito.objetos.size, await voz.gastado(AHORA)]).toEqual([0, 0]);
  });

  it("nunca pasa de lo gratis, aunque lleguen varias a la vez; el mes que viene empieza de cero", async () => {
    const db = baseDePrueba();
    let veces = 0;
    const voz = new Voz(db, depositoDePrueba(), CUENTA, async () => (veces++, audio()));
    await db.prepare("INSERT INTO voz_gasto (mes, letras) VALUES (?, ?)").bind(AHORA.toISOString().slice(0, 7), LETRAS_AL_MES - 25).run();
    const r = await Promise.all(["Frase número uno.", "Frase número dos.", "Frase número tres."].map((texto) => voz.clip({ voz: "teo", texto }, AHORA)));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(veces).toBe(1);
    expect(await voz.gastado(AHORA)).toBeLessThanOrEqual(LETRAS_AL_MES);
    expect(await voz.clip({ voz: "teo", texto: "Frase número cuatro." }, new Date(AHORA.getTime() + 32 * 86400000))).not.toBeNull();
  });

  it("la llave va en su cabecera y el texto no puede romper el pedido", async () => {
    let pedido: { url: string; opciones: RequestInit } | undefined;
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), CUENTA, async (url, opciones) => ((pedido = { url: String(url), opciones: opciones! }), audio()));
    await voz.clip({ voz: "juan", texto: `a < b & "c"</voice>` }, AHORA);
    expect(pedido!.url).toBe("https://eastus.tts.speech.microsoft.com/cognitiveservices/v1");
    expect((pedido!.opciones.headers as Record<string, string>)["Ocp-Apim-Subscription-Key"]).toBe("llave-de-prueba");
    expect(pedido!.opciones.body).toContain('<voice name="es-CR-JuanNeural">a &lt; b &amp; &quot;c&quot;&lt;/voice&gt;</voice>');
  });
});

describe("cómo se dice un mensaje", () => {
  it("sin códigos, rutas ni enlaces, y diciendo quién habla", () => {
    expect(paraOir("@BETO, listo (8ae2b2d32ba8).\n- Mira src/voz.ts\n- Usa mi_turno, #tema20 #mensaje5\nhttps://a.example/x", "ANITA")).toBe("Anita: Beto, listo. Mira un archivo. Usa mi turno, el tema 20. un enlace.");
  });
  it("uno largo se corta en una frase completa y avisa que hay más", () => {
    const t = paraOir("Esta es una frase de prueba. ".repeat(60), "Ana");
    expect(t.length).toBeLessThan(LETRAS_POR_MENSAJE + 40);
    expect(t).toMatch(/prueba\. El resto está en el chat\.$/);
  });
  it("cada agente tiene su voz, y sin escoger le toca siempre la misma", () => {
    expect(vozDe({ id: 4, voz: "dalia" })).toBe("dalia");
    expect(vozDe({ id: 4, voz: "" })).toBe(vozDe({ id: 4, voz: "no-existe" }));
  });
});

describe("la pantalla de escuchar", () => {
  it("lee lo de los agentes, no lo de la persona; y lo ya oído no vuelve", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const persona: Quien = { nombre: "Dueño", sistema: "", oficio: "dueno" };
    await deps.chat.decir(persona, { sala: "todos", texto: "Esto lo escribí yo." }, AHORA);
    await deps.chat.decir(agente, { sala: "todos", texto: "Quedó listo el arreglo." }, AHORA);
    const { ver, mandar } = await panel(deps);
    expect(await (await ver("/chat")).text()).toContain('value="/escuchar"'); // en el chat, un enlace es un botón que guarda lo escrito
    const html = await (await ver("/escuchar")).text();
    expect(html).toContain("Quedó listo el arreglo.");
    expect(html).not.toContain("Esto lo escribí yo.");
    const src = /src="(\/escuchar\/audio[^"]+)"/.exec(html)![1].replace(/&amp;/g, "&");
    const sonido = await ver(src);
    expect([sonido.status, sonido.headers.get("Content-Type")]).toEqual([200, "audio/mpeg"]);
    await mandar("/escuchar/oido", { hasta: /name="hasta" value="(\d+)"/.exec(html)![1] });
    expect(await (await ver("/escuchar")).text()).toContain("Estás al día");
    await mandar("/escuchar/oido", { hasta: "1" });
    expect(await (await ver("/escuchar")).text()).toContain("Estás al día");
  });

  it("muchos mensajes seguidos de la persona no tapan lo que falta por oír", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.voz.marcarOido(0, 1);
    for (let i = 0; i < 15; i++) await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: `Mensaje propio ${i}.` }, new Date(AHORA.getTime() + i * 60000));
    await deps.chat.decir(agente, { sala: "todos", texto: "Aquí estoy." }, new Date(AHORA.getTime() + 3600000));
    expect(await (await (await panel(deps)).ver("/escuchar")).text()).toContain("Aquí estoy.");
  });

  it("se cambia la voz de un agente al editarlo", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { mandar } = await panel(deps);
    await mandar("/agentes/editar", { id: String(agente.id), nombre: "Ana", oficio: "programa", voz: "carlos" });
    expect((await deps.chat.agente(agente.id))!.voz).toBe("carlos");
    await mandar("/agentes/editar", { id: String(agente.id), nombre: "Ana", oficio: "programa", voz: "inventada" });
    expect((await deps.chat.agente(agente.id))!.voz).toBe("carlos");
  });

  it("sin la llave se dice qué falta, y el chat no ofrece escuchar", async () => {
    const deps = depsDePrueba({ voz: new Voz(baseDePrueba(), depositoDePrueba(), undefined, fetch) });
    const { ver } = await panel(deps);
    expect(await (await ver("/escuchar")).text()).toContain("LLAVE_VOZ");
    expect(await (await ver("/chat")).text()).not.toContain('"/escuchar"');
    expect((await ver("/escuchar/audio?desde=0&hasta=9")).status).toBe(503);
  });

  it("sin entrar no suena nada", async () => {
    expect((await atender(new Request(`${BASE}/escuchar/audio?desde=0&hasta=9`), depsDePrueba())).status).toBe(303);
  });
});

it("se sirve por tramos: sin eso un iPhone no lo reproduce", async () => {
  const cien = Uint8Array.from({ length: 100 }, (_, i) => i);
  const pedir = (rango?: string) => servirAudio(cien, new Request(BASE, { headers: rango ? { Range: rango } : {} }));
  expect(pedir().status).toBe(200);
  const parte = pedir("bytes=0-1");
  expect([parte.status, parte.headers.get("Content-Range")]).toEqual([206, "bytes 0-1/100"]);
  expect([...new Uint8Array(await pedir("bytes=-3").arrayBuffer())]).toEqual([97, 98, 99]);
  expect(pedir("bytes=200-").status).toBe(416);
});
