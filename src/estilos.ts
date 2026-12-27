/**
 * La hoja de estilos del panel: líquido, oscuro y mínimo (decisiones del 2026-12-21). Fondo gris oscuro y solo tres
 * colores: gris, naranja (atención y acción) y aguamarina (lo que está bien y lo que se toca). Superficies sin borde.
 * Líquido, no solo vidrio: lo que pasa detrás de la barra se dobla (refracción), en Chromium con `backdrop-filter: url(#…)`.
 * En pantalla ancha, con el filtro de la cabecera de D'CASA; en el celular, con un lente que solo dobla las orillas de arriba y
 * de abajo, como la barra de iOS 26. Los filtros viven en el HTML (LENTES); no hace falta JavaScript.
 * Safari (todo iPhone) y Firefox CONTESTAN que sí a `@supports (backdrop-filter:url(#a))` pero no lo dibujan: por eso no
 * basta con preguntar, hay que apartarlos (SABE_DOBLAR). Ahí el líquido se hace sin doblar: una copia
 * de la página dentro de la píldora (`.reflejo`), a la que sí se le puede poner el lente. Quien
 * pide menos transparencia recibe superficies sólidas, y quien pide menos movimiento, el líquido quieto.
 */

/**
 * El lente de la barra, en el celular y en pantalla ancha: agua puesta encima de la página. En el centro no toca nada; hacia el
 * borde ENSANCHA lo que pasa por debajo, cada vez más, y lo deja pegado al filo. En los cuatro lados.
 *
 * Cada escalón es [hasta dónde llega desde el filo, cuántos puntos trae de más adentro]. Si de un escalón al siguiente baja MÁS de
 * lo que se avanza, la imagen se da la vuelta (el lente anterior lo hacía: en vez de letras se veían rayas azules, al revés).
 * Por eso solo el último pelo del filo refleja y el resto ensancha: lo comprueba una prueba.
 *
 * El mapa se arma con rellenos y un desenfoque: sin ruido ni imagen aparte, que es lo que costaba. El lado derecho se hace
 * corriendo rellenos a la izquierda porque el filtro no sabe cuánto mide la barra.
 */
export const ALTO_BARRA = 60;
type Escalon = readonly [hasta: number, trae: number];
export const ARRIBA_Y_ABAJO: readonly Escalon[] = [[2, 11], [6, 8.2], [11, 5], [17, 2]];
export const A_LOS_LADOS: readonly Escalon[] = [[3, 13], [9, 8.6], [16, 4.8], [24, 1.8]];
const SUAVE = 2.4;
/** Cuánto se separan los colores donde el lente dobla: el rojo se dobla este tanto más y el azul este tanto menos. Muy poco. */
export const CROMA = 0.03;
export const FUERZA = 2 * Math.max(...[...ARRIBA_Y_ABAJO, ...A_LOS_LADOS].map(([, trae]) => trae));

