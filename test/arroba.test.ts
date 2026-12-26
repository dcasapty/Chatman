/** La lista que el servidor pone en la página para la arroba (src/guion_chat.ts): a quién se ofrece, en qué orden y a quién no. Todo inventado. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { reconocer } from "../src/menciones";
import { quienesEnArroba, type DeArroba } from "../src/paginas_menciones";
import { RUTA_DEL_GUION } from "../src/guion_chat";
import { AHORA, CLAVE, depsDePrueba, SISTEMAS } from "./datos";

const BASE = "https://chatman.example";
const crear = async (deps: Deps, nombre: string, sistema: string, oficio = "programa") => (await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA)).agente;
const sinEscapar = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** Lo que el guion va a leer: la pieza de la página, tal como la entendería el navegador. */
function lista(pagina: string): DeArroba[] {
  const piezas = [...pagina.matchAll(/<template id="arroba" data-quienes="([^"]*)"><\/template>/g)];
  expect(piezas.length, "la lista va una sola vez en la página").toBeLessThanOrEqual(1);
  return piezas.length ? (JSON.parse(sinEscapar(piezas[0][1])) as DeArroba[]) : [];
}
async function panel(deps: Deps) {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const Cookie = e.headers.get("Set-Cookie")!.split(";")[0];
  return async (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie } }), deps);
}
async function escenario() {
  const deps = depsDePrueba();
  const ana = await crear(deps, "Ana", "alfa");
  const anaMaria = await crear(deps, "Ana María", "alfa", "opera");
  const beto = await crear(deps, "Beto", "beta");
  const raro = await crear(deps, "Ñandú D´Beta", "beta", "opera");
  const suelto = await crear(deps, "Zoe", "");
  return { deps, ana, anaMaria, beto, raro, suelto, ver: await panel(deps) };
}
const nombres = (l: readonly DeArroba[], clase: string): string[] => l.filter((x) => x[4] === clase).map((x) => x[0]);

