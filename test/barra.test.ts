/**
 * El contrato de la barra del celular (como `test_contrato_visual` en D'CASA): lo que no puede cambiar sin querer.
 * Cada regla viene de una rotura que ya pasó; está contada en docs/CONTEXTO_AGENTICO.md.
 */
import { expect, it } from "vitest";
import { ESTILOS } from "../src/estilos";
import { marco } from "../src/paginas";

const regla = (selector: string, empieza = ""): string => {
  const i = ESTILOS.indexOf(`\n${selector}{${empieza}`);
  expect(i, `falta la regla ${selector}`).toBeGreaterThan(-1);
  return ESTILOS.slice(i + 1, ESTILOS.indexOf("}", i) + 1);
};

it("en el celular baja la hoja, no el documento: así el iPhone no deja la barra a media pantalla", () => {
  expect(ESTILOS).toContain("html:has(nav):not(:has(.charla)),html:has(nav):not(:has(.charla)) body{height:100%;min-height:0;overflow:hidden}");
  const hoja = regla("body:has(nav)>main:not(:has(.charla))");
  for (const pieza of ["height:100dvh", "overflow-y:auto", "overscroll-behavior-y:contain", "scroll-timeline:--pagina block"]) expect(hoja).toContain(pieza);
  expect(ESTILOS).toContain("html:has(nav):not(:has(.charla)) body{timeline-scope:--pagina}");
  // Nada sigue al documento: quedaría quieto, porque el documento ya no baja.
  expect(ESTILOS).not.toContain("scroll(root");
});

it("la barra y su capa de agua están ancladas al mismo sitio y tienen el mismo tamaño: el de la barra de Instagram", () => {
  const barra = regla("nav", "position:fixed");
  const agua = regla(".reflejo", "display:block");
  for (const pieza of ["position:fixed", "left:var(--lado);right:var(--lado)", "height:58px", "bottom:var(--pie)", "border-radius:29px", "transform-origin:50% 50%"]) {
    expect(barra, pieza).toContain(pieza);
    expect(agua, pieza).toContain(pieza);
  }
  // En un iPhone de 390 de ancho: 23 del borde de abajo (34 de franja − 11) y 25 a cada lado. En pantallas anchas no pasa de 400.
  expect(ESTILOS).toContain(":root{--pie:max(12px,calc(env(safe-area-inset-bottom,0px) - 11px));--lado:max(25px,calc(50vw - 200px))}");
  // La copia arranca donde arranca la página: 58 de alto + el pie, y corrida a la izquierda lo que la barra deja de lado.
  expect(regla(".reflejo-hoja")).toContain("margin-left:calc(-1*var(--lado));margin-top:calc(58px + var(--pie) - 100dvh)");
  expect(ESTILOS).toContain("@keyframes bajar{to{margin-top:calc(58px + var(--pie) - 100dvh - 40000px)}}");
  expect(regla(".reflejo-ventana")).toContain("width:calc(100vw - 2*var(--lado));height:58px");
});

