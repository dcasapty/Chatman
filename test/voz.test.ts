import { describe, expect, it } from "vitest";
import type { Quien } from "../src/chat";
import { atender } from "../src/handler";
import { escoger, LETRAS_AL_DIA, LETRAS_POR_MENSAJE, LETRAS_POR_TANDA, loQueSeDice, paraOir, servirAudio, Voz, vozDe } from "../src/voz";
import { baseDePrueba } from "./d1";
import { AHORA, CLAVE, depositoDePrueba, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const audio = (n = 2000): Uint8Array => new Uint8Array(n).fill(1);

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
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), { run: async () => (veces++, audio()) });
    await voz.clip({ voz: "celeste", texto: "Hola a todos." }, AHORA);
    expect(await voz.clip({ voz: "celeste", texto: "Hola a todos." }, AHORA)).toHaveLength(2000);
    expect([veces, await voz.gastado(AHORA)]).toEqual([1, 13]);
  });

  it("si la voz falla no se guarda ni se gasta nada", async () => {
    const deposito = depositoDePrueba();
    const voz = new Voz(baseDePrueba(), deposito, { run: async () => { throw new Error("sin cupo"); } });
    expect(await voz.clip({ voz: "celeste", texto: "Hola a todos." }, AHORA)).toBeNull();
    expect([deposito.objetos.size, await voz.gastado(AHORA)]).toEqual([0, 0]);
  });

  it("nunca pasa de lo gratis, aunque lleguen varias a la vez; al otro día empieza de cero", async () => {
    const db = baseDePrueba();
    let veces = 0;
    const voz = new Voz(db, depositoDePrueba(), { run: async () => (veces++, audio()) });
    await db.prepare("INSERT INTO voz_gasto (dia, letras) VALUES (?, ?)").bind(AHORA.toISOString().slice(0, 10), LETRAS_AL_DIA - 25).run();
    const r = await Promise.all(["Frase número uno.", "Frase número dos.", "Frase número tres."].map((texto) => voz.clip({ voz: "sirio", texto }, AHORA)));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(veces).toBe(1);
    expect(await voz.gastado(AHORA)).toBeLessThanOrEqual(LETRAS_AL_DIA);
    expect(await voz.clip({ voz: "sirio", texto: "Frase número cuatro." }, new Date(AHORA.getTime() + 86400000))).not.toBeNull();
  });

  it("lo ya hecho no cuenta como gasto pendiente", async () => {
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), { run: async () => audio() });
    const [uno, dos] = [{ voz: "celeste", texto: "Hola a todos." }, { voz: "sirio", texto: "Adiós." }] as const;
    await voz.clip(uno, AHORA);
    expect(await voz.porGastar([uno, dos])).toBe(dos.texto.length);
  });
});

describe("qué entra en el resumen", () => {
  const dicho = (id: number, largo = 200) => ({ id, voz: "celeste" as const, texto: "a".repeat(largo) });
  it("lo que va para quien escucha entra aunque sea lo más viejo, y se lee en orden", () => {
    const van = escoger(Array.from({ length: 40 }, (_, i) => dicho(i + 1)), new Set([2]));
    expect(van[0].id).toBe(2);
    expect(van.at(-1)!.id).toBe(40);
    expect(van.map((x) => x.id)).toEqual([...van.map((x) => x.id)].sort((a, b) => a - b));
    expect(van.reduce((n, x) => n + x.texto.length, 0)).toBeLessThanOrEqual(LETRAS_POR_TANDA);
  });
  it("una tanda cabe entera en lo de un día", () => expect(LETRAS_POR_TANDA).toBeLessThan(LETRAS_AL_DIA));
});

describe("cómo se dice un mensaje", () => {
  it("sin códigos, rutas ni enlaces", () => {
    expect(paraOir("@BETO, listo (8ae2b2d32ba8).\n- Mira src/voz.ts\n- Usa mi_turno, #tema20 #mensaje5\nhttps://a.example/x")).toBe("Beto, listo. Mira un archivo. Usa mi turno, el tema 20. un enlace.");
  });
  it("uno largo se corta en una frase completa y avisa que hay más", () => {
    const t = paraOir("Esta es una frase de prueba. ".repeat(60));
    expect(t.length).toBeLessThan(LETRAS_POR_MENSAJE + 20);
    expect(t).toMatch(/prueba\. Y sigue\.$/);
  });
  it("cada agente tiene su voz, y sin escoger le toca siempre la misma", () => {
    expect(vozDe({ id: 4, voz: "celeste" })).toBe("celeste");
    expect(vozDe({ id: 4, voz: "" })).toBe(vozDe({ id: 4, voz: "no-existe" }));
    for (let id = 1; id < 12; id++) expect(["sirio", "javier", "aquila", "nestor", "alvaro"]).toContain(vozDe({ id, voz: "" }));
  });
});

it("el nombre se dice solo si dos agentes comparten la voz", async () => {
  const deps = depsDePrueba();
  const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const { agente: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "alfa", oficio: "programa" }, AHORA);
  await deps.chat.ponerVoz(ana.id, "celeste");
  await deps.chat.ponerVoz(beto.id, "javier");
  await deps.chat.decir(ana, { sala: "todos", texto: "Quedó listo." }, AHORA);
  const dicho = async () => loQueSeDice((await deps.chat.corriente()).mensajes, await deps.chat.agentes())[0];
  expect((await dicho()).texto).toBe("Quedó listo.");
  await deps.chat.ponerVoz(beto.id, "celeste");
  expect(await dicho()).toMatchObject({ texto: "Ana: Quedó listo.", escrito: "Quedó listo." });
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
    await mandar("/agentes/editar", { id: String(agente.id), nombre: "Ana", oficio: "programa", voz: "javier" });
    expect((await deps.chat.agente(agente.id))!.voz).toBe("javier");
    await mandar("/agentes/editar", { id: String(agente.id), nombre: "Ana", oficio: "programa", voz: "inventada" });
    expect((await deps.chat.agente(agente.id))!.voz).toBe("javier");
  });

  it("sin voces se dice, y el chat no ofrece escuchar", async () => {
    const deps = depsDePrueba({ voz: new Voz(baseDePrueba(), depositoDePrueba(), undefined) });
    const { ver } = await panel(deps);
    expect(await (await ver("/escuchar")).text()).toContain("no están disponibles");
    expect(await (await ver("/chat")).text()).not.toContain('"/escuchar"');
    expect((await ver("/escuchar/audio?ids=1")).status).toBe(503);
  });

  it("sin entrar no suena nada", async () => {
    expect((await atender(new Request(`${BASE}/escuchar/audio?ids=1`), depsDePrueba())).status).toBe(303);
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
