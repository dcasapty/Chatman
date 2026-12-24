/**
 * El contrato de la barra del celular (como `test_contrato_visual` en D'CASA): lo que no puede cambiar sin querer.
 * Cada regla viene de una rotura que ya pasó; está contada en docs/CONTEXTO_AGENTICO.md.
 */
import { expect, it } from "vitest";
import { ESTILOS } from "../src/estilos";
import { llevandoLoEscrito, MADRE_EN_CELULAR, marco } from "../src/paginas";

const regla = (selector: string, empieza = ""): string => {
  const i = ESTILOS.indexOf(`\n${selector}{${empieza}`);
  expect(i, `falta la regla ${selector}`).toBeGreaterThan(-1);
  return ESTILOS.slice(i + 1, ESTILOS.indexOf("}", i) + 1);
};

it("en el celular baja la hoja, no el documento: así el iPhone no deja la barra a media pantalla", () => {
  expect(ESTILOS).toContain("html:has(nav):not(:has(.charla)),html:has(nav):not(:has(.charla)) body{height:100%;min-height:var(--alto);overflow:hidden}");
  const hoja = regla("body:has(nav)>main:not(:has(.charla))");
  for (const pieza of ["height:var(--alto)", "overflow-y:auto", "overscroll-behavior-y:contain", "scroll-timeline:--pagina block"]) expect(hoja).toContain(pieza);
  expect(ESTILOS).toContain("html:has(nav):not(:has(.charla)) body{timeline-scope:--pagina}");
  // Nada sigue al documento: quedaría quieto, porque el documento ya no baja.
  expect(ESTILOS).not.toContain("scroll(root");
});

it("la barra y su capa de agua están ancladas al mismo sitio y tienen el mismo tamaño: el de la barra de Instagram", () => {
  const barra = regla("nav", "position:fixed");
  const agua = regla(".reflejo", "display:block");
  for (const pieza of ["position:fixed", "left:var(--lado);right:var(--lado)", "height:60px", "bottom:var(--pie)", "border-radius:30px", "transform-origin:50% 50%"]) {
    expect(barra, pieza).toContain(pieza);
    expect(agua, pieza).toContain(pieza);
  }
  // En un iPhone de 390 de ancho: 22 del borde de abajo (34 de franja − 12) y 22 a cada lado (346 × 60, lo medido cuadro a
  // cuadro en la barra de Instagram). En pantallas anchas no pasa de 406.
  expect(ESTILOS).toContain(":root{--pie:max(12px,calc(env(safe-area-inset-bottom,0px) - 12px));--lado:max(22px,calc(50vw - 203px));--alto:100dvh}");
  // La copia arranca donde arranca la página: 60 de alto + el pie, y corrida a la izquierda lo que la barra deja de lado.
  expect(regla(".reflejo-hoja")).toContain("margin-left:calc(-1*var(--lado));margin-top:calc(60px + var(--pie) - var(--alto))");
  expect(ESTILOS).toContain("@keyframes bajar{to{margin-top:calc(60px + var(--pie) - var(--alto) - 400000px)}}");
  expect(regla(".reflejo-ventana")).toContain("width:calc(100vw - 2*var(--lado));height:60px");
});

it("la barra se achica poco al bajar, se queda así al parar y vuelve al subir, con una transición suave", () => {
  // --p sigue lo bajado, --q lo persigue, --m dice si hay movimiento y --e recuerda hacia dónde fue el último.
  for (const v of ["p", "q", "m", "e"]) expect(ESTILOS).toContain(`@property --${v}{syntax:"<number>";inherits:true;initial-value:0}`);
  expect(ESTILOS).toContain("\n.cabecera,.reflejo-marco{animation:medir linear both;animation-timeline:--pagina;animation-range:0px 400000px}");
  expect(ESTILOS).toContain("@keyframes medir{to{--p:400000}}");
  // El tope va en píxeles y es alto a propósito: con 40000, una lista larga dejaba la barra chica para siempre y la copia corrida.
  expect(ESTILOS).not.toMatch(/40000px\}|--p:40000\}/);
  expect(ESTILOS).toContain("\n.ritmo-a{--q:var(--p);transition:--q .1s linear}");
  expect(regla(".ritmo-b")).toContain("--v:calc(var(--p) - var(--q))");
  // Sin movimiento, el cambio de --e espera para siempre: por eso la barra NO vuelve sola al soltar (eso se sentía a saltos).
  expect(ESTILOS).toContain("\n.ritmo-c{--e:calc(var(--m)*var(--baja) + (1 - var(--m))*.001);transition:--e 0s linear calc((1 - var(--m))*99999s)}");
  // Sutil (16 % menos, desde el centro) y con transición sobre transform: la barra y su agua, la misma regla.
  // Dos curvas, como en iOS 26: al agrandar, 0,34 s sin rebote; al achicar (--e llega a 1), un resorte de 0,52 s que se pasa un 3 %.
  expect(ESTILOS).toContain("\nnav,.reflejo{transform:scale(calc(1 - .16*var(--e)));transition:transform .34s cubic-bezier(.45,.2,.5,1);will-change:transform}");
  expect(ESTILOS).toMatch(/\n@container style\(--e:1\)\{nav,\.reflejo\{transition:transform \.52s linear\(0,[^)]*1\.028 62%[^)]*,1\)\}\}/);
  // Subir pide más impulso que bajar: así un rebote al final de la página o un dedo que tiembla no la agranda.
  expect(regla(".ritmo-b")).toContain("--m:clamp(0,max(var(--v) - 2,-1*var(--v) - 5)*1000,1)");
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

