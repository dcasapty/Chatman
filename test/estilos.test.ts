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
  expect(respaldo.slice(0, 700)).toMatch(/nav,\.marca\{[^}]*-webkit-backdrop-filter:blur\(\d+px\)[^}]*;backdrop-filter:blur/);
});

it("donde el fondo no se puede doblar, se dobla el texto que pasa por la barra; nunca en el chat ni a quien pide menos movimiento", () => {
  const i = ESTILOS.indexOf("animation:doblar");
  const antes = ESTILOS.slice(ESTILOS.lastIndexOf("@media", i), i);
  expect(antes).toContain("prefers-reduced-motion:no-preference");
  expect(antes).toContain("@supports (animation-timeline:view())");
  expect(antes).toContain("main:not(:has(.charla))");
  // Lo que se estira no ensancha la página, y al salir de la barra el texto vuelve a quedar como estaba.
  expect(ESTILOS).toContain("main{overflow-x:clip}");
  expect(ESTILOS).toContain("100%{transform:none;text-shadow:0 0 transparent}");
  // Y nada torcido se ve fuera: lo que queda debajo de la barra se tapa con el fondo.
  expect(ESTILOS).toMatch(/\.cabecera::after\{[^}]*position:fixed;left:0;right:0;bottom:0[^}]*linear-gradient\(var\(--fondo\),var\(--fondo\)\) 0 100%/);
});
