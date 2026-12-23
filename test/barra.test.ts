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

it("la barra se achica mientras la página se mueve y vuelve a su tamaño al soltar, igual que el recorte del agua", () => {
  // --p sigue lo bajado (en el padre), --q lo persigue (en el hijo) y --t es 1 mientras haya diferencia.
  expect(ESTILOS).toContain('@property --p{syntax:"<number>";inherits:true;initial-value:0}');
  expect(ESTILOS).toContain("\n.cabecera,.reflejo-marco{animation:medir linear both;animation-timeline:--pagina;animation-range:0px 40000px}");
  expect(ESTILOS).toContain("@keyframes medir{to{--p:40000}}");
  expect(ESTILOS).toContain("\nnav,.reflejo{--q:var(--p);--t:min(1,max(var(--p) - var(--q),var(--q) - var(--p)))}");
  // La vuelta tiene que ser corta: el dueño sintió torpe una barra que tardaba en volver.
  const tiempos = [...regla("nav", "transition:--q").matchAll(/ (\.\d+)s/g), ...regla(".reflejo", "transition:--q").matchAll(/ (\.\d+)s/g)].map((m) => Number(m[1]));
  expect(tiempos.length).toBeGreaterThan(5);
  for (const s of tiempos) expect(s).toBeLessThanOrEqual(0.25);
  // La barra chica mide 52 de alto y deja 16vw a cada lado; el recorte del agua llega a lo mismo (70 − 18 = 52).
  expect(regla("nav", "transition:--q")).toContain("left:calc(12px + 16vw*var(--t));right:calc(12px + 16vw*var(--t));height:calc(70px - 18px*var(--t))");
  expect(regla(".reflejo", "transition:--q")).toContain("clip-path:inset(calc(18px*var(--t)) calc(16vw*var(--t)) 0 calc(16vw*var(--t)) round calc(30px - 4px*var(--t)))");
  // Ya no depende de la posición: antes solo volvía al llegar arriba del todo.
  expect(ESTILOS).not.toContain("@keyframes encoger");
  expect(ESTILOS).toContain("body:has(.charla) nav{--t:0}");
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
