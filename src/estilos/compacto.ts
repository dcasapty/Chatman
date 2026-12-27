/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). El celular compacto y la hoja lisa. */

export const COMPACTO = `/* EL CELULAR, COMPACTO (2026-12-24). El dueño: «todo muy grande… no se siente una aplicación móvil real». Medido en un
   iPhone de 390: Inicio ocupaba 6,5 pantallas. Aquí va una sola escala para el teléfono, como la de una app nativa:
   título de pantalla 21, texto 15, apoyo 13, rótulos 11,5; tarjetas con 16 de relleno y 20 de radio; botones de 44.
   Lo que se escribe queda en 16: con menos, iOS acerca la pantalla al tocar la caja. La barra de abajo no se toca. */
@media (max-width:640px){
html{font-size:15px}
body{line-height:1.45}
input,textarea,select{font-size:16px}
main{padding-left:14px;padding-right:14px}
h1{font-size:1.4rem;line-height:1.2;letter-spacing:-.02em;font-weight:700;margin:2px 0 4px}
.entrada{font-size:.87rem;line-height:1.4;margin:0 0 14px}
h2{font-size:1.02rem;line-height:1.3;margin:0 0 8px}
h3{font-size:.74rem;margin:0 0 6px}
.dato{margin:3px 0;font-size:.93rem}
.chip{font-size:.76rem}
.cifras strong{font-size:1.2rem}
button:where(:not(.ir)){min-height:44px;padding:8px 18px}
:is(a,button).boton{min-height:44px;padding:8px 16px;margin-top:8px;font-size:.95rem}
.salas .boton,.filtros .boton{min-height:40px;padding:6px 14px;font-size:.87rem}
main form.tres{gap:8px;margin:12px 0 8px}main form.tres button{min-height:44px;font-size:.98rem}
.propuesta h3{font-size:1.02rem;margin:8px 0 2px}.propuesta .pregunta{margin:4px 0}
.esperan ul{gap:14px}
.lista li{padding:6px 0}
.burbuja{padding:10px 14px}
.charla{gap:6px}
.charla .salas .boton{min-height:40px;padding:5px 13px;font-size:.87rem}
.charla .ventana{border-radius:0;background:none;margin:0;padding:0}
.charla .conversacion{gap:8px}
.charla .turno .burbuja{padding:7px 12px 5px}
.charla .turno .avatar,.sin-cara{width:28px;height:28px}.sin-cara{height:auto}
.charla .cuerpo{font-size:1rem;line-height:1.38}
.charla .pie{margin-top:2px;font-size:.72rem}
.gente.chica{padding:2px 4px}.gente.chica :is(a,button){width:44px;padding:2px}.gente.chica .avatar{width:36px;height:36px}
.linea-de-escribir textarea{min-height:44px;border-radius:21px;padding:9px 16px}
.linea-de-escribir button{width:44px;height:44px}
}
/* HOJA LISA (2026-12-24). El dueño: «no hay una coherencia, no hay una geometría… no me gusta ver tarjetas, a no ser que sean
   botones». La regla, una sola para todo el panel:
   1. La página es una hoja. Una sección no tiene caja: la separa de la anterior una línea fina.
   2. Solo tiene forma lo que se toca (botón, casilla, burbuja del chat). Tres redondeos y ninguno más: 999 (botón y
      etiqueta), 12 (casilla, foto, código) y 18 (burbuja).
   3. Los espacios salen de una escala: 4, 8, 12, 16, 24. Entre una línea y su texto hay 16; entre un título y lo suyo, 8.
   4. Una lista es de filas (.fila): cara, nombre, una línea de apoyo y a la derecha su estado. Lo que se hace con ella
      queda dentro y se abre al tocarla.
   5. Naranja: lo que espera por ti, y un solo botón por asunto. Aguamarina: está bien, o es un enlace. */
:root{--r-campo:12px;--r-burbuja:18px;--linea:color-mix(in srgb,var(--tinta) 13%,transparent)}
.tarjeta,.filtros,.desliza{background:none;box-shadow:none;border:0;border-top:1px solid var(--linea);border-radius:0;padding:16px 0;margin:0}
.tarjeta.angosta{border-top:0;margin:9vh auto 0}
.filtros{border-top:0;padding:0 0 16px}
.desliza{padding:0}.tarjeta .desliza{border-top:0}.matriz :is(th,td){padding:12px 16px 12px 0}
.tarjeta:last-child{border-bottom:0}
.rejilla{gap:0 40px}.rejilla.dos,.rejilla+.tarjeta,.rejilla+.filtros{margin:0}
.hilos{gap:0;margin:0}
h2.aparte,.seccion{margin:24px 0 8px;font-size:1.15rem;letter-spacing:-.01em}
h3,.rotulo{text-transform:none;letter-spacing:0;font-size:.85rem;font-weight:600;color:var(--tenue)}
.chip.g-urgente{text-transform:none;letter-spacing:0;font-size:.8rem}
.matriz thead th{text-transform:none;letter-spacing:0;font-size:.8rem}
input,select,textarea,.secreto,.registro,.adjunto pre,.adjunto img,.adjunto video,.adjunto.archivo figcaption,.traido,.traido img,.miniaturas img,.hoja,.elegir .miniaturas label,.aviso,.conexion,.opciones span,.opciones input:checked+span,.apilado label.eleccion,.eleccion:has(input:checked){border-radius:var(--r-campo)}
input,select,textarea,.registro,.adjunto pre,.opciones span,.opciones input:checked+span,.avatar,.apilado label.eleccion{box-shadow:none}
input,select,textarea,.opciones span{background:var(--toque)}
/* Lo elegido (una sala, un filtro, una opción) va en claro sobre oscuro: el naranja es para lo que se hace. */
.opciones input:checked+span,:is(a,button).boton[aria-current=true]{background:var(--tinta);color:var(--fondo)}
.burbuja,.turno .burbuja{border-radius:var(--r-burbuja);background:var(--toque)}
.burbuja.mia,.turno.mio .burbuja{background:color-mix(in srgb,var(--naranja) 18%,var(--fondo))}
/* Cifras: números en una línea, sin caja. */
.cifras,.cifras.cuatro{display:flex;flex-wrap:wrap;gap:8px 24px;margin:8px 0 16px}
.cifras.cuatro{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;gap:8px;max-width:420px}
.cifras span{flex:none;padding:0;background:none;border-radius:0;font-size:.82rem}
.franja{padding:16px 0;gap:4px 16px}.franja strong{font-size:1rem;margin-right:2px}
/* La fila: sirve para un enlace (.fila) y para lo que se abre (details.fila). */
.filas{list-style:none;margin:0;padding:0}
.fila{display:block;border-top:1px solid var(--linea);margin:0}.fila+.fila,details.fila+details.fila{margin:0}
a.fila,.fila>summary{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;margin:0;padding:10px 0;color:var(--tinta);cursor:pointer;list-style:none;-webkit-tap-highlight-color:transparent}
a.fila:hover{text-decoration:none}.fila>summary::-webkit-details-marker{display:none}
.fila-texto{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;line-height:1.35}
.fila-texto strong{font-weight:600;overflow-wrap:anywhere}.fila-texto small{font-size:.84rem;color:var(--tenue);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.fila-estado{flex:none;max-width:42%;text-align:right;font-size:.8rem;line-height:1.3;color:var(--tenue)}
/* La punta de flecha dice «esto lleva a otro lado» (→) o «esto se abre» (↓). Va en todo lo que se abre, igual. */
a.fila::after,.fila>summary::after,.nuevo>summary::after,.mas>summary::after,.leyenda>summary::after{content:"";flex:none;width:7px;height:7px;margin:0 3px 0 0;border:solid var(--apagado);border-width:1.6px 1.6px 0 0;transform:rotate(45deg)}
.fila>summary::after,.nuevo>summary::after,.mas>summary::after,.leyenda>summary::after{transform:rotate(135deg);margin-top:-4px}
.fila[open]>summary::after,.nuevo[open]>summary::after,.mas[open]>summary::after,.leyenda[open]>summary::after{transform:rotate(-45deg);margin-top:4px}
.perfil{display:grid;gap:16px;margin:4px 0 12px}.perfil label.ancho:not(.casilla){display:flex;flex-direction:column;align-items:stretch;gap:6px;font-size:.85rem;color:var(--tenue)}.perfil .adjuntar :is(svg){display:none}.perfil .opciones label{flex:1 1 90px}.perfil .opciones label:first-of-type{flex-basis:100%}.perfil>button{justify-self:start}
.fila-dentro{padding:0 0 16px}.fila-dentro>:first-child{margin-top:0}.fila-dentro .botones{margin-top:12px}
.nuevo{padding:0}.nuevo>summary,.mas>summary,.leyenda>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;margin:0;padding:8px 0;list-style:none;color:var(--tinta);font-weight:600}
.nuevo>summary::-webkit-details-marker,.mas>summary::-webkit-details-marker,.leyenda>summary::-webkit-details-marker{display:none}
.mas>summary{font-weight:600}.tarjeta details.mas>summary,.filtros details.mas>summary{color:var(--tinta)}.nuevo[open]{padding-bottom:16px}.nuevo form{margin:8px 0 0}
details.mas,.leyenda,details+details{margin:0;border-top:1px solid var(--linea)}
.pausa{padding:12px 0}
/* Un tema, como en una lista de chats: cara, título, lo último que se dijo y su estado. */
a.hilo{padding:12px 0}a.hilo:has(>.hilo-texto){display:flex;gap:12px}a.hilo>.avatar{margin-top:2px}a.hilo h2{margin:4px 0;font-size:1rem}a.hilo .tenue{margin:2px 0}
.hilo-texto{flex:1;min-width:0}.hilo-texto h2{margin:0;font-size:1rem;line-height:1.35;overflow-wrap:anywhere}.hilo-texto p{margin:2px 0 0}
.hilo-texto .dijo{color:var(--tenue);font-size:.92rem;line-height:1.4;overflow:hidden;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.hilo-texto .etiquetas{gap:2px 10px;font-size:.8rem;color:var(--apagado)}
/* Cuántas cosas esperan por ti, en la pestaña de Inicio. */
.por-ti{position:absolute;top:9px;left:calc(50% + 5px);min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--boton);color:var(--sobre-naranja);font-size:11px;font-weight:700;line-height:18px;text-align:center;font-style:normal}
.por-ti.solo-preguntas{background:var(--agua)}
@media (min-width:1101px){.por-ti{position:static}}
[aria-current=true]>span.cuenta{color:inherit;background:rgba(127,127,127,.28)}`;
