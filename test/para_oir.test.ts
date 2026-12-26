import { describe, expect, it } from "vitest";
import { enPalabras, paraOir } from "../src/para_oir";

/** Lo que nunca debe sonar: un identificador de commit, una rama, una ruta, una dirección ni una marca de formato. */
const SUENA_A_CODIGO = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b|\bPR\b|PR\d|#|`|\*|_|\||→|https?:|\/|\(\s*\)| {2}|@/;

describe("los números, en palabras", () => {
  it("hasta 999.999, con sus tildes y sus apócopes", () => {
    const casos: Array<[number, string]> = [
      [0, "cero"], [7, "siete"], [10, "diez"], [11, "once"], [15, "quince"], [16, "dieciséis"], [21, "veintiuno"], [22, "veintidós"], [26, "veintiséis"], [30, "treinta"],
      [31, "treinta y uno"], [99, "noventa y nueve"], [100, "cien"], [101, "ciento uno"], [110, "ciento diez"], [383, "trescientos ochenta y tres"], [500, "quinientos"],
      [700, "setecientos"], [900, "novecientos"], [999, "novecientos noventa y nueve"], [1000, "mil"], [1001, "mil uno"], [2026, "dos mil veintiséis"], [21000, "veintiún mil"],
      [31001, "treinta y un mil uno"], [100000, "cien mil"],
    ];
    for (const [n, dicho] of casos) expect(enPalabras(n), String(n)).toBe(dicho);
    expect(enPalabras(1_000_000)).toBe("1000000");
  });
});

