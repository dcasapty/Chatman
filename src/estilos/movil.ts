/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). Ajustes, el menú al pie del celular, el chat continuo y lo que cambia en una pantalla angosta. */

export const MOVIL = `/* ---- Ajustes ---- */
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
@media (max-width:640px){.marca{display:none}}`;
