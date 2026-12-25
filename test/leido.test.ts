/** El chat se abre donde cada persona dejó de leer, como en cualquier mensajería. */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import type { Quien } from "../src/chat";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const ANA: Quien = { nombre: "Ana", sistema: "alfa", oficio: "programa" };
const DUENO: Quien = { nombre: "Dueño", sistema: "", oficio: "dueno" };

async function escenario(cuantos: number) {
  const deps = depsDePrueba();
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const Cookie = r.headers.get("Set-Cookie")!.split(";")[0];
  await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  // Directo a la base: el chat no deja a un agente hablar cien veces seguidas, y aquí no se prueba eso.
  const { hilo } = await deps.chat.decir(DUENO, { sala: "todos", texto: "Buenas" }, AHORA);
  const ids: number[] = [];
  const db = (deps.leido as unknown as { db: D1Database }).db;
  for (let i = 0; i < cuantos; i++) {
    const m = await db.prepare("INSERT INTO mensajes (hilo, autor, autor_sistema, autor_oficio, texto, cuando) VALUES (?, 'Ana', 'alfa', 'programa', ?, ?) RETURNING id").bind(hilo, `Parte ${i + 1}.`, AHORA.toISOString()).first<{ id: number }>();
    ids.push(m!.id);
  }
  const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie } }), deps)).text();
  const enviar = (ruta: string, c: Record<string, string>) => atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(c) }), deps);
  return { deps, ids, ver, enviar, hilo };
}
const lugar = (p: string) => ({ abre: /data-abrir="([^"]*)"/.exec(p)![1], nuevo: Number(/data-nuevo="(\d+)"/.exec(p)![1]), dice: /id="nuevos"><span>([^<]*)/.exec(p)?.[1] ?? "" });

describe("el chat se abre donde dejaste de leer", () => {
  it("la primera vez, después de lo último que escribiste; y lo tuyo nunca es «nuevo»", async () => {
    const { ids, ver, enviar } = await escenario(3);
    expect(lugar(await ver("/chat"))).toEqual({ abre: "nuevos", nuevo: ids[0], dice: "3 mensajes nuevos" });
    expect((await enviar("/chat/leido", { sala: "", leido: String(ids[1]) })).status).toBe(204);
    const p = await ver("/chat");
    expect(lugar(p)).toEqual({ abre: "nuevos", nuevo: ids[2], dice: "1 mensaje nuevo" });
    expect(p.indexOf('id="nuevos"')).toBeGreaterThan(p.indexOf(`id="m${ids[1]}"`));
    await enviar("/chat/leido", { sala: "", leido: String(ids[2]) });
    await enviar("/chat/decir", { sala: "", texto: "Gracias" });
    expect(lugar(await ver("/chat"))).toEqual({ abre: "", nuevo: 0, dice: "" });
  });

  it("nunca retrocede, y un número inventado no se traga lo que venga después", async () => {
    const { deps, ids, enviar } = await escenario(3);
    await enviar("/chat/leido", { sala: "", leido: String(ids[1]) });
    await enviar("/chat/leido", { sala: "", leido: String(ids[0]) });
    expect((await deps.leido.de(0)).get("")).toBe(ids[1]);
    await enviar("/chat/leido", { sala: "", leido: "999999" });
    expect((await deps.leido.de(0)).get("")).toBe(ids[2]);
    for (const leido of ["", "-4", "hola", "1.5"]) expect((await enviar("/chat/leido", { sala: "", leido })).status).toBe(204);
    expect((await deps.leido.de(0)).get("")).toBe(ids[2]);
  });

  it("si lo nuevo no cabe en una página, empieza por el primero sin leer y al final siguen los demás", async () => {
    const { ids, ver, enviar } = await escenario(150);
    await enviar("/chat/leido", { sala: "", leido: String(ids[9]) });
    const p = await ver("/chat");
    expect(lugar(p)).toEqual({ abre: "nuevos", nuevo: ids[10], dice: "Mensajes nuevos" });
    // Con un poco de lo anterior, para no perder de qué se hablaba.
    expect(p).toContain(`id="m${ids[7]}"`);
    expect(p).toContain("Ver los que siguen");
    const ultimoDeLaPagina = Math.max(...[...p.matchAll(/id="m(\d+)"/g)].map((x) => Number(x[1])));
    const dos = await ver(`/chat?desde=${ultimoDeLaPagina}`);
    expect(lugar(dos).nuevo).toBe(ultimoDeLaPagina + 1);
    // Y se puede ir directo a lo último.
    const fin = await ver("/chat?ultimo=1");
    expect(fin).toContain(`id="m${ids[149]}"`);
    expect(lugar(fin).abre).toBe("");
  });

  it("«Responder» abre en ese mensaje; si escribes a medio leer, sigues donde ibas y te dice que se envió", async () => {
    const { ids, ver, enviar } = await escenario(150);
    expect(lugar(await ver(`/chat?traer=mensaje:${ids[4]}`)).abre).toBe(`m${ids[4]}`);
    const corto = await escenario(5);
    // El propio envío lleva hasta dónde se leyó: no depende de que la otra petición llegue antes.
    await corto.enviar("/chat/decir", { sala: "", texto: "Una cosa sobre esto", leido: String(corto.ids[1]) });
    const p = await corto.ver("/chat");
    expect(lugar(p).nuevo).toBe(corto.ids[2]);
    expect(p).toContain("Se envió. Quedó al final; sigues donde ibas leyendo.");
    await enviar("/chat/leido", { sala: "", leido: String(ids[149]) });
    expect(await ver("/chat")).not.toContain("Se envió.");
  });

  it("lo leído en una sala no vuelve a salir como nuevo al mirar todo; y mirar a un solo agente no marca nada", async () => {
    const { ids, ver, enviar } = await escenario(4);
    await enviar("/chat/leido", { sala: "entre", leido: String(ids[2]) });
    expect(lugar(await ver("/chat?sala=entre")).nuevo).toBe(ids[3]);
    expect(lugar(await ver("/chat")).nuevo).toBe(ids[3]);
    const solo = await ver("/chat?de=Ana");
    expect(lugar(solo).abre).toBe("");
    expect(solo).not.toContain("data-lee");
  });

  it("sin entrar, o desde otro sitio, nadie marca", async () => {
    const { deps } = await escenario(1);
    const r = await atender(new Request(`${BASE}/chat/leido`, { method: "POST", headers: { Origin: BASE }, body: new URLSearchParams({ leido: "2" }) }), deps);
    expect(r.status).not.toBe(204);
    expect((await deps.leido.de(0)).size).toBe(0);
  });
});
