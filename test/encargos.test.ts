/** «Tus tareas»: lo que la persona dueña tiene que hacer con sus manos. La deja un agente, la marca ella, la comprueba el agente. */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { MAX_ENCARGOS_POR_AGENTE } from "../src/encargos";
import { revisarAvisos } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
type D = ReturnType<typeof depsDePrueba>;
async function usar(deps: D, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), ...(result.isError ? { esError: true } : {}) };
}
async function escenario() {
  const deps = depsDePrueba({ ahora: () => AHORA });
  const crear = async (nombre: string, sistema: string, oficio = "programa") => deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA);
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const cookie = entrada.headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = (ruta: string, c: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(c)) f.append(k, v);
    return atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  const [ana, beto, lia] = [await crear("Ana", "alfa"), await crear("Beto", "beta"), await crear("Lía", "beta", "lee")];
  return { deps, ana, beto, lia, ver, enviar };
}
const TAREA = {
  titulo: "Apuntar los repositorios en la tarea de la tarde",
  pasos: "1. Abre la tarea de la tarde y toca Editar.\n2. En Repositorio agrega mod_adjuntos.\n3. Toca Guardar.",
  enlace: "https://example.com/tareas",
};

describe("un agente le deja una tarea a la persona dueña", () => {
  it("le sale en Inicio y en Tus tareas, con los pasos uno por uno, el enlace y de quién es la cuenta", async () => {
    const { deps, ana, ver } = await escenario();
    const r = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    expect(r.guardado).toBe(true);
    const inicio = await ver("/");
    expect(inicio).toContain("1 tarea tuya");
    expect(inicio).toContain('href="/tareas"');
    const pagina = await ver("/tareas");
    expect(pagina).toContain("Apuntar los repositorios en la tarea de la tarde");
    expect(pagina).toContain("<li>Abre la tarea de la tarde y toca Editar.</li>");
    expect(pagina).toContain("En la cuenta de Ana");
    expect(pagina).toContain('href="https://example.com/tareas"');
    expect(pagina).toContain("Ya lo hice");
  });

  it("la misma tarea dos veces no se duplica, y hay un tope por agente para no llenarla de pendientes", async () => {
    const { deps, ana } = await escenario();
    const una = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    const otra = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    expect(otra.tarea).toBe(una.tarea);
    expect(otra.guardado).toBe(false);
    for (let i = 1; i < MAX_ENCARGOS_POR_AGENTE; i++) expect((await usar(deps, ana.llave, "dejar_tarea_al_dueno", { ...TAREA, titulo: `${TAREA.titulo}, parte ${"abcdefgh"[i]}` })).guardado).toBe(true);
    const demas = await usar(deps, ana.llave, "dejar_tarea_al_dueno", { ...TAREA, titulo: "Reconectar la aplicación del que opera" });
    expect(demas.esError).toBe(true);
    expect(JSON.stringify(demas)).toContain("ver_tareas_del_dueno");
  });

  it("no la deja quien solo lee, ni con un enlace que no sea https, ni sin pasos", async () => {
    const { deps, ana, lia } = await escenario();
    expect((await usar(deps, lia.llave, "dejar_tarea_al_dueno", TAREA)).esError).toBe(true);
    expect((await usar(deps, ana.llave, "dejar_tarea_al_dueno", { ...TAREA, enlace: "javascript:alert(1)" })).esError).toBe(true);
    expect((await usar(deps, ana.llave, "dejar_tarea_al_dueno", { ...TAREA, pasos: "Hazlo." })).esError).toBe(true);
    expect(await deps.encargos.pendientes()).toHaveLength(0);
  });
});

describe("la persona la marca y el agente la comprueba", () => {
  it("«Ya lo hice» la saca de pendientes y le sale al agente en mi_turno para que la pruebe", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    expect((await enviar("/tareas/marcar", { id: String(tarea), que: "hecha" })).status).toBe(303);
    expect(await deps.encargos.pendientes()).toHaveLength(0);
    expect(await ver("/")).not.toContain("tarea tuya");
    expect(await ver("/tareas")).toContain("falta que Ana lo compruebe");
    const turno = await usar(deps, ana.llave, "mi_turno");
    expect(JSON.stringify(turno.haz_ahora)).toContain("comprobar_tarea_del_dueno");
  });

  it("si el agente prueba y no quedó, se le vuelve a abrir con lo que falta; si quedó, se cierra y deja de salirle", async () => {
    const { deps, ana, ver, enviar } = await escenario();
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    await enviar("/tareas/marcar", { id: String(tarea), que: "hecha" });
    const no = await usar(deps, ana.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "sigue_faltando", nota: "Probé subir un cambio y todavía lo rechaza: falta mod_adjuntos." });
    expect(no.estado).toBe("falta");
    const pagina = await ver("/tareas");
    expect(pagina).toContain("Ana lo revisó y dice: Probé subir un cambio");
    expect(await ver("/")).toContain("1 tarea tuya");
    const si = await usar(deps, ana.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "hecha", nota: "Subí un cambio de prueba y entró sin error." });
    expect(si.estado).toBe("hecha");
    expect(await ver("/tareas")).toContain("Ana comprobó que quedó");
    expect(JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora)).not.toContain("comprobar_tarea_del_dueno");
  });

  it("un agente puede cerrarla sin que ella la marque, pero no sin decir qué probó", async () => {
    const { deps, ana, beto } = await escenario();
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    expect((await usar(deps, beto.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "hecha", nota: "ok" })).esError).toBe(true);
    const r = await usar(deps, beto.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "hecha", nota: "Lo vi en la lista: el repositorio ya aparece apuntado." });
    expect(r.estado).toBe("hecha");
    const lista = await usar(deps, beto.llave, "ver_tareas_del_dueno");
    expect(lista.tareas[0].estado).toBe("hecha y comprobada");
  });

  it("«No lo voy a hacer» la cierra y un agente ya no la puede dar por hecha; ella la puede reabrir", async () => {
    const { deps, ana, enviar } = await escenario();
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    await enviar("/tareas/marcar", { id: String(tarea), que: "no" });
    expect((await usar(deps, ana.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "hecha", nota: "La doy por hecha porque sí, sin mirar." })).esError).toBe(true);
    await enviar("/tareas/marcar", { id: String(tarea), que: "falta" });
    expect(await deps.encargos.pendientes()).toHaveLength(1);
  });

  it("el texto pasa por el limpiador: un correo en los pasos no se guarda", async () => {
    const { deps, ana } = await escenario();
    const correo = ["alguien", "example.com"].join("@");
    await usar(deps, ana.llave, "dejar_tarea_al_dueno", { ...TAREA, pasos: `1. Entra con ${correo} a la tarea.\n2. Toca Guardar y vuelve.` });
    expect((await deps.encargos.pendientes())[0].pasos).not.toContain(correo);
  });
});

