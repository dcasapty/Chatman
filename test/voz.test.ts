import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SOLO_ADJUNTO, type MensajeEnChat } from "../src/chat";
import { GUION_DEL_CHAT, RUTA_DEL_GUION } from "../src/guion_chat";
import { atender } from "../src/handler";
import { enPartes, LETRAS_AL_DIA, loQueSeDice, paraOir, PARTES, servirAudio, Voz, vozDe } from "../src/voz";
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

  it("nunca pasa del tope, aunque lleguen varias a la vez; al otro día empieza de cero", async () => {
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

  it("sin cupo se sabe antes de gastar; lo ya hecho se puede oír igual", async () => {
    const db = baseDePrueba();
    const voz = new Voz(db, depositoDePrueba(), { run: async () => audio() });
    const [uno, dos] = [{ voz: "celeste", texto: "Hola a todos." }, { voz: "sirio", texto: "Adiós." }] as const;
    await voz.clip(uno, AHORA);
    await db.prepare("UPDATE voz_gasto SET letras = ?").bind(LETRAS_AL_DIA).run();
    expect([await voz.sinCupo(uno, AHORA), await voz.sinCupo(dos, AHORA)]).toEqual([false, true]);
    expect(await voz.clip(uno, AHORA)).not.toBeNull();
  });
});

describe("las voces de fuera", () => {
  const pedidos: unknown[][] = [];
  const locutor = (falla = false) => ({
    run: async (...p: unknown[]) => {
      pedidos.push(p);
      if (String(p[0]).startsWith("@cf/")) return audio();
      if (falla) throw new Error("sin saldo");
      return { state: "Completed", result: { audio: "https://audio.example/a.mp3" } };
    },
  });
  beforeEach(() => {
    pedidos.length = 0;
    vi.stubGlobal("fetch", async () => new Response(audio(3000) as BodyInit));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("se piden en español, sin dejar copia en el camino, y cuentan según lo que cuestan", async () => {
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), locutor());
    expect(await voz.oir({ voz: "grok-rex", texto: "Hola a todos." }, AHORA)).toHaveLength(3000);
    expect(pedidos).toEqual([["xai/grok-tts", { text: "Hola a todos.", voice_id: "rex", language: "es-MX" }, { gateway: { id: "default", collectLog: false } }]]);
    expect(await voz.gastado(AHORA)).toBe(7);
    await voz.oir({ voz: "chente", texto: "Hola a todos." }, AHORA);
    expect(pedidos[1].slice(0, 2)).toEqual(["minimax/speech-2.8-turbo", expect.objectContaining({ voice_id: "Spanish_Comedian", format: "mp3" })]);
    expect(await voz.gastado(AHORA)).toBe(7 + 26);
  });

  it("sin saldo, el mensaje lo lee su respaldo; la muestra no engaña y se queda callada", async () => {
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), locutor(true));
    const d = { voz: "grok-ara", texto: "Hola a todos." } as const;
    expect(await voz.clip(d, AHORA)).toBeNull();
    expect(voz.como).toBe("grok falló: sin saldo");
    expect(await voz.gastado(AHORA)).toBe(0);
    expect(await voz.oir(d, AHORA)).toHaveLength(2000);
    expect(pedidos.at(-1)?.[1]).toMatchObject({ speaker: "celeste" });
    expect(await voz.gastado(AHORA)).toBe(13);
  });

  it("solo se recoge de una dirección segura", async () => {
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), { run: async () => ({ result: { audio: "http://audio.example/a.mp3" } }) });
    expect(await voz.clip({ voz: "grok-leo", texto: "Hola." }, AHORA)).toBeNull();
  });
});

describe("cómo se dice un mensaje", () => {
  it("sin códigos, rutas ni enlaces", () => {
    expect(paraOir("@BETO, listo (8ae2b2d32ba8).\n- Mira src/voz.ts\n- Usa mi_turno, #tema20 #mensaje5\nhttps://a.example/x")).toBe("Beto, listo. Mira un archivo. Usa mi turno, el tema 20. un enlace.");
  });
  it("un grito escrito no se deletrea", () => {
    expect(paraOir("ESCUCHAR EL CHAT EN VOZ ALTA, SE PUEDE. Usa el MCP.")).toBe("Escuchar el chat en voz alta, se puede. Usa el MCP.");
  });
  it("uno largo va entero, en partes: la primera corta y cada una en frase completa", () => {
    const texto = "Esta es una frase de prueba. ".repeat(80).trim();
    const partes = enPartes(texto);
    expect(partes.join(" ")).toBe(texto);
    expect(partes[0].length).toBeLessThanOrEqual(80);
    expect(partes[1].length).toBeLessThanOrEqual(200);
    for (const p of partes) expect(p.endsWith(".") && p.length <= 440).toBe(true);
    const larga = `Leí tu mensaje de ayer sobre las pruebas, y ${"esto sigue sin punto ".repeat(12).trim()}. Fin.`;
    expect(enPartes(larga)[0]).toBe("Leí tu mensaje de ayer sobre las pruebas,");
    expect(enPartes(larga).join(" ")).toBe(larga);
    const corrido = "palabra ".repeat(600).trim();
    expect(enPartes(corrido).join(" ")).toBe(corrido);
  });
  it("cada parte se alcanza a hacer mientras suena la anterior: sin silencios", () => {
    const [HACE, HABLA, ESPERA] = [45, 15, 0.6];
    for (let i = 1; i < PARTES.length; i++) expect(PARTES[i] / HACE + ESPERA, `parte ${i + 1}`).toBeLessThan(PARTES[i - 1] / HABLA);
  });
  it("cada agente tiene su voz, y sin escoger le toca siempre la misma", () => {
    expect(vozDe({ id: 4, voz: "celeste" })).toBe("celeste");
    expect(vozDe({ id: 4, voz: "" })).toBe(vozDe({ id: 4, voz: "no-existe" }));
    for (let id = 1; id < 12; id++) expect(["sirio", "javier", "aquila"]).toContain(vozDe({ id, voz: "" }));
  });
});