it("en el celular la barra es solo iconos, con el de la pestaña marcada en naranja sobre una cápsula clara", () => {
  expect(ESTILOS).toContain("\nnav :is(a,button) span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}");
  expect(ESTILOS).toContain("\nnav :is(a,button):is([aria-current=page],.rama){color:var(--naranja);background:none;box-shadow:none}");
  expect(ESTILOS).toContain("\nnav :is(a,button) .icono{width:28px;height:28px;transition:transform .14s}");
  // Los iconos, con su trazo de siempre: nada los engruesa.
  expect(ESTILOS).not.toMatch(/nav [^{}]*\.icono\{[^}]*stroke-width/);
});

it("en la app instalada del iPhone el documento mide la pantalla entera: así la barra cae igual en todas las pantallas", () => {
  // Con el documento más corto que la pantalla, iOS ancla lo fijo al final del documento: la barra quedaba más arriba fuera del chat.
  expect(ESTILOS).toContain("\n@media (display-mode:standalone){:root{--alto:100vh}}");
  // Todo lo que depende del alto usa la misma medida: el documento, la hoja que baja y la copia del agua.
  expect(ESTILOS.match(/var\(--alto\)/g)!.length).toBeGreaterThanOrEqual(4);
  const reglasDeCelular = ESTILOS.slice(ESTILOS.indexOf(":root{--pie:"));
  expect(reglasDeCelular.match(/[^{}]*(?:main|html|reflejo-hoja)[^{}]*\{[^}]*100dvh[^}]*\}/g)?.filter((x) => !x.includes("charla")) ?? []).toEqual([]);
});

it("al cambiar de pestaña solo viaja la cápsula, y el toque se nota al instante, sin JavaScript", () => {
  expect(ESTILOS).toContain("\n@view-transition{navigation:auto}");
  // La cápsula es una pieza con nombre: el navegador la mueve entre la página vieja y la nueva.
  expect(ESTILOS).toContain("\n.pastilla{display:block;position:absolute;inset:6px -5px;z-index:-1;border-radius:999px;background:var(--pestana);view-transition-name:pestana}");
  const pagina = marco("Prueba", "/memoria", "<p>hola</p>");
  expect(pagina.match(/<i class="pastilla"><\/i>/g)).toHaveLength(1);
  expect(pagina).toContain('<a href="/memoria" aria-current="page"><i class="pastilla"></i><svg');
  // Duodécima vuelta: NADA más entra en la transición. Con la página (root) y la barra dentro, la página nueva tardaba más
  // del doble en dibujarse y la barra, que en ese rato es una foto, se tragaba los toques.
  expect(ESTILOS).toContain("\n:root{view-transition-name:none}");
  expect(ESTILOS).toContain("\n::view-transition{pointer-events:none}");
  expect(ESTILOS.match(/view-transition-name:[a-z-]+/g)!.sort()).toEqual(["view-transition-name:none", "view-transition-name:pestana"]);
  expect(ESTILOS).not.toMatch(/::view-transition-(?:old|new|group)\((?!pestana\))/);
  expect(ESTILOS).toContain("::view-transition-group(pestana){animation-duration:.22s;");
  // Quien pide menos movimiento no la recibe.
  expect(ESTILOS).toContain("@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}");
  // El toque: solo cambia un color de fondo (si apareciera algo nuevo, iOS pediría tocar dos veces).
  expect(ESTILOS).toContain("\nnav :is(a,button):not([aria-current],.rama):is(:hover,:active)::before{background-color:var(--toque)}");
});

it("una pantalla que no es pestaña del celular marca a su pestaña madre, y la cápsula va una sola vez", () => {
  for (const [ruta, madre] of Object.entries(MADRE_EN_CELULAR)) {
    const pagina = marco("Prueba", ruta, "<p>hola</p>");
    expect(pagina.match(/<i class="pastilla"><\/i>/g), ruta).toHaveLength(1);
    expect(pagina, ruta).toContain(`<a href="${madre}" class="rama"><i class="pastilla"></i><svg`);
    // En pantalla ancha sigue marcada la suya: ahí sí está a la vista.
    const enLaBarraAncha = ["/agentes", "/matriz", "/versiones"].includes(ruta);
    expect(pagina.match(/aria-current="page"/g) ?? [], ruta).toHaveLength(enLaBarraAncha ? 1 : 0);
    if (enLaBarraAncha) expect(pagina, ruta).toContain(`<a href="${ruta}" aria-current="page"><i class="pastilla ancha"></i><svg`);
    expect(["/", "/chat", "/memoria", "/mejoras", "/ajustes"]).toContain(madre);
  }
  // Con los enlaces vueltos botones (pantallas donde se escribe) la marca de la madre se conserva.
  expect(llevandoLoEscrito(marco("Prueba", "/agentes", "<p>hola</p>"), "f")).toContain('class="ir rama"');
});

it("lo que baja deja sitio a la barra para el teclado y las anclas, y el foco se ve dentro de la píldora", () => {
  expect(ESTILOS).toMatch(/body:has\(nav\)>main:not\(:has\(\.charla\)\)\{[^}]*scroll-padding-bottom:calc\(76px \+ var\(--pie\)\)\}/);
  expect(ESTILOS).toContain("\nnav :is(a,button):focus-visible{outline-offset:-8px;border-radius:999px}");
  expect(ESTILOS).toContain("@media (forced-colors:active){nav{border:1px solid CanvasText}");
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
    // En celular se ven cinco; las demás llevan «solo-ancho». Ajustes va solo ahí: en pantalla ancha se entra por la foto.
    expect(barra.match(/<li(?: class="solo-celular")?>/g)).toHaveLength(5);
    expect(barra).toContain('<li class="solo-celular"><a href="/ajustes"');
  }
  expect(marco("Entrar", "", "<p>hola</p>", false)).not.toContain("<nav");
});
