/**
 * Etapa 3 de la auditoría: el sí vive en Chatman. Un agente apunta que la persona dueña ya se lo dio en su sesión (queda SIN
 * DECIDIR y no gasta cupo), el resultado guarda el cambio y su commit, y el botón de desplegar pide el número de la
 * propuesta y lo comprueba en el panel; volver atrás no espera a nadie. Datos inventados.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error: guion de Node, sin tipos.
import { comprobar } from "../scripts/comprobar_propuesta.mjs";
// @ts-expect-error: guion de Node, sin tipos.
import { elegirAnterior, volver } from "../scripts/volver_atras.mjs";
import { atender, type Deps } from "../src/handler";
import { CUPO_DE_DICHAS } from "../src/propuestas";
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
  const cookie = (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
  const enviar = async (ruta: string, datos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  return { deps, ana, ver, enviar };
}

describe("el sí dicho en la sesión", () => {
  it("queda SIN DECIDIR, no gasta cupo, el panel lo dice, y fuera de Chatman se rechaza", async () => {
    const { deps, ana, ver } = await armar();
    const fuera = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, negocio: "alfa", ya_me_lo_dijo: true });
    expect(fuera.esError).toBe(true);
    expect(fuera.texto).toContain("solo para cambios de Chatman");
    // «Ya me lo dijo» no gasta el cupo de siempre, pero tiene el suyo (revisión de la etapa 3): tres sin tocar, y la cuarta se rechaza.
    const ids: number[] = [];
    for (let i = 0; i < CUPO_DE_DICHAS; i++) {
      const r = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: `${PIDE.titulo} ${i}`, ya_me_lo_dijo: true });
      expect(r.esError, r.texto).toBeFalsy();
      expect(r.decision).toContain("SIN DECIDIR");
      expect(r.decision).toContain("ya te dio el sí en tu sesión");
      ids.push(r.propuesta);
    }
    const cuarta = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: `${PIDE.titulo} de más`, ya_me_lo_dijo: true });
    expect(cuarta.esError).toBe(true);
    expect(cuarta.texto).toContain("dichos en tu sesión");
    // Y una normal todavía cabe.
    const normal = await usar(deps, ana.llave, "proponer_al_dueno", { ...PIDE, titulo: "Otra cosa distinta" });
    expect(normal.esError, normal.texto).toBeFalsy();
    const pagina = await (await ver("/propuestas")).text();
    expect(pagina).toContain("dice que ya le diste este sí en su sesión");
    const estado = (await (await ver(`/propuestas/estado?id=${ids[0]}`)).json()) as any;
    expect(estado).toMatchObject({ propuesta: ids[0], estado: "espera", negocio: "chatman", alcance: "produccion" });
    // Sin sesión no se lee nada.
    const sinSesion = await atender(new Request(`${BASE}/propuestas/estado?id=${ids[0]}`), deps);
    expect(sinSesion.status).not.toBe(200);
  });

  it("en Chatman, «bien» exige el cambio y su commit, y el panel los enseña", async () => {
    const { deps, ana, ver, enviar } = await armar();
    const { propuesta } = await usar(deps, ana.llave, "proponer_al_dueno", PIDE);
    expect((await enviar("/propuestas/decidir", { id: String(propuesta), que: "si", vista: "espera" })).status).toBe(303);
    const sin = await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "bien", resultado: "Quedó publicado y el aviso sale en el chat." });
    expect(sin.esError).toBe(true);
    expect(sin.texto).toContain("«commit»");
    const malo = await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "bien", resultado: "Quedó publicado y el aviso sale en el chat.", cambio: "https://github.com/cuenta/chatman/pull/9", commit: "no-es-un-commit" });
    expect(malo.esError).toBe(true);
    const bien = await usar(deps, ana.llave, "informar_resultado", { propuesta, salio: "bien", resultado: "Quedó publicado y el aviso sale en el chat.", cambio: "https://github.com/cuenta/chatman/pull/9", commit: "ABCDEF1234567" });
    expect(bien.esError, bien.texto).toBeFalsy();
    const pagina = await (await ver("/propuestas?ver=decididas")).text();
    expect(pagina).toContain("Con qué se hizo");
    expect(pagina).toContain('href="https://github.com/cuenta/chatman/pull/9"');
    expect(pagina).toContain("<code>abcdef123456</code>");
    const estado = (await (await ver(`/propuestas/estado?id=${propuesta}`)).json()) as any;
    expect(estado).toMatchObject({ estado: "si", salio: "bien" });
  });
});

describe("el botón de desplegar", () => {
  const flujo = readFileSync(".github/workflows/desplegar.yml", "utf8");
  it("pide el número de la propuesta, lo comprueba antes de publicar y tiene «volver» sin propuesta", () => {
    expect(flujo).toMatch(/options: \[revisar, desplegar, volver\]/);
    expect(flujo).toMatch(/^\s+propuesta:\n\s+description: "al desplegar/m);
    expect(flujo).toContain("run: node scripts/comprobar_propuesta.mjs");
    expect(flujo.indexOf("comprobar_propuesta.mjs")).toBeLessThan(flujo.indexOf("Publicar"));
    expect(flujo).toMatch(/if: inputs\.accion == 'volver'\n[\s\S]*?volver_atras\.mjs/);
    expect(flujo).toContain("CLAVE_PANEL: ${{ secrets.CLAVE_PANEL }}");
  });

  it("comprobar_propuesta exige SÍ, Chatman y producción, con la clave en el cuerpo y nunca en la dirección", async () => {
    const respuestas: Record<string, any> = { "/propuestas/estado?id=7": { propuesta: 7, estado: "si", alcance: "produccion", negocio: "chatman", salio: "" }, "/propuestas/estado?id=8": { propuesta: 8, estado: "espera", alcance: "unir", negocio: "alfa", salio: "" }, "/propuestas/estado?id=9": { error: "No existe esa propuesta." } };
    const pedidas: string[] = [];
    const traer = vi.fn(async (url: string, init: any) => {
      pedidas.push(url);
      if (url.endsWith("/entrar")) {
        expect(init.body).toBe("clave=secreta-zeta");
        return new Response("", { status: 303, headers: { "set-cookie": "sesion=abc; Path=/; HttpOnly" } });
      }
      expect(init.headers.Cookie).toBe("sesion=abc");
      return Response.json(respuestas[new URL(url).pathname + new URL(url).search]);
    });
    expect(await comprobar("https://x.example", "", "secreta-zeta", traer)).toEqual([expect.stringContaining("Falta el número de la propuesta")]);
    expect(await comprobar("https://x.example", "7", "", traer)).toEqual([expect.stringContaining("CLAVE_PANEL")]);
    expect(await comprobar("https://x.example", "#7", "secreta-zeta", traer)).toEqual([]);
    const mal = await comprobar("https://x.example", "8", "secreta-zeta", traer);
    expect(mal).toHaveLength(3);
    expect(mal[0]).toContain("no tiene el SÍ");
    expect(await comprobar("https://x.example", "9", "secreta-zeta", traer)).toEqual([expect.stringContaining("No existe")]);
    expect(pedidas.join(" ")).not.toContain("secreta-zeta");
  });

  it("volver_atras elige la versión anterior y la publica sin preguntar", () => {
    const versiones = [{ id: "v-nueva", metadata: { created_on: "2026-12-28T10:00:00Z" } }, { id: "v-vieja", metadata: { created_on: "2026-12-01T10:00:00Z" } }, { id: "v-media", metadata: { created_on: "2026-12-20T10:00:00Z" } }];
    expect(elegirAnterior(versiones)).toMatchObject({ actual: { id: "v-nueva" }, anterior: { id: "v-media" } });
    expect(() => elegirAnterior(versiones.slice(0, 1))).toThrow("No hay una versión anterior");
    const corridas: string[][] = [];
    const correr = (args: string[]) => { corridas.push(args); return args.includes("list") ? JSON.stringify(versiones) : ""; };
    expect(volver({ correr, nombre: "chatman", decir: () => {} })).toBe("v-media");
    expect(corridas[1]).toEqual(expect.arrayContaining(["versions", "deploy", "v-media@100%", "--yes"]));
    expect(corridas[1]).not.toContain("v-nueva@100%");
  });
});