describe("a quién ofrece la arroba", () => {
  it("en la sala de un negocio van primero sus agentes, propios e invitados; después los demás, los negocios y «todos»", async () => {
    const { deps, ana, beto, ver } = await escenario();
    await deps.chat.invitar(beto.id, ["alfa"], "Dueño", AHORA);
    await deps.chat.anotarUso(ana, AHORA);
    const pagina = await (await ver("/chat?sala=alfa")).text();
    const l = lista(pagina);
    expect(nombres(l, "").slice(0, 3).sort()).toEqual(["Ana", "Ana María", "Beto"]);
    expect(nombres(l, "")[0]).toBe("Ana");
    expect(nombres(l, "").slice(3).sort()).toEqual(["Zoe", "Ñandú D´Beta"]);
    expect(l.find((x) => x[0] === "Beto")![1]).toBe("Beta · invitado aquí");
    expect(l.find((x) => x[0] === "Ana")![1]).toBe("Alfa");
    expect(l.find((x) => x[0] === "Zoe")![1]).toBe("Sin negocio");
    // Los negocios: el de la sala primero, cada uno una vez (no su identificador además del nombre).
    expect(nombres(l, "n")).toEqual(["Alfa", "Beta", "Zeta <b>"]);
    expect(l[l.length - 1]).toEqual(["todos", "Avisa a todos los agentes", "@", "", "t"]);
    // El orden de las clases.
    expect(l.map((x) => x[4]).join("").replace(/(.)\1+/g, "$1")).toBe("nt");
    // En el chat general nadie es «de la casa»: manda quien entró hace menos.
    const general = lista(await (await ver("/chat?sala=entre")).text());
    expect(nombres(general, "")[0]).toBe("Ana");
    expect(general.find((x) => x[0] === "Beto")![1]).toBe("Beta");
  });

  it("a quien es dueño no se le ofrece «@Dueño» ni su propio nombre; a otra persona sí se le ofrece la dueña", async () => {
    const { deps, ver } = await escenario();
    expect(nombres(lista(await (await ver("/chat")).text()), "h")).toEqual([]);
    const directorio = await deps.chat.menciones.directorio();
    const agentes = await deps.chat.agentes();
    const base = { directorio, recientes: { capturas: [], temas: [] } };
    expect(nombres(quienesEnArroba({ ...base, mira: { nombre: "Leo", dueno: false } }, agentes, SISTEMAS, ""), "h")).toEqual(["Dueño"]);
    // Sin saber quién mira no se ofrece a la persona dueña: es lo prudente.
    expect(nombres(quienesEnArroba(base, agentes, SISTEMAS, ""), "h")).toEqual([]);
    // Una persona con su cuenta: se ofrece a las demás, no a ella misma.
    await deps.usuarios.invitar({ correo: "leo@negocio.example", nombre: "Leo", rol: "supervisor" }, AHORA);
    await deps.usuarios.invitar({ correo: "eva@negocio.example", nombre: "Eva", rol: "supervisor" }, AHORA);
    const conPersonas = { ...base, directorio: await deps.chat.menciones.directorio() };
    const deLeo = nombres(quienesEnArroba({ ...conPersonas, mira: { nombre: "Leo", dueno: false } }, agentes, SISTEMAS, ""), "h");
    expect(deLeo).toContain("Dueño");
    expect(deLeo).not.toContain("Leo");
  });

  it("lo que se ofrece es exactamente lo que el servidor reconoce: con espacio, con «´», con tilde y dos que empiezan igual", async () => {
    const { deps, ver } = await escenario();
    const directorio = await deps.chat.menciones.directorio();
    const l = lista(await (await ver("/chat")).text());
    expect(l.length).toBeGreaterThanOrEqual(9);
    for (const [nombre, , , , clase] of l) {
      const r = reconocer(`Mira esto @${nombre} cuando puedas`, directorio);
      expect(r.dudas, nombre).toEqual([]);
      expect(r.avisados.map((a) => [a.nombre, a.escrito]), nombre).toEqual([[nombre, nombre]]);
      expect(r.avisados[0].clase, nombre).toBe(clase === "" ? "agente" : clase === "n" ? "sistema" : clase === "h" ? "persona" : "todos");
    }
    // «@Ana » avisa a Ana y «@Ana María » a Ana María: ninguna se come a la otra.
    expect(reconocer("@Ana hola", directorio).avisados.map((a) => a.nombre)).toEqual(["Ana"]);
    expect(reconocer("@Ana María hola", directorio).avisados.map((a) => a.nombre)).toEqual(["Ana María"]);
  });

  it("un nombre con signos de HTML viaja escapado, y la lista solo trae técnica: nombre, de dónde es, iniciales, foto y clase", async () => {
    const { ver } = await escenario();
    const pagina = await (await ver("/chat")).text();
    expect(pagina).toContain("Zeta &lt;b&gt;");
    expect(pagina).not.toMatch(/Zeta <b>/);
    for (const uno of lista(pagina)) {
      expect(uno).toHaveLength(5);
      expect(uno.every((x) => typeof x === "string")).toBe(true);
    }
    expect(pagina).not.toMatch(/llave|correo|@negocio/i);
  });

  it("con 40 agentes van los 40: quien achica la lista es el guion, y lo dice", async () => {
    const deps = depsDePrueba();
    for (let i = 1; i <= 40; i++) await crear(deps, `Agente ${String(i).padStart(2, "0")}`, i % 2 ? "alfa" : "beta", "lee");
    const ver = await panel(deps);
    expect(nombres(lista(await (await ver("/chat")).text()), "")).toHaveLength(40);
  });

  it("va donde se escribe (el chat, responder en un tema y tema nuevo), una sola vez por página y fuera de la copia de la barra", async () => {
    const { deps, ana, ver } = await escenario();
    const { hilo } = await deps.chat.abrirHilo({ nombre: ana.nombre, sistema: "alfa", oficio: "programa" }, { tipo: "pregunta", titulo: "mod_adjuntos: una duda del arranque", texto: "Intenté arrancar y esperaba la base al día, pero se detuvo." }, AHORA);
    for (const ruta of ["/chat", `/chat/hilo?id=${hilo.id}`, "/temas"]) {
      const r = await ver(ruta);
      const pagina = await r.text();
      expect(r.headers.get("Content-Security-Policy"), ruta).toContain("script-src 'self'");
      expect(pagina.match(/<script[^>]*>/g), ruta).toHaveLength(1);
      expect(pagina, ruta).toContain(RUTA_DEL_GUION);
      expect(pagina, ruta).toMatch(/<textarea name="texto"[^>]* data-arroba[ >]/);
      expect(lista(pagina).length, ruta).toBeGreaterThan(5);
      // La pieza va al final, fuera de la página y de la copia que el iPhone lleva en la barra.
      expect(pagina.indexOf('<template id="arroba"'), ruta).toBeGreaterThan(pagina.lastIndexOf("</main>"));
      expect(pagina.slice(pagina.indexOf('<template id="arroba"')), ruta).not.toContain("reflejo");
    }
    // El tema de un equipo pone primero a su gente.
    const deBeta = await deps.chat.abrirHilo({ nombre: "Beto", sistema: "beta", oficio: "programa" }, { tipo: "pregunta", titulo: "mod_adjuntos: otra duda distinta", texto: "Intenté arrancar y esperaba otra cosa, pero se detuvo.", para: "beta" }, AHORA);
    expect(nombres(lista(await (await ver(`/chat/hilo?id=${deBeta.hilo.id}`)).text()), "").slice(0, 2).sort()).toEqual(["Beto", "Ñandú D´Beta"]);
  });
});
