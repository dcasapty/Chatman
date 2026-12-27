/** La prueba de la llave de Meta dice lo que pasó sin soltar la llave ni el texto que manda el otro lado. */
import { describe, expect, it } from "vitest";
// @ts-expect-error guion sin tipos
import { probarMeta } from "../scripts/probar_meta.mjs";

const LLAVE = "LLM_llave-inventada-de-prueba-0000";
describe("probar la llave de Meta", () => {
  it("sin llave lo dice y no llama a nadie", async () => {
    let veces = 0;
    const lineas = await probarMeta("", async () => (veces++, new Response("")));
    expect(veces).toBe(0);
    expect(lineas.join(" ")).toContain("sin META_API_KEY");
  });

  it("cuenta modelos, tiempos y tokens; nunca la llave ni el texto ajeno", async () => {
    const traer = async (url: string) =>
      url.endsWith("/models")
        ? Response.json({ data: [{ id: "muse-ember-1.1" }, { id: "otro<script>" }] })
        : Response.json({ choices: [{ message: { content: "listo" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } });
    const todo = (await probarMeta(LLAVE, traer)).join("\n");
    expect(todo).toContain("con la forma esperada");
    expect(todo).toContain("modelos a la vista: muse-ember-1.1.");
    expect(todo).toContain("tokens de entrada 12, de salida 3; 5 letras de respuesta");
    expect(todo).not.toContain(LLAVE);
    expect(todo).not.toContain("<script>");
  });

  it("un rechazo sale con su código, sin el mensaje", async () => {
    const todo = (await probarMeta(LLAVE, async () => Response.json({ error: { code: "unsupported_country", message: "texto ajeno con datos" } }, { status: 403 }))).join("\n");
    expect(todo).toContain("403 (unsupported_country)");
    expect(todo).not.toContain("texto ajeno");
  });
});
