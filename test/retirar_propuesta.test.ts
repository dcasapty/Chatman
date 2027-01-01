/**
 * Revisión de la auditoría (2026-12-28), pedido de la persona dueña: un agente retira su propia propuesta mientras siga sin
 * decidir, y ella, al decir que no (o después), escribe con sus palabras qué propone en su lugar; el agente lo lee en la
 * decisión. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { fraseDeDecision } from "../src/propuestas";
import { ULTIMAS_HERRAMIENTAS } from "../src/mcp/turno";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PIDE = { clase: "chatman", titulo: "Que el chat avise cuando falta la migración", pregunta: "¿Agrego el aviso al chat y lo publico?", motivo: "Hoy el arranque se detiene sin decir por qué y hay que leer el registro entero.", si_dice_que_si: "Lo programo hoy y el aviso sale en el chat.", se_puede_deshacer: "facil", alcance: "produccion", negocio: "chatman" };

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  try { const j = JSON.parse(result.content[0].text); return { ...j, texto: j.no_se_hizo ?? "", esError: result.isError }; } catch { return { texto: result.content[0].text, esError: result.isError }; }
}

async function armar() {
  const deps = depsDePrueba();
  deps.ahora = () => AHORA;
  const db = (deps as any).registro.db;
  await db.prepare("INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso) VALUES ('chatman', 'Chatman', '', '2026-01-01', 'cuenta/chatman', 'otro', 5)").run();
  await deps.registro.cargar(AHORA);
  deps.sistemas = deps.registro.activos;
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
  const enviar = async (ruta: string, datos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  return { deps, ana, beto, ver, enviar };
}

describe("retirar una propuesta y la nota de la persona dueña", () => {
  it("el agente retira la suya sin decidir; la de otro y la ya contestada, no", async () => {
    const { deps, ana, beto, ver } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    expect(mia.esError, mia.texto).toBeFalsy();
    const otra = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: "Otra cosa distinta que sí sigue" });
    expect(otra.esError, otra.texto).toBeFalsy();
    // La herramienta se anuncia como la última: así los agentes con la lista vieja saben que les falta.
    expect(ULTIMAS_HERRAMIENTAS[0]).toBe("retirar_propuesta");
    // Beto no retira lo de Ana.
    const ajena = await usar(deps, beto.llave, "retirar_propuesta", { propuesta: mia.propuesta, motivo: "Ya está hecho en el PR 44." });
    expect(ajena.esError).toBe(true);
    expect(ajena.texto).toContain("solo quien la hizo");
    // Sin motivo no se retira.
    const sinMotivo = await usar(deps, ana.llave, "retirar_propuesta", { propuesta: mia.propuesta, motivo: "ya" });
    expect(sinMotivo.esError).toBe(true);
    // Ana sí.
    const r = await usar(deps, ana.llave, "retirar_propuesta", { propuesta: mia.propuesta, motivo: "Ya está en vivo con el PR 44 (commit bd0d4e0)." });
    expect(r.esError, r.texto).toBeFalsy();
    expect(r.retirada).toBe(true);
    expect(r.decision).toContain("RETIRADA");
    expect(r.decision).toContain("PR 44");
    // Ya no le sale a la persona dueña, ni en Inicio ni en Propuestas; en las terminadas se ve que la retiró.
    expect(await deps.propuestas.enEspera(AHORA)).toHaveLength(1);
    const inicio = await (await ver("/")).text();
    expect(inicio).toContain("1 cosa por aprobar");
    const terminadas = await (await ver("/propuestas?ver=decididas")).text();
    expect(terminadas).toContain("El agente la retiró");
    expect(terminadas).toContain("Ya está en vivo con el PR 44");
    expect(terminadas).not.toContain("Cambiar mi respuesta");
    // Libera el cupo: caben tres nuevas otra vez.
    for (let i = 0; i < 2; i++) {
      const n = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: `Cosa nueva número ${i}` });
      expect(n.esError, n.texto).toBeFalsy();
    }
    // Repetirla no la vuelve a retirar, y el estado dice que está retirada.
    const otraVez = await usar(deps, ana.llave, "retirar_propuesta", { propuesta: mia.propuesta, motivo: "Ya está en vivo con el PR 44 (commit bd0d4e0)." });
    expect(otraVez.esError).toBe(true);
    expect(otraVez.texto).toContain("ya estaba retirada");
    const estado = (await (await ver(`/propuestas/estado?id=${mia.propuesta}`)).json()) as any;
    expect(estado.estado).toBe("retirada");
    // Una con SÍ no se retira: se cuenta con informar_resultado.
    await deps.propuestas.decidir("Mida", otra.propuesta, "si", AHORA);
    const conSi = await usar(deps, ana.llave, "retirar_propuesta", { propuesta: otra.propuesta, motivo: "Mejor la quito porque ya no hace falta." });
    expect(conSi.esError).toBe(true);
    expect(conSi.texto).toContain("informar_resultado");
    // Y no le sale a nadie como decisión por leer.
    const decisiones = await usar(deps, beto.llave, "ver_decisiones", {});
    const retirada = decisiones.propuestas.find((p: any) => p.propuesta === mia.propuesta);
    expect(retirada.decision).toContain("RETIRADA");
  });

  it("el no de la persona dueña lleva lo que propone en su lugar, y el agente lo lee", async () => {
    const { deps, ana, ver, enviar } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    const pagina = await (await ver("/propuestas")).text();
    // Sí, No u Otro y nada más. La caja es de varios renglones: en una de un renglón, el «Ir» del teclado mandaba un «Sí».
    for (const que of ["si", "no", "otro"]) expect(pagina).toContain(`name="que" value="${que}"`);
    expect(pagina).not.toContain('value="despues"');
    expect(pagina).toMatch(/<textarea name="nota"/);
    expect(pagina).not.toMatch(/<input[^>]*name="nota"/);
    const r = await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "no", vista: "espera", nota: "Mejor que el aviso salga en el parte de Alfred, no en el chat." });
    expect(r.status).toBe(303);
    const p = (await deps.propuestas.una(mia.propuesta))!;
    expect(p.estado).toBe("no");
    expect(p.nota_dueno).toBe("Mejor que el aviso salga en el parte de Alfred, no en el chat.");
    const frase = fraseDeDecision(p);
    expect(frase).toContain("NO ·");
    expect(frase).toContain("Lo que propone en su lugar");
    expect(frase).toContain("parte de Alfred");
    // El agente lo ve en ver_decisiones y en su turno.
    const una = await usar(deps, ana.llave, "ver_decisiones", { propuesta: mia.propuesta });
    expect(una.decision).toContain("parte de Alfred");
    // Y en la página de terminadas se lee.
    const terminadas = await (await ver("/propuestas?ver=decididas")).text();
    expect(terminadas).toContain("Lo que propones en su lugar");
    expect(terminadas).toContain("parte de Alfred");
    // Un sí sin nota no inventa nada.
    const otra = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: "Otra cosa distinta que sí sigue" });
    await enviar("/propuestas/decidir", { id: String(otra.propuesta), que: "si", vista: "espera" });
    expect(fraseDeDecision((await deps.propuestas.una(otra.propuesta))!)).not.toContain("en su lugar");
  });

  it("la nota escrita junto a un sí le llega al agente al tomar la propuesta", async () => {
    const { deps, ana, ver, enviar } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "si", vista: "espera", nota: "Sí, pero que no salga de noche." });
    for (const herramienta of ["ver_decisiones", "tomar_propuesta"]) {
      const r = await usar(deps, ana.llave, herramienta, { propuesta: mia.propuesta });
      expect(r.decision, herramienta).toContain("SÍ ·");
      expect(r.decision, herramienta).toContain("Junto al sí escribió: «Sí, pero que no salga de noche.»");
      expect(r.decision, herramienta).not.toContain("en su lugar");
    }
    const pagina = await (await ver("/propuestas?ver=camino")).text();
    expect(pagina).toContain("Tu nota junto al sí");
  });

  it("si cambia de «sí» a «no» y escribe una nota, el agente también la lee", async () => {
    const { deps, ana, enviar } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "si", vista: "espera" });
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "no", vista: "si", nota: "Mejor en el parte de Alfred." });
    const r = await usar(deps, ana.llave, "ver_decisiones", { propuesta: mia.propuesta });
    expect(r.decision).toContain("cambió de opinión");
    expect(r.decision).toContain("«Mejor en el parte de Alfred.»");
  });

  it("al agente se le recuerda una vez al día quitar lo que ya le contestaron en su sesión", async () => {
    const { deps, ana } = await armar();
    const p = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    expect(p.que_sigue).toContain("retirar_propuesta");
    const repaso = (t: any) => t.haz_ahora.filter((x: any) => x.haz.includes("retirar_propuesta"));
    const primera = await usar(deps, ana.llave, "mi_turno");
    expect(repaso(primera)).toHaveLength(1);
    expect(repaso(primera)[0].haz).toContain(`#${p.propuesta}`);
    // En las demás visitas no insiste, pero la lista lo sigue diciendo.
    const segunda = await usar(deps, ana.llave, "mi_turno");
    expect(repaso(segunda)).toHaveLength(0);
    expect(segunda.si_ya_te_contesto).toContain("retirar_propuesta");
    // Si quiere contar como hecha una que no tiene respuesta, se le dice la salida.
    const r = await usar(deps, ana.llave, "informar_resultado", { propuesta: p.propuesta, salio: "bien", resultado: "Ya quedó: me lo dijo en mi sesión y está probado." });
    expect(r.esError).toBe(true);
    expect(r.texto).toContain("quítala con retirar_propuesta");
  });

  it("«Otro»: contesta con sus palabras, el agente las lee, lo puede cumplir o proponer de nuevo", async () => {
    const { deps, ana, ver, enviar } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    // Vacío no se guarda.
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "otro", vista: "espera", nota: "  " });
    expect((await deps.propuestas.una(mia.propuesta))!.estado).toBe("espera");
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "otro", vista: "espera", nota: "Hazlo, pero primero enséñame cómo se ve." });
    const turno = await usar(deps, ana.llave, "mi_turno");
    const dicho = JSON.stringify(turno.decidio_la_persona_duena);
    expect(dicho).toContain("OTRO ·");
    expect(dicho).toContain("primero enséñame cómo se ve");
    expect(dicho).toContain("no lo supongas");
    // Ya no espera en el teléfono, y queda con sus palabras en la lista.
    expect(await (await ver("/")).text()).not.toContain("cosa por aprobar");
    const lista = await (await ver("/propuestas?ver=decididas")).text();
    expect(lista).toContain("Contestaste otra cosa");
    expect(lista).toContain("Tu respuesta");
    // Con el mismo título se puede volver a proponer ya cambiado: «otro» no cierra el tema.
    const nueva = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, motivo: "Ya con la captura que pediste antes de publicar." });
    expect(nueva.guardada, nueva.texto).toBe(true);
    // Y si lo que escribió era un sí con condición, se puede tomar.
    expect((await usar(deps, ana.llave, "tomar_propuesta", { propuesta: mia.propuesta })).esError).toBeFalsy();
  });

  it("un «Otro» que solo pregunta no se confunde con un permiso ni se olvida", async () => {
    const { deps, ana, enviar } = await armar();
    const mia = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, alcance: "produccion", negocio: "chatman" });
    expect(mia.esError, mia.texto).toBeFalsy();
    await enviar("/propuestas/decidir", { id: String(mia.propuesta), que: "otro", vista: "espera", nota: "¿Y eso cuánto cuesta?" });
    const pasos = (t: any) => t.haz_ahora.filter((x: any) => x.haz.includes("con «Otro»"));
    // Sale en cada visita, no solo en la primera, y nunca como «ya aprobó».
    for (const vez of [1, 2, 3]) {
      const t = await usar(deps, ana.llave, "mi_turno");
      expect(pasos(t), `visita ${vez}`).toHaveLength(1);
      expect(pasos(t)[0].haz).toContain("cuánto cuesta");
      expect(JSON.stringify(t.haz_ahora)).not.toContain("ya aprobó la propuesta");
    }
    const tomada = await usar(deps, ana.llave, "tomar_propuesta", { propuesta: mia.propuesta });
    expect(tomada.que_sigue).toContain("no con un Sí");
    expect(tomada.que_sigue).not.toContain("Hazla hasta donde dice");
    // En Chatman el servidor no deja darla por publicada, aunque el agente lea mal.
    const bien = await usar(deps, ana.llave, "informar_resultado", { propuesta: mia.propuesta, salio: "bien", resultado: "Quedó publicado en vivo y comprobado.", clave: tomada.clave, cambio: "PR 99", commit: "abcdef1" });
    expect(bien.esError).toBe(true);
    expect(bien.texto).toContain("no con un Sí");
    const mal = await usar(deps, ana.llave, "informar_resultado", { propuesta: mia.propuesta, salio: "mal", resultado: "Ella preguntó el costo antes de decidir.", clave: tomada.clave });
    expect(mal.que_sigue).not.toContain("El permiso sigue en pie");
    // Se va al proponerla de nuevo ya contestada.
    expect((await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, alcance: "produccion", negocio: "chatman" })).guardada).toBe(true);
    expect(pasos(await usar(deps, ana.llave, "mi_turno"))).toHaveLength(0);
  });

  it("un «Otro» ya atendido se quita; uno con un sí con condición en su propio negocio se puede cumplir", async () => {
    const { deps, ana, enviar } = await armar();
    const una = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, clase: "permiso", negocio: "alfa" });
    await enviar("/propuestas/decidir", { id: String(una.propuesta), que: "otro", vista: "espera", nota: "Ya no hace falta, gracias." });
    const quitada = await usar(deps, ana.llave, "retirar_propuesta", { propuesta: una.propuesta, motivo: "Ella dijo que ya no hace falta." });
    expect(quitada.esError, quitada.texto).toBeFalsy();
    const dos = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, clase: "permiso", negocio: "alfa", titulo: "Otra cosa distinta que sí sigue" });
    await enviar("/propuestas/decidir", { id: String(dos.propuesta), que: "otro", vista: "espera", nota: "Sí, pero de noche." });
    const t = await usar(deps, ana.llave, "tomar_propuesta", { propuesta: dos.propuesta });
    const r = await usar(deps, ana.llave, "informar_resultado", { propuesta: dos.propuesta, salio: "bien", resultado: "Quedó hecho de noche, como pidió.", clave: t.clave });
    expect(r.esError, r.texto).toBeFalsy();
  });
});
