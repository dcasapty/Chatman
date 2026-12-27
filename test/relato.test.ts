/** El relato de un incidente, puesto para leerse: qué marcas se dibujan, y que nada se pierda ni se cuele. Datos inventados. */
import { describe, expect, it } from "vitest";
import { enProduccion, tituloCorto } from "../src/incidentes";
import { enLinea, relato, sinMarcas } from "../src/relato";

describe("el relato", () => {
  it("dibuja negritas, código, listas y títulos, y junta los renglones partidos", () => {
    const r = relato("La base seguía\nen la **versión\nde antes**.\n\n- **Arreglo:** mirar `base_version`\n  antes de seguir.\n- Ver [ARRANQUE.md](ARRANQUE.md).\n\n### Lección\n\n1. Uno\n2. Dos");
    expect(r).toContain("<p>La base seguía en la <strong>versión de antes</strong>.</p>");
    expect(r).toContain("<ul><li><strong>Arreglo:</strong> mirar <code>base_version</code> antes de seguir.</li><li>Ver ARRANQUE.md.</li></ul>");
    expect(r).toContain('<h2 class="seccion">Lección</h2>');
    expect(r).toContain("<ol><li>Uno</li><li>Dos</li></ol>");
  });

  it("lo que viene de fuera se escapa en todas partes, y un enlace nunca se vuelve enlace", () => {
    const malo = "<img src=x onerror=alert(1)>";
    const r = relato(`${malo}\n\n- **${malo}**\n\n# ${malo}\n\n\`${malo}\`\n\n\`\`\`\n${malo}\n\`\`\`\n\n| ${malo} |\n\n[toca](javascript:alert(1)) [${malo}](x)`);
    expect(r).not.toContain("<img");
    expect(r).not.toContain("href");
    expect(r.match(/&lt;img/g)).toHaveLength(7);
  });

  it("el código y las tablas quedan tal cual, aunque el código no se cierre; y un año no abre una lista", () => {
    expect(relato("```\n**no** es negrita\n  sangría\n```")).toContain("**no** es negrita\n  sangría");
    expect(relato("Antes\n```\nsin cerrar\nhasta el final")).toContain("sin cerrar\nhasta el final");
    expect(relato("| a | b |\n|---|---|\n| 1 | 2 |")).toContain("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(relato("Eso pasó en\n202. No es una lista")).toContain("<p>Eso pasó en 202. No es una lista</p>");
    expect(enLinea("2 ** 3 y `a**b**c`")).toBe("2 ** 3 y <code>a**b**c</code>");
    expect(sinMarcas("El **arranque** de `mod_uno`")).toBe("El arranque de mod_uno");
  });

  it("lo escrito en el mismo renglón de las comillas no se pierde, ni se traga lo que sigue", () => {
    const uno = relato("Antes\n```ERROR: no existe la columna```\nDespués");
    expect(uno).toContain('<pre class="registro">ERROR: no existe la columna</pre>');
    expect(uno).toContain("<p>Después</p>");
    expect(relato("```ERROR: no existe\nsegunda línea\n```\nDespués")).toContain("ERROR: no existe\nsegunda línea</pre>\n<p>Después</p>");
    // El nombre de un lenguaje no es contenido, y un renglón de cierre con algo detrás todavía es contenido.
    expect(relato("```python\nx = 1\n```")).toContain('<pre class="registro">x = 1</pre>');
    expect(relato("```\nuno\n``` sigue\n```")).toContain("uno\n``` sigue</pre>");
    // Con cuatro comillas se abre y se cierra con cuatro (o más); las de tres de adentro son contenido.
    expect(relato("````md\nuno\n````\nDespués")).toContain('<pre class="registro">uno</pre>\n<p>Después</p>');
    expect(relato("````\n```\nuno\n```\n````\nDespués")).toContain("```\nuno\n```</pre>\n<p>Después</p>");
    expect(relato("```\nuno\n````\nDespués")).toContain("uno</pre>\n<p>Después</p>");
  });

  it("ninguna palabra se pierde", () => {
    const texto = "# Uno dos\ntres\n- cuatro\n  cinco\n  - seis\n7. siete\n\n   ocho\n```js\nnueve\n```\n| diez |\nonce";
    const r = relato(texto).replace(/<[^>]+>/g, " ");
    for (const palabra of ["Uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once"]) expect(r).toContain(palabra);
  });
});

describe("el título y la gravedad", () => {
  it("quita el número y la fecha que ya sale aparte, y nunca deja el título vacío", () => {
    expect(tituloCorto({ titulo: "11. 2026-01-02 · El arranque falló", fecha: "2026-01-02" })).toBe("El arranque falló");
    expect(tituloCorto({ titulo: "Lo que enseñó el arranque (2026-01-02)", fecha: "2026-01-02" })).toBe("Lo que enseñó el arranque");
    expect(tituloCorto({ titulo: "Lo que enseñó (2026-01-02, rama `a`)", fecha: "2026-01-02" })).toBe("Lo que enseñó (rama `a`)");
    expect(tituloCorto({ titulo: "5. Varias fechas · Se repite", fecha: "" })).toBe("Varias fechas · Se repite");
    expect(tituloCorto({ titulo: "2026-01-02", fecha: "2026-01-02" })).toBe("2026-01-02");
  });

  it("solo es «En producción» lo que su sistema puso en ese apartado", () => {
    expect(enProduccion({ seccion: "Incidentes de producción" })).toBe(true);
    for (const seccion of ["Historial de despliegues a producción", "Fallas de CI", ""]) expect(enProduccion({ seccion }), seccion).toBe(false);
  });
});
