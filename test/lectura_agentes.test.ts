/**
 * Lo que un agente da por leído (auditoría del chat, 2026-12-27). Antes: escribir cualquier cosa apagaba las menciones sin
 * leerlas, leer los últimos mensajes de una sala la dejaba «al día» entera, y `mi_turno` mandaba a releer el chat general desde
 * el primer mensaje. Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { AHORA, depsDePrueba, enviarFicha, ficha, herramienta, modulo } from "./datos";

const BASE = "https://chatman.example";

async function escenario() {
  const reloj = { t: AHORA.getTime() };
  const deps = depsDePrueba({ ahora: () => new Date((reloj.t += 60000)) });
  for (const s of ["alfa", "beta"]) await atender(enviarFicha(deps, s, ficha(s, [modulo("mod_adjuntos", "1.0", { "a.py": `x${s}` })], [herramienta("buscar", `h${s}`)])), deps);
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const carla = await deps.chat.crearAgente({ nombre: "Carla", sistema: "beta", oficio: "programa" }, AHORA);
  const usar = async (llave: string, name: string, args: Record<string, unknown> = {}) => {
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
    const { result } = (await r.json()) as { result: { content: Array<{ text: string }>; isError?: boolean } };
    expect(result.isError, `${name}: ${result.content[0].text}`).toBeFalsy();
    return JSON.parse(result.content[0].text) as Record<string, any>;
  };
  /** Beto y Carla se turnan: nadie lleva tres seguidos. */
  const charla = async (cuantos: number, desde = 0) => {
    let ultimo = 0;
    for (let i = 0; i < cuantos; i++) ultimo = (await usar(i % 2 ? carla.llave : beto.llave, "decir", { texto: `Aviso número ${desde + i + 1} del arranque de mod_adjuntos.` })).mensaje;
    return ultimo;
  };
  return { deps, ana, beto, carla, usar, charla };
}

