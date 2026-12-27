import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { SOLO_ADJUNTO, type MensajeEnChat } from "../src/chat";
import { GUION_DEL_CHAT, RUTA_DEL_GUION } from "../src/guion_chat";
import { elevenLabs } from "../src/elevenlabs";
import { atender } from "../src/handler";
import { enPartes, esDeFuera, LETRAS_AL_DIA, loQueSeDice, paraOir, PARTES, servirAudio, Voz, vozDe } from "../src/voz";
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

describe("las voces de ElevenLabs", () => {
  const ID = "abcdefghij0123456789";
  const LLAVE = "llave-inventada";
  /** Un ElevenLabs de mentira: contesta lo que se le diga, en orden. */
  function red(...respuestas: Array<() => Response>) {
    const pedidos: Array<{ url: string; llave: string | null; cuerpo: unknown }> = [];
    const traer = (async (url: string, o: RequestInit) => {
      pedidos.push({ url, llave: new Headers(o.headers).get("xi-api-key"), cuerpo: o.body ? JSON.parse(String(o.body)) : null });
      return (respuestas.shift() ?? (() => new Response(audio(3000) as BodyInit)))();
    }) as unknown as typeof fetch;
    return { pedidos, estudio: elevenLabs(LLAVE, traer, async () => {}) };
  }
  const casa = { run: async (_m: string, p: Record<string, unknown>) => (dichas.push(String(p.speaker)), audio()) };
  const dichas: string[] = [];
  beforeEach(() => void (dichas.length = 0));
  const no = (estado: number, status: string) => () => Response.json({ detail: { status, message: "texto ajeno" } }, { status: estado });

  it("se piden en español, y cuentan para el tope según lo que cuestan", async () => {
    const { pedidos, estudio } = red();
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), casa, estudio);
    expect(await voz.oir({ voz: `xi-m-${ID}`, texto: "Hola a todos." }, AHORA)).toHaveLength(3000);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ llave: LLAVE, cuerpo: { text: "Hola a todos.", language_code: "es" } });
    expect(pedidos[0].url).toContain(`/text-to-speech/${ID}?`);
    expect([await voz.gastado(AHORA), voz.como]).toEqual([18, "eleven hecha"]);
  });

  it("sin saldo lo lee una de la casa, de mujer si la suya lo era; la muestra no engaña y se queda callada", async () => {
    const { estudio } = red(no(401, "quota_exceeded"), no(401, "quota_exceeded"), no(401, "quota_exceeded"));
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), casa, estudio);
    const d = { voz: `xi-f-${ID}`, texto: "Hola a todos." } as const;
    expect(await voz.clip(d, AHORA)).toBeNull();
    expect(await voz.gastado(AHORA)).toBe(0);
    expect(await voz.oir(d, AHORA)).toHaveLength(2000);
    expect(voz.como).toBe("eleven falló: quota_exceeded");
    await voz.oir({ ...d, voz: `xi-m-${ID}` }, AHORA);
    expect(dichas[0]).toBe("celeste");
    expect(["sirio", "javier", "aquila"]).toContain(dichas[1]);
  });

  it("si está ocupada espera y vuelve a pedir, sin quedarse insistiendo", async () => {
    const ocupada = no(429, "too_many_concurrent_requests");
    const una = red(ocupada);
    expect(await una.estudio.hacer(ID, "Hola.")).toHaveLength(3000);
    const siempre = red(ocupada, ocupada, ocupada, ocupada);
    await expect(siempre.estudio.hacer(ID, "Hola.")).rejects.toThrow("too_many_concurrent_requests");
    expect(siempre.pedidos).toHaveLength(3);
  });

  const mias = () => Response.json({ voices: [
    { voice_id: ID, name: "Tomás <b>", category: "professional", labels: { accent: "mexican", gender: "male" } },
    { voice_id: "zyxwvutsrq9876543210", name: "Lía", category: "professional", labels: { accent: "colombian", gender: "female" } },
    { voice_id: "defabrica0123456789a", name: "Roger", category: "premade" },
    { voice_id: "../malo", name: "Mala" },
  ] });

  it("las escogidas: una por agente, sin repetir, y se respeta la que ya se haya cambiado", async () => {
    const sql = readFileSync("migrations/0033_voces_escogidas.sql", "utf8");
    const voces = sql.match(/xi-[fm]-\w+/g)!;
    expect(new Set(voces).size).toBe(6);
    expect(voces.every(esDeFuera)).toBe(true);
    const deps = depsDePrueba();
    const db = (deps.voz as unknown as { db: D1Database }).db;
    const { agente: stacy } = await deps.chat.crearAgente({ nombre: "STACY", sistema: "alfa", oficio: "opera" }, AHORA);
    const { agente: grok } = await deps.chat.crearAgente({ nombre: "GROK", sistema: "alfa", oficio: "programa" }, AHORA);
    const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.ponerVoz(grok.id, `xi-m-${ID}`);
    await db.prepare(sql.slice(sql.indexOf("UPDATE"), sql.indexOf(";"))).run();
    const { results } = await db.prepare("SELECT id, voz FROM agentes ORDER BY id LIMIT 5").all<{ id: number; voz: string }>();
    const de = (id: number) => results.find((r) => r.id === id)!.voz;
    expect([de(stacy.id).slice(0, 5), de(grok.id), de(ana.id)]).toEqual(["xi-f-", `xi-m-${ID}`, ""]);
  });

  it("las voces nuevas: seis agentes, seis voces distintas y válidas; STACY con una de mujer de MiniMax; a los demás no se les toca", async () => {
    const sql = readFileSync("migrations/0044_voces_nuevas.sql", "utf8");
    const voces = sql.match(/(?:xi|mm)-[fm]-[\w-]+/g)!;
    expect(new Set(voces).size).toBe(6);
    expect(voces.every(esDeFuera)).toBe(true);
    const deps = depsDePrueba();
    const db = (deps.voz as unknown as { db: D1Database }).db;
    const { agente: stacy } = await deps.chat.crearAgente({ nombre: "STACY", sistema: "alfa", oficio: "opera" }, AHORA);
    const { agente: mida } = await deps.chat.crearAgente({ nombre: "MIDA", sistema: "alfa", oficio: "programa" }, AHORA);
    const { agente: grok } = await deps.chat.crearAgente({ nombre: "GROK", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.ponerVoz(grok.id, `xi-m-${ID}`);
    await db.prepare(sql.slice(sql.indexOf("UPDATE"), sql.indexOf(";"))).run();
    const { results } = await db.prepare("SELECT id, voz FROM agentes ORDER BY id LIMIT 5").all<{ id: number; voz: string }>();
    const de = (id: number) => results.find((r) => r.id === id)!.voz;
    expect([de(stacy.id).slice(0, 5), de(mida.id).slice(0, 5), de(grok.id)]).toEqual(["mm-f-", "xi-m-", `xi-m-${ID}`]);
  });

  it("la voz nueva de GROK es válida y solo cambia la suya", async () => {
    const sql = readFileSync("migrations/0045_voz_de_grok.sql", "utf8");
    const deps = depsDePrueba();
    const db = (deps.voz as unknown as { db: D1Database }).db;
    const { agente: grok } = await deps.chat.crearAgente({ nombre: "GROK", sistema: "alfa", oficio: "programa" }, AHORA);
    const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await db.prepare(sql.slice(sql.indexOf("UPDATE"), sql.indexOf(";"))).run();
    const { results } = await db.prepare("SELECT id, voz FROM agentes ORDER BY id LIMIT 5").all<{ id: number; voz: string }>();
    expect(esDeFuera(results.find((r) => r.id === grok.id)!.voz)).toBe(true);
    expect(results.find((r) => r.id === ana.id)!.voz).toBe("");
  });

  it("dos agentes cruzan sus voces, y repetirlo no las devuelve", async () => {
    const sql = readFileSync("migrations/0034_cruzar_dos_voces.sql", "utf8");
    const deps = depsDePrueba();
    const db = (deps.voz as unknown as { db: D1Database }).db;
    const [calmada, viva] = ["xi-m-k1LcwPlB8fqtr2BOqzNo", "xi-m-JIfdwGbJNfJKbPNRYqP2"];
    const { agente: brian } = await deps.chat.crearAgente({ nombre: "C´BRIAN", sistema: "alfa", oficio: "programa" }, AHORA);
    const { agente: grok } = await deps.chat.crearAgente({ nombre: "GROK", sistema: "alfa", oficio: "programa" }, AHORA);
    await deps.chat.ponerVoz(brian.id, viva);
    await deps.chat.ponerVoz(grok.id, calmada);
    for (let i = 0; i < 2; i++) {
      await db.prepare(sql.slice(sql.indexOf("UPDATE"), sql.indexOf(";", sql.indexOf("UPDATE")))).run();
      const { results } = await db.prepare("SELECT voz FROM agentes ORDER BY id LIMIT 5").all<{ voz: string }>();
      expect(results.map((r) => r.voz)).toEqual([calmada, viva]);
    }
  });

  it("en Voces salen solas las guardadas, y se reparten entre los agentes de una vez", async () => {
    const { estudio } = red(mias, mias, no(401, "invalid_api_key"));
    const base = depsDePrueba();
    const deps = { ...base, voz: new Voz((base.voz as unknown as { db: D1Database }).db, depositoDePrueba(), casa, estudio) };
    const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { agente: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "alfa", oficio: "programa" }, AHORA);
    const { ver, mandar } = await panel(deps);
    const html = await (await ver("/voces")).text();
    expect(html).toContain("Tomás &lt;b&gt;");
    expect(html).toContain("México");
    expect(html).not.toMatch(/Roger|malo|llave-inventada/);
    const r = await mandar("/voces", { [`voz-${ana.id}`]: "xi-f-zyxwvutsrq9876543210", [`voz-${beto.id}`]: "inventada" });
    expect(r.headers.get("Location")).toBe("/voces?listo=1");
    expect((await deps.chat.agente(ana.id))!.voz).toBe("xi-f-zyxwvutsrq9876543210");
    expect((await deps.chat.agente(beto.id))!.voz).toBe("");
    expect(await (await ver("/voces?listo=1")).text()).toMatch(/xi-f-zyxwvutsrq9876543210" selected/);
    // La llave dejó de servir: se dice, y la voz de Ana no se pierde si se guarda.
    const roto = await (await ver("/voces")).text();
    expect(roto).toContain("ya no acepta la llave");
    expect(roto).toContain('<option value="xi-f-zyxwvutsrq9876543210" selected>La que tiene hoy</option>');
    expect(roto).not.toContain("texto ajeno");
  });
});

