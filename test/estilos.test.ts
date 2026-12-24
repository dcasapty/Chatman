import { expect, it } from "vitest";
import { ALTO_BARRA, CROMA, FUERZA, ESTILOS, LENTES, RUTA_ESTILOS } from "../src/estilos";
import { marco, sinReflejo } from "../src/paginas";

it("a Safari y a Firefox, que dicen saber doblar el fondo y no lo hacen, no se les quita el desenfoque", () => {
  const preguntas = [...ESTILOS.matchAll(/@supports [^{]*url\(#a\)[^{]*\{/g)].map((m) => m[0]);
  expect(preguntas.length).toBeGreaterThan(1);
  for (const p of preguntas) for (const excluido of ["(not (font:-apple-system-body))", "(not (-webkit-touch-callout:none))", "(not (-moz-appearance:none))"]) expect(p).toContain(excluido);
  // La rama de respaldo desenfoca la barra, con el nombre viejo y el nuevo.
  const respaldo = ESTILOS.slice(ESTILOS.indexOf("@supports not ((backdrop-filter:url"));
  expect(respaldo.slice(0, 700)).toMatch(/nav,\.marca\{[^}]*-webkit-backdrop-filter:blur\(\d+px\)[^}]*;backdrop-filter:blur/);
});

it("en pantalla ancha la barra lleva el filtro de la cabecera de D'CASA, número por número", () => {
  const [entero] = LENTES.match(/<filter[\s\S]*?<\/filter>/g)!;
  for (const v of ['id="liquido"', 'baseFrequency="0.009 0.022"', 'numOctaves="2"', 'seed="7"', 'stdDeviation="1.5"', 'scale="38"']) expect(entero).toContain(v);
  expect(ESTILOS).toContain("backdrop-filter:url(#liquido) blur(3px) saturate(220%) brightness(1.08)");
});

it("en el celular la barra lleva un lente: quieto en el centro, y arriba y abajo trae lo de adentro como un espejo", () => {
  const [, entero, tercio] = LENTES.match(/<filter[\s\S]*?<\/filter>/g)!;
  // Dos franjas finas (verde lleno arriba: trae lo de más abajo; verde vacío abajo: trae lo de más arriba) sobre gris quieto,
  // con un desenfoque ancho: fuerte pegado al filo y nada a unos 16 puntos, que es la curva medida en el vidrio de iOS 26.
  for (const v of ['id="lente"', 'flood-color="rgb(128,128,128)"', 'flood-color="rgb(128,255,128)" y="0" height="2"', 'flood-color="rgb(128,0,128)" y="58" height="2"', 'stdDeviation="0 6" edgeMode="duplicate"', 'scale="92"', 'yChannelSelector="G"']) expect(entero).toContain(v);
  // El del iPhone es el mismo dibujo a un tercio: la copia se calcula a un tercio de tamaño y se agranda.
  for (const v of ['id="lente-tercio"', 'y="0" height="0.667"', 'y="19.333" height="0.667"', 'stdDeviation="0 2" edgeMode="duplicate"', 'scale="30.667"']) expect(tercio).toContain(v);
  // Nada de ruido (era lo caro) ni de imágenes aparte (la política de contenido no las dejaría pasar).
  for (const f of [entero, tercio]) expect(f).not.toMatch(/feTurbulence|feImage/);
  expect([ALTO_BARRA, FUERZA]).toEqual([60, 92]);
  // Aberración cromática muy leve: el rojo se dobla un 3 % más y el azul un 3 % menos, así que solo se nota donde el lente dobla.
  expect(CROMA).toBeGreaterThan(0);
  expect(CROMA).toBeLessThanOrEqual(0.05);
  for (const v of ['scale="94.76"', 'scale="89.24"', '<feBlend in="rojo" in2="verde" mode="screen" result="rv"/><feBlend in="rv" in2="azul" mode="screen"/>']) expect(entero).toContain(v);
  expect(entero.match(/<feDisplacementMap/g)).toHaveLength(3);
  expect(ESTILOS).toContain("backdrop-filter:url(#lente) blur(.7px) saturate(150%)");
  expect(ESTILOS).toContain("filter:url(#lente-tercio)}");
});

it("la barra es liviana: no se mueve sola, las tarjetas no desenfocan un fondo liso y el lente se hace a un tercio", () => {
  // Lo único que se mueve sin parar es la cara de quien está aquí o vino hoy, y solo si la persona no pidió menos movimiento.
  const vida = ESTILOS.slice(ESTILOS.indexOf("/* VIDA"));
  expect(ESTILOS.slice(0, ESTILOS.indexOf("/* VIDA"))).not.toContain("infinite");
  for (const [, quien] of vida.matchAll(/([^{}]+)\{[^{}]*infinite[^{}]*\}/g)) expect(quien).toMatch(/^\n?(:is\()?\.(presentes|gente)/);
  expect(vida).toMatch(/^[^@]*@media \(prefers-reduced-motion:no-preference\)\{/);
  // Solo transform y opacity: lo demás haría que el teléfono vuelva a dibujar la página en cada cuadro.
  for (const [, cuadros] of vida.matchAll(/@keyframes [a-z]+\{((?:[^{}]+\{[^{}]*\})+)\}/g)) expect(cuadros.replace(/[^{}]+\{|\}/g, ";").replace(/(transform|opacity):[^;]*/g, "")).toMatch(/^;*$/);
  expect(LENTES).not.toContain("<animate");
  // Vidrio solo en la barra, el nombre y la capa del agua.
  for (const [, quien] of ESTILOS.matchAll(/([^{}]+)\{[^{}]*[^-]backdrop-filter:(?!none)[^{}]*\}/g)) expect(quien).toMatch(/nav|\.marca/);
  // A un tercio se filtra menos de la mitad de puntos que a la mitad (medido: 10,7 → 7,5 ms de trabajo por cuadro).
  expect(ESTILOS).toMatch(/\.reflejo-lente\{[^}]*width:calc\(100%\/3\);height:20px;[^}]*transform:scale\(3\);will-change:transform\}/);
  // Una capa suelta dentro de la copia, o una ventana sin tope, hace que Safari pase el filtro por la página entera.
  expect(ESTILOS).toMatch(/\.reflejo-ventana\{[^}]*height:60px;overflow:hidden;transform-origin:0 0;transform:scale\(calc\(1\/3\)\)\}/);
  expect(ESTILOS.match(/\.reflejo-hoja\{[^}]*\}/)![0]).not.toMatch(/position|transform/);
  expect(ESTILOS).toMatch(/\.reflejo-hoja \*\{position:static!important;transform:none!important;filter:none!important;opacity:1!important/);
  // Las sombras de las tarjetas eran lo más caro de pintar en la copia, y bajo el vidrio no se distinguen.
  expect(ESTILOS).toMatch(/\.reflejo-hoja \*\{[^}]*box-shadow:none!important;text-shadow:none!important\}/);
  // Lo que la página recorta (una foto redonda, un registro con tope de alto) en la copia se saldría de su caja.
  expect(ESTILOS).toContain("\n.reflejo-hoja .avatar img{visibility:hidden!important}");
  expect(ESTILOS).toContain("\n.reflejo-hoja :is(.registro,.adjunto pre){color:transparent!important}");
});

it("la copia es solo dibujo: no se toca, no se lee, no repite nombres ni envía nada; y en el chat no va", () => {
  const cuerpo = '<form id="f" method="post" action="/x"><label for="a">Di id y name</label><input id="a" name="clave" required autofocus></form><details class="x" open><summary>s</summary></details><details><summary>t</summary></details>';
  const pagina = marco("Prueba", "/", cuerpo);
  const copia = pagina.slice(pagina.indexOf('<div class="reflejo-marco"'));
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

it("en pantalla ancha la barra tiene forma de burbuja; en el celular, un filo fino de luz y ningún color", () => {
  expect(ESTILOS).toMatch(/nav,\.marca\{[^}]*box-shadow:var\(--burbuja\)\}/);
  expect(ESTILOS).not.toContain("var(--filos");
  expect(ESTILOS).toContain("\nnav::after{content:\"\";position:absolute;inset:0;border-radius:inherit;pointer-events:none;box-shadow:var(--filo)}");
  for (const filo of ESTILOS.match(/--filo:[^;}]*(?:\([^)]*\)[^;}]*)*/g)!) expect(filo).not.toMatch(/255,92,72|74,160,255|255,140,66/);
});