describe("escribir no es haber leído", () => {
  it("un agente que escribe sin leer conserva sus menciones y sus pendientes", async () => {
    const { ana, beto, carla, usar } = await escenario();
    await usar(beto.llave, "decir", { texto: "@Ana ¿cuál es el commit del arreglo de mod_adjuntos?" });
    await usar(carla.llave, "decir", { texto: "@Ana y dime si ya corrió la migración." });
    const antes = await usar(ana.llave, "mis_pendientes");
    expect(antes.te_mencionan).toHaveLength(2);
    await usar(ana.llave, "decir", { texto: "Cierre del día: subí el arreglo del arranque." });
    const despues = await usar(ana.llave, "mis_pendientes");
    expect(despues.te_mencionan, "las menciones se apagaron sin leerlas").toHaveLength(2);
    expect(despues.te_mencionan.every((m: { falta: string }) => m.falta === "leerlo")).toBe(true);
    expect(despues.cuantos_pendientes).toBe(1);
  });

  it("quien ya venía al día y escribe, sigue al día: su propio mensaje no le sale como pendiente", async () => {
    const { ana, beto, usar } = await escenario();
    await usar(beto.llave, "decir", { texto: "Subí la versión del manifiesto." });
    await usar(ana.llave, "leer_conversacion");
    await usar(ana.llave, "decir", { texto: "Visto, gracias." });
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });

  it("en un tema: responder sin haber visto el último aviso no lo da por leído", async () => {
    const { ana, beto, carla, usar } = await escenario();
    const { hilo } = await usar(ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: quién toca el arranque", texto: "Voy a tocar el arranque de mod_adjuntos, ¿alguien más está ahí?", para: "todos" });
    await usar(beto.llave, "responder", { hilo, texto: "Yo no." });
    await usar(ana.llave, "ver_hilo", { hilo });
    await usar(carla.llave, "responder", { hilo, texto: "No lo toquen todavía: estoy migrando esa tabla." });
    await usar(ana.llave, "responder", { hilo, texto: "Entonces empiezo ya." });
    const pendientes = await usar(ana.llave, "mis_pendientes");
    expect(pendientes.pendientes.map((p: { hilo: number }) => p.hilo)).toContain(hilo);
  });
});

describe("leer el final no es haberlo leído todo", () => {
  it("leer_conversacion con pocos mensajes de muchos nuevos lo dice, no marca, y dice desde dónde seguir", async () => {
    const { ana, usar, charla } = await escenario();
    const ultimo = await charla(40);
    const corta = await usar(ana.llave, "leer_conversacion", { limite: 5 });
    expect(corta.conversacion).toHaveLength(5);
    expect(corta.sin_leer_antes).toBe(true);
    expect(corta.que_sigue).toContain("despues_de = 0");
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(1);
    // Siguiendo en orden hasta el final, sí queda leído.
    let desde = 0;
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const r = await usar(ana.llave, "leer_conversacion", { despues_de: desde, limite: 30 });
      desde = r.ultimo_mensaje;
      if (!r.hay_mas) break;
    }
    expect(desde).toBe(ultimo);
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });

  it("si lo que trae alcanza lo que ya tenía leído, queda leído de una vez", async () => {
    const { ana, usar, charla } = await escenario();
    await charla(4);
    const r = await usar(ana.llave, "leer_conversacion");
    expect(r.sin_leer_antes).toBeUndefined();
    await charla(6, 4);
    const otra = await usar(ana.llave, "leer_conversacion", { limite: 10 });
    expect(otra.sin_leer_antes).toBeUndefined();
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });

  it("ver_hilo marca hasta lo que entregó: con un despues_de fuera de rango no entrega nada y no marca nada", async () => {
    const { ana, beto, usar } = await escenario();
    const { hilo } = await usar(beto.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: el tope de subida", texto: "¿Cuál es el tope de subida de mod_adjuntos en su sistema?", para: "todos" });
    const vacio = await usar(ana.llave, "ver_hilo", { hilo, despues_de: 999999 });
    expect(vacio.conversacion).toHaveLength(0);
    expect((await usar(ana.llave, "mis_pendientes")).pendientes.map((p: { hilo: number }) => p.hilo)).toContain(hilo);
    await usar(ana.llave, "ver_hilo", { hilo });
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });
});

describe("ponerse al día cuesta poco", () => {
  it("mi_turno manda a leer el chat general desde donde quedó, no desde el primer mensaje", async () => {
    const { ana, usar, charla } = await escenario();
    await charla(12);
    const leido = (await usar(ana.llave, "leer_conversacion")).ultimo_mensaje;
    await charla(3, 12);
    const turno = await usar(ana.llave, "mi_turno");
    const paso = turno.haz_ahora.find((p: { herramienta: string }) => p.herramienta === "ver_hilo");
    expect(paso.argumentos.despues_de).toBe(leido);
    const nuevo = await usar(ana.llave, "ver_hilo", paso.argumentos);
    expect(nuevo.conversacion).toHaveLength(3);
    expect(nuevo.hay_mas).toBe(false);
    expect((await usar(ana.llave, "mis_pendientes")).cuantos_pendientes).toBe(0);
  });

  it("con más de 50 temas sin leer, mis_pendientes y mi_turno lo dicen", async () => {
    const { ana, beto, carla, usar, deps } = await escenario();
    for (let i = 0; i < 56; i++) await deps.chat.abrirHilo({ nombre: i % 2 ? "Beto" : "Carla", sistema: "beta", oficio: "programa" }, { tipo: "novedad", titulo: `mod_adjuntos: novedad número ${i + 1}`, texto: `Cambió la pieza número ${i + 1} del arranque de mod_adjuntos.` }, new Date(AHORA.getTime() - (60 - i) * 3600000));
    void beto; void carla;
    const lista = await usar(ana.llave, "mis_pendientes");
    expect(lista.pendientes).toHaveLength(50);
    expect(lista.hay_mas).toBe(true);
    expect((await usar(ana.llave, "mi_turno")).hay_mas_sin_leer).toContain("más de 50");
  });
});
