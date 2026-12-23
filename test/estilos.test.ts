import { expect, it } from "vitest";
import { ESTILOS, LENTES } from "../src/estilos";
import { marco } from "../src/paginas";

it("a Safari y a Firefox, que dicen saber doblar el fondo y no lo hacen, no se les quita el desenfoque", () => {
  const preguntas = [...ESTILOS.matchAll(/@supports [^{]*url\(#a\)[^{]*\{/g)].map((m) => m[0]);
  expect(preguntas.length).toBeGreaterThan(1);
  for (const p of preguntas) for (const excluido of ["(not (font:-apple-system-body))", "(not (-webkit-touch-callout:none))", "(not (-moz-appearance:none))"]) expect(p).toContain(excluido);
  // La rama de respaldo desenfoca la barra, con el nombre viejo y el nuevo.
  const respaldo = ESTILOS.slice(ESTILOS.indexOf("@supports not ((backdrop-filter:url"));
  expect(respaldo.slice(0, 700)).toMatch(/nav,\.marca\{[^}]*-webkit-backdrop-filter:blur\(\d+px\)[^}]*;backdrop-filter:blur/);
});

it("la barra lleva el filtro de la cabecera de D'CASA, número por número", () => {
  for (const v of ['baseFrequency="0.009 0.022"', 'numOctaves="2"', 'seed="7"', 'stdDeviation="1.5"', 'scale="38"']) expect(LENTES).toContain(v);
  expect(ESTILOS).toContain("backdrop-filter:url(#liquido) blur(3px) saturate(220%) brightness(1.08)");
  expect(ESTILOS).toMatch(/\.reflejo-agua\{[^}]*;filter:url\(#liquido-quieto\) blur\(3px\) saturate\(220%\) brightness\(1\.08\)\}/);
});

it("en Safari se ondula una copia de la página dentro de la píldora, sin capas que alarguen el filtro a la página entera", () => {
  expect(ESTILOS).toMatch(/\.reflejo\{[^}]*overflow:hidden/);
  const hoja = ESTILOS.match(/\.reflejo-hoja\{[^}]*\}/)![0];
  expect(hoja).toContain("animation-range:0px 40000px");
  expect(hoja).not.toMatch(/position|transform/);
  expect(ESTILOS).toMatch(/\.reflejo-hoja \*\{position:static!important;transform:none!important;filter:none!important;opacity:1!important/);
});

it("la copia es solo dibujo: no se toca, no se lee, no repite nombres ni envía nada; y en el chat no va", () => {
  const cuerpo = '<form id="f" method="post" action="/x"><label for="a">Di id y name</label><input id="a" name="clave" required autofocus></form>';
  const pagina = marco("Prueba", "/", cuerpo);
  const copia = pagina.slice(pagina.indexOf('<div class="reflejo"'));
  expect(copia).toContain('aria-hidden="true" inert');
  expect(copia).toContain("Di id y name");
  expect(copia).not.toMatch(/<[^>]* (?:id|for|name|action|required|autofocus)[=\s>]/);
  expect(pagina.match(/name="clave"/g)).toHaveLength(1);
  expect(marco("Chat", "/chat", '<section class="charla"></section>')).not.toContain('class="reflejo"');
  expect(marco("Entrar", "", cuerpo, false)).not.toContain('class="reflejo"');
});

it("la barra tiene forma de burbuja, y a quien pide menos movimiento no le respira nada", () => {
  expect(ESTILOS).toMatch(/nav,\.marca\{[^}]*box-shadow:var\(--burbuja\)\}/);
  expect(ESTILOS).not.toContain("var(--filos");
  expect(ESTILOS).toContain("@media (prefers-reduced-motion:reduce){.marca,nav :is(a,button)[aria-current=page]{animation:none}}");
});