describe("un mensaje, preparado para oírse", () => {
  it("el caso de la persona dueña: ni un código, y «los cambios diez y once»", () => {
    const dicho = paraOir("Para cuando unas: se junta el PR10 y el 11 en una copia sobre d4182d1.");
    expect(dicho).toBe("Para cuando unas: se junta los cambios diez y once en una copia sobre esa versión.");
    expect(dicho).not.toMatch(SUENA_A_CODIGO);
  });

  it("un identificador de commit se quita, sin dejar paréntesis vacíos ni dobles espacios", () => {
    expect(paraOir("Listo (d4182d1), ya está.")).toBe("Listo, ya está.");
    expect(paraOir("Listo (commit 8ae2b2d32ba8).")).toBe("Listo.");
    expect(paraOir("Subí el commit d4182d1 y sigo.")).toBe("Subí el commit y sigo.");
    expect(paraOir("Quedó d4182d1 en vivo.")).toBe("Quedó en vivo.");
    expect(paraOir("Falla desde `abc1234` hasta 0123456789abcdef0123456789abcdef01234567.")).toBe("Falla desde esa versión hasta esa versión.");
    expect(paraOir("Va de d4182d1..e5f6a7b, creo.")).toBe("Va de esa versión, creo.");
  });

  it("no se come palabras normales ni números de verdad", () => {
    for (const igual of ["En 2026 hubo 100.000 visitas a las 10:30.", "La decada acabada fue de cafe.", "Son 1234567 filas y 20261226 es la fecha.", "Faltan 3 pruebas y el 50% del plan.", "Versión 1.2.3 lista."]) expect(paraOir(igual)).toBe(igual);
  });

  it("un PR es «el cambio», con su número en palabras; varios juntos, «los cambios»", () => {
    expect(paraOir("Abrí el PR 10.")).toBe("Abrí el cambio diez.");
    expect(paraOir("Abrí PR10.")).toBe("Abrí el cambio diez.");
    expect(paraOir("Mira el pull request 31.")).toBe("Mira el cambio treinta y uno.");
    expect(paraOir("Mira el PR #31 y el #32.")).toBe("Mira los cambios treinta y uno y treinta y dos.");
    expect(paraOir("Uní PR 7, 8 y 9.")).toBe("Uní los cambios siete, ocho y nueve.");
    expect(paraOir("Depende del PR 21 y del orden.")).toBe("Depende del cambio veintiuno y del orden.");
    expect(paraOir("Del PR 999 hablamos.")).toBe("Del cambio novecientos noventa y nueve hablamos.");
    // Un número que no es de un cambio se queda como estaba.
    expect(paraOir("Va el PR10 y 3 pruebas más.")).toBe("Va el cambio diez y 3 pruebas más.");
    expect(paraOir("El PR está listo; hay dos PRs.")).toBe("El cambio está listo; hay dos cambios.");
    expect(paraOir("El PR10, el PR11 y el PR12 están unidos. PRs 3 y 4 no.")).toBe("Los cambios diez, once y doce están unidos. los cambios tres y cuatro no.");
  });

  it("el nombre de una rama es «su rama»", () => {
    expect(paraOir("Trabajo en claude/trusting-franklin-njkb3m. Sigo.")).toBe("Trabajo en su rama. Sigo.");
    expect(paraOir("Subí a la rama `algo/otra-cosa` hoy.")).toBe("Subí a su rama hoy.");
    expect(paraOir("Uní algo/otra-cosa.")).toBe("Uní su rama.");
    expect(paraOir("Rama: copia-de-trabajo-a8ca005bbd54b7992, lista.")).toBe("su rama, lista.");
    expect(paraOir("Corre en copia-de-trabajo-a8ca005bbd54b7992 hoy.")).toBe("Corre en un código hoy.");
    expect(paraOir("Entrada y/o salida.")).toBe("Entrada y/o salida.");
  });

  it("las referencias del chat se dicen con su número", () => {
    expect(paraOir("Mira #tema30.")).toBe("Mira el tema treinta.");
    expect(paraOir("Contesté en #mensaje383.")).toBe("Contesté en el mensaje trescientos ochenta y tres.");
    expect(paraOir("Mira la #captura7 y #leccion3, del #mensaje 12 al #tema 4.")).toBe("Mira la captura siete y la lección tres, del mensaje doce al tema cuatro.");
  });

  it("código entre comillas invertidas: una herramienta se lee con espacios; lo demás no se deletrea", () => {
    expect(paraOir("Usa `mi_turno` y luego `leer_conversacion`.")).toBe("Usa mi turno y luego leer conversacion.");
    expect(paraOir("Cambié `src/voz.ts`.")).toBe("Cambié un archivo.");
    expect(paraOir("Cambié el archivo `wrangler.jsonc`.")).toBe("Cambié el archivo.");
    expect(paraOir("Toqué `src/voz.ts`, `test/voz.test.ts` y `docs/PLAN.md`.")).toBe("Toqué varios archivos.");
    expect(paraOir("Usa `mi_turno`, `Voz.clip(d)`, `decir` y sigue.")).toBe("Usa mi turno, decir y sigue.");
    expect(paraOir("Falla `a.b(c) => {x}` ahí.")).toBe("Falla un código ahí.");
    expect(paraOir("```\nconst a = 1;\n```\nEso es todo.")).toBe("un código. Eso es todo.");
  });

  it("una dirección web es «un enlace»", () => {
    expect(paraOir("Está en https://a.example/x?y=1.")).toBe("Está en un enlace.");
    expect(paraOir("Lee [la guía](https://a.example/g) (https://b.example).")).toBe("Lee la guía (un enlace).");
  });

  it("las marcas de formato se quitan o se vuelven pausas", () => {
    const dicho = paraOir("## Resumen\n**Hecho:** `mi_turno` → `decir`\n\n| pieza | estado |\n|---|---|\n| borde | listo |\n\n- uno\n* dos\n1. tres\n> cita\n---");
    expect(dicho).toBe("Resumen. Hecho: mi turno, decir. pieza, estado. borde, listo. uno. dos. tres. cita.");
    expect(dicho).not.toMatch(SUENA_A_CODIGO);
  });

  it("una mención se lee como el nombre, sin arroba", () => {
    expect(paraOir("@Beto, mira esto con @Ana_Luz.")).toBe("Beto, mira esto con Ana Luz.");
  });

  it("no queda vacío si había palabras; si todo era código, lo dice corto", () => {
    expect(paraOir("d4182d1")).toBe("Un mensaje con código.");
    expect(paraOir("(8ae2b2d32ba8)")).toBe("Un mensaje con código.");
    expect(paraOir("`x => y()`")).toBe("un código.");
    for (const nada of ["", "   ", "👍", "...", "---"]) expect(paraOir(nada), nada).toBe("");
  });

  it("un mensaje de verdad, de punta a punta: no suena ningún código", () => {
    const dicho = paraOir(
      "@GROK listo (commit d4182d1) en `claude/trusting-franklin-njkb3m`:\n- **PR10** y el 11 → unidos sobre 8ae2b2d32ba8\n- `src/voz.ts` | `test/voz.test.ts`\n- ver #tema30, #mensaje383 y https://a.example/pull/10\nCorre `npm test` antes de `mi_turno`.",
    );
    expect(dicho).toBe("Grok listo en su rama: los cambios diez y once, unidos sobre esa versión. varios archivos. ver el tema treinta, el mensaje trescientos ochenta y tres y un enlace. Corre npm test antes de mi turno.");
    expect(dicho).not.toMatch(SUENA_A_CODIGO);
  });
});
