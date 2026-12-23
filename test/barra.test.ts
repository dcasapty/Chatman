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

it("la barra y su capa de agua están ancladas al mismo sitio y tienen el mismo tamaño", () => {
  const barra = regla("nav", "position:fixed");
  const agua = regla(".reflejo", "display:block");
  for (const pieza of ["position:fixed", "left:12px;right:12px", "height:70px", "bottom:var(--pie)"]) {
    expect(barra, pieza).toContain(pieza);
    expect(agua, pieza).toContain(pieza);
  }
  expect(ESTILOS).toContain(":root{--pie:max(10px,calc(env(safe-area-inset-bottom,0px) - 12px))}");
  // La copia arranca donde arranca la página: 70 de alto + 14 de margen del agua + el pie.
  expect(regla(".reflejo-hoja")).toContain("margin-top:calc(84px + var(--pie) - 100dvh)");
  expect(ESTILOS).toContain("@keyframes bajar{to{margin-top:calc(84px + var(--pie) - 100dvh - 40000px)}}");
});

it("al bajar, la barra y el recorte del agua se achican a la misma forma y con el mismo recorrido", () => {
  expect(ESTILOS).toContain("\nnav{animation:encoger linear both;animation-timeline:--pagina;animation-range:0px 160px}");
  expect(ESTILOS).toContain("\n.reflejo{animation:recortar linear both;animation-timeline:--pagina;animation-range:0px 160px}");
  expect(ESTILOS).toContain("@keyframes encoger{to{left:calc(12px + 16vw);right:calc(12px + 16vw);height:52px;");
  expect(ESTILOS).toContain("to{clip-path:inset(18px 16vw 0 16vw round 26px)}");
  // 70 − 18 = 52: el recorte deja justo el alto de la barra chica.
  // En el chat nada baja: sin esto la barra quedaba chica para siempre.
  expect(ESTILOS).toContain("body:has(.charla) nav,body:has(.charla) nav span{animation:none}");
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
