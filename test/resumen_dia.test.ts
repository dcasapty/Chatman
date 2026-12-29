/**
 * Etapa 5 de la auditoría: el resumen diario para la persona dueña, armado por el código: qué se cerró, qué espera por ella,
 * qué se atascó y qué agente no pudo conectarse. Sale como aviso una vez al día y tiene su pantalla. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { Alfred } from "../src/alfred";
import { DIAS_QUIETO } from "../src/alfred_casa";
import { atender, type Deps } from "../src/handler";
import { armarResumen, lineaDelResumen, textoDelResumen, TOPE_DEL_RESUMEN } from "../src/resumen_dia";
import { revisarAvisos } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const DUENA = { nombre: "Dueña", sistema: "", oficio: "dueno" as const };
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const };
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" as const };
/** Las 7 de la noche de Panamá: la hora del parte y del resumen. */
const NOCHE = new Date("2026-12-22T00:30:00Z");

async function casa() {
  const deps = depsDePrueba();
  const reloj = { ahora: AHORA };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db as D1Database;
  deps.alfred = new Alfred(db);
  await deps.registro.cargar(AHORA);
  const ana = await deps.chat.crearAgente(ANA, AHORA);
  const beto = await deps.chat.crearAgente(BETO, AHORA);
  const pasan = (dias: number) => void (reloj.ahora = new Date(reloj.ahora.getTime() + dias * 86400000));
  const tema = async (titulo: string, quien: typeof ANA | typeof DUENA = ANA, extra: Record<string, unknown> = {}) =>
    (await deps.chat.abrirHilo(quien, { tipo: "problema", titulo, texto: "Se corta al subir un adjunto grande, y no deja rastro.", ...extra } as any, reloj.ahora)).hilo.id;
  const cookie = async () => (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: await cookie() } }), deps);
  const resumen = () => armarResumen({ ...deps, orden: deps.alfred.orden }, reloj.ahora);
  return { deps, db, reloj, ana, beto, pasan, tema, ver, resumen };
}

