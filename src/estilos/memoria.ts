/**
 * Parte de la hoja de estilos (src/estilos.ts las junta en orden): la Memoria. El buscador, el interruptor de vistas, el
 * dibujo de la red (SVG hecho en el servidor, sin JavaScript) y la biblioteca por pieza. Todas las clases empiezan por
 * «mem-» y los colores salen de las variables de la hoja: aguamarina = comprobado, naranja = en duda, gris = sin comprobar.
 */
export const MEMORIA = `/* ---- Memoria ---- */
.mem-ico{width:18px;height:18px;flex:none}
.mem-buscar{display:flex;align-items:center;gap:10px;margin:0 0 18px;padding:6px 6px 6px 18px;border-radius:999px;background:var(--hueco);box-shadow:var(--hundido);color:var(--tenue)}
.mem-buscar:focus-within{color:var(--agua)}
.mem-buscar input{flex:1;min-width:0;height:44px;background:none;color:var(--tinta);font:inherit;font-size:16px;outline:0;box-shadow:none;padding:0}
.mem-buscar input::placeholder{color:var(--apagado)}
.mem-buscar button{flex:none;min-height:44px;margin:0;padding:8px 20px;border-radius:999px}
.mem-cifras .c-comprobada strong{color:var(--agua)}.mem-cifras .c-en_duda strong{color:var(--naranja)}
.mem-vistas{display:flex;gap:2px;margin:0 0 14px;padding:4px;border-radius:999px;background:var(--hueco);width:max-content;max-width:100%}
.mem-vistas a{display:flex;align-items:center;gap:8px;min-height:44px;padding:8px 18px;border-radius:999px;color:var(--tenue);font-weight:600;font-size:.92rem}
.mem-vistas a:hover{color:var(--tinta);text-decoration:none}
.mem-vistas a[aria-current=true]{background:var(--pestana);color:var(--tinta);box-shadow:var(--gota)}
.mem-filtros{margin-bottom:10px}
.mem-pieza{margin:6px 0 14px;color:var(--tenue)}
.mem-pie{margin:26px 0 0}
.mem-resumen{margin:4px 0 6px;color:var(--tenue);font-size:.93rem;line-height:1.45;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.mem-resumen small{color:var(--apagado);font-size:.8rem}
main mark{background:none;color:var(--agua);font-weight:650}
a.mem-leccion{position:relative}
a.mem-leccion.c-en_duda h2{color:var(--naranja)}

/* El dibujo: una hoja hundida, con el resplandor de cada sistema donde caen sus lecciones. */
.mem-mapa{border-radius:var(--r-burbuja);background:radial-gradient(120% 90% at 50% 0%,var(--velo),transparent 70%),var(--hueco);box-shadow:var(--hundido);margin:0 0 14px;overflow:hidden}
.mem-dibujo{display:block;width:100%;height:auto;color:var(--agua)}
.mem-ancho{display:none}
@media (min-width:761px){.mem-alto{display:none}.mem-ancho{display:block}}
.mem-sistema{fill:var(--apagado);font-size:12px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
.mem-lazo{stroke:var(--tenue);stroke-width:1;opacity:.22}
.mem-lazo.m-sigue{stroke:var(--agua);opacity:.5;stroke-width:1.4}
.mem-lazo.m-error{stroke:var(--naranja);opacity:.5;stroke-dasharray:4 3}
.mem-lazo.m-parecida,.mem-lazo.m-nombra,.mem-lazo.m-significado{stroke-dasharray:1.5 4;stroke-linecap:round;opacity:.34}
.mem-dibujo:has(.elegido) .mem-lazo{opacity:.07}
.mem-dibujo .mem-lazo.vivo{opacity:.95;stroke-width:1.8}
.mem-nodo{color:var(--tenue);cursor:pointer}
.mem-nodo :is(circle,path,rect):not(.mem-toque){fill:currentColor;stroke:var(--fondo);stroke-width:1.5;transition:transform .15s}
.mem-nodo.c-comprobada{color:var(--agua)}.mem-nodo.c-en_duda{color:var(--naranja)}
.mem-nodo.c-sin_comprobar :is(circle,path,rect):not(.mem-toque){fill:var(--solido);stroke:var(--tenue)}
.mem-toque{fill:transparent;stroke:none}
.mem-nodo:hover :is(circle,path,rect):not(.mem-toque),.mem-nodo:focus-visible :is(circle,path,rect):not(.mem-toque){stroke:var(--tinta);stroke-width:2}
.mem-nodo.lejos{opacity:.28}
.mem-nodo.elegido .mem-toque{fill:none;stroke:var(--tinta);stroke-width:1.5;stroke-dasharray:3 3}
.mem-rotulo{fill:var(--tinta);font-size:11px;font-weight:550;paint-order:stroke;stroke:var(--fondo);stroke-width:3px;stroke-linejoin:round;pointer-events:none}
.mem-nodo:not(.elegido) .mem-rotulo{fill:var(--tenue)}
.mem-ayuda{margin:0 0 12px}
.mem-panel{border-radius:var(--r-burbuja);background:var(--liquido);box-shadow:var(--gota);padding:18px 20px;margin:0 0 14px;scroll-margin-top:90px}
.mem-panel h2{margin:6px 0;font-size:1.1rem;line-height:1.3}.mem-panel h2 a{color:var(--tinta)}
.mem-vecinas{list-style:none;margin:10px 0;padding:0;display:flex;flex-direction:column;gap:2px}
.mem-vecinas li{display:flex;flex-direction:column;padding:8px 0 8px 14px;box-shadow:inset 2px 0 0 var(--raya)}
.mem-vecinas a{min-height:24px;font-weight:550;overflow-wrap:anywhere}
.mem-vecinas small{color:var(--apagado);font-size:.8rem}
.mem-leyenda{list-style:none;display:flex;flex-wrap:wrap;gap:6px 18px;margin:0 0 8px;padding:0;color:var(--tenue);font-size:.82rem}
.mem-leyenda li{display:flex;align-items:center;gap:7px}
.mem-leyenda svg{width:18px;height:18px}
.mem-color{width:10px;height:10px;border-radius:50%;background:var(--tenue)}
.mem-color.c-comprobada{background:var(--agua)}.mem-color.c-en_duda{background:var(--naranja)}.mem-color.c-sin_comprobar{background:var(--solido);box-shadow:inset 0 0 0 1.5px var(--tenue)}

/* La biblioteca: un estante por pieza. */
.mem-estantes{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;margin:10px 0 0}
.mem-estante{display:flex;flex-direction:column;gap:6px;min-height:44px;padding:16px 18px;border-radius:var(--r-burbuja);background:var(--liquido);box-shadow:var(--gota);color:var(--tinta);min-width:0}
.mem-estante:hover{text-decoration:none;background:var(--toque)}
.mem-estante strong{font-size:1rem;overflow-wrap:anywhere}
.mem-estante small,.mem-cuenta{color:var(--tenue);font-size:.84rem}
.mem-estante small{color:var(--apagado);font-size:.78rem}
.mem-barra{display:block;width:100%;height:6px;border-radius:999px;overflow:hidden;background:var(--hueco-fuerte)}
.mem-barra .c-comprobada{fill:var(--agua)}.mem-barra .c-sin_comprobar{fill:var(--apagado);opacity:.45}.mem-barra .c-en_duda{fill:var(--naranja)}
@media (max-width:760px){.mem-vistas{width:100%}.mem-vistas a{flex:1;justify-content:center;padding:8px 6px}.mem-buscar button{padding:8px 14px}.mem-estantes{grid-template-columns:1fr}}
`;
