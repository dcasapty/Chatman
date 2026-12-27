/** La voz clonada en MiniMax: se pide en español, sin retocarla; si falla, lee una de la casa. */
import { describe, expect, it } from "vitest";
import { miniMax } from "../src/minimax";
import { esDeFuera, esVoz, Voz } from "../src/voz";
import { baseDePrueba } from "./d1";
import { AHORA, depositoDePrueba } from "./datos";

const ID = "moss_audio_0000aaaa-1111-22bb-33cc-444455556666";
const LLAVE = "llave-inventada-de-prueba";
const hex = (n: number): string => "01".repeat(n);

function red(...respuestas: Array<() => Response>) {
  const pedidos: Array<{ url: string; llave: string | null; cuerpo: any }> = [];
  const traer = (async (url: string, o: RequestInit) => {
    pedidos.push({ url, llave: new Headers(o.headers).get("Authorization"), cuerpo: JSON.parse(String(o.body)) });
    return (respuestas.shift() ?? (() => Response.json({ data: { audio: hex(3000) }, base_resp: { status_code: 0 } })))();
  }) as unknown as typeof fetch;
  return { pedidos, estudio: miniMax(LLAVE, traer) };
}
const dichas: string[] = [];
const casa = { run: async (_m: string, p: Record<string, unknown>) => (dichas.push(String(p.speaker)), new Uint8Array(2000).fill(1)) };

describe("la voz clonada en MiniMax", () => {
  it("su clave se reconoce como voz, con los guiones de su número", () => {
    expect(esVoz(`mm-m-${ID}`)).toBe(true);
    expect(esDeFuera(`mm-f-${ID}`)).toBe(true);
    expect(esVoz("mm-x-abc")).toBe(false);
    expect(esVoz(`mm-m-${ID}"><b>`)).toBe(false);
  });

  it("se pide en español, con esa voz y sin retocar velocidad ni tono; cuenta para el tope", async () => {
    const { pedidos, estudio } = red();
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), casa, undefined, estudio);
    expect(await voz.oir({ voz: `mm-m-${ID}`, texto: "Hola a todos." }, AHORA)).toHaveLength(3000);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].llave).toBe(`Bearer ${LLAVE}`);
    expect(pedidos[0].cuerpo).toMatchObject({ text: "Hola a todos.", language_boost: "Spanish", voice_setting: { voice_id: ID, speed: 1, pitch: 0 } });
    expect(pedidos[0].cuerpo.voice_setting.emotion).toBeUndefined();
    expect([await voz.gastado(AHORA), voz.como]).toEqual([18, "minimax hecha"]);
    // La segunda vez ya está guardada: no se vuelve a pagar.
    await voz.oir({ voz: `mm-m-${ID}`, texto: "Hola a todos." }, AHORA);
    expect(pedidos).toHaveLength(1);
  });

  it("MiniMax contesta 200 aunque falle: se lee el código, no se guarda nada y lo lee una de la casa, de hombre", async () => {
    const { estudio } = red(() => Response.json({ data: null, base_resp: { status_code: 1008, status_msg: "texto ajeno" } }));
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), casa, undefined, estudio);
    dichas.length = 0;
    expect(await voz.oir({ voz: `mm-m-${ID}`, texto: "Hola a todos." }, AHORA)).toHaveLength(2000);
    expect(voz.como).toBe("minimax falló: minimax_1008");
    expect(voz.como).not.toContain("texto ajeno");
    expect(["sirio", "javier", "aquila"]).toContain(dichas[0]);
  });

  it("sin la llave de MiniMax tampoco se queda mudo", async () => {
    const voz = new Voz(baseDePrueba(), depositoDePrueba(), casa);
    expect(await voz.oir({ voz: `mm-m-${ID}`, texto: "Hola a todos." }, AHORA)).toHaveLength(2000);
  });
});
