/**
 * La hoja de estilos del panel: «Liquid Glass Dark» (decisión del 2026-12-21).
 * Líquido, no solo vidrio: lo que pasa detrás de cada superficie se ondula (refracción) y se abre en colores en
 * los bordes de cada forma (aberración cromática). La técnica es la de la cabecera de los sistemas: un filtro SVG
 * de ruido + desplazamiento aplicado con `backdrop-filter: url(#…)`; aquí además se desplaza cada canal de color
 * una distancia distinta. Los filtros viven en el HTML (LENTES); no hace falta JavaScript.
 * Donde el navegador no aplica filtros SVG al fondo (hoy, fuera de Chromium) queda el vidrio con desenfoque; quien
 * pide menos transparencia recibe superficies sólidas, y quien pide menos movimiento, el líquido quieto.
 */

/** Un filtro de refracción con aberración cromática: rojo, verde y azul se desplazan distancias distintas. */
function lente(id: string, frecuencia: string, fuerza: [number, number, number], animado: boolean): string {
  const canal = (n: number, escala: number, matriz: string, nombre: string): string =>
    `<feDisplacementMap in="SourceGraphic" in2="onda" scale="${escala}" xChannelSelector="R" yChannelSelector="G" result="d${n}"/>` +
    `<feColorMatrix in="d${n}" type="matrix" values="${matriz}" result="${nombre}"/>`;
  const mover = animado
    ? `<animate attributeName="baseFrequency" dur="22s" repeatCount="indefinite" values="${frecuencia};0.011 0.016;${frecuencia}"/>`
    : "";
  return (
    `<filter id="${id}" x="-6%" y="-30%" width="112%" height="160%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${frecuencia}" numOctaves="2" seed="7" result="ruido">${mover}</feTurbulence>` +
    `<feGaussianBlur in="ruido" stdDeviation="1.6" result="onda"/>` +
    canal(1, fuerza[0], "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", "rojo") +
    canal(2, fuerza[1], "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", "verde") +
    canal(3, fuerza[2], "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0", "azul") +
    `<feBlend in="rojo" in2="verde" mode="screen" result="rv"/><feBlend in="rv" in2="azul" mode="screen"/>` +
    `</filter>`
  );
}

/** Los filtros del líquido. Van una vez en cada página, justo al abrir el cuerpo. */
export const LENTES =
  `<svg class="lentes" aria-hidden="true" focusable="false" width="0" height="0">` +
  lente("liquido", "0.008 0.021", [58, 44, 30], true) +
  lente("liquido-quieto", "0.008 0.021", [58, 44, 30], false) +
  lente("liquido-suave", "0.005 0.012", [40, 30, 20], false) +
  `</svg>`;

