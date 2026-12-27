/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). Memoria, mejoras, incidentes, Inicio, aprobaciones, el tablero y Comparar. */

export const PANTALLAS = `/* MEMORIA, MEJORAS E INCIDENTES (tanda 4). El relato de un incidente se lee como texto; «sí» y «no» van lado a lado. */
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
.fila-dentro code,.atrasos code{overflow-wrap:anywhere}`;