it("la barra se achica poco al bajar, se queda así al parar y vuelve al subir, con una transición suave", () => {
  // --p sigue lo bajado, --q lo persigue, --m dice si hay movimiento y --e recuerda hacia dónde fue el último.
  for (const v of ["p", "q", "m", "e"]) expect(ESTILOS).toContain(`@property --${v}{syntax:"<number>";inherits:true;initial-value:0}`);
  expect(ESTILOS).toContain("\n.cabecera,.reflejo-marco{animation:medir linear both;animation-timeline:--pagina;animation-range:0px 40000px}");
  expect(ESTILOS).toContain("@keyframes medir{to{--p:40000}}");
  expect(ESTILOS).toContain("\n.ritmo-a{--q:var(--p);transition:--q .1s linear}");
  expect(regla(".ritmo-b")).toContain("--v:calc(var(--p) - var(--q))");
  // Sin movimiento, el cambio de --e espera para siempre: por eso la barra NO vuelve sola al soltar (eso se sentía a saltos).
  expect(ESTILOS).toContain("\n.ritmo-c{--e:calc(var(--m)*var(--baja) + (1 - var(--m))*.001);transition:--e 0s linear calc((1 - var(--m))*99999s)}");
  // Sutil (15 % menos, desde el centro) y con transición sobre transform: la barra y su agua, la misma regla.
  expect(ESTILOS).toContain("\nnav,.reflejo{transform:scale(calc(1 - .15*var(--e)));transition:transform .42s cubic-bezier(.3,1.3,.5,1);will-change:transform}");
  // Lo viejo no vuelve: tamaño atado a la velocidad (--t) ni medidas que obligan a recolocar la página en cada cuadro.
  expect(ESTILOS).not.toMatch(/var\(--t\)|@keyframes encoger/);
  expect(ESTILOS).not.toMatch(/nav\{[^}]*transition:[^}]*(?:left|height|padding)/);
  // Debajo de la barra se corta la herencia: si no, cada cuadro recalcula el estilo de toda la copia de la página.
  expect(ESTILOS).toContain("\nnav>*,.reflejo>*{--p:0;--q:0;--v:0;--m:0;--baja:0}");
  // En el chat la página no baja: la barra queda entera.
  expect(ESTILOS).toContain("body:has(.charla) :is(.cabecera,.reflejo-marco){animation:none}body:has(.charla) nav{transform:none}");
});

it("cada paso del ritmo va en su propia caja, de padre a hijo, alrededor de la barra y de su agua", () => {
  const pagina = marco("Prueba", "/", "<p>hola</p>");
  const cajas = '<div class="ritmo ritmo-a"><div class="ritmo ritmo-b"><div class="ritmo ritmo-c">';
  expect(pagina).toContain(`${cajas}<nav aria-label="Principal">`);
  expect(pagina).toContain(`<div class="reflejo-marco">${cajas}<div class="reflejo" aria-hidden="true" inert>`);
  expect(pagina).toContain("</nav></div></div></div></header>");
  // En pantalla ancha no cuentan (no rompen la fila de la cabecera); en el celular son cajas vacías.
  expect(ESTILOS).toContain("\n.ritmo{display:contents}");
  expect(ESTILOS).toContain("\n.ritmo{display:block}.reflejo-marco{display:contents}");
});

it("en el celular la barra es solo iconos, con la pestaña marcada en una cápsula clara y sin color", () => {
  expect(ESTILOS).toContain("\nnav :is(a,button) span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}");
  expect(ESTILOS).toContain('\nnav :is(a,button)[aria-current=page]::before{content:"";position:absolute;inset:7px -4px;z-index:-1;border-radius:999px;background:var(--pestana)}');
  expect(ESTILOS).toContain("\nnav :is(a,button)[aria-current=page]{color:var(--tinta);background:none;box-shadow:none}");
});

it("la página deja sitio para la barra al final, y el chat no usa la hoja que baja", () => {
  expect(ESTILOS).toContain("main{padding-bottom:calc(120px + env(safe-area-inset-bottom,0px))}");
  // En el chat se escribe: ahí manda su propio alto y el documento queda como estaba.
  for (const selector of ESTILOS.match(/[^{}\n]*overflow:hidden\}/g) ?? []) if (selector.includes("html")) expect(selector).toContain(":not(:has(.charla))");
});

it("la barra tiene sus cinco pestañas, una sola marcada, y va en todas las pantallas con menú", () => {
  for (const [ruta, nombre] of [["/", "Inicio"], ["/chat", "Chat"], ["/memoria", "Memoria"], ["/mejoras", "Mejoras"], ["/ajustes", "Ajustes"]]) {
    const pagina = marco("Prueba", ruta, "<p>hola</p>");
    const barra = pagina.slice(pagina.indexOf("<nav"), pagina.indexOf("</nav>"));
    expect(barra.match(/aria-current="page"/g), ruta).toHaveLength(1);
    expect(barra).toMatch(new RegExp(`<a href="${ruta}" aria-current="page">.*?<span>${nombre}</span>`));
    // En celular se ven cinco; las demás llevan «solo-ancho».
    expect(barra.match(/<li>/g)).toHaveLength(5);
  }
  expect(marco("Entrar", "", "<p>hola</p>", false)).not.toContain("<nav");
});
