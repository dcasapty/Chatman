/** El recorrido de un negocio: cada cosa en su paso y con quien la lleva. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { cosasDe, MAX_COSAS_POR_AGENTE } from "../src/paginas_recorrido";
import type { Propuesta } from "../src/propuestas";
import type { Rama } from "../src/ramas";
import { AHORA, CLAVE, depsDePrueba, SISTEMAS } from "./datos";

const BASE = "https://chatman.example";
const hace = (dias: number): string => new Date(AHORA.getTime() - dias * 86400000).toISOString();
const rama = (r: Partial<Rama>): Rama => ({ sistema: "alfa", nombre: "tarea/x", sha: "a".repeat(40), titulo: "", autor: "", cuando: hace(1), estado: "siguio", propuesta: "", dentro: 0, borrador: 0, pruebas: "", falla: "", choca: 0, archivos: 1, notas: 0, responsable: "Ana", responsable_por: "dicho", responsable_desde: "", responsable_antes: "", ...r }) as Rama;
const permiso = (p: Partial<Propuesta>): Propuesta => ({ id: 1, clase: "permiso", titulo: "Arreglar el arranque", titulo_llano: "x", pregunta: "¿?", motivo: "", pieza: "", autor: "Ana", autor_sistema: "alfa", negocio: "alfa", estado: "espera", decidio: "", creado: hace(2), decidido: "", vuelve: "", ...p }) as Propuesta;
const ALFA = SISTEMAS.find((s) => s.id === "alfa")!;

describe("en qué paso va cada cosa", () => {
  it("un permiso: pedido, aprobado o hecho; y lo que lo frena", () => {
    const de = (p: Partial<Propuesta>) => cosasDe({ negocio: ALFA, propuestas: [permiso(p)], ramas: [], temas: [], ahora: AHORA })[0];
    expect(de({})).toMatchObject({ va: 0, freno: "Espera tu sí" });
    expect(de({ estado: "si", decidido: hace(1) })).toMatchObject({ va: 1, freno: "" });
    expect(de({ estado: "si", salio: "mal", hecho: hace(0) })).toMatchObject({ va: 1, freno: "No ha salido" });
    expect(de({ estado: "si", salio: "bien", hecho: hace(1) })).toMatchObject({ va: 2, freno: "" });
    // Lo que dijiste que no, lo de otro negocio y lo terminado hace mucho no estorban.
    expect(de({ estado: "no" })).toBeUndefined();
    expect(de({ negocio: "beta" })).toBeUndefined();
    expect(de({ estado: "si", salio: "bien", hecho: hace(30) })).toBeUndefined();
  });

  it("una rama: en trabajo, espera unirse o unida; quieta, con pruebas malas o que choca se dice", () => {
    const de = (r: Partial<Rama>) => cosasDe({ negocio: ALFA, propuestas: [], ramas: [rama(r)], temas: [], ahora: AHORA })[0];
    expect(de({})).toMatchObject({ clase: "rama", va: 0, freno: "", de: "Ana" });
    expect(de({ cuando: hace(20) }).freno).toBe("Quieta hace 20 días");
    expect(de({ estado: "espera", pruebas: "mal" })).toMatchObject({ va: 1, freno: "Sus pruebas fallan" });
    expect(de({ estado: "espera", choca: 1 }).freno).toBe("Choca con lo principal");
    expect(de({ estado: "unida", pruebas: "mal" })).toMatchObject({ va: 2, freno: "" });
    expect(de({ estado: "unida", cuando: hace(40) })).toBeUndefined();
    expect(de({ nombre: "dependabot/npm/x" })).toBeUndefined();
    expect(de({ estado: "cerrada" })).toBeUndefined();
    expect(de({ titulo: "", nombre: "tarea/sin-titulo" }).titulo).toBe("tarea/sin-titulo");
  });
});

describe("la pantalla", () => {
  async function escenario() {
    const deps = depsDePrueba();
    const ana = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const beto = (await deps.chat.crearAgente({ nombre: "Beto <b>", sistema: "beta", oficio: "programa" }, AHORA)).agente;
    await deps.chat.invitar(beto.id, ["alfa"], "Dueño", AHORA);
    const db = (deps as any).registro.db;
    const poner = (nombre: string, estado: string, responsable: string, titulo = "") => db.prepare("INSERT INTO ramas (sistema, nombre, sha, estado, responsable, responsable_por, titulo, cuando) VALUES ('alfa', ?, ?, ?, ?, 'dicho', ?, ?)").bind(nombre, "b".repeat(40), estado, responsable, titulo, hace(1)).run();
    await poner("tarea/arranque", "espera", "Ana", "El arranque avisa si falta algo");
    await poner("tarea/de-beto", "siguio", "Beto <b>");
    await poner("tarea/huerfana", "siguio", "");
    await deps.rondas.sumar({ agente: ana, sistema: "alfa", hora: "08:20", foco: "Lo pendiente de Alfa." });
    await deps.propuestas.proponer(ana, { clase: "permiso", titulo: "Que el menú abra rápido", pregunta: "¿Arreglo el menú y lo publico?", motivo: "Tarda el doble desde el último cambio.", efecto: "Lo arreglo y abre rápido.", vuelta: "facil" }, AHORA);
    const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
    const ver = async (ruta: string) => { const r = await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps); return { estado: r.status, texto: await r.text() }; };
    return { deps, db, ana, beto, ver, poner };
  }

  it("junta bajo cada agente lo que lleva en ese negocio, con su vía; al invitado lo marca; lo de nadie va aparte", async () => {
    const { ana, beto, ver } = await escenario();
    const { texto } = await ver("/recorrido?negocio=alfa");
    const de = (id: number) => new RegExp(`id="de-${id}"[\\s\\S]*?</section>`).exec(texto)![0];
    expect(de(ana.id)).toContain("El arranque avisa si falta algo");
    expect(de(ana.id)).toContain('aria-label="Paso 2 de 3: Espera unirse"');
    expect(de(ana.id)).toContain("Que el menú abra rápido");
    expect(de(ana.id)).toContain("Espera tu sí");
    expect(de(ana.id)).toContain("le toca aquí a las 8:20 a. m.");
    expect(de(beto.id)).toContain("· invitado");
    expect(de(beto.id)).toContain("tarea/de-beto");
    expect(texto).toContain("Beto &lt;b&gt;");
    expect(texto).not.toContain("Beto <b>");
    expect(/<h2>Sin responsable<\/h2>[\s\S]*?<\/section>/.exec(texto)![0]).toContain("tarea/huerfana");
    // Se cambia de negocio desde arriba, y el mapa lleva aquí.
    expect(texto).toContain('href="/recorrido?negocio=beta"');
    expect(texto).toMatch(/href="\/recorrido\?negocio=alfa" aria-current="true"/);
    expect((await ver("/mapa")).texto).toContain('href="/recorrido?negocio=alfa"');
  });

  it("un negocio sin nada lo dice; uno que no existe abre el primero; y muchas cosas no se cortan en silencio", async () => {
    const { ver, poner } = await escenario();
    expect((await ver("/recorrido?negocio=zeta")).texto).toContain("todavía no tiene agentes");
    expect((await ver("/recorrido?negocio=inventado")).estado).toBe(200);
    for (let i = 0; i < MAX_COSAS_POR_AGENTE + 5; i++) await poner(`tarea/muchas-${i}`, "siguio", "Ana");
    expect((await ver("/recorrido?negocio=alfa")).texto).toMatch(/Y \d+ más\. <a href="\/ramas\?sistema=alfa">/);
  });
});
