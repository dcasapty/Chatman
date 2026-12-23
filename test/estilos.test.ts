import { expect, it } from "vitest";
import { ESTILOS } from "../src/estilos";

it("a Safari y a Firefox, que dicen saber doblar el fondo y no lo hacen, no se les quita el desenfoque", () => {
  const preguntas = [...ESTILOS.matchAll(/@supports [^{]*url\(#a\)[^{]*\{/g)].map((m) => m[0]);
  expect(preguntas.length).toBeGreaterThan(1);
  for (const p of preguntas) for (const excluido of ["(not (font:-apple-system-body))", "(not (-webkit-touch-callout:none))", "(not (-moz-appearance:none))"]) expect(p).toContain(excluido);
  // El relleno de la barra que dobla no se cuela en las demás: tapaba el nombre.
  expect(ESTILOS).toMatch(/@supports [^{]*url\(#a\)[^{]*\{[^{}]*\{background:var\(--barra-movil\)\}\}/);
  // La rama de respaldo desenfoca la barra, con el nombre viejo y el nuevo.
  const respaldo = ESTILOS.slice(ESTILOS.indexOf("@supports not ((backdrop-filter:url"));
  expect(respaldo.slice(0, 500)).toMatch(/nav,\.marca\{[^}]*-webkit-backdrop-filter:blur\(\d+px\)[^}]*;backdrop-filter:blur/);
});
