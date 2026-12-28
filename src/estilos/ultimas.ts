/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). Lo último que entró: la tanda 5 y lo de rendimiento. Va al final porque gana a lo de arriba. */

export const ULTIMAS = `/* TANDA 5 (2026-12-27): Versiones, Historial, Comparar, Avisos, Uso y la foto. */
/* Interruptor de los avisos: la posición dice cómo está; el toque lo cambia. */
.clases button.paso{position:relative;flex:none;width:52px;min-width:52px;height:44px;min-height:44px;margin:0;padding:0;border-radius:999px;background:none;box-shadow:none}
.paso::before{content:"";position:absolute;inset:7px 0;border-radius:999px;background:color-mix(in srgb,var(--tinta) 26%,transparent);transition:background .18s}
.paso i{position:absolute;top:10px;left:3px;width:24px;height:24px;border-radius:999px;background:var(--fondo);transition:transform .18s}
.paso[aria-checked=true]::before{background:var(--agua)}.paso[aria-checked=true] i{transform:translateX(22px)}
@media (prefers-reduced-motion:reduce){.paso::before,.paso i{transition:none}}
@media (forced-colors:active){.paso::before{outline:1px solid ButtonText;outline-offset:-1px}.paso i{background:ButtonText}}
/* El botón de la foto lo dibuja el panel: el del navegador sale en el idioma del aparato. */
.adjuntar.foto{position:relative}.adjuntar.foto .elegir-foto{align-self:flex-start;color:var(--tinta)}
.adjuntar.foto:has(input:focus-visible) .elegir-foto{outline:2px solid var(--agua);outline-offset:2px}
.foto-lista{display:none;font-weight:600;color:var(--agua)}.adjuntar.foto:has(input[type=file]:valid) .foto-lista{display:block}
/* Historial: el día se lee una vez, y el título entero de cada cambio se toca con el dedo. */
.dia-de-cambios>h2{margin:24px 0 8px;font-size:1.05rem}.dia-de-cambios>h2 .tenue{font-weight:400;font-size:.85rem}
.cambio>h3{margin:0}.cambio>h3>a{display:flex;align-items:center;min-height:44px;padding:4px 0}.dia-de-cambios .cambio{margin:0;padding:4px 0 12px}
.bitacora li a{display:block;min-height:44px;padding:4px 0 12px}
/* Comparar: si la tabla no cabe, el nombre se queda quieto al deslizar y se avisa que hay más. */
.pista{display:none}
.matriz:not(.cabe) :is(thead th:first-child,tbody th){position:sticky;left:0;z-index:1;background:var(--fondo)}
@media (max-width:640px){.pista{display:block;margin:0 0 8px}.matriz:not(.cabe) :is(thead th:first-child,tbody th){min-width:132px;max-width:44vw;overflow-wrap:anywhere}}
.areas section{scroll-margin-top:80px}
.matriz td .chip{display:flex;gap:.3em;width:fit-content}
.fila+.botones{margin-top:16px}
.veredicto{margin:0 0 8px;font-size:1.02rem;line-height:1.5}
.nombres .codigo,.matriz .codigo{display:block;color:var(--tenue);font-size:.78rem}
.fila-dentro p>a:not(.boton){display:inline-block;padding:12px 0;margin:-6px 0}
/* RENDIMIENTO (2026-12-27, docs/PLAN_RENDIMIENTO.md). Medido en un celular de 390 con el procesador frenado cuatro veces.
   Las barras de Inicio crecían al cargar, pero en el celular quedan tres pantallas y media más abajo: nadie las veía crecer y
   sus 42 animaciones eran lo más caro de abrir Inicio. En pantalla ancha, donde sí se ven al entrar, siguen creciendo. */
@media (max-width:640px){.barras i{animation:none}}
/* Lo que se toca mide 44: «Citar» (medía 38 de ancho), las cifras de Inicio (39) y «Pedírselo a alguien» en el recorrido (36).
   El título del tema en cada mensaje del chat (37) se arregló en su regla, arriba («.de-tema»). Donde se puede, lo que se
   suma va en relleno con margen negativo: nada se mueve de lugar. */
@media (max-width:640px){.conversacion .pie :is(a,button){padding-left:10px;padding-right:10px;margin-left:-10px;margin-right:-10px}}
.pulso a{min-height:44px}
details.cosa-pide>summary{padding:13px 0;margin:-5px 0}
/* DEDO Y LECTOR DE PANTALLA (fase 5 de docs/PLAN_RENDIMIENTO.md, 2026-12-28).
   En «Tu equipo» cada fila ya medía 48, pero el enlace de adentro (lo que recibe el toque) medía 32: ahora llena 44.
   El título «Trabajo terminado y por unir» medía 19 de alto: crece con relleno y margen negativo. Esas dos no mueven nada.
   En la lista escrita del mapa, un nombre corto dejaba el enlace en 42 de ancho: ahora mide 44 como mínimo (lo que
   sigue en ese renglón se corre 2 px). */
.presentes.en-filas a{min-height:44px}
.mapa-lista li>a{min-width:44px}
.tarjeta>h2>a{display:inline-block;padding:13px 0;margin:-13px 0}
/* En Propuestas la pregunta es un título de nivel 2 (cuelga del h1 de la página); en Inicio, de nivel 3. Se ven igual. */
.propuesta h2.pregunta{font-size:1.16rem;font-weight:650;line-height:1.35;margin:2px 0 12px;letter-spacing:0;text-transform:none;color:var(--tinta)}
/* Inicio lleva su título principal para quien usa lector de pantalla, escondido con «.oculto».
   En la copia que dibuja el agua de la barra del iPhone nada va suelto («position:static»): ahí el título oculto ocuparía
   un renglón y la copia dejaría de calzar con la página. En la copia no se dibuja. */
.reflejo-hoja h1.oculto{display:none!important}`;
