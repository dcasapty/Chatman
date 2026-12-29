/**
 * Etapa 4 de la auditoría: el estado «archivado». Recibe correcciones, sale en la búsqueda y no pide nada; un relevo resuelto
 * pasa a «archivado sin comprobar» solo después de mover lo SIN PROBAR a una tarea; cualquier agente lo reabre; nada se cierra
 * con una mención sin contestar; lo quieto de la persona dueña va al parte en un solo aviso. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { Alfred } from "../src/alfred";
import { DIAS_MENCION_VIVA } from "../src/menciones";
import { DIAS_PARA_ORDENAR } from "../src/alfred_casa";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const DUENA = { nombre: "Dueña", sistema: "", oficio: "dueno" as const };
const ANA = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const };
const BETO = { nombre: "Beto", sistema: "beta", oficio: "programa" as const };

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = ((await r.json()) as any).result;
  try { const j = JSON.parse(c.content[0].text); return { ...j, texto: j.no_se_hizo ?? "", esError: c.isError === true }; } catch { return { texto: c.content[0].text, esError: true }; }
}

async function casa() {
  const deps = depsDePrueba();
  const reloj = { ahora: AHORA };
  deps.ahora = () => reloj.ahora;
  const db = (deps as any).registro.db as D1Database;
  deps.alfred = new Alfred(db);
  await deps.registro.cargar(AHORA);
  await db.prepare("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, voz) VALUES ('ALFRED', 'alfa', 'programa', 'sin-llave:alfred', '', ?, '9999-12-31T00:00:00.000Z', '')").bind(AHORA.toISOString()).run();
  const ana = await deps.chat.crearAgente(ANA, AHORA);
  const beto = await deps.chat.crearAgente(BETO, AHORA);
  await deps.alfred.encender(true, "Dueña", AHORA);
  await deps.alfred.orden.ponerOrdenaSolo(true, "Dueña", AHORA);
  const casaDe = { ...deps, sistemas: deps.registro.activos };
  const pasan = (dias: number) => void (reloj.ahora = new Date(reloj.ahora.getTime() + dias * 86400000));
  const tema = async (titulo: string, quien: typeof ANA | typeof BETO | typeof DUENA = ANA, extra: Record<string, unknown> = {}) =>
    (await deps.chat.abrirHilo(quien, { tipo: "problema", titulo, texto: "Se corta al subir un adjunto grande, y no deja rastro.", ...extra } as any, reloj.ahora)).hilo.id;
  const ordenar = () => deps.alfred.ordenar(casaDe, reloj.ahora);
  const fila = async (id: number) => (await db.prepare("SELECT estado, archivo FROM hilos WHERE id = ?").bind(id).first<{ estado: string; archivo: string }>())!;
  const cookie = async () => (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const enviar = async (ruta: string, datos: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: await cookie(), Origin: BASE }, body: f }), deps);
  };
  const ver = async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: await cookie() } }), deps)).text();
  return { deps, db, reloj, ana, beto, pasan, tema, ordenar, fila, enviar, ver };
}

describe("el estado «archivado»", () => {
  it("Alfred archiva lo quieto; lo archivado recibe correcciones, sale en la búsqueda, no se toma y cualquier agente lo reabre", async () => {
    const m = await casa();
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(DIAS_PARA_ORDENAR);
    expect(await m.ordenar()).toMatchObject({ archivados: 1 });
    expect(await m.fila(id)).toEqual({ estado: "descartado", archivo: "archivado" });
    const visto = await usar(m.deps, m.beto.llave, "ver_hilo", { hilo: id });
    expect(visto.estado).toBe("archivado");
    // Una corrección entra sin abrirlo; trabajarlo, no.
    const corr = await usar(m.deps, m.beto.llave, "responder", { hilo: id, texto: "Corrección: el tope era 8 MB, no 10. Lo demás sigue igual." });
    expect(corr.esError, corr.texto).toBeFalsy();
    expect((await m.fila(id)).archivo).toBe("archivado");
    const toma = await usar(m.deps, m.beto.llave, "tomar_hilo", { hilo: id });
    expect(toma.esError).toBe(true);
    expect(toma.texto).toContain("reabrir_hilo");
    // En la búsqueda, con el filtro «archivado», lo reciente primero.
    const otro = await m.tema("otro problema de mod_adjuntos", ANA);
    await m.deps.chat.archivar(DUENA, otro, "Ya no hace falta.", m.reloj.ahora);
    const busca = await usar(m.deps, m.beto.llave, "leer_chat", { estado: "archivado", todo: true });
    expect(busca.hilos.map((x: any) => x.hilo).sort()).toEqual([id, otro]);
    // Alfred ya no pregunta por él.
    m.pasan(DIAS_PARA_ORDENAR);
    expect(await m.ordenar()).toMatchObject({ recordados: 0, propuestos: 0, archivados: 0 });
    // Beto (de otro negocio) lo vuelve a abrir.
    const abre = await usar(m.deps, m.beto.llave, "reabrir_hilo", { hilo: id, texto: "Sigue pasando con archivos de 9 MB." });
    expect(abre.esError, abre.texto).toBeFalsy();
    expect(await m.fila(id)).toEqual({ estado: "abierto", archivo: "" });
    // Lo comprobado o descartado por la persona dueña no lo reabre un agente.
    const tres = await m.tema("mod_adjuntos: tercer problema", ANA);
    await m.deps.chat.descartar(DUENA, tres, "No va.", m.reloj.ahora);
    const no = await usar(m.deps, m.beto.llave, "reabrir_hilo", { hilo: tres, texto: "Quiero volver a abrirlo porque sí." });
    expect(no.esError).toBe(true);
    expect(no.texto).toContain("solo lo archivado");
  });

  it("un relevo resuelto pasa a «archivado sin comprobar» solo tras mover lo SIN PROBAR a una tarea; nunca queda comprobado", async () => {
    const m = await casa();
    const id = await m.tema("Relevo de alfa: mod_adjuntos a medias", ANA, { tipo: "relevo", texto: "Rama alfa/adjuntos, commit abcdef1.\nSIN PROBAR: subir un archivo de más de 8 MB.\nSIN PROBAR: el aviso en el celular.\nLo demás pasa las pruebas." });
    await m.deps.chat.resolver(ANA, id, "Quedó en la rama.", "abcdef1", m.reloj.ahora);
    expect((await usar(m.deps, m.beto.llave, "comprobar_hilo", { hilo: id, funciona: true, texto: "Lo doy por bueno sin probarlo." })).esError).toBeFalsy();
    // Ese cierre lo deshacemos: el camino de Alfred es el que vale.
    await m.deps.chat.reabrir(DUENA, id, m.reloj.ahora);
    await m.deps.chat.resolver(ANA, id, "Quedó en la rama.", "abcdef1", m.reloj.ahora);
    m.pasan(DIAS_PARA_ORDENAR);
    expect(await m.ordenar()).toMatchObject({ propuestos: 1 });
    const [paso] = await m.deps.alfred.orden.propuestas();
    expect(paso.clase).toBe("cerrar");
    expect((await m.enviar("/alfred/orden", { id: String(paso.id), que: "si" })).status).toBe(303);
    expect(await m.fila(id)).toEqual({ estado: "descartado", archivo: "sin_comprobar" });
    const tareas = await m.deps.encargos.pendientes();
    expect(tareas).toHaveLength(1);
    expect(tareas[0].titulo).toContain(`relevo #${id}`);
    expect(tareas[0].pasos).toContain("subir un archivo de más de 8 MB");
    expect(tareas[0].pasos).toContain("el aviso en el celular");
    expect(await m.ver(`/chat/hilo?id=${id}`)).toContain("Archivado sin comprobar");
    // Cualquier agente lo reabre.
    expect((await usar(m.deps, m.beto.llave, "reabrir_hilo", { hilo: id, texto: "Lo del celular sigue sin probarse y falló." })).esError).toBeFalsy();
  });

  it("nada se cierra con una PREGUNTA sin contestar: frena a un agente, a la persona dueña solo se lo apunta, y una mención sin pregunta o vieja no frena", async () => {
    const m = await casa();
    const CARLA = { nombre: "Carla", sistema: "zeta", oficio: "programa" as const };
    const carla = await m.deps.chat.crearAgente(CARLA, AHORA);
    const id = await m.tema("mod_adjuntos: ¿quién lo mira?");
    await m.deps.chat.responder(ANA, id, "@Beto ¿esto te pasa en beta también?", m.reloj.ahora);
    await m.deps.chat.resolver(ANA, id, "Quedó.", "abcdef1", m.reloj.ahora);
    // Un tercero no lo cierra mientras Beto no conteste.
    const carlaComprueba = await usar(m.deps, carla.llave, "comprobar_hilo", { hilo: id, funciona: true, texto: "Lo probé en zeta y pasa." });
    expect(carlaComprueba.esError).toBe(true);
    expect(carlaComprueba.texto).toMatch(/pregunta sin contestar \(@Beto/);
    // Beto es el mencionado: al comprobar él mismo contesta, así que sí cierra.
    const comp = await usar(m.deps, m.beto.llave, "comprobar_hilo", { hilo: id, funciona: true, texto: "Lo probé en beta y pasa." });
    expect(comp.esError, comp.texto).toBeFalsy();
    // A la persona dueña no la frena: cierra, y el cierre apunta qué quedó sin contestar.
    const dos = await m.tema("mod_adjuntos: otra duda");
    await m.deps.chat.responder(ANA, dos, "@Beto ¿y en beta?", m.reloj.ahora);
    await m.deps.chat.descartar(DUENA, dos, "Ya no.", m.reloj.ahora);
    expect((await m.fila(dos)).estado).toBe("descartado");
    expect(await m.ver(`/chat/hilo?id=${dos}`)).toContain("Quedó una pregunta sin contestar");
    // Una mención SIN pregunta no frena a nadie (antes dejaba el tema sin poder cerrarse nunca).
    const tres = await m.tema("mod_adjuntos: gracias");
    await m.deps.chat.responder(ANA, tres, "Gracias @Beto por el aviso, no hace falta nada más.", m.reloj.ahora);
    await m.deps.chat.resolver(ANA, tres, "Quedó.", "abcdef1", m.reloj.ahora);
    expect((await usar(m.deps, carla.llave, "comprobar_hilo", { hilo: tres, funciona: true, texto: "Lo probé en zeta y pasa." })).esError, "sin pregunta").toBeFalsy();
    // Y una pregunta de hace más de 7 días tampoco: quien tenía que contestar no va a volver por ella.
    const cuatro = await m.tema("mod_adjuntos: pregunta vieja");
    await m.deps.chat.responder(ANA, cuatro, "@Beto ¿lo miras?", m.reloj.ahora);
    await m.deps.chat.resolver(ANA, cuatro, "Quedó.", "abcdef1", m.reloj.ahora);
    m.pasan(DIAS_MENCION_VIVA + 1);
    expect((await usar(m.deps, carla.llave, "comprobar_hilo", { hilo: cuatro, funciona: true, texto: "Lo probé en zeta y pasa." })).esError, "vieja").toBeFalsy();
  });

  it("Alfred no archiva un tema con una pregunta fresca en el aire; cuando la pregunta envejece sí, y la persona dueña siempre puede «Archivar»", async () => {
    const m = await casa();
    const id = await m.tema("mod_adjuntos se corta al subir");
    m.pasan(DIAS_PARA_ORDENAR - 2);
    await m.deps.chat.responder(ANA, id, "@Beto ¿lo miras tú?", m.reloj.ahora);
    // Alfred no vuelve a empezar la cuenta por una pregunta a otro: con el tema quieto intenta archivar, y la pregunta lo frena.
    m.pasan(2);
    expect(await m.ordenar()).toMatchObject({ archivados: 0 });
    expect((await m.fila(id)).estado).toBe("abierto");
    const pagina = await m.ver(`/chat/hilo?id=${id}`);
    expect(pagina).toContain('value="archivar"');
    // Otro tema igual, pero la pregunta ya tiene más de una semana: Alfred lo archiva (antes se quedaba intentando para siempre).
    const viejo = await m.tema("mod_adjuntos: el otro");
    await m.deps.chat.responder(ANA, viejo, "@Beto ¿y este?", m.reloj.ahora);
    m.pasan(Math.max(DIAS_PARA_ORDENAR, DIAS_MENCION_VIVA + 1));
    expect(await m.ordenar()).toMatchObject({ archivados: 2 });
    // A la persona dueña la pregunta en el aire no la frena: archiva, y queda apuntado.
    const tres = await m.tema("mod_adjuntos: el tercero");
    await m.deps.chat.responder(ANA, tres, "@Beto ¿lo miras tú?", m.reloj.ahora);
    expect((await m.enviar("/chat/accion", { hilo: String(tres), accion: "archivar", texto: "A la espera." })).status).toBe(303);
    expect(await m.fila(tres)).toEqual({ estado: "descartado", archivo: "archivado" });
    expect(await m.ver(`/chat/hilo?id=${tres}`)).toContain("Quedó una pregunta sin contestar");
    expect(await m.ver("/temas?estado=archivado")).toContain("mod_adjuntos se corta al subir");
  });
});
