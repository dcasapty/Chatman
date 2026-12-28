/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). El chat con forma de documento. */

export const CHAT = `/* EL CHAT CON FORMA DE DOCUMENTO (2026-12-26). El dueño: «hay una tarjeta gris y dentro de la tarjeta está el chat… no está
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
}`;
