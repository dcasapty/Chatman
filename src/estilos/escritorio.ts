/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). El escritorio: toda la pantalla. */

export const ESCRITORIO = `/* ESCRITORIO (2026-12-24). El dueño: «que se utilice toda la pantalla, absolutamente toda». La hoja va de lado a lado, Inicio es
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
html[data-barra="lisa"] :is(.reflejo,.destello),html[data-barra="lisa"] nav::before,html[data-barra="lisa"] .marca::after{display:none}`;
