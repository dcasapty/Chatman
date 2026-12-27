/**
 * Tercera tanda de la auditoría del chat (2026-12-27): el tope de mensajes seguidos en el chat de una sala, la pausa dicha en `mi_turno`,
 * los argumentos que se perdían en `usar_herramienta`, los avisos al teléfono (lo de otra persona sí, lo ya leído no) y un tema más largo
 * que su pantalla. Todos los nombres son inventados.
 */
import { describe, expect, it } from "vitest";
import { atender, revisarAvisos, type Deps } from "../src/handler";
import { MENSAJES_DE_UN_TEMA } from "../src/pantallas";
import { baseDePrueba } from "./d1";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const en = (deps: Deps, minutos: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + minutos * 60000) });

async function pedir(deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<{ dato: any; error: boolean }> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { dato: JSON.parse(result.content[0].text), error: result.isError };
}
const usar = async (deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<any> => (await pedir(deps, llave, name, args)).dato;

async function dos(cambios: Partial<Deps> = {}, cruda = baseDePrueba()) {
  const buzon: string[] = [];
  const deps = depsDePrueba({ avisador: async (texto) => void buzon.push(texto), ...cambios }, cruda);
  const ana = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
  const beto = (await deps.chat.crearAgente({ nombre: "Beto de Beta", sistema: "beta", oficio: "programa" }, AHORA)).llave;
  return { deps, ana, beto, buzon, cruda };
}

describe("el tope de mensajes seguidos", () => {
  it("no frena el chat de una sala: un agente solo puede contar su avance y dejar su cierre", async () => {
    const { deps, ana } = await dos();
    for (let i = 1; i <= 4; i++) {
      const r = await pedir(en(deps, i * 5), ana, "decir", { texto: `Avance ${i} de mod_adjuntos: quedó probado el paso ${i} en local.` });
      expect(r.error, JSON.stringify(r.dato)).toBe(false);
    }
    const cierre = await pedir(en(deps, 30), ana, "cerrar_el_dia", { hice: "Dejé mod_adjuntos subiendo archivos grandes en local.", aprendi: "El corte venía del tope del depósito, no del módulo.", te_contesto: "A nadie por ahora: nadie más pasó hoy." });
    expect(cierre.error, JSON.stringify(cierre.dato)).toBe(false);
  });

  it("sigue frenando en un tema: ahí sí toca esperar a que conteste otro", async () => {
    const { deps, ana, beto } = await dos();
    const { hilo } = await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." });
    for (let i = 1; i <= 3; i++) expect((await pedir(en(deps, i * 5), ana, "responder", { hilo, texto: `Respuesta ${i}: prueba con el tope del depósito en ${i}0 MB.` })).error).toBe(false);
    const cuarta = await pedir(en(deps, 20), ana, "responder", { hilo, texto: "Otra más, sin que nadie haya contestado todavía." });
    expect(cuarta.error).toBe(true);
    expect(cuarta.dato.no_se_hizo).toContain("3 mensajes seguidos");
  });
});

describe("mi_turno con la escritura en pausa", () => {
  it("lo dice antes de dar los pasos, y deja de decirlo al reanudar", async () => {
    const { deps, ana, beto } = await dos();
    await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." });
    await deps.chat.ponerPausa(true, AHORA);
    const turno = await usar(deps, ana, "mi_turno", {});
    expect(turno.escritura_en_pausa).toContain("solo puedes LEER");
    expect(turno.que_sigue).toContain("en pausa");
    expect(Object.keys(turno).indexOf("escritura_en_pausa")).toBeLessThan(Object.keys(turno).indexOf("haz_ahora"));
    await deps.chat.ponerPausa(false, AHORA);
    expect((await usar(deps, ana, "mi_turno", {})).escritura_en_pausa).toBeUndefined();
  });
});

describe("usar_herramienta no pierde los argumentos", () => {
  const TEMA = { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." };

  it("los acepta como objeto, como texto JSON y sueltos junto al nombre", async () => {
    const { deps, ana, beto } = await dos();
    const { hilo } = await usar(deps, beto, "abrir_hilo", TEMA);
    for (const args of [{ nombre: "ver_hilo", argumentos: { hilo } }, { nombre: "ver_hilo", argumentos: JSON.stringify({ hilo }) }, { nombre: "ver_hilo", hilo }]) {
      const r = await pedir(deps, ana, "usar_herramienta", args);
      expect(r.error, JSON.stringify(args)).toBe(false);
      expect(JSON.stringify(r.dato)).toContain("cómo se sube un archivo grande");
    }
  });

  it("un texto que no es un objeto se rechaza diciendo la forma correcta, sin llamar a la herramienta", async () => {
    const { deps, ana } = await dos();
    for (const argumentos of ["hilo 12", "[1, 2]", 7]) {
      const r = await pedir(deps, ana, "usar_herramienta", { nombre: "ver_hilo", argumentos });
      expect(r.error).toBe(true);
      expect(r.dato.no_se_hizo).toContain("tiene que ser un objeto");
    }
  });
});

describe("los avisos de mensajes nuevos al teléfono", () => {
  const SARA = { nombre: "Sara", sistema: "", oficio: "dueno" } as const;
  const DUENA = { nombre: "Dueño", sistema: "", oficio: "dueno" } as const;

  it("lo que escribe otra persona del panel sí avisa; lo que escribe quien es dueño, no", async () => {
    const { deps, buzon } = await dos();
    await deps.chat.decir(DUENA, { sala: "todos", texto: "Buenos días a todos, hoy se revisa mod_adjuntos." }, AHORA);
    await revisarAvisos(deps, BASE);
    expect(buzon.filter((t) => t.includes("Mensajes nuevos"))).toHaveLength(0);
    await deps.usuarios.invitar({ correo: "sara@chatman.example", nombre: "Sara", rol: "supervisor" }, AHORA);
    await deps.chat.decir(SARA, { sala: "todos", texto: "Ya revisé mod_adjuntos en la tienda de prueba y sube bien." }, AHORA);
    await revisarAvisos(deps, BASE);
    expect(buzon.filter((t) => t.includes("Mensajes nuevos") && t.includes("Sara"))).toHaveLength(1);
  });

  it("lo que quien es dueño ya leyó en el panel no suena; lo que llega después, sí", async () => {
    const { deps, ana, buzon } = await dos();
    const nuevos = () => buzon.filter((t) => t.includes("Mensajes nuevos")).length;
    // El primero avisa al momento. El segundo llega enseguida y se junta para el aviso siguiente.
    await usar(deps, ana, "decir", { texto: "Avance de mod_adjuntos: quedó probado en local el archivo grande." });
    expect(nuevos()).toBe(1);
    const dos_ = await usar(en(deps, 1), ana, "decir", { texto: "Segundo avance de mod_adjuntos: ya sube también desde el celular." });
    expect(nuevos()).toBe(1);
    // Mientras tanto la persona dueña lo lee en el panel: cuando toca el aviso siguiente, ya no hay nada que avisar.
    await deps.leido.marcar(0, "", dos_.mensaje, new Date(AHORA.getTime() + 2 * 60000));
    await revisarAvisos(en(deps, 30), BASE);
    expect(nuevos()).toBe(1);
    await usar(en(deps, 40), ana, "decir", { texto: "Tercer avance de mod_adjuntos: falta probarlo con dos archivos a la vez." });
    await revisarAvisos(en(deps, 41), BASE);
    expect(nuevos()).toBe(2);
  });

  it("sin ninguna marca de lectura, todo cuenta como nuevo", async () => {
    const { deps, ana, buzon } = await dos();
    await usar(deps, ana, "decir", { texto: "Avance de mod_adjuntos: quedó probado en local el archivo grande." });
    await revisarAvisos(deps, BASE);
    expect(buzon.filter((t) => t.includes("Mensajes nuevos"))).toHaveLength(1);
  });
});

describe("un tema más largo que su pantalla", () => {
  async function largo() {
    const e = await dos();
    const { hilo } = await usar(e.deps, e.beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." });
    const total = MENSAJES_DE_UN_TEMA + 50;
    for (let i = 2; i <= total; i++)
      await e.cruda.prepare("INSERT INTO mensajes (hilo, autor, autor_sistema, autor_oficio, cuando, texto) VALUES (?, ?, 'alfa', 'programa', ?, ?)").bind(hilo, i % 2 ? "Ana de Alfa" : "Beto de Beta", AHORA.toISOString(), `Mensaje número ${i} del tema largo.`).run();
    // Otro juego de piezas sobre la misma base: no recuerda nada de antes de lo que se escribió a mano.
    const deps = depsDePrueba({}, e.cruda);
    const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const galleta = entrada.headers.get("Set-Cookie")!.split(";")[0];
    const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: galleta } }), deps)).text();
    return { hilo, total, ver };
  }

  it("abre con el primero y los últimos, y dice cuántos son y cómo leer el resto", async () => {
    const { hilo, total, ver } = await largo();
    const pagina = await ver(`/chat/hilo?id=${hilo}`);
    expect(pagina).toContain("se corta a la mitad del envío");
    expect(pagina).toContain(`Mensaje número ${total} del tema largo.`);
    expect(pagina).not.toContain("Mensaje número 20 del tema largo.");
    expect(pagina).toContain(`Este tema tiene ${total} mensajes`);
    expect(pagina).toContain("inicio=1");
    expect(pagina).toContain("data-vivo");
  });

  it("desde el principio trae los primeros, lo dice, y no hace de chat en vivo", async () => {
    const { hilo, total, ver } = await largo();
    const pagina = await ver(`/chat/hilo?id=${hilo}&inicio=1`);
    expect(pagina).toContain("Mensaje número 20 del tema largo.");
    expect(pagina).not.toContain(`Mensaje número ${total} del tema largo.`);
    expect(pagina).toContain(`Hasta aquí los primeros ${MENSAJES_DE_UN_TEMA} de ${total} mensajes`);
    expect(pagina).toContain("Ir a lo último");
    expect(pagina).not.toContain("data-vivo>");
  });

  it("un tema corto se ve igual que siempre, sin avisos de más", async () => {
    const { deps, beto } = await dos();
    const { hilo } = await usar(deps, beto, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: cómo se sube un archivo grande", texto: "Probé con mod_adjuntos y se corta a la mitad del envío." });
    const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
    const pagina = await (await atender(new Request(`${BASE}/chat/hilo?id=${hilo}`, { headers: { Cookie: entrada.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
    expect(pagina).toContain("se corta a la mitad del envío");
    expect(pagina).not.toContain("Este tema tiene");
  });
});
