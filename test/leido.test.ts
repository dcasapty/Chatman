/** El chat se abre donde cada persona dejó de leer, como en cualquier mensajería. */
import { describe, expect, it, vi } from "vitest";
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
    // 30 desde el primero sin leer y 4 de antes: también con mucho por leer, la página pesa la mitad que con 60.
    expect([...p.matchAll(/<li class="turno/g)]).toHaveLength(34);
    const ultimoDeLaPagina = Math.max(...[...p.matchAll(/id="m(\d+)"/g)].map((x) => Number(x[1])));
    const dos = await ver(`/chat?desde=${ultimoDeLaPagina}`);
    expect(lugar(dos).nuevo).toBe(ultimoDeLaPagina + 1);
    // Y se puede ir directo a lo último.
    const fin = await ver("/chat?ultimo=1");
    expect(fin).toContain(`id="m${ids[149]}"`);
    expect(lugar(fin).abre).toBe("");
  });

  it("si una página entera ya se leyó dentro de su tema, se sigue hasta lo primero sin leer: nada queda saltado", async () => {
    const { ids, ver, enviar, hilo } = await escenario(120);
    await enviar("/chat/leido", { sala: `hilo:${hilo}`, leido: String(ids[69]) });
    const p = await ver("/chat");
    expect(lugar(p)).toMatchObject({ abre: "nuevos", nuevo: ids[70] });
    expect(p).toContain(`id="m${ids[69]}"`);
  });

  it("con muchas páginas ya leídas dentro de su tema también abre en la primera sin leer, y sin ir página por página", async () => {
    const { deps, ids, ver, enviar, hilo } = await escenario(300);
    await enviar("/chat/leido", { sala: `hilo:${hilo}`, leido: String(ids[239]) });
    const corriente = vi.spyOn(deps.chat, "corriente");
    for (const ruta of ["/chat", "/chat?sala=entre"]) {
      corriente.mockClear();
      const p = await ver(ruta);
      expect(lugar(p), ruta).toMatchObject({ abre: "nuevos", nuevo: ids[240] });
      expect(p).toContain(`id="m${ids[239]}"`);
      expect(p).toContain("Ver los que siguen");
      // Lo último, lo que tocaba y lo primero sin leer: no crece con lo que haya de por medio.
      expect(corriente.mock.calls.length, ruta).toBeLessThanOrEqual(5);
    }
  });

  it("lo primero sin leer se busca con las mismas reglas que lo «nuevo»: ni lo propio, ni otra sala, ni lo leído en la suya", async () => {
    const { deps, ids, hilo } = await escenario(3);
    const { mensaje: mio } = await deps.chat.decir(DUENO, { sala: "todos", texto: "Lo mío no cuenta" }, AHORA);
    const { mensaje: equipo } = await deps.chat.decir(ANA, { sala: "alfa", texto: "Esto va en la sala del equipo" }, AHORA);
    const primero = (sala: string, hasta: number) => deps.leido.primeroSinLeer(0, "Dueño", sala, hasta);
    expect(await primero("", 0)).toBe(ids[0]);
    expect(await primero("entre", ids[2])).toBeUndefined();
    expect(await primero("", ids[2])).toBe(equipo);
    expect(await primero("alfa", 0)).toBe(equipo);
    expect(await primero("beta", 0)).toBeUndefined();
    expect(mio).toBeLessThan(equipo);
    // Leído dentro del tema: tampoco cuenta. Y lo leído en la sala del equipo no vuelve a salir al mirar todo.
    await deps.leido.marcar(0, `hilo:${hilo}`, ids[1], AHORA);
    expect(await primero("", 0)).toBe(ids[2]);
    await deps.leido.marcar(0, "alfa", equipo, AHORA);
    expect(await primero("", ids[2])).toBeUndefined();
  });

  // La escribió C´BRIAN al revisar la propuesta 9: sin ella, quitar cualquiera de estas dos reglas no rompía nada.
  it("lo primero sin leer no es una anotación de estado, y un tema de equipo sin sistema de autor cuenta en la sala de ese equipo", async () => {
    const { deps, ids, hilo } = await escenario(1);
    const db = (deps.leido as unknown as { db: D1Database }).db;
    const poner = async (en: number, clase: string) => (await db.prepare("INSERT INTO mensajes (hilo, autor, autor_sistema, autor_oficio, clase, texto, cuando) VALUES (?, 'Ana', 'alfa', 'programa', ?, 'x', ?) RETURNING id").bind(en, clase, AHORA.toISOString()).first<{ id: number }>())!.id;
    await poner(hilo, "evento");
    const { hilo: suyo } = await deps.chat.decir(ANA, { sala: "alfa", texto: "Del equipo" }, AHORA);
    await db.prepare("UPDATE hilos SET autor_sistema = '' WHERE id = ?").bind(suyo).run();
    const equipo = await poner(suyo, "mensaje");
    expect(await deps.leido.primeroSinLeer(0, "Dueño", "", ids[0])).toBe(equipo - 1);
    expect(await deps.leido.primeroSinLeer(0, "Dueño", "alfa", equipo - 1)).toBe(equipo);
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

describe("dentro de un tema y en la lista de temas", () => {
  async function conTema() {
    const e = await escenario(0);
    const { hilo } = await e.deps.chat.abrirHilo(ANA, { tipo: "problema", titulo: "mod_uno: se detiene al arrancar", texto: "Se detiene." }, AHORA);
    const db = (e.deps.leido as unknown as { db: D1Database }).db;
    const sumar = async (n: number) => {
      const ids: number[] = [];
      for (let i = 0; i < n; i++) ids.push((await db.prepare("INSERT INTO mensajes (hilo, autor, autor_sistema, autor_oficio, texto, cuando) VALUES (?, 'Ana', 'alfa', 'programa', ?, ?) RETURNING id").bind(hilo.id, `Avance ${i + 1}.`, AHORA.toISOString()).first<{ id: number }>())!.id);
      return ids;
    };
    return { ...e, tema: hilo.id, sumar };
  }

  it("un tema sin abrir se lee desde el principio; al volver, abre en lo primero sin leer", async () => {
    const { ver, enviar, tema, sumar } = await conTema();
    const [uno, dos, tres] = await sumar(3);
    const ruta = `/chat/hilo?id=${tema}`;
    const p = await ver(ruta);
    expect(lugar(p).abre).toBe("");
    expect(p).not.toContain('id="nuevos"');
    expect(await ver("/temas")).toContain("4 mensajes nuevos");
    await enviar("/chat/leido", { sala: `hilo:${tema}`, leido: String(uno) });
    expect(lugar(await ver(ruta))).toEqual({ abre: "nuevos", nuevo: dos, dice: "2 mensajes nuevos" });
    expect(await ver("/temas")).toContain("2 mensajes nuevos");
    // Lo leído dentro del tema tampoco sale como nuevo en el chat.
    expect(lugar(await ver("/chat")).nuevo).toBe(dos);
    await enviar("/chat/leido", { sala: `hilo:${tema}`, leido: String(tres) });
    expect(lugar(await ver(ruta))).toEqual({ abre: "", nuevo: 0, dice: "" });
    expect(await ver("/temas")).not.toContain("mensajes nuevos");
    expect(lugar(await ver("/chat")).nuevo).toBe(0);
  });

  it("lo leído en el chat o en su sala cuenta también en el tema, y al revés no se inventa nada", async () => {
    const { ver, enviar, tema, sumar } = await conTema();
    const [uno, dos] = await sumar(2);
    await enviar("/chat/leido", { sala: "entre", leido: String(uno) });
    expect(lugar(await ver(`/chat/hilo?id=${tema}`)).nuevo).toBe(dos);
    expect(await ver("/")).toContain("1 mensaje sin leer");
    await enviar("/chat/leido", { sala: "", leido: String(dos) });
    expect(lugar(await ver(`/chat/hilo?id=${tema}`)).nuevo).toBe(0);
    expect(await ver("/")).toContain("Estás al día: ya viste todo lo nuevo.");
  });
});

describe("lo nuevo en las listas", () => {
  const LECCION = { clase: "implementacion", elemento: "mod_uno", que_se_hizo: "1) Subí la versión. 2) Corrí la migración. 3) Probé el arranque completo.", resultado: "funciono", commit: "abc1234de0", modelo: "modelo-grande" };
  const marca = (p: string) => ({ que: /data-visto="([^"]*)"/.exec(p)?.[1], hasta: /data-hasta="([^"]*)"/.exec(p)?.[1] ?? "" });

  it("Memoria: la primera visita solo apunta desde dónde contar; lo que llega después sale «Nuevo» hasta que se ve", async () => {
    const { deps, ver, enviar } = await escenario(0);
    const db = (deps.leido as unknown as { db: D1Database }).db;
    await db.prepare("DELETE FROM visto_por_persona").run();
    await deps.memoria.registrar(ANA, { ...LECCION, titulo: "mod_uno: la primera" }, new Date(AHORA.getTime() - 7200000));
    const uno = await ver("/memoria?vista=lista");
    expect(uno).not.toContain('class="es-nuevo"');
    expect(uno).toContain("/visto.js");
    expect((await enviar("/visto", marca(uno) as Record<string, string>)).status).toBe(204);
    await deps.memoria.registrar(ANA, { ...LECCION, titulo: "mod_uno: la segunda", commit: "abc1234de1" }, new Date(AHORA.getTime() - 3600000));
    expect(await ver("/")).toContain("1 lección nueva");
    const dos = await ver("/memoria?vista=lista");
    expect(dos.match(/class="es-nuevo"/g)).toHaveLength(1);
    expect(dos).toContain("1 lección que no habías visto");
    // Con un filtro se señala, pero no se da por visto lo que el filtro esconde.
    expect(marca(await ver("/memoria?ver=reglas")).que).toBeUndefined();
    await enviar("/visto", marca(dos) as Record<string, string>);
    const tres = await ver("/memoria?vista=lista");
    expect(tres).not.toContain('class="es-nuevo"');
    // Sin nada nuevo, la página va sin guion.
    expect(tres).not.toContain("<script");
    expect(await ver("/")).not.toContain("lección nueva");
  });

  it("Mejoras: lo nuevo lleva su señal, y solo lo último nuevo dice «hasta aquí»", async () => {
    const { deps, ver, enviar } = await escenario(0);
    for (const n of [1, 2]) await deps.mejoras.proponer(ANA, { titulo: `Avisar cuando un sistema calla (${n})`, problema: `Nadie se entera de que un sistema dejó de mandar su reporte, caso ${n}.`, solucion: "Un aviso al teléfono después de tres días sin reporte." }, new Date(AHORA.getTime() - n * 1000));
    const p = await ver("/mejoras");
    expect(p.match(/class="es-nuevo"/g)).toHaveLength(2);
    expect(p.match(/<main[\s\S]*<\/main>/)![0].match(/data-visto=/g)).toHaveLength(1);
    expect(await ver("/")).toContain("2 mejoras nuevas");
    await enviar("/visto", marca(p) as Record<string, string>);
    expect(await ver("/mejoras")).not.toContain('class="es-nuevo"');
  });

  it("Incidentes: cada envío los reemplaza, y solo el que no estaba sale como nuevo, y primero", async () => {
    const { deps, ver, enviar } = await escenario(0);
    const i = (titulo: string) => ({ titulo, seccion: "", texto: `${titulo}. Se arregló.`, cortado: false });
    await deps.incidentes.guardar("alfa", "abc1234", [i("Falla vieja (2026-12-20)")], new Date(AHORA.getTime() - 9000));
    expect(await ver("/incidentes")).not.toContain('class="es-nuevo"');
    await deps.incidentes.guardar("alfa", "abc1235", [i("Falla vieja (2026-12-20)"), i("Falla sin fecha")], new Date(AHORA.getTime() - 5000));
    const p = await ver("/incidentes");
    expect(p.match(/class="es-nuevo"/g)).toHaveLength(1);
    expect(p.indexOf("Falla sin fecha")).toBeLessThan(p.indexOf("Falla vieja"));
    expect(await ver("/")).toContain("1 incidente nuevo");
    await enviar("/visto", marca(p) as Record<string, string>);
    expect(await ver("/incidentes")).not.toContain('class="es-nuevo"');
  });

  it("Incidentes: lo nuevo sale completo aunque pase de los que caben de entrada; si no, se daría por visto sin verse", async () => {
    const { deps, ver } = await escenario(0);
    const i = (titulo: string) => ({ titulo, seccion: "", texto: `${titulo}. Se arregló.`, cortado: false });
    const viejos = [i("Falla de siempre")];
    await deps.incidentes.guardar("alfa", "abc1234", viejos, new Date(AHORA.getTime() - 9000));
    await ver("/incidentes");
    await deps.incidentes.guardar("alfa", "abc1235", [...viejos, ...Array.from({ length: 25 }, (_, n) => i(`Falla recién llegada ${n + 1}`))], new Date(AHORA.getTime() - 5000));
    const p = await ver("/incidentes");
    expect(p.match(/class="es-nuevo"/g)).toHaveLength(25);
    expect(p).toContain("Ver 1 más");
    expect(marca(p).que).toBe("incidentes");
  });

  it("Versiones: es nuevo lo que llegó después, aunque se hiciera antes; la carga de lo viejo no es novedad", async () => {
    const { deps, ver, enviar } = await escenario(0);
    await deps.registro.cargar(AHORA);
    const alfa = deps.registro.activos.find((x) => x.id === "alfa")!;
    await deps.registro.editar("alfa", { nombre: alfa.nombre, salud_url: alfa.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
    const cambio = (n: number, dias: number) => ({ clase: "commit" as const, ref: String(n).repeat(40), titulo: `Cambio ${n}`, estado: "", commit_ref: "", cuando: new Date(AHORA.getTime() - dias * 86400000).toISOString(), autor: "cuenta", propuesta: "", padres: "" });
    const db = (deps.leido as unknown as { db: D1Database }).db;
    await deps.repos.guardar("alfa", "cuenta/alfa", [cambio(1, 9)], new Date(AHORA.getTime() - 7200000).toISOString());
    expect(await ver("/versiones")).not.toContain('class="es-nuevo"');
    await db.prepare("INSERT OR IGNORE INTO carga_de_repo (sistema, clase, vuelta) VALUES ('alfa', 'commit', 1)").run();
    await deps.repos.guardar("alfa", "cuenta/alfa", [cambio(1, 9), cambio(2, 5)], new Date(AHORA.getTime() - 3600000).toISOString());
    const p = await ver("/versiones");
    expect(p.match(/class="es-nuevo"/g)).toHaveLength(1);
    expect(await ver("/")).toContain("1 cambio nuevo");
    await enviar("/visto", marca(p) as Record<string, string>);
    expect(await ver("/versiones")).not.toContain('class="es-nuevo"');
  });

  it("no retrocede, no acepta el futuro ni una lista que no existe", async () => {
    const { deps, enviar } = await escenario(0);
    await enviar("/visto", { que: "memoria", hasta: "2999-01-01T00:00:00.000Z" });
    expect((await deps.leido.vistos(0)).get("memoria")).toBe(AHORA.toISOString());
    await enviar("/visto", { que: "memoria", hasta: "2020-01-01T00:00:00.000Z" });
    expect((await deps.leido.vistos(0)).get("memoria")).toBe(AHORA.toISOString());
    const antes = (await deps.leido.vistos(0)).size;
    for (const c of [{ que: "otra", hasta: AHORA.toISOString() }, { que: "mejoras", hasta: "ayer" }]) expect((await enviar("/visto", c)).status).toBe(204);
    expect((await deps.leido.vistos(0)).size).toBe(antes);
  });
});
