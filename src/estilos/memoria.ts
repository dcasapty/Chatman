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
.mem-encabezado{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 24px;margin:0 0 12px}
.mem-encabezado h1,.mem-encabezado .mem-vistas{margin:0}
/* El Cerebro (2026-12-28): la red en tres dimensiones, con «Explorar» a la izquierda y la ficha a la derecha. La mueve
   src/guion_memoria.ts; sin guion se ve el dibujo quieto de «.mem-sin-guion». */
.mem-cerebro.con-guion{position:relative;width:100%;height:calc(100dvh - 196px);min-height:520px;margin:0 0 14px;border-radius:var(--r-burbuja);background:radial-gradient(90% 70% at 55% 45%,var(--velo),transparent 70%),var(--hueco);box-shadow:var(--hundido);overflow:hidden}
.mem-vivo[hidden],.mem-sin-guion[hidden]{display:none}
.mem-lienzo{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
.mem-lienzo.sobre{cursor:pointer}.mem-lienzo:active{cursor:grabbing}
.mem-cerebro button:where(:not(.ir,.boton)){background:none;color:var(--tinta);font-weight:500;padding:0;min-height:0;border-radius:var(--r-campo);transform:none;opacity:1}
.mem-titulo{position:absolute;top:18px;right:22px;margin:0;display:flex;align-items:baseline;gap:14px;pointer-events:none;text-align:right}
.mem-titulo strong{font-size:1.15rem;letter-spacing:.06em;text-transform:uppercase;font-weight:600}
.mem-titulo span{color:var(--tenue);font-size:.74rem;letter-spacing:.12em;text-transform:uppercase}
.mem-explorar,.mem-ficha{position:absolute;top:14px;bottom:14px;width:292px;padding:16px 14px;border-radius:var(--r-burbuja);background:color-mix(in srgb,var(--solido) 94%,transparent);box-shadow:var(--filo);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.mem-explorar{left:14px}.mem-explorar.plegado{display:none}
.mem-ficha{right:14px;width:348px;padding:18px}.mem-ficha[hidden]{display:none}
.mem-cerebro:has(.mem-ficha:not([hidden])) .mem-titulo{display:none}
.mem-cab{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px}
.mem-cab strong{font-size:.74rem;letter-spacing:.16em;text-transform:uppercase}
.mem-cab .etiquetas{margin:0}
.mem-cerebro button.mem-x{flex:none;width:32px;height:32px;display:grid;place-items:center;background:var(--toque);color:var(--tenue);font-size:1rem;line-height:1}
.mem-busca{margin:0 0 12px}.mem-busca input{width:100%;height:44px;border-radius:999px;padding:0 16px;font-size:16px}
.mem-hallados{display:flex;flex-direction:column;gap:2px;margin:0 0 14px;max-height:40vh;overflow-y:auto;flex:none}
.mem-hallados :is(button,a),.mem-vecinas button{flex:none;display:flex;flex-direction:column;gap:2px;width:100%;padding:8px 10px;text-align:left;color:var(--tinta)}
.mem-hallados :is(button,a):hover,.mem-vecinas button:hover,.mem-items button:hover,.mem-region:hover,.mem-util:hover{background:var(--toque);text-decoration:none}
.mem-hallados strong,.mem-vecinas strong{font-size:.9rem;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.mem-hallados small,.mem-vecinas small{color:var(--tenue);font-size:.78rem;line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.mem-vacio{margin:4px 10px;color:var(--tenue);font-size:.84rem}
.mem-tramo{margin:0 0 16px}
.mem-tramo h3,.mem-lista summary,.mem-ficha h3{margin:0 0 8px;font-size:.7rem;font-weight:650;letter-spacing:.16em;text-transform:uppercase;color:var(--tenue)}
.mem-tramo h3 small{margin-left:8px;letter-spacing:0;text-transform:none;font-weight:400;color:var(--apagado);font-size:.76rem}
.mem-cerebro button.mem-region{display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:6px 10px;text-align:left;font-size:.92rem}
.mem-cerebro button.mem-region.on{background:var(--toque);box-shadow:var(--filo)}
.mem-region i,.mem-items i,.mem-vecinas i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--tenue)}
.mem-region i.todas{background:conic-gradient(var(--agua),var(--naranja),var(--tenue),var(--agua))}
.mem-region span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mem-region b,.mem-sinapsis b,.mem-lista summary b{color:var(--tenue);font-weight:500;font-size:.84rem}
.mem-gajos{display:flex;flex-wrap:wrap;gap:2px;padding:3px;border-radius:var(--r-burbuja);background:var(--hueco);box-shadow:var(--hundido)}
.mem-cerebro .mem-gajos button{flex:1;min-height:30px;padding:4px 6px;border-radius:999px;color:var(--tenue);font-size:.76rem;white-space:nowrap}
.mem-cerebro .mem-gajos button.on{background:var(--tinta);color:var(--fondo);font-weight:600}
.mem-sinapsis{display:flex;align-items:center;gap:9px;min-height:30px;font-size:.86rem;cursor:pointer}
.mem-sinapsis input{flex:none;width:18px;height:18px;min-height:0;padding:0;accent-color:var(--agua);box-shadow:none}
.mem-sinapsis span{flex:1;min-width:0}
.mem-sinapsis i{flex:none;width:22px;height:2px;border-radius:999px;background:var(--tenue)}
.mem-sinapsis i.m-sigue,.mem-sinapsis i.m-significado{background:var(--agua)}.mem-sinapsis i.m-error{background:var(--naranja)}
.mem-sinapsis i:is(.m-nombra,.m-tema,.m-parecida){background:repeating-linear-gradient(90deg,var(--tenue) 0 3px,transparent 3px 7px)}
.mem-barrio{display:flex;align-items:flex-start;gap:8px;margin:0 0 8px;font-size:.84rem;color:var(--tenue)}
.mem-cerebro button.mem-limpiar{width:100%;min-height:36px;margin:0 0 16px;background:var(--toque);font-size:.86rem}
.mem-util{display:flex;align-items:center;min-height:34px;padding:4px 10px;border-radius:var(--r-campo);color:var(--tinta);font-size:.9rem}
.mem-lista summary{cursor:pointer;min-height:28px}
.mem-items{display:flex;flex-direction:column;max-height:300px;overflow-y:auto}
.mem-cerebro .mem-items button{display:flex;align-items:baseline;gap:9px;width:100%;padding:6px 10px;text-align:left;font-size:.86rem;line-height:1.3}
.mem-ficha h2{margin:2px 0 6px;font-size:1.12rem;line-height:1.3;overflow-wrap:anywhere}
.mem-dato{margin:0 0 14px;color:var(--tenue);font-size:.82rem}
.mem-rotulo-agente{display:block;margin:0 0 4px;color:var(--apagado);font-size:.74rem}
.mem-texto{margin:0 0 18px;padding:12px 14px;border-radius:var(--r-campo);background:var(--hueco);font-size:.92rem;line-height:1.5;overflow-wrap:anywhere}
.mem-ficha .mem-vecinas{margin:0 0 14px;gap:0}
.mem-cerebro .mem-vecinas button{display:grid;grid-template-columns:9px 1fr;column-gap:10px;align-items:baseline;padding:7px 8px}
.mem-vecinas button small{grid-column:2}
.mem-ficha .botones{display:flex;flex-wrap:wrap;gap:8px;margin:0}
.mem-ficha .botones .boton{min-height:42px;padding:8px 16px;font-size:.9rem}
.mem-pista{position:absolute;left:0;right:0;bottom:74px;margin:0;text-align:center;color:var(--apagado);font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;pointer-events:none}
.mem-mandos{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:2px;padding:5px;border-radius:var(--r-burbuja);background:color-mix(in srgb,var(--solido) 94%,transparent);box-shadow:var(--filo)}
.mem-cerebro .mem-mandos button{width:44px;height:40px;display:grid;place-items:center;color:var(--tinta)}
.mem-cerebro .mem-mandos button:hover,.mem-cerebro .mem-mandos button.on{background:var(--toque)}
.mem-cerebro button.mem-abrir{display:none;position:absolute;top:14px;left:14px;align-items:center;gap:8px;min-height:44px;padding:8px 16px;border-radius:var(--r-burbuja);background:color-mix(in srgb,var(--solido) 94%,transparent);box-shadow:var(--filo);font-weight:600}
.mem-cerebro.sin-explorar button.mem-abrir{display:flex}
.mem-nada{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);margin:0;padding:12px 18px;border-radius:var(--r-burbuja);background:var(--solido);color:var(--tenue);white-space:nowrap}
.mem-nada[hidden],.mem-globo[hidden]{display:none}
.mem-globo{position:absolute;display:flex;flex-direction:column;gap:2px;max-width:260px;padding:9px 12px;border-radius:var(--r-campo);background:var(--solido);box-shadow:var(--filo);pointer-events:none;font-size:.84rem;line-height:1.3}
.mem-globo small{color:var(--tenue);font-size:.76rem}
@media (max-width:760px){
.mem-cerebro.con-guion{height:calc(100dvh - 176px - env(safe-area-inset-bottom,0px));min-height:420px;margin-bottom:0}
.mem-encabezado h1{display:none}
.mem-titulo,.mem-pista{display:none}
.mem-cerebro button.mem-abrir{display:flex}
.mem-explorar{display:none;left:8px;right:8px;top:8px;bottom:8px;width:auto;z-index:2;background:var(--fondo)}
.mem-explorar.abierto{display:block}
.mem-cerebro button.mem-x{width:44px;height:44px}
.mem-ficha{left:8px;right:8px;top:auto;bottom:8px;width:auto;max-height:58%;z-index:1}
.mem-cerebro:has(.mem-ficha:not([hidden])) .mem-mandos{display:none}
.mem-cerebro .mem-gajos button{min-height:40px}.mem-cerebro button.mem-region,.mem-util,.mem-sinapsis{min-height:44px}
}
/* Escribir o corregir una lección desde el panel. */
.mem-acciones{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}
.mem-editor{max-width:880px}
.mem-editor label{display:block;margin:0 0 16px;font-weight:600}
.mem-editor label small{display:block;font-weight:400;color:var(--tenue);margin:2px 0 6px}
.mem-editor :is(input,select,textarea){width:100%;font-size:16px}
.mem-editor textarea{min-height:120px}
.mem-editor .dos{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
@media (max-width:760px){.mem-editor .dos{grid-template-columns:1fr}}
/* Revisión de la auditoría (2026-12-28): lo que la persona dueña propone en su lugar, debajo de los tres botones. */
form.tres .abre-otro{position:absolute;opacity:0;width:1px;height:1px}main form.tres label.boton{display:flex;align-items:center;justify-content:center;background:var(--toque);color:var(--tinta);border-radius:999px;padding:10px 6px;min-width:0;min-height:44px;margin:0;font-size:.98rem;font-weight:650;cursor:pointer}form.tres .abre-otro:focus-visible+label{outline:2px solid var(--agua);outline-offset:2px}form.tres .abre-otro:checked+label{box-shadow:inset 0 0 0 2px var(--naranja)}form.tres .otro{display:none;grid-column:1/-1}form.tres .abre-otro:checked~.otro{display:grid;gap:8px}form.tres .otro textarea{width:100%;min-height:84px;font-size:16px;margin:0}
`;