it("nada corre la copia de su sitio: las fotos tienen alto fijo y los botones ocultos no ocupan lugar en ella", () => {
  expect(ESTILOS).toMatch(/\.adjunto img,\.adjunto video\{[^}]*;height:min\(260px,50vh\)/);
  expect(ESTILOS).toContain(".reflejo-hoja :is(.opciones,.miniaturas) input{display:none!important}");
});

it("la página pide la hoja por su versión: un despliegue no deja a nadie con el diseño viejo", () => {
  expect(RUTA_ESTILOS).toMatch(/^\/estilos\.css\?v=[a-z0-9]+$/);
  expect(marco("Prueba", "/", "")).toContain(`href="${RUTA_ESTILOS}"`);
});

it("en el celular no va el nombre arriba", () => {
  expect(ESTILOS).toContain("@media (max-width:640px){.marca{display:none}");
});

it("las clases del marco que sacan algo de su sitio no se llaman como ninguna otra cosa del panel", async () => {
  // El faro se llamó «visto» por unas horas: ya había un «.visto» (el ✓ de quién leyó) y esos ✓ quedaron invisibles y fuera
  // de su renglón. Lo encontró la prueba de la barra en GitHub, antes de desplegar. Antes de poner un nombre, se busca.
  const { readdirSync, readFileSync } = await import("node:fs");
  const fuentes = readdirSync("src", { recursive: true }).map(String).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(`src/${f}`, "utf8")).join("\n");
  for (const clase of ["faro", "novedad"]) {
    const reglas = [...ESTILOS.matchAll(new RegExp(`\\.${clase}(?![\\w-])`, "g"))].length;
    const usos = [...fuentes.matchAll(new RegExp(`class=\\\\?"(?:[^"]* )?${clase}(?: [^"]*)?\\\\?"`, "g"))].length;
    expect(usos, `«${clase}» se usa en más de un sitio`).toBe(1);
    expect(reglas, `no hay regla para «.${clase}»`).toBeGreaterThanOrEqual(1);
  }
  expect([...ESTILOS.matchAll(/\.faro(?![\w-])/g)]).toHaveLength(1);
});