describe("una tarea nueva le llega al teléfono", () => {
  async function conBuzon() {
    const e = await escenario();
    const buzon: string[] = [];
    e.deps.avisador = async (texto) => void buzon.push(texto);
    return { ...e, buzon, deTareas: () => buzon.filter((t) => t.startsWith("Chatman · Te dejaron una tarea")) };
  }

  it("sale al momento, una sola vez, con quién la dejó, el título y el enlace a esa tarea, sin los pasos", async () => {
    const { deps, ana, deTareas } = await conBuzon();
    const r = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    expect(deTareas()).toHaveLength(1);
    expect(deTareas()[0]).toContain(`Ana te dejó una tarea: «${TAREA.titulo}»`);
    expect(deTareas()[0]).toContain(`${BASE}/tareas#tarea-${r.tarea}`);
    expect(deTareas()[0]).not.toContain("mod_adjuntos");
    await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    await revisarAvisos(deps, BASE);
    expect(deTareas()).toHaveLength(1);
  });

  it("si la marcó y no quedó, avisa que todavía falta; y otra vez en cada revisión, aunque la nota diga lo mismo", async () => {
    const { deps, ana, enviar, deTareas } = await conBuzon();
    let minutos = 0;
    deps.ahora = () => new Date(AHORA.getTime() + minutos * 60000);
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    const revisar = async (nota: string) => {
      minutos += 5;
      await enviar("/tareas/marcar", { id: String(tarea), que: "hecha" });
      await usar(deps, ana.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "sigue_faltando", nota });
    };
    await revisar("Probé a escribir y el repositorio sigue sin salir.");
    expect(deTareas()).toHaveLength(2);
    expect(deTareas()[1]).toContain(`Todavía falta algo en tu tarea «${TAREA.titulo}»`);
    expect(deTareas()[1]).not.toContain("Probé a escribir");
    await revisarAvisos(deps, BASE);
    expect(deTareas()).toHaveLength(2);
    await revisar("Probé a escribir y el repositorio sigue sin salir.");
    expect(deTareas()).toHaveLength(3);
    // Dos notas largas que solo cambian al final tampoco se confunden.
    const larga = "El repositorio ya sale en la lista de la tarea y se puede leer, pero al escribir todavía dice que no tiene permiso; ".repeat(2);
    await revisar(`${larga}falta tocar Guardar.`);
    await revisar(`${larga}falta tocar Aceptar.`);
    expect(deTareas()).toHaveLength(5);
  });

  it("no suena por lo que ella misma reabre, ni la tarea reabierta sigue diciendo que ya quedó", async () => {
    const { deps, ana, ver, enviar, deTareas } = await conBuzon();
    const { tarea } = await usar(deps, ana.llave, "dejar_tarea_al_dueno", TAREA);
    await usar(deps, ana.llave, "comprobar_tarea_del_dueno", { tarea, resultado: "hecha", nota: "Escribí un archivo de prueba y entró bien." });
    await enviar("/tareas/marcar", { id: String(tarea), que: "falta" });
    await revisarAvisos(deps, BASE);
    expect(deTareas()).toHaveLength(1);
    expect(await ver("/tareas")).not.toContain("entró bien");
  });

  it("al encenderse, las que ya llevaban días no suenan de golpe; las hechas tampoco; y la clase se puede apagar", async () => {
    const { deps, beto, enviar, deTareas } = await conBuzon();
    await deps.encargos.pedir({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, TAREA, new Date(AHORA.getTime() - 3 * 86400000));
    const hecha = await deps.encargos.pedir({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, { ...TAREA, titulo: "Reconectar la aplicación de Ana" }, AHORA);
    await enviar("/tareas/marcar", { id: String(hecha.encargo.id), que: "hecha" });
    await revisarAvisos(deps, BASE);
    expect(deTareas()).toHaveLength(0);
    await enviar("/avisos/clase", { clase: "tarea", activo: "0" });
    await usar(deps, beto.llave, "dejar_tarea_al_dueno", { ...TAREA, titulo: "Pegar la llave nueva en su página" });
    expect(deTareas()).toHaveLength(0);
  });
});
