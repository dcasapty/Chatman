/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). Los colores, el marco, las cifras, las etiquetas, los formularios, las tablas y el chat de siempre. */

/** El tema claro: los mismos tres colores, con el naranja y el aguamarina más hondos para que se lean sobre claro. */
const CLARO = `color-scheme:light;
--fondo:#e9e9e6;--tinta:#191a1b;--tenue:#47494c;--apagado:#4f5154;
--naranja:#873801;--boton:#c2540a;--agua:#065a50;--dibujo:#0a8a7a;--sobre-dibujo:#fff;
--liquido:linear-gradient(155deg,rgba(255,255,255,.86),rgba(255,255,255,.52) 62%);
--gota:inset 0 30px 36px -32px rgba(255,255,255,1),inset 0 -22px 30px -28px rgba(0,0,0,.07);
--hueco:rgba(0,0,0,.055);--hueco-fuerte:rgba(0,0,0,.09);--hundido:inset 0 10px 14px -12px rgba(0,0,0,.16),inset 0 -12px 16px -16px rgba(255,255,255,.9);
--raya:rgba(0,0,0,.09);--toque:rgba(0,0,0,.07);--velo:rgba(255,255,255,.5);--solido:#f6f6f4;--sobre-naranja:#fff;
--tinte:rgba(233,233,230,.78);--destello:rgba(255,255,255,.55);--tinte-orilla:rgba(233,233,230,.12);--pestana:rgba(0,0,0,.085);--filo:inset 0 .5px 0 rgba(255,255,255,.95),inset 0 -.5px 0 rgba(255,255,255,.7),inset 0 0 0 .5px rgba(0,0,0,.05),0 0 24px rgba(0,0,0,.08)`;

