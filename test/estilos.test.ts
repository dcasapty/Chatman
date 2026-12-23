import { expect, it } from "vitest";
import { ESTILOS, LENTES, RUTA_ESTILOS } from "../src/estilos";
import { marco, sinReflejo } from "../src/paginas";

it("a Safari y a Firefox, que dicen saber doblar el fondo y no lo hacen, no se les quita el desenfoque", () => {
  const preguntas = [...ESTILOS.matchAll(/@supports [^{]*url\(#a\)[^{]*\{/g)].map((m) => m[0]);
  expect(preguntas.length).toBeGreaterThan(1);
  for (const p of preguntas) for (const excluido of ["(not (font:-apple-system-body))", "(not (-webkit-touch-callout:none))", "(not (-moz-appearance:none))"]) expect(p).toContain(excluido);
  // La rama de respaldo desenfoca la barra, con el nombre viejo y el nuevo.
  const respaldo = ESTILOS.slice(ESTILOS.indexOf("@supports not ((backdrop-filter:url"));
  expect(respaldo.slice(0, 700)).toMatch(/nav,\.marca\{[^}]*-webkit-backdrop-filter:blur\(\d+px\)[^}]*;backdrop-filter:blur/);
});

it("la barra lleva el filtro de la cabecera de D'CASA, número por número, y el del iPhone es el mismo dibujo a un tercio", () => {
  const [entero, tercio] = LENTES.match(/<filter[\s\S]*?<\/filter>/g)!;
  for (const v of ['baseFrequency="0.009 0.022"', 'numOctaves="2"', 'seed="7"', 'stdDeviation="1.5"', 'scale="38"']) expect(entero).toContain(v);
  for (const v of ['baseFrequency="0.027 0.066"', 'numOctaves="2"', 'seed="7"', 'stdDeviation="0.5"', 'scale="12.667"']) expect(tercio).toContain(v);
  expect(ESTILOS).toContain("backdrop-filter:url(#liquido) blur(3px) saturate(220%) brightness(1.08)");
  expect(ESTILOS).toContain("filter:url(#liquido-tercio) blur(1px) saturate(220%) brightness(1.08)");
});

it("la barra es liviana: nada se mueve solo, las tarjetas no desenfocan un fondo liso y el agua se hace a un tercio", () => {
  expect(ESTILOS).not.toContain("infinite");
  expect(LENTES).not.toContain("<animate");
  // Vidrio solo en la barra, el nombre y la capa del agua.
  for (const [, quien] of ESTILOS.matchAll(/([^{}]+)\{[^{}]*[^-]backdrop-filter:(?!none)[^{}]*\}/g)) expect(quien).toMatch(/nav|\.marca/);
  expect(ESTILOS).toMatch(/\.reflejo-lente\{[^}]*transform:scale\(3\);will-change:transform\}/);
  // Una capa suelta dentro de la copia, o una ventana sin tope, hace que Safari pase el filtro por la página entera.
  expect(ESTILOS).toMatch(/\.reflejo-ventana\{[^}]*height:98px;overflow:hidden/);
  expect(ESTILOS.match(/\.reflejo-hoja\{[^}]*\}/)![0]).not.toMatch(/position|transform/);
  expect(ESTILOS).toMatch(/\.reflejo-hoja \*\{position:static!important;transform:none!important;filter:none!important;opacity:1!important/);
});

it("la copia es solo dibujo: no se toca, no se lee, no repite nombres ni envía nada; y en el chat no va", () => {
  const cuerpo = '<form id="f" method="post" action="/x"><label for="a">Di id y name</label><input id="a" name="clave" required autofocus></form><details class="x" open><summary>s</summary></details><details><summary>t</summary></details>';
  const pagina = marco("Prueba", "/", cuerpo);
  const copia = pagina.slice(pagina.indexOf('<div class="reflejo"'));
  expect(copia).toContain('aria-hidden="true" inert');
  expect(copia).toContain("Di id y name");
  expect(copia).not.toMatch(/<[^>]* (?:id|for|name|action|required|autofocus)[=\s>]/);
  expect(pagina.match(/name="clave"/g)).toHaveLength(1);
  // Lo que nace abierto va marcado: al abrir o cerrar algo, la copia deja de calzar y se quita.
  expect(pagina.match(/<details data-abierto/g)).toHaveLength(1);
  expect(sinReflejo(pagina)).not.toContain("reflejo");
  expect(sinReflejo(pagina)).toContain("</main>\n</body>");
  expect(marco("Chat", "/chat", '<section class="charla"></section>')).not.toContain('class="reflejo"');
  expect(marco("Entrar", "", cuerpo, false)).not.toContain('class="reflejo"');
});

it("la barra tiene forma de burbuja", () => {
  expect(ESTILOS).toMatch(/nav,\.marca\{[^}]*box-shadow:var\(--burbuja\)\}/);
  expect(ESTILOS).not.toContain("var(--filos");
});

it("nada corre la copia de su sitio: las fotos tienen alto fijo y los botones ocultos no ocupan lugar en ella", () => {
  expect(ESTILOS).toMatch(/\.adjunto img,\.adjunto video\{[^}]*;height:min\(260px,50vh\)/);
  expect(ESTILOS).toContain(".reflejo-hoja :is(.opciones,.miniaturas) input{display:none!important}");
});

it("la página pide la hoja por su versión: un despliegue no deja a nadie con el diseño viejo", () => {
  expect(RUTA_ESTILOS).toMatch(/^\/estilos\.css\?v=[a-z0-9]+$/);
  expect(marco("Prueba", "/", "")).toContain(`href="${RUTA_ESTILOS}"`);
});

it("en el celular no va el nombre arriba, y la barra se achica al bajar junto con su capa de agua", () => {
  expect(ESTILOS).toContain("@media (max-width:640px){.marca{display:none}");
  expect(ESTILOS).toMatch(/nav\{animation:encoger linear both;animation-timeline:scroll\(root block\);animation-range:0px 160px\}/);
  expect(ESTILOS).toMatch(/\.reflejo\{animation:recortar linear both;animation-timeline:scroll\(root block\);animation-range:0px 160px\}/);
  // La barra y el recorte del agua llegan a la misma forma.
  expect(ESTILOS).toContain("@keyframes encoger{to{left:calc(12px + 16vw);right:calc(12px + 16vw);height:52px;");
  expect(ESTILOS).toContain("to{clip-path:inset(18px 16vw 0 16vw round 26px)}");
});