describe("cómo se dice un mensaje", () => {
  it("sin códigos, rutas ni enlaces", () => {
    expect(paraOir("@BETO, listo (8ae2b2d32ba8).\n- Mira src/voz.ts\n- Usa mi_turno, #tema20 #mensaje5\nhttps://a.example/x")).toBe("Beto, listo. Mira un archivo. Usa mi turno, el tema veinte, el mensaje cinco. un enlace.");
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

it("el nombre de quien habla no se dice nunca, ni cuando dos agentes comparten la voz", async () => {
  const deps = depsDePrueba();
  const { agente: ana } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const { agente: beto } = await deps.chat.crearAgente({ nombre: "Beto", sistema: "alfa", oficio: "programa" }, AHORA);
  await deps.chat.ponerVoz(ana.id, "celeste");
  await deps.chat.ponerVoz(beto.id, "javier");
  expect(loQueSeDice(mensaje("Quedó listo."), await deps.chat.agentes())).toEqual([{ voz: "celeste", texto: "Quedó listo." }]);
  // Así se colaba: con la misma voz en dos agentes activos se anteponía «Ana: ».
  await deps.chat.ponerVoz(beto.id, "celeste");
  const agentes = await deps.chat.agentes();
  expect(loQueSeDice(mensaje("Quedó listo."), agentes)).toEqual([{ voz: "celeste", texto: "Quedó listo." }]);
  // Sin voz escogida hay tres para todos: con cuatro agentes, dos la comparten siempre.
  const sinEscoger = [1, 2, 3, 4].map((id) => ({ ...ana, id, nombre: `Agente${id}`, voz: "" }));
  for (const a of sinEscoger) for (const d of loQueSeDice(mensaje("Quedó listo el arreglo. ".repeat(30), { autor: a.nombre }), sinEscoger)) expect(d.texto).not.toMatch(/Agente|:/);
  for (const nada of [mensaje(SOLO_ADJUNTO), mensaje("👍"), mensaje("Hola.", { autor_oficio: "dueno" }), mensaje("Hola.", { clase: "evento" })]) expect(loQueSeDice(nada, agentes)).toEqual([]);
});

it("a la voz llega el texto ya preparado, y con él se guarda: dos mensajes que suenan igual gastan una vez", async () => {
  const pedidos: string[] = [];
  const deposito = depositoDePrueba();
  const voz = new Voz(baseDePrueba(), deposito, { run: async (_m, pedido) => (pedidos.push(String(pedido.text)), audio()) });
  const [conCodigo, limpio] = [mensaje("Quedó listo (d4182d1) en `src/voz.ts`."), mensaje("Quedó listo (8ae2b2d32ba8) en `test/voz.test.ts`.")].map((m) => loQueSeDice(m, []));
  expect(conCodigo).toEqual(limpio);
  for (const d of [...conCodigo, ...limpio]) expect(await voz.oir(d, AHORA)).toHaveLength(2000);
  expect(pedidos).toEqual(["Quedó listo en un archivo."]);
  expect(deposito.objetos.size).toBe(1);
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

  it("la voz se escoge en Voces: al editar un agente está el camino, y no se toca", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { ver, mandar } = await panel(deps);
    await mandar("/voces", { [`voz-${agente.id}`]: "javier" });
    expect(await (await ver(`/agentes/editar?id=${agente.id}`)).text()).toContain('href="/voces"');
    await mandar("/agentes/editar", { id: String(agente.id), nombre: "Ana", oficio: "programa", voz: "sirio" });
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
