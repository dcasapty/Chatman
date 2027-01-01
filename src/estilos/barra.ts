/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). La barra de vidrio: en pantalla ancha, el lente, la que se encoge al bajar y la copia del iPhone. */
import { SABE_DOBLAR } from "./lente";

export const BARRA = `/* LA BARRA EN PANTALLA ANCHA: la misma del celular (alto, vidrio, cápsula que viaja, naranja la marcada, se achica al bajar).
   Lo único distinto: va arriba, trae más pestañas y, si caben, sus nombres. Sin el nombre «Chatman» al lado, como allá. */
@media (min-width:641px){
.cabecera:has(nav){justify-content:center;pointer-events:none;max-width:none}.cabecera:has(nav) .marca,.solo-celular{display:none}
.cabecera{padding:14px 20px}
nav{flex:none;height:60px;padding:0 10px;border-radius:30px;pointer-events:auto;transform-origin:50% 50%;box-shadow:none}
nav ul{gap:12px;height:100%;padding:0 5px}nav li{height:100%}
nav :is(a,button){position:relative;height:100%;gap:8px;padding:0 9px;border-radius:0;font-size:.94rem;font-weight:500;color:var(--tinta)}
nav :is(a,button) .icono{width:24px;height:24px;transition:transform .14s}
nav :is(a,button):active .icono{transform:scale(.86)}
nav :is(a,button):is([aria-current=page],.rama){color:var(--naranja);background:none;box-shadow:none;font-weight:500}
nav:has([aria-current=page]) .rama{color:var(--tinta)}
nav:has([aria-current=page]) .rama .pastilla{display:none}
nav:has([aria-current=page]) .rama:is(:hover,:active)::before{background-color:var(--toque)}
.persona{width:38px;height:38px;margin:0 1px 0 8px}
/* El logo de la casa (la burbuja con cachitos) lleva a Inicio; la foto, a los ajustes: se marca cuando uno está ahí. */
nav ul+.persona,nav .logo{flex:none}nav .logo{display:block;width:44px;height:44px;margin:0 8px 0 0;padding:2px}nav .logo::before{content:none}nav .logo img{display:block;width:40px;height:40px}
nav:has(.solo-celular :is([aria-current=page],.rama)):not(:has(li:not(.solo-celular) [aria-current=page])) .persona{outline:2px solid var(--naranja);outline-offset:3px}
}
@media (min-width:641px) and (forced-colors:active){nav{border:1px solid CanvasText}nav [aria-current=page]{forced-color-adjust:none;color:Highlight}}
/* Entre teléfono y computadora no caben los nombres: solo iconos, como en el celular. */
@media (min-width:641px) and (max-width:1100px){nav ul{gap:14px}nav :is(a,button){width:52px;padding:0;justify-content:center}nav :is(a,button) .icono{width:28px;height:28px}
nav :is(a,button)>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}}
/* El vidrio de la barra: un filo fino de luz, el lente en las orillas y un tinte que protege los iconos en el centro y se aclara
   hacia arriba y abajo: ahí es donde se ve el agua. Nada de colores. */
nav{--vidrio:linear-gradient(var(--tinte-orilla),var(--tinte) 34%,var(--tinte) 66%,var(--tinte-orilla))}
@media all{
nav::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;box-shadow:var(--filo)}
/* Un solo vidrio: si la barra también desenfocara, su ::before no vería la página sino la barra, y el lente no doblaría nada. */
@supports ${SABE_DOBLAR}{nav{background:none;-webkit-backdrop-filter:none;backdrop-filter:none}nav::before{content:"";position:absolute;z-index:-1;pointer-events:none;inset:0;clip-path:none;border-radius:inherit;background:var(--vidrio);backdrop-filter:url(#lente) blur(.4px) saturate(150%)}}
@supports not (${SABE_DOBLAR}){nav{background:var(--vidrio);-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%);box-shadow:none}}
}
/* Como la barra de iOS 26: al BAJAR se achica un poco (a 0.85, desde su centro), se queda así aunque la página pare, y al SUBIR
   vuelve. Sin JavaScript: --p sigue los píxeles bajados; --q lo persigue con un instante de atraso; su diferencia (--v) dice
   si hay movimiento (--m) y hacia dónde (--baja). --e guarda el estado: cambia al instante mientras hay movimiento y, cuando no
   lo hay, su cambio queda esperando para siempre (así recuerda el último). Cada paso va en su propia caja (.ritmo), de padre a
   hijo: en una sola caja la persecución no arranca y Chromium no recuerda. El cambio de tamaño es un transform con su
   transición: lo mueve la tarjeta gráfica, no la página. Debajo de la barra se corta la herencia: sin eso, cada cuadro
   recalcularía el estilo de toda la copia. */
@property --p{syntax:"<number>";inherits:true;initial-value:0}
@property --q{syntax:"<number>";inherits:true;initial-value:0}
@property --m{syntax:"<number>";inherits:true;initial-value:0}
@property --e{syntax:"<number>";inherits:true;initial-value:0}
.ritmo{display:contents}
@supports (animation-timeline:scroll()) and (timeline-scope:--a){@media (min-width:641px){html{scroll-timeline:--pagina block}.ritmo{flex:none}}@media (prefers-reduced-motion:no-preference){
.ritmo{display:block}.reflejo-marco{display:contents}
.cabecera,.reflejo-marco{animation:medir linear both;animation-timeline:--pagina;animation-range:0px 400000px}
.ritmo-a{--q:var(--p);transition:--q .1s linear}
.ritmo-b{--v:calc(var(--p) - var(--q));--m:clamp(0,max(var(--v) - 2,-1*var(--v) - 5)*1000,1);--baja:clamp(0,var(--v)*1000,1)}
.ritmo-c{--e:calc(var(--m)*var(--baja) + (1 - var(--m))*.001);transition:--e 0s linear calc((1 - var(--m))*99999s)}
nav,.reflejo{transform:scale(calc(1 - .16*var(--e)));transition:transform .34s cubic-bezier(.45,.2,.5,1);will-change:transform}
@container style(--e:1){nav,.reflejo{transition:transform .52s linear(0,.066 5%,.215 10%,.39 15%,.559 20%,.705 25%,.82 30%,.918 36%,.979 42%,1.012 48%,1.027 55%,1.028 62%,1.021 70%,1.012 80%,1.005 90%,1)}}
nav>*,.reflejo>*{--p:0;--q:0;--v:0;--m:0;--baja:0}
body:has(.charla) :is(.cabecera,.reflejo-marco){animation:none}body:has(.charla) nav{transform:none}}}
@keyframes medir{to{--p:400000}}
/* Al llegar arriba (o abajo) el iPhone estira la página como goma, y la copia, que sigue el desplazamiento, se queda en cero: el
   reflejo se veía «pausado». Por eso la hoja lleva overscroll-behavior-y:none (arriba, en main): lo que se mueve, se refleja. */
/* Safari no ondula lo de atrás, pero sí una capa propia: dentro de la píldora va una copia de la página que baja al mismo
   ritmo que ella (scroll() la mueve, sin JavaScript) y a esa copia se le pone el filtro. Fuera de la píldora no se toca nada. */
@supports (animation-timeline:scroll()) and (timeline-scope:--a) and (not (${SABE_DOBLAR})){@media (max-width:640px){
body:has(.reflejo) nav{-webkit-backdrop-filter:none;backdrop-filter:none}
.reflejo{display:block;position:fixed;z-index:4;left:var(--lado);right:var(--lado);bottom:var(--pie);height:60px;border-radius:30px;overflow:hidden;background:var(--fondo);pointer-events:none;transform-origin:50% 50%}
/* El lente se calcula a la mitad del tamaño y se agranda después: cuatro veces menos puntos por cuadro. El lente solo trae
   lo de adentro, así que la capa mide lo mismo que la píldora (antes sobraba un margen para el oleaje). */
.reflejo-lente{position:absolute;left:0;top:0;width:calc(100%/3);height:20px;transform-origin:0 0;transform:scale(3);will-change:transform}
.reflejo-agua{position:absolute;inset:0;overflow:hidden;background:var(--fondo);filter:url(#lente-tercio)}
.reflejo-ventana{width:calc(100vw - 2*var(--lado));height:60px;overflow:hidden;transform-origin:0 0;transform:scale(calc(1/3))}
/* Si alguien abre o cierra un desplegable, la copia ya no calza: ahí queda el vidrio sin agua. */
body:has(>main details[open]:not([data-abierto]),>main details[data-abierto]:not([open]),>main .abre-otro:checked) .reflejo{display:none}
body:has(>main details[open]:not([data-abierto]),>main details[data-abierto]:not([open]),>main .abre-otro:checked) nav{-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%)}
/* La hoja sube un píxel por cada píxel que se baja (el rango va en píxeles, no hace falta saber el largo de la página).
   Va con margin y sin capas propias adentro: una capa hija haría que Safari pasara el filtro por la página entera. */
.reflejo-hoja{width:100vw;margin-left:calc(-1*var(--lado));margin-top:calc(60px + var(--pie) - var(--alto));animation:bajar linear both;animation-timeline:--pagina;animation-range:0px 400000px}
.reflejo-hoja .cabecera{display:none}
.reflejo-hoja main{height:auto!important}
.reflejo-hoja *{position:static!important;transform:none!important;filter:none!important;opacity:1!important;overflow:visible!important;isolation:auto!important;animation:none!important;transition:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;clip-path:none!important;will-change:auto!important;box-shadow:none!important;text-shadow:none!important}
/* Lo de arriba no alcanza a ::before ni ::after: el pulso de «Aquí ahora» se dibujaba en medio de la barra y, como no para, obligaba a
   rehacer el lente en cada cuadro. El reflejo se quedaba atrás al bajar. */
.reflejo-hoja *::before,.reflejo-hoja *::after{animation:none!important;transition:none!important}
.reflejo-hoja .presentes a::before{display:none!important}
/* Los botones ocultos de una opción van sueltos en la página; quietos aquí ocuparían lugar. */
.reflejo-hoja :is(.opciones,.miniaturas,.tres) input{display:none!important}
/* Lo que la página recorta (una foto redonda, un registro con tope de alto) aquí se saldría de su caja: no se dibuja. */
.reflejo-hoja .avatar img{visibility:hidden!important}
.reflejo-hoja :is(.registro,.adjunto pre){color:transparent!important}
}}
@media (max-width:640px) and (max-height:440px){body:has(.charla) .reflejo{display:none}}
@keyframes bajar{to{margin-top:calc(60px + var(--pie) - var(--alto) - 400000px)}}
/* De una página a otra solo viaja la cápsula de la pestaña marcada (View Transitions, sin JavaScript). La página y la barra
   NO entran en la transición: con ellas dentro, la página nueva tardaba más del doble en dibujarse y la barra, que durante
   ese rato es una foto, no recibía toques. */
@view-transition{navigation:auto}
:root{view-transition-name:none}
::view-transition{pointer-events:none}
::view-transition-group(pestana){animation-duration:.22s;animation-timing-function:cubic-bezier(.3,1.2,.5,1)}
@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}`;