export const ESTILOS = `
:root{color-scheme:dark;
--fondo:#05070d;--tinta:#f2f5ff;--tenue:#aab3cc;--acento:#7cc7ff;--acento2:#b79bff;
--vidrio:rgba(255,255,255,.055);--vidrio2:rgba(255,255,255,.09);--borde:rgba(255,255,255,.14);--brillo:rgba(255,255,255,.22);
--sombra:0 18px 50px rgba(0,0,0,.45);--radio:22px;
--verde:#6ee7a8;--verde-f:rgba(52,211,153,.16);--azul:#8ec5ff;--azul-f:rgba(96,165,250,.18);
--ambar:#ffd479;--ambar-f:rgba(251,191,36,.16);--naranja:#ffab8a;--naranja-f:rgba(251,113,73,.18);
--gris:#c3cadb;--gris-f:rgba(148,163,184,.16);--rojo:#ff8a8a}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;background:var(--fondo)}
body{margin:0;min-height:100vh;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--tinta);background:transparent;-webkit-font-smoothing:antialiased}
/* El fondo: un degradado oscuro y parejo, sin figuras. Lo que el líquido dobla es el contenido que pasa por debajo. */
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
linear-gradient(160deg,#0d1330 0%,#070a16 42%,#0a0714 72%,#120a24 100%)}
.lentes{position:absolute;width:0;height:0;overflow:hidden}
a{color:var(--acento);text-underline-offset:3px;text-decoration-thickness:1px}
a:hover{color:#b6e0ff}
a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--acento);outline-offset:3px;border-radius:10px}
code{font:.88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.tarjeta,.filtros,.desliza,nav,.marca{position:relative;background:linear-gradient(145deg,var(--vidrio2),var(--vidrio));border:1px solid var(--borde);
box-shadow:inset 0 1.5px 0 var(--brillo),inset 0 -1px 0 rgba(255,255,255,.06),inset 1.5px 0 0 rgba(255,90,140,.22),inset -1.5px 0 0 rgba(70,220,255,.22),var(--sombra);
-webkit-backdrop-filter:blur(26px) saturate(170%);backdrop-filter:blur(26px) saturate(170%)}
/* El líquido. Un navegador que no lo entiende descarta la regla entera y se queda con el vidrio de arriba. */
@supports (backdrop-filter:url(#a)){
.tarjeta,.filtros,.desliza{backdrop-filter:url(#liquido-suave) blur(7px) saturate(190%) brightness(1.06)}
.tarjeta,.filtros,.desliza{background:linear-gradient(145deg,rgba(12,16,32,.50),rgba(12,16,32,.36))}
/* En la barra el líquido va en una capa más grande que la pastilla y recortada a su forma: así el filtro tiene de
   dónde traer lo que dobla y no deja un hueco en el borde. */
nav,.marca{isolation:isolate;background:none;-webkit-backdrop-filter:none;backdrop-filter:none}
nav::before,.marca::after{content:"";position:absolute;inset:-48px;z-index:-1;pointer-events:none;clip-path:inset(48px round 999px);
background:linear-gradient(145deg,rgba(10,14,30,.42),rgba(10,14,30,.24));
backdrop-filter:url(#liquido) blur(1.5px) saturate(210%) brightness(1.12)}
}
@media (prefers-reduced-motion:reduce){@supports (backdrop-filter:url(#a)){nav::before,.marca::after{backdrop-filter:url(#liquido-quieto) blur(1.5px) saturate(210%) brightness(1.12)}}}
.cabecera{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 20px;max-width:1240px;margin:0 auto}
.marca{font-weight:700;font-size:1.15rem;letter-spacing:.01em;color:var(--tinta);text-decoration:none;padding:9px 18px;border-radius:999px}
.marca::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:10px;background:linear-gradient(135deg,var(--acento),var(--acento2));box-shadow:0 0 14px var(--acento)}
nav{display:flex;flex-wrap:nowrap;align-items:center;gap:4px;padding:5px;border-radius:999px;flex:1;min-width:0}
nav ul{display:flex;flex-wrap:nowrap;gap:4px;list-style:none;margin:0;padding:0;flex:1;min-width:0;white-space:nowrap;overflow-x:auto;scrollbar-width:none}
nav a{display:block;color:var(--tenue);text-decoration:none;padding:7px 16px;border-radius:999px;transition:background .2s,color .2s}
nav a:hover{color:var(--tinta);background:rgba(255,255,255,.08)}
nav a[aria-current=page]{color:var(--tinta);font-weight:600;background:rgba(255,255,255,.16);box-shadow:inset 0 1px 0 var(--brillo)}
nav form{margin:0}
.enlace{background:none;border:0;box-shadow:none;color:var(--tenue);font:inherit;cursor:pointer;padding:7px 16px;border-radius:999px;min-height:0}
.enlace:hover{color:var(--tinta);background:rgba(255,255,255,.08);filter:none}
main{max-width:1240px;margin:0 auto;padding:18px 20px 60px}
h1{font-size:clamp(1.6rem,3.4vw,2.4rem);line-height:1.15;letter-spacing:-.02em;font-weight:700;margin:14px 0 10px;
background:linear-gradient(100deg,#fff 20%,#c9d6ff 60%,#d9c4ff);-webkit-background-clip:text;background-clip:text;color:transparent}
h1 code{color:var(--tinta);-webkit-text-fill-color:var(--tinta)}
h2{font-size:1.2rem;letter-spacing:-.01em;margin:0 0 12px}
h3{font-size:.95rem;font-weight:600;margin:0 0 8px;color:var(--tinta)}
.entrada{color:var(--tenue);margin:0 0 20px;max-width:70ch}
.tenue{color:var(--tenue);font-size:.9rem}
.tarjeta{border-radius:var(--radio);padding:22px;margin:0 0 18px}
.angosta{max-width:430px;margin:9vh auto 0;padding:30px}
.rejilla{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:18px;align-items:start}
.rejilla .tarjeta{margin:0}
.rejilla.dos{margin-bottom:18px}
.dato{margin:5px 0;color:var(--tenue)}
.dato code,.dato strong{color:var(--tinta)}
.punto{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:#7b8499}
.punto.verde{background:var(--verde);box-shadow:0 0 10px var(--verde)}
.punto.ambar{background:var(--ambar);box-shadow:0 0 10px var(--ambar)}
.punto.rojo{background:var(--rojo);box-shadow:0 0 10px var(--rojo)}
.cifras{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0 0}
.cifras span{display:flex;flex-direction:column;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:var(--tenue);font-size:.8rem;line-height:1.3}
.cifras strong{font-size:1.45rem;font-weight:700;color:var(--tinta);letter-spacing:-.02em}
.resumen{margin-top:16px;padding-top:16px;border-top:1px solid rgba(255,255,255,.09)}
.paridad{display:flex;align-items:baseline;gap:10px;margin:0 0 8px}
.paridad b{font-size:2rem;font-weight:700;letter-spacing:-.03em;line-height:1;background:linear-gradient(120deg,var(--acento),var(--acento2));-webkit-background-clip:text;background-clip:text;color:transparent}
progress{display:block;width:100%;height:8px;appearance:none;-webkit-appearance:none;border:0;border-radius:99px;background:rgba(255,255,255,.09);overflow:hidden}
progress::-webkit-progress-bar{background:rgba(255,255,255,.09);border-radius:99px}
progress::-webkit-progress-value{background:linear-gradient(90deg,var(--acento),var(--acento2));border-radius:99px;box-shadow:0 0 12px var(--acento)}
progress::-moz-progress-bar{background:linear-gradient(90deg,var(--acento),var(--acento2));border-radius:99px}
.cuentas{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.cuenta{display:inline-flex;align-items:center;gap:7px;text-decoration:none;color:var(--tinta);white-space:nowrap;padding:3px 10px 3px 3px;border-radius:999px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);transition:background .2s,transform .2s}
.cuenta:hover{background:rgba(255,255,255,.11);color:var(--tinta);transform:translateY(-1px)}
.chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:.82rem;font-weight:600;white-space:nowrap;background:var(--gris-f);color:var(--gris);border:1px solid rgba(255,255,255,.1)}
.chip.igual{background:var(--verde-f);color:var(--verde);border-color:rgba(110,231,168,.28)}
.chip.unica{background:var(--azul-f);color:var(--azul);border-color:rgba(142,197,255,.3)}
.chip.atrasada{background:var(--ambar-f);color:var(--ambar);border-color:rgba(255,212,121,.3)}
.chip.distinta{background:var(--naranja-f);color:var(--naranja);border-color:rgba(255,171,138,.3)}
.chip.no_aplica{text-decoration:line-through}
.filtros{display:flex;flex-wrap:wrap;align-items:end;gap:12px 14px;border-radius:var(--radio);padding:16px 18px;margin:0 0 16px}
.filtros label,.angosta label{display:flex;flex-direction:column;gap:5px;font-size:.82rem;color:var(--tenue)}
select,input{font:inherit;color:var(--tinta);background:rgba(8,12,24,.55);border:1px solid var(--borde);border-radius:13px;padding:8px 12px;min-height:42px;max-width:100%;box-shadow:inset 0 1px 0 rgba(255,255,255,.06);transition:border-color .2s,background .2s}
select:hover,input:hover{border-color:rgba(255,255,255,.28)}
select:focus,input:focus{border-color:var(--acento);background:rgba(8,12,24,.75)}
input::placeholder{color:#7f89a3}
option{background:#0e1424;color:var(--tinta)}
button{font:inherit;font-weight:600;color:#061021;background:linear-gradient(135deg,#9ad8ff,#b9a4ff);border:0;border-radius:999px;padding:9px 22px;min-height:42px;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 8px 24px rgba(124,199,255,.28);transition:filter .2s,transform .2s}
button:hover{filter:brightness(1.08);transform:translateY(-1px)}
.angosta form{display:flex;flex-direction:column;gap:14px;margin-top:8px}
.aviso{background:var(--naranja-f);color:var(--naranja);border:1px solid rgba(255,171,138,.3);border-radius:14px;padding:10px 14px}
.desliza{overflow-x:auto;border-radius:var(--radio);margin:0 0 18px}
.tarjeta .desliza{background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;margin:0;border-radius:0}
table.matriz{border-collapse:collapse;width:100%;min-width:580px}
.matriz th,.matriz td{text-align:left;vertical-align:top;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.07)}
.matriz tbody tr:last-child th,.matriz tbody tr:last-child td{border-bottom:0}
.matriz thead th{font-size:.78rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--tenue);background:rgba(255,255,255,.05);white-space:nowrap}
.matriz tbody th{font-weight:400;max-width:440px}
.matriz tbody th a{text-decoration:none;font-weight:600}
.matriz tbody th a:hover{text-decoration:underline}
.matriz tbody tr{transition:background .15s}
.matriz tbody tr:hover{background:rgba(255,255,255,.055)}
.nombres,.archivos{margin:0;padding-left:18px}
.nombres li{margin:5px 0}
.nombres li::marker,.archivos li::marker{color:#5f6a85}
.archivos{columns:2 320px;font-size:.9rem;margin-top:8px}
details{margin:10px 0}
summary{cursor:pointer;color:var(--acento);width:fit-content;padding:2px 0}
.leyenda{margin-top:6px}
.leyenda ul{list-style:none;padding:0;margin:10px 0;color:var(--tenue)}
.leyenda li{margin:7px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:12px 0 0}
dt{color:var(--tenue)}dd{margin:0}
/* ---- Chat y agentes ---- */
.franja{display:flex;flex-wrap:wrap;align-items:center;gap:8px 22px;text-decoration:none;color:var(--tenue);padding:16px 22px}
.franja strong{color:var(--tinta);font-size:1.3rem;margin-right:4px}
.franja .alerta strong{color:var(--rojo)}
.franja .ir{margin-left:auto;color:var(--acento);font-weight:600}
.hilos{display:flex;flex-direction:column;gap:12px;margin:0 0 18px}
a.hilo{display:block;text-decoration:none;color:var(--tinta);margin:0;padding:16px 18px 14px 20px;border-left:3px solid var(--tono,var(--borde));transition:transform .2s}
a.hilo:hover{transform:translateY(-1px);color:var(--tinta)}
a.hilo h2{font-size:1.08rem;margin:8px 0 6px;line-height:1.3}
a.hilo.g-urgente{border-color:var(--rojo);box-shadow:inset 0 1.5px 0 var(--brillo),0 0 0 1px rgba(255,138,138,.35),var(--sombra)}
.etiquetas{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
.num{margin-left:auto;color:var(--tenue);font-size:.85rem}
.quien{color:var(--tono,var(--tinta))}
.c0{--tono:#8ec5ff}.c1{--tono:#ffb4d9}.c2{--tono:#ffd479}.c3{--tono:#6ee7a8}.c4{--tono:#c9b3ff}.c5{--tono:#ffab8a}.c-dueno{--tono:#ffffff}
.chip.t-problema{background:var(--naranja-f);color:var(--naranja)}.chip.t-novedad{background:var(--verde-f);color:var(--verde)}
.chip.t-pregunta{background:var(--azul-f);color:var(--azul)}.chip.t-propuesta{background:rgba(183,155,255,.18);color:#cdbcff}
.chip.t-relevo{background:var(--gris-f);color:var(--gris)}.chip.t-aviso{background:var(--ambar-f);color:var(--ambar)}
.chip.g-urgente{background:rgba(255,90,90,.24);color:#ffb3b3;border-color:rgba(255,138,138,.5)}.chip.g-alta{background:var(--ambar-f);color:var(--ambar)}
.chip.e-tomado{background:var(--azul-f);color:var(--azul)}.chip.e-resuelto{background:var(--ambar-f);color:var(--ambar)}
.chip.e-comprobado{background:var(--verde-f);color:var(--verde)}.chip.e-descartado{text-decoration:line-through}
.vistos{display:flex;flex-wrap:wrap;gap:6px 14px;margin:8px 0 0;font-size:.82rem}
.visto{color:var(--verde)}.falta-ver{color:var(--tenue)}
.volver{margin:6px 0 10px}
.conversacion{list-style:none;margin:18px 0;padding:0;display:flex;flex-direction:column;gap:12px}
.burbuja{max-width:min(720px,92%);align-self:flex-start;padding:12px 16px;border-radius:20px 20px 20px 6px;background:rgba(14,19,38,.72);border:1px solid var(--borde);border-left:3px solid var(--tono);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
.burbuja.mia{align-self:flex-end;border-radius:20px 20px 6px 20px;border-left:1px solid var(--borde);border-right:3px solid var(--tono);background:rgba(124,199,255,.14)}
.burbuja p{margin:0}
.firma{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;font-size:.85rem;color:var(--tenue)}
.firma strong{color:var(--tono);font-size:.95rem}
.cuerpo{margin:6px 0!important;white-space:pre-wrap;overflow-wrap:anywhere;font-size:1.02rem;line-height:1.5}
.pie{font-size:.78rem;color:var(--tenue)}
.ojo{margin-top:8px!important;padding:6px 10px;border-radius:10px;background:var(--ambar-f);color:var(--ambar);font-size:.85rem}
.evento{align-self:center;text-align:center;font-size:.82rem;color:var(--tenue);max-width:92%}
.evento span{display:inline-block;padding:5px 14px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);overflow-wrap:anywhere}
.evento strong{color:var(--tinta)}
textarea{font:inherit;color:var(--tinta);background:rgba(8,12,24,.55);border:1px solid var(--borde);border-radius:13px;padding:10px 12px;width:100%;resize:vertical;min-height:84px}
textarea:focus{border-color:var(--acento);outline:none}
.responder{display:flex;flex-direction:column;gap:10px;padding:16px 18px}
.responder label,.nuevo label,.pausa p{display:flex;flex-direction:column;gap:6px;font-size:.85rem;color:var(--tenue);margin:0}
.responder input,.nuevo input{width:100%}
.botones{display:flex;flex-wrap:wrap;gap:8px}
.botones form{margin:0}
button.suave{background:rgba(255,255,255,.09);color:var(--tinta);box-shadow:inset 0 1px 0 var(--brillo);border:1px solid var(--borde)}
.nuevo summary{font-weight:600}
.nuevo form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-top:14px;align-items:end}
.nuevo .ancho{grid-column:1/-1}
.pausa{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.agente{border-left:3px solid var(--tono,var(--borde))}
.agente h2{margin:10px 0 4px}
.agente .botones{margin-top:12px}
.llave{border-color:rgba(110,231,168,.5)}
.secreto{display:block;padding:12px 14px;border-radius:12px;background:rgba(0,0,0,.4);font-size:1rem;user-select:all}
.libro{list-style:none;margin:0;padding:0}.libro li{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.07)}.libro li:last-child{border:0}
@media (max-width:640px){main{padding:12px 14px 50px}.cabecera{padding:10px 14px;gap:8px}.marca{padding:8px 14px;font-size:1.05rem}nav{flex:1 1 100%}.tarjeta{padding:18px}.filtros label{flex:1 1 140px}nav a,.enlace{padding:7px 12px}.cifras strong{font-size:1.2rem}.burbuja{max-width:96%}.franja .ir{margin-left:0;flex:1 1 100%}button{min-height:46px}.botones button{flex:1 1 auto}nav::before,.marca::after{background:linear-gradient(145deg,rgba(10,14,30,.80),rgba(10,14,30,.66))}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
/* Sin desenfoque disponible, o si la persona pide menos transparencia: superficies sólidas, mismo orden visual. */
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.tarjeta,.filtros,.desliza,nav,.marca{background:#121829}}
@media (prefers-reduced-transparency:reduce){.tarjeta,.filtros,.desliza,nav,.marca{background:#121829;-webkit-backdrop-filter:none;backdrop-filter:none}nav::before,.marca::after{display:none}body::before{background:var(--fondo)}}
`;