export const BASE = `/* Tres colores y nada más: gris (fondo y texto), naranja (lo que pide atención y la acción) y aguamarina (lo que
   está bien y lo que se puede tocar). Las superficies no tienen borde: son líquido abierto sobre el gris. */
:root{color-scheme:dark;
--fondo:#161718;--tinta:#ededec;--tenue:#aaacae;--apagado:#9a9c9e;
--naranja:#ff8c42;--boton:#ff8c42;--agua:#5fe0cf;--dibujo:#1fa595;--sobre-dibujo:#0c1413;
--liquido:linear-gradient(155deg,rgba(255,255,255,.075),rgba(255,255,255,.028) 62%);
/* El volumen de una gota: luz suave por dentro, arriba y abajo. No es un borde: no dibuja ninguna línea. */
--gota:inset 0 30px 36px -32px rgba(255,255,255,.20),inset 0 -22px 30px -28px rgba(255,255,255,.07);
--hueco:rgba(0,0,0,.26);--hueco-fuerte:rgba(0,0,0,.4);--hundido:inset 0 12px 16px -14px rgba(0,0,0,.6),inset 0 -14px 18px -18px rgba(255,255,255,.10);
--raya:rgba(255,255,255,.06);--toque:rgba(255,255,255,.09);--velo:rgba(255,255,255,.03);--solido:#202123;--sobre-naranja:#1a1209;
--tinte:rgba(22,23,24,.78);--destello:rgba(255,255,255,.075);--tinte-orilla:rgba(22,23,24,.12);--pestana:rgba(255,255,255,.18);--filo:inset 0 .5px 0 rgba(255,255,255,.42),inset 0 -.5px 0 rgba(255,255,255,.34),inset 0 6px 6px -6px rgba(255,255,255,.12),inset 0 -6px 6px -6px rgba(255,255,255,.12),0 0 24px rgba(0,0,0,.06);--radio:28px}
/* Tema: automático sigue al teléfono; claro u oscuro lo fija la persona en Ajustes. */
:root[data-tema=claro]{${CLARO}}
@media (prefers-color-scheme:light){:root[data-tema=auto]{${CLARO}}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;background:var(--fondo)}
/* En un teléfono es una aplicación: no se acerca ni se aleja con dos dedos ni con dos toques (lo pidió la persona dueña el 2026-12-26).
   Va junto con el tope de la etiqueta «viewport» (src/paginas.ts): Safari no siempre le hace caso a esa, a esto sí. Subir, bajar y deslizar siguen igual. */
@media (pointer:coarse){html{touch-action:pan-x pan-y}}
body{margin:0;min-height:100vh;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--tinta);background:var(--fondo);-webkit-font-smoothing:antialiased}
.lentes{position:absolute;width:0;height:0;overflow:hidden}
a{color:var(--agua);text-decoration:none}
a:hover{text-decoration:underline;text-underline-offset:3px}
a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid var(--agua);outline-offset:3px;border-radius:12px}
code{font:.88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere;color:var(--tinta)}
strong{font-weight:600}
/* Un botón con cara de enlace: lleva a otra pantalla dejando guardado lo escrito. Sin peso, para que mande la clase. */
:where(button.ir){appearance:none;background:none;border:0;padding:0;margin:0;font:inherit;letter-spacing:inherit;color:var(--agua);text-align:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
:where(button.ir):hover{text-decoration:underline;text-underline-offset:3px}

/* ---- Líquido: sin borde ni sombra. Un relleno muy leve que dobla lo que pasa detrás. ---- */
/* El vidrio va solo en la barra. Las secciones son hoja lisa (ver «HOJA LISA», al final). */
nav,.marca{position:relative;border:0;isolation:isolate;background:var(--tinte);-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%);box-shadow:none}
.reflejo,.solo-escritorio,.destello{display:none}

/* ---- Marco ---- */
.cabecera{overflow-x:clip;position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 20px;max-width:1120px;margin:0 auto}
.marca{font-weight:650;font-size:1.1rem;letter-spacing:-.01em;color:var(--tinta);padding:9px 18px;border-radius:999px}
.marca:hover{text-decoration:none}
.marca::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:10px;background:var(--naranja)}
nav{display:flex;flex-wrap:nowrap;align-items:center;gap:2px;padding:5px;border-radius:999px;flex:1;min-width:0}
nav ul{display:flex;flex-wrap:nowrap;gap:2px;list-style:none;margin:0;padding:0;flex:1;min-width:0;white-space:nowrap}
nav :is(a,button){display:flex;align-items:center;gap:6px;color:var(--tenue);padding:7px 11px;border-radius:999px;transition:color .2s,background .2s}
nav :is(a,button):hover{color:var(--tinta);text-decoration:none}
nav :is(a,button)[aria-current=page]{color:var(--tinta);font-weight:600;background:var(--toque)}
nav form{margin:0}
.enlace{background:none;color:var(--tenue);font:inherit;font-weight:400;cursor:pointer;padding:7px 15px;border-radius:999px;min-height:0}
.enlace:hover{color:var(--tinta);background:none}
main{max-width:1120px;margin:0 auto;padding:22px 20px 70px}
h1{font-size:clamp(1.7rem,3.6vw,2.5rem);line-height:1.12;letter-spacing:-.03em;font-weight:650;margin:16px 0 10px;color:var(--tinta)}
h2{font-size:1.15rem;letter-spacing:-.01em;font-weight:600;margin:0 0 12px}
h3{font-size:.8rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin:0 0 10px;color:var(--tenue)}
.entrada{color:var(--tenue);margin:0 0 26px;max-width:62ch}
.tenue{color:var(--tenue);font-size:.9rem}
.tarjeta{border-radius:var(--radio);padding:26px;margin:0 0 16px;min-width:0;overflow-wrap:break-word}
.tarjeta h2,.tarjeta p,.tarjeta li,.tarjeta summary{min-width:0}
label,fieldset,.rejilla>*{min-width:0;max-width:100%}label>select,label>input{width:100%;min-width:0}
.angosta{max-width:420px;margin:9vh auto 0;padding:32px}
.rejilla{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(310px,100%),1fr));gap:16px;align-items:start}
.rejilla .tarjeta{margin:0}
.rejilla.dos{margin-bottom:16px}
.dato{margin:5px 0;color:var(--tenue)}
.dato code,.dato strong{color:var(--tinta)}
.punto{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:8px;background:var(--apagado)}
.punto.verde{background:var(--agua)}
.punto.ambar,.punto.rojo{background:var(--naranja)}

/* ---- Cifras ---- */
.cifras{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:10px;margin:20px 0 0}
.cifras.cuatro{grid-template-columns:repeat(4,1fr);margin:0 0 22px}
.registro{margin:10px 0;padding:14px 16px;max-width:100%;max-height:320px;overflow:auto;border-radius:16px;background:var(--hueco);box-shadow:var(--hundido);font:.78rem/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;color:var(--tinta)}
.conversacion .burbuja{min-width:0;max-width:100%}
@media (max-width:640px){.cifras.cuatro{grid-template-columns:repeat(2,1fr)}}
.cifras span{min-width:0;display:flex;flex-direction:column;color:var(--tenue);font-size:.8rem;line-height:1.3}
.cifras strong{font-size:1.7rem;font-weight:650;color:var(--tinta);letter-spacing:-.03em;line-height:1.1}
.resumen{margin-top:26px}
.paridad{display:flex;align-items:baseline;gap:10px;margin:0 0 10px;color:var(--tenue);font-size:.9rem}
.paridad b{white-space:nowrap;font-size:2.2rem;font-weight:650;letter-spacing:-.04em;line-height:1;color:var(--tinta)}
progress{display:block;width:100%;height:4px;appearance:none;-webkit-appearance:none;border:0;border-radius:999px;background:var(--raya);overflow:hidden}
progress::-webkit-progress-bar{background:var(--raya);border-radius:999px}
progress::-webkit-progress-value{background:var(--agua);border-radius:999px}
progress::-moz-progress-bar{background:var(--agua);border-radius:999px}
.cuentas{display:flex;flex-wrap:wrap;gap:2px 18px;margin:14px 0 0}
.cuenta{display:inline-flex;align-items:baseline;gap:6px;color:var(--tinta);max-width:100%;white-space:nowrap;font-weight:600}
a.cuenta{align-items:center;min-height:40px;padding:4px 0}
.cuenta:hover{text-decoration:none;opacity:.8}

/* ---- Etiquetas: solo palabra y color. Naranja = pide atención. Aguamarina = está bien. Gris = lo demás. ---- */
.chip{display:inline-block;font-size:.8rem;font-weight:600;letter-spacing:.01em;white-space:nowrap;color:var(--tenue)}
.chip.igual,.chip.e-comprobado,.chip.t-novedad{color:var(--agua)}
.chip.atrasada,.chip.distinta,.chip.t-problema,.chip.t-aviso,.chip.g-urgente,.chip.g-alta,.chip.e-resuelto{color:var(--naranja)}
.chip.unica,.chip.e-tomado,.chip.t-propuesta,.chip.t-pregunta,.chip.t-relevo{color:var(--tinta)}
.chip.no_aplica,.chip.e-descartado{text-decoration:line-through;color:var(--apagado)}
.chip.g-urgente{text-transform:uppercase;letter-spacing:.08em;font-size:.72rem}

/* ---- Formularios ---- */
.filtros{display:flex;flex-wrap:wrap;align-items:end;gap:14px;border-radius:var(--radio);padding:20px 24px;margin:0 0 16px}
.filtros label,.angosta label{display:flex;flex-direction:column;gap:6px;font-size:.8rem;color:var(--tenue)}
select,input,textarea{font:inherit;color:var(--tinta);background:var(--hueco);border:0;border-radius:14px;padding:9px 13px;min-height:44px;max-width:100%;transition:background .2s}
select:focus,input:focus,textarea:focus{background:var(--hueco-fuerte)}
input::placeholder{color:var(--apagado)}
option{background:var(--solido);color:var(--tinta)}
textarea{width:100%;resize:vertical;min-height:92px}
button:where(:not(.ir)){font:inherit;font-weight:600;color:var(--sobre-naranja);background:var(--boton);border:0;border-radius:999px;padding:10px 22px;min-height:44px;cursor:pointer;transition:opacity .2s,transform .2s}
button:where(:not(.ir)):hover{opacity:.88}
button:where(:not(.ir)):active{transform:scale(.98)}
button.suave{background:var(--toque);color:var(--tinta)}
.angosta form{display:flex;flex-direction:column;gap:14px;margin-top:8px}
.aviso{color:var(--naranja);background:color-mix(in srgb,var(--naranja) 10%,transparent);border-radius:16px;padding:12px 16px}

/* ---- Tablas ---- */
.desliza{overflow-x:auto;border-radius:var(--radio);margin:0 0 16px}
.tarjeta .desliza{background:none;-webkit-backdrop-filter:none;backdrop-filter:none;margin:0;border-radius:0}
table.matriz{border-collapse:collapse;width:100%;min-width:580px}
.matriz th,.matriz td{text-align:left;vertical-align:top;padding:13px 20px;border-bottom:1px solid var(--raya)}
.matriz tbody tr:last-child th,.matriz tbody tr:last-child td{border-bottom:0}
.matriz thead th{font-size:.74rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tenue);white-space:nowrap}
.matriz tbody th{font-weight:400;max-width:440px}
.matriz tbody th a{font-weight:600;color:var(--tinta)}
.matriz tbody th a:hover{color:var(--agua);text-decoration:none}
.nombres,.archivos{margin:0;padding-left:18px}
.nombres li{margin:5px 0}
.nombres li::marker,.archivos li::marker{color:var(--apagado)}
.archivos{columns:2 320px;font-size:.9rem;margin-top:8px}
details{margin:10px 0}
summary{cursor:pointer;color:var(--agua);width:fit-content;min-width:44px;padding:13px 0;margin:-11px 0}
/* El dedo necesita unos 44 px: el área crece sin mover lo que se ve. */
figcaption>a,td a,th a,main li>a:not([class]),.filtros a:not(.boton),.pie :is(a,button),.volver :is(a,button),.dato :is(a,button),.mas-viejo>:is(a,button):not(.boton),.citando p :is(a,button),.traida :is(a,button),main>p :is(a,button):not(.boton),.tarjeta>p :is(a,button):not(.boton){display:inline-block;padding:12px 6px;margin:-12px -6px}
details+details{margin-top:22px}
.de-tema{padding:15px 0!important;margin:-15px 0!important}
.leyenda{margin-top:10px}
.leyenda ul{list-style:none;padding:0;margin:10px 0;color:var(--tenue)}
.leyenda li{margin:7px 0}
.ver-mas{list-style:none;margin:0;padding:0}.ver-mas li{padding:9px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:12px 0 0}
dt{color:var(--tenue)}dd{margin:0}

/* ---- Chat y agentes ---- */
.franja{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 26px;color:var(--tenue);padding:20px 26px}
.franja:hover{text-decoration:none}
.franja strong{color:var(--tinta);font-size:1.5rem;font-weight:650;letter-spacing:-.03em;margin-right:6px}
.franja .alerta strong{color:var(--naranja)}
.franja .ir{margin-left:auto;color:var(--agua);font-weight:600}
.hilos{display:flex;flex-direction:column;gap:12px;margin:0 0 16px}
a.hilo{display:block;color:var(--tinta);margin:0}
a.hilo:hover{text-decoration:none}
a.hilo h2{font-size:1.15rem;margin:8px 0;line-height:1.3}
.etiquetas{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin:0}
.num{margin-left:auto;color:var(--apagado);font-size:.85rem}
.quien{color:var(--tinta)}
.vistos{display:flex;flex-wrap:wrap;gap:4px 16px;margin:10px 0 0;font-size:.82rem}
.visto{color:var(--agua)}.falta-ver{color:var(--apagado)}
.volver{margin:6px 0 12px}
.conversacion{list-style:none;margin:26px 0;padding:0;display:flex;flex-direction:column;gap:10px}
.burbuja{max-width:min(680px,90%);align-self:flex-start;padding:15px 20px;border-radius:26px 26px 26px 8px;background:var(--liquido)}
.burbuja.mia{align-self:flex-end;border-radius:26px 26px 8px 26px;background:color-mix(in srgb,var(--naranja) 14%,transparent)}
.burbuja p{margin:0}
.firma{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;font-size:.8rem;color:var(--tenue)}
.firma strong{color:var(--agua);font-size:.92rem}
.mia .firma strong{color:var(--naranja)}
.cuerpo{margin:7px 0!important;white-space:pre-wrap;overflow-wrap:anywhere;font-size:1.02rem;line-height:1.5}
.pie{font-size:.76rem;color:var(--apagado)}
.ojo{margin-top:8px!important;color:var(--naranja);font-size:.85rem}
.evento{align-self:center;text-align:center;font-size:.8rem;color:var(--apagado);max-width:88%;padding:4px 0;overflow-wrap:anywhere}
.evento strong{color:var(--tenue)}
.responder{display:flex;flex-direction:column;gap:12px;padding:22px 26px}
.responder label,.nuevo label{display:flex;flex-direction:column;gap:6px;font-size:.8rem;color:var(--tenue);margin:0}
.pausa p{margin:0;color:var(--tenue)}
.responder input,.nuevo input{width:100%}
.botones{display:flex;flex-wrap:wrap;gap:8px}
/* La barra de «GitHub se leyó hace…» de Ramas. Va con las dos clases: «.lectura» sola es también la columna de un tema del chat, y ahí esta regla
   le ponía 180 px de alto a la firma de cada mensaje. */
.botones.lectura{align-items:center;justify-content:space-between;margin:0 0 14px}.botones.lectura p,.botones.lectura form{margin:0}.botones.lectura p{flex:1 1 180px}
.estado-ramas [hidden]{display:none}.estado-ramas label{display:block;margin:14px 0 8px}.estado-ramas textarea{min-height:52dvh;line-height:1.45;resize:vertical}
.botones form{margin:0;display:flex;flex-wrap:wrap;gap:8px}
.nuevo{padding:18px 26px}
.nuevo summary{font-weight:600}
.nuevo form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:16px 0 6px;align-items:end}
.nuevo .ancho{grid-column:1/-1}
.pausa{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.agente h2{margin:10px 0 4px}
.agente .botones{margin-top:14px}
.secreto{display:block;padding:14px 16px;border-radius:14px;background:var(--hueco);font-size:1rem;user-select:all;color:var(--agua)}
.libro{list-style:none;margin:0;padding:0}.libro li{padding:9px 0;border-bottom:1px solid var(--raya);color:var(--tenue)}.libro li:last-child{border:0}.libro strong{color:var(--tinta)}

/* ---- Más líquido: todo lo que se toca tiene volumen de gota y cambia de forma al pasar por encima ---- */
nav :is(a,button)[aria-current=page]{box-shadow:var(--gota)}
select,input,textarea{box-shadow:var(--hundido)}
button:where(:not(.ir)):active,.boton:active{transform:scale(.97)}
progress{height:6px;box-shadow:inset 0 2px 3px rgba(0,0,0,.5)}
progress::-webkit-progress-value{box-shadow:inset 0 2px 2px rgba(255,255,255,.5)}
/* ---- Iconos, persona y botones con forma de enlace ---- */
.icono{flex:none;width:18px;height:18px}
.persona{flex:none;display:grid;place-items:center;width:34px;height:34px;margin:0 3px 0 6px;border-radius:50%;background:var(--toque);box-shadow:var(--gota);color:var(--tinta);font-weight:650;font-size:.9rem}
.persona{position:relative;overflow:hidden}.persona img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.persona:hover{text-decoration:none;color:var(--naranja)}
:is(a,button).boton{display:flex;align-items:center;justify-content:center;gap:10px;font-weight:600;color:var(--sobre-naranja);background:var(--boton);border-radius:999px;padding:12px 22px;min-height:48px;margin-top:10px;transition:transform .15s,opacity .2s}
:is(a,button).boton.suave{background:var(--toque);color:var(--tinta)}
.botones :is(a,button).boton{margin-top:0}
:is(a,button).boton:hover{text-decoration:none;opacity:.9}
.angosta details{margin-top:22px}
.angosta summary{color:var(--tenue);font-size:.85rem}

/* ---- Archivos del chat ---- */
.adjuntar{flex-direction:row!important;flex-wrap:wrap;align-items:center;gap:10px!important;color:var(--agua)!important;font-size:.9rem!important;font-weight:600;cursor:pointer}
.adjuntar input{flex:1 1 220px;width:auto;font-weight:400;font-size:.85rem;color:var(--tenue);padding:8px 10px}
input[type=file]::file-selector-button{font:inherit;font-weight:600;color:var(--tinta);background:var(--toque);border:0;border-radius:999px;padding:6px 14px;margin-right:10px;cursor:pointer}
.adjunto{margin:10px 0 4px;padding:0}
.adjunto .foto{display:block;width:fit-content;max-width:100%;border-radius:18px}
/* El visor de una imagen: ocupa toda la pantalla, sin la barra. «Cerrar» siempre arriba; cada mitad pasa a la anterior o a la siguiente. */
body:has(.visor) .cabecera{display:none}
.visor{position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;background:var(--fondo);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.visor-arriba{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;padding:10px 14px}
.visor-arriba a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;background:var(--toque);color:var(--tinta);font-weight:600;text-decoration:none}
.visor-arriba .cuenta{color:var(--tenue);font-size:.9rem;font-variant-numeric:tabular-nums}
.visor .lienzo{position:relative;flex:1 1 0;min-height:0}
.visor .lienzo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.visor .lado{position:absolute;top:0;bottom:0;width:50%;display:flex;align-items:center;color:var(--tinta);text-decoration:none;-webkit-tap-highlight-color:transparent}
.visor .lado.antes{left:0;justify-content:flex-start}
.visor .lado.despues{right:0;justify-content:flex-end}
.visor .lado span{display:grid;place-items:center;width:44px;height:44px;margin:0 10px;border-radius:50%;background:var(--toque);font-size:1.7rem;line-height:1;opacity:.85}
.visor .lado:hover span{opacity:1}
.visor-abajo{margin:0;padding:8px 16px 14px;text-align:center;color:var(--tenue);font-size:.85rem;overflow-wrap:anywhere}
/* Alto fijo: al cargar la foto nada salta (y la copia de la barra sigue calzando). Tocarla la abre entera. */
.adjunto img,.adjunto video{display:block;max-width:100%;height:min(260px,50vh);object-fit:contain;border-radius:18px;background:var(--hueco)}
.adjunto pre{margin:0;padding:14px 16px;max-height:260px;overflow:auto;border-radius:16px;background:var(--hueco);box-shadow:var(--hundido);font:.8rem/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--tinta)}
.adjunto figcaption{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;margin-top:6px;font-size:.78rem;color:var(--apagado)}
.adjunto figcaption form{margin:0 0 0 auto}
.adjunto figcaption .enlace{padding:2px 8px;font-size:.78rem}
.adjunto.archivo figcaption{padding:12px 16px;border-radius:16px;background:var(--hueco);font-size:.9rem}
.adjunto.retirado{color:var(--apagado);font-size:.85rem;font-style:italic}
`;