describe("el resumen del día", () => {
  it("dice qué se cerró, qué espera por la persona dueña, qué se atascó y qué agente no pudo conectarse", async () => {
    const m = await casa();
    // Quieto de la persona dueña: ningún agente lo toma, así que espera por ella.
    const quieto = await m.tema("¿Dejamos mod_adjuntos como está?", DUENA);
    // Resuelto sin que nadie lo compruebe.
    const resuelto = await m.tema("mod_adjuntos: el tope de 8 MB");
    await m.deps.chat.resolver(ANA, resuelto, "Quedó en la rama.", "abcdef1", m.reloj.ahora);
    // Una propuesta sin decidir y una tarea para ella.
    const prop = await m.deps.propuestas.proponer(ANA, { clase: "chatman", titulo: "Que el chat avise cuando falta la migración", pregunta: "¿Agrego el aviso al chat?", motivo: "Hoy el arranque se detiene sin decir por qué.", efecto: "Lo programo hoy.", vuelta: "facil", negocio: "chatman" }, m.reloj.ahora);
    await m.deps.encargos.pedir(ANA, { titulo: "Renovar la llave de alfa", pasos: "Entrar al panel de alfa y pegar la llave nueva en Ajustes." }, m.reloj.ahora);
    // Un agente que Chatman llamó y no arrancó.
    await m.db.prepare("INSERT INTO despertadores (agente_id, tarea, llave, pista, creado, ultimo, estado, detalle) VALUES (?, 'trig_1', 'x', 'abcd', ?, ?, 'fallo', 'Claude no pudo arrancarlo ahora (respondió 500).')").bind(m.beto.agente.id, m.reloj.ahora.toISOString(), m.reloj.ahora.toISOString()).run();
    m.pasan(DIAS_QUIETO);
    // Hoy se cerró uno.
    const cerrado = await m.tema("mod_adjuntos: el aviso en el celular");
    await m.deps.chat.archivar(DUENA, cerrado, "Ya no hace falta.", m.reloj.ahora);
    // El despertador falló hoy también.
    await m.db.prepare("UPDATE despertadores SET ultimo = ? WHERE agente_id = ?").bind(m.reloj.ahora.toISOString(), m.beto.agente.id).run();

    const r = await m.resumen();
    expect(r.cerrados).toEqual([{ hilo: cerrado, titulo: "mod_adjuntos: el aviso en el celular", como: "archivado" }]);
    expect(r.esperan.propuestas.map((p) => p.id)).toEqual([prop.propuesta.id]);
    expect(r.esperan.tareas.map((t) => t.titulo)).toEqual(["Renovar la llave de alfa"]);
    expect(r.esperan.temas.map((t) => t.hilo)).toEqual([quieto]);
    expect(r.atascados.sinComprobar.map((h) => h.hilo)).toEqual([resuelto]);
    expect(r.sinConectar).toEqual([{ agente: "Beto", detalle: "Claude no pudo arrancarlo ahora (respondió 500).", cuando: m.reloj.ahora.toISOString() }]);

    const texto = textoDelResumen(r);
    expect(texto.length).toBeLessThanOrEqual(TOPE_DEL_RESUMEN);
    expect(texto).toContain(`#tema${cerrado}`);
    expect(texto).toContain("Beto");
    expect(texto).toMatch(/Se cerró:.*\nEspera por ti:.*\nAtascado:.*\nNo pudo conectarse:/);
    expect(lineaDelResumen(r)).toBe("1 tema cerrado · 3 cosas esperan por ti · 1 atascado · 1 agente sin poder conectarse.");

    // La pantalla.
    const pagina = await m.ver("/resumen");
    expect(pagina.status).toBe(200);
    const cuerpo = await pagina.text();
    expect(cuerpo).toContain("Resumen del día");
    expect(cuerpo).toContain("Renovar la llave de alfa");
    expect(cuerpo).toContain("Beto");
  });

  it("con todo tranquilo lo dice en las cuatro partes, y un resumen con muchas cosas no pasa del tope", async () => {
    const m = await casa();
    const vacio = textoDelResumen(await m.resumen());
    expect(vacio).toContain("Se cerró: nada hoy.");
    expect(vacio).toContain("Espera por ti: nada.");
    expect(vacio).toContain("Atascado: nada.");
    expect(vacio).toContain("No pudo conectarse: ningún agente.");
    for (let i = 0; i < 12; i++) await m.deps.chat.archivar(DUENA, await m.tema(`Tema ${i} con un título bien largo sobre mod_adjuntos y el tope de subida que se repite muchas veces ${i}`), "Ya no.", m.reloj.ahora);
    const r = await m.resumen();
    expect(r.cerrados).toHaveLength(12);
    const texto = textoDelResumen(r);
    expect(texto.length).toBeLessThanOrEqual(TOPE_DEL_RESUMEN);
    expect(texto).toContain("y 8 más");
    // Las cuentas son las de verdad aunque se enseñen menos nombres: con 3 propuestas, 5 tareas y 9 temas, antes decía «2, 2, 2».
    for (let i = 0; i < 9; i++) {
      if (i < 3) await m.deps.propuestas.proponer(ANA, { clase: "chatman", titulo: `Que el chat avise cuando falta la migración número ${i} de la lista larga`, pregunta: "¿Agrego el aviso al chat?", motivo: "Hoy el arranque se detiene sin decir por qué.", efecto: "Lo programo hoy.", vuelta: "facil", negocio: "chatman" }, m.reloj.ahora);
      if (i < 5) await m.deps.encargos.pedir(ANA, { titulo: `Renovar la llave de alfa en el panel número ${i}`, pasos: "Entrar al panel de alfa y pegar la llave nueva en Ajustes." }, m.reloj.ahora);
      await m.tema(`¿Dejamos mod_adjuntos como está en el módulo número ${i} de la lista?`, DUENA);
    }
    m.pasan(DIAS_QUIETO); // los temas de la persona dueña cuentan como quietos a los tres días
    const largo = textoDelResumen(await m.resumen());
    expect(largo.length).toBeLessThanOrEqual(TOPE_DEL_RESUMEN);
    expect(largo).toContain("3 propuesta(s)");
    expect(largo).toContain("5 tarea(s)");
    expect(largo).toContain("9 tema(s)");
    expect(largo).toMatch(/tarea\(s\) tuya\(s\) \([^)]*; y \d+ más\)/);
  });

  it("sale como aviso una sola vez al día, a la hora del parte, y no de día", async () => {
    const m = await casa();
    const avisos = async () => (await m.deps.avisos.ultimos()).filter((a) => a.clase === "resumen");
    await revisarAvisos(m.deps, "");
    expect(await avisos()).toHaveLength(0);
    m.reloj.ahora = NOCHE;
    await revisarAvisos(m.deps, "");
    await revisarAvisos(m.deps, "");
    const [uno, ...mas] = await avisos();
    expect(mas).toHaveLength(0);
    expect(uno.ruta).toBe("/resumen");
    expect(uno.texto).toContain("esperan por ti");
    // Una pasada rápida (tras la llamada de un agente) no lo arma.
    m.reloj.ahora = new Date(NOCHE.getTime() + 86400000);
    await revisarAvisos(m.deps, "", true);
    expect(await avisos()).toHaveLength(1);
  });
});