const mensaje = (texto: string, mas: Partial<MensajeEnChat> = {}) => ({ clase: "mensaje", autor: "Ana", autor_oficio: "programa", texto, ...mas }) as MensajeEnChat;

it("el nombre se dice solo si dos agentes comparten la voz; lo que no tiene nada que decir no lleva botón", async () => {
  const deps = depsDePrueba();
  const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const { agente: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "alfa", oficio: "programa" }, AHORA);
  await deps.chat.ponerVoz(ana.id, "celeste");
  await deps.chat.ponerVoz(beto.id, "javier");
  expect(loQueSeDice(mensaje("Quedó listo."), await deps.chat.agentes())).toEqual([{ voz: "celeste", texto: "Quedó listo." }]);
  await deps.chat.ponerVoz(beto.id, "celeste");
  const agentes = await deps.chat.agentes();
  expect(loQueSeDice(mensaje("Quedó listo."), agentes)).toEqual([{ voz: "celeste", texto: "Ana: Quedó listo." }]);
  for (const nada of [mensaje(SOLO_ADJUNTO), mensaje("#mensaje5"), mensaje("Hola.", { autor_oficio: "dueno" }), mensaje("Hola.", { clase: "evento" })]) expect(loQueSeDice(nada, agentes)).toEqual([]);
});

describe("escuchar y copiar en cada mensaje", () => {
  async function conChat(voz?: Voz) {
    const deps = voz ? depsDePrueba({ voz }) : depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "Esto lo escribí yo." }, AHORA);
    await deps.chat.decir(agente, { sala: "todos", texto: "Quedó listo el arreglo." }, AHORA);
    const { mensajes } = await deps.chat.corriente();
    return { deps, ...(await panel(deps)), mio: mensajes[0].id, suyo: mensajes[1].id, hilo: mensajes[1].hilo };
  }

  it("en el chat y en un tema: copiar en todos, escuchar solo en los de los agentes", async () => {
    const { ver, suyo, hilo } = await conChat();
    for (const ruta of ["/chat", `/chat/hilo?id=${hilo}`]) {
      const html = await (await ver(ruta)).text();
      expect(html.match(/class="copiar"/g), ruta).toHaveLength(2);
      expect(html.match(/class="oir" value="(\d+)" data-partes="1"/g), ruta).toEqual([`class="oir" value="${suyo}" data-partes="1"`]);
    }
  });

  it("se oye el mensaje pedido, y nada más que ese", async () => {
    const { ver, mio, suyo } = await conChat();
    const r = await ver(`/chat/voz?m=${suyo}&p=0`);
    expect([r.status, r.headers.get("Content-Type")]).toEqual([200, "audio/mpeg"]);
    // Se mide si se hizo o ya estaba: es lo que dice por qué se esperó.
    expect(decodeURIComponent(r.headers.get("X-Medida")!)).toBe("primera casa hecha");
    expect(decodeURIComponent((await ver(`/chat/voz?m=${suyo}&p=0`)).headers.get("X-Medida")!)).toBe("primera casa guardada");
    for (const mal of [`m=${mio}`, `m=${suyo}&p=1`, `m=${suyo + 9}`, "m=x", ""]) expect((await ver(`/chat/voz?${mal}`)).status, mal).toBe(404);
  });

  it("al llegar al tope se dice con palabras", async () => {
    const { deps, ver, suyo } = await conChat();
    const voz = deps.voz as unknown as { db: D1Database };
    await voz.db.prepare("INSERT INTO voz_gasto (dia, letras) VALUES (?, ?)").bind(AHORA.toISOString().slice(0, 10), LETRAS_AL_DIA).run();
    const r = await ver(`/chat/voz?m=${suyo}&p=0`);
    expect(r.status).toBe(503);
    expect(await r.text()).toContain("7 de la noche");
  });

  it("sin voces queda copiar; y la pantalla vieja de escuchar lleva al chat", async () => {
    const { ver } = await conChat(new Voz(baseDePrueba(), depositoDePrueba(), undefined));
    const html = await (await ver("/chat")).text();
    expect(html).toContain('class="copiar"');
    expect(html).not.toContain('class="oir"');
    expect((await ver("/escuchar")).headers.get("Location")).toBe("/chat");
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

  it("sin entrar no suena nada", async () => {
    expect((await atender(new Request(`${BASE}/chat/voz?m=1&p=0`), depsDePrueba())).status).toBe(303);
  });

  it("el guion es propio, va una sola vez y el teléfono lo guarda", async () => {
    const { deps, ver } = await conChat();
    const html = await (await ver("/chat")).text();
    expect(html.match(/<script[^>]*>/g)).toEqual([`<script src="${RUTA_DEL_GUION}">`]);
    // Justo después de la conversación: así abre donde toca antes de pintarse.
    expect(html.indexOf("<script")).toBeLessThan(html.indexOf('<form class="escribir"'));
    const r = await atender(new Request(`${BASE}${RUTA_DEL_GUION}`), deps);
    expect(r.headers.get("Cache-Control")).toContain("immutable");
    expect(() => new Function(GUION_DEL_CHAT)).not.toThrow();
    expect(GUION_DEL_CHAT).not.toMatch(/https?:\/\/|innerHTML|eval/);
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
