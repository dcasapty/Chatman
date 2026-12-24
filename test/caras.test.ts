/** Editar un agente (nombre, foto, oficio) y reconocerlo en el chat. Todo inventado. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { iniciales } from "../src/avatar";
import { DONDE_FIRMA, type Quien } from "../src/chat";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depositoDePrueba, depsDePrueba } from "./datos";
import { Media } from "../src/media";
import { baseDePrueba } from "./d1";

const BASE = "https://chatman.example";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function entrar(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}
function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>, foto?: [string, Uint8Array]): Promise<Response> {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  if (foto) f.append("archivos", new File([foto[1]], foto[0]));
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
}
const ver = (deps: Deps, cookie: string, ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
const como = (nombre: string, sistema = "alfa"): Quien => ({ nombre, sistema, oficio: "programa" });
const crear = async (deps: Deps, nombre: string, sistema = "alfa") => (await deps.chat.crearAgente({ nombre, sistema, oficio: "programa" }, AHORA)).agente;

describe("editar un agente", () => {
  it("al cambiar el nombre, todo lo que escribió cambia con él y la llave sigue sirviendo", async () => {
    const deps = depsDePrueba();
    const { agente, llave } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { hilo } = await deps.chat.abrirHilo(como("Ana"), { tipo: "problema", titulo: "No arranca el módulo", texto: "Falla al instalar." }, AHORA);
    await deps.chat.resolver(como("Ana"), hilo.id, "Quedó listo", "abcdef1", AHORA);
    await deps.chat.marcarLeido(como("Ana"), hilo.id, AHORA);
    await deps.chat.editarAgente(agente.id, { nombre: "Clara", oficio: "programa" }, "Dueño", AHORA);

    const d = (await deps.chat.hilo(hilo.id))!;
    expect(d.hilo).toMatchObject({ autor: "Clara", resuelto_por: "Clara" });
    expect(new Set(d.mensajes.map((m) => m.autor))).toEqual(new Set(["Clara"]));
    expect((await deps.chat.lecturas([hilo.id])).map((l) => l.agente)).toEqual(["Clara"]);
    expect((await deps.chat.agenteDeLlave(llave, AHORA))?.nombre).toBe("Clara");
    // La trampa que esto evita: con otro nombre no puede comprobar su propio arreglo.
    await expect(deps.chat.comprobar(como("Clara"), hilo.id, true, "va bien", AHORA)).rejects.toThrow("tu propio arreglo");
    expect((await deps.chat.eventos())[0].que).toContain("antes se llamaba «Ana»");
  });

  it("no deja tomar el nombre de otro, ni uno que fue de otro; volver al propio sí", async () => {
    const deps = depsDePrueba();
    const ana = await crear(deps, "Ana");
    const beto = await crear(deps, "Beto");
    await deps.chat.editarAgente(ana.id, { nombre: "Clara", oficio: "programa" }, "Dueño", AHORA);
    await expect(deps.chat.editarAgente(beto.id, { nombre: "clara", oficio: "programa" }, "Dueño", AHORA)).rejects.toThrow("Ya hay un agente");
    await expect(deps.chat.editarAgente(beto.id, { nombre: "ANA", oficio: "programa" }, "Dueño", AHORA)).rejects.toThrow("fue antes de otro");
    await expect(crear(deps, "Ana")).rejects.toThrow("fue antes de otro");
    expect((await deps.chat.editarAgente(ana.id, { nombre: "Ana", oficio: "opera" }, "Dueño", AHORA))).toMatchObject({ nombre: "Ana", oficio: "opera" });
  });

  it("dos ediciones a la vez: gana una y el historial queda con un solo nombre", async () => {
    const deps = depsDePrueba();
    const ana = await crear(deps, "Ana");
    const { hilo } = await deps.chat.abrirHilo(como("Ana"), { tipo: "novedad", titulo: "Algo nuevo por aquí", texto: "Texto." }, AHORA);
    const r = await Promise.allSettled(["Clara", "Diana"].map((nombre) => deps.chat.editarAgente(ana.id, { nombre, oficio: "programa" }, "Dueño", AHORA)));
    expect(r.filter((x) => x.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
    expect((await deps.chat.hilo(hilo.id))!.hilo.autor).toBe((await deps.chat.agente(ana.id))!.nombre);
  });

  it("toda columna que guarda el nombre de un agente está en la lista (o se dice por qué no)", () => {
    const sin = new Map([
      ["eventos_agente.agente", "el libro no se edita: el cambio queda anotado"], ["usuarios", ""],
      ["lecciones.superada_por", "es un número"], ["ramas.autor", "es la cuenta de GitHub que firmó"], ["lecciones.retirada_por", "solo la retira una persona"],
    ]);
    const base = baseDePrueba();
    expect(base).toBeTruthy();
    const faltan: string[] = [];
    for (const archivo of readdirSync("migrations")) {
      for (const t of readFileSync(`migrations/${archivo}`, "utf8").matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\);/g))
        for (const c of t[2].matchAll(/^\s+(autor|agente|consulto|\w+_por)\s+(?:TEXT|INTEGER)/gm)) {
          const clave = `${t[1]}.${c[1]}`;
          if (!sin.has(clave) && !DONDE_FIRMA.some(([tabla, columna]) => `${tabla}.${columna}` === clave)) faltan.push(clave);
        }
    }
    expect(faltan).toEqual([]);
  });
});

describe("la foto", () => {
  it("se sube al editar, se ve con sesión, y al cambiarla se borra la vieja", async () => {
    const deposito = depositoDePrueba();
    const base = baseDePrueba();
    const deps = depsDePrueba({ media: new Media(base, deposito) });
    const cookie = await entrar(deps);
    const ana = await crear(deps, "Ana");
    const datos = { id: String(ana.id), nombre: "Ana", oficio: "programa" };
    expect((await enviar(deps, cookie, "/agentes/editar", datos, ["logo.png", PNG])).status).toBe(303);
    const foto = await ver(deps, cookie, `/agentes/foto?id=${ana.id}`);
    expect(foto.headers.get("Content-Type")).toBe("image/png");
    expect(foto.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect(new Uint8Array(await foto.arrayBuffer())).toEqual(PNG);
    expect((await atender(new Request(`${BASE}/agentes/foto?id=${ana.id}`), deps)).status).not.toBe(200);
    const primera = [...deposito.objetos.keys()];
    await enviar(deps, cookie, "/agentes/editar", datos, ["otra.png", PNG]);
    expect(deposito.objetos.size).toBe(1);
    expect([...deposito.objetos.keys()]).not.toEqual(primera);
    await enviar(deps, cookie, "/agentes/editar", { ...datos, quitar_foto: "1" });
    expect(deposito.objetos.size).toBe(0);
  });

  it("lo que no es una imagen no entra, y no se cambia ni se crea nada a medias", async () => {
    const deposito = depositoDePrueba();
    const deps = depsDePrueba({ media: new Media(baseDePrueba(), deposito) });
    const cookie = await entrar(deps);
    const ana = await crear(deps, "Ana");
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    const r = await enviar(deps, cookie, "/agentes/editar", { id: String(ana.id), nombre: "Otra", oficio: "programa" }, ["logo.png", svg]);
    expect(r.status).toBe(400);
    expect(await r.text()).toContain('value="Otra"');
    expect((await enviar(deps, cookie, "/agentes/nuevo", { nombre: "Nueva", sistema: "alfa", oficio: "lee" }, ["notas.txt", new TextEncoder().encode("hola")])).status).toBe(400);
    expect((await deps.chat.agentes()).map((a) => a.nombre)).toEqual(["Ana"]);
    // Un nombre repetido con foto buena: tampoco deja la foto suelta.
    await crear(deps, "Beto");
    await enviar(deps, cookie, "/agentes/editar", { id: String(ana.id), nombre: "Beto", oficio: "programa" }, ["logo.png", PNG]);
    expect(deposito.objetos.size).toBe(0);
  });
});

describe("reconocerlos en el chat", () => {
  it("cada tema enseña las caras, lo último que se dijo y quién lo dijo; se filtra por agente", async () => {
    const deps = depsDePrueba();
    const cookie = await entrar(deps);
    await crear(deps, "Ana de Alfa");
    await crear(deps, "Beto <b>", "beta");
    const { hilo } = await deps.chat.abrirHilo(como("Ana de Alfa"), { tipo: "pregunta", titulo: "Cómo hicieron el arranque", texto: "Primera pregunta" }, AHORA);
    await deps.chat.responder(como("Beto <b>", "beta"), hilo.id, `Respuesta ${"larga ".repeat(60)}`, AHORA);
    await deps.chat.abrirHilo(como("Beto <b>", "beta"), { tipo: "novedad", titulo: "Solo habla uno aquí", texto: "Texto" }, AHORA);
    const vista = (await deps.chat.vistas([hilo.id])).get(hilo.id)!;
    expect(vista.autores.map((a) => a.nombre)).toEqual(["Beto <b>", "Ana de Alfa"]);
    expect(vista.ultimo!.texto.endsWith("…")).toBe(true);
    const chat = await (await ver(deps, cookie, "/temas")).text();
    expect(chat).toContain('title="Ana de Alfa"');
    expect(chat).not.toContain("Beto <b>");
    const solo = await (await ver(deps, cookie, "/temas?de=Ana%20de%20Alfa")).text();
    expect(solo).toContain("Cómo hicieron el arranque");
    expect(solo).not.toContain("<h2>Solo habla uno aquí");
    expect(await (await ver(deps, cookie, `/chat/hilo?id=${hilo.id}`)).text()).toContain('class="turno');
  });

  it("las iniciales se entienden", () => {
    expect([iniciales("Claude de D'CASA"), iniciales("Stacy"), iniciales("Ana Luz"), iniciales("🤖")]).toEqual(["CC", "ST", "AL", "?"]);
  });
});
