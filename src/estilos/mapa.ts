/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). El mapa, el recorrido de un negocio, Inicio en orden, las tareas y el equipo. */

export const MAPA = `/* EL MAPA Y LOS DIBUJOS QUE EXPLICAN (la persona dueña: «mucho texto se me complica; me gusta ver nodos, flujos, porcentajes»).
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
.puertas{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 12px}`;