/** `k` lo encoge parejo (mismo dibujo con menos puntos): en Safari cuesta según cuántos procesa. */
const lente = (id: string, k: number): string => {
  const n = (x: number): string => String(Math.round(x * 1000) / 1000);
  const tono = (trae: number, signo: number): number => Math.round(128 + (signo * 127 * trae * 2) / FUERZA);
  const primitivas: string[] = [], capas: string[] = [];
  const relleno = (color: string, sitio: string): void => {
    primitivas.push(`<feFlood flood-color="rgb(${color})" ${sitio}result="p${capas.length}"/>`);
    capas.push(`p${capas.length}`);
  };
  // Derecha: el escalón del filo debajo, y encima cada uno corrido hacia la izquierda hasta donde acaba el anterior.
  relleno(`${tono(A_LOS_LADOS[0][1], -1)},128,128`, "");
  A_LOS_LADOS.forEach(([hasta], i) => {
    const sigue = A_LOS_LADOS[i + 1];
    primitivas.push(`<feFlood flood-color="rgb(${sigue ? tono(sigue[1], -1) : 128},128,128)" result="c${i}"/><feOffset in="c${i}" dx="${n(-hasta / k)}" result="p${capas.length}"/>`);
    capas.push(`p${capas.length}`);
  });
  for (const [hasta, trae] of [...A_LOS_LADOS].reverse()) relleno(`${tono(trae, 1)},128,128`, `x="0" width="${n(hasta / k)}" `);
  for (const [hasta, trae] of [...ARRIBA_Y_ABAJO].reverse()) {
    relleno(`128,${tono(trae, 1)},128`, `y="0" height="${n(hasta / k)}" `);
    relleno(`128,${tono(trae, -1)},128`, `y="${n((ALTO_BARRA - hasta) / k)}" height="${n(hasta / k)}" `);
  }
  // Un color: la imagen doblada con su propia fuerza, y de ella solo ese canal. Sumados dan la imagen entera donde nada se dobla.
  const color = (nombre: string, fuerza: number, canal: string): string =>
    `<feDisplacementMap in="SourceGraphic" in2="mapa" scale="${n(fuerza)}" xChannelSelector="R" yChannelSelector="G" result="d-${nombre}"/>` +
    `<feColorMatrix in="d-${nombre}" type="matrix" values="${canal}" result="${nombre}"/>`;
  return (
    `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
    primitivas.join("") +
    `<feMerge result="escalones">${capas.map((c) => `<feMergeNode in="${c}"/>`).join("")}</feMerge>` +
    `<feGaussianBlur in="escalones" stdDeviation="${n(SUAVE / k)}" edgeMode="duplicate" result="mapa"/>` +
    color("rojo", (FUERZA * (1 + CROMA)) / k, "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0") +
    color("verde", FUERZA / k, "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0") +
    color("azul", (FUERZA * (1 - CROMA)) / k, "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0") +
    `<feBlend in="rojo" in2="verde" mode="screen" result="rv"/><feBlend in="rv" in2="azul" mode="screen"/></filter>`
  );
};

/** Los filtros del líquido. Van una vez en cada página, justo al abrir el cuerpo. */
export const LENTES =
  `<svg class="lentes" aria-hidden="true" focusable="false" width="0" height="0">` +
  lente("lente", 1) +
  lente("lente-tercio", 3) +
  `</svg>`;

/** Solo quien de verdad dobla el fondo (Chromium). `-apple-system-body` lo entiende Safari y nadie más; `-moz-…`, Firefox. */
export const SABE_DOBLAR = "(backdrop-filter:url(#a)) and (not (font:-apple-system-body)) and (not (-webkit-touch-callout:none)) and (not (-moz-appearance:none))";

/** El tema claro: los mismos tres colores, con el naranja y el aguamarina más hondos para que se lean sobre claro. */
const CLARO = `color-scheme:light;
--fondo:#e9e9e6;--tinta:#191a1b;--tenue:#47494c;--apagado:#4f5154;
--naranja:#873801;--boton:#c2540a;--agua:#065a50;--dibujo:#0a8a7a;--sobre-dibujo:#fff;
--liquido:linear-gradient(155deg,rgba(255,255,255,.86),rgba(255,255,255,.52) 62%);
--gota:inset 0 30px 36px -32px rgba(255,255,255,1),inset 0 -22px 30px -28px rgba(0,0,0,.07);
--hueco:rgba(0,0,0,.055);--hueco-fuerte:rgba(0,0,0,.09);--hundido:inset 0 10px 14px -12px rgba(0,0,0,.16),inset 0 -12px 16px -16px rgba(255,255,255,.9);
--raya:rgba(0,0,0,.09);--toque:rgba(0,0,0,.07);--velo:rgba(255,255,255,.5);--solido:#f6f6f4;--sobre-naranja:#fff;
--tinte:rgba(233,233,230,.78);--destello:rgba(255,255,255,.55);--tinte-orilla:rgba(233,233,230,.12);--pestana:rgba(0,0,0,.085);--filo:inset 0 .5px 0 rgba(255,255,255,.95),inset 0 -.5px 0 rgba(255,255,255,.7),inset 0 0 0 .5px rgba(0,0,0,.05),0 0 24px rgba(0,0,0,.08)`;

export const ESTILOS = `
/* Tres colores y nada más: gris (fondo y texto), naranja (lo que pide atención y la acción) y aguamarina (lo que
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

/* ---- Ajustes ---- */
.seccion{margin:34px 0 8px;font-size:1.4rem;letter-spacing:-.02em}
.tarjeta>form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;align-items:end;margin-top:16px}
.tarjeta>form label{display:flex;flex-direction:column;gap:6px;font-size:.8rem;color:var(--tenue)}
.tarjeta>form .ancho{grid-column:1/-1}
.tarjeta>form button{justify-self:start}
.opciones{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.opciones legend{font-size:.8rem;color:var(--tenue);padding:0;margin-bottom:8px}
.opciones label{flex:1 1 150px;position:relative;cursor:pointer}
.opciones input{position:absolute;opacity:0;width:100%;height:100%;min-height:0;margin:0;cursor:pointer}
.opciones span{display:block;text-align:center;padding:12px 14px;border-radius:18px;background:var(--hueco);box-shadow:var(--hundido);color:var(--tenue);font-size:.92rem;transition:background .2s,color .2s,border-radius .6s cubic-bezier(.34,1.56,.64,1)}
.opciones input:checked+span{background:var(--toque);box-shadow:var(--gota);color:var(--tinta);font-weight:600;border-radius:24px 16px 22px 18px}
.opciones input:focus-visible+span{outline:2px solid var(--agua);outline-offset:3px}
.lista{list-style:none;margin:0;padding:0}.lista li{padding:8px 0;color:var(--tenue)}.lista .chip{display:inline-block;min-width:52px}
.salir{margin:30px 0 0}
.pasos{margin:10px 0 0;padding-left:22px;color:var(--tenue)}.pasos li{padding:7px 0}.pasos strong{color:var(--tinta)}

.apilado{display:flex;flex-direction:column;gap:12px;margin:10px 0 4px}.apilado label{display:flex;flex-direction:column;gap:6px;font-size:.8rem;color:var(--tenue)}.apilado input{width:100%}
.enlinea{display:inline-block;margin-left:10px}.enlinea button{min-height:36px;padding:6px 14px}
.conexion{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0 0;padding:12px 14px;border-radius:16px;background:var(--velo);color:var(--tenue);font-size:.85rem}.conexion strong{color:var(--agua)}.conexion button{min-height:38px;padding:6px 16px;flex:none}
.elegir{display:flex;flex-direction:column;gap:10px}.apilado label.eleccion{flex-direction:row;align-items:center;gap:14px;padding:14px 18px;border-radius:22px;background:var(--velo);box-shadow:var(--gota);font-size:1rem;line-height:1.35;color:var(--tinta);cursor:pointer;transition:background .2s,border-radius .5s}.apilado label.eleccion input{width:22px;height:22px;min-height:0;padding:0;flex:none;accent-color:var(--naranja);box-shadow:none;background:none}.eleccion .tenue{font-size:.85rem}.eleccion:has(input:checked){background:var(--toque);border-radius:26px 18px 24px 20px}
.estado-version{margin:2px 0 12px;font-size:1.02rem;font-weight:600;line-height:1.35}.estado-version.bien,strong.bien{color:var(--agua)}.estado-version.alerta,strong.alerta{color:var(--naranja)}
.rotulo{display:inline-block;min-width:5.2em;margin-right:8px;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--apagado)}
.atrasos,.linea{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}.atrasos li{display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}.atrasos span{font-size:.85rem}
.linea li{display:grid;grid-template-columns:7.5em 1fr;gap:12px;align-items:baseline;line-height:1.4;overflow-wrap:anywhere}.linea li>span:first-child{font-size:.82rem}
@media(max-width:560px){.linea li{grid-template-columns:1fr;gap:0}}
.rejilla+.filtros{margin-top:16px}
.salas{display:flex;gap:8px;overflow-x:auto;padding:4px 2px 10px;margin:0 -2px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.salas::-webkit-scrollbar{display:none}.salas .boton{flex:none;white-space:nowrap}
span.cuenta{display:inline-block;min-width:1.5em;margin-left:4px;padding:0 6px;border-radius:999px;background:rgba(127,127,127,.22);font-size:.78rem;text-align:center}
.chip.sala{color:var(--agua)}
.equipo ul{list-style:none;margin:0 0 10px;padding:0;display:flex;flex-direction:column;gap:6px}
.avatar{position:relative;flex:none;display:inline-grid;place-items:center;width:36px;height:36px;border-radius:50%;overflow:hidden;background:color-mix(in srgb,var(--agua) 20%,var(--fondo));color:var(--agua);font-size:.78rem;font-weight:700;letter-spacing:.02em;line-height:1;box-shadow:var(--gota)}
.avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.avatar.humano{background:color-mix(in srgb,var(--naranja) 20%,var(--fondo));color:var(--naranja)}
.avatar.grande{width:56px;height:56px;font-size:1.1rem}
.avatar.enorme{width:92px;height:92px;font-size:1.8rem}
.avatar.cerca{outline:3px solid var(--agua);outline-offset:3px}
.caras{display:flex;flex:none}.caras .avatar+.avatar{margin-left:-10px}.caras .avatar{outline:2px solid var(--fondo)}.agente{scroll-margin-top:90px}
.ultimo{display:flex;align-items:flex-start;gap:12px;margin:12px 0}.ultimo p{margin:0;min-width:0;overflow-wrap:anywhere;line-height:1.45}.ultimo .humano{color:var(--naranja)}.ultimo .avatar.humano{color:var(--naranja)}
.gente{display:flex;gap:6px;overflow-x:auto;padding:8px 6px 10px;margin:0 -6px 8px;scrollbar-width:none}
.gente :is(a,button){flex:none;width:88px;display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 4px;border-radius:22px;color:var(--tenue);font-size:.78rem;text-align:center;line-height:1.25}
.gente :is(a,button) span:last-child{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.gente :is(a,button):hover{text-decoration:none}.gente :is(a,button)[aria-current]{background:var(--liquido);color:var(--tinta)}
.turno{display:flex;align-items:flex-start;gap:10px;align-self:flex-start;max-width:min(740px,96%)}
.turno.mio{flex-direction:row-reverse;align-self:flex-end}.turno .burbuja{max-width:none;border-radius:8px 26px 26px 26px}.turno.mio .burbuja{border-radius:26px 8px 26px 26px}.turno .avatar{margin-top:8px}
.ficha{display:flex;align-items:center;gap:16px;margin:10px 0}.ficha h1,.ficha h2{margin:0;min-width:0;overflow-wrap:anywhere}
.equipo li{display:flex;align-items:center;gap:12px}
.mencion{color:var(--agua);font-weight:650}.mencion.humano{color:var(--naranja)}.mia .mencion{color:var(--agua)}
/* Un nombre o un código dentro del texto se toca con el dedo: crece lo que recibe el toque, no el renglón. */
.cuerpo :is(a,button):is(.mencion,.trae){padding:13px 4px;margin:-13px -4px}
.trae{color:var(--agua)}.rota{color:var(--naranja)}
.turno,.evento{scroll-margin-top:90px}.turno:target .burbuja{background:color-mix(in srgb,var(--agua) 14%,var(--fondo))}
.traidos{display:flex;flex-direction:column;gap:8px;margin:10px 0}
.traido{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:18px;background:var(--hueco);color:var(--tinta);font-size:.86rem;line-height:1.4;max-width:460px}.traido:hover{text-decoration:none}
.traido img{flex:none;width:64px;height:64px;object-fit:cover;border-radius:12px}
.traido>span{min-width:0;overflow-wrap:anywhere}.traido strong{display:block}.traido span span{color:var(--tenue)}
.te-mencionan{margin-bottom:20px}.te-mencionan h2{color:var(--naranja);margin:0 0 8px}.te-mencionan ul{list-style:none;margin:0;padding:0}
.te-mencionan :is(a,button){display:flex;gap:12px;padding:10px 0;color:var(--tinta);line-height:1.45}.te-mencionan :is(a,button):hover{text-decoration:none}.te-mencionan :is(a,button)>span:last-child{min-width:0;overflow-wrap:anywhere}.te-mencionan .tenue{display:block}
.elegir summary{min-height:44px;display:flex;align-items:center;color:var(--agua);font-weight:600;cursor:pointer}
.fichas{display:flex;flex-wrap:wrap;gap:8px;padding:6px 2px}
.elegir label.ficha-chica{position:relative;display:inline-flex;flex-direction:row;align-items:center;gap:10px;min-height:44px;max-width:100%;padding:5px 16px 5px 6px;border-radius:999px;background:var(--velo);color:var(--tinta);font-size:.88rem;cursor:pointer}
.elegir label.ficha-chica>input+span:not(.avatar){padding-left:10px}.ficha-chica span:last-child{min-width:0;overflow-wrap:anywhere}
.elegir input[type=checkbox]{position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0}
.elegir label:has(:checked){background:var(--agua);color:var(--fondo)}.elegir label:has(:checked) .avatar{background:var(--fondo)}
.elegir label:has(:focus-visible){outline:2px solid var(--naranja);outline-offset:2px}
.miniaturas{display:flex;gap:10px;overflow-x:auto;padding:6px 2px 12px}
.elegir .miniaturas label{position:relative;flex:none;width:104px;padding:6px;border-radius:18px;background:var(--velo);font-size:.72rem;cursor:pointer;overflow-wrap:anywhere}
.miniaturas img,.hoja{width:92px;height:92px;object-fit:cover;border-radius:13px;background:var(--hueco)}.hoja{display:grid;place-items:center;text-transform:uppercase;font-weight:700;font-size:.9rem}
.elegir .miniaturas label:has(:checked){background:var(--agua);color:var(--fondo)}
.elegir .fichas{max-height:300px;overflow-y:auto}
.citando p{margin:0 0 6px!important}
.casilla{flex-direction:row!important;align-items:center;gap:10px}.nuevo .casilla input{width:20px;height:20px;min-height:0;padding:0;margin:0;box-shadow:none;accent-color:var(--agua)}
.rejilla+.tarjeta{margin-top:16px}.tarjeta form.apilado{display:flex;flex-direction:column;align-items:stretch;gap:12px;margin-top:28px;text-align:left}.tarjeta form.apilado label{display:flex;flex-direction:column;align-items:stretch;gap:6px;width:100%}.tarjeta form.apilado input,.tarjeta form.apilado select{width:100%;min-width:0}.tarjeta form.apilado button{align-self:flex-start}.nombres form{display:block;margin:8px 0 16px}
.clases{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}.clases li{display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.4}.clases form{margin:0;flex:none}.clases button{min-height:38px;padding:6px 16px}.clases .tenue{font-size:.85rem}
.aviso.bien{color:var(--agua);background:var(--velo)}
.botones select{min-height:44px}
@media (max-width:640px){main{padding:14px 14px 56px}.cabecera{padding:10px 14px;gap:8px}.marca{padding:8px 14px;font-size:1.05rem}.filtros label{flex:1 1 140px}nav :is(a,button),.enlace{padding:7px 12px}.cifras strong{font-size:1.4rem}.burbuja{max-width:94%}.franja .ir{margin-left:0;flex:1 1 100%}button:where(:not(.ir)){min-height:46px}.botones button{flex:1 1 auto}}
/* En el celular el menú baja al pie, como en una aplicación: cinco pestañas con icono, al alcance del pulgar. */
/* Lo que comparten la barra del celular y la de pantalla ancha: va escrito una sola vez, para que no se vuelvan a separar. */
/* La cápsula de la pestaña marcada es una pieza aparte (.pastilla): al cambiar de página, el navegador la lleva de un icono al otro. */
.pastilla{display:block;position:absolute;inset:6px -5px;z-index:-1;border-radius:999px;background:var(--pestana);view-transition-name:pestana}
/* Al tocar otra pestaña se enciende ahí una cápsula tenue en el acto, y se queda hasta que llega la página (en el teléfono
   :hover queda puesto tras el toque). Cambia solo el color de fondo: si apareciera algo nuevo, iOS pediría un segundo toque. */
nav :is(a,button)::before{content:"";position:absolute;inset:6px -5px;z-index:-1;border-radius:999px;background-color:transparent;transition:background-color .1s}
nav :is(a,button):not([aria-current],.rama):is(:hover,:active)::before{background-color:var(--toque)}
/* En el celular las pestañas van pegadas: la sombra del toque es un círculo alrededor del icono, para que no se monte sobre la
   cápsula de la marcada (el dueño lo vio en su iPhone, 2026-12-24). */
@media (max-width:640px){nav :is(a,button)::before{inset:6px calc(50% - 24px)}}
nav :is(a,button):focus-visible{outline-offset:-8px;border-radius:999px}
@media (max-width:640px){
nav{position:fixed;left:var(--lado);right:var(--lado);height:60px;bottom:var(--pie);z-index:6;flex:none;padding:0 10px;border-radius:30px;transform-origin:50% 50%;box-shadow:none}
nav ul{justify-content:space-between;overflow:visible;gap:0;height:100%}
nav li{flex:1 1 0;min-width:0;height:100%}nav button{width:100%}
nav :is(a,button){position:relative;height:100%;justify-content:center;padding:0;border-radius:0;color:var(--tinta);-webkit-tap-highlight-color:transparent}
nav :is(a,button) .icono{width:28px;height:28px;transition:transform .14s}
nav :is(a,button):active .icono{transform:scale(.86)}
/* El nombre de cada pestaña sigue ahí para quien usa lector de pantalla; a la vista quedan solo los iconos. */
nav :is(a,button) span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
nav :is(a,button):is([aria-current=page],.rama){color:var(--naranja);background:none;box-shadow:none}
/* Con teclado: el aro del foco va por dentro de la píldora y con su forma. Con colores forzados (alto contraste): un borde y la marcada con el color de selección. */
@media (forced-colors:active){nav{border:1px solid CanvasText}nav :is(a,button):is([aria-current=page],.rama){forced-color-adjust:none;color:Highlight}}
.solo-ancho,.persona,.logo{display:none}
main{padding-bottom:calc(120px + env(safe-area-inset-bottom,0px))}
.cabecera{padding-top:calc(10px + env(safe-area-inset-top,0px))}
.tarjeta>form{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
/* El chat continuo: ocupa la pantalla, la ventana abre en lo último y la caja queda siempre a la mano. */
main:has(.charla){padding-top:8px;padding-bottom:14px}
.charla{display:flex;flex-direction:column;gap:8px;height:calc(100dvh - 112px);min-height:420px;max-width:860px;margin:0 auto}
.lado,.centro{display:contents}
:is(.charla,.lado,.centro)>*{flex:none}.charla .salas{margin:0 -2px;padding:4px 2px}.charla .salas .boton{margin:0;min-height:40px;padding:8px 16px;font-size:.9rem}
.oculto{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.gente.chica{margin:0 -4px;padding:6px 4px 4px;gap:2px}.gente.chica :is(a,button){width:70px;gap:6px;padding:4px 2px;font-size:.7rem}.gente.chica :is(a,button) span:last-child{-webkit-line-clamp:1}
.charla .ventana{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column-reverse;border-radius:26px;background:var(--hueco);padding:0 12px;scrollbar-width:thin}
.tira{flex:none;padding:12px 0}.charla .conversacion{margin:0;gap:12px}
/* La línea de lo que falta por leer, y el botón que baja a lo último (sale al subir; con lo que queda por leer al lado). */
.nuevos{scroll-margin-top:96px;align-self:stretch;display:flex;align-items:center;gap:12px;margin:10px 0 6px;color:var(--naranja);font-size:.82rem;font-weight:600}.nuevos::before,.nuevos::after{content:"";flex:1;height:1px;background:currentColor;opacity:.45}
.al-final{position:sticky;bottom:8px;z-index:2;height:0;margin:0;display:flex;justify-content:flex-end;align-items:flex-end;visibility:hidden}.con-guion .lejos .al-final,.al-final:has(.ir,a){visibility:visible}
.al-final>*{position:relative;display:grid;place-items:center;width:44px;height:44px;min-height:0;padding:0;border-radius:50%;background:var(--solido);color:var(--tinta)}.al-final .icono{width:22px;height:22px;margin:0}
.al-final>[data-quedan]::after{content:attr(data-quedan);position:absolute;top:-7px;right:0;min-width:21px;height:21px;padding:0 6px;border-radius:999px;background:var(--naranja);color:var(--sobre-naranja);font-size:.75rem;font-weight:700;line-height:21px;text-align:center}
.es-nuevo{color:var(--naranja);font-size:.8rem;font-weight:700;letter-spacing:0;white-space:nowrap}.hilo-texto p.es-nuevo{margin:3px 0 0}.hay-nuevo{margin:14px 0 6px;color:var(--naranja);font-size:.92rem;font-weight:600}
.dia{align-self:center;margin:8px 0}.dia span{display:inline-block;padding:4px 14px;border-radius:999px;background:var(--liquido);color:var(--tenue);font-size:.78rem;font-weight:600}
.charla .turno{max-width:min(660px,94%);gap:8px}.charla .turno.sigue{margin-top:-6px}.charla .turno .burbuja{padding:10px 15px 8px}.sin-cara{flex:none;width:36px}
.charla .turno.sigue .burbuja{border-radius:22px}.charla .cuerpo{line-height:1.45}.charla .pie{margin-top:4px;font-size:.74rem;text-align:right}
/* El tema, en un renglón: el título que no cabe termina en «…» (entero, al abrirlo). */
.en-tema{display:flex;gap:4px;min-width:0;font-size:.78rem;color:var(--tenue)}.en-tema span{flex:none}.en-tema .de-tema{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.de-tema{color:var(--tenue);text-decoration:underline;text-decoration-color:var(--apagado);text-underline-offset:3px}
.firma strong.humano{color:var(--naranja);background:none}
.charla .largo summary{margin:0}.largo summary{width:auto;list-style:none;color:var(--tinta);padding:0}.largo summary::-webkit-details-marker{display:none}.largo .corto{display:block}.leer{display:inline-block;margin-top:4px;color:var(--agua);font-weight:600;font-size:.85rem}
.largo[open] summary{display:none}
.cierre{background:color-mix(in srgb,var(--agua) 11%,transparent)!important}.cierre .cuerpo strong{display:inline-block;margin:6px 8px 0 0;color:var(--agua);font-size:.85rem}
.mas-viejo{text-align:center;margin:6px 0;font-size:.85rem}.mas-viejo .boton{display:inline-flex;margin:0;min-height:40px;padding:8px 18px}.vacia{text-align:center;padding:28px 12px}
.charla details,.charla .aviso{margin:0}.charla .traido>span>span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.citando p{margin:0 0 6px}
.a-donde{display:flex;align-items:center;justify-content:space-between;gap:12px}.a-donde .en-tema{flex:1;margin:0!important;font-size:.85rem}.a-donde .en-tema span:only-child{flex:0 1 auto}.a-donde>:is(a,button){flex:none;display:inline-flex;align-items:center;min-height:44px;padding:0 8px;font-size:.85rem;font-weight:600}.a-donde+.traidos{margin-top:0}
.llamados summary{font-weight:600;color:var(--naranja)}.llamados[open]{max-height:40dvh;overflow-y:auto}.llamados .tarjeta{margin:6px 0 0;padding:14px}.llamados h2{display:none}
.escribir{display:flex;flex-direction:column;gap:6px}.linea-de-escribir{display:flex;align-items:flex-end;gap:8px}
.linea-de-escribir textarea{flex:1;min-width:0;min-height:48px;max-height:32dvh;resize:none;field-sizing:content;border-radius:24px;padding:12px 18px;font-size:16px}
.linea-de-escribir button{flex:none;width:48px;height:48px;padding:0;display:grid;place-items:center}
.mas-cosas{flex:none;width:44px;height:48px;display:grid;place-items:center;margin:0;font-size:1.7rem;line-height:1;color:var(--agua);cursor:pointer;transition:transform .25s}#mas:checked+.mas-cosas{transform:rotate(45deg)}#mas:focus-visible+.mas-cosas{outline:2px solid var(--agua);border-radius:14px}
.extras-dentro{display:none}.escribir:has(#mas:checked) .extras-dentro{display:flex;flex-direction:column;gap:12px;max-height:44dvh;overflow-y:auto;padding:10px 4px}
.lleva-archivos{display:none;margin:0 6px;color:var(--agua);font-size:.85rem;font-weight:600}.escribir:has(input[type=file]:valid) .lleva-archivos{display:block}
.palabras dl{margin:14px 0 0;display:grid;gap:12px}.palabras dt{font-weight:600}.palabras dd{margin:0;color:var(--tenue)}
.faro{position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none}
.novedad{position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);left:50%;transform:translateX(-50%);z-index:70;margin:0}.novedad :is(a,button){display:inline-block;padding:10px 18px;border:0;border-radius:999px;background:var(--naranja);color:#161718;font:inherit;font-size:.9rem;font-weight:700;text-decoration:none;white-space:nowrap;cursor:pointer}
.sin-enviar{margin:0 6px;color:var(--naranja);font-size:.85rem;font-weight:600}
.rescatado textarea{min-height:140px}
.propuesta h3{margin:10px 0 4px;font-size:1.12rem;line-height:1.3;text-transform:none;letter-spacing:0;color:var(--tinta)}.propuesta .pregunta{font-weight:600;line-height:1.4;margin:6px 0}.propuesta .ficha{display:flex;gap:10px;align-items:center}.propuesta .ficha p{margin:0}.propuesta .etiquetas{margin:10px 0 0}
main form.tres{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:16px 0 12px}main form.tres button{width:100%;min-width:0;min-height:52px;padding:10px 6px;font-size:1.05rem;font-weight:650;justify-content:center;text-align:center}
.ritmo-de-agente{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:10px 0}.tarjeta>form.ritmo-de-agente label{display:flex;flex-direction:row;flex-wrap:wrap;gap:8px 10px;align-items:center;font-size:.95rem}.ritmo-de-agente select{width:auto;min-height:44px}.ritmo-de-agente button{min-height:44px}
.esperan h2{color:var(--naranja)}.esperan ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:20px}.esperan li{display:flex;gap:12px;align-items:flex-start}.esperan li>div{flex:1;min-width:0}.esperan p{margin:0}.esperan .dice{margin:2px 0 10px;line-height:1.45}.esperan .botones .boton{min-height:44px;padding:9px 20px}.esperan ul+p{margin-top:16px}
.nadie-espera{margin:0 0 16px;color:var(--tenue)}
/* Mejoras y bitácora */
.tablero{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:18px;align-items:start;margin:0 0 18px}.columna>h2{margin:0 0 2px}.columna>.tenue{margin:0 0 12px}
.mejora h3{text-transform:none;letter-spacing:0;color:var(--tinta);margin:0 0 10px;font-size:1.05rem;line-height:1.3}.mejora p{overflow-wrap:anywhere}.mejora .rotulo{display:block}
.dicen{list-style:none;margin:14px 0;padding:0;display:flex;flex-direction:column;gap:8px}.dicen li{display:flex;gap:12px;justify-content:space-between;font-size:.92rem}.dicen li>span{text-align:right}.dicen .nota{display:block;font-size:.82rem}
.dicen .alerta,.bitacora .alerta,.tarjeta p.alerta,span.alerta{color:var(--naranja)}.dicen .bien,.bitacora .bien{color:var(--agua)}
.filtros-de-bitacora{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:0 0 16px}.filtros-de-bitacora label{flex:1 1 140px}.bitacora li>span{min-width:0;overflow-wrap:anywhere}.bitacora a{color:var(--tinta)}
#bitacora,#dia,#cobertura{scroll-margin-top:80px}.cambio{margin:0 0 16px}.cambio>p{margin:0}.buscar-historial{align-items:end}.buscar-historial>label{flex:1 1 180px}.buscar-historial>details{flex:1 1 100%}.mas-filtros{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px}.mas-filtros>label{flex:1 1 140px;min-width:0}.cambio h3,.respuesta-del-dia h3{text-transform:none;letter-spacing:0;color:var(--tinta)}.cambio h3{margin:4px 0 6px;font-size:1.08rem;line-height:1.35;overflow-wrap:anywhere}.cambio h3 a{color:var(--tinta)}.cambio>.bien,.cambio strong.bien,.linea .bien,.tarjeta>p.bien{color:var(--agua)}.cambio>p+p{margin-top:6px}.explicacion{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}.archivos{margin:8px 0;padding-left:1.1em;overflow-wrap:anywhere}.archivos li{margin:6px 0}.respuesta-del-dia h3{margin:12px 0 4px}h2.aparte{margin-top:38px}fieldset{border:0;margin:0;padding:0;min-width:0}
@media (max-width:640px){main:has(.charla){padding:4px 12px 0}body:has(.charla) .marca{display:none}body:has(.charla) .cabecera{padding:0;margin:0;min-height:0}.gente.chica :is(a,button){width:48px}.gente.chica :is(a,button) span:last-child{display:none}.gente.chica :is(a,button)[aria-current]{width:auto;flex-direction:row;padding:4px 12px}.gente.chica :is(a,button)[aria-current] span:last-child{display:block}.charla{height:calc(100dvh - 76px - var(--pie) - env(safe-area-inset-top,0px))}.charla .ventana{margin:0 -4px;padding:0 8px}.charla .turno .avatar{width:32px;height:32px}.sin-cara{width:32px}}
/* Celular: la caja de escribir nunca queda bajo el menú; con el teclado abierto, el alto es para el chat. */
@media (max-width:640px){.charla{min-height:0}}
@media (max-width:640px) and (max-height:440px){body:has(.charla) nav,.charla .gente,.charla .llamados:not([open]),.charla .salas{display:none}main:has(.charla){padding-top:4px;padding-bottom:4px}.charla{height:calc(100dvh - 10px - env(safe-area-inset-top,0px))}}
@media (min-width:641px) and (max-height:520px){.cabecera{padding-top:8px;padding-bottom:6px}main:has(.charla){padding-top:0;padding-bottom:6px}.charla{height:calc(100dvh - 90px);min-height:0;gap:5px}.charla .gente{display:none}.llamados[open]{max-height:60dvh}}
/* Sin desenfoque disponible, o si la persona pide menos transparencia: superficies sólidas, mismo orden visual. */
/* En el celular baja la hoja (main), no el documento. Con el documento quieto, la barra no depende de cómo el iPhone recoloca
   lo fijo al cerrar el teclado o al esconder sus propios botones: ahí iOS 26 la dejaba a media pantalla. Es la misma forma
   que tiene D'CASA (allá baja #wrapwrap). --pie y --lado son la separación al borde de abajo y a los lados: en un iPhone de 390
   de ancho, 23 y 25, que es lo que mide la barra de Instagram (queda 11 por dentro de la franja del indicador de inicio). */
:root{--pie:max(12px,calc(env(safe-area-inset-bottom,0px) - 12px));--lado:max(22px,calc(50vw - 203px));--alto:100dvh}
/* En la app instalada en el iPhone (pantalla de inicio), «100 %» mide menos que la pantalla: le falta la franja de la hora.
   iOS ancla lo fijo al final del DOCUMENTO cuando el documento es más corto que la pantalla, así que la barra quedaba esa franja
   más arriba en todas las pantallas menos en el chat (ahí el cuerpo ya medía 100vh, y por eso el dueño la veía en su sitio).
   Con el documento de 100vh la barra cae igual en todas. En el navegador no cambia nada: ahí manda 100dvh. */
@media (display-mode:standalone){:root{--alto:100vh}}
@media (max-width:640px){
html:has(nav):not(:has(.charla)),html:has(nav):not(:has(.charla)) body{height:100%;min-height:var(--alto);overflow:hidden}
html:has(nav):not(:has(.charla)) body{timeline-scope:--pagina}
.cabecera{display:contents}
main:not(:has(.charla)){padding-top:calc(14px + env(safe-area-inset-top,0px))}
/* El chat también empieza DEBAJO de la hora y la señal del teléfono: sin esto las salas quedaban tapadas y no se podían
   tocar (la cabecera, que antes dejaba ese hueco, ya no ocupa lugar). El alto de .charla descuenta lo mismo. */
main:has(.charla){padding-top:calc(4px + env(safe-area-inset-top,0px))}
body:has(nav)>main:not(:has(.charla)){height:var(--alto);overflow-y:auto;overscroll-behavior-y:none;-webkit-overflow-scrolling:touch;scroll-timeline:--pagina block;scroll-padding-bottom:calc(76px + var(--pie))}}
/* En el celular no va el nombre arriba: la pantalla es para el contenido. */
@media (max-width:640px){.marca{display:none}}
/* LA BARRA EN PANTALLA ANCHA: la misma del celular (alto, vidrio, cápsula que viaja, naranja la marcada, se achica al bajar).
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
body:has(>main details[open]:not([data-abierto]),>main details[data-abierto]:not([open])) .reflejo{display:none}
body:has(>main details[open]:not([data-abierto]),>main details[data-abierto]:not([open])) nav{-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%)}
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
.reflejo-hoja :is(.opciones,.miniaturas) input{display:none!important}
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
@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}
/* EL CELULAR, COMPACTO (2026-12-24). El dueño: «todo muy grande… no se siente una aplicación móvil real». Medido en un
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
[aria-current=true]>span.cuenta{color:inherit;background:rgba(127,127,127,.28)}
/* MEMORIA, MEJORAS E INCIDENTES (tanda 4). El relato de un incidente se lee como texto; «sí» y «no» van lado a lado. */
.relato{margin:16px 0;line-height:1.55;overflow-wrap:anywhere}.relato>*{margin:0 0 12px}.relato :is(ul,ol){padding-left:20px}.relato .seccion{margin:16px 0 8px}.relato li{margin:0 0 8px}.relato .registro{max-height:none}
.tarjeta>form.decidir{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:16px 0;max-width:420px}.tarjeta>form.decidir button{justify-self:stretch;min-width:0;padding:8px 12px}
.mejora details.mas>summary{padding:8px 0}.mejora details.mas>summary .bien{color:var(--agua)}.mejora details.mas+.tenue{margin:8px 0 0}
li.fila.sin-mandar{padding:10px 0}.fila-estado.alerta{color:var(--naranja);font-weight:600}
.conversacion{margin:16px 0}.entrada{margin-bottom:16px}
/* INICIO Y APROBACIONES (tanda 2): la pregunta manda; qué pasa y si tiene vuelta, a la vista */
.propuesta h3.pregunta{font-size:1.16rem;font-weight:650;line-height:1.35;margin:2px 0 12px}.consecuencias{margin:12px 0 4px;display:grid;grid-template-columns:6.2em minmax(0,1fr);gap:8px 12px;align-items:baseline}.consecuencias dt{font-size:.84rem;line-height:1.35;color:var(--tenue)}.consecuencias dd{margin:0;line-height:1.45;overflow-wrap:anywhere}
.fila-dentro main form.tres,.fila-dentro form.tres{grid-template-columns:repeat(2,minmax(0,1fr))}.cambiar{margin:16px 0 0}
.contestada{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:center;justify-content:space-between}.contestada a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.negocios .fila-estado b{font-size:1.05rem;color:var(--tinta)}.negocios .resumen{margin-top:14px}.negocios .resumen h3{margin:0}.negocios .cuentas{margin:0;gap:0 16px}.negocios .cuentas a{display:inline-flex;align-items:center;min-height:40px}
.para-quien-programa{margin-top:16px;font-size:.88rem;color:var(--tenue)}.para-quien-programa ul{margin:4px 0 0;padding-left:18px}
.volver{margin:0 0 4px}
/* Nada se sale de su formulario: lo que es más ancho (fotos, fichas) se desliza o baja de renglón adentro. */
.nuevo form>*,.elegir,.fichas,.miniaturas{min-width:0;max-width:100%}.nuevo form :is(select,input,textarea){min-width:0;max-width:100%}
/* La arroba: a quién mencionar, encima de la caja de escribir (la pone src/guion_chat.ts). Sin borde y sin desenfocar el fondo (eso es solo de la barra); cada fila mide 48 para el dedo y caben seis. */
.con-arroba{position:relative}
.arroba{position:absolute;z-index:6;box-sizing:border-box;max-height:300px;overflow-y:auto;overscroll-behavior:contain;padding:6px;border-radius:var(--r-burbuja);background:var(--solido);box-shadow:var(--gota),0 14px 40px rgba(0,0,0,.28)}
.arroba[hidden],.arroba p[hidden]{display:none}
.arroba ul{list-style:none;margin:0;padding:0}
.arroba li{display:flex;align-items:center;gap:12px;min-height:48px;margin:0;padding:4px 12px 4px 8px;border-radius:var(--r-campo);color:var(--tinta);cursor:pointer;-webkit-tap-highlight-color:transparent}
.arroba li>span:last-child{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.arroba li :is(strong,small){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arroba li strong{font-size:.95rem;font-weight:600}.arroba li small{font-size:.78rem;color:var(--tenue)}
.arroba li[aria-selected=true]{background:var(--toque)}.arroba li[aria-selected=true] strong{color:var(--agua)}
@media (hover:hover){.arroba li:hover{background:var(--toque)}}
.arroba p{margin:6px 12px;font-size:.8rem}
@media (forced-colors:active){.arroba{border:1px solid CanvasText}.arroba li[aria-selected=true]{outline:2px solid Highlight;outline-offset:-2px}}
@media (max-width:640px){
main{padding-left:16px;padding-right:16px}
/* Letra: nada por debajo de 11,5. Dedo: lo que se toca mide 44; las salas y las caras del chat, 40, que van en fila. */
.chip,.etiquetas .chip.g-urgente{font-size:12px}
.burbuja .pie,.burbuja .pie button,.miniaturas span{font-size:11.5px}.pie code,.chip code,label code,span>code{font-size:11.5px}
.lista form button:where(:not(.ir)),button.suave:where(:not(.ir,.boton)),a.cuenta{min-height:44px}
.gente.chica :is(a,button){min-height:44px}
.casilla input[type=checkbox]{width:24px;height:24px}
.entrada{margin-bottom:16px}
}
/* EL TABLERO DE INICIO, el mismo en todos lados (la persona dueña: «me gusta cómo se ve en el escritorio, pero en versión móvil no
   lo veo tan atractivo»). Aquí, como va en el celular; en pantalla ancha solo cambian los tamaños (más abajo). */
.pulso{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0 18px}
.pulso a{display:block;padding:12px 12px 11px;border-radius:var(--r-burbuja);background:var(--toque);color:var(--tenue);transition:transform .18s,background .18s}
.pulso a:hover{text-decoration:none;background:var(--pestana)}
.pulso strong{display:block;font-size:1.5rem;line-height:1.1;font-weight:650;letter-spacing:-.03em;color:var(--tinta);white-space:nowrap}.pulso span{display:block;font-size:.78rem;line-height:1.3;margin-top:2px}
.pulso .llama strong{color:var(--naranja)}
.movimiento>.tenue{margin:0}.negocios-en-fila{gap:16px;margin-top:12px}
.movimiento figure{flex:1;min-width:0;margin:0;display:flex;flex-direction:column}.movimiento .barras{margin-top:auto}.movimiento figcaption{display:flex;flex-direction:column;flex:1;margin-bottom:8px;font-size:.8rem;line-height:1.35;color:var(--tenue)}.movimiento figcaption a{color:var(--tinta)}.movimiento b{color:var(--tinta);font-size:1.05rem}
.barras{height:64px;align-items:flex-end;gap:2px;margin-top:8px;border-bottom:1px solid var(--linea)}
.dia-de-barra{position:relative;flex:1;height:100%;display:flex;align-items:flex-end;justify-content:center}
.dia-de-barra i{display:block;width:100%;max-width:24px;min-height:0;border-radius:4px 4px 0 0;background:var(--dibujo);transform-origin:50% 100%}
.dia-de-barra:hover i{background:var(--agua)}
/* El número de cada día sale al pasar el ratón: en el celular no hay ratón, y ahí se salía de la pantalla. */
.dia-de-barra em{display:none}
.eje{display:flex;justify-content:space-between;margin:4px 0 0;font-size:.78rem;color:var(--apagado)}
/* Todos a la vista, en renglones: una fila que se desliza cortaba los aros por arriba y escondía al último agente. */
.presentes{list-style:none;margin:0 0 4px;padding:10px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:14px 4px}.presentes li{min-width:0}
.presentes a{display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;color:var(--tinta)}.presentes a:hover{text-decoration:none}
.presentes .avatar{width:50px;height:50px;font-size:.95rem;margin-bottom:4px}.presentes strong{font-size:.8rem;line-height:1.25;overflow-wrap:anywhere}.presentes small{font-size:.78rem;line-height:1.3;color:var(--tenue)}
.presentes li:not(.aqui,.hoy) .avatar{opacity:.45;filter:grayscale(1)}
/* Escuchar y copiar, al pie de cada mensaje. Ocupan su lugar desde el principio: al encenderlos el guion, nada salta. */
.al-pie{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:2px}.al-pie .pie{margin:0 0 0 auto}
.hacer{display:flex;flex:none;margin:-1px 0 -9px -12px;visibility:hidden}.con-guion .hacer{visibility:visible}
.hacer button{display:grid;place-items:center;width:44px;height:44px;min-height:0;padding:0 0 8px;border:0;border-radius:12px;background:none;box-shadow:none;color:var(--tenue);cursor:pointer}
.hacer button:active{background:var(--toque)}.hacer .icono{grid-area:1/1;width:19px;height:19px}
.oir .icono+.icono,.copiar .icono+.icono,.copiar[data-estado=listo] .icono,.oir[data-estado=suena] .icono{visibility:hidden}
.copiar[data-estado=listo] .icono+.icono,.oir[data-estado=suena] .icono+.icono{visibility:visible}
.hacer .oir:not([data-estado=quieto]),.hacer .copiar[data-estado=listo]{color:var(--agua)}
.oir[data-estado=carga] .icono{animation:preparando .7s ease-in-out 40 alternate}@keyframes preparando{to{opacity:.25}}
.sonando .burbuja{background:color-mix(in srgb,var(--agua) 12%,var(--fondo))}.nota-voz{margin:6px 0 4px;font-size:.82rem;color:var(--tenue)}
.voces{list-style:none;margin:14px 0;padding:0}.voces li{display:flex;align-items:center;gap:14px;padding:10px 0;border-top:1px solid var(--linea)}.voces li>span{width:112px;flex:none}.voces strong,.voces small{display:block}.voces small{color:var(--tenue);line-height:1.3}.voces audio{flex:1;min-width:0;height:44px}.reparto{display:grid;gap:10px;margin:14px 0 26px;max-width:720px}.reparto label{display:grid;grid-template-columns:minmax(96px,34%) 1fr;align-items:center;gap:12px;margin:0}.reparto select{min-width:0;width:100%;margin:0}.reparto button{justify-self:start}
.tu-equipo h3{margin:22px 0 2px;font-size:.95rem}.semana{width:100%;table-layout:fixed;border-collapse:collapse;margin:0;font-size:.8rem}.semana :is(th,td){padding:0;height:38px;border:0;text-align:center;vertical-align:middle;background:none}.semana thead th{height:26px;font-weight:500;color:var(--tenue);font-size:.78rem}.semana th:first-child{width:29%;text-align:left;font-weight:600;color:var(--tinta);line-height:1.2;padding-right:6px;overflow-wrap:anywhere}.semana thead th:first-child{color:var(--tenue);font-weight:500}
.semana td{line-height:0}.semana :is(b,i){vertical-align:middle}.semana b{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--dibujo);color:var(--sobre-dibujo);font-size:.74rem;font-weight:700;line-height:1}.semana .t1{width:20px;height:20px}.semana .t2{width:25px;height:25px}.semana .t3{width:30px;height:30px}.semana .t4{width:34px;height:34px}
.semana i{display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--linea)}.semana .leyo{width:13px;height:13px;background:none;border:2px solid var(--dibujo)}.tu-equipo>.tenue{margin:6px 0 0;font-size:.82rem}
.lo-ultimo ol{list-style:none;margin:0;padding:0}.lo-ultimo li a{display:block;padding:10px 0;color:var(--tinta);line-height:1.35}.lo-ultimo li+li{border-top:1px solid var(--linea)}.lo-ultimo li a:hover{text-decoration:none;color:var(--agua)}.lo-ultimo li span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.lo-ultimo small{color:var(--tenue)}.lo-ultimo>p{margin:10px 0 0}
.lo-ultimo li:nth-child(n+5){display:none}
/* COMPARAR: todo a la vista, sin elegir ni aplicar nada. */
.quien-tiene{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;margin:12px 0 4px}
.quien-tiene>div{padding:14px 16px;border-radius:var(--r-burbuja);background:var(--toque)}.quien-tiene strong{display:block}.quien-tiene p{margin:4px 0 0;font-size:.85rem;line-height:1.45;color:var(--tenue)}.quien-tiene b{color:var(--tinta)}
.plan{list-style:none;margin:8px 0 14px;padding:0}.plan li{display:grid;grid-template-columns:76px 36px minmax(0,1fr);gap:4px 10px;align-items:center;padding:10px 0;margin:0}.plan time{font-variant-numeric:tabular-nums;color:var(--agua);font-size:.9rem}.plan .chip{vertical-align:middle}
.invitados{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:2px 20px}.invitados .casilla{display:flex;min-height:52px;cursor:pointer}.invitados .casilla small{display:block;color:var(--tenue);font-size:.82rem}.invitados input[type=checkbox]{flex:none;width:24px;height:24px;min-height:0;margin:0;padding:0;box-shadow:none;accent-color:var(--agua)}.guardar{margin:16px 0}
.suelto{display:flex;flex-wrap:wrap;align-items:end;gap:8px 12px}.suelto p{flex:1 1 100%;margin:0}.suelto label{flex:1 1 180px}
.salas.enteras{flex-wrap:wrap;overflow:visible}
.guia{margin:-4px 0 12px;font-size:.85rem}.lado-a-lado .medidas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:22px clamp(20px,4vw,56px)}
.medidas figure{margin:0;min-width:0}.medidas figcaption strong,.medidas figcaption small{display:block}.medidas figcaption small{font-size:.82rem;color:var(--tenue)}.medidas ul{list-style:none;margin:8px 0 0;padding:0}
.medidas li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:baseline;padding:6px 0;font-size:.9rem}.medidas li>span:first-child{overflow-wrap:anywhere}.medidas li em{font-style:normal;font-size:.82rem;color:var(--tenue)}.medidas b{font-variant-numeric:tabular-nums}
.tramo{grid-column:1/-1;height:6px;border-radius:999px;background:var(--toque);overflow:hidden}.tramo i{display:block;height:100%;border-radius:999px;background:var(--agua)}
${Array.from({ length: 20 }, (_, i) => `.l${i + 1}{width:${(i + 1) * 5}%}`).join("")}
.matriz .codigo,.matriz .cambian{display:block;font-size:.78rem;color:var(--tenue)}
/* Con hasta tres negocios, la tabla entra entera en el celular: no hay que deslizarla. */
@media (max-width:640px){.matriz.cabe{table-layout:fixed;width:100%;min-width:0}.matriz.cabe :is(th,td){padding:10px 6px 10px 0;overflow-wrap:anywhere;font-size:.8rem;line-height:1.35}.matriz.cabe tbody th{font-size:.86rem}.matriz.cabe thead th:first-child{width:37%}.matriz.cabe .chip{font-size:.72rem;padding:0;white-space:normal}.matriz.cabe .codigo{font-size:.68rem}}
.areas h3{margin:0 0 4px;font-size:.95rem}.areas h3 span{font-weight:400;color:var(--tenue)}.areas section+section{margin-top:22px}.areas ul{list-style:none;margin:0;padding:0;columns:150px;column-gap:clamp(18px,3vw,48px);font-size:.9rem;line-height:1.35}.areas li{border-top:1px solid var(--linea);break-inside:avoid}.areas li a{display:block;padding:9px 0;color:var(--tinta)}.areas small{display:block;color:var(--tenue)}.areas small.alerta{color:var(--naranja)}
.sin-respuesta{margin:6px 0 0;font-size:.82rem}
/* RAMAS, DE UN VISTAZO (2026-12-26). Una barra por negocio, partida en tramos: cuántas ya se unieron y qué pasa con las demás.
   Debajo de cada barra va cada tramo con su número y su nombre: el color nunca va solo. Los anchos salen de .peso1 … .peso100. */
.total-ramas{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:0 0 8px;color:var(--tenue)}
.total-ramas strong{font-size:2rem;font-weight:650;letter-spacing:-.03em;line-height:1;color:var(--agua);white-space:nowrap}.total-ramas b{color:var(--tinta)}
.de-todos{margin:0 0 12px}
.avances{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:0 clamp(24px,3vw,56px)}
.avance{display:block;min-height:44px;padding:12px 0;border-top:1px solid var(--linea);color:var(--tinta)}.avance:hover{text-decoration:none}
.avance[aria-current=true]{padding-left:12px;box-shadow:inset 3px 0 0 var(--tinta)}
.avance-nombre{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.avance-nombre strong{min-width:0;overflow-wrap:anywhere}.avance-nombre span{font-size:.85rem;color:var(--tenue)}.avance-nombre b{font-size:1.1rem;color:var(--tinta)}
.apilada{display:flex;gap:2px;height:14px;margin:8px 0;border-radius:999px;overflow:hidden;background:var(--toque)}
.apilada i{display:block;min-width:5px;height:100%;background:var(--toque)}
.claves{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:.82rem;line-height:1.5;color:var(--tenue)}
.claves span{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.claves b{color:var(--tinta)}
.claves span::before{content:"";flex:none;width:10px;height:10px;border-radius:50%;background:var(--toque)}
.apilada .s-unida,.claves .s-unida::before{background:var(--dibujo)}
.apilada .s-espera,.claves .s-espera::before{background:var(--boton)}
.apilada .s-trabajo,.claves .s-trabajo::before{background:var(--tinta)}
.apilada .s-quieta,.claves .s-quieta::before{background:color-mix(in srgb,var(--boton) 45%,var(--fondo))}
.apilada .s-cerrada,.claves .s-cerrada::before{background:color-mix(in srgb,var(--tinta) 35%,var(--fondo))}
${Array.from({ length: 100 }, (_, i) => `.peso${i + 1}{flex:${i + 1} 1 0}`).join("")}
.avatar.nadie{background:var(--toque);color:var(--apagado)}
.fila-dentro code,.atrasos code{overflow-wrap:anywhere}
/* ESCRITORIO (2026-12-24). El dueño: «que se utilice toda la pantalla, absolutamente toda». La hoja va de lado a lado, Inicio es
   un tablero de dos columnas y el chat, tres: salas y agentes, la conversación, y de qué se habla. Lo que solo existe aquí
   lleva .solo-escritorio: en el celular ni se dibuja. */
.negocios-en-fila,.barras{display:flex}
@media (min-width:1101px){
.solo-escritorio{display:block}
.cabecera:has(nav){padding:14px 24px}
/* La barra no: mide lo que piden sus pestañas y va centrada (el dueño: «puede salir más angosto»). */
main{max-width:none;padding:18px clamp(28px,2.6vw,64px) 48px}
main:has(>.tarjeta.angosta:only-child){max-width:1120px}
:is(.entrada,.explicacion,main>p){max-width:86ch}
:is(.nuevo,.perfil,.apilado,.tarjeta>form,.adjuntar){max-width:900px}
/* Inicio */
.tablero-de-inicio{display:grid;grid-template-columns:minmax(0,1fr) clamp(340px,27vw,520px);gap:0 clamp(36px,3.4vw,72px);align-items:start}
.tablero-de-inicio>:is(h1,.pulso,.palabras,.leyenda){grid-column:1/-1}
.tablero-de-inicio :is(.lo-principal,.al-lado)>:first-child{border-top:0}
.pulso{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:1fr;gap:12px;margin:10px 0 22px}
.pulso a{padding:16px 20px}.pulso a:hover{transform:translateY(-3px)}
.pulso strong{font-size:2.1rem}.pulso span{font-size:.92rem}
.negocios-en-fila{gap:clamp(24px,2.4vw,48px);margin-top:14px}
.movimiento figcaption{flex-direction:row;gap:2px 12px;align-items:baseline;font-size:.92rem}.movimiento figcaption a{margin-right:auto}.movimiento b{font-size:1.15rem}
.movimiento figcaption{flex-wrap:wrap;flex:none}.barras{height:112px}
.dia-de-barra em{display:block;position:absolute;bottom:calc(100% + 4px);left:50%;transform:translateX(-50%);padding:4px 10px;border-radius:12px;background:var(--tinta);color:var(--fondo);font-size:.8rem;font-style:normal;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}.dia-de-barra:hover em{opacity:1}.areas ul{columns:260px}
.presentes{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:18px 8px;margin:0 0 8px;padding:10px 0 0}
.presentes .avatar{width:58px;height:58px;font-size:1.05rem;margin-bottom:6px}.presentes strong{font-size:.88rem}
.lo-ultimo li:nth-child(n+5){display:block}
/* Las listas largas, en dos columnas: a lo ancho, una fila sola deja la vista perdida entre el nombre y su estado. */
main>.franja{max-width:none}.en-columnas,.hilos,.filas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 clamp(36px,3.4vw,72px);align-items:start}
.al-lado .ver-mas{display:none}
/* Chat */
main:has(.charla){padding:4px clamp(20px,1.8vw,40px) 16px}
.charla{display:grid;grid-template-columns:250px minmax(0,1fr);gap:0 clamp(24px,2vw,44px);max-width:none;height:calc(100dvh - 108px)}
.charla .lado{display:block}
.charla :is(.lado,.de-que){min-height:0;overflow-y:auto;scrollbar-width:none;padding:6px 0}
.charla :is(.lado,.de-que) h2{margin:0 0 6px;padding:0 14px;font-size:.85rem;font-weight:600;color:var(--tenue)}.charla .gente+h2,.charla .salas+h2{margin-top:22px}
.charla .salas{flex-direction:column;gap:2px;margin:0;padding:0;overflow:visible}
.charla .salas .boton{justify-content:flex-start;width:100%;padding:8px 14px;border-radius:12px;background:none;color:var(--tinta);font-weight:500}.charla .salas .boton:hover{background:var(--toque);opacity:1}
.charla .salas .boton[aria-current=true]{background:var(--pestana);color:var(--naranja);font-weight:500}
.charla .gente.chica{flex-direction:column;gap:2px;margin:0;padding:0;overflow:visible}
.gente.chica :is(a,button){width:100%;flex-direction:row;justify-content:flex-start;gap:12px;padding:7px 12px;border-radius:12px;font-size:.92rem;text-align:left;color:var(--tinta)}.gente.chica :is(a,button):hover{background:var(--toque)}.gente.chica :is(a,button)[aria-current]{background:var(--pestana)}
.gente.chica .avatar{width:34px;height:34px}.gente.chica .avatar.cerca{outline-width:2px;outline-offset:2px}
.charla .centro{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}
.charla .ventana{background:none;border-radius:0;padding:0 14px 0 0}
.charla .turno{max-width:min(860px,88%)}
.charla .de-que{display:none}
}
@media (min-width:1360px){.charla{grid-template-columns:250px minmax(0,1fr) clamp(270px,20vw,360px)}.charla .de-que{display:block}}
.de-que ul{list-style:none;margin:0;padding:0}.de-que li :is(a,button){display:block;width:100%;text-align:left;padding:9px 14px;border-radius:12px;color:var(--tinta);line-height:1.35;font-size:.92rem}.de-que li :is(a,button):hover{background:var(--toque);text-decoration:none}.de-que li span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.de-que small{color:var(--tenue)}.de-que>p{padding:0 14px}
.b1{height:5%}.b2{height:10%}.b3{height:15%}.b4{height:20%}.b5{height:25%}.b6{height:30%}.b7{height:35%}.b8{height:40%}.b9{height:45%}.b10{height:50%}.b11{height:55%}.b12{height:60%}.b13{height:65%}.b14{height:70%}.b15{height:75%}.b16{height:80%}.b17{height:85%}.b18{height:90%}.b19{height:95%}.b20{height:100%}
/* VIDA (2026-12-24). El dueño: «todo está muerto, todo está estático». Se mueve lo que está vivo: el agente que está aquí ahora
   respira y su aro late; el que vino hoy flota; lo que llega entra. Solo transform y opacity (los mueve la tarjeta gráfica) y
   nada retrasa la página: lo escrito se lee desde el primer cuadro. Quien pide menos movimiento no recibe nada de esto. */
@media (prefers-reduced-motion:no-preference){
@keyframes flotar{50%{transform:translateY(-5px)}}
@keyframes saludar{0%,100%{transform:none}25%{transform:translateY(-6px) rotate(-7deg)}60%{transform:translateY(-3px) rotate(6deg)}}
@keyframes latir{from{transform:scale(.92);opacity:.75}to{transform:scale(1.32);opacity:0}}
@keyframes crecer{from{transform:scaleY(0)}}
@keyframes llegar{from{transform:translateY(12px) scale(.97)}}
@keyframes llamar{50%{transform:scale(1.18)}}
.gente li,.gente :is(a,button),.presentes a{--turno:0s}
:is(.gente :is(a,button),.presentes li):nth-child(3n+2){--turno:-1.3s}:is(.gente :is(a,button),.presentes li):nth-child(3n){--turno:-2.4s}
.presentes :is(.aqui,.hoy) .avatar,.gente .avatar.cerca{animation:flotar 3.8s ease-in-out var(--turno,0s) infinite}
.presentes .aqui a,.gente :is(a,button):has(.avatar.cerca){position:relative}
.presentes .aqui a::before{content:"";position:absolute;top:0;left:calc(50% - 29px);width:58px;height:58px;border-radius:50%;background:var(--dibujo);opacity:0;z-index:-1;animation:latir 2.4s ease-out var(--turno,0s) infinite}.presentes .aqui{isolation:isolate}
/* En el celular se mueven unos 20 segundos por visita y descansan: sin fin, gastan batería y rehacen la barra cuando pasan debajo. */
@media (max-width:640px){.presentes :is(.aqui,.hoy) .avatar,.gente .avatar.cerca{animation-iteration-count:5}.presentes .aqui a::before{animation-iteration-count:8}}
:is(.gente :is(a,button),.presentes a,.turno):hover .avatar{animation:saludar .6s ease-in-out}
.barras i{animation:crecer .5s cubic-bezier(.2,.8,.3,1) backwards}
.charla .conversacion>.turno:nth-last-child(-n+3) .burbuja{animation:llegar .34s cubic-bezier(.2,.9,.3,1.2)}
.por-ti{animation:llamar 2.2s ease-in-out 3}
nav .logo:hover img{animation:saludar .6s ease-in-out}
/* En pantalla ancha, arriba del todo no hay página detrás de la barra que reflejar: una luz lenta cruza el agua. En el celular
   no va, porque ahí siempre hay página detrás y gastaría batería. */
@keyframes cruzar{from,35%{transform:translateX(-100%)}to{transform:translateX(350%)}}
@media (min-width:641px){.destello{display:block;position:absolute;inset:0;z-index:-1;border-radius:999px;overflow:hidden;pointer-events:none}.destello::before{content:"";position:absolute;inset:0 auto 0 0;width:30%;background:linear-gradient(100deg,transparent,var(--destello),transparent);animation:cruzar 11s ease-in-out infinite}}
}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){nav,.marca{background:var(--solido)}}
/* La barra lisa la pide cada persona en Ajustes, para ese aparato. No se le hace caso a «prefers-reduced-transparency»: Windows lo
   enciende para toda la máquina por ahorro o rendimiento, y a quien quería el agua se le apagaba sin decirle por qué. */
html[data-barra="lisa"] :is(nav,.marca){background:var(--solido);-webkit-backdrop-filter:none;backdrop-filter:none}
html[data-barra="lisa"] :is(.reflejo,.destello),html[data-barra="lisa"] nav::before,html[data-barra="lisa"] .marca::after{display:none}
/* EL MAPA Y LOS DIBUJOS QUE EXPLICAN (la persona dueña: «mucho texto se me complica; me gusta ver nodos, flujos, porcentajes»).
   El camino de lo que se aprueba: tres pasos que se tocan, con su número grande y una flecha entre ellos. */
.camino{display:grid;grid-template-columns:minmax(0,1fr) 16px minmax(0,1fr) 16px minmax(0,1fr);align-items:stretch;gap:6px;margin:8px 0 20px;max-width:560px}
.camino-paso{display:flex;flex-direction:column;justify-content:center;gap:3px;min-width:0;min-height:80px;padding:10px 12px 15px;border-radius:var(--r-campo);background:var(--velo);color:var(--tenue);font-size:.84rem;line-height:1.25}
.camino-paso:hover{text-decoration:none;background-color:var(--toque)}
.camino-paso b{font-size:1.9rem;font-weight:650;letter-spacing:-.03em;line-height:1;color:var(--tinta);font-variant-numeric:tabular-nums}
.camino-paso.esperan b{color:var(--naranja)}.camino-paso.terminadas b{color:var(--agua)}.camino-paso.cero b{color:var(--apagado)}
/* La raya de «estás aquí» es un fondo, no una pieza suelta: dentro de la copia de la barra nada va fuera de su sitio. */
.camino-paso[aria-current=true]{color:var(--tinta);background:linear-gradient(var(--tinta),var(--tinta)) 50% calc(100% - 6px)/calc(100% - 24px) 3px no-repeat,var(--toque)}
.camino-ojo{display:flex;align-items:center;font-size:.8rem;font-weight:600;color:var(--naranja)}.camino-ojo .punto{flex:none;margin-right:5px}
.camino-flecha{align-self:center;color:var(--apagado)}
@media (max-width:640px){.camino{gap:4px}.camino-paso{padding:10px 9px 15px;font-size:.8rem}}
.camino.chico{max-width:440px;margin:0 0 16px}.camino.chico .camino-paso{min-height:58px;padding:7px 10px 12px;font-size:.8rem}.camino.chico b{font-size:1.35rem}
/* Comparar frente a Versiones: dos fichas, la de esta pantalla marcada y la otra para ir. */
.dos-miradas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 20px;max-width:640px}
.mirada{display:flex;flex-direction:column;gap:4px;min-width:0;min-height:44px;padding:12px 14px;border-radius:var(--r-campo);background:var(--velo);color:var(--tenue);font-size:.86rem;line-height:1.3}
.mirada strong{display:flex;align-items:center;gap:8px;color:var(--tinta);font-size:.95rem}
.mirada[aria-current=page]{background:var(--toque);color:var(--tinta)}
a.mirada:hover{text-decoration:none;background:var(--toque)}a.mirada strong{color:var(--agua)}
/* El mapa: un dibujo alto para el celular y uno ancho; se enseña el que cabe. Los colores, por las variables. */
.mapa{margin:4px 0 12px}
.mapa-dibujo{display:block;width:100%;height:auto;max-width:520px;margin:0 auto;fill:var(--tinta)}
.mapa-dibujo.ancho{display:none;max-width:none}
@media (min-width:900px){.mapa-dibujo.celular{display:none}.mapa-dibujo.ancho{display:block}}
.mapa-linea{fill:none;stroke:var(--dibujo);stroke-width:1.6;stroke-linecap:round}
.mapa-linea.invitado{stroke:var(--apagado);stroke-width:1.4;stroke-dasharray:1 5.5}
.mapa-negocio rect{fill:var(--toque)}
.mapa-negocio:hover,.mapa-agente:hover{text-decoration:none}.mapa-negocio:hover rect,.mapa-agente:hover .mapa-toque{fill:var(--pestana)}
.mapa-nombre{font-size:14px;font-weight:650}
.mapa-cuenta text{font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--tinta)}.mapa-cuenta circle{fill:var(--apagado)}
.mapa-cuenta.esperan:not(.cero) circle{fill:var(--boton)}.mapa-cuenta.esperan:not(.cero) text{fill:var(--naranja)}.mapa-cuenta.cero text{fill:var(--apagado)}
.mapa-trazo{fill:none;stroke:var(--tenue);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.mapa-toque{fill:transparent}
.mapa-cara{fill:color-mix(in srgb,var(--agua) 20%,var(--fondo))}.mapa-foto{clip-path:circle(50%)}.mapa-inicial{font-size:12px;font-weight:700;fill:var(--agua)}
.mapa-quien{font-size:13.5px}.mapa-rotulo{font-size:12px;fill:var(--tenue)}
.mapa-hoy{fill:var(--dibujo);stroke:var(--fondo);stroke-width:2}
.mapa-rayo circle{fill:var(--fondo)}.mapa-rayo path{fill:var(--boton)}
.mapa-agente.resto .mapa-cara{fill:var(--toque)}.mapa-agente.resto .mapa-inicial{fill:var(--tenue)}
.mapa-claves{display:flex;flex-wrap:wrap;gap:6px 16px;list-style:none;margin:0 0 12px;padding:0;color:var(--tenue);font-size:.82rem}
.mapa-claves li{display:inline-flex;align-items:center;gap:6px}
.mapa-lista li ul{margin:2px 0 8px;padding-left:16px}
/* Mirar uno: lo suyo se enciende y lo demás se apaga. Se elige con un enlace, sin JavaScript. */
.mapa{scroll-margin-top:96px}
.mapa-dibujo.mirando :is(.mapa-negocio,.mapa-agente,.mapa-linea):not(.vivo){opacity:.26}
.mapa-linea.suya.vivo{stroke:var(--agua);stroke-width:2.4}.mapa-linea.invitado.vivo{stroke:var(--agua);stroke-width:1.6;stroke-dasharray:1 5}
.mapa-negocio.mirado rect{fill:color-mix(in srgb,var(--agua) 16%,var(--fondo));stroke:var(--agua);stroke-width:2}
.mapa-agente.mirado .mapa-cara{stroke:var(--agua);stroke-width:3}.mapa-agente.mirado .mapa-quien{font-weight:700}
.mapa-negocio:focus,.mapa-agente:focus{outline:none}
.mapa-pista{margin:0 0 10px;font-size:.88rem}
.mapa-estado{margin:6px 0 16px;padding:14px 16px 6px;border-radius:var(--r-campo);background:var(--velo)}
.mapa-estado-cabeza{display:flex;align-items:center;justify-content:space-between;gap:12px}.mapa-estado h2{margin:0}
.mapa-estado h3{margin:14px 0 0;font-size:.95rem;text-transform:none;letter-spacing:0;color:var(--tinta)}.mapa-estado h3 .tenue{font-weight:400;font-size:.84rem;margin-left:6px}
.boton.chico{min-height:36px;padding:6px 14px;font-size:.86rem;margin:0}
/* ---- EL RECORRIDO DE UN NEGOCIO: cada cosa en su vía ---- */
.cosas{list-style:none;margin:6px 0 0;padding:0}.cosas li{margin:0}
.cosa{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 14px;align-items:center;min-height:56px;padding:10px 0;color:var(--tinta)}.cosa:hover{text-decoration:none}
.cosa-nombre{min-width:0;display:flex;flex-direction:column}.cosa-nombre small{color:var(--tenue);font-size:.78rem}.cosa-nombre strong{font-weight:550;overflow-wrap:anywhere}
.cosa-freno{grid-column:1/-1;color:var(--naranja);font-size:.86rem}
.via{display:inline-flex;align-items:center;gap:0;flex:none}
.via i{position:relative;display:block;width:12px;height:12px;border-radius:50%;background:var(--toque);margin-left:22px}.via i:first-child{margin-left:0}
.via i+i{box-shadow:-13px 0 0 -4.5px var(--toque),-21px 0 0 -4.5px var(--toque),-17px 0 0 -4.5px var(--toque)}
.via i.pasado{background:var(--agua)}.via i.pasado+i{box-shadow:-13px 0 0 -4.5px var(--agua),-21px 0 0 -4.5px var(--agua),-17px 0 0 -4.5px var(--agua)}
.via i.aqui{width:18px;height:18px;background:var(--agua)}.via.frenada i.aqui{background:var(--naranja)}
.via b{display:none}.via i.aqui b{display:block;position:absolute;top:22px;right:-4px;white-space:nowrap;font-size:.74rem;font-weight:500;line-height:1;color:var(--tenue);font-style:normal}
.cosa .via{margin-bottom:16px}.via.llego i.aqui b{color:var(--agua)}
.via-claves{list-style:none;display:flex;flex-wrap:wrap;gap:8px 22px;margin:0 0 6px;padding:0;color:var(--tenue);font-size:.86rem}.via-claves li{display:flex;align-items:center;gap:8px;margin:0}
/* Dentro de un tema: los tres pasos hasta cerrarlo y la frase de lo que falta. */
.cierre{margin:0 0 14px;padding:14px 16px;border-radius:var(--r-campo);background:var(--velo);max-width:560px}
.cierre ol{list-style:none;display:flex;flex-wrap:wrap;gap:8px 18px;margin:0;padding:0}.cierre li{display:flex;align-items:center;gap:7px;margin:0;color:var(--tenue);font-size:.86rem}
.cierre i{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--toque);font-style:normal;font-size:.76rem;font-weight:650}
.cierre .hecho i{color:var(--agua)}.cierre .toca{color:var(--tinta);font-weight:600}.cierre .toca i{background:var(--naranja);color:var(--fondo)}
.cierre p,.falta{margin:10px 0 0;color:var(--tenue);font-size:.9rem;line-height:1.4}.falta{margin:0 0 12px}:is(.cierre,.falta) :is(b,strong){color:var(--tinta);font-weight:600}
.de-agente .ficha{display:flex;gap:12px;align-items:center}.de-agente .ficha p{margin:0}
/* ---- INICIO, EN ORDEN: una línea de estado y cuatro zonas numeradas, de lo que pide algo de ti a lo que solo se mira ---- */
.pulso.llano{display:block;margin:4px 0 0}.pulso.llano p{margin:0}
.pulso.llano .piden{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 10px}
.pulso.llano .piden a{display:inline-flex;align-items:baseline;gap:7px;padding:9px 16px;border-radius:999px;background:color-mix(in srgb,var(--naranja) 16%,var(--fondo));color:var(--tinta);font-size:.95rem}
.pulso.llano .piden strong{display:inline;font-size:1.15rem;color:var(--naranja)}
.pulso.llano a:hover{transform:none}
.pulso.llano .en-orden{color:var(--tenue)}
.pulso.llano .calma{color:var(--tenue);font-size:.88rem;line-height:1.7}
.pulso.llano .calma a{display:inline;padding:0;background:none;border-radius:0;color:var(--tenue)}.pulso.llano .calma b{color:var(--tinta);font-weight:600}.pulso.llano span{display:inline;font-size:inherit;margin:0}
h2.zona{display:flex;align-items:center;gap:10px;margin:38px 0 4px;font-size:.78rem;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--tenue)}
.zona b{display:inline-grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--toque);color:var(--tinta);font-size:.76rem;letter-spacing:0}
.zona span{color:var(--tinta);font-weight:650}.zona small{font-size:inherit;text-transform:none;letter-spacing:0}
.tablero-de-inicio :is(.lo-principal,.al-lado)>.zona:first-child{margin-top:22px}
.zona+.tarjeta,.zona+.camino+.tarjeta{border-top:0;padding-top:10px}.zona+.camino{margin-top:12px}
/* ---- TUS TAREAS: lo que la persona dueña hace con sus manos ---- */
.encargo{padding:14px 0 18px}.encargo+.encargo{border-top:1px solid var(--raya)}
.encargo h3{margin:0 0 8px;font-size:1.08rem;line-height:1.3;text-transform:none;letter-spacing:0;color:var(--tinta)}
.encargo .ficha{display:flex;gap:10px;align-items:center;margin:0 0 8px}.encargo .ficha p{margin:0}
.encargo .pasos{margin:6px 0 10px;padding-left:22px;line-height:1.5}.encargo .pasos li{margin:3px 0}
.encargo .botones{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}.encargo .botones form{margin:0}
.tus-tareas h2 .tenue{font-weight:400;font-size:.86rem}
/* ---- «QUE CONTINÚE»: pedirle a un agente que siga con una cosa ---- */
.cosa-pedido{margin:-4px 0 8px;font-size:.86rem;color:var(--tenue);overflow-wrap:anywhere}
.cosa-pide{margin:-2px 0 12px}.cosa-pide form,form.cosa-pide{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0}
details.cosa-pide>summary{display:inline-block;cursor:pointer;color:var(--agua);font-size:.9rem;padding:8px 0;list-style:none}details.cosa-pide>summary::-webkit-details-marker{display:none}
.cosa-pide button{padding:8px 16px;font-size:.9rem}
.cosa-pide label{display:flex;gap:8px;align-items:center;margin:0}.cosa-pide select{width:auto;min-width:9rem}
/* ---- MEJORAS EN UN RENGLÓN: el título, la barra de avance y quién falta; el texto, al abrirla ---- */
details.mejora{border-top:1px solid var(--raya);padding:0}details.mejora:first-of-type{border-top:0}
details.mejora>summary{display:flex;flex-direction:column;gap:6px;padding:14px 0;cursor:pointer;list-style:none;min-height:44px}details.mejora>summary::-webkit-details-marker{display:none}
details.mejora>summary strong{font-weight:550;overflow-wrap:anywhere;color:var(--tinta)}details.mejora[open]>summary{padding-bottom:6px}
details.mejora[open]{padding-bottom:14px}
.mejora-va{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:.88rem;color:var(--tinta)}
.barrita{display:inline-block;width:84px;height:8px;border-radius:999px;background:var(--toque);overflow:hidden;flex:none}.barrita i{display:block;height:100%;border-radius:999px;background:var(--agua);width:0}
.barrita i.de-1{width:10%}.barrita i.de-2{width:20%}.barrita i.de-3{width:30%}.barrita i.de-4{width:40%}.barrita i.de-5{width:50%}.barrita i.de-6{width:60%}.barrita i.de-7{width:70%}.barrita i.de-8{width:80%}.barrita i.de-9{width:90%}.barrita i.de-10{width:100%}
/* ---- TU EQUIPO, COMPACTO: una fila por agente y un cuadro por día (como la actividad de GitHub) ---- */
.presentes.en-filas{display:block;padding:4px 0 0;margin:0}
.presentes.en-filas li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;min-height:48px}
.presentes.en-filas a{flex-direction:row;align-items:center;gap:10px;text-align:left;min-width:0}
.presentes.en-filas .avatar{width:32px;height:32px;font-size:.72rem;margin:0;flex:none}
.presentes.en-filas a>span{display:flex;flex-direction:column;min-width:0}
.presentes.en-filas strong{font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.presentes.en-filas .aqui a::before{top:calc(50% - 16px);left:0;width:32px;height:32px}
.casillas{display:grid;grid-template-columns:repeat(14,9px);gap:3px;flex:none}
.casillas i{display:block;width:9px;height:9px;background:var(--toque)}
.casillas i.leyo{background:none;box-shadow:inset 0 0 0 1.5px var(--dibujo)}
.casillas i.n1{background:var(--dibujo);opacity:.35}.casillas i.n2{background:var(--dibujo);opacity:.55}.casillas i.n3{background:var(--dibujo);opacity:.78}.casillas i.n4{background:var(--dibujo)}
/* ---- LO FRENADO, EN INICIO, y las puertas de cada negocio ---- */
.frenos h2{display:flex;align-items:center;gap:8px}.frenos .cosa{grid-template-columns:minmax(0,1fr)}.frenos .cosa-freno{grid-column:auto}
.puertas{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 12px}
/* EL CHAT CON FORMA DE DOCUMENTO (2026-12-26). El dueño: «hay una tarjeta gris y dentro de la tarjeta está el chat… no está
   centrado… me gusta cómo son los chats en Claude». La regla:
   1. La conversación va directa sobre el fondo, en una columna centrada (--columna) con el mismo margen a los dos lados.
   2. Lo de un agente no lleva globo: su cara y su nombre arriba, y el texto limpio. Lo de la persona, un globo suave a la derecha.
   3. Lo que se hace con un mensaje (copiar, escuchar, responder) va debajo, en una fila chica y apagada.
   4. Temas, salas y agentes son una sola lista con un interruptor: al lado en pantalla ancha (se esconde con .sin-lado) y, en
      el celular, encima de la conversación solo cuando se pide (#lista:target). Nada de esto usa guion. */
:root{--columna:760px}
.charla{position:relative;display:flex;flex-direction:column;gap:0;max-width:none;margin:0}
.charla .lado{display:none;min-height:0;overflow-y:auto;scrollbar-width:none;padding:4px}.charla .lado:focus-visible{outline:0}
.charla .centro{flex:1 1 0;display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}
.charla .centro>*{flex:none;width:100%;max-width:var(--columna);margin-left:auto;margin-right:auto}
.charla .centro>.chat-arriba{max-width:none}
/* La ventana sale 16 a cada lado y los devuelve por dentro: lo que cuelga del texto (los botones del pie) no se recorta. */
.charla .centro>.ventana{flex:1 1 0;width:auto;max-width:none;margin:0 -16px;padding:0 16px;border-radius:0;background:none}
.charla .tira{align-self:center;width:100%;max-width:var(--columna);padding:8px 0 12px}
.chat-arriba{display:flex;align-items:center;gap:4px;min-height:44px}
.chat-arriba>:is(a,button){flex:none;display:grid;place-items:center;width:44px;height:44px;margin-left:-11px;border-radius:12px;color:var(--tenue)}
.chat-arriba>:is(a,button):hover,.cierra-lista:hover{background:var(--toque);color:var(--tinta);text-decoration:none}
.chat-arriba .pliega-lista{display:none}
.chat-donde{display:flex;align-items:baseline;gap:10px;min-width:0;margin:0;font-size:1rem}
.chat-donde strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
.chat-donde span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tenue);font-size:.88rem}
.chat-donde :is(a,button){flex:none;padding:12px 6px;margin:-12px -6px;font-size:.88rem}
.lado-cabeza{flex:none;display:flex;align-items:center;gap:8px;margin:0 0 12px}
.cierra-lista{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;color:var(--tenue)}
.interruptor{flex:1;min-width:0;display:flex;gap:2px;padding:3px;border-radius:999px;background:var(--toque)}
.interruptor :is(a,button){flex:1 1 0;min-width:0;display:grid;place-items:center;min-height:38px;padding:0 6px;border-radius:999px;color:var(--tenue);font-size:.9rem;font-weight:600;text-align:center}
.interruptor :is(a,button):hover{color:var(--tinta);text-decoration:none}
.interruptor :is(a,button)[aria-current=true]{background:var(--tinta);color:var(--fondo)}
.interruptor :is(a,button):focus-visible{outline-offset:-2px;border-radius:999px}
.charla .lado :is(.salas,.gente.chica){display:flex;flex-direction:column;gap:2px;margin:0;padding:0;overflow:visible}
.charla .lado .salas .boton{justify-content:flex-start;width:100%;min-height:44px;margin:0;padding:8px 14px;border-radius:12px;background:none;color:var(--tinta);font-size:.95rem;font-weight:500}
.charla .lado .salas .boton:hover{background:var(--toque);opacity:1}
.charla .lado .salas .boton[aria-current=true]{background:var(--pestana);color:var(--tinta);font-weight:650}
.charla .lado .gente.chica :is(a,button){width:100%;min-height:48px;flex-direction:row;justify-content:flex-start;gap:12px;padding:6px 12px;border-radius:12px;color:var(--tinta);font-size:.95rem;text-align:left}
.charla .lado .gente.chica :is(a,button) span:last-child{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.charla .lado .gente.chica :is(a,button):hover{background:var(--toque)}
.charla .lado .gente.chica :is(a,button)[aria-current]{background:var(--pestana);font-weight:650}
.charla .lado .gente.chica .avatar{width:32px;height:32px}
.charla .de-que{display:block}.charla .de-que li :is(a,button){min-height:44px}
/* Los mensajes: sin caja. El globo es solo de quien escribe desde el panel. */
.charla .conversacion,.lectura .conversacion{gap:30px}
.conversacion .turno{display:block;align-self:stretch;width:100%;max-width:none}
.conversacion .turno.sigue{margin-top:-16px}
.conversacion .turno .burbuja{display:flex;flex-direction:column;align-items:flex-start;min-width:0;max-width:none;padding:0;border-radius:0;background:none}
.conversacion .turno.sigue .burbuja{border-radius:0}
.conversacion .turno.mio .burbuja{align-items:flex-end;background:none}
.conversacion .turno:target .burbuja,.conversacion .sonando .burbuja{background:none}
.conversacion .burbuja.cierre{background:none!important}
.conversacion .burbuja>*{max-width:100%}
.conversacion .firma{align-items:center;gap:4px 8px;margin:0 0 6px}
.conversacion .firma .avatar{width:26px;height:26px;margin:0;font-size:.62rem}
.conversacion .firma strong{font-size:.95rem}
/* Bajo el texto de un agente quedan 10: un nombre que se toca en el último renglón no se pisa con los botones del pie. */
.globo{align-self:stretch;min-width:0;padding-bottom:10px}
.globo>:first-child{margin-top:0!important}.globo>:last-child{margin-bottom:0!important}
.mia .globo{align-self:flex-end;max-width:min(86%,580px);padding:10px 16px;border-radius:var(--r-burbuja);background:color-mix(in srgb,var(--naranja) 15%,var(--fondo))}
.cierre .globo{padding:12px 16px;border-radius:var(--r-burbuja);background:color-mix(in srgb,var(--agua) 9%,var(--fondo))}
.turno:target .globo,.sonando .globo{border-radius:var(--r-campo);background:color-mix(in srgb,var(--agua) 12%,var(--fondo));box-shadow:0 0 0 8px color-mix(in srgb,var(--agua) 12%,var(--fondo))}
.turno:target .mia .globo,.sonando .mia .globo{box-shadow:none;border-radius:var(--r-burbuja)}
.conversacion .cuerpo{margin:4px 0!important;font-size:1rem;line-height:1.6}
.conversacion .en-tema{margin:0 0 2px}
.conversacion .al-pie{justify-content:flex-start;gap:2px;min-height:44px;margin:0 0 -8px}
.conversacion .mia .al-pie{justify-content:flex-end}
.conversacion .al-pie .pie{margin:0;text-align:left}
.conversacion .hacer{margin:0 0 0 -13px}.conversacion .hacer button{padding:0}.conversacion .hacer .icono{width:17px;height:17px}
.conversacion .sin-respuesta{margin:6px 0 0}.conversacion .mia :is(.sin-respuesta,.dudas,.estados){text-align:right}
.al-final{justify-content:center}
/* La caja de escribir: una sola pieza redondeada, con el «+» y el botón de enviar dentro. */
.linea-de-escribir{align-items:flex-end;gap:2px;padding:6px;border-radius:var(--r-burbuja);background:var(--toque)}
.linea-de-escribir:focus-within{outline:2px solid var(--agua);outline-offset:2px}
.linea-de-escribir textarea,.linea-de-escribir textarea:focus{min-height:44px;padding:10px 6px;border-radius:0;background:none;outline:0}
.linea-de-escribir button{width:44px;height:44px}
.mas-cosas{height:44px}
/* Dentro de un tema: la misma columna y los mismos mensajes; la caja, redondeada. */
.lectura{max-width:var(--columna);margin:0 auto}
.lectura>p :is(a,button):not(.boton){display:inline-block;padding:12px 6px;margin:-12px -6px}
.lectura .conversacion{margin:24px 0}
.lectura .responder textarea{padding:12px 16px;border-radius:var(--r-burbuja)}
@media (max-width:1100px){
.charla .lado:target{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;padding:4px 0 12px;background:var(--fondo)}
.interruptor :is(a,button){min-height:44px}
}
/* La barra de desplazamiento no descentra la columna: donde sobra lugar se le aparta sitio a los dos lados; donde no, no se dibuja. */
@media (max-width:1239px){.charla .centro>.ventana{scrollbar-width:none}}
@media (min-width:1240px){.charla .centro>.ventana{scrollbar-gutter:stable both-edges}}
@media (max-width:640px){
main:has(.charla){padding-left:16px;padding-right:16px}
.charla .conversacion,.lectura .conversacion{gap:28px}
/* «Responder» y «Citar» también miden 44 para el dedo. */
.conversacion .pie :is(a,button){padding-top:14px;padding-bottom:14px;margin-top:-14px;margin-bottom:-14px}
}
@media (max-width:640px) and (max-height:440px){.charla .chat-arriba{display:none}}
@media (min-width:1101px){
.charla{display:grid;grid-template-columns:272px minmax(0,1fr);gap:0 24px}
.charla.sin-lado{grid-template-columns:minmax(0,1fr)}
.charla .lado{display:flex;flex-direction:column;padding:6px 4px}
.charla.sin-lado .lado,.cierra-lista,.chat-arriba .abre-lista{display:none}
.chat-arriba .pliega-lista{display:grid}
/* Con ratón los botones del pie pueden ser más chicos; con el dedo miden 44. */
.charla .conversacion,.lectura .conversacion{gap:34px}.conversacion .burbuja:not(.mia,.cierre) .globo{padding-bottom:6px}
.conversacion .hacer{margin-left:-8px}.conversacion .hacer button{width:34px;height:34px}.conversacion .al-pie{min-height:34px;margin-bottom:-4px}
}
/* TANDA 5 (2026-12-27): Versiones, Historial, Comparar, Avisos, Uso y la foto. */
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
`;

/**
 * La dirección de la hoja cambia cuando cambia su contenido: así, tras un despliegue, nadie ve la página nueva con el diseño
 * viejo que guardó su navegador.
 */
export const RUTA_ESTILOS = `/estilos.css?v=${[...ESTILOS].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