it("en el celular la escala es compacta, pero lo que se escribe no baja de 16 (con menos, iOS acerca la pantalla)", () => {
  const compacto = ESTILOS.slice(ESTILOS.indexOf("/* EL CELULAR, COMPACTO"));
  expect(compacto).toMatch(/^[^@]*@media \(max-width:640px\)\{\nhtml\{font-size:15px\}/);
  expect(compacto).toContain("input,textarea,select{font-size:16px}");
  // Lo que se toca con el dedo no baja de 34 de alto en las pastillas ni de 42 en los botones.
  for (const alto of [...compacto.slice(0, compacto.indexOf("\n}\n")).matchAll(/min-height:(\d+)px/g)].map((m) => Number(m[1]))) expect(alto).toBeGreaterThanOrEqual(34);
  // Y no toca la barra de abajo.
  expect(compacto.slice(0, compacto.indexOf("\n}\n"))).not.toMatch(/(^|[},\n])nav[ {:]/);
});

it("hoja lisa: una sección no tiene caja, y solo hay tres redondeos", () => {
  const lisa = ESTILOS.slice(ESTILOS.indexOf("/* HOJA LISA"));
  expect(lisa).toContain(".tarjeta,.filtros,.desliza{background:none;box-shadow:none;border:0;border-top:1px solid var(--linea);border-radius:0;padding:16px 0;margin:0}");
  expect(lisa).toContain("--r-campo:12px;--r-burbuja:18px");
  for (const [, valor] of lisa.matchAll(/border-radius:([^;}]+)/g)) // Las barras de una gráfica llevan su punta de 4 y la base recta.
  expect(["0", "50%", "999px", "12px", "var(--r-campo)", "var(--r-burbuja)", "4px 4px 0 0"], `un redondeo nuevo: ${valor}`).toContain(valor);
  // Nadie le vuelve a poner caja a una sección en otra parte de la hoja (la escala del celular, por ejemplo).
  const resto = ESTILOS.slice(ESTILOS.indexOf("/* EL CELULAR, COMPACTO"), ESTILOS.indexOf("/* HOJA LISA"));
  expect(resto).not.toMatch(/\.tarjeta\{[^}]*(border-radius|background|padding)/);
  // «.cuenta» es el numerito de un botón y también el enlace de las cuentas: el alto para el dedo es solo del enlace.
  expect(ESTILOS).not.toMatch(/(^|[,}\n])\.cuenta\{[^}]*min-height/);
  // Lo elegido no se pinta como lo que se hace.
  expect(lisa).toMatch(/\.boton\[aria-current=true\]\{background:var\(--tinta\)/);
});

it("ninguna pantalla se queda sin salida: las que no son una pestaña dicen a dónde se vuelve, y una sola vez", () => {
  for (const [titulo, ruta, a] of [["Agentes", "/agentes", "/ajustes"], ["Propuestas", "/", "/"], ["Incidentes", "/memoria", "/memoria"], ["Historial", "/versiones", "/versiones"], ["Comparar", "/matriz", "/"]]) {
    const pagina = sinReflejo(marco(titulo, ruta, "<h1>x</h1>"));
    expect(pagina.match(/class="volver"/g), titulo).toHaveLength(1);
    expect(pagina).toContain(`<p class="volver"><a href="${a}">← `);
  }
  // Las pestañas no llevan vuelta, y sin menú (Entrar) tampoco.
  expect(sinReflejo(marco("Inicio", "/", "<h1>x</h1>"))).not.toContain('class="volver"');
  expect(marco("Agentes", "/agentes", "<h1>x</h1>", false)).not.toContain('class="volver"');
});
