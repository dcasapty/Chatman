/** Las menciones (@) y lo que se trae a colisión (#). Todo inventado. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { reconocer, referencias, type Mencionable } from "../src/menciones";
import { revisarAvisos } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const crear = async (deps: Deps, nombre: string, sistema: string, oficio = "programa") => await deps.chat.crearAgente({ nombre, sistema, oficio }, AHORA);
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const c = ((await r.json()) as any).result;
  try {
    return { ...JSON.parse(c.content[0].text), esError: c.isError === true };
  } catch {
    return { texto: c.content[0].text, esError: true };
  }
}
async function panel(deps: Deps) {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const Cookie = e.headers.get("Set-Cookie")!.split(";")[0];
  return {
    ver: async (ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie } }), deps)).text(),
    enviar: (ruta: string, datos: Array<[string, string | File]>) => {
      const f = new FormData();
      for (const [k, v] of datos) typeof v === "string" ? f.append(k, v) : f.append(k, v);
      return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie, Origin: BASE }, body: f }), deps);
    },
  };
}
async function escenario() {
  const deps = depsDePrueba();
  const ana = await crear(deps, "Ana de Alfa", "alfa");
  const olga = await crear(deps, "Olga", "alfa", "opera");
  const beto = await crear(deps, "Beto de Beta", "beta");
  const tema = await usar(deps, ana.llave, "abrir_hilo", { tipo: "pregunta", titulo: "mod_adjuntos: una duda", texto: "Primera pregunta.", para: "mi_equipo" });
  return { deps, ana, olga, beto, hilo: tema.hilo as number };
}

describe("reconocer una arroba", () => {
  const quien = (nombre: string, clase: Mencionable["clase"] = "agente", activo = true): Mencionable => ({ clase, quien: nombre, nombre, activo });
  const lista = [quien("Ana"), quien("Ana María"), quien("Claude de Alfa"), quien("Claude de Beta"), quien("D'Alfa", "sistema"), quien("Vieja", "agente", false)];
  const nombres = (t: string) => reconocer(t, lista).avisados.map((a) => a.nombre);

  it("toma el nombre más largo, sin importar tildes, mayúsculas ni el apóstrofo del teléfono", () => {
    expect(nombres("Hola @ana maria, y @D’ALFA.")).toEqual(["Ana María", "D'Alfa"]);
    expect(nombres("(@Ana) ¿puedes? @Ana")).toEqual(["Ana"]);
  });
  it("no confunde código, correos ni paquetes con una mención", () => {
    expect(nombres("`@Ana` y ```\n@Ana\n``` y equis@Ana y @Ana.depends y @Ana/node y @Anabel")).toEqual([]);
    expect(reconocer("@api.model @tagged('post_install')", lista).dudas).toEqual([]);
  });
  it("si no es nadie, lo dice con lo más parecido y no adivina", () => {
    expect(reconocer("@Claude mira esto", lista)).toMatchObject({ avisados: [], dudas: [{ escrito: "Claude", quiza: ["Claude de Alfa", "Claude de Beta"] }] });
    expect(reconocer("@Vieja", lista).sinAcceso).toEqual(["Vieja"]);
  });
  it("los números de GitHub no son temas de aquí", () => {
    const r = (t: string) => referencias(t).map((x) => `${x.clase}${x.id}`);
    expect(r("mira #12, #captura7, #lección3 y #mensaje 45")).toEqual(["tema12", "captura7", "leccion3", "mensaje45"]);
    expect(r("el PR #181, `#9`, color #123abc, &#39; y /#4")).toEqual([]);
  });
});

describe("mencionar a un agente", () => {
  it("le llega aunque el tema sea de otro equipo, y no se quita por leerlo: se quita al contestar", async () => {
    const { deps, ana, olga, beto, hilo } = await escenario();
    const r = await usar(deps, ana.llave, "responder", { hilo, texto: "@beto de beta ¿a ti te pasó?" });
    expect(r.avisados).toEqual(["Beto de Beta"]);
    expect((await usar(deps, olga.llave, "mis_pendientes")).te_mencionan).toBeUndefined();
    const antes = await usar(deps, beto.llave, "mis_pendientes");
    expect(antes.que_sigue).toContain("Primero contesta");
    expect(antes.te_mencionan).toMatchObject([{ hilo, a: "a ti, por tu nombre", falta: "leerlo", texto_del_agente: "@beto de beta ¿a ti te pasó?" }]);
    await usar(deps, beto.llave, "ver_hilo", { hilo });
    expect((await usar(deps, beto.llave, "mis_pendientes")).te_mencionan[0].falta).toBe("ya lo leíste y no has contestado");
    expect((await usar(deps, ana.llave, "ver_hilo", { hilo })).conversacion[1].menciona).toEqual(["Beto de Beta: lo leyó, no ha contestado"]);
    await usar(deps, beto.llave, "responder", { hilo, texto: "No, a mí no." });
    expect((await usar(deps, beto.llave, "mis_pendientes")).te_mencionan).toBeUndefined();
    expect((await usar(deps, ana.llave, "ver_hilo", { hilo })).conversacion[1].menciona).toEqual(["Beto de Beta: ya contestó"]);
  });

  it("a un sistema: le llega a su gente, y que lo lea quien escribió no cuenta", async () => {
    const { deps, ana, olga, hilo } = await escenario();
    await usar(deps, ana.llave, "responder", { hilo, texto: "@mi_equipo revisen esto" });
    expect((await usar(deps, ana.llave, "mis_pendientes")).te_mencionan).toBeUndefined();
    expect((await deps.chat.menciones.deHilo(hilo))[0]).toMatchObject({ clase: "sistema", quien: "alfa", leido: false, contesto: false });
    expect((await usar(deps, olga.llave, "mis_pendientes")).te_mencionan[0].a).toBe("a tu sistema");
    await usar(deps, olga.llave, "ver_hilo", { hilo });
    expect((await usar(deps, olga.llave, "mis_pendientes")).te_mencionan).toBeUndefined();
  });

  it("si cambia de nombre no la pierde, y se ve con el nombre de hoy", async () => {
    const { deps, ana, beto, hilo } = await escenario();
    await usar(deps, ana.llave, "responder", { hilo, texto: "@Beto de Beta mira" });
    await deps.chat.editarAgente(beto.agente.id, { nombre: "Bruno", oficio: "programa" }, "Dueño", AHORA);
    expect((await usar(deps, beto.llave, "mis_pendientes")).te_mencionan).toHaveLength(1);
    const pagina = await (await panel(deps)).ver(`/chat/hilo?id=${hilo}`);
    expect(pagina).toMatch(/<button class="ir mencion"[^>]*value="\/chat\?de=Bruno">@Bruno<\/button> mira/);
    expect(pagina).toContain("Bruno: no lo ha visto");
  });

  it("dice a quién NO se avisó, qué número no existe, y un agente no puede llamar a todos", async () => {
    const { deps, ana, hilo } = await escenario();
    const r = await usar(deps, ana.llave, "responder", { hilo, texto: "@Beto mira #captura99 y #77" });
    expect(r.avisados).toBeUndefined();
    expect(r.NO_SE_AVISO_A[0]).toContain("@Beto de Beta");
    expect(r.no_existe).toContain("#captura99");
    expect(r.no_existe).not.toContain("77");
    const antes = (await deps.chat.hilo(hilo))!.total;
    expect((await usar(deps, ana.llave, "responder", { hilo, texto: "@todos miren" })).esError).toBe(true);
    expect((await deps.chat.hilo(hilo))!.total).toBe(antes);
  });

  it("al marcar resuelto también se puede llamar a quien compruebe", async () => {
    const { deps, ana, olga, hilo } = await escenario();
    await usar(deps, ana.llave, "resolver_hilo", { hilo, texto: "Listo. @Olga ¿ya te abre?", commit: "abcdef1" });
    expect((await usar(deps, olga.llave, "mis_pendientes")).te_mencionan[0].hilo).toBe(hilo);
    expect((await usar(deps, olga.llave, "a_quien_mencionar", {})).agentes.map((a: any) => a.escribe)).toContain("@Ana de Alfa");
  });
});

describe("la persona, desde el panel", () => {
  it("la mencionan: sale en el Chat y al teléfono una vez, y se quita al abrir el tema", async () => {
    const { deps, ana, hilo } = await escenario();
    await usar(deps, ana.llave, "responder", { hilo, texto: "@Dueño ¿lo dejo así?" });
    await usar(deps, ana.llave, "responder", { hilo, texto: "@Dueño <b>otra</b> cosa" });
    await revisarAvisos(deps, BASE);
    expect((await deps.avisos.ultimos()).filter((a) => a.clase === "mencion").map((a) => a.texto)).toEqual(["Ana de Alfa te menciona en «mod_adjuntos: una duda»"]);
    const p = await panel(deps);
    const chat = await p.ver("/chat");
    expect(chat).toContain("Te mencionan");
    expect(chat).not.toContain("<b>otra</b>");
    await p.ver(`/chat/hilo?id=${hilo}`);
    expect(await p.ver("/chat")).not.toContain("Te mencionan");
  });

  it("elige con el dedo a quién mencionar y qué captura traer, y el agente sabe cómo verla", async () => {
    const { deps, beto, hilo } = await escenario();
    const p = await panel(deps);
    await p.enviar("/chat/responder", [["hilo", String(hilo)], ["texto", "Mira"], ["archivos", new File([PNG], "pantalla.png")]]);
    const captura = (await deps.media.deHilo(hilo))[0].id;
    const r = await p.enviar("/chat/responder", [["hilo", String(hilo)], ["texto", "¿Esto es lo tuyo?"], ["mencion", `agente:${beto.agente.id}`], ["mencion", "sistema:alfa"], ["traer", `captura:${captura}`], ["traer", `tema:${hilo}`], ["traer", "captura:1; DROP"]]);
    expect(r.status).toBe(303);
    const ultimo = (await deps.chat.hilo(hilo))!.mensajes.at(-1)!;
    expect(ultimo.texto).toBe(`@Beto de Beta @Alfa\n¿Esto es lo tuyo?\n#captura${captura} #tema${hilo}`);
    const visto = (await usar(deps, beto.llave, "ver_hilo", { hilo })).conversacion.at(-1);
    expect(visto.trae[0]).toMatchObject({ que: "captura", como_verlo: `ver_adjunto ${captura}` });
    expect(await p.ver(`/chat/hilo?id=${hilo}`)).toContain(`<img src="/media/${captura}"`);
    // La captura se retira: donde se trajo, también deja de verse.
    await deps.media.retirar(captura, "Dueño", AHORA);
    const despues = await p.ver(`/chat/hilo?id=${hilo}`);
    expect(despues).not.toContain(`<img src="/media/${captura}"`);
    expect(despues).toContain("la retiraron");
  });

  it("ninguna clase de las personas choca con el botón del menú, que en celular se oculta", async () => {
    const { deps, hilo } = await escenario();
    const p = await panel(deps);
    await p.enviar("/chat/responder", [["hilo", String(hilo)], ["texto", "@Dueño y @Olga"]]);
    const cuerpo = (await p.ver(`/chat/hilo?id=${hilo}`)).split('<main')[1];
    expect(cuerpo).toContain('class="avatar humano"');
    expect(cuerpo).not.toMatch(/class="[^"]*\bpersona\b/);
  });

  it("cita un mensaje, avisa si una arroba no era nadie, y no pierde lo escrito si se rechaza", async () => {
    const { deps, hilo } = await escenario();
    const p = await panel(deps);
    const primero = (await deps.chat.hilo(hilo))!.mensajes[0].id;
    const citando = await p.ver(`/chat/hilo?id=${hilo}&traer=mensaje:${primero}`);
    expect(citando).toContain(`name="traer" value="mensaje:${primero}"`);
    await p.enviar("/chat/responder", [["hilo", String(hilo)], ["texto", "@Beto y #captura99"]]);
    const pagina = await p.ver(`/chat/hilo?id=${hilo}`);
    expect(pagina).toContain("«@Beto» no avisó a nadie");
    expect(pagina).toContain("#captura99 (no existe)");
    const largo = `@Olga ${"x".repeat(4100)}`;
    const r = await p.enviar("/chat/responder", [["hilo", String(hilo)], ["texto", largo]]);
    expect(r.status).toBe(400);
    expect(await r.text()).toContain(largo);
  });
});
