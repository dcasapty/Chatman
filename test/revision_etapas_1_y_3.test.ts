/**
 * Lo que la revisión de D´CASA (tema 38, #mensaje721) encontró en las etapas 1 y 3, con una prueba por punto: «no me toca:»
 * con dos puntos o coma lleva el aviso al parte; cada «no me toca» compra una pregunta más; un sí gastado no abre la puerta
 * de publicar; la primera publicación sin la ruta pasa con aviso; lo «dicho en sesión» tiene su cupo; un permiso de alcance
 * «hacer» se informa sin commit. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { loQueAvisa } from "../src/menciones";
import { CUPO_DE_DICHAS, Propuestas } from "../src/propuestas";
import { AHORA, depsDePrueba } from "./datos";
// @ts-expect-error: guion de Node, sin tipos.
import { comprobar } from "../scripts/comprobar_propuesta.mjs";

const ANA = { nombre: "Ana", sistema: "chatman", oficio: "programa" as const };
const P = { clase: "chatman", titulo: "Que el chat avise cuando falta la migración", pregunta: "¿Agrego el aviso al chat?", motivo: "Hoy el arranque se detiene sin decir por qué.", efecto: "Lo programo hoy.", vuelta: "facil", negocio: "chatman" };

describe("revisión de las etapas 1 y 3", () => {
  it("el aviso detrás de «no me toca» llega también con dos puntos o con coma", () => {
    expect(loQueAvisa("No me toca: staging está caído desde ayer.")).toBe("staging está caído desde ayer");
    expect(loQueAvisa("No me toca, staging está caído desde ayer.")).toBe("staging está caído desde ayer");
    expect(loQueAvisa("No me toca, eso es de Beto.")).toBe("");
  });

  it("un sí ya gastado no vuelve a abrir la puerta de publicar, y sin la ruta en vivo pasa una vez con aviso", async () => {
    const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
    const entra = new Response("", { status: 303, headers: { "Set-Cookie": "sesion=abc; Path=/" } });
    const conEstado = (estado: Record<string, unknown>, status = 200) => async (url: string) => (url.endsWith("/entrar") ? entra.clone() : respuesta(estado, status));
    const avisos: string[] = [];
    expect(await comprobar("https://x.example", 7, "clave", conEstado({ estado: "si", negocio: "chatman", alcance: "produccion", salio: "" }))).toEqual([]);
    const gastado = await comprobar("https://x.example", 7, "clave", conEstado({ estado: "si", negocio: "chatman", alcance: "produccion", salio: "bien" }));
    expect(gastado).toHaveLength(1);
    expect(gastado[0]).toContain("ya se gastó");
    // Sin la ruta en vivo no se publica: la excepción del 404 ya cumplió su función y se quitó.
    expect((await comprobar("https://x.example", 7, "clave", conEstado({}, 404)))[0]).toContain("404");
    expect((await comprobar("https://x.example", 7, "clave", conEstado({ error: "no existe" }, 500)))[0]).toContain("500");
    expect((await comprobar("https://x.example", 7, "clave", conEstado({ error: "no existe" }, 200)))[0]).toContain("no existe");
  });

  it("lo «dicho en sesión» tiene su cupo propio", async () => {
    const deps = depsDePrueba();
    const propuestas = deps.propuestas as Propuestas;
    for (let i = 0; i < CUPO_DE_DICHAS; i++) expect((await propuestas.proponer(ANA, { ...P, titulo: `${P.titulo} ${i}`, yaMeLoDijo: true }, AHORA)).nueva).toBe(true);
    await expect(propuestas.proponer(ANA, { ...P, titulo: `${P.titulo} de más`, yaMeLoDijo: true }, AHORA)).rejects.toThrow(/dichos en tu sesión/);
    // Las de siempre siguen con su cupo aparte.
    expect((await propuestas.proponer(ANA, { ...P, titulo: `${P.titulo} normal` }, AHORA)).nueva).toBe(true);
  });

  it("un permiso de alcance «hacer» se informa «bien» sin commit; uno que llega a producción, no", async () => {
    const deps = depsDePrueba();
    const propuestas = deps.propuestas as Propuestas;
    const hacer = (await propuestas.proponer(ANA, { ...P, titulo: "Permiso para reordenar la lista", alcance: "hacer" }, AHORA)).propuesta;
    const prod = (await propuestas.proponer(ANA, { ...P, titulo: "Publicar el aviso del chat", alcance: "produccion" }, AHORA)).propuesta;
    await propuestas.decidir("Dueña", hacer.id, "si", AHORA);
    await propuestas.decidir("Dueña", prod.id, "si", AHORA);
    expect((await propuestas.informar(ANA, hacer.id, { salio: "bien", resultado: "La lista quedó ordenada por fecha." }, AHORA)).salio).toBe("bien");
    await expect(propuestas.informar(ANA, prod.id, { salio: "bien", resultado: "Quedó publicado en producción y el aviso sale en el chat." }, AHORA)).rejects.toThrow(/«cambio»/);
  });
});
